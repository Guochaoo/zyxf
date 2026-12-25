import { githubProvider } from './github.js';
import { qqProvider } from './qq.js';

const PROVIDERS = {
  github: githubProvider,
  qq: qqProvider,
};

export function getProvider(name) {
  if (!name || typeof name !== 'string') return null;
  return PROVIDERS[name.toLowerCase()] || null;
}

export function getEnabledProviders(env) {
  return Object.values(PROVIDERS)
    .filter((p) => p.isEnabled(env))
    .map((p) => p.id);
}
