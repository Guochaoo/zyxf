import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.js';
import { listStorageObjects } from '../src/storage.js';
import { isSafeLlmBaseUrl } from '../src/routes/chat.js';
import { signToken } from '../src/auth.js';

describe('Cloudflare Worker API Integration Tests', () => {
  // 模拟 D1 数据库及环境变量，验证 Worker 代码的逻辑正确性
  const mockEnv = {
    JWT_SECRET: 'test-secret-0123456789-0123456789',
    JWT_EXPIRES_IN: '7d',
    STORAGE_DRIVER: 'r2',
    R2_PUBLIC_BASE: 'https://r2.test',
    OSS_PUBLIC_BASE: 'https://oss.test',
    DB: {
      prepare(sql) {
        return {
          bind(...params) {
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
              return { id: 1, username: 'admin', role: 'admin', token_epoch: 0, password_hash: '$2a$10$abcdef' };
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
      async get(key) {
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

  test('GET /api/files/10/url returns download url', async () => {
    const res = await app.request('/api/files/10/url', {}, mockEnv);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.url.includes('/api/files/10/raw') || body.url.includes('https://r2.test'));
    assert.equal(body.name, '高数讲义.pdf');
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

  test('POST /api/auth/login rejects empty body', async () => {
    const res = await app.request(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      mockEnv
    );
    assert.equal(res.status, 400);
  });

  test('POST /api/auth/register/code returns 503 when mail is not configured', async () => {
    const res = await app.request(
      '/api/auth/register/code',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@xjtu.edu.cn' }),
      },
      mockEnv
    );
    assert.equal(res.status, 503);
  });

  test('Legacy /dzhz and /games routes redirect or return 410', async () => {
    const dzhzRoot = await app.request('/dzhz', {}, mockEnv);
    assert.equal(dzhzRoot.status, 301);
    assert.equal(dzhzRoot.headers.get('location'), 'https://dzhz.top/');

    const dzhzLegal = await app.request('/dzhz/legal?v=1', {}, mockEnv);
    assert.equal(dzhzLegal.status, 301);
    assert.equal(dzhzLegal.headers.get('location'), 'https://dzhz.top/dzhz/legal?v=1');

    const gamesRes = await app.request('/games/health', {}, mockEnv);
    assert.equal(gamesRes.status, 410);
    const gamesBody = await gamesRes.json();
    assert.ok(gamesBody.error);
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

  test('authMiddleware accepts legacy epoch claim from Node JWT', async () => {
    const token = await signToken(
      { id: 1, username: 'admin', role: 'admin', epoch: 0 },
      mockEnv.JWT_SECRET
    );
    const res = await app.request(
      '/api/auth/me',
      { headers: { Authorization: `Bearer ${token}` } },
      mockEnv
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user?.username, 'admin');
  });

  test('AI chat status, SSRF guard, and tool-calling files event', async () => {
    assert.equal(isSafeLlmBaseUrl('https://api.openai.com/v1'), true);
    assert.equal(isSafeLlmBaseUrl('http://api.openai.com/v1'), false);
    assert.equal(isSafeLlmBaseUrl('https://127.0.0.1/v1'), false);
    assert.equal(isSafeLlmBaseUrl('https://169.254.169.254/latest'), false);
    assert.equal(isSafeLlmBaseUrl('https://localhost/v1'), false);

    const statusOff = await app.request('/api/chat/status', {}, mockEnv);
    assert.equal((await statusOff.json()).enabled, false);

    // 未登录使用自带 Key 时返回 401
    const unauth = await app.request(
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
    assert.equal(unauth.status, 401);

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
});
