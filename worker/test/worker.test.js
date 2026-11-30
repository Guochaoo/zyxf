import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/index.js';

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
});
