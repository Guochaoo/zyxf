import { Hono } from 'hono';
import { dbGet, dbRun } from '../db.js';
import { requireAdmin } from '../auth.js';
import { getContentType, isExtAllowed, normalizeExt, shouldForceDownload } from '../extPolicy.js';
import {
  buildFileDownloadUrl,
  copyStorageObject,
  deleteStorageObject,
  getPublicBase,
  putStorageObject,
} from '../storage.js';
import { invalidateLibraryCaches } from '../cache.js';
import { MAX_UPLOAD_BYTES } from '../constants.js';
import { logWarn } from '../logger.js';

const app = new Hono();

const ALLOWED_PREVIEW_EVENTS = new Set(['error', 'timeout', 'fallback']);
const ALLOWED_VIEWERS = new Set(['pdf', 'pdfjs', 'text', 'markdown', 'code', 'image', 'audio', 'video', 'office', 'docx', 'spreadsheet', 'zip']);

// 解析单段 HTTP Range 头（RFC 9110）：返回 { kind: 'valid', start?, end?, suffix? } / { kind: 'multi' } / { kind: 'invalid' }
function parseByteRangeHeader(rangeHeader) {
  const raw = String(rangeHeader || '').trim();
  if (!raw.toLowerCase().startsWith('bytes=')) return { kind: 'invalid' };
  const spec = raw.slice(6).trim();
  if (!spec) return { kind: 'invalid' };
  if (spec.includes(',')) return { kind: 'multi' };

  const match = spec.match(/^(\d*)-(\d*)$/);
  if (!match) return { kind: 'invalid' };
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return { kind: 'invalid' };

  if (!startStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { kind: 'invalid' };
    return { kind: 'valid', suffix };
  }

  const start = Number(startStr);
  if (!Number.isSafeInteger(start) || start < 0) return { kind: 'invalid' };
  if (!endStr) {
    return { kind: 'valid', start };
  }

  const end = Number(endStr);
  if (!Number.isSafeInteger(end) || end < start) return { kind: 'invalid' };
  return { kind: 'valid', start, end };
}

// 基于对象总大小与 R2 返回的 obj.range 计算最终字节区间；不合法或越界返回 null
function resolveResponseRange(parsed, objRange, totalSize) {
  if (!Number.isFinite(totalSize) || totalSize <= 0) return null;

  if (objRange && typeof objRange === 'object') {
    if (typeof objRange.suffix === 'number') {
      const len = Math.min(objRange.suffix, totalSize);
      if (len <= 0) return null;
      return { start: totalSize - len, end: totalSize - 1 };
    }
    if (typeof objRange.offset === 'number') {
      const start = objRange.offset;
      if (start < 0 || start >= totalSize) return null;
      const len = typeof objRange.length === 'number' ? objRange.length : totalSize - start;
      if (len <= 0) return null;
      const end = Math.min(start + len - 1, totalSize - 1);
      if (end < start) return null;
      return { start, end };
    }
  }

  if (parsed?.kind === 'valid') {
    if (parsed.suffix !== undefined) {
      const len = Math.min(parsed.suffix, totalSize);
      return len > 0 ? { start: totalSize - len, end: totalSize - 1 } : null;
    }
    if (parsed.start >= totalSize) return null;
    const end = parsed.end !== undefined ? Math.min(parsed.end, totalSize - 1) : totalSize - 1;
    return end >= parsed.start ? { start: parsed.start, end } : null;
  }

  return null;
}

// 辅助：获取对象存储 Key
async function calculateObjectKey(d1, folderId, filename, prefix = 'zyxf/') {
  // eslint-disable-next-line no-control-regex
  const cleanSeg = (s) => String(s || '').normalize('NFC').replace(/[\\/\u0000-\u001f\u007f]/g, '-').trim().replace(/^\.+$/, '_');
  const cleanPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
  const parts = cleanPrefix ? [cleanPrefix] : [];

  if (folderId) {
    const chain = [];
    let curr = await dbGet(d1, 'SELECT id, name, parent_id FROM folders WHERE id = ?', folderId);
    const seen = new Set();
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      chain.unshift(cleanSeg(curr.name));
      if (curr.parent_id) {
        curr = await dbGet(d1, 'SELECT id, name, parent_id FROM folders WHERE id = ?', curr.parent_id);
      } else {
        break;
      }
    }
    parts.push(...chain);
  }

  parts.push(cleanSeg(filename));
  return parts.join('/');
}

