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

    // 上游失败时应落结构化错误日志，并对客户端返回细分错误提示（#89）
    const origConsoleError = console.error;
    const errorLogs = [];
    console.error = (line) => errorLogs.push(String(line));
    try {
      const failAiEnv = {
        ...mockEnv,
        WORKERS_AI_MODEL: '@cf/test/no-tools',
        AI: {
          async run() {
            throw new Error('400 Function call is not supported for this model');
          },
        },
      };
      const failRes = await app.request(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: [{ role: 'user', content: '找高数资料' }] }),
        },
        failAiEnv
      );
      assert.equal(failRes.status, 200);
      const failSse = await failRes.text();
      assert.ok(failSse.includes('当前模型不支持工具调用'), failSse);
      assert.ok(
        errorLogs.some((l) => l.includes('"tag":"chat.ai_failed"') && l.includes('@cf/test/no-tools')),
        `expected chat.ai_failed log, got: ${errorLogs.join('\n')}`
      );
    } finally {
      console.error = origConsoleError;
    }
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

  test('GET /api/files/:id/raw enforces shouldForceDownload and valid HTTP Range headers', async () => {
    const payload = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    let currentFile = { id: 10, name: '高数讲义.pdf', oss_key: 'zyxf/高数讲义.pdf', ext: 'pdf', size: 10 };

    const rawEnv = {
      ...mockEnv,
      DB: {
        prepare() {
          return {
            bind() { return this; },
            async first() { return currentFile; },
          };
        },
      },
      BUCKET: {
        async get(_key, opts) {
          const r = opts?.range;
          if (r) {
            if (typeof r.suffix === 'number') {
              const len = Math.min(r.suffix, payload.length);
              const slice = payload.slice(payload.length - len);
              return {
                body: slice,
                size: payload.length,
                range: { suffix: len },
                httpEtag: '"etag-1"',
                writeHttpMetadata() {},
              };
            }
            const start = r.offset || 0;
            if (start >= payload.length) {
              return {
                body: undefined,
                size: payload.length,
                range: { offset: start, length: 0 },
                httpEtag: '"etag-1"',
                writeHttpMetadata() {},
              };
            }
            const len = Math.min(r.length ?? (payload.length - start), payload.length - start);
            const slice = payload.slice(start, start + len);
            return {
              body: slice,
              size: payload.length,
              range: { offset: start, length: len },
              httpEtag: '"etag-1"',
              writeHttpMetadata() {},
            };
          }
          return {
            body: payload,
            size: payload.length,
            httpEtag: '"etag-1"',
            writeHttpMetadata() {},
          };
        },
      },
    };

    // 1. 合法 Range 返回 206 + Content-Range + Content-Length
    const partialRes = await app.request(
      '/api/files/10/raw',
      { headers: { Range: 'bytes=2-5' } },
      rawEnv
    );
    assert.equal(partialRes.status, 206);
    assert.equal(partialRes.headers.get('content-range'), 'bytes 2-5/10');
    assert.equal(partialRes.headers.get('content-length'), '4');
    assert.equal(partialRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(partialRes.headers.get('content-disposition').startsWith('inline;'));
    assert.deepEqual(new Uint8Array(await partialRes.arrayBuffer()), new Uint8Array([2, 3, 4, 5]));

    // 2. suffix Range 返回末尾字节
    const suffixRes = await app.request(
      '/api/files/10/raw',
      { headers: { Range: 'bytes=-3' } },
      rawEnv
    );
    assert.equal(suffixRes.status, 206);
    assert.equal(suffixRes.headers.get('content-range'), 'bytes 7-9/10');
    assert.equal(suffixRes.headers.get('content-length'), '3');

    // 3. 越界与语法错误 Range 返回 416 + Content-Range: bytes */total
    const oobRes = await app.request(
      '/api/files/10/raw',
      { headers: { Range: 'bytes=50-60' } },
      rawEnv
    );
    assert.equal(oobRes.status, 416);
    assert.equal(oobRes.headers.get('content-range'), 'bytes */10');

    const badRes = await app.request(
      '/api/files/10/raw',
      { headers: { Range: 'bytes=5-2' } },
      rawEnv
    );
    assert.equal(badRes.status, 416);

    // 4. SVG 强制走 attachment（防同源 XSS），PDF 与 PNG 保持 inline
    currentFile = { id: 11, name: 'xss.svg', oss_key: 'zyxf/xss.svg', ext: 'svg', size: 10 };
    const svgRes = await app.request('/api/files/11/raw', {}, rawEnv);
    assert.equal(svgRes.status, 200);
    assert.ok(svgRes.headers.get('content-disposition').startsWith('attachment;'));
    assert.equal(svgRes.headers.get('content-type'), 'image/svg+xml');
  });

  test('PUT /api/files/upload enforces isExtAllowed (rejects unlisted extensions)', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const res = await app.request(
      '/api/files/upload?filename=icon.svg&folder_id=1&size=4',
      { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: new Uint8Array(4) },
      mockEnv
    );
    assert.equal(res.status, 400);
  });

  test('POST /api/sync stores accurate MIME type from getContentType', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'doc_admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const insertedMimes = [];
    const env = {
      ...mockEnv,
      R2_KEY_PREFIX: 'zyxf/',
      BUCKET: {
        async list() {
          return {
            objects: [
              { key: 'zyxf/notes.txt', size: 12, uploaded: new Date() },
              { key: 'zyxf/chart.png', size: 34, uploaded: new Date() },
            ],
            truncated: false,
          };
        },
      },
      DB: {
        prepare(sql) {
          let bound = [];
          return {
            bind(...args) { bound = args; return this; },
            async all() { return { results: [] }; },
            async first() {
              if (sql.includes('FROM users')) {
                return { id: 1, username: 'admin', role: 'doc_admin', token_epoch: 0 };
              }
              return null;
            },
            async run() {
              if (sql.includes('INSERT INTO files')) {
                insertedMimes.push(bound[4]);
              }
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
    assert.deepEqual(insertedMimes, ['text/plain; charset=utf-8', 'image/png']);
  });

  test('POST /api/files/preview-events validates payload and returns 204', async () => {
    const okRes = await app.request(
      '/api/files/preview-events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: 10, ext: 'docx', viewer: 'office', event: 'timeout', size: 1024 }),
      },
      mockEnv
    );
    assert.equal(okRes.status, 204);

    const badRes = await app.request(
      '/api/files/preview-events',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'invalid', viewer: 'office' }),
      },
      mockEnv
    );
    assert.equal(badRes.status, 400);
  });

  test('GET / and GET /folder/:id inject SSR #boot-list and #boot-contents into index.html (#162)', async () => {
    const baseHtml = '<!doctype html><html><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>';
    const ssrEnv = {
      ...mockEnv,
      ASSETS: {
        async fetch() {
          return new Response(baseHtml, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        },
      },
    };

    const res = await app.request('/', { headers: { Accept: 'text/html' } }, ssrEnv);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-ssr-boot'), '1');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    const html = await res.text();
    assert.ok(html.includes('id="boot-list"'), html);
    assert.ok(html.includes('records-tag'), html);
    assert.ok(html.includes('高数讲义.pdf'), html);
    assert.ok(html.includes('id="boot-contents"'), html);
    assert.ok(html.includes('contents:0:manual:asc'), html);

    const subRes = await app.request('/folder/1', { headers: { Accept: 'text/html' } }, ssrEnv);
    assert.equal(subRes.status, 200);
    const subHtml = await subRes.text();
    assert.ok(subHtml.includes('contents:1:manual:asc'), subHtml);
  });
});
