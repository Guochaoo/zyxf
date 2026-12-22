// OAuth 模块统一出口（拆分至 ./oauth/{id,shared,crypto,providers,github,qq,users}.js）。

export { generateUserId, isValidUserId } from './oauth/id.js';

export { getOAuthPublicOrigin, sanitizeAvatarUrl } from './oauth/shared.js';

export {
  OAUTH_STATE_COOKIE,
  clearOAuthStateCookie,
  createOAuthStateCookie,
  generatePkcePair,
  verifyOAuthStateCookie,
} from './oauth/crypto.js';

export { getEnabledProviders, getProvider } from './oauth/providers.js';

export {
  buildGithubAuthorizeUrl,
  checkGithubTeamMembership,
  fetchGithubIdentity,
  getGithubConfig,
  githubProvider,
  isGithubOAuthEnabled,
} from './oauth/github.js';

export {
  buildQqAuthorizeUrl,
  fetchQqIdentity,
  getQqConfig,
  isQqOAuthEnabled,
  qqProvider,
} from './oauth/qq.js';

export {
  bindIdentityToUser,
  consumeExchangeCode,
  createExchangeCode,
  getUserPublicProfile,
  listUserIdentities,
  unbindIdentity,
  upsertGithubUser,
  upsertOAuthUser,
} from './oauth/users.js';
