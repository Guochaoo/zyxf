import { sanitizeAvatarUrl } from './shared.js';

const QQ_AUTHORIZE_URL = 'https://graph.qq.com/oauth2.0/authorize';
const QQ_TOKEN_URL = 'https://graph.qq.com/oauth2.0/token';
const QQ_ME_URL = 'https://graph.qq.com/oauth2.0/me';
const QQ_USERINFO_URL = 'https://graph.qq.com/user/get_user_info';

export function getQqConfig(env) {
  return {
    appId: (env?.QQ_APP_ID || '').trim(),
    appKey: (env?.QQ_APP_KEY || '').trim(),
  };
}

export function isQqOAuthEnabled(env) {
  const { appId, appKey } = getQqConfig(env);
  return Boolean(appId && appKey && env?.JWT_SECRET);
}

export function buildQqAuthorizeUrl({ env, redirectUri, state }) {
  const { appId } = getQqConfig(env);
  const url = new URL(QQ_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', appId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('scope', 'get_user_info');
  return url.toString();
}

async function parseQqJson(res, errorCode, label) {
  if (!res.ok) {
    const err = new Error(`${label} failed (${res.status})`);
    err.code = errorCode;
    throw err;
  }
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') {
    const err = new Error(`${label} returned invalid JSON`);
    err.code = errorCode;
    throw err;
  }
  return data;
}

export async function fetchQqIdentity({ env, code, redirectUri }) {
  const { appId, appKey } = getQqConfig(env);

  // 1) code -> access_token（fmt=json 避免 JSONP 包装）
  const tokenUrl = new URL(QQ_TOKEN_URL);
  tokenUrl.searchParams.set('grant_type', 'authorization_code');
  tokenUrl.searchParams.set('client_id', appId);
  tokenUrl.searchParams.set('client_secret', appKey);
  tokenUrl.searchParams.set('code', code);
  tokenUrl.searchParams.set('redirect_uri', redirectUri);
  tokenUrl.searchParams.set('fmt', 'json');

  const tokenData = await parseQqJson(
    await fetch(tokenUrl.toString()),
    'oauth_exchange_failed',
    'QQ token exchange'
  );
  const accessToken = tokenData.access_token;
  if (!accessToken || tokenData.error) {
    const err = new Error(tokenData.error_description || 'QQ access_token missing');
    err.code = 'oauth_exchange_failed';
    throw err;
  }

  // 2) access_token -> openid（仅显式开启 QQ_ENABLE_UNIONID=1 时请求 unionid，否则未获批应用会报 100048）
  const meUrl = new URL(QQ_ME_URL);
  meUrl.searchParams.set('access_token', accessToken);
  if (env?.QQ_ENABLE_UNIONID === '1') {
    meUrl.searchParams.set('unionid', '1');
  }
  meUrl.searchParams.set('fmt', 'json');

  const meData = await parseQqJson(
    await fetch(meUrl.toString()),
    'oauth_profile_failed',
    'QQ openid fetch'
  );
  const openid = typeof meData.openid === 'string' && meData.openid.trim();
  if (!openid || meData.error) {
    const err = new Error(meData.error_description || 'QQ openid missing');
    err.code = 'oauth_profile_failed';
    throw err;
  }
  const unionId = typeof meData.unionid === 'string' && meData.unionid.trim() ? meData.unionid.trim() : null;

  // 3) openid -> nickname & avatar
  const infoUrl = new URL(QQ_USERINFO_URL);
  infoUrl.searchParams.set('access_token', accessToken);
  infoUrl.searchParams.set('oauth_consumer_key', appId);
  infoUrl.searchParams.set('openid', openid);

  const profile = await parseQqJson(
    await fetch(infoUrl.toString()),
    'oauth_profile_failed',
    'QQ user profile fetch'
  );
  if (typeof profile.ret === 'number' && profile.ret !== 0) {
    const err = new Error(profile.msg || `QQ user profile error (${profile.ret})`);
    err.code = 'oauth_profile_failed';
    throw err;
  }

  const rawNickname = typeof profile.nickname === 'string' ? profile.nickname.trim() : '';
  const rawAvatar = profile.figureurl_qq_2 || profile.figureurl_qq_1 || profile.figureurl_qq || null;

  return {
    provider: 'qq',
    providerUid: openid,
    unionId,
    login: null,
    displayName: rawNickname || `QQ_${openid.slice(0, 6)}`,
    // QQ 头像偶发返回 http://，升级为 https:// 后再走白名单校验。
    avatarUrl: sanitizeAvatarUrl(rawAvatar, { upgradeHttp: true }),
    email: null,
    // QQ 登录不参与管理员角色裁决，避免将已绑定 GitHub 管理员的账号误降级为 user。
    isTeamAdmin: null,
  };
}

export const qqProvider = {
  id: 'qq',
  usesPkce: false,
  isEnabled: isQqOAuthEnabled,
  buildAuthorizeUrl: buildQqAuthorizeUrl,
  fetchIdentity: fetchQqIdentity,
};
