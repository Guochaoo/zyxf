import { dbGet, dbRun } from '../db.js';
import { randomBase64Url, sha256Hex } from './crypto.js';
import { OAUTH_EXCHANGE_CODE_TTL_MS } from '../constants.js';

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
    now + OAUTH_EXCHANGE_CODE_TTL_MS,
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
