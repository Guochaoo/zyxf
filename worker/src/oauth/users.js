import { dbAll, dbGet, dbRun } from '../db.js';
import { randomBase64Url, sha256Hex } from './crypto.js';
import { generateUserId } from './id.js';
import { OAUTH_EXCHANGE_CODE_TTL_MS } from '../constants.js';
import { listUserOrgRoles } from '../org.js';

function formatIdentityRow(row) {
  return {
    provider: row.provider,
    login: row.login || null,
    display_name: row.display_name || null,
    avatar_url: row.avatar_url || null,
    email: row.email || null,
    last_login_at: row.last_login_at ?? row.updated_at ?? null,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

async function findExistingIdentity(db, identity) {
  if (identity.unionId) {
    const byUnion = await dbGet(
      db,
      'SELECT id, user_id, union_id FROM user_identities WHERE provider = ? AND union_id = ?',
      identity.provider,
      identity.unionId
    );
    if (byUnion) return byUnion;
  }
  return await dbGet(
    db,
    'SELECT id, user_id, union_id FROM user_identities WHERE provider = ? AND provider_uid = ?',
    identity.provider,
    identity.providerUid
  );
}

export async function listUserIdentities(db, userId) {
  const rows = await dbAll(
    db,
    `SELECT provider, login, display_name, avatar_url, email, last_login_at, created_at, updated_at
     FROM user_identities
     WHERE user_id = ?
     ORDER BY created_at ASC, id ASC`,
    userId
  );
  return rows.map(formatIdentityRow);
}

export async function getUserPublicProfile(db, userId) {
  const user = await dbGet(
    db,
    'SELECT id, role, display_name, avatar_url, email, token_epoch, created_at, updated_at FROM users WHERE id = ?',
    userId
  );
  if (!user) return null;

  const identities = await listUserIdentities(db, userId);
  const orgRoles = await listUserOrgRoles(db, userId);
  const primary = identities[0] || null;

  return {
    id: user.id,
    role: user.role,
    display_name: user.display_name || primary?.display_name || primary?.login || null,
    avatar_url: user.avatar_url || primary?.avatar_url || null,
    email: user.email || identities.find((i) => i.email)?.email || null,
    token_epoch: user.token_epoch || 0,
    created_at: user.created_at ?? null,
    updated_at: user.updated_at ?? null,
    identities,
    org_roles: orgRoles,
  };
}

async function backfillUserProfile(db, user, identity, now) {
  const nextDisplayName = user.display_name || identity.displayName || null;
  const nextAvatarUrl = user.avatar_url || identity.avatarUrl || null;
  const nextEmail = user.email || identity.email || null;
  if (
    nextDisplayName !== user.display_name ||
    nextAvatarUrl !== user.avatar_url ||
    nextEmail !== user.email
  ) {
    await dbRun(
      db,
      'UPDATE users SET display_name = ?, avatar_url = ?, email = ?, updated_at = ? WHERE id = ?',
      nextDisplayName,
      nextAvatarUrl,
      nextEmail,
      now,
      user.id
    );
  }
}

export async function upsertOAuthUser(db, identity) {
  const now = Date.now();
  const existingIdentity = await findExistingIdentity(db, identity);

  if (existingIdentity) {
    await dbRun(
      db,
      `UPDATE user_identities
       SET provider_uid = ?, union_id = COALESCE(?, union_id), login = ?, display_name = ?, avatar_url = ?, email = ?, last_login_at = ?, updated_at = ?
       WHERE id = ?`,
      identity.providerUid,
      identity.unionId || null,
      identity.login || null,
      identity.displayName || null,
      identity.avatarUrl || null,
      identity.email || null,
      now,
      now,
      existingIdentity.id
    );

    const user = await dbGet(
      db,
      'SELECT id, role, display_name, avatar_url, email, token_epoch FROM users WHERE id = ?',
      existingIdentity.user_id
    );

    if (user) {
      // GitHub super_admin 自动提权；已有 super_admin 绝不被常规团队校验降级。
      let targetRole = user.role;
      if (identity.isSuperAdmin === true) {
        targetRole = 'super_admin';
      } else if (user.role !== 'super_admin' && identity.isTeamAdmin !== null) {
        targetRole = identity.isTeamAdmin ? 'doc_admin' : 'user';
      }
      if (user.role !== targetRole) {
        await dbRun(
          db,
          'UPDATE users SET role = ?, token_epoch = ?, updated_at = ? WHERE id = ?',
          targetRole,
          (user.token_epoch || 0) + 1,
          now,
          user.id
        );
      }
      await backfillUserProfile(db, user, identity, now);
      return await getUserPublicProfile(db, user.id);
    }
  }

  const userId = generateUserId(now);
  const initialRole =
    identity.isSuperAdmin === true ? 'super_admin' : identity.isTeamAdmin === true ? 'doc_admin' : 'user';
  await dbRun(
    db,
    `INSERT INTO users (id, role, display_name, avatar_url, email, token_epoch, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    userId,
    initialRole,
    identity.displayName || null,
    identity.avatarUrl || null,
    identity.email || null,
    now,
    now
  );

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
      `INSERT INTO user_identities (user_id, provider, provider_uid, union_id, login, display_name, avatar_url, email, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      identity.provider,
      identity.providerUid,
      identity.unionId || null,
      identity.login || null,
      identity.displayName || null,
      identity.avatarUrl || null,
      identity.email || null,
      now,
      now,
      now
    );
  }

  return await getUserPublicProfile(db, userId);
}

export async function bindIdentityToUser(db, userId, identity) {
  const now = Date.now();
  const user = await dbGet(
    db,
    'SELECT id, role, display_name, avatar_url, email, token_epoch FROM users WHERE id = ?',
    userId
  );
  if (!user) {
    const err = new Error('User not found');
    err.code = 'oauth_user_not_found';
    throw err;
  }

  const existing = await findExistingIdentity(db, identity);
  if (existing && existing.user_id !== userId) {
    const err = new Error('Identity already bound to another account');
    err.code = 'oauth_identity_taken';
    throw err;
  }

  if (existing) {
    await dbRun(
      db,
      `UPDATE user_identities
       SET provider_uid = ?, union_id = COALESCE(?, union_id), login = ?, display_name = ?, avatar_url = ?, email = ?, last_login_at = ?, updated_at = ?
       WHERE id = ?`,
      identity.providerUid,
      identity.unionId || null,
      identity.login || null,
      identity.displayName || null,
      identity.avatarUrl || null,
      identity.email || null,
      now,
      now,
      existing.id
    );
  } else {
    await dbRun(
      db,
      `INSERT INTO user_identities (user_id, provider, provider_uid, union_id, login, display_name, avatar_url, email, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId,
      identity.provider,
      identity.providerUid,
      identity.unionId || null,
      identity.login || null,
      identity.displayName || null,
      identity.avatarUrl || null,
      identity.email || null,
      now,
      now,
      now
    );
  }

  // 绑定 GitHub 时按最高匹配权限提权，绝不把 super_admin 降级为 doc_admin。
  let nextBindRole = user.role;
  if (identity.isSuperAdmin === true) {
    nextBindRole = 'super_admin';
  } else if (identity.isTeamAdmin === true && user.role === 'user') {
    nextBindRole = 'doc_admin';
  }
  if (nextBindRole !== user.role) {
    await dbRun(
      db,
      'UPDATE users SET role = ?, token_epoch = ?, updated_at = ? WHERE id = ?',
      nextBindRole,
      (user.token_epoch || 0) + 1,
      now,
      userId
    );
  }
  await backfillUserProfile(db, user, identity, now);

  return {
    status: existing ? 'already_bound' : 'bound',
    user: await getUserPublicProfile(db, userId),
  };
}

export async function unbindIdentity(db, userId, provider) {
  const target = String(provider || '').toLowerCase();
  const identities = await listUserIdentities(db, userId);
  if (!identities.some((i) => i.provider === target)) {
    return { ok: false, status: 404, error: '未绑定该登录方式' };
  }
  // 纯 OAuth 模式下必须至少保留 1 种登录方式，防止用户锁死账号。
  if (identities.length <= 1) {
    return { ok: false, status: 400, error: '至少保留一种登录方式，无法解绑' };
  }
  await dbRun(db, 'DELETE FROM user_identities WHERE user_id = ? AND provider = ?', userId, target);
  return { ok: true, user: await getUserPublicProfile(db, userId) };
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

export { upsertOAuthUser as upsertGithubUser };
