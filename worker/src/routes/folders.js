import { Hono } from 'hono';
import { dbAll, dbGet, dbRun, dbBatch, hasPreviewKeyColumn } from '../db.js';
import { requireAdmin } from '../auth.js';
import { readEdgeCache, respondWithEdgeCache, invalidateLibraryCaches } from '../cache.js';
import { FOLDER_BATCH_SIZE, TREE_CACHE_TTL_SEC } from '../constants.js';
import { buildPreviewKey, copyStorageObject, deleteStorageObject } from '../storage.js';
import { logWarn } from '../logger.js';

const app = new Hono();

function cleanPathSeg(s) {
  // eslint-disable-next-line no-control-regex
  return String(s || '').normalize('NFC').replace(/[\\/\u0000-\u001f\u007f]/g, '-').trim().replace(/^\.+$/, '_');
}

function collectSubtreeIds(allFolders, rootId) {
  const byParent = new Map();
  for (const f of allFolders) {
    const pid = f.parent_id ?? null;
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(f.id);
  }
  const ids = [];
  const seen = new Set();
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    ids.push(cur);
    for (const childId of byParent.get(cur) || []) stack.push(childId);
  }
  return ids;
}

function buildKeyFromFolderMap(folderById, folderId, filename, prefix = 'zyxf/') {
  const cleanPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
  const parts = cleanPrefix ? [cleanPrefix] : [];
  const chain = [];
  const seen = new Set();
  let cur = folderId ? folderById.get(folderId) : null;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cleanPathSeg(cur.name));
    cur = cur.parent_id ? folderById.get(cur.parent_id) : null;
  }
  parts.push(...chain, cleanPathSeg(filename));
  return parts.join('/');
}

async function listFilesInFolders(db, folderIds, hasPreviewCol = true) {
  const out = [];
  const selectCols = hasPreviewCol
    ? 'id, folder_id, name, oss_key, preview_key'
    : 'id, folder_id, name, oss_key';
  for (let i = 0; i < folderIds.length; i += FOLDER_BATCH_SIZE) {
    const chunk = folderIds.slice(i, i + FOLDER_BATCH_SIZE);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await dbAll(
      db,
      `SELECT ${selectCols} FROM files WHERE folder_id IN (${placeholders})`,
      ...chunk
    );
    out.push(...rows);
  }
  return out;
}

// 获取整棵目录树（供前端侧边栏与完整导航使用，格式与 Node 版 getFolderTreePayload 一致）
app.get('/tree', async (c) => {
  const cached = await readEdgeCache(c, '/api/folders/tree');
  if (cached) return cached;

  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const folders = await dbAll(c.env.DB, 'SELECT id, name, parent_id, sort_order FROM folders');
  const files = await dbAll(
    c.env.DB,
    hasPreviewCol
      ? 'SELECT id, name, ext, size, folder_id, sort_order, preview_key FROM files'
      : 'SELECT id, name, ext, size, folder_id, sort_order FROM files'
  );

  const cellCompare = (a, b) => {
    const soA = typeof a.sort_order === 'number' ? a.sort_order : 0;
    const soB = typeof b.sort_order === 'number' ? b.sort_order : 0;
    if (soA !== soB) return soA - soB;
    const an = String(a.name || '').toLowerCase();
    const bn = String(b.name || '').toLowerCase();
    if (an < bn) return -1;
    if (an > bn) return 1;
    return (a.id || 0) - (b.id || 0);
  };

  const childrenOf = new Map();
  for (const f of folders) {
    const pid = f.parent_id ?? null;
    if (!childrenOf.has(pid)) childrenOf.set(pid, []);
    childrenOf.get(pid).push(f);
  }

  const filesOf = new Map();
  for (const f of files) {
    const fid = f.folder_id ?? null;
    if (!filesOf.has(fid)) filesOf.set(fid, []);
    filesOf.get(fid).push(f);
  }

  const nodeFiles = (f) => ({
    id: f.id,
    name: f.name,
    ext: f.ext,
    size: f.size,
    folder_id: f.folder_id,
    ...(f.preview_key ? { has_preview: true } : {}),
  });

  const build = (parentId) => {
    const rows = (childrenOf.get(parentId) || []).slice().sort(cellCompare);
    return rows.map((f) => ({
      id: f.id,
      name: f.name,
      children: build(f.id),
      files: (filesOf.get(f.id) || []).slice().sort(cellCompare).map(nodeFiles),
    }));
  };

  const rootFiles = (filesOf.get(null) || []).slice().sort(cellCompare).map(nodeFiles);
  return respondWithEdgeCache(c, '/api/folders/tree', { tree: build(null), files: rootFiles }, TREE_CACHE_TTL_SEC);
});

