/**
 * Cloudflare Cache API 封装（替代 Node 版内存缓存，按边缘 POP 缓存高频只读响应并在写路径主动失效）。
 * - 边缘缓存 TTL：目录树 60s，统计面板与热力图 30s；
 * - 回传给浏览器固定 `Cache-Control: no-cache`，确保写操作失效边缘缓存后客户端刷新立即可见。
 */

import { logWarn } from './logger.js';

const TREE_CACHE_PATH = '/api/folders/tree';
const ROOT_CONTENTS_CACHE_PATH = '/api/folders/0/contents?sort=manual&order=asc';
const STATS_INVALIDATION_PATHS = [
  TREE_CACHE_PATH,
  ROOT_CONTENTS_CACHE_PATH,
  '/api/stats?range=7',
  '/api/stats?range=30',
  '/api/stats?range=90',
  '/api/stats/heatmap?days=365',
];

function getDefaultCache() {
  return typeof caches !== 'undefined' && caches?.default ? caches.default : null;
}

function buildCacheUrl(reqUrl, cachePath) {
  const origin = new URL(reqUrl).origin;
  return new URL(cachePath, origin).toString();
}

function runWaitUntil(c, promise) {
  try {
    c.executionCtx.waitUntil(promise);
    return true;
  } catch {
    return false;
  }
}

export async function readEdgeCache(c, cachePath) {
  const cache = getDefaultCache();
  if (!cache || c.req.method !== 'GET') return null;

  const key = buildCacheUrl(c.req.url, cachePath);
  const hit = await cache.match(key);
  if (!hit) return null;

  const body = await hit.arrayBuffer();
  c.header('Cache-Control', 'no-cache');
  c.header('X-Cache', 'HIT');
  return c.body(body, 200, { 'Content-Type': 'application/json; charset=utf-8' });
}

export async function respondWithEdgeCache(c, cachePath, payload, ttlSec) {
  const cache = getDefaultCache();
  if (cache && c.req.method === 'GET') {
    const key = buildCacheUrl(c.req.url, cachePath);
    const edgeRes = new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': `public, max-age=${ttlSec}`,
      },
    });
    const putPromise = cache.put(key, edgeRes).catch((err) => {
      logWarn('cache.put_failed', c, err, { cachePath });
    });
    if (!runWaitUntil(c, putPromise)) {
      await putPromise;
    }
  }

  c.header('Cache-Control', 'no-cache');
  c.header('X-Cache', 'MISS');
  return c.json(payload);
}

export async function readEdgeJson(c, cachePath) {
  const cache = getDefaultCache();
  if (!cache || c.req.method !== 'GET') return null;

  const key = buildCacheUrl(c.req.url, cachePath);
  const hit = await cache.match(key);
  if (!hit) return null;
  try {
    return await hit.json();
  } catch {
    return null;
  }
}

export async function writeEdgeJson(c, cachePath, payload, ttlSec) {
  const cache = getDefaultCache();
  if (!cache || c.req.method !== 'GET') return;

  const key = buildCacheUrl(c.req.url, cachePath);
  const edgeRes = new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${ttlSec}`,
    },
  });
  const putPromise = cache.put(key, edgeRes).catch((err) => {
    logWarn('cache.put_failed', c, err, { cachePath });
  });
  if (!runWaitUntil(c, putPromise)) {
    await putPromise;
  }
}

export async function invalidateLibraryCaches(c) {
  const cache = getDefaultCache();
  if (!cache) return;

  const reqUrl = c.req.url;
  const deletions = Promise.all(
    STATS_INVALIDATION_PATHS.map((path) => cache.delete(buildCacheUrl(reqUrl, path)).catch(() => false))
  );
  if (!runWaitUntil(c, deletions)) {
    await deletions;
  }
}
