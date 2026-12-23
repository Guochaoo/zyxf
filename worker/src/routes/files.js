import { Hono } from 'hono';
import { dbGet, dbRun, hasPreviewKeyColumn } from '../db.js';
import { requireAdmin } from '../auth.js';
import { BLOCKED_EXTS, normalizeExt } from '../extPolicy.js';
import {
  buildFileDownloadUrl,
  buildPreviewKey,
  copyStorageObject,
  deleteStorageObject,
  getPublicBase,
  putStorageObject,
} from '../storage.js';
import { invalidateLibraryCaches } from '../cache.js';
import { MAX_UPLOAD_BYTES } from '../constants.js';
import { logWarn } from '../logger.js';

const app = new Hono();

const MIME_MAP = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  json: 'application/json; charset=utf-8',
};

const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'c', 'cpp', 'cc', 'cxx', 'h', 'hpp',
  'py', 'java', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'scss',
  'sql', 'sh', 'bash', 'bat', 'cmd', 'tex', 'log', 'ini', 'conf', 'env', 'toml', 'yaml', 'yml', 'xml'
]);

function getContentType(ext) {
  const e = (ext || '').toLowerCase();
  if (MIME_MAP[e]) return MIME_MAP[e];
  if (TEXT_EXTS.has(e)) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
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
  if (ext && BLOCKED_EXTS.has(ext)) {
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

// 3. 获取文件下载/预览 URL（仅 download=1 时记入下载日志）
app.get('/:id/url', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const file = await dbGet(
    c.env.DB,
    hasPreviewCol
      ? 'SELECT id, name, oss_key, preview_key, ext, size FROM files WHERE id = ?'
      : 'SELECT id, name, oss_key, ext, size FROM files WHERE id = ?',
    id
  );
  if (!file) return c.json({ error: '文件不存在' }, 404);

  const isDownload = c.req.query('download') === '1';
  const publicBase = getPublicBase(c.env);
  let fullUrl;
  let previewUrl = null;

  // 配置了 R2 自定义域（如 https://dl.zyxf.top）时优先边缘直出以节省 Worker CPU 与子请求；
  // 未配置公共下载域时回落到同源 /api/files/:id/raw 流式直出。
  if (publicBase) {
    fullUrl = buildFileDownloadUrl(file.oss_key, c.env, file.id);
    if (file.preview_key) {
      previewUrl = buildFileDownloadUrl(file.preview_key, c.env, file.id);
    }
  } else {
    const origin = new URL(c.req.url).origin;
    const safeExt = (file.ext || '').replace(/[^a-zA-Z0-9]/g, '');
    const filenameSuffix = safeExt ? `/${file.id}.${safeExt}` : '';
    fullUrl = `${origin}/api/files/${file.id}/raw${filenameSuffix}${isDownload ? '?download=1' : ''}`;
    if (file.preview_key) {
      previewUrl = `${origin}/api/files/${file.id}/preview-raw/${file.id}.pdf`;
    }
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

  return c.json({
    url: fullUrl,
    name: file.name,
    ext: file.ext,
    size: file.size,
    ...(previewUrl ? { preview_url: previewUrl, preview_ext: 'pdf' } : {}),
  });
});

// 3.0 上传/更新文件的影子 PDF 预览（管理员，存放在 .preview/ 下供 Office 文件秒开 PDF 预览）
app.put('/:id/preview', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  if (!(await hasPreviewKeyColumn(c.env.DB))) {
    return c.json({ error: '数据库尚未迁移 preview_key 列，请先执行 worker/migrations/003_preview_key.sql' }, 503);
  }

  const file = await dbGet(c.env.DB, 'SELECT id, name, oss_key, preview_key FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  const contentLengthHeader = c.req.header('content-length');
  const declaredSize = contentLengthHeader !== undefined && contentLengthHeader !== ''
    ? Number(contentLengthHeader)
    : 0;
  if (!Number.isFinite(declaredSize) || declaredSize < 0) {
    return c.json({ error: '无效的文件大小' }, 400);
  }
  if (declaredSize > MAX_UPLOAD_BYTES) {
    return c.json({ error: '单文件大小不能超过 100 MB' }, 413);
  }

  const prefix = c.env.R2_KEY_PREFIX || 'zyxf/';
  const previewKey = buildPreviewKey(file.oss_key, prefix);
  if (!previewKey) return c.json({ error: '无法计算预览对象键' }, 500);

  const putResult = await putStorageObject(previewKey, c.req.raw.body, c.env, {
    contentType: 'application/pdf',
  });
  const storedSize = typeof putResult?.size === 'number' ? putResult.size : declaredSize;

  if (file.preview_key && file.preview_key !== previewKey) {
    await deleteStorageObject(file.preview_key, c.env).catch(() => {});
  }

  await dbRun(c.env.DB, 'UPDATE files SET preview_key = ? WHERE id = ?', previewKey, id);
  await invalidateLibraryCaches(c);

  return c.json({ id, preview_key: previewKey, size: storedSize }, 200);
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
    const obj = await c.env.BUCKET.get(file.oss_key, {
      range: rangeHeader ? c.req.raw.headers : undefined,
    });
    if (!obj) return c.json({ error: '对象在存储中不存在' }, 404);

    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('cache-control', 'public, max-age=31536000, immutable');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Range, Content-Type');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    headers.delete('X-Frame-Options');
    headers.delete('Cross-Origin-Opener-Policy');

    // 确保 content-type 正确
    const ext = (file.ext || '').toLowerCase();
    if (!headers.get('content-type') || headers.get('content-type') === 'application/octet-stream') {
      const detected = getContentType(ext);
      if (detected !== 'application/octet-stream') {
        headers.set('content-type', detected);
      }
    }

    if (!rangeHeader && obj.size) {
      headers.set('content-length', String(obj.size));
    }

    const isDownload = c.req.query('download') === '1' || ['zip', 'rar', '7z', 'tar', 'gz', 'exe'].includes(ext);
    const disposition = isDownload ? 'attachment' : 'inline';
    headers.set('content-disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`);

    const status = rangeHeader ? 206 : 200;
    return new Response(obj.body, {
      status,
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

// 3.2 获取影子 PDF 预览流（未配公共下载域时兜底，支持 Range 与 CORS）
app.options('/:id/preview-raw', handleRawOptions);
app.options('/:id/preview-raw/:filename', handleRawOptions);

const handlePreviewRaw = async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  if (!(await hasPreviewKeyColumn(c.env.DB))) {
    return c.json({ error: '预览文件不存在' }, 404);
  }

  const file = await dbGet(c.env.DB, 'SELECT id, name, preview_key FROM files WHERE id = ?', id);
  if (!file || !file.preview_key) return c.json({ error: '预览文件不存在' }, 404);

  if (c.env.BUCKET) {
    const rangeHeader = c.req.header('range');
    const obj = await c.env.BUCKET.get(file.preview_key, {
      range: rangeHeader ? c.req.raw.headers : undefined,
    });
    if (!obj) return c.json({ error: '预览对象在存储中不存在' }, 404);

    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('content-type', 'application/pdf');
    headers.set('cache-control', 'public, max-age=31536000, immutable');
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Range, Content-Type');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    headers.delete('X-Frame-Options');
    headers.delete('Cross-Origin-Opener-Policy');
    if (!rangeHeader && obj.size) headers.set('content-length', String(obj.size));
    const pdfName = `${file.name.replace(/\.[^.]+$/, '')}.pdf`;
    headers.set('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(pdfName)}`);
    return new Response(obj.body, { status: rangeHeader ? 206 : 200, headers });
  }

  const url = buildFileDownloadUrl(file.preview_key, c.env, file.id);
  if (url && !url.startsWith('/')) return c.redirect(url, 302);
  return c.json({ error: '未绑定存储桶且未配置外部存储地址' }, 500);
};

app.get('/:id/preview-raw', handlePreviewRaw);
app.get('/:id/preview-raw/:filename', handlePreviewRaw);

// 4. 重命名或移动文件
app.patch('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const file = await dbGet(
    c.env.DB,
    hasPreviewCol
      ? 'SELECT id, folder_id, name, oss_key, preview_key, ext FROM files WHERE id = ?'
      : 'SELECT id, folder_id, name, oss_key, ext FROM files WHERE id = ?',
    id
  );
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
  let newPreviewKey = file.preview_key || null;

  // 如果 Key 变化，尝试在底层存储执行复制与删除（连同影子 PDF 预览一并搬迁）
  if (newKey !== file.oss_key) {
    try {
      await copyStorageObject(file.oss_key, newKey, c.env);
      await deleteStorageObject(file.oss_key, c.env);
    } catch (err) {
      console.warn('存储对象搬迁跳过或失败:', err.message);
    }
    if (file.preview_key) {
      const targetPreview = buildPreviewKey(newKey, prefix);
      if (targetPreview && targetPreview !== file.preview_key) {
        try {
          await copyStorageObject(file.preview_key, targetPreview, c.env);
          await deleteStorageObject(file.preview_key, c.env);
          newPreviewKey = targetPreview;
        } catch (err) {
          console.warn('影子预览对象搬迁跳过或失败:', err.message);
        }
      }
    }
  }

  const extMatch = newName.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';

  if (hasPreviewCol) {
    await dbRun(
      c.env.DB,
      'UPDATE files SET name = ?, folder_id = ?, oss_key = ?, preview_key = ?, ext = ? WHERE id = ?',
      newName,
      newFolderId,
      newKey,
      newPreviewKey,
      ext,
      id
    );
  } else {
    await dbRun(
      c.env.DB,
      'UPDATE files SET name = ?, folder_id = ?, oss_key = ?, ext = ? WHERE id = ?',
      newName,
      newFolderId,
      newKey,
      ext,
      id
    );
  }
  await invalidateLibraryCaches(c);

  return c.json({ id, name: newName, folder_id: newFolderId, oss_key: newKey, preview_key: newPreviewKey, ext });
});

// 5. 删除文件
app.delete('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const file = await dbGet(
    c.env.DB,
    hasPreviewCol
      ? 'SELECT id, oss_key, preview_key FROM files WHERE id = ?'
      : 'SELECT id, oss_key FROM files WHERE id = ?',
    id
  );
  if (!file) return c.json({ error: '文件不存在' }, 404);

  // 从存储中删除原文件及影子 PDF
  await deleteStorageObject(file.oss_key, c.env).catch((delErr) => {
    logWarn('r2.delete_failed', c, delErr, { key: file.oss_key });
  });
  if (file.preview_key) {
    await deleteStorageObject(file.preview_key, c.env).catch((delErr) => {
      logWarn('r2.preview_delete_failed', c, delErr, { key: file.preview_key });
    });
  }
  // 从数据库中删除
  await dbRun(c.env.DB, 'DELETE FROM files WHERE id = ?', id);
  await invalidateLibraryCaches(c);

  return c.json({ ok: true, removed: id });
});

export default app;