function parseOptionalFolderId(raw) {
  if (raw === null || raw === undefined || raw === 0 || raw === '0' || raw === '') {
    return null;
  }
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

// 1. 流式上传到 R2（原生 env.BUCKET 绑定，零 S3 密钥；单文件上限 100 MB）
app.put('/upload', requireAdmin, async (c) => {
  const filename = String(c.req.query('filename') || '').trim().normalize('NFC');
  const folderId = parseOptionalFolderId(c.req.query('folder_id'));

  if (!filename) return c.json({ error: '文件名不能为空' }, 400);
  if (/[/\\]/.test(filename)) return c.json({ error: '文件名不能包含路径分隔符' }, 400);
  if (Number.isNaN(folderId)) return c.json({ error: '无效的文件夹 ID' }, 400);

  const extMatch = filename.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? normalizeExt(extMatch[1]) : '';
  if (!isExtAllowed(ext)) {
    return c.json({ error: '不支持上传该文件类型' }, 400);
  }

  const rawSizeParam = c.req.query('size');
  const contentLengthHeader = c.req.header('content-length');
  const declaredSize = rawSizeParam !== undefined && rawSizeParam !== ''
    ? Number(rawSizeParam)
    : contentLengthHeader !== undefined && contentLengthHeader !== ''
      ? Number(contentLengthHeader)
      : 0;

  if (!Number.isInteger(declaredSize) || declaredSize < 0) {
    return c.json({ error: '无效的文件大小' }, 400);
  }
  if (declaredSize > MAX_UPLOAD_BYTES) {
    return c.json({ error: '单文件大小不能超过 100 MB' }, 413);
  }

  if (folderId !== null) {
    const folder = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', folderId);
    if (!folder) return c.json({ error: '目标文件夹不存在' }, 404);
  }

  // 写入 R2 前完成重名查重，避免产生孤儿对象
  const dupName = folderId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id IS NULL AND name = ?', filename)
    : await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id = ? AND name = ?', folderId, filename);
  if (dupName) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const prefix = c.env.R2_KEY_PREFIX || 'zyxf/';
  const key = await calculateObjectKey(c.env.DB, folderId, filename, prefix);

  const dupKey = await dbGet(c.env.DB, 'SELECT id FROM files WHERE oss_key = ?', key);
  if (dupKey) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const contentType = getContentType(ext);
  const putResult = await putStorageObject(key, c.req.raw.body, c.env, { contentType });
  const storedSize = typeof putResult?.size === 'number' ? putResult.size : declaredSize;

  const uploader = c.get('user')?.display_name || c.get('user')?.id || 'admin';
  const now = Date.now();

  let newId;
  try {
    const res = await dbRun(
      c.env.DB,
      `INSERT INTO files (folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      folderId,
      filename,
      key,
      storedSize,
      contentType,
      ext,
      uploader,
      now
    );
    newId = res.lastInsertRowid;
    await dbRun(c.env.DB, 'UPDATE files SET sort_order = ? WHERE id = ?', newId, newId);
  } catch (err) {
    await deleteStorageObject(key, c.env).catch((delErr) => {
      logWarn('r2.rollback_delete_failed', c, delErr, { key });
    });
    throw err;
  }

  await invalidateLibraryCaches(c);

  return c.json(
    {
      id: newId,
      name: filename,
      folder_id: folderId,
      oss_key: key,
      size: storedSize,
      ext,
      uploader,
      created_at: now,
      sort_order: newId,
    },
    201
  );
});

// 2. 轻量客户端预览异常/超时事件埋点（仅记录结构化日志，用于评估是否需要服务端转码）
app.post('/preview-events', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: '无效的事件负载' }, 400);
  }
  const event = String(body.event || '');
  const viewer = String(body.viewer || '');
  if (!ALLOWED_PREVIEW_EVENTS.has(event) || !ALLOWED_VIEWERS.has(viewer)) {
    return c.json({ error: '不支持的事件或预览器类型' }, 400);
  }
  const fileId = Number.isInteger(Number(body.file_id)) && Number(body.file_id) > 0 ? Number(body.file_id) : null;
  const ext = normalizeExt(body.ext).slice(0, 16);
  const detail = typeof body.detail === 'string' ? body.detail.slice(0, 160) : '';
  const size = Number.isFinite(Number(body.size)) && Number(body.size) >= 0 ? Number(body.size) : null;

  logWarn('preview.client_event', c, null, {
    file_id: fileId,
    ext,
    viewer,
    event,
    size,
    detail,
  });

  return c.body(null, 204);
});

// 3. 获取文件下载/预览 URL（仅 download=1 时记入下载日志）
app.get('/:id/url', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const file = await dbGet(c.env.DB, 'SELECT id, name, oss_key, ext, size FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  const isDownload = c.req.query('download') === '1';
  const publicBase = getPublicBase(c.env);
  let fullUrl;

  // 配置了 R2 自定义域（如 https://dl.zyxf.top）时优先边缘直出以节省 Worker CPU 与子请求；
  // 未配置公共下载域时回落到同源 /api/files/:id/raw 流式直出。
  if (publicBase) {
    fullUrl = buildFileDownloadUrl(file.oss_key, c.env, file.id);
  } else {
    const origin = new URL(c.req.url).origin;
    const safeExt = (file.ext || '').replace(/[^a-zA-Z0-9]/g, '');
    const filenameSuffix = safeExt ? `/${file.id}.${safeExt}` : '';
    fullUrl = `${origin}/api/files/${file.id}/raw${filenameSuffix}${isDownload ? '?download=1' : ''}`;
  }

  // 仅显式下载（?download=1）才记入 download_logs，预览请求不计入下载统计
  if (isDownload) {
    const clientIp = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || '';
    const ua = c.req.header('user-agent') || '';

    const logPromise = dbRun(
      c.env.DB,
      'INSERT INTO download_logs (file_id, file_name, oss_key, downloaded_at, ip, ua) VALUES (?, ?, ?, ?, ?, ?)',
      file.id,
      file.name,
      file.oss_key,
      Date.now(),
      clientIp,
      ua
    ).catch(() => {});

    try {
      c.executionCtx.waitUntil(logPromise);
    } catch {
      // 单元测试或本地调用未注入 executionCtx 时静默忽略
    }
  }

  return c.json({ url: fullUrl, name: file.name, ext: file.ext, size: file.size });
});

// 3.1 获取文件原生流（支持 R2 内网直出与 Range 分片预览）
const handleRawOptions = () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Range, Content-Type',
      'Access-Control-Max-Age': '86400',
    },
  });
};

app.options('/:id/raw', handleRawOptions);
app.options('/:id/raw/:filename', handleRawOptions);

const handleRaw = async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const file = await dbGet(c.env.DB, 'SELECT id, name, oss_key, ext, size FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  if (c.env.BUCKET) {
    const rangeHeader = c.req.header('range');
    const parsedRange = rangeHeader ? parseByteRangeHeader(rangeHeader) : null;

    if (parsedRange?.kind === 'invalid') {
      const total = Number.isFinite(file.size) ? file.size : '*';
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${total}`,
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        },
      });
    }

    const r2RangeOption =
      parsedRange?.kind === 'valid'
        ? parsedRange.suffix !== undefined
          ? { suffix: parsedRange.suffix }
          : parsedRange.end !== undefined
            ? { offset: parsedRange.start, length: parsedRange.end - parsedRange.start + 1 }
            : { offset: parsedRange.start }
        : undefined;

    const obj = await c.env.BUCKET.get(
      file.oss_key,
      r2RangeOption ? { range: r2RangeOption } : undefined
    );
    if (!obj) return c.json({ error: '对象在存储中不存在' }, 404);

    const totalSize = typeof obj.size === 'number' ? obj.size : Number(file.size || 0);
    let resolvedRange = null;

    if (r2RangeOption) {
      resolvedRange = resolveResponseRange(parsedRange, obj.range, totalSize);
      if (!resolvedRange || !obj.body) {
        await obj.body?.cancel?.().catch(() => {});
        return new Response(null, {
          status: 416,
          headers: {
            'Content-Range': `bytes */${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
          },
        });
      }
    }

    const headers = new Headers();
    obj.writeHttpMetadata?.(headers);
    if (obj.httpEtag) headers.set('etag', obj.httpEtag);
    headers.set('cache-control', 'public, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Range, Content-Type');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    headers.delete('X-Frame-Options');
    headers.delete('Cross-Origin-Opener-Policy');

    const ext = normalizeExt(file.ext);
    if (!headers.get('content-type') || headers.get('content-type') === 'application/octet-stream') {
      const detected = getContentType(ext);
      if (detected !== 'application/octet-stream') {
        headers.set('content-type', detected);
      }
    }

    const isDownload = c.req.query('download') === '1' || shouldForceDownload(ext);
    const disposition = isDownload ? 'attachment' : 'inline';
    headers.set('content-disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`);

    if (r2RangeOption && obj.range && resolvedRange) {
      const chunkLength = resolvedRange.end - resolvedRange.start + 1;
      headers.set('content-range', `bytes ${resolvedRange.start}-${resolvedRange.end}/${totalSize}`);
      headers.set('content-length', String(chunkLength));
      return new Response(obj.body, { status: 206, headers });
    }

    if (Number.isFinite(totalSize) && totalSize >= 0) {
      headers.set('content-length', String(totalSize));
    }

    return new Response(obj.body, {
      status: 200,
      headers,
    });
  }

  const url = buildFileDownloadUrl(file.oss_key, c.env, file.id);
  if (url && !url.startsWith('/')) {
    return c.redirect(url, 302);
  }
  return c.json({ error: '未绑定存储桶且未配置外部存储地址' }, 500);
};

app.get('/:id/raw', handleRaw);
app.get('/:id/raw/:filename', handleRaw);

// 4. 重命名或移动文件
app.patch('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const file = await dbGet(c.env.DB, 'SELECT id, folder_id, name, oss_key, ext FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const newName = body.name !== undefined ? String(body.name).trim() : file.name;
  const newFolderId = body.folder_id !== undefined
    ? (body.folder_id === null || body.folder_id === 0 ? null : parseInt(body.folder_id, 10))
    : file.folder_id;

  if (!newName) return c.json({ error: '文件名不能为空' }, 400);
  if (/[/\\]/.test(newName)) return c.json({ error: '文件名不能包含路径分隔符' }, 400);

  if (newFolderId !== null) {
    const targetFolder = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', newFolderId);
    if (!targetFolder) return c.json({ error: '目标文件夹不存在' }, 404);
  }

  // 查重
  const dup = newFolderId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id IS NULL AND name = ? AND id != ?', newName, id)
    : await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id = ? AND name = ? AND id != ?', newFolderId, newName, id);

  if (dup) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const prefix = c.env.R2_KEY_PREFIX || 'zyxf/';
  const newKey = await calculateObjectKey(c.env.DB, newFolderId, newName, prefix);

  // 如果 Key 变化，尝试在底层存储执行复制与删除
  if (newKey !== file.oss_key) {
    try {
      await copyStorageObject(file.oss_key, newKey, c.env);
      await deleteStorageObject(file.oss_key, c.env);
    } catch (err) {
      console.warn('存储对象搬迁跳过或失败:', err.message);
    }
  }

  const extMatch = newName.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';

  await dbRun(
    c.env.DB,
    'UPDATE files SET name = ?, folder_id = ?, oss_key = ?, ext = ? WHERE id = ?',
    newName,
    newFolderId,
    newKey,
    ext,
    id
  );
  await invalidateLibraryCaches(c);

  return c.json({ id, name: newName, folder_id: newFolderId, oss_key: newKey, ext });
});

// 5. 删除文件
app.delete('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const file = await dbGet(c.env.DB, 'SELECT id, oss_key FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  // 从存储中删除
  await deleteStorageObject(file.oss_key, c.env).catch((delErr) => {
    logWarn('r2.delete_failed', c, delErr, { key: file.oss_key });
  });
  // 从数据库中删除
  await dbRun(c.env.DB, 'DELETE FROM files WHERE id = ?', id);
  await invalidateLibraryCaches(c);

  return c.json({ ok: true, removed: id });
});

export default app;
