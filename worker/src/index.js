import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { authMiddleware } from './auth.js';
import { dbGet, dbRun } from './db.js';
import { CORS_MAX_AGE_SEC, DAY_MS, DEFAULT_LOG_RETENTION_DAYS, SYNC_CRON } from './constants.js';
import { logError } from './logger.js';

import authRoutes from './routes/auth.js';
import folderRoutes from './routes/folders.js';
import fileRoutes from './routes/files.js';
import statsRoutes from './routes/stats.js';
import searchRoutes from './routes/search.js';
import chatRoutes from './routes/chat.js';
import syncRoutes, { syncBucketToD1 } from './routes/sync.js';
import orgRoutes from './routes/org.js';
import adminRoutes from './routes/admin.js';

const app = new Hono();

// 1. 请求追踪 ID + 安全与通用中间件
app.use('*', async (c, next) => {
  const reqId = c.req.header('X-Request-Id') || crypto.randomUUID();
  c.set('requestId', reqId);
  await next();
  c.res.headers.set('X-Request-Id', reqId);
  if (c.req.path.includes('/raw') || c.req.path.includes('/preview-raw')) {
    c.res.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    c.res.headers.delete('X-Frame-Options');
    c.res.headers.delete('Cross-Origin-Opener-Policy');
  }
});
app.use('*', secureHeaders());
app.use('*', async (c, next) => {
  const origin = c.env.CORS_ORIGIN || '*';
  return cors({
    origin: origin === '*' ? '*' : origin.split(',').map((s) => s.trim()),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    maxAge: CORS_MAX_AGE_SEC,
  })(c, next);
});

// 2. 身份认证中间件（解析 Bearer Token 并注入 c.get('user')）
app.use('*', authMiddleware);

// 3. 健康检查（含 D1 轻量 SELECT 1 探活，异常返 503，便于 UptimeRobot 及时告警）
const healthHandler = async (c) => {
  const time = Date.now();
  if (!c.env?.DB) {
    return c.json({ ok: false, time, runtime: 'cloudflare-workers', db: 'unbound' }, 503);
  }
  try {
    await dbGet(c.env.DB, 'SELECT 1 AS ok');
    return c.json({ ok: true, time, runtime: 'cloudflare-workers', db: 'ok' });
  } catch (err) {
    logError('health.db_failed', c, err);
    return c.json({ ok: false, time, runtime: 'cloudflare-workers', db: 'error' }, 503);
  }
};
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

// 4. 业务路由挂载（/api/*）
const api = new Hono();
api.route('/auth', authRoutes);
api.route('/folders', folderRoutes);
api.route('/files', fileRoutes);
api.route('/stats', statsRoutes);
api.route('/search', searchRoutes);
api.route('/chat', chatRoutes);
api.route('/sync', syncRoutes);
api.route('/org', orgRoutes);
api.route('/admin', adminRoutes);

app.route('/api', api);

// 5. 静态资源兜底与统一错误处理
app.notFound(async (c) => {
  // 如果是非 /api 请求且绑定了 ASSETS 静态资产，则转交静态资产处理
  if (!c.req.path.startsWith('/api') && c.env?.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.json({ error: 'not found' }, 404);
});

app.onError((err, c) => {
  logError('unhandled', c, err);
  const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  return c.json({ error: err.message || '内部服务器错误', requestId: c.get('requestId') || null }, status);
});

export async function scheduled(event, env) {
  if (!env?.DB) return;
  if (event?.cron === SYNC_CRON) {
    if (env.BUCKET) await syncBucketToD1(env);
    return;
  }
  const now = Date.now();
  const rawDays = Number(env.DOWNLOAD_LOG_RETENTION_DAYS);
  const retentionDays = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : DEFAULT_LOG_RETENTION_DAYS;
  const cutoff = now - retentionDays * DAY_MS;
  await dbRun(env.DB, 'DELETE FROM download_logs WHERE downloaded_at < ?', cutoff);
  await dbRun(env.DB, 'DELETE FROM oauth_exchange_codes WHERE expires_at < ?', now);
}

export { app };

export default {
  fetch: app.fetch,
  scheduled,
};
