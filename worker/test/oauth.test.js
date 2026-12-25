import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app, scheduled } from '../src/index.js';
import {
  sanitizeAvatarUrl,
  createOAuthStateCookie,
  verifyOAuthStateCookie,
  isValidUserId,
  generateUserId,
} from '../src/oauth.js';

function createMemoryDb(seedUsers = [], seedIdentities = []) {
  let nextIdentityId = seedIdentities.reduce((m, i) => Math.max(m, i.id || 0), 0) + 1;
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
          if (sql.includes('FROM user_identities') && sql.includes('union_id = ?')) {
            const [provider, unionId] = bound;
            return identities.find((i) => i.provider === provider && i.union_id === unionId) || null;
          }
          if (sql.includes('FROM user_identities') && sql.includes('provider_uid = ?')) {
            const [provider, providerUid] = bound;
            return identities.find((i) => i.provider === provider && i.provider_uid === providerUid) || null;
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
          return null;
        },
        async all() {
          if (sql.includes('FROM user_identities') && sql.includes('WHERE user_id = ?')) {
            const [userId] = bound;
            return {
              results: identities
                .filter((i) => i.user_id === userId)
                .sort((a, b) => (a.created_at || 0) - (b.created_at || 0) || a.id - b.id),
            };
          }
          return { results: [] };
        },
        async run() {
          if (sql.startsWith('INSERT INTO users')) {
            const [id, role, displayName, avatarUrl, email, createdAt, updatedAt] = bound;
            users.push({
              id,
              role,
              display_name: displayName,
              avatar_url: avatarUrl,
              email,
              token_epoch: 0,
              created_at: createdAt,
              updated_at: updatedAt,
            });
            return { meta: { changes: 1, last_row_id: users.length } };
          }
          if (sql.startsWith('INSERT INTO user_identities')) {
            const [
              userId,
              provider,
              providerUid,
              unionId,
              login,
              displayName,
              avatarUrl,
              email,
              lastLoginAt,
              createdAt,
              updatedAt,
            ] = bound;
            const id = nextIdentityId++;
            identities.push({
              id,
              user_id: userId,
              provider,
              provider_uid: providerUid,
              union_id: unionId,
              login,
              display_name: displayName,
              avatar_url: avatarUrl,
              email,
              last_login_at: lastLoginAt,
              created_at: createdAt,
              updated_at: updatedAt,
            });
            return { meta: { changes: 1, last_row_id: id } };
          }
          if (sql.startsWith('UPDATE user_identities SET provider_uid = ?')) {
            const [providerUid, unionId, login, displayName, avatarUrl, email, lastLoginAt, updatedAt, id] = bound;
            const row = identities.find((i) => i.id === id);
            if (row) {
              row.provider_uid = providerUid;
              if (unionId) row.union_id = unionId;
              row.login = login;
              row.display_name = displayName;
              row.avatar_url = avatarUrl;
              row.email = email;
              row.last_login_at = lastLoginAt;
              row.updated_at = updatedAt;
            }
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (sql.startsWith('DELETE FROM user_identities WHERE user_id = ? AND provider = ?')) {
            const [userId, provider] = bound;
            const idx = identities.findIndex((i) => i.user_id === userId && i.provider === provider);
            if (idx >= 0) {
              identities.splice(idx, 1);
              return { meta: { changes: 1 } };
            }
            return { meta: { changes: 0 } };
          }
          if (sql.startsWith('UPDATE users SET role = ?')) {
            const [role, tokenEpoch, updatedAt, id] = bound;
            const row = users.find((u) => u.id === id);
            if (row) {
              row.role = role;
              row.token_epoch = tokenEpoch;
              row.updated_at = updatedAt;
            }
            return { meta: { changes: row ? 1 : 0 } };
          }
          if (sql.startsWith('UPDATE users SET display_name = ?')) {
            const [displayName, avatarUrl, email, updatedAt, id] = bound;
            const row = users.find((u) => u.id === id);
            if (row) {
              row.display_name = displayName;
              row.avatar_url = avatarUrl;
              row.email = email;
              row.updated_at = updatedAt;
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
    QQ_APP_ID: '',
    QQ_APP_KEY: '',
    OAUTH_PUBLIC_ORIGIN: 'https://zyxf.top',
    DB: db,
    ...overrides,
  };
}

function extractCookiePair(setCookie) {
  return setCookie.split(';')[0];
}

function mockOAuthFetch({
  ghUser,
  ghEmails = [],
  membershipStatus = 404,
  membershipBody = null,
  qqOpenid = 'OPENID_123456',
  qqUnionid = 'UNIONID_987654',
  qqNickname = 'QQ小明',
  qqAvatar = 'http://thirdqq.qlogo.cn/g?b=oidb&k=abc',
  expectUnionId = false,
} = {}) {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u === 'https://github.com/login/oauth/access_token') {
      return new Response(JSON.stringify({ access_token: 'gho_test_token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user') {
      return new Response(JSON.stringify(ghUser), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.github.com/user/emails') {
      return new Response(JSON.stringify(ghEmails), {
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
    if (u.startsWith('https://graph.qq.com/oauth2.0/token')) {
      return new Response(JSON.stringify({ access_token: 'qq_token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.startsWith('https://graph.qq.com/oauth2.0/me')) {
      assert.equal(u.includes('unionid=1'), expectUnionId);
      assert.ok(u.includes('fmt=json'));
      return new Response(JSON.stringify(expectUnionId ? { openid: qqOpenid, unionid: qqUnionid } : { openid: qqOpenid }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.startsWith('https://graph.qq.com/user/get_user_info')) {
      return new Response(
        JSON.stringify({ ret: 0, nickname: qqNickname, figureurl_qq_2: qqAvatar }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(`unexpected: ${u}`, { status: 500 });
  };
  return {
    restore() {
      globalThis.fetch = origFetch;
    },
  };
}

describe('Unified OAuth (GitHub + QQ) with usr_<ULID>', () => {
  test('generateUserId produces unique valid usr_<ULID> strings', () => {
    const a = generateUserId(1797850000000);
    const b = generateUserId(1797850000000);
    assert.ok(isValidUserId(a), a);
    assert.ok(isValidUserId(b), b);
    assert.notEqual(a, b);
    assert.equal(isValidUserId('1'), false);
  });

  test('GET /api/auth/providers reflects configured GitHub and QQ secrets', async () => {
    const db = createMemoryDb();
    const offRes = await app.request(
      '/api/auth/providers',
      {},
      makeEnv(db, { GITHUB_CLIENT_ID: '', GITHUB_CLIENT_SECRET: '' })
    );
    assert.deepEqual(await offRes.json(), { providers: [] });

    const ghOnly = await app.request('/api/auth/providers', {}, makeEnv(db));
    assert.deepEqual(await ghOnly.json(), { providers: ['github'] });

    const both = await app.request(
      '/api/auth/providers',
      {},
      makeEnv(db, { QQ_APP_ID: '101', QQ_APP_KEY: 'qq_key' })
    );
    assert.deepEqual(await both.json(), { providers: ['github', 'qq'] });
  });

  test('sanitizeAvatarUrl allows only HTTPS trusted hosts and supports HTTP upgrade for QQ', () => {
    assert.equal(
      sanitizeAvatarUrl('https://avatars.githubusercontent.com/u/1?v=4'),
      'https://avatars.githubusercontent.com/u/1?v=4'
    );
    assert.equal(sanitizeAvatarUrl('http://avatars.githubusercontent.com/u/1'), null);
    assert.equal(
      sanitizeAvatarUrl('http://thirdqq.qlogo.cn/g?b=oidb&k=abc', { upgradeHttp: true }),
      'https://thirdqq.qlogo.cn/g?b=oidb&k=abc'
    );
    assert.equal(sanitizeAvatarUrl('https://evil.example/avatar.png'), null);
    assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
  });

  test('OAuth state cookie validates signature, intent, and rejects tampering', async () => {
    const secret = 'test-secret-0123456789-0123456789';
    const { state, setCookie } = await createOAuthStateCookie({
      secret,
      provider: 'github',
      verifier: 'verifier123',
      intent: 'bind',
      bindUserId: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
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
    assert.equal(ok?.intent, 'bind');
    assert.equal(ok?.bindUserId, 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW');

    assert.equal(
      await verifyOAuthStateCookie({
        cookieHeader: cookiePair,
        secret,
        provider: 'github',
        returnedState: 'wrong-state',
      }),
      null
    );
    assert.equal(
      await verifyOAuthStateCookie({
        cookieHeader: `${cookiePair}x`,
        secret,
        provider: 'github',
        returnedState: state,
      }),
      null
    );
  });

  test('GitHub start sets PKCE S256 and QQ start omits PKCE', async () => {
    const db = createMemoryDb();
    const env = makeEnv(db, { QQ_APP_ID: '101', QQ_APP_KEY: 'qq_key' });

    const ghRes = await app.request('/api/auth/oauth/github/start', {}, env);
    assert.equal(ghRes.status, 302);
    const ghLoc = new URL(ghRes.headers.get('location'));
    assert.equal(ghLoc.origin, 'https://github.com');
    assert.equal(ghLoc.searchParams.get('scope'), 'read:user user:email read:org');
    assert.equal(ghLoc.searchParams.get('code_challenge_method'), 'S256');
    assert.ok(ghLoc.searchParams.get('code_challenge'));

    const qqRes = await app.request('/api/auth/oauth/qq/start', {}, env);
    assert.equal(qqRes.status, 302);
    const qqLoc = new URL(qqRes.headers.get('location'));
    assert.equal(qqLoc.origin, 'https://graph.qq.com');
    assert.equal(qqLoc.searchParams.get('client_id'), '101');
    assert.equal(qqLoc.searchParams.get('code_challenge'), null);
    assert.equal(qqLoc.searchParams.get('redirect_uri'), 'https://zyxf.top/api/auth/oauth/qq/callback');
  });

  test('GitHub login creates usr_<ULID>, grants admin, supports binding QQ without downgrading role, and protects unbinding last identity', async () => {
    const db = createMemoryDb();
    const env = makeEnv(db, { QQ_APP_ID: '101', QQ_APP_KEY: 'qq_key' });

    const mock = mockOAuthFetch({
      ghUser: {
        id: 1001,
        login: 'alice',
        name: 'Alice',
        avatar_url: 'https://avatars.githubusercontent.com/u/1001?v=4',
        email: null,
      },
      ghEmails: [{ email: 'alice@xjtu.edu.cn', primary: true, verified: true }],
      membershipStatus: 200,
      membershipBody: { state: 'active', role: 'member' },
      qqOpenid: 'QQ_OPEN_1',
      qqUnionid: 'QQ_UNION_1',
      qqNickname: '爱丽丝',
    });

    try {
      // 1. GitHub login
      const startRes = await app.request('/api/auth/oauth/github/start', {}, env);
      const state = new URL(startRes.headers.get('location')).searchParams.get('state');
      const cookie = extractCookiePair(startRes.headers.get('set-cookie'));
      const cbRes = await app.request(
        `/api/auth/oauth/github/callback?code=gh_code_1&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookie } },
        env
      );
      assert.equal(cbRes.status, 302);
      const authCode = new URL(cbRes.headers.get('location')).searchParams.get('auth_code');
      assert.ok(authCode);

      const exRes = await app.request(
        '/api/auth/oauth/exchange',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: authCode }) },
        env
      );
      assert.equal(exRes.status, 200);
      const { token, user } = await exRes.json();
      assert.ok(isValidUserId(user.id), user.id);
      assert.equal(user.role, 'doc_admin');
      assert.equal(user.display_name, 'Alice');
      assert.equal(user.identities.length, 1);

      // Exchange code is one-time
      const replay = await app.request(
        '/api/auth/oauth/exchange',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: authCode }) },
        env
      );
      assert.equal(replay.status, 401);

      // Cannot unbind the last login method
      const failUnbind = await app.request(
        '/api/auth/identities/github',
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
        env
      );
      assert.equal(failUnbind.status, 400);

      // 2. Authenticated bind QQ to the same usr_<ULID>
      const bindUnauth = await app.request('/api/auth/oauth/qq/bind-start', { method: 'POST' }, env);
      assert.equal(bindUnauth.status, 401);

      const bindStart = await app.request(
        '/api/auth/oauth/qq/bind-start',
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
        env
      );
      assert.equal(bindStart.status, 200);
      const bindBody = await bindStart.json();
      const bindState = new URL(bindBody.authorizeUrl).searchParams.get('state');
      const bindCookie = extractCookiePair(bindStart.headers.get('set-cookie'));

      const bindCb = await app.request(
        `/api/auth/oauth/qq/callback?code=qq_code_1&state=${encodeURIComponent(bindState)}`,
        { headers: { Cookie: bindCookie } },
        env
      );
      assert.equal(bindCb.status, 302);
      const bindCbLoc = new URL(bindCb.headers.get('location'));
      assert.equal(bindCbLoc.searchParams.get('bind_provider'), 'qq');
      assert.equal(bindCbLoc.searchParams.get('bind_status'), 'bound');
      assert.equal(db.users.length, 1);
      assert.equal(db.identities.length, 2);

      // 3. Logging in with QQ keeps the SAME user id, unified display_name/avatar, AND admin role!
      const qqStart = await app.request('/api/auth/oauth/qq/start', {}, env);
      const qqState = new URL(qqStart.headers.get('location')).searchParams.get('state');
      const qqCookie = extractCookiePair(qqStart.headers.get('set-cookie'));
      const qqCb = await app.request(
        `/api/auth/oauth/qq/callback?code=qq_code_2&state=${encodeURIComponent(qqState)}`,
        { headers: { Cookie: qqCookie } },
        env
      );
      const qqCode = new URL(qqCb.headers.get('location')).searchParams.get('auth_code');
      const qqEx = await app.request(
        '/api/auth/oauth/exchange',
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auth_code: qqCode }) },
        env
      );
      const qqData = await qqEx.json();
      assert.equal(qqData.user.id, user.id);
      assert.equal(qqData.user.role, 'doc_admin');
      assert.equal(qqData.user.display_name, 'Alice');
      assert.equal(qqData.user.identities.length, 2);
      assert.equal(
        qqData.user.identities.find((i) => i.provider === 'qq').avatar_url,
        'https://thirdqq.qlogo.cn/g?b=oidb&k=abc'
      );

      // 4. Reject binding an already-taken QQ identity to a second account
      const bobId = generateUserId();
      db.users.push({ id: bobId, role: 'user', display_name: 'Bob', avatar_url: null, email: null, token_epoch: 0, created_at: 1, updated_at: 1 });
      const { signToken } = await import('../src/auth.js');
      const bobToken = await signToken({ sub: bobId, id: bobId, role: 'user', token_epoch: 0 }, env.JWT_SECRET);
      const bobBindStart = await app.request(
        '/api/auth/oauth/qq/bind-start',
        { method: 'POST', headers: { Authorization: `Bearer ${bobToken}` } },
        env
      );
      const bobState = new URL((await bobBindStart.json()).authorizeUrl).searchParams.get('state');
      const bobCookie = extractCookiePair(bobBindStart.headers.get('set-cookie'));
      const bobCb = await app.request(
        `/api/auth/oauth/qq/callback?code=qq_code_3&state=${encodeURIComponent(bobState)}`,
        { headers: { Cookie: bobCookie } },
        env
      );
      assert.equal(new URL(bobCb.headers.get('location')).searchParams.get('oauth_error'), 'oauth_identity_taken');

      // 5. Unbind QQ succeeds when 2 identities exist
      const unbindOk = await app.request(
        '/api/auth/identities/qq',
        { method: 'DELETE', headers: { Authorization: `Bearer ${qqData.token}` } },
        env
      );
      assert.equal(unbindOk.status, 200);
      const unbindBody = await unbindOk.json();
      assert.equal(unbindBody.user.identities.length, 1);
      assert.equal(unbindBody.user.identities[0].provider, 'github');
    } finally {
      mock.restore();
    }
  });

  test('GitHub callback downgrades role and bumps token_epoch when user leaves web-admin team', async () => {
    const uid = generateUserId();
    const db = createMemoryDb(
      [{ id: uid, role: 'doc_admin', display_name: 'Alice', avatar_url: null, email: null, token_epoch: 0, created_at: 1, updated_at: 1 }],
      [{ id: 1, user_id: uid, provider: 'github', provider_uid: '1001', union_id: null, login: 'alice', display_name: 'Alice', avatar_url: null, email: null, last_login_at: 1, created_at: 1, updated_at: 1 }]
    );
    const env = makeEnv(db);

    const startRes = await app.request('/api/auth/oauth/github/start', {}, env);
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const cookie = extractCookiePair(startRes.headers.get('set-cookie'));

    const mock = mockOAuthFetch({
      ghUser: { id: 1001, login: 'alice', name: 'Alice', avatar_url: null, email: null },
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

  test('QQ oauth2.0/me sends unionid=1 only when QQ_ENABLE_UNIONID is 1', async () => {
    const db = createMemoryDb();
    const env = makeEnv(db, {
      QQ_APP_ID: '101',
      QQ_APP_KEY: 'qq_key',
      QQ_ENABLE_UNIONID: '1',
    });
    const mock = mockOAuthFetch({
      qqOpenid: 'QQ_OPEN_UID',
      qqUnionid: 'QQ_UNION_UID',
      expectUnionId: true,
    });
    try {
      const startRes = await app.request('/api/auth/oauth/qq/start', {}, env);
      const state = new URL(startRes.headers.get('location')).searchParams.get('state');
      const cookie = extractCookiePair(startRes.headers.get('set-cookie'));
      const cbRes = await app.request(
        `/api/auth/oauth/qq/callback?code=qq_uid_code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: cookie } },
        env
      );
      assert.equal(cbRes.status, 302);
      assert.ok(new URL(cbRes.headers.get('location')).searchParams.get('auth_code'));
      assert.equal(db.identities[0].union_id, 'QQ_UNION_UID');
    } finally {
      mock.restore();
    }
  });
});
