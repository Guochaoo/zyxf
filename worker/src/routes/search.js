import { Hono } from 'hono';
import { dbAll } from '../db.js';
import { matchScore } from '../../../backend/src/searchMatch.js';

const app = new Hono();
const PATH_PENALTY = 60;
const MAX_QUERY_LEN = 64;

function rank(items, limit) {
  const sorted = items
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    items: sorted.slice(0, limit).map(({ score, ...item }) => item),
    total: sorted.length,
  };
}

app.get('/', async (c) => {
  const rawQ = c.req.query('q') || '';
  const query = rawQ.trim().toLowerCase().slice(0, MAX_QUERY_LEN);

  if (!query) {
    return c.json({ folders: [], files: [], truncated: false, total: 0 });
  }

  const [folders, files] = await Promise.all([
    dbAll(c.env.DB, 'SELECT id, name, parent_id, created_at FROM folders'),
    dbAll(c.env.DB, 'SELECT id, name, folder_id, size, ext, created_at FROM files'),
  ]);

  // 构建文件夹路径索引
  const byId = new Map(folders.map((f) => [f.id, f]));
  const folderPaths = new Map();
  for (const folder of folders) {
    const parts = [];
    const visited = new Set();
    let cur = folder;
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      parts.unshift(cur.name);
      cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
    }
    folderPaths.set(folder.id, parts.join('/'));
  }

  // 匹配文件夹
  const matchedFolders = rank(
    folders.map((f) => {
      const score = matchScore(query, f.name);
      return score == null ? null : { ...f, type: 'folder', score };
    }),
    20
  );

  // 匹配文件（先名称匹配，后文件夹路径命中）
  const matchedFiles = rank(
    files.map((file) => {
      const nameScore = matchScore(query, file.name);
      if (nameScore != null) {
        return {
          ...file,
          type: 'file',
          score: nameScore,
          folder_path: folderPaths.get(file.folder_id) || '',
        };
      }
      const p = folderPaths.get(file.folder_id);
      if (p) {
        const pathScore = matchScore(query, p);
        if (pathScore != null) {
          return {
            ...file,
            type: 'file',
            score: pathScore - PATH_PENALTY,
            folder_path: p,
          };
        }
      }
      return null;
    }),
    20
  );

  return c.json({
    folders: matchedFolders.items,
    files: matchedFiles.items,
    truncated: matchedFolders.total > 20 || matchedFiles.total > 20,
    total: matchedFolders.total + matchedFiles.total,
  });
});

export default app;