// 辅助函数：通过递归 CTE 计算一组文件夹的后代文件累计总大小
async function computeFolderSizes(db, folderIds) {
  if (!folderIds || !folderIds.length) return {};
  const map = {};
  const BATCH_SIZE = FOLDER_BATCH_SIZE;
  for (let i = 0; i < folderIds.length; i += BATCH_SIZE) {
    const chunk = folderIds.slice(i, i + BATCH_SIZE);
    const placeholders = chunk.map(() => '?').join(',');
    const sql = `
      WITH RECURSIVE sub(root_id, id) AS (
        SELECT id AS root_id, id FROM folders WHERE id IN (${placeholders})
        UNION ALL
        SELECT s.root_id, f.id FROM folders f JOIN sub s ON f.parent_id = s.id
      )
      SELECT s.root_id AS id, COALESCE(SUM(fl.size), 0) AS size
      FROM sub s
      LEFT JOIN files fl ON fl.folder_id = s.id
      GROUP BY s.root_id
    `;
    const rows = await dbAll(db, sql, ...chunk);
    for (const r of rows) {
      map[r.id] = r.size || 0;
    }
  }
  return map;
}

// 获取指定目录下的内容（子目录、文件、面包屑）
app.get('/:id/contents', async (c) => {
  const rawId = c.req.param('id');
  const folderId = rawId === '0' || rawId === 'null' ? null : parseInt(rawId, 10);
  if (folderId !== null && Number.isNaN(folderId)) {
    return c.json({ error: '无效的文件夹 ID' }, 400);
  }

  let folder = null;
  const breadcrumbs = [];

  if (folderId !== null) {
    folder = await dbGet(c.env.DB, 'SELECT id, name, parent_id, sort_order FROM folders WHERE id = ?', folderId);
    if (!folder) return c.json({ error: '文件夹不存在' }, 404);

    // 向上追溯面包屑
    let curr = folder;
    const visited = new Set();
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      breadcrumbs.unshift({ id: curr.id, name: curr.name });
      if (curr.parent_id) {
        curr = await dbGet(c.env.DB, 'SELECT id, name, parent_id FROM folders WHERE id = ?', curr.parent_id);
      } else {
        break;
      }
    }
  }

  const sort = c.req.query('sort') || 'manual';
  const order = (c.req.query('order') || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const isSizeSort = sort === 'size';
  const isNameSort = sort === 'name';
  const isManualSort = sort === 'manual';

  let folderOrderSql = 'sort_order ASC, id ASC';
  let fileOrderSql = 'sort_order ASC, id ASC';

  if (isNameSort) {
    folderOrderSql = `name COLLATE NOCASE ${order}, id ASC`;
    fileOrderSql = `name COLLATE NOCASE ${order}, id ASC`;
  } else if (sort === 'created_at') {
    folderOrderSql = `created_at ${order}, id ASC`;
    fileOrderSql = `created_at ${order}, id ASC`;
  } else if (isSizeSort) {
    folderOrderSql = 'name COLLATE NOCASE ASC, id ASC';
    fileOrderSql = `size ${order}, id ASC`;
  }

  const parentClause = folderId === null ? 'parent_id IS NULL' : 'parent_id = ?';
  const fileClause = folderId === null ? 'folder_id IS NULL' : 'folder_id = ?';
  const queryArgs = folderId === null ? [] : [folderId];

  const folders = (await dbAll(
    c.env.DB,
    `SELECT id, name, parent_id, sort_order, created_at FROM folders WHERE ${parentClause} ORDER BY ${folderOrderSql}`,
    ...queryArgs
  )).map((f) => ({ ...f, type: 'folder' }));

  // 计算每个文件夹的后代文件总大小（递归累加）
  const sizeMap = await computeFolderSizes(c.env.DB, folders.map((f) => f.id));
  for (const f of folders) {
    f.size = sizeMap[f.id] || 0;
  }

  if (isSizeSort) {
    folders.sort((a, b) => {
      const diff = a.size - b.size;
      if (diff !== 0) return order === 'DESC' ? -diff : diff;
      return String(a.name || '').localeCompare(String(b.name || ''), 'zh');
    });
  }

  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const fileSelectCols = hasPreviewCol
    ? 'id, folder_id, name, oss_key, preview_key, size, mime_type, ext, uploader, created_at, sort_order'
    : 'id, folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order';
  const files = (await dbAll(
    c.env.DB,
    `SELECT ${fileSelectCols} FROM files WHERE ${fileClause} ORDER BY ${fileOrderSql}`,
    ...queryArgs
  )).map((f) => ({ ...f, has_preview: Boolean(f.preview_key), type: 'file' }));

  return c.json({
    folder: folder
      ? { id: folder.id, name: folder.name, parent_id: folder.parent_id ?? null }
      : { id: 0, name: '根目录', parent_id: null },
    breadcrumb: breadcrumbs,
    breadcrumbs,
    folders,
    files,
    ...(isManualSort
      ? {
          items: [...folders, ...files].sort(
            (a, b) => (a.sort_order || 0) - (b.sort_order || 0) || (a.id || 0) - (b.id || 0)
          ),
        }
      : {}),
    total: folders.length + files.length,
  });
});

