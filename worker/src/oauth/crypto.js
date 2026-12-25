import crypto from 'node:crypto';
import { OAUTH_STATE_TTL_SEC } from '../constants.js';

export const OAUTH_STATE_COOKIE = 'zyxf_oauth_state';

export function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const binary = atob(s);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function sha256Hex(text) {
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

export async function generatePkcePair() {
  const verifier = randomBase64Url(32);
  const challenge = await sha256Base64Url(verifier);
  return { verifier, challenge };
}

export async function createOAuthStateCookie({
  secret,
  provider,
  verifier = null,
  intent = 'login',
  bindUserId = null,
  isSecure,
}) {
  const state = randomBase64Url(32);
  const payload = {
    provider,
    state,
    intent: intent === 'bind' ? 'bind' : 'login',
    bindUserId: intent === 'bind' ? bindUserId : null,
    verifier: verifier || null,
    exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SEC,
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
    `Max-Age=${OAUTH_STATE_TTL_SEC}`,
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
    if (payload.intent === 'bind' && !payload.bindUserId) {
      return null;
    }
    if (!safeEqualString(payload.state, returnedState)) {
      return null;
    }
    return {
      ...payload,
      intent: payload.intent === 'bind' ? 'bind' : 'login',
      bindUserId: payload.intent === 'bind' ? payload.bindUserId : null,
    };
  } catch {
    return null;
  }
}
