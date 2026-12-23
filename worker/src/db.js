/**
 * Cloudflare D1 数据库访问辅助层。
 * 封装 D1 的 prepare/bind/all/first/run/batch 操作，提供与业务一致的直观异步接口。
 */

export async function dbAll(d1, sql, ...params) {
  const stmt = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
  const { results } = await stmt.all();
  return results || [];
}

export async function dbGet(d1, sql, ...params) {
  const stmt = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
  return await stmt.first();
}

export async function dbRun(d1, sql, ...params) {
  const stmt = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
  const res = await stmt.run();
  return {
    changes: res.meta?.changes ?? 0,
    lastInsertRowid: res.meta?.last_row_id,
  };
}

export async function dbBatch(d1, statements) {
  const stmts = statements.map(({ sql, params = [] }) =>
    params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql)
  );
  return await d1.batch(stmts);
}

const previewKeySchemaCache = new WeakMap();
const MISSING_COLUMN_RECHECK_MS = 60_000;

/**
 * 检测 D1 `files` 表是否已迁移 `preview_key` 列（migrations/003_preview_key.sql）。
 * 命中列存在时在当前 Isolate 生命周期内永久缓存；未命中时缓存 60s，迁移执行后无需重新部署即可自动生效。
 * 兼容仅实现部分方法的单测 mock DB（PRAGMA 无结果或未实现 all() 时默认视为已迁移）。
 */
export async function hasPreviewKeyColumn(d1) {
  if (!d1 || typeof d1.prepare !== 'function') return false;
  const now = Date.now();
  const cached = previewKeySchemaCache.get(d1);
  if (cached && (cached.has || now - cached.checkedAt < MISSING_COLUMN_RECHECK_MS)) {
    return cached.has;
  }
  try {
    const stmt = d1.prepare('PRAGMA table_info("files")');
    if (!stmt || typeof stmt.all !== 'function') {
      previewKeySchemaCache.set(d1, { has: true, checkedAt: now });
      return true;
    }
    const res = await stmt.all();
    const rows = Array.isArray(res?.results) ? res.results : [];
    if (rows.length === 0) {
      previewKeySchemaCache.set(d1, { has: true, checkedAt: now });
      return true;
    }
    const has = rows.some((r) => String(r?.name || '').toLowerCase() === 'preview_key');
    previewKeySchemaCache.set(d1, { has, checkedAt: now });
    return has;
  } catch {
    previewKeySchemaCache.set(d1, { has: false, checkedAt: now });
    return false;
  }
}
