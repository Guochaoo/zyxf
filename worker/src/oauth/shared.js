const ALLOWED_AVATAR_HOSTS = new Set([
  'avatars.githubusercontent.com',
  'thirdwx.qlogo.cn',
  'q.qlogo.cn',
  'thirdqq.qlogo.cn',
]);

export function getOAuthPublicOrigin(env, reqUrl) {
  const configured = (env?.OAUTH_PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return new URL(reqUrl).origin;
}

export function sanitizeAvatarUrl(rawUrl, { upgradeHttp = false } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (upgradeHttp && parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_AVATAR_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
