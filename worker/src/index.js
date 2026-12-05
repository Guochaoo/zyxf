import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { authMiddleware } from './auth.js';
import { dbRun } from './db.js';

import authRoutes from './routes/auth.js';
import folderRoutes from './routes/folders.js';
import fileRoutes from './routes/files.js';
import statsRoutes from './routes/stats.js';
import searchRoutes from './routes/search.js';
import chatRoutes from './routes/chat.js';
import syncRoutes from './routes/sync.js';

const app = new Hono();

// 1. 安全与通用中间件
app.use('*', async (c, next) => {
  await next();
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
    maxAge: 86400,
  })(c, next);
});

// 2. 身份认证中间件（解析 Bearer Token 并注入 c.get('user')）
app.use('*', authMiddleware);

// 3. 健康检查与遗留路由兼容
const healthHandler = (c) => c.json({ ok: true, time: Date.now(), runtime: 'cloudflare-workers' });
app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

// 岱宗盒子已迁至独立域名（保留与原 nginx.conf 一致的 301 跳转与 410 提示）
app.get('/dzhz', (c) => c.redirect('https://dzhz.top/', 301));
app.get('/dzhz/*', (c) => {
  const url = new URL(c.req.url);
  return c.redirect(`https://dzhz.top${url.pathname}${url.search}`, 301);
});
app.all('/games/*', (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({ error: '小游戏全服榜已迁至独立服务，请更新到最新版本继续使用' }, 410);
});

// 4. 业务路由挂载（/api/*）
const api = new Hono();
api.route('/auth', authRoutes);
api.route('/folders', folderRoutes);
api.route('/files', fileRoutes);
api.route('/stats', statsRoutes);
api.route('/search', searchRoutes);
api.route('/chat', chatRoutes);
api.route('/sync', syncRoutes);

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
  console.error('Worker error:', err);
  const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  return c.json({ error: err.message || '内部服务器错误' }, status);
});

export async function scheduled(_event, env) {
  if (!env?.DB) return;
  const rawDays = Number(env.DOWNLOAD_LOG_RETENTION_DAYS);
  const retentionDays = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : 400;
  const cutoff = Date.now() - retentionDays * 86400000;
  await dbRun(env.DB, 'DELETE FROM download_logs WHERE downloaded_at < ?', cutoff);
}

export { app };

export default {
  fetch: app.fetch,
  scheduled,
};
