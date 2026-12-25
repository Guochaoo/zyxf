import { Hono } from 'hono';
import { signToken } from '../auth.js';
import {
  bindIdentityToUser,
  clearOAuthStateCookie,
  consumeExchangeCode,
  createExchangeCode,
  createOAuthStateCookie,
  generatePkcePair,
  getEnabledProviders,
  getOAuthPublicOrigin,
  getProvider,
  getUserPublicProfile,
  listUserIdentities,
  unbindIdentity,
  upsertOAuthUser,
  verifyOAuthStateCookie,
} from '../oauth.js';

const app = new Hono();

function redirectWithCookie(location, setCookie, status = 302) {
  const headers = new Headers({ Location: location });
  if (setCookie) headers.append('Set-Cookie', setCookie);
  return new Response(null, { status, headers });
}

function stripEpoch(profile) {
  const { token_epoch: _epoch, ...publicUser } = profile;
  return publicUser;
}

app.get('/providers', (c) => {
  return c.json({ providers: getEnabledProviders(c.env) });
});

app.get('/oauth/:provider/start', async (c) => {
  const provider = getProvider(c.req.param('provider'));
  if (!provider) {
    return c.json({ error: '不支持的登录方式' }, 404);
  }
  const origin = getOAuthPublicOrigin(c.env, c.req.url);
  if (!provider.isEnabled(c.env)) {
    return c.redirect(`${origin}/login?oauth_error=oauth_provider_unavailable`, 302);
  }
  const isSecure = origin.startsWith('https://');
  const redirectUri = `${origin}/api/auth/oauth/${provider.id}/callback`;
  const pkce = provider.usesPkce ? await generatePkcePair() : null;
  const { state, setCookie } = await createOAuthStateCookie({
    secret: c.env.JWT_SECRET,
    provider: provider.id,
    verifier: pkce?.verifier || null,
    intent: 'login',
    isSecure,
  });

  const authorizeUrl = provider.buildAuthorizeUrl({
    env: c.env,
    redirectUri,
    state,
    codeChallenge: pkce?.challenge,
  });
  return redirectWithCookie(authorizeUrl, setCookie, 302);
});

// 绑定必须走 POST + Authorization Bearer：浏览器 GET 跳转不会携带 JWT 请求头。
app.post('/oauth/:provider/bind-start', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'unauthenticated' }, 401);
  }

  const provider = getProvider(c.req.param('provider'));
  if (!provider) {
    return c.json({ error: '不支持的登录方式' }, 404);
  }
  if (!provider.isEnabled(c.env)) {
    return c.json({ error: '当前未启用该登录方式' }, 503);
  }

  const origin = getOAuthPublicOrigin(c.env, c.req.url);
  const isSecure = origin.startsWith('https://');
  const redirectUri = `${origin}/api/auth/oauth/${provider.id}/callback`;
  const pkce = provider.usesPkce ? await generatePkcePair() : null;
  const { state, setCookie } = await createOAuthStateCookie({
    secret: c.env.JWT_SECRET,
    provider: provider.id,
    verifier: pkce?.verifier || null,
    intent: 'bind',
    bindUserId: user.id,
    isSecure,
  });

  const authorizeUrl = provider.buildAuthorizeUrl({
    env: c.env,
    redirectUri,
    state,
    codeChallenge: pkce?.challenge,
  });
  c.header('Set-Cookie', setCookie);
  return c.json({ authorizeUrl });
});

app.get('/oauth/:provider/callback', async (c) => {
  const providerId = String(c.req.param('provider') || '').toLowerCase();
  const provider = getProvider(providerId);
  const origin = getOAuthPublicOrigin(c.env, c.req.url);
  const isSecure = origin.startsWith('https://');
  const clearCookie = clearOAuthStateCookie(isSecure);
  const failRedirect = (reason, targetPath = '/login') =>
    redirectWithCookie(`${origin}${targetPath}?oauth_error=${encodeURIComponent(reason)}`, clearCookie, 302);

  if (!provider || !provider.isEnabled(c.env)) {
    return failRedirect('oauth_provider_unavailable');
  }

  const statePayload = await verifyOAuthStateCookie({
    cookieHeader: c.req.header('cookie') || '',
    secret: c.env.JWT_SECRET,
    provider: provider.id,
    returnedState: c.req.query('state') || '',
  });
  const failTarget = statePayload?.intent === 'bind' ? '/' : '/login';

  if (c.req.query('error')) {
    return failRedirect('oauth_denied', failTarget);
  }

  const code = c.req.query('code') || '';
  if (!code || !statePayload || (provider.usesPkce && !statePayload.verifier)) {
    return failRedirect('oauth_state_invalid', failTarget);
  }

  try {
    const redirectUri = `${origin}/api/auth/oauth/${provider.id}/callback`;
    const identity = await provider.fetchIdentity({
      env: c.env,
      code,
      codeVerifier: statePayload.verifier,
      redirectUri,
    });

    if (statePayload.intent === 'bind') {
      const bound = await bindIdentityToUser(c.env.DB, statePayload.bindUserId, identity);
      // 绑定完成后同步签发一次性 auth_code（若绑定触发了 GitHub 管理员提权，可无感刷新 JWT）。
      const authCode = await createExchangeCode(c.env.DB, bound.user.id);
      const url = new URL(`${origin}/auth/callback`);
      url.searchParams.set('auth_code', authCode);
      url.searchParams.set('bind_provider', provider.id);
      url.searchParams.set('bind_status', bound.status);
      return redirectWithCookie(url.toString(), clearCookie, 302);
    }

    const user = await upsertOAuthUser(c.env.DB, identity);
    const authCode = await createExchangeCode(c.env.DB, user.id);
    return redirectWithCookie(
      `${origin}/auth/callback?auth_code=${encodeURIComponent(authCode)}`,
      clearCookie,
      302
    );
  } catch (err) {
    console.error(`${provider.id} OAuth callback error:`, err?.message || err);
    return failRedirect(err?.code || 'oauth_exchange_failed', failTarget);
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
      sub: profile.id,
      id: profile.id,
      role: profile.role,
      token_epoch: profile.token_epoch || 0,
    },
    c.env.JWT_SECRET,
    c.env.JWT_EXPIRES_IN || '7d'
  );

  return c.json({ token, user: stripEpoch(profile) });
});

app.get('/me', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null });

  const profile = await getUserPublicProfile(c.env.DB, user.id).catch(() => null);
  if (!profile) return c.json({ user });
  return c.json({ user: stripEpoch(profile) });
});

app.get('/identities', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'unauthenticated' }, 401);
  const identities = await listUserIdentities(c.env.DB, user.id);
  return c.json({ identities });
});

app.delete('/identities/:provider', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'unauthenticated' }, 401);
  const providerId = String(c.req.param('provider') || '').toLowerCase();
  const res = await unbindIdentity(c.env.DB, user.id, providerId);
  if (!res.ok) {
    return c.json({ error: res.error }, res.status);
  }
  return c.json({ user: stripEpoch(res.user) });
});

export default app;
