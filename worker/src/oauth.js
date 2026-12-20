// OAuth 模块统一出口（拆分至 ./oauth/{crypto,github,users}.js，保持对外签名 100% 不变）。

export {
  OAUTH_STATE_COOKIE,
  clearOAuthStateCookie,
  createOAuthStateCookie,
  generatePkcePair,
  verifyOAuthStateCookie,
} from './oauth/crypto.js';

export {
  buildGithubAuthorizeUrl,
  checkGithubTeamMembership,
  fetchGithubIdentity,
  getEnabledProviders,
  getGithubConfig,
  getOAuthPublicOrigin,
  isGithubOAuthEnabled,
  sanitizeAvatarUrl,
} from './oauth/github.js';

export {
  consumeExchangeCode,
  createExchangeCode,
  getUserPublicProfile,
  upsertGithubUser,
} from './oauth/users.js';
