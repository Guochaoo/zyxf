import crypto from 'node:crypto';
import { dbGet, dbRun } from './db.js';

export const OAUTH_STATE_COOKIE = 'zyxf_oauth_state';
const STATE_TTL_SEC = 600;
const EXCHANGE_CODE_TTL_MS = 60 * 1000;
const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_SCOPE = 'read:user user:email read:org';
const ALLOWED_AVATAR_HOSTS = new Set([
  'avatars.githubusercontent.com',
  'thirdwx.qlogo.cn',
  'q.qlogo.cn',
  'thirdqq.qlogo.cn',
]);

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const binary = atob(s);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBase64Url(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Base64Url(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(digest));
}

async function getHmacKey(secret) {
  return await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function safeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function getGithubConfig(env) {
  return {
    clientId: (env?.GITHUB_CLIENT_ID || '').trim(),
    clientSecret: (env?.GITHUB_CLIENT_SECRET || '').trim(),
    org: (env?.GITHUB_ORG || 'xjtu-zyxf').trim(),
    teamSlug: (env?.GITHUB_ADMIN_TEAM || 'web-admin').trim(),
  };
}

export function isGithubOAuthEnabled(env) {
  const { clientId, clientSecret } = getGithubConfig(env);
  return Boolean(clientId && clientSecret && env?.JWT_SECRET);
}

export function getEnabledProviders(env) {
  const list = [];
  if (isGithubOAuthEnabled(env)) list.push('github');
  return list;
}

export function getOAuthPublicOrigin(env, reqUrl) {
  const configured = (env?.OAUTH_PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return new URL(reqUrl).origin;
}

export function sanitizeAvatarUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function generatePkcePair() {
  const verifier = randomBase64Url(32);
  const challenge = await sha256Base64Url(verifier);
  return { verifier, challenge };
}

export async function createOAuthStateCookie({ secret, provider, verifier, isSecure }) {
  const state = randomBase64Url(32);
  const payload = {
    provider,
    state,
    verifier,
    exp: Math.floor(Date.now() / 1000) + STATE_TTL_SEC,
  };
  const encoded = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const sigBytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encoded));
  const sig = toBase64Url(new Uint8Array(sigBytes));
  const value = `${encoded}.${sig}`;

  const attrs = [
    `${OAUTH_STATE_COOKIE}=${value}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth/oauth',
    `Max-Age=${STATE_TTL_SEC}`,
  ];
  if (isSecure) attrs.push('Secure');

  return { state, setCookie: attrs.join('; ') };
}

export function clearOAuthStateCookie(isSecure) {
  const attrs = [
    `${OAUTH_STATE_COOKIE}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/auth/oauth',
    'Max-Age=0',
  ];
  if (isSecure) attrs.push('Secure');
  return attrs.join('; ');
}

function parseCookieHeader(header, name) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) return part.slice(idx + 1).trim();
  }
  return null;
}

