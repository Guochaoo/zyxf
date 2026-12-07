import { Hono } from 'hono';
import { dbAll, dbGet, dbRun } from '../db.js';
import { requireAdmin } from '../auth.js';
import { buildUploadTarget, buildFileDownloadUrl, getPublicBase, deleteStorageObject, copyStorageObject } from '../storage.js';
import { invalidateLibraryCaches } from '../cache.js';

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

// 1. 获取直传 URL
app.post('/upload-url', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const filename = String(body.filename || '').trim().normalize('NFC');
  const folderId = parseOptionalFolderId(body.folder_id);

  if (!filename) return c.json({ error: '文件名不能为空' }, 400);
  if (/[\/\\]/.test(filename)) return c.json({ error: '文件名不能包含路径分隔符' }, 400);
  if (Number.isNaN(folderId)) return c.json({ error: '无效的文件夹 ID' }, 400);

  if (folderId !== null) {
    const folder = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', folderId);
    if (!folder) return c.json({ error: '目标文件夹不存在' }, 404);
  }

  // 查重（同目录下文件名查重 + 存储 key 查重）
  const dup = folderId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id IS NULL AND name = ?', filename)
    : await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id = ? AND name = ?', folderId, filename);

  if (dup) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const prefix = c.env.R2_KEY_PREFIX || c.env.OSS_KEY_PREFIX || 'zyxf/';
  const key = await calculateObjectKey(c.env.DB, folderId, filename, prefix);

  const dupKey = await dbGet(c.env.DB, 'SELECT id FROM files WHERE oss_key = ?', key);
  if (dupKey) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const target = await buildUploadTarget(key, c.env);
  return c.json(target);
});

// 2. 注册已上传文件
app.post('/', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim().normalize('NFC');
  const ossKey = String(body.oss_key || '').trim();
  const rawSize = body.size;
  const size = typeof rawSize === 'boolean' || rawSize === null || rawSize === '' ? NaN : Number(rawSize);
  const folderId = parseOptionalFolderId(body.folder_id);

  if (!name || !ossKey || !Number.isInteger(size) || size < 0) {
    return c.json({ error: '无效的文件参数' }, 400);
  }
  if (/[\/\\]/.test(name)) return c.json({ error: '文件名不能包含路径分隔符' }, 400);
  if (Number.isNaN(folderId)) return c.json({ error: '无效的文件夹 ID' }, 400);

  if (folderId !== null) {
    const folder = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', folderId);
    if (!folder) return c.json({ error: '目标文件夹不存在' }, 404);
  }

  // 查重
  const dupKey = await dbGet(c.env.DB, 'SELECT id FROM files WHERE oss_key = ?', ossKey);
  if (dupKey) return c.json({ error: '文件已注册' }, 409);

  const dupName = folderId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id IS NULL AND name = ?', name)
    : await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id = ? AND name = ?', folderId, name);
  if (dupName) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const extMatch = name.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : '';
  const uploader = c.get('user')?.username || 'admin';
  const now = Date.now();

  const res = await dbRun(
    c.env.DB,
    `INSERT INTO files (folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    folderId,
    name,
    ossKey,
    size,
    getContentType(ext),
    ext,
    uploader,
    now
  );

  const newId = res.lastInsertRowid;
  await dbRun(c.env.DB, 'UPDATE files SET sort_order = ? WHERE id = ?', newId, newId);
  await invalidateLibraryCaches(c);

  return c.json(
    {
      id: newId,
      name,
      folder_id: folderId,
      oss_key: ossKey,
      size,
      ext,
      uploader,
      created_at: now,
      sort_order: newId,
    },
    201
  );
});

// 3. 获取文件下载/预览 URL 并记账
app.get('/:id/url', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件 ID' }, 400);

  const file = await dbGet(c.env.DB, 'SELECT id, name, oss_key, ext, size FROM files WHERE id = ?', id);
  if (!file) return c.json({ error: '文件不存在' }, 404);

  const isDownload = c.req.query('download') === '1';
  const publicBase = getPublicBase(c.env);
  let fullUrl = '';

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

  const clientIp = c.req.header('cf-connecting-ip') || c.req.header('x-forwarded-for') || '';
  const ua = c.req.header('user-agent') || '';

  // 记账（异步非阻塞执行）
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

  return c.json({ url: fullUrl, name: file.name, ext: file.ext, size: file.size });
});

// 3.1 获取文件原生流（支持 R2 内网直出与 Range 分片预览）
const handleRawOptions = (c) => {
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
  if (/[\/\\]/.test(newName)) return c.json({ error: '文件名不能包含路径分隔符' }, 400);

  if (newFolderId !== null) {
    const targetFolder = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', newFolderId);
    if (!targetFolder) return c.json({ error: '目标文件夹不存在' }, 404);
  }

  // 查重
  const dup = newFolderId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id IS NULL AND name = ? AND id != ?', newName, id)
    : await dbGet(c.env.DB, 'SELECT id FROM files WHERE folder_id = ? AND name = ? AND id != ?', newFolderId, newName, id);

  if (dup) return c.json({ error: '此文件夹中已存在同名文件' }, 409);

  const prefix = c.env.R2_KEY_PREFIX || c.env.OSS_KEY_PREFIX || 'zyxf/';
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
  await deleteStorageObject(file.oss_key, c.env).catch(() => {});
  // 从数据库中删除
  await dbRun(c.env.DB, 'DELETE FROM files WHERE id = ?', id);
  await invalidateLibraryCaches(c);

  return c.json({ ok: true, removed: id });
});

// 6. 清理未完成上传的废弃对象
app.post('/cleanup-upload', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const ossKey = String(body.oss_key || '').trim();
  if (!ossKey) return c.json({ error: '缺少 oss_key' }, 400);

  // 必须确保该 key 没有被成功落库的文件所引用
  const file = await dbGet(c.env.DB, 'SELECT id FROM files WHERE oss_key = ?', ossKey);
  if (file) {
    return c.json({ error: '已入库文件不可清理' }, 400);
  }

  await deleteStorageObject(ossKey, c.env).catch(() => {});
  return c.json({ ok: true });
});

export default app;
