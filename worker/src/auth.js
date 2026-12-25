import { dbGet } from './db.js';
import { isAdminRole, isSuperAdminRole } from './roles.js';

/**
 * JWT 实现：使用 WebCrypto 原生 HMAC-SHA256，无额外重量级依赖。
 * 纯 OAuth 模式：已移除密码哈希（scrypt / bcrypt）与密码登录校验。
 */

function base64UrlEncode(str) {
  const bytes = typeof str === 'string' ? new TextEncoder().encode(str) : new Uint8Array(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(secret) {
  const enc = new TextEncoder();
  return await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signToken(payload, secret, expiresIn = '7d') {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);

  let ttlSec = 7 * 86400;
  if (typeof expiresIn === 'string') {
    if (expiresIn.endsWith('d')) ttlSec = parseInt(expiresIn, 10) * 86400;
    else if (expiresIn.endsWith('h')) ttlSec = parseInt(expiresIn, 10) * 3600;
    else if (expiresIn.endsWith('s')) ttlSec = parseInt(expiresIn, 10);
  } else if (typeof expiresIn === 'number') {
    ttlSec = expiresIn;
  }

  const subject = payload.sub || payload.id || undefined;
  const claims = {
    ...payload,
    ...(subject ? { sub: subject } : {}),
    iat: now,
    exp: now + ttlSec,
  };

  const encHeader = base64UrlEncode(JSON.stringify(header));
  const encPayload = base64UrlEncode(JSON.stringify(claims));
  const data = `${encHeader}.${encPayload}`;

  const key = await getHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const encSig = base64UrlEncode(signature);

  return `${data}.${encSig}`;
}

export async function verifyToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encHeader, encPayload, encSig] = parts;
  const data = `${encHeader}.${encPayload}`;

  try {
    const key = await getHmacKey(secret);
    const signature = base64UrlDecode(encSig);
    const valid = await crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(data));
    if (!valid) return null;

    const payloadText = new TextDecoder().decode(base64UrlDecode(encPayload));
    const claims = JSON.parse(payloadText);
    const now = Math.floor(Date.now() / 1000);
    if (claims.exp && claims.exp < now) return null;

    return claims;
  } catch {
    return null;
  }
}

/**
 * 校验用户中间件：解析 Authorization: Bearer <token>
 * 回查 D1 校验 token_epoch（权限变更或撤销后旧 token 即刻失效）
 */
export async function authMiddleware(c, next) {
  const authHeader = c.req.header('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    c.set('user', null);
    return await next();
  }

  const secret = c.env.JWT_SECRET;
  if (!secret) {
    c.set('user', null);
    return await next();
  }

  const payload = await verifyToken(match[1], secret);
  const userId = payload?.sub || payload?.id;
  if (!userId) {
    c.set('user', null);
    return await next();
  }

  const row = await dbGet(
    c.env.DB,
    'SELECT id, role, display_name, avatar_url, email, token_epoch FROM users WHERE id = ?',
    userId
  );

  if (!row) {
    c.set('user', null);
    return await next();
  }

  const tokenEpoch = payload.token_epoch ?? payload.epoch ?? 0;
  const dbEpoch = row.token_epoch ?? 0;
  if (tokenEpoch !== dbEpoch) {
    c.set('user', null);
    return await next();
  }

  c.set('user', {
    id: row.id,
    role: row.role,
    display_name: row.display_name || null,
    avatar_url: row.avatar_url || null,
    email: row.email || null,
  });

  return await next();
}

/**
 * 资料管理权限拦截中间件（允许 doc_admin 与 super_admin）
 */
export async function requireAdmin(c, next) {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'unauthenticated' }, 401);
  }
  if (!isAdminRole(user.role)) {
    return c.json({ error: 'forbidden' }, 403);
  }
  return await next();
}

/**
 * 超级管理员权限拦截中间件（仅允许 super_admin）
 */
export async function requireSuperAdmin(c, next) {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'unauthenticated' }, 401);
  }
  if (!isSuperAdminRole(user.role)) {
    return c.json({ error: 'forbidden' }, 403);
  }
  return await next();
}
