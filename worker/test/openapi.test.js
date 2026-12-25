// OpenAPI 与 Worker 真实路由的契约一致性测试（防止接口新增/改名后 docs/openapi.yaml 静默漂移）。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(TEST_DIR, '..', '..');

const OPENAPI_YAML = readFileSync(join(REPO_ROOT, 'docs', 'openapi.yaml'), 'utf8');

function extractOpenApiPaths(yaml) {
  const paths = new Set();
  for (const m of yaml.matchAll(/^ {2}(\/[a-zA-Z0-9_{}/-]+):/gm)) {
    paths.add(m[1]);
  }
  return paths;
}

function normalizeHonoPath(mountPrefix, routePath) {
  const joined = routePath === '/' ? mountPrefix : `${mountPrefix}${routePath}`;
  return joined.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
}

function extractWorkerRoutes() {
  const mounts = [
    ['auth', '/api/auth'],
    ['folders', '/api/folders'],
    ['files', '/api/files'],
    ['stats', '/api/stats'],
    ['search', '/api/search'],
    ['chat', '/api/chat'],
    ['sync', '/api/sync'],
    ['org', '/api/org'],
    ['admin', '/api/admin'],
  ];
  const found = new Set(['/health', '/api/health']);
  for (const [name, prefix] of mounts) {
    const src = readFileSync(join(REPO_ROOT, 'worker', 'src', 'routes', `${name}.js`), 'utf8');
    for (const m of src.matchAll(/\bapp\.(?:get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g)) {
      found.add(normalizeHonoPath(prefix, m[1]));
    }
  }
  return found;
}

describe('OpenAPI 契约一致性', () => {
  test('Worker 所有注册路由都已在 docs/openapi.yaml 中声明', () => {
    const openApiPaths = extractOpenApiPaths(OPENAPI_YAML);
    const workerRoutes = extractWorkerRoutes();
    const missing = [...workerRoutes].filter((p) => !openApiPaths.has(p));
    assert.deepEqual(missing, [], `docs/openapi.yaml 缺少路由: ${missing.join(', ')}`);
  });
});
