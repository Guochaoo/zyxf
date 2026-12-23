import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, scheduled } from '../src/index.js';
import { listStorageObjects } from '../src/storage.js';
import { signToken } from '../src/auth.js';
import { SYNC_CRON } from '../src/constants.js';

describe('Cloudflare Worker API Integration Tests', () => {
  // 模拟 D1 数据库及环境变量，验证 Worker 代码的逻辑正确性
  const mockEnv = {
    JWT_SECRET: 'test-secret-0123456789-0123456789',
    JWT_EXPIRES_IN: '7d',
    R2_PUBLIC_BASE: 'https://r2.test',
    DB: {
      prepare(sql) {
        return {
          bind(..._params) {
            return this;
          },
          async all() {
            if (sql.includes('WITH RECURSIVE')) {
              return { results: [{ id: 1, size: 2048 }] };
            }
            if (sql.includes('FROM folders')) {
              return { results: [{ id: 1, name: '高数', parent_id: null, sort_order: 1 }] };
            }
            if (sql.includes('FROM files')) {
              return { results: [{ id: 10, name: '高数讲义.pdf', folder_id: 1, size: 1024, ext: 'pdf' }] };
            }
            if (sql.includes('COUNT(*)')) {
              return { results: [{ c: 1, s: 1024 }] };
            }
            return { results: [] };
          },
          async first() {
            if (sql.includes('FROM users')) {
              return { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', display_name: 'Admin', avatar_url: null, email: null, token_epoch: 0 };
            }
            if (sql.includes('FROM folders')) {
              return { id: 1, name: '高数', parent_id: null, sort_order: 1 };
            }
            if (sql.includes('FROM files')) {
              return { id: 10, name: '高数讲义.pdf', oss_key: 'zyxf/高数/高数讲义.pdf', ext: 'pdf', size: 1024 };
            }
            if (sql.includes('COUNT(*)')) {
              return { c: 1, s: 1024 };
            }
            return null;
          },
          async run() {
            return { meta: { changes: 1, last_row_id: 1 } };
          },
        };
      },
      async batch(stmts) {
        return stmts.map(() => ({ results: [], meta: { changes: 1 } }));
      },
      async exec() {},
    },
    BUCKET: {
      async get(_key) {
        return { body: new Uint8Array(0), httpMetadata: {}, customMetadata: {} };
      },
      async put() {},
      async delete() {},
      async list() {
        return { objects: [{ key: 'zyxf/高数/高数讲义.pdf', size: 1024, uploaded: new Date() }] };
      },
    },
  };

  test('GET /health returns 200 and runtime info', async () => {
    const res = await app.request('/health', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.runtime, 'cloudflare-workers');
    assert.equal(body.db, 'ok');
  });

  test('GET /api/health returns 503 when D1 probe fails', async () => {
    const badEnv = {
      ...mockEnv,
      DB: {
        prepare() {
          return {
            bind() { return this; },
            async first() { throw new Error('D1 unreachable'); },
          };
        },
      },
    };
    const res = await app.request('/api/health', {}, badEnv);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.db, 'error');
  });

  test('GET /api/folders/tree returns hierarchy', async () => {
    const res = await app.request('/api/folders/tree', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.tree));
    assert.equal(body.tree[0].name, '高数');
    assert.ok(Array.isArray(body.files));
  });

  test('GET /api/folders/1/contents returns contents and breadcrumbs', async () => {
    const res = await app.request('/api/folders/1/contents', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.folder.id, 1);
    assert.ok(Array.isArray(body.breadcrumbs));
    assert.ok(Array.isArray(body.folders));
    assert.equal(body.folders[0].size, 2048);
    assert.ok(Array.isArray(body.files));
  });

  test('GET /api/files/10/url uses R2_PUBLIC_BASE when configured and falls back to /raw', async () => {
    const res = await app.request('/api/files/10/url', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.url, 'https://r2.test/zyxf/%E9%AB%98%E6%95%B0/%E9%AB%98%E6%95%B0%E8%AE%B2%E4%B9%89.pdf');
    assert.equal(body.name, '高数讲义.pdf');

    const fallbackRes = await app.request('/api/files/10/url', {}, { ...mockEnv, R2_PUBLIC_BASE: '' });
    assert.equal(fallbackRes.status, 200);
    const fallbackBody = await fallbackRes.json();
    assert.ok(fallbackBody.url.includes('/api/files/10/raw/10.pdf'));
  });

  test('GET /api/files/10/url logs download_logs only when download=1', async () => {
    const insertSqls = [];
    const envWithSpy = {
      ...mockEnv,
      DB: {
        ...mockEnv.DB,
        prepare(sql) {
          return {
            bind() { return this; },
            async first() {
              if (sql.includes('FROM files')) {
                return { id: 10, name: '高数讲义.pdf', oss_key: 'zyxf/高数/高数讲义.pdf', ext: 'pdf', size: 1024 };
              }
              return null;
            },
            async run() {
              insertSqls.push(sql);
              return { meta: { changes: 1, last_row_id: 1 } };
            },
          };
        },
      },
    };

    const previewRes = await app.request('/api/files/10/url', {}, envWithSpy);
    assert.equal(previewRes.status, 200);
    assert.equal(insertSqls.filter((s) => s.includes('INSERT INTO download_logs')).length, 0);

    const previewZeroRes = await app.request('/api/files/10/url?download=0', {}, envWithSpy);
    assert.equal(previewZeroRes.status, 200);
    assert.equal(insertSqls.filter((s) => s.includes('INSERT INTO download_logs')).length, 0);

    const dlRes = await app.request('/api/files/10/url?download=1', {}, envWithSpy);
    assert.equal(dlRes.status, 200);
    assert.equal(insertSqls.filter((s) => s.includes('INSERT INTO download_logs')).length, 1);
  });

  test('GET /api/search?q=高数 matches items', async () => {
    const res = await app.request('/api/search?q=高数', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.folders));
    assert.ok(Array.isArray(body.files));
    assert.equal(body.folders[0].name, '高数');
  });

  test('GET /api/stats returns metrics and breakdown', async () => {
    const res = await app.request('/api/stats', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(typeof body.total_files, 'number');
    assert.equal(typeof body.total_downloads, 'number');
    assert.ok(Array.isArray(body.series));
    assert.ok(Array.isArray(body.type_breakdown));
  });

  test('POST /api/auth/login returns 404 after password login removal', async () => {
    const res = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'pw' }),
      },
      mockEnv
    );
    assert.equal(res.status, 404);
  });

  test('POST /api/auth/register returns 404 after registration removal', async () => {
    const res = await app.request(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@xjtu.edu.cn' }),
      },
      mockEnv
    );
    assert.equal(res.status, 404);
  });

  test('listStorageObjects paginates with cursor and filters .preview/', async () => {
    const calls = [];
    const pagedEnv = {
      BUCKET: {
        async list({ prefix, cursor }) {
          calls.push({ prefix, cursor });
          if (!cursor) {
            return {
              objects: [
                { key: 'zyxf/a.pdf', size: 10 },
                { key: 'zyxf/.preview/a.pdf', size: 5 },
              ],
              truncated: true,
              cursor: 'page-2',
            };
          }
          return {
            objects: [{ key: 'zyxf/b.pdf', size: 20 }],
            truncated: false,
          };
        },
      },
    };
    const res = await listStorageObjects(pagedEnv, 'zyxf/');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].cursor, 'page-2');
    assert.deepEqual(
      res.map((o) => o.key),
      ['zyxf/a.pdf', 'zyxf/b.pdf']
    );
  });

  test('authMiddleware accepts sub/id usr_<ULID> JWT and legacy epoch claim', async () => {
    const token = await signToken(
      { sub: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const res = await app.request(
      '/api/auth/me',
      { headers: { Authorization: `Bearer ${token}` } },
      mockEnv
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user?.id, 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW');
    assert.equal(body.user?.role, 'doc_admin');
  });

  test('AI chat status, Workers AI binding guard, and tool-calling files event', async () => {
    const statusOff = await app.request('/api/chat/status', {}, mockEnv);
    assert.equal((await statusOff.json()).enabled, false);

    // 未绑定 Workers AI 时一律返回 503（不再支持客户端自带 Key）
    const unavailable = await app.request(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: '高数' }],
          llm: { apiKey: 'k', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
        }),
      },
      mockEnv
    );
    assert.equal(unavailable.status, 503);

    // 服务端绑定 Workers AI 时跑一轮工具调用 + 【文件1】引用解析
    let callNum = 0;
    const aiEnv = {
      ...mockEnv,
      WORKERS_AI_MODEL: '@cf/zai-org/glm-4.7-flash',
      AI: {
        async run(model, input) {
          callNum += 1;
          assert.equal(model, '@cf/zai-org/glm-4.7-flash');
          if (callNum === 1) {
            assert.ok(Array.isArray(input.tools) && input.tools.length === 1);
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'tc_1',
                        type: 'function',
                        function: { name: 'search_files', arguments: '{"q":"高数"}' },
                      },
                    ],
                  },
                },
              ],
            };
          }
          return {
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: '推荐查看【文件1】。',
                },
              },
            ],
          };
        },
      },
    };

    const statusOn = await app.request('/api/chat/status', {}, aiEnv);
    assert.equal((await statusOn.json()).enabled, true);

    const chatRes = await app.request(
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: '找高数资料' }] }),
      },
      aiEnv
    );
    assert.equal(chatRes.status, 200);
    const sseText = await chatRes.text();
    assert.ok(sseText.includes('"type":"files"'), sseText);
    assert.ok(sseText.includes('"name":"高数"'), sseText);
    assert.ok(sseText.includes('"type":"done"'), sseText);
  });

  test('Edge Cache caches tree/stats reads and invalidates on write', async () => {
    const store = new Map();
    const origCaches = globalThis.caches;
    globalThis.caches = {
      default: {
        async match(key) {
          const hit = store.get(String(key));
          return hit ? hit.clone() : undefined;
        },
        async put(key, res) {
          store.set(String(key), res.clone());
        },
        async delete(key) {
          return store.delete(String(key));
        },
      },
    };

    try {
      const missTree = await app.request('/api/folders/tree', {}, mockEnv);
      assert.equal(missTree.status, 200);
      assert.equal(missTree.headers.get('X-Cache'), 'MISS');
      assert.equal(missTree.headers.get('Cache-Control'), 'no-cache');

      const hitTree = await app.request('/api/folders/tree', {}, mockEnv);
      assert.equal(hitTree.status, 200);
      assert.equal(hitTree.headers.get('X-Cache'), 'HIT');
      assert.equal((await hitTree.json()).tree[0].name, '高数');

      const missStats = await app.request('/api/stats', {}, mockEnv);
      assert.equal(missStats.status, 200);
      assert.equal(missStats.headers.get('X-Cache'), 'MISS');

      const hitStats = await app.request('/api/stats?range=30', {}, mockEnv);
      assert.equal(hitStats.status, 200);
      assert.equal(hitStats.headers.get('X-Cache'), 'HIT');

      const token = await signToken(
        { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
        mockEnv.JWT_SECRET
      );
      const delRes = await app.request(
        '/api/files/10',
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
        mockEnv
      );
      assert.equal(delRes.status, 200);

      const afterDeleteTree = await app.request('/api/folders/tree', {}, mockEnv);
      assert.equal(afterDeleteTree.headers.get('X-Cache'), 'MISS');
    } finally {
      globalThis.caches = origCaches;
    }
  });

  test('scheduled prunes expired download_logs by DOWNLOAD_LOG_RETENTION_DAYS', async () => {
    const calls = [];
    const pruneEnv = {
      DOWNLOAD_LOG_RETENTION_DAYS: '30',
      DB: {
        prepare(sql) {
          return {
            bind(...params) {
              calls.push({ sql, params });
              return this;
            },
            async run() {
              return { meta: { changes: 2 } };
            },
          };
        },
      },
    };
    const before = Date.now();
    await scheduled({}, pruneEnv);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].sql.includes('DELETE FROM download_logs'));
    const cutoff = calls[0].params[0];
    assert.ok(cutoff <= before - 29 * 86400000 && cutoff >= before - 31 * 86400000);
    assert.ok(calls[1].sql.includes('DELETE FROM oauth_exchange_codes'));
  });

  test('PUT /api/files/upload streams directly to R2 binding with validation', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const putCalls = [];
    const deletedKeys = [];
    const uploadEnv = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        ...mockEnv.BUCKET,
        async put(key, body, options) {
          putCalls.push({ key, body, options });
          return { key, size: 12 };
        },
        async delete(key) {
          deletedKeys.push(key);
        },
      },
      DB: {
        prepare(sql) {
          return {
            bind() {
              return this;
            },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 1, username: 'admin', role: 'doc_admin', token_epoch: 0 };
              }
              if (sql.includes('FROM folders')) {
                return { id: 1, name: '高数', parent_id: null };
              }
              return null;
            },
            async run() {
              return { meta: { changes: 1, last_row_id: 42 } };
            },
          };
        },
      },
    };

    const unauth = await app.request(
      '/api/files/upload?filename=test.pdf&folder_id=1&size=4',
      { method: 'PUT', body: new Uint8Array([1, 2, 3, 4]) },
      uploadEnv
    );
    assert.equal(unauth.status, 401);

    const badFolder = await app.request(
      '/api/files/upload?filename=test.pdf&folder_id=abc&size=4',
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(4) },
      uploadEnv
    );
    assert.equal(badFolder.status, 400);

    const blocked = await app.request(
      '/api/files/upload?filename=malware.exe&folder_id=1&size=4',
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(4) },
      uploadEnv
    );
    assert.equal(blocked.status, 400);

    const tooLarge = await app.request(
      `/api/files/upload?filename=huge.pdf&folder_id=1&size=${101 * 1024 * 1024}`,
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(0) },
      uploadEnv
    );
    assert.equal(tooLarge.status, 413);
    assert.equal(putCalls.length, 0);

    const okRes = await app.request(
      '/api/files/upload?filename=%E6%96%B0%E8%AE%B2%E4%B9%89.pdf&folder_id=1&size=12',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/octet-stream',
        },
        body: new Uint8Array(12),
      },
      uploadEnv
    );
    assert.equal(okRes.status, 201);
    const created = await okRes.json();
    assert.equal(created.id, 42);
    assert.equal(created.oss_key, 'zyxf/高数/新讲义.pdf');
    assert.equal(created.size, 12);
    assert.equal(putCalls.length, 1);
    assert.equal(putCalls[0].key, 'zyxf/高数/新讲义.pdf');
    assert.equal(putCalls[0].options?.httpMetadata?.contentType, 'application/pdf');
    assert.equal(deletedKeys.length, 0);
  });

  test('PUT /api/files/upload deletes R2 object if D1 insert fails', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const deletedKeys = [];
    const failEnv = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        ...mockEnv.BUCKET,
        async put(key) {
          return { key, size: 5 };
        },
        async delete(key) {
          deletedKeys.push(key);
        },
      },
      DB: {
        prepare(sql) {
          return {
            bind() {
              return this;
            },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 1, username: 'admin', role: 'doc_admin', token_epoch: 0 };
              }
              if (sql.includes('FROM folders')) {
                return { id: 1, name: '高数', parent_id: null };
              }
              return null;
            },
            async run() {
              if (sql.includes('INSERT INTO files')) {
                throw new Error('D1 write error');
              }
              return { meta: { changes: 1, last_row_id: 1 } };
            },
          };
        },
      },
    };

    const res = await app.request(
      '/api/files/upload?filename=rollback.pdf&folder_id=1&size=5',
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(5) },
      failEnv
    );
    assert.equal(res.status, 500);
    assert.deepEqual(deletedKeys, ['zyxf/高数/rollback.pdf']);
  });

  test('POST /api/sync rejects anonymous (401) and non-admin (403)', async () => {
    const anon = await app.request('/api/sync', { method: 'POST' }, mockEnv);
    assert.equal(anon.status, 401);

    const userToken = await signToken(
      { id: 2, username: 'viewer', role: 'user', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const nonAdminEnv = {
      ...mockEnv,
      DB: {
        prepare() {
          return {
            bind() { return this; },
            async first() { return { id: 2, username: 'viewer', role: 'user', token_epoch: 0 }; },
          };
        },
      },
    };
    const forbidden = await app.request(
      '/api/sync',
      { method: 'POST', headers: { Authorization: `Bearer ${userToken}` } },
      nonAdminEnv
    );
    assert.equal(forbidden.status, 403);
  });

  test('POST /api/sync returns structured added/removed counts for admin', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const insertedSql = [];
    const env = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        async list() {
          return {
            objects: [{ key: 'zyxf/线性代数/讲义.pdf', size: 1234, uploaded: new Date() }],
            truncated: false,
          };
        },
      },
      DB: {
        prepare(sql) {
          return {
            bind() { return this; },
            async all() {
              if (sql.includes('FROM files')) return { results: [{ id: 9, oss_key: 'zyxf/stale.pdf' }] };
              return { results: [] };
            },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 1, username: 'admin', role: 'doc_admin', token_epoch: 0 };
              }
              return null;
            },
            async run() {
              insertedSql.push(sql);
              return { meta: { changes: 1, last_row_id: 7 } };
            },
          };
        },
      },
    };
    const res = await app.request(
      '/api/sync',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      env
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, {
      scanned: 1,
      added: { folders: 1, files: 1 },
      removed: { files: 1, folders: 0, folder_paths: [] },
      repaired_files: 0,
    });
    assert.ok(insertedSql.some((s) => s.includes('DELETE FROM files')));
  });

  test('scheduled(SYNC_CRON) runs R2->D1 sync instead of log cleanup', async () => {
    let listCalled = 0;
    const sqls = [];
    const env = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        async list() {
          listCalled += 1;
          return { objects: [], truncated: false };
        },
      },
      DB: {
        prepare(sql) {
          sqls.push(sql);
          return {
            bind() { return this; },
            async all() { return { results: [] }; },
            async run() { return { meta: { changes: 0 } }; },
          };
        },
      },
    };
    await scheduled({ cron: SYNC_CRON }, env);
    assert.equal(listCalled, 1);
    assert.ok(!sqls.some((s) => s.includes('download_logs')));
  });

  test('GET /api/files/:id/url returns preview_url for Office files with shadow PDF', async () => {
    const envWithPreview = {
      ...mockEnv,
      DB: {
        ...mockEnv.DB,
        prepare(sql) {
          return {
            bind() { return this; },
            async first() {
              if (sql.includes('FROM files')) {
                return {
                  id: 11,
                  name: '第一章.ppt',
                  oss_key: 'zyxf/线性代数/第一章.ppt',
                  preview_key: 'zyxf/.preview/线性代数/第一章.ppt.pdf',
                  ext: 'ppt',
                  size: 4096,
                };
              }
              return null;
            },
            async run() { return { meta: { changes: 1, last_row_id: 1 } }; },
          };
        },
      },
    };
    const res = await app.request('/api/files/11/url', {}, envWithPreview);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.preview_ext, 'pdf');
    assert.ok(body.preview_url.includes('/zyxf/.preview/'));
  });

  test('PATCH /api/folders/:id migrates descendant R2 objects and shadow previews', async () => {
    const token = await signToken(
      { sub: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const copied = [];
    const deleted = [];
    const batched = [];
    const env = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        async get(key) {
          return { body: new Uint8Array([1, 2, 3]), httpMetadata: {}, customMetadata: {}, key };
        },
        async put(key) { copied.push(key); },
        async delete(key) { deleted.push(key); },
      },
      DB: {
        prepare(sql) {
          return {
            bind(...params) { this._params = params; return this; },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', display_name: 'Admin', token_epoch: 0 };
              }
              if (sql.includes('AND id != ?')) return null;
              if (sql.includes('FROM folders WHERE id = ?')) {
                return { id: 1, name: '旧目录', parent_id: null };
              }
              return null;
            },
            async all() {
              if (sql.includes('FROM folders')) {
                return { results: [{ id: 1, name: '新目录', parent_id: null }] };
              }
              if (sql.includes('FROM files WHERE folder_id IN')) {
                return {
                  results: [
                    {
                      id: 10,
                      folder_id: 1,
                      name: '讲义.ppt',
                      oss_key: 'zyxf/旧目录/讲义.ppt',
                      preview_key: 'zyxf/.preview/旧目录/讲义.ppt.pdf',
                    },
                  ],
                };
              }
              return { results: [] };
            },
            async run() { return { meta: { changes: 1 } }; },
          };
        },
        async batch(stmts) {
          batched.push(...stmts);
          return stmts.map(() => ({ results: [], meta: { changes: 1 } }));
        },
      },
    };
    const res = await app.request(
      '/api/folders/1',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '新目录' }),
      },
      env
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.migrated_files, 1);
    assert.deepEqual(copied, ['zyxf/新目录/讲义.ppt', 'zyxf/.preview/新目录/讲义.ppt.pdf']);
    assert.deepEqual(deleted, ['zyxf/旧目录/讲义.ppt', 'zyxf/.preview/旧目录/讲义.ppt.pdf']);
    assert.equal(batched.length, 1);
  });

  test('DELETE /api/folders/:id removes descendant R2 files and shadow previews', async () => {
    const token = await signToken(
      { sub: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const deleted = [];
    const env = {
      ...mockEnv,
      BUCKET: {
        async delete(key) { deleted.push(key); },
      },
      DB: {
        prepare(sql) {
          return {
            bind() { return this; },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', display_name: 'Admin', token_epoch: 0 };
              }
              if (sql.includes('FROM folders WHERE id = ?')) return { id: 1, name: '待删目录' };
              return null;
            },
            async all() {
              if (sql.includes('FROM folders')) return { results: [{ id: 1, name: '待删目录', parent_id: null }] };
              if (sql.includes('FROM files WHERE folder_id IN')) {
                return {
                  results: [
                    { id: 10, oss_key: 'zyxf/待删目录/a.doc', preview_key: 'zyxf/.preview/待删目录/a.doc.pdf' },
                  ],
                };
              }
              return { results: [] };
            },
            async run() { return { meta: { changes: 1 } }; },
          };
        },
      },
    };
    const res = await app.request(
      '/api/folders/1',
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
      env
    );
    assert.equal(res.status, 200);
    assert.deepEqual(deleted, ['zyxf/待删目录/a.doc', 'zyxf/.preview/待删目录/a.doc.pdf']);
  });

  test('routes degrade gracefully on legacy D1 schema without preview_key column', async () => {
    const token = await signToken(
      { sub: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const legacyCols = [
      { name: 'id' },
      { name: 'folder_id' },
      { name: 'name' },
      { name: 'oss_key' },
      { name: 'size' },
      { name: 'mime_type' },
      { name: 'ext' },
      { name: 'uploader' },
      { name: 'created_at' },
      { name: 'sort_order' },
    ];
    const guardSql = (sql) => {
      if (/\bpreview_key\b/i.test(sql)) {
        throw new Error(`SQLITE_ERROR: no such column: preview_key (${sql})`);
      }
    };
    const legacyEnv = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        async get() { return { body: new Uint8Array([1, 2]), httpMetadata: {}, customMetadata: {} }; },
        async put() { return { size: 2 }; },
        async delete() {},
        async list() {
          return {
            objects: [
              { key: 'zyxf/高数/高数讲义.pdf', size: 1024 },
              { key: 'zyxf/高数/新增.docx', size: 2048 },
            ],
            truncated: false,
          };
        },
      },
      DB: {
        prepare(sql) {
          guardSql(sql);
          return {
            bind() { return this; },
            async all() {
              if (sql.includes('PRAGMA table_info')) return { results: legacyCols };
              if (sql.includes('WITH RECURSIVE')) return { results: [{ id: 1, size: 1024 }] };
              if (sql.includes('FROM folders')) return { results: [{ id: 1, name: '高数', parent_id: null, sort_order: 1 }] };
              if (sql.includes('FROM files')) {
                return { results: [{ id: 10, folder_id: 1, name: '高数讲义.pdf', oss_key: 'zyxf/高数/高数讲义.pdf', size: 1024, ext: 'pdf' }] };
              }
              return { results: [] };
            },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', role: 'doc_admin', display_name: 'Admin', token_epoch: 0 };
              }
              if (sql.includes('AND id != ?')) return null;
              if (sql.includes('FROM folders')) return { id: 1, name: '高数', parent_id: null, sort_order: 1 };
              if (sql.includes('FROM files')) {
                return { id: 10, folder_id: 1, name: '高数讲义.pdf', oss_key: 'zyxf/高数/高数讲义.pdf', size: 1024, ext: 'pdf' };
              }
              return null;
            },
            async run() { return { meta: { changes: 1, last_row_id: 20 } }; },
          };
        },
        async batch(stmts) {
          return stmts.map(() => ({ results: [], meta: { changes: 1 } }));
        },
      },
    };

    const treeRes = await app.request('/api/folders/tree', {}, legacyEnv);
    assert.equal(treeRes.status, 200);

    const contentsRes = await app.request('/api/folders/1/contents', {}, legacyEnv);
    assert.equal(contentsRes.status, 200);
    const contentsBody = await contentsRes.json();
    assert.equal(contentsBody.files[0].has_preview, false);

    const urlRes = await app.request('/api/files/10/url', {}, legacyEnv);
    assert.equal(urlRes.status, 200);
    const urlBody = await urlRes.json();
    assert.equal(urlBody.preview_url, undefined);

    const previewRawRes = await app.request('/api/files/10/preview-raw', {}, legacyEnv);
    assert.equal(previewRawRes.status, 404);

    const putPreviewRes = await app.request(
      '/api/files/10/preview',
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array([1]) },
      legacyEnv
    );
    assert.equal(putPreviewRes.status, 503);

    const patchFileRes = await app.request(
      '/api/files/10',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '高数新讲义.pdf' }),
      },
      legacyEnv
    );
    assert.equal(patchFileRes.status, 200);

    const delFileRes = await app.request(
      '/api/files/10',
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
      legacyEnv
    );
    assert.equal(delFileRes.status, 200);

    const patchFolderRes = await app.request(
      '/api/folders/1',
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '高等数学' }),
      },
      legacyEnv
    );
    assert.equal(patchFolderRes.status, 200);

    const delFolderRes = await app.request(
      '/api/folders/1',
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
      legacyEnv
    );
    assert.equal(delFolderRes.status, 200);

    const syncRes = await app.request(
      '/api/sync',
      { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      legacyEnv
    );
    assert.equal(syncRes.status, 200);
    const syncBody = await syncRes.json();
    assert.equal(syncBody.added.files, 1);
    assert.equal(syncBody.repaired_files, 0);
  });
});
