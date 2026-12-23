import { Hono } from 'hono';
import { requireAdmin } from '../auth.js';
import { dbAll, dbGet, dbRun, hasPreviewKeyColumn } from '../db.js';
import { listStorageAndPreviews } from '../storage.js';
import { invalidateLibraryCaches } from '../cache.js';

const app = new Hono();

export async function syncBucketToD1(env) {
  const prefix = env.R2_KEY_PREFIX || 'zyxf/';
  const { objects, previews: previewMap } = await listStorageAndPreviews(env, prefix);

  const hasPreviewCol = await hasPreviewKeyColumn(env.DB);
  const dbFiles = await dbAll(
    env.DB,
    hasPreviewCol
      ? 'SELECT id, folder_id, name, oss_key, preview_key FROM files'
      : 'SELECT id, folder_id, name, oss_key FROM files'
  );
  const existingKeys = new Set(dbFiles.map((f) => f.oss_key));
  const storageKeys = new Set(objects.map((o) => o.key).filter((k) => !k.endsWith('/')));

  let addedFiles = 0;
  let addedFolders = 0;
  let removedFiles = 0;
  let repairedFiles = 0;
  const removedFolderPaths = [];

  // 1. 查找存储有但 DB 没有的文件（新增）
  for (const obj of objects) {
    if (obj.key.endsWith('/')) continue; // 占位符跳过
    if (existingKeys.has(obj.key)) continue;

    const relativeKey = obj.key.startsWith(prefix) ? obj.key.slice(prefix.length) : obj.key;
    const segments = relativeKey.split('/').filter(Boolean);
    const filename = segments.pop();
    if (!filename) continue;

    let parentId = null;
    for (const seg of segments) {
      const f = await dbGet(
        env.DB,
        parentId === null
          ? 'SELECT id FROM folders WHERE parent_id IS NULL AND name = ?'
          : 'SELECT id FROM folders WHERE parent_id = ? AND name = ?',
        ...(parentId === null ? [seg] : [parentId, seg])
      );

      if (!f) {
        const now = Date.now();
        const r = await dbRun(
          env.DB,
          'INSERT INTO folders (name, parent_id, created_at, sort_order) VALUES (?, ?, ?, 0)',
          seg,
          parentId,
          now
        );
        parentId = r.lastInsertRowid;
        await dbRun(env.DB, 'UPDATE folders SET sort_order = ? WHERE id = ?', parentId, parentId);
        addedFolders += 1;
      } else {
        parentId = f.id;
      }
    }

    const extMatch = filename.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const now = Date.now();
    const previewKey = previewMap.get(obj.key) || null;

    const res = hasPreviewCol
      ? await dbRun(
          env.DB,
          `INSERT INTO files (folder_id, name, oss_key, preview_key, size, mime_type, ext, uploader, created_at, sort_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'sync', ?, 0)`,
          parentId,
          filename,
          obj.key,
          previewKey,
          obj.size || 0,
          ext ? `application/${ext}` : 'application/octet-stream',
          ext,
          now
        )
      : await dbRun(
          env.DB,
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
    await dbRun(env.DB, 'UPDATE files SET sort_order = ? WHERE id = ?', res.lastInsertRowid, res.lastInsertRowid);
    addedFiles += 1;
  }

  // 2. 查找 DB 有但存储已删除的文件（删除失联记录），并同步对账 preview_key
  for (const f of dbFiles) {
    if (!storageKeys.has(f.oss_key)) {
      await dbRun(env.DB, 'DELETE FROM files WHERE id = ?', f.id);
      removedFiles += 1;
      continue;
    }
    if (hasPreviewCol) {
      const desiredPreview = previewMap.get(f.oss_key) || null;
      const currentPreview = f.preview_key || null;
      if (desiredPreview !== currentPreview) {
        await dbRun(env.DB, 'UPDATE files SET preview_key = ? WHERE id = ?', desiredPreview, f.id);
        repairedFiles += 1;
      }
    }
  }

  return {
    scanned: objects.length,
    added: {
      folders: addedFolders,
      files: addedFiles,
    },
    removed: {
      files: removedFiles,
      folders: removedFolderPaths.length,
      folder_paths: removedFolderPaths,
    },
    repaired_files: repairedFiles,
  };
}

app.post('/', requireAdmin, async (c) => {
  const result = await syncBucketToD1(c.env);
  await invalidateLibraryCaches(c);
  return c.json(result);
});

export default app;
