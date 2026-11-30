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
