import { Hono } from 'hono';
import { dbAll, dbGet, dbRun, dbBatch } from '../db.js';
import { requireAdmin } from '../auth.js';
import { putEmptyStorageObject, deleteStorageObject } from '../storage.js';

const app = new Hono();

// 获取整棵目录树
app.get('/tree', async (c) => {
  const rows = await dbAll(c.env.DB, 'SELECT id, name, parent_id, sort_order FROM folders ORDER BY sort_order, name');
  
  const map = new Map();
  for (const r of rows) {
    map.set(r.id, { ...r, children: [] });
  }

  const root = [];
  for (const r of rows) {
    const node = map.get(r.id);
    if (r.parent_id && map.has(r.parent_id)) {
      map.get(r.parent_id).children.push(node);
    } else {
      root.push(node);
    }
  }

  return c.json(root);
});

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

  const sort = c.req.query('sort') || 'name';
  const order = (c.req.query('order') || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  let orderClause = 'sort_order ASC, name ASC';
  if (sort === 'size') orderClause = `size ${order}, name ASC`;
  else if (sort === 'created_at') orderClause = `created_at ${order}, name ASC`;
  else if (sort === 'name') orderClause = `name ${order}`;

  const folders = folderId === null
    ? await dbAll(c.env.DB, `SELECT id, name, parent_id, sort_order, created_at FROM folders WHERE parent_id IS NULL ORDER BY ${orderClause}`)
    : await dbAll(c.env.DB, `SELECT id, name, parent_id, sort_order, created_at FROM folders WHERE parent_id = ? ORDER BY ${orderClause}`, folderId);

  const files = folderId === null
    ? await dbAll(c.env.DB, `SELECT id, folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order FROM files WHERE folder_id IS NULL ORDER BY ${orderClause}`)
    : await dbAll(c.env.DB, `SELECT id, folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order FROM files WHERE folder_id = ? ORDER BY ${orderClause}`, folderId);

  return c.json({
    folder,
    breadcrumbs,
    folders,
    files,
    total: folders.length + files.length,
  });
});

// 创建文件夹
app.post('/', requireAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  const parentId = body.parent_id === undefined || body.parent_id === null || body.parent_id === 0 ? null : parseInt(body.parent_id, 10);

  if (!name) return c.json({ error: '文件夹名称不能为空' }, 400);
  if (/[\/\\]/.test(name)) return c.json({ error: '文件夹名称不能包含路径分隔符' }, 400);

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
  if (/[\/\\]/.test(newName)) return c.json({ error: '文件夹名称不能包含路径分隔符' }, 400);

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

  await dbRun(c.env.DB, 'UPDATE folders SET name = ?, parent_id = ? WHERE id = ?', newName, newParentId, id);

  return c.json({ id, name: newName, parent_id: newParentId });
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

  return c.json({ ok: true });
});

// 删除文件夹
app.delete('/:id', requireAdmin, async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (Number.isNaN(id)) return c.json({ error: '无效的文件夹 ID' }, 400);

  const folder = await dbGet(c.env.DB, 'SELECT id, name FROM folders WHERE id = ?', id);
  if (!folder) return c.json({ error: '文件夹不存在' }, 404);

  // 级联删除由数据库外键约束或手动级联处理
  await dbRun(c.env.DB, 'DELETE FROM folders WHERE id = ?', id);

  return c.json({ ok: true, removed: id });
});

export default app;