// 创建文件夹
app.post('/', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  const parentId = body.parent_id === undefined || body.parent_id === null || body.parent_id === 0 ? null : parseInt(body.parent_id, 10);

  if (!name) return c.json({ error: '文件夹名称不能为空' }, 400);
  if (/[/\\]/.test(name)) return c.json({ error: '文件夹名称不能包含路径分隔符' }, 400);

  if (parentId !== null) {
    const parent = await dbGet(c.env.DB, 'SELECT id FROM folders WHERE id = ?', parentId);
    if (!parent) return c.json({ error: '父级文件夹不存在' }, 404);
  }

  // 查重
  const dup = parentId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM folders WHERE parent_id IS NULL AND name = ?', name)
    : await dbGet(c.env.DB, 'SELECT id FROM folders WHERE parent_id = ? AND name = ?', parentId, name);

  if (dup) return c.json({ error: '同级目录下已存在同名文件夹' }, 409);

  const now = Date.now();
  const res = await dbRun(
    c.env.DB,
    'INSERT INTO folders (name, parent_id, created_at, sort_order) VALUES (?, ?, ?, 0)',
    name,
    parentId,
    now
  );

  const newId = res.lastInsertRowid;
  await dbRun(c.env.DB, 'UPDATE folders SET sort_order = ? WHERE id = ?', newId, newId);
  await invalidateLibraryCaches(c);

  return c.json({ id: newId, name, parent_id: parentId, created_at: now, sort_order: newId }, 201);
});

