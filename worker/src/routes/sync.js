import { Hono } from 'hono';
import { dbAll, dbGet, dbRun, dbBatch } from '../db.js';
import { listStorageObjects } from '../storage.js';
import { invalidateLibraryCaches } from '../cache.js';

const app = new Hono();

app.post('/', async (c) => {
  const prefix = c.env.R2_KEY_PREFIX || c.env.OSS_KEY_PREFIX || 'zyxf/';
  const objects = await listStorageObjects(c.env, prefix);

  // 获取现存全部文件和文件夹
  const [dbFiles, dbFolders] = await Promise.all([
    dbAll(c.env.DB, 'SELECT id, folder_id, name, oss_key FROM files'),
    dbAll(c.env.DB, 'SELECT id, name, parent_id, sort_order FROM folders'),
  ]);

  const existingKeys = new Set(dbFiles.map((f) => f.oss_key));
  const storageKeys = new Set(objects.map((o) => o.key).filter((k) => !k.endsWith('/')));

  let added = 0;
  let removedFiles = 0;
  const removedFolderPaths = [];

  // 1. 查找存储有但 DB 没有的文件（新增）
  for (const obj of objects) {
    if (obj.key.endsWith('/')) continue; // 占位符跳过
    if (existingKeys.has(obj.key)) continue;

    // 解析路径
    const relativeKey = obj.key.startsWith(prefix) ? obj.key.slice(prefix.length) : obj.key;
    const segments = relativeKey.split('/').filter(Boolean);
    const filename = segments.pop();
    if (!filename) continue;

    let parentId = null;
    for (const seg of segments) {
      let f = await dbGet(
        c.env.DB,
        parentId === null
          ? 'SELECT id FROM folders WHERE parent_id IS NULL AND name = ?'
          : 'SELECT id FROM folders WHERE parent_id = ? AND name = ?',
        ...(parentId === null ? [seg] : [parentId, seg])
      );

      if (!f) {
        const now = Date.now();
        const r = await dbRun(
          c.env.DB,
          'INSERT INTO folders (name, parent_id, created_at, sort_order) VALUES (?, ?, ?, 0)',
          seg,
          parentId,
          now
        );
        parentId = r.lastInsertRowid;
        await dbRun(c.env.DB, 'UPDATE folders SET sort_order = ? WHERE id = ?', parentId, parentId);
      } else {
        parentId = f.id;
      }
    }

    const extMatch = filename.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const now = Date.now();

    const res = await dbRun(
      c.env.DB,
      `INSERT INTO files (folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, 'sync', ?, 0)`,
      parentId,
      filename,
      obj.key,
      obj.size || 0,
      ext ? `application/${ext}` : 'application/octet-stream',
      ext,
      now
    );
    await dbRun(c.env.DB, 'UPDATE files SET sort_order = ? WHERE id = ?', res.lastInsertRowid, res.lastInsertRowid);
    added += 1;
  }

  // 2. 查找 DB 有但存储已删除的文件（删除失联记录）
  for (const f of dbFiles) {
    if (!storageKeys.has(f.oss_key)) {
      await dbRun(c.env.DB, 'DELETE FROM files WHERE id = ?', f.id);
      removedFiles += 1;
    }
  }

  await invalidateLibraryCaches(c);

  return c.json({
    scanned: objects.length,
    added,
    removed: {
      files: removedFiles,
      folder_paths: removedFolderPaths,
    },
    repaired_files: 0,
  });
});

export default app;
