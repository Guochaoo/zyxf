import { Hono } from 'hono';
import { dbGet } from '../db.js';
import { signToken, comparePassword } from '../auth.js';
import {
  buildGithubAuthorizeUrl,
  clearOAuthStateCookie,
  consumeExchangeCode,
  createExchangeCode,
  createOAuthStateCookie,
  fetchGithubIdentity,
  generatePkcePair,
  getEnabledProviders,
  getOAuthPublicOrigin,
  getUserPublicProfile,
  isGithubOAuthEnabled,
  upsertGithubUser,
  verifyOAuthStateCookie,
} from '../oauth.js';

const app = new Hono();

function redirectWithCookie(location, setCookie, status = 302) {
  const headers = new Headers({ Location: location });
  if (setCookie) headers.append('Set-Cookie', setCookie);
  return new Response(null, { status, headers });
}

app.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { username, password } = body || {};
  const nil = (v) => v === undefined || v === null || v === '';

  if (nil(username) || nil(password)) {
    return c.json({ error: '用户名和密码不能为空' }, 400);
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    return c.json({ error: '用户名和密码格式不正确' }, 400);
  }

  const identifier = username.trim();
  if (!identifier || !password) {
    return c.json({ error: '用户名和密码不能为空' }, 400);
  }

  // 允许通过用户名或邮箱登录（兼容存量已注册账号）
  const user = await dbGet(
    c.env.DB,
    'SELECT id, username, password_hash, role, token_epoch, email FROM users WHERE username = ? OR email = ?',
    identifier,
    identifier.toLowerCase()
  );

  if (!user || !(await comparePassword(password, user.password_hash))) {
    return c.json({ error: '用户名或密码错误' }, 401);
  }

  const token = await signToken(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      token_epoch: user.token_epoch || 0,
    },
    c.env.JWT_SECRET,
    c.env.JWT_EXPIRES_IN || '7d'
  );

  return c.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      email: user.email,
    },
  });
});

app.get('/providers', (c) => {
  return c.json({ providers: getEnabledProviders(c.env) });
});

app.get('/oauth/github/start', async (c) => {
  if (!isGithubOAuthEnabled(c.env)) {
    return c.json({ error: 'GitHub 登录未配置' }, 503);
  }

  const origin = getOAuthPublicOrigin(c.env, c.req.url);
  const isSecure = origin.startsWith('https://');
  const redirectUri = `${origin}/api/auth/oauth/github/callback`;
  const { verifier, challenge } = await generatePkcePair();
  const { state, setCookie } = await createOAuthStateCookie({
    secret: c.env.JWT_SECRET,
    provider: 'github',
    verifier,
    isSecure,
  });

  const authorizeUrl = buildGithubAuthorizeUrl({
    env: c.env,
    redirectUri,
    state,
    codeChallenge: challenge,
  });
  return redirectWithCookie(authorizeUrl, setCookie, 302);
});

app.get('/oauth/github/callback', async (c) => {
  const origin = getOAuthPublicOrigin(c.env, c.req.url);
  const isSecure = origin.startsWith('https://');
  const clearCookie = clearOAuthStateCookie(isSecure);
  const failRedirect = (reason) =>
    redirectWithCookie(`${origin}/login?oauth_error=${encodeURIComponent(reason)}`, clearCookie, 302);

  if (!isGithubOAuthEnabled(c.env)) {
    return failRedirect('oauth_provider_unavailable');
  }

  if (c.req.query('error')) {
    return failRedirect('oauth_denied');
  }

  const code = c.req.query('code') || '';
  const returnedState = c.req.query('state') || '';
  if (!code || !returnedState) {
    return failRedirect('oauth_state_invalid');
  }

  const statePayload = await verifyOAuthStateCookie({
    cookieHeader: c.req.header('cookie') || '',
    secret: c.env.JWT_SECRET,
    provider: 'github',
    returnedState,
  });
  if (!statePayload?.verifier) {
    return failRedirect('oauth_state_invalid');
  }

  try {
    const redirectUri = `${origin}/api/auth/oauth/github/callback`;
    const identity = await fetchGithubIdentity({
      env: c.env,
      code,
      codeVerifier: statePayload.verifier,
      redirectUri,
    });
    const user = await upsertGithubUser(c.env.DB, identity);
    const authCode = await createExchangeCode(c.env.DB, user.id);
    return redirectWithCookie(
      `${origin}/auth/callback?auth_code=${encodeURIComponent(authCode)}`,
      clearCookie,
      302
    );
  } catch (err) {
    console.error('GitHub OAuth callback error:', err?.message || err);
    return failRedirect(err?.code || 'oauth_exchange_failed');
  }
});

app.post('/oauth/exchange', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const authCode = typeof body?.auth_code === 'string' ? body.auth_code.trim() : '';
  if (!authCode) {
    return c.json({ error: '缺少授权交换码' }, 400);
  }

  const userId = await consumeExchangeCode(c.env.DB, authCode);
  if (!userId) {
    return c.json({ error: '登录凭证已失效，请重试' }, 401);
  }

  const profile = await getUserPublicProfile(c.env.DB, userId);
  if (!profile) {
    return c.json({ error: '用户不存在' }, 404);
  }

  const token = await signToken(
    {
      id: profile.id,
      username: profile.username,
      role: profile.role,
      token_epoch: profile.token_epoch || 0,
    },
    c.env.JWT_SECRET,
    c.env.JWT_EXPIRES_IN || '7d'
  );

  const { token_epoch: _epoch, ...publicUser } = profile;
  return c.json({ token, user: publicUser });
});

app.get('/me', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null });

  const profile = await getUserPublicProfile(c.env.DB, user.id).catch(() => null);
  if (!profile) return c.json({ user });
  const { token_epoch: _epoch, ...publicUser } = profile;
  return c.json({ user: publicUser });
});

export default app;
