import { getOAuthPublicOrigin, sanitizeAvatarUrl } from './shared.js';

export { getOAuthPublicOrigin, sanitizeAvatarUrl };

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_SCOPE = 'read:user user:email read:org';

export function getGithubConfig(env) {
  const rawSuperLogins = (env?.GITHUB_SUPER_ADMIN_LOGINS || '').trim();
  const superAdminLogins = rawSuperLogins
    ? rawSuperLogins
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : [];
  return {
    clientId: (env?.GITHUB_CLIENT_ID || '').trim(),
    clientSecret: (env?.GITHUB_CLIENT_SECRET || '').trim(),
    org: (env?.GITHUB_ORG || 'xjtu-zyxf').trim(),
    teamSlug: (env?.GITHUB_ADMIN_TEAM || 'web-admin').trim(),
    superAdminTeamSlug: (env?.GITHUB_SUPER_ADMIN_TEAM || '').trim(),
    superAdminLogins,
  };
}

export function isGithubOAuthEnabled(env) {
  const { clientId, clientSecret } = getGithubConfig(env);
  return Boolean(clientId && clientSecret && env?.JWT_SECRET);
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

  if (res.status === 404 || res.status === 403) return false;
  if (!res.ok) {
    const err = new Error(`GitHub team membership check failed (${res.status})`);
    err.code = 'oauth_team_check_failed';
    throw err;
  }

  const data = await res.json().catch(() => null);
  return data?.state === 'active';
}

export async function fetchGithubIdentity({ env, code, codeVerifier, redirectUri }) {
  const { clientId, clientSecret, org, teamSlug, superAdminTeamSlug, superAdminLogins } =
    getGithubConfig(env);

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

  // 邮箱仅作展示信息，绝不用于自动合并账号或提权。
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

  const loginLower = String(profile.login).toLowerCase();
  const isSuperAdminByLogin = superAdminLogins.includes(loginLower);
  const isSuperAdminByTeam = superAdminTeamSlug
    ? await checkGithubTeamMembership({
        accessToken,
        org,
        teamSlug: superAdminTeamSlug,
        username: profile.login,
      })
    : false;
  const isSuperAdmin = isSuperAdminByLogin || isSuperAdminByTeam;

  const isTeamAdmin = await checkGithubTeamMembership({
    accessToken,
    org,
    teamSlug,
    username: profile.login,
  });

  return {
    provider: 'github',
    providerUid: String(profile.id),
    unionId: null,
    login: String(profile.login),
    displayName: (typeof profile.name === 'string' && profile.name.trim()) || String(profile.login),
    avatarUrl: sanitizeAvatarUrl(profile.avatar_url),
    email,
    isTeamAdmin,
    isSuperAdmin,
  };
}

export const githubProvider = {
  id: 'github',
  usesPkce: true,
  isEnabled: isGithubOAuthEnabled,
  buildAuthorizeUrl: buildGithubAuthorizeUrl,
  fetchIdentity: fetchGithubIdentity,
};