export async function verifyOAuthStateCookie({ cookieHeader, secret, provider, returnedState }) {
  const raw = parseCookieHeader(cookieHeader, OAUTH_STATE_COOKIE);
  if (!raw || !secret || !returnedState) return null;

  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;

  try {
    const key = await getHmacKey(secret);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sig),
      new TextEncoder().encode(encoded)
    );
    if (!valid) return null;

    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded)));
    const now = Math.floor(Date.now() / 1000);
    if (!payload || payload.provider !== provider || !payload.exp || payload.exp < now) {
      return null;
    }
    if (!safeEqualString(payload.state, returnedState)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function buildGithubAuthorizeUrl({ env, redirectUri, state, codeChallenge }) {
  const { clientId } = getGithubConfig(env);
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  // 仅申请只读权限：read:org 用于校验组织 team 成员身份，不包含任何仓库写权限。
  url.searchParams.set('scope', GITHUB_SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export async function checkGithubTeamMembership({ accessToken, org, teamSlug, username }) {
  if (!accessToken || !org || !teamSlug || !username) return false;
  const url = `${GITHUB_API_BASE}/orgs/${encodeURIComponent(org)}/teams/${encodeURIComponent(
    teamSlug
  )}/memberships/${encodeURIComponent(username)}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'zyxf-worker',
    },
  });

  if (res.status === 404 || res.status === 403) {
    return false;
  }
  if (!res.ok) {
    const err = new Error(`GitHub team membership check failed (${res.status})`);
    err.code = 'oauth_team_check_failed';
    throw err;
  }

  const data = await res.json().catch(() => null);
  return data?.state === 'active';
}

export async function fetchGithubIdentity({ env, code, codeVerifier, redirectUri }) {
  const { clientId, clientSecret, org, teamSlug } = getGithubConfig(env);

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'zyxf-worker',
    },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    const err = new Error(`GitHub token exchange failed (${tokenRes.status})`);
    err.code = 'oauth_exchange_failed';
    throw err;
  }

  const tokenData = await tokenRes.json().catch(() => null);
  const accessToken = tokenData?.access_token;
  if (!accessToken) {
    const err = new Error(tokenData?.error_description || 'GitHub access_token missing');
    err.code = 'oauth_exchange_failed';
    throw err;
  }

  const ghHeaders = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'zyxf-worker',
  };

  const userRes = await fetch(`${GITHUB_API_BASE}/user`, { headers: ghHeaders });
  if (!userRes.ok) {
    const err = new Error(`GitHub user fetch failed (${userRes.status})`);
    err.code = 'oauth_profile_failed';
    throw err;
  }
  const profile = await userRes.json();
  if (!profile?.id || !profile?.login) {
    const err = new Error('GitHub user profile incomplete');
    err.code = 'oauth_profile_failed';
    throw err;
  }

  // 邮箱仅作展示信息（保存在 user_identities.email），绝不用于自动合并本地账号或提权。
  let email = typeof profile.email === 'string' && profile.email ? profile.email.toLowerCase() : null;
  if (!email) {
    try {
      const emailRes = await fetch(`${GITHUB_API_BASE}/user/emails`, { headers: ghHeaders });
      if (emailRes.ok) {
        const emails = await emailRes.json();
        if (Array.isArray(emails)) {
          const picked = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
          if (picked?.email) email = String(picked.email).toLowerCase();
        }
      }
    } catch {
      /* email is optional */
    }
  }

  const isTeamAdmin = await checkGithubTeamMembership({
    accessToken,
    org,
    teamSlug,
    username: profile.login,
  });

  return {
    provider: 'github',
    providerUid: String(profile.id),
    login: String(profile.login),
    displayName: (typeof profile.name === 'string' && profile.name.trim()) || String(profile.login),
    avatarUrl: sanitizeAvatarUrl(profile.avatar_url),
    email,
    isTeamAdmin,
  };
}

function buildOAuthUsername(identity) {
  const base = `gh_${identity.login}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return base || `gh_${identity.providerUid}`;
}

export async function upsertGithubUser(db, identity) {
  const now = Date.now();
  const targetRole = identity.isTeamAdmin ? 'admin' : 'user';

  const existingIdentity = await dbGet(
    db,
    'SELECT id, user_id FROM user_identities WHERE provider = ? AND provider_uid = ?',
    identity.provider,
    identity.providerUid
  );

  if (existingIdentity) {
    await dbRun(
      db,
      `UPDATE user_identities
       SET display_name = ?, avatar_url = ?, email = ?, updated_at = ?
       WHERE id = ?`,
      identity.displayName,
      identity.avatarUrl,
      identity.email,
      now,
      existingIdentity.id
    );

    const user = await dbGet(
      db,
      'SELECT id, username, role, email, token_epoch FROM users WHERE id = ?',
      existingIdentity.user_id
    );

    if (user) {
      let nextEpoch = user.token_epoch || 0;
      if (user.role !== targetRole) {
        // 成员被移出 web-admin 或重新加入时同步权限，并递增 token_epoch 让旧角色 JWT 失效。
        nextEpoch += 1;
        await dbRun(
          db,
          'UPDATE users SET role = ?, token_epoch = ? WHERE id = ?',
          targetRole,
          nextEpoch,
          user.id
        );
      }
      return {
        id: user.id,
        username: user.username,
        role: targetRole,
        email: identity.email || user.email || null,
        token_epoch: nextEpoch,
        display_name: identity.displayName,
        avatar_url: identity.avatarUrl,
        provider: identity.provider,
      };
    }
  }

  let username = buildOAuthUsername(identity);
  const collision = await dbGet(db, 'SELECT id FROM users WHERE username = ?', username);
  if (collision) {
    username = `gh_${identity.providerUid}`;
    const idCollision = await dbGet(db, 'SELECT id FROM users WHERE username = ?', username);
    if (idCollision) {
      username = `gh_${identity.providerUid}_${randomBase64Url(4)}`;
    }
  }

  // password_hash 写入不可匹配的哨兵值，保证纯 OAuth 账号无法走密码登录；
  // users.email 留空，避免与存量账号的 UNIQUE(email) 冲突或触发隐式合并。
  const insertUser = await dbRun(
    db,
    `INSERT INTO users (username, password_hash, role, created_at, email, token_epoch)
     VALUES (?, '!oauth', ?, ?, NULL, 0)`,
    username,
    targetRole,
    now
  );
  const userId = insertUser.lastInsertRowid;

  if (existingIdentity) {
    await dbRun(
      db,
      'UPDATE user_identities SET user_id = ?, updated_at = ? WHERE id = ?',
      userId,
      now,
      existingIdentity.id
    );
  } else {
    await dbRun(
      db,
      `INSERT INTO user_identities (user_id, provider, provider_uid, union_id, display_name, avatar_url, email, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      userId,
      identity.provider,
      identity.providerUid,
      identity.displayName,
      identity.avatarUrl,
      identity.email,
      now,
      now
    );
  }

  return {
    id: userId,
    username,
    role: targetRole,
    email: identity.email || null,
    token_epoch: 0,
    display_name: identity.displayName,
    avatar_url: identity.avatarUrl,
    provider: identity.provider,
  };
}

export async function createExchangeCode(db, userId) {
  const rawCode = randomBase64Url(32);
  const codeHash = await sha256Hex(rawCode);
  const now = Date.now();
  await dbRun(
    db,
    'INSERT INTO oauth_exchange_codes (code_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    codeHash,
    userId,
    now + EXCHANGE_CODE_TTL_MS,
    now
  );
  return rawCode;
}

export async function consumeExchangeCode(db, rawCode) {
  if (!rawCode || typeof rawCode !== 'string' || rawCode.length < 16) return null;
  const codeHash = await sha256Hex(rawCode);
  const now = Date.now();
  const row = await dbGet(
    db,
    'DELETE FROM oauth_exchange_codes WHERE code_hash = ? AND expires_at > ? RETURNING user_id',
    codeHash,
    now
  );
  return row?.user_id ?? null;
}

export async function getUserPublicProfile(db, userId) {
  const user = await dbGet(
    db,
    'SELECT id, username, role, email, token_epoch FROM users WHERE id = ?',
    userId
  );
  if (!user) return null;

  const identity = await dbGet(
    db,
    `SELECT provider, display_name, avatar_url, email
     FROM user_identities
     WHERE user_id = ?
     ORDER BY updated_at DESC
     LIMIT 1`,
    userId
  );

  return {
    id: user.id,
    username: user.username,
    role: user.role,
    email: user.email || identity?.email || null,
    token_epoch: user.token_epoch || 0,
    display_name: identity?.display_name || null,
    avatar_url: identity?.avatar_url || null,
    provider: identity?.provider || null,
  };
}