// 重命名或移动文件夹
app.patch('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件夹 ID' }, 400);

  const folder = await dbGet(c.env.DB, 'SELECT id, name, parent_id FROM folders WHERE id = ?', id);
  if (!folder) return c.json({ error: '文件夹不存在' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const newName = body.name !== undefined ? String(body.name).trim() : folder.name;
  const newParentId = body.parent_id !== undefined
    ? (body.parent_id === null || body.parent_id === 0 ? null : parseInt(body.parent_id, 10))
    : folder.parent_id;

  if (!newName) return c.json({ error: '名称不能为空' }, 400);
  if (/[/\\]/.test(newName)) return c.json({ error: '文件夹名称不能包含路径分隔符' }, 400);

  // 防环检测
  if (newParentId === id) return c.json({ error: '不能将文件夹移动到自己内部' }, 400);
  if (newParentId !== null) {
    let check = await dbGet(c.env.DB, 'SELECT id, parent_id FROM folders WHERE id = ?', newParentId);
    if (!check) return c.json({ error: '目标父文件夹不存在' }, 404);
    while (check) {
      if (check.id === id) return c.json({ error: '不能将文件夹移动到其子文件夹中' }, 400);
      if (check.parent_id) {
        check = await dbGet(c.env.DB, 'SELECT id, parent_id FROM folders WHERE id = ?', check.parent_id);
      } else {
        break;
      }
    }
  }

  // 查重
  const dup = newParentId === null
    ? await dbGet(c.env.DB, 'SELECT id FROM folders WHERE parent_id IS NULL AND name = ? AND id != ?', newName, id)
    : await dbGet(c.env.DB, 'SELECT id FROM folders WHERE parent_id = ? AND name = ? AND id != ?', newParentId, newName, id);

  if (dup) return c.json({ error: '同级目录下已存在同名文件夹' }, 409);

  const pathChanged = newName !== folder.name || newParentId !== folder.parent_id;
  await dbRun(c.env.DB, 'UPDATE folders SET name = ?, parent_id = ? WHERE id = ?', newName, newParentId, id);

  let migratedFiles = 0;
  if (pathChanged) {
    const allFolders = await dbAll(c.env.DB, 'SELECT id, name, parent_id FROM folders');
    const folderById = new Map(allFolders.map((f) => [f.id, f]));
    folderById.set(id, { id, name: newName, parent_id: newParentId });
    const subtreeIds = collectSubtreeIds([...folderById.values()], id);
    const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
    const affectedFiles = await listFilesInFolders(c.env.DB, subtreeIds, hasPreviewCol);
    const prefix = c.env.R2_KEY_PREFIX || 'zyxf/';
    const updates = [];

    for (const f of affectedFiles) {
      const newKey = buildKeyFromFolderMap(folderById, f.folder_id, f.name, prefix);
      if (!newKey || newKey === f.oss_key) continue;
      let newPreviewKey = f.preview_key || null;
      try {
        if (f.oss_key) {
          await copyStorageObject(f.oss_key, newKey, c.env);
          await deleteStorageObject(f.oss_key, c.env);
        }
      } catch (err) {
        logWarn('r2.folder_move_copy_failed', c, err, { fileId: f.id, from: f.oss_key, to: newKey });
        continue;
      }
      if (f.preview_key) {
        const targetPreview = buildPreviewKey(newKey, prefix);
        if (targetPreview && targetPreview !== f.preview_key) {
          try {
            await copyStorageObject(f.preview_key, targetPreview, c.env);
            await deleteStorageObject(f.preview_key, c.env);
            newPreviewKey = targetPreview;
          } catch (err) {
            logWarn('r2.folder_move_preview_failed', c, err, { fileId: f.id, from: f.preview_key, to: targetPreview });
          }
        }
      }
      updates.push(
        hasPreviewCol
          ? {
              sql: 'UPDATE files SET oss_key = ?, preview_key = ? WHERE id = ?',
              params: [newKey, newPreviewKey, f.id],
            }
          : {
              sql: 'UPDATE files SET oss_key = ? WHERE id = ?',
              params: [newKey, f.id],
            }
      );
      migratedFiles += 1;
    }

    if (updates.length > 0) {
      await dbBatch(c.env.DB, updates);
    }
  }

  await invalidateLibraryCaches(c);

  return c.json({ id, name: newName, parent_id: newParentId, migrated_files: migratedFiles });
});

// 重新排序
app.post('/reorder', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const order = Array.isArray(body.order) ? body.order : [];

  if (order.length === 0) return c.json({ ok: true });

  const statements = [];
  order.forEach((item, index) => {
    if (item.type === 'folder') {
      statements.push({ sql: 'UPDATE folders SET sort_order = ? WHERE id = ?', params: [index, item.id] });
    } else if (item.type === 'file') {
      statements.push({ sql: 'UPDATE files SET sort_order = ? WHERE id = ?', params: [index, item.id] });
    }
  });

  if (statements.length > 0) {
    await dbBatch(c.env.DB, statements);
  }
  await invalidateLibraryCaches(c);

  return c.json({ ok: true });
});

// 删除文件夹
app.delete('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件夹 ID' }, 400);

  const folder = await dbGet(c.env.DB, 'SELECT id, name FROM folders WHERE id = ?', id);
  if (!folder) return c.json({ error: '文件夹不存在' }, 404);

  // 递归收集所有子目录与文件，同步清理 R2 原对象及 .preview/ 影子 PDF，防止定时 sync 复活已删目录
  const allFolders = await dbAll(c.env.DB, 'SELECT id, name, parent_id FROM folders');
  const subtreeIds = collectSubtreeIds(allFolders.length ? allFolders : [{ id, parent_id: null }], id);
  const hasPreviewCol = await hasPreviewKeyColumn(c.env.DB);
  const affectedFiles = await listFilesInFolders(c.env.DB, subtreeIds, hasPreviewCol);
  for (const f of affectedFiles) {
    if (f.oss_key) {
      await deleteStorageObject(f.oss_key, c.env).catch((delErr) => {
        logWarn('r2.folder_delete_file_failed', c, delErr, { key: f.oss_key });
      });
    }
    if (f.preview_key) {
      await deleteStorageObject(f.preview_key, c.env).catch((delErr) => {
        logWarn('r2.folder_delete_preview_failed', c, delErr, { key: f.preview_key });
      });
    }
  }

  // 级联删除由数据库外键约束或手动级联处理
  await dbRun(c.env.DB, 'DELETE FROM folders WHERE id = ?', id);
  await invalidateLibraryCaches(c);

  return c.json({ ok: true, removed: id, removed_files: affectedFiles.length });
});

export default app;
