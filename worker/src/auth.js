import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { dbGet } from './db.js';

const SCRYPT_PARAMS = { N: 32768, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const KEY_LEN = 32;
const SALT_LEN = 16;

const scryptAsync = (password, salt, opts) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LEN, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });

export async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_LEN);
  const key = await scryptAsync(password, salt, SCRYPT_PARAMS);
  const { N, r, p } = SCRYPT_PARAMS;
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function isLegacyHash(hash) {
  return typeof hash === 'string' && /^\$2[aby]\$/.test(hash);
}

export async function comparePassword(password, stored) {
  if (typeof stored !== 'string' || !stored) return false;

  if (isLegacyHash(stored)) {
    return await bcrypt.compare(password, stored);
  }

  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  try {
    const key = await scryptAsync(password, Buffer.from(saltB64, 'base64'), {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT_PARAMS.maxmem,
    });
    const expected = Buffer.from(keyB64, 'base64');
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/**
 * JWT 实现：使用 WebCrypto 原生 HMAC-SHA256，无额外重量级依赖，与 Node 版 jsonwebtoken 兼容。
 */

function base64UrlEncode(str) {
  const bytes = typeof str === 'string' ? new TextEncoder().encode(str) : new Uint8Array(str);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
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
  
  // 简易解析过期时长：7d -> 7*86400, 24h -> 24*3600
  let ttlSec = 7 * 86400;
  if (typeof expiresIn === 'string') {
    if (expiresIn.endsWith('d')) ttlSec = parseInt(expiresIn, 10) * 86400;
    else if (expiresIn.endsWith('h')) ttlSec = parseInt(expiresIn, 10) * 3600;
    else if (expiresIn.endsWith('s')) ttlSec = parseInt(expiresIn, 10);
  } else if (typeof expiresIn === 'number') {
    ttlSec = expiresIn;
  }

  const claims = {
    ...payload,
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
 * 回查 D1 数据库校验 token_epoch（支持密码重置后旧 token 即刻失效）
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
  if (!payload || !payload.id) {
    c.set('user', null);
    return await next();
  }

  // 回查 D1 比对 token_epoch
  const row = await dbGet(
    c.env.DB,
    'SELECT id, username, role, token_epoch FROM users WHERE id = ?',
    payload.id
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
    username: row.username,
    role: row.role,
  });

  return await next();
}

/**
 * 管理员权限拦截中间件
 */
export async function requireAdmin(c, next) {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'unauthenticated' }, 401);
  }
  if (user.role !== 'admin') {
    return c.json({ error: 'forbidden' }, 403);
  }
  return await next();
}
