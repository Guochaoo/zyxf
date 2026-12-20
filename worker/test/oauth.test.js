import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, scheduled } from '../src/index.js';
import { sanitizeAvatarUrl, createOAuthStateCookie, verifyOAuthStateCookie } from '../src/oauth.js';

function createMemoryDb(seedUsers = [], seedIdentities = []) {
  let nextUserId = seedUsers.reduce((m, u) => Math.max(m, u.id), 0) + 1;
  let nextIdentityId = seedIdentities.reduce((m, i) => Math.max(m, i.id), 0) + 1;
  const users = seedUsers.map((u) => ({ ...u }));
  const identities = seedIdentities.map((i) => ({ ...i }));
  const exchangeCodes = new Map();

  return {
    users,
    identities,
    exchangeCodes,
    prepare(sql) {
      let bound = [];
      const q = {
        bind(...params) {
          bound = params;
          return q;
        },
        async first() {
          if (sql.includes('FROM user_identities') && sql.includes('provider_uid = ?')) {
            const [provider, providerUid] = bound;
            return identities.find((i) => i.provider === provider && i.provider_uid === providerUid) || null;
          }
          if (sql.includes('FROM user_identities') && sql.includes('WHERE user_id = ?')) {
            const [userId] = bound;
            const list = identities
              .filter((i) => i.user_id === userId)
              .sort((a, b) => b.updated_at - a.updated_at);
            return list[0] || null;
          }
          if (sql.includes('DELETE FROM oauth_exchange_codes') && sql.includes('RETURNING user_id')) {
            const [codeHash, now] = bound;
            const row = exchangeCodes.get(codeHash);
            if (!row || row.expires_at <= now) return null;
            exchangeCodes.delete(codeHash);
            return { user_id: row.user_id };
          }
          if (sql.includes('FROM users WHERE id = ?')) {
            const [id] = bound;
            return users.find((u) => u.id === id) || null;
          }
          if (sql.includes('FROM users WHERE username = ?')) {
            const [username] = bound;
            return users.find((u) => u.username === username) || null;
          }
          return null;
        },
        async run() {
          if (sql.startsWith('INSERT INTO users')) {
            const [username, role, createdAt] = bound;
            const id = nextUserId++;
            users.push({
              id,
              username,
              password_hash: '!oauth',
              role,
              created_at: createdAt,
              email: null,
              token_epoch: 0,
            });
            return { meta: { changes: 1, last_row_id: id } };
          }
          if (sql.startsWith('INSERT INTO user_identities')) {
            const [userId, provider, providerUid, displayName, avatarUrl, email, createdAt, updatedAt] = bound;
            const id = nextIdentityId++;
            identities.push({
              id,
              user_id: userId,
              provider,
              provider_uid: providerUid,
              union_id: null,
              display_name: displayName,
              avatar_url: avatarUrl,
              email,
              created_at: createdAt,
              updated_at: updatedAt,
            });
            return { meta: { changes: 1, last_row_id: id } };
          }
          if (sql.startsWith('UPDATE user_identities')) {
            const [displayName, avatarUrl, email, updatedAt, id] = bound;
            const row = identities.find((i) => i.id === id);
            if (row) {
              row.display_name = displayName;
              row.avatar_url = avatarUrl;
              row.email = email;
              row.updated_at = updatedAt;
            }
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (sql.startsWith('UPDATE users SET role = ?')) {
            const [role, tokenEpoch, id] = bound;
            const row = users.find((u) => u.id === id);
            if (row) {
              row.role = role;
              row.token_epoch = tokenEpoch;
            }
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (sql.startsWith('INSERT INTO oauth_exchange_codes')) {
            const [codeHash, userId, expiresAt, createdAt] = bound;
            exchangeCodes.set(codeHash, { code_hash: codeHash, user_id: userId, expires_at: expiresAt, created_at: createdAt });
            return { meta: { changes: 1 } };
          }
          return { meta: { changes: 0 } };
        },
        async all() {
          return { results: [] };
        },
      };
      return q;
    },
  };
}

function makeEnv(db, overrides = {}) {
  return {
    JWT_SECRET: 'test-secret-0123456789-0123456789',
    JWT_EXPIRES_IN: '7d',
    GITHUB_CLIENT_ID: 'gh_client_id',
    GITHUB_CLIENT_SECRET: 'gh_client_secret',
    GITHUB_ORG: 'xjtu-zyxf',
    GITHUB_ADMIN_TEAM: 'web-admin',
    OAUTH_PUBLIC_ORIGIN: 'https://zyxf.top',
    DB: db,
    ...overrides,
  };
}

function extractCookiePair(setCookie) {
  return setCookie.split(';')[0];
}

function mockGithubFetch({ user, emails = [], membershipStatus = 404, membershipBody = null }) {
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u === 'https://github.com/login/oauth/access_token') {
      return new Response(JSON.stringify({ access_token: 'gho_test_token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user') {
      return new Response(JSON.stringify(user), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user/emails') {
      return new Response(JSON.stringify(emails), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.startsWith('https://api.github.com/orgs/xjtu-zyxf/teams/web-admin/memberships/')) {
      return new Response(membershipBody ? JSON.stringify(membershipBody) : null, {
        status: membershipStatus,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('unexpected', { status: 500 });
  };
  return {
    calls,
    restore() {
      globalThis.fetch = origFetch;
    },
  };
}

describe('GitHub OAuth + xjtu-zyxf/web-admin team authorization', () => {
  test('GET /api/auth/providers reflects configured secrets', async () => {
    const db = createMemoryDb();
    const offRes = await app.request(
      '/api/auth/providers',
      {},
      makeEnv(db, { GITHUB_CLIENT_ID: '', GITHUB_CLIENT_SECRET: '' })
    );
    assert.deepEqual(await offRes.json(), { providers: [] });

    const onRes = await app.request('/api/auth/providers', {}, makeEnv(db));
    assert.deepEqual(await onRes.json(), { providers: ['github'] });
  });

  test('sanitizeAvatarUrl allows only HTTPS trusted avatar hosts', () => {
    assert.equal(
      sanitizeAvatarUrl('https://avatars.githubusercontent.com/u/1?v=4'),
      'https://avatars.githubusercontent.com/u/1?v=4'
    );
    assert.equal(sanitizeAvatarUrl('http://avatars.githubusercontent.com/u/1'), null);
    assert.equal(sanitizeAvatarUrl('https://evil.example/avatar.png'), null);
    assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
  });

  test('OAuth state cookie validates signature and rejects tampering', async () => {
    const secret = 'test-secret-0123456789-0123456789';
    const { state, setCookie } = await createOAuthStateCookie({
      secret,
      provider: 'github',
      verifier: 'verifier123',
      isSecure: true,
    });
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('SameSite=Lax'));
    assert.ok(setCookie.includes('Secure'));

    const cookiePair = extractCookiePair(setCookie);
    const ok = await verifyOAuthStateCookie({
      cookieHeader: cookiePair,
      secret,
      provider: 'github',
      returnedState: state,
    });
    assert.equal(ok?.verifier, 'verifier123');

    const badState = await verifyOAuthStateCookie({
      cookieHeader: cookiePair,
      secret,
      provider: 'github',
      returnedState: 'wrong-state',
    });
    assert.equal(badState, null);

    const tampered = await verifyOAuthStateCookie({
      cookieHeader: `${cookiePair}x`,
      secret,
      provider: 'github',
      returnedState: state,
    });
    assert.equal(tampered, null);
  });

  test('start sets PKCE S256 and read-only scopes (no repo write scope)', async () => {
    const db = createMemoryDb();
    const res = await app.request('/api/auth/oauth/github/start', {}, makeEnv(db));
    assert.equal(res.status, 302);
    const loc = new URL(res.headers.get('location'));
    assert.equal(loc.origin, 'https://github.com');
    assert.equal(loc.pathname, '/login/oauth/authorize');
    assert.equal(loc.searchParams.get('client_id'), 'gh_client_id');
    assert.equal(loc.searchParams.get('redirect_uri'), 'https://zyxf.top/api/auth/oauth/github/callback');
    assert.equal(loc.searchParams.get('scope'), 'read:user user:email read:org');
    assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(loc.searchParams.get('code_challenge'));
    assert.ok(loc.searchParams.get('state'));
    assert.ok(res.headers.get('set-cookie')?.includes('zyxf_oauth_state='));
  });

  test('callback grants admin only to active xjtu-zyxf/web-admin member and consumes code once', async () => {
    const db = createMemoryDb([
      { id: 1, username: 'admin', password_hash: '$2a$10$hash', role: 'admin', email: 'same@xjtu.edu.cn', token_epoch: 0 },
    ]);
    const env = makeEnv(db);

    const startRes = await app.request('/api/auth/oauth/github/start', {}, env);
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const cookie = extractCookiePair(startRes.headers.get('set-cookie'));

    const mock = mockGithubFetch({
      user: {
        id: 1001,
        login: 'alice',
        name: 'Alice',
        avatar_url: 'https://avatars.githubusercontent.com/u/1001?v=4',
        email: null,
      },
      emails: [{ email: 'same@xjtu.edu.cn', primary: true, verified: true }],
      membershipStatus: 200,
      membershipBody: { state: 'active', role: 'member' },
    });

    try {
      const cbRes = await app.request(
        `/api/auth/oauth/github/callback?code=gh_code_1&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookie } },
        env
      );
      assert.equal(cbRes.status, 302);
      const cbLoc = new URL(cbRes.headers.get('location'));
      assert.equal(cbLoc.pathname, '/auth/callback');
      const authCode = cbLoc.searchParams.get('auth_code');
      assert.ok(authCode);

      // 不应按邮箱自动合并到已有本地管理员账号（id=1），必须新建独立账号（id=2）
      assert.equal(db.users.length, 2);
      assert.equal(db.users[1].role, 'admin');
      assert.equal(db.users[1].password_hash, '!oauth');
      assert.equal(db.users[1].email, null);
      assert.equal(db.identities[0].email, 'same@xjtu.edu.cn');

      const exRes = await app.request(
        '/api/auth/oauth/exchange',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ auth_code: authCode }),
        },
        env
      );
      assert.equal(exRes.status, 200);
      const exBody = await exRes.json();
      assert.ok(exBody.token);
      assert.equal(exBody.user.role, 'admin');
      assert.equal(exBody.user.display_name, 'Alice');
      assert.equal(exBody.user.avatar_url, 'https://avatars.githubusercontent.com/u/1001?v=4');

      // 交换码只能消费一次
      const replayRes = await app.request(
        '/api/auth/oauth/exchange',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ auth_code: authCode }),
        },
        env
      );
      assert.equal(replayRes.status, 401);

      // 用换来的 JWT 调 /api/auth/me 能返回头像与昵称
      const meRes = await app.request(
        '/api/auth/me',
        { headers: { Authorization: `Bearer ${exBody.token}` } },
        env
      );
      assert.equal(meRes.status, 200);
      const meBody = await meRes.json();
      assert.equal(meBody.user.role, 'admin');
      assert.equal(meBody.user.display_name, 'Alice');
    } finally {
      mock.restore();
    }
  });

  test('callback downgrades role and bumps token_epoch when user leaves web-admin team', async () => {
    const db = createMemoryDb(
      [{ id: 2, username: 'gh_alice', password_hash: '!oauth', role: 'admin', email: null, token_epoch: 0 }],
      [{ id: 1, user_id: 2, provider: 'github', provider_uid: '1001', display_name: 'Alice', avatar_url: null, email: null, created_at: 1, updated_at: 1 }]
    );
    const env = makeEnv(db);

    const startRes = await app.request('/api/auth/oauth/github/start', {}, env);
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const cookie = extractCookiePair(startRes.headers.get('set-cookie'));

    const mock = mockGithubFetch({
      user: { id: 1001, login: 'alice', name: 'Alice', avatar_url: null, email: null },
      membershipStatus: 200,
      membershipBody: { state: 'pending', role: 'member' },
    });

    try {
      const cbRes = await app.request(
        `/api/auth/oauth/github/callback?code=gh_code_2&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookie } },
        env
      );
      assert.equal(cbRes.status, 302);
      assert.equal(db.users[0].role, 'user');
      assert.equal(db.users[0].token_epoch, 1);
    } finally {
      mock.restore();
    }
  });

  test('callback rejects missing/invalid state cookie', async () => {
    const db = createMemoryDb();
    const res = await app.request(
      '/api/auth/oauth/github/callback?code=abc&state=xyz',
      {},
      makeEnv(db)
    );
    assert.equal(res.status, 302);
    assert.equal(new URL(res.headers.get('location')).searchParams.get('oauth_error'), 'oauth_state_invalid');
  });

  test('scheduled prunes expired oauth_exchange_codes alongside download_logs', async () => {
    const sqls = [];
    const env = {
      DOWNLOAD_LOG_RETENTION_DAYS: '30',
      DB: {
        prepare(sql) {
          sqls.push(sql);
          return {
            bind() {
              return this;
            },
            async run() {
              return { meta: { changes: 0 } };
            },
          };
        },
      },
    };
    await scheduled({}, env);
    assert.ok(sqls.some((s) => s.includes('DELETE FROM download_logs')));
    assert.ok(sqls.some((s) => s.includes('DELETE FROM oauth_exchange_codes')));
  });
});
