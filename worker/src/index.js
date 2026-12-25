import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { authMiddleware } from './auth.js';
import { dbGet, dbRun } from './db.js';
import { CORS_MAX_AGE_SEC, DAY_MS, DEFAULT_LOG_RETENTION_DAYS, SYNC_CRON, TREE_CACHE_TTL_SEC } from './constants.js';
import { readEdgeJson, writeEdgeJson } from './cache.js';
import { logError } from './logger.js';
import { injectFolderBootIntoHtml } from './ssr.js';

import authRoutes from './routes/auth.js';
import folderRoutes, { loadFolderContents } from './routes/folders.js';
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
  if (c.req.path.includes('/raw')) {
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

// 4.5 首屏目录 SSR 与数据预注入（/ 与 /folder/:id，issue #162）
// 仅对 HTML 导航请求生效，失败或目录不存在时静默回退到原静态资源，绝不产生 500。
async function handleSsrFolderPage(c, rawFolderId) {
  if (!c.env?.ASSETS) return c.json({ error: 'not found' }, 404);

  const accept = c.req.header('accept') || '';
  const wantsHtml = !accept || accept.includes('text/html') || accept.includes('*/*');
  if (!wantsHtml || !c.env?.DB) {
    return c.env.ASSETS.fetch(c.req.raw);
  }

  const folderId = rawFolderId === 0 ? 0 : Number(rawFolderId);
  if (!Number.isInteger(folderId) || folderId < 0) {
    return c.env.ASSETS.fetch(c.req.raw);
  }

  const indexReq = new Request(new URL('/index.html', c.req.url), { method: 'GET' });
  const rootCachePath = '/api/folders/0/contents?sort=manual&order=asc';

  const loadData = async () => {
    if (folderId === 0) {
      const cached = await readEdgeJson(c, rootCachePath);
      if (cached) return cached;
      const fresh = await loadFolderContents(c.env.DB, null, 'manual', 'asc');
      if (fresh) await writeEdgeJson(c, rootCachePath, fresh, TREE_CACHE_TTL_SEC);
      return fresh;
    }
    return loadFolderContents(c.env.DB, folderId, 'manual', 'asc');
  };

  try {
    const [assetRes, payload] = await Promise.all([
      c.env.ASSETS.fetch(indexReq),
      loadData().catch(() => null),
    ]);

    if (!assetRes.ok || !payload) {
      return assetRes;
    }

    const html = await assetRes.text();
    const injected = injectFolderBootIntoHtml(html, folderId, payload);
    const headers = new Headers(assetRes.headers);
    headers.set('content-type', 'text/html; charset=utf-8');
    headers.set('cache-control', 'no-cache');
    headers.set('x-ssr-boot', '1');
    headers.delete('content-length');
    return new Response(injected, { status: 200, headers });
  } catch {
    return c.env.ASSETS.fetch(c.req.raw);
  }
}

app.get('/', (c) => handleSsrFolderPage(c, 0));
app.get('/folder/:id', (c) => handleSsrFolderPage(c, c.req.param('id')));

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
