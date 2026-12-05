#!/usr/bin/env node
/**
 * 把 Node 版 SQLite（backend/data.db）导成 Cloudflare D1 导入用的 SQL。
 *
 * 用法：
 *   node worker/scripts/export-sqlite.mjs [backend/data.db] [worker/data-import.sql]
 *
 * 导入到 Cloudflare D1（远程或本地）：
 *   npx wrangler d1 execute <DB_NAME> --file=worker/data-import.sql --remote
 *   npx wrangler d1 execute <DB_NAME> --file=worker/data-import.sql --local
 */
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';

const [, , dbPath = 'backend/data.db', outPath = 'worker/data-import.sql'] = process.argv;

let db;
try {
  db = new DatabaseSync(dbPath, { readOnly: true });
} catch (e) {
  console.error(`无法打开 SQLite 数据库 ${dbPath}：${e.message}`);
  process.exit(1);
}

const quote = (val) => {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  return `'${String(val).replace(/'/g, "''")}'`;
};

const lines = [
  `-- 从 ${dbPath} 导出的 zyxf 数据`,
  '-- 导入指令: wrangler d1 execute <DB_NAME> --file=' + outPath,
  '',
  'BEGIN TRANSACTION;',
  '',
];

// 1. users
const users = db.prepare('SELECT id, username, password_hash, role, created_at, email, token_epoch FROM users').all();
console.log(`导出 users: ${users.length} 条记录`);
for (const u of users) {
  lines.push(
    `INSERT OR REPLACE INTO users (id, username, password_hash, role, created_at, email, token_epoch) VALUES ` +
      `(${u.id}, ${quote(u.username)}, ${quote(u.password_hash)}, ${quote(u.role)}, ${u.created_at}, ${quote(u.email)}, ${u.token_epoch || 0});`
  );
}

// 2. folders (按 parent_id 拓扑序导出，先根目录后子目录)
const folders = db.prepare('SELECT id, name, parent_id, created_at, sort_order FROM folders ORDER BY parent_id IS NOT NULL, id').all();
console.log(`导出 folders: ${folders.length} 条记录`);
for (const f of folders) {
  lines.push(
    `INSERT OR REPLACE INTO folders (id, name, parent_id, created_at, sort_order) VALUES ` +
      `(${f.id}, ${quote(f.name)}, ${f.parent_id !== null ? f.parent_id : 'NULL'}, ${f.created_at}, ${f.sort_order || 0});`
  );
}

// 3. files
const files = db.prepare('SELECT id, folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order FROM files').all();
console.log(`导出 files: ${files.length} 条记录`);
for (const f of files) {
  lines.push(
    `INSERT OR REPLACE INTO files (id, folder_id, name, oss_key, size, mime_type, ext, uploader, created_at, sort_order) VALUES ` +
      `(${f.id}, ${f.folder_id !== null ? f.folder_id : 'NULL'}, ${quote(f.name)}, ${quote(f.oss_key)}, ${f.size}, ${quote(f.mime_type)}, ${quote(f.ext)}, ${quote(f.uploader)}, ${f.created_at}, ${f.sort_order || 0});`
  );
}

// 4. download_logs
const logs = db.prepare('SELECT id, file_id, file_name, oss_key, downloaded_at, ip, ua FROM download_logs').all();
console.log(`导出 download_logs: ${logs.length} 条记录`);
for (const l of logs) {
  lines.push(
    `INSERT OR REPLACE INTO download_logs (id, file_id, file_name, oss_key, downloaded_at, ip, ua) VALUES ` +
      `(${l.id}, ${l.file_id !== null ? l.file_id : 'NULL'}, ${quote(l.file_name)}, ${quote(l.oss_key)}, ${l.downloaded_at}, ${quote(l.ip)}, ${quote(l.ua)});`
  );
}

lines.push('', 'COMMIT;');

writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
console.log(`已成功导出 SQL 到 ${outPath}（共 ${users.length + folders.length + files.length + logs.length} 条记录）。`);
