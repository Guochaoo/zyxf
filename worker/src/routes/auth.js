import { Hono } from 'hono';
import { dbGet, dbRun } from '../db.js';
import { signToken, comparePassword, hashPassword } from '../auth.js';

const app = new Hono();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const DAILY_SEND_LIMIT = 10;
const MAX_CODE_ATTEMPTS = 5;
const MAX_CODE_USES = 3;

const normalizeEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

async function hashCode(code) {
  const bytes = new TextEncoder().encode(String(code));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function isMailEnabled(env) {
  const hasResend = Boolean(env.RESEND_API_KEY);
  const hasDirectMail = Boolean(env.DM_ACCESS_KEY_ID && env.DM_ACCESS_KEY_SECRET && env.DM_ACCOUNT_NAME);
  return hasResend || hasDirectMail;
}

function buildCodeMailHtml(code) {
  return [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'PingFang SC\',\'Microsoft YaHei\',sans-serif;max-width:420px;margin:0 auto;padding:32px 24px;color:#171717;">',
    '<h2 style="margin:0 0 16px;font-size:18px;font-weight:600;">仲英学辅资料库</h2>',
    '<p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#525252;">你正在注册仲英学辅资料库账号，验证码为：</p>',
    `<div style="font-size:32px;font-weight:600;letter-spacing:8px;padding:16px 0;">${code}</div>`,
    '<p style="margin:0;font-size:12px;color:#a3a3a3;">验证码 10 分钟内有效，请勿泄露给他人。若非本人操作，请忽略本邮件。</p>',
    '</div>',
  ].join('\n');
}

function popPercentEncode(str) {
  return encodeURIComponent(String(str))
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

async function sendViaDirectMail(env, email, code) {
  const params = {
    Action: 'SingleSendMail',
    Format: 'JSON',
    Version: '2015-11-23',
    AccessKeyId: env.DM_ACCESS_KEY_ID,
    SignatureMethod: 'HMAC-SHA1',
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    SignatureVersion: '1.0',
    SignatureNonce: crypto.randomUUID(),
    AccountName: env.DM_ACCOUNT_NAME,
    FromAlias: env.DM_FROM_ALIAS || '仲英学辅',
    AddressType: '1',
    ReplyToAddress: 'false',
    ToAddress: email,
    Subject: '仲英学辅注册验证码',
    HtmlBody: buildCodeMailHtml(code),
  };

  const canonicalized = Object.keys(params)
    .sort()
    .map((k) => `${popPercentEncode(k)}=${popPercentEncode(params[k])}`)
    .join('&');
  const stringToSign = `POST&${popPercentEncode('/')}&${popPercentEncode(canonicalized)}`;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(`${env.DM_ACCESS_KEY_SECRET}&`),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(stringToSign));
  let bin = '';
  for (const b of new Uint8Array(sigBuf)) bin += String.fromCharCode(b);
  const signature = btoa(bin);

  const res = await fetch('https://dm.aliyuncs.com/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `${canonicalized}&Signature=${popPercentEncode(signature)}`,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`DirectMail 发送失败 (${res.status}): ${detail.slice(0, 200)}`);
    err.status = 502;
    throw err;
  }
}

async function sendViaResend(env, email, code) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM || 'noreply@zyxf.top',
      to: email,
      subject: '仲英学辅注册验证码',
      html: buildCodeMailHtml(code),
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`Resend 发送失败 (${res.status}): ${detail.slice(0, 200)}`);
    err.status = 502;
    throw err;
  }
}

async function sendVerificationCode(env, email, code) {
  if (env.RESEND_API_KEY) {
    return sendViaResend(env, email, code);
  }
  if (env.DM_ACCESS_KEY_ID && env.DM_ACCESS_KEY_SECRET && env.DM_ACCOUNT_NAME) {
    return sendViaDirectMail(env, email, code);
  }
  const err = new Error('邮件功能未配置，请联系管理员');
  err.status = 503;
  throw err;
}

app.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { username, password } = body || {};
  const nil = (v) => v === undefined || v === null || v === '';

  if (nil(username) || nil(password)) {
    return c.json({ error: '用户名和密码不能为空' }, 400);
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    return c.json({ error: '用户名和密码格式不正确' }, 400);
  }

  const identifier = username.trim();
  if (!identifier || !password) {
    return c.json({ error: '用户名和密码不能为空' }, 400);
  }

  // 允许通过用户名或邮箱登录
  const user = await dbGet(
    c.env.DB,
    'SELECT id, username, password_hash, role, token_epoch, email FROM users WHERE username = ? OR email = ?',
    identifier,
    identifier.toLowerCase()
  );

  if (!user || !(await comparePassword(password, user.password_hash))) {
    return c.json({ error: '用户名或密码错误' }, 401);
  }

  const token = await signToken(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      token_epoch: user.token_epoch || 0,
    },
    c.env.JWT_SECRET,
    c.env.JWT_EXPIRES_IN || '7d'
  );

  return c.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      email: user.email,
    },
  });
});

app.post('/register/code', async (c) => {
  if (!isMailEnabled(c.env)) {
    return c.json({ error: '邮件功能未配置，请联系管理员' }, 503);
  }

  const body = await c.req.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);

  if (!email || !EMAIL_RE.test(email)) {
    return c.json({ error: '邮箱格式不正确' }, 400);
  }

  // 检查是否已被注册
  const existing = await dbGet(c.env.DB, 'SELECT id FROM users WHERE email = ?', email);
  if (existing) {
    return c.json({ error: '该邮箱已被注册' }, 409);
  }

  const now = Date.now();
  const rec = await dbGet(c.env.DB, 'SELECT * FROM email_codes WHERE email = ?', email);
  if (rec && now - rec.created_at < RESEND_COOLDOWN_MS) {
    return c.json({ error: '验证码已发送，请一分钟后再试' }, 429);
  }

  const sentCount = rec && now - rec.first_sent_at < 24 * 60 * 60 * 1000 ? rec.sent_count : 0;
  if (sentCount >= DAILY_SEND_LIMIT) {
    return c.json({ error: '该邮箱今日验证码发送次数已达上限，请明天再试' }, 429);
  }

  // 生成 6 位安全随机验证码（使用 WebCrypto）
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const code = String(rand[0] % 1000000).padStart(6, '0');
  const firstSentAt = sentCount === 0 ? now : rec.first_sent_at;

  // 先发信、成功后才落库，避免上游抖动耗光用户每日额度
  try {
    await sendVerificationCode(c.env, email, code);
  } catch (err) {
    console.error('验证码邮件发送失败:', err);
    return c.json({ error: '验证码邮件发送失败，请稍后再试' }, err.status === 503 ? 503 : 502);
  }

  const codeHash = await hashCode(code);
  const expiresAt = now + CODE_TTL_MS;

  await dbRun(
    c.env.DB,
    `INSERT INTO email_codes (email, code_hash, attempts, expires_at, created_at, sent_count, first_sent_at, uses)
     VALUES (?, ?, 0, ?, ?, ?, ?, 0)
     ON CONFLICT(email) DO UPDATE SET
       code_hash = excluded.code_hash,
       attempts = 0,
       uses = 0,
       expires_at = excluded.expires_at,
       created_at = excluded.created_at,
       sent_count = excluded.sent_count,
       first_sent_at = excluded.first_sent_at`,
    email,
    codeHash,
    expiresAt,
    now,
    sentCount + 1,
    firstSentAt
  );

  return c.json({ ok: true, cooldown: RESEND_COOLDOWN_MS / 1000 });
});

app.post('/register', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';

  if (username.length < 2 || username.length > 32) {
    return c.json({ error: '用户名需为 2-32 个字符' }, 400);
  }
  if (!EMAIL_RE.test(email)) {
    return c.json({ error: '邮箱格式不正确' }, 400);
  }
  const passwordBytes = new TextEncoder().encode(password).byteLength;
  if (password.length < 8 || passwordBytes > 72) {
    return c.json({ error: '密码至少 8 位，且不超过 72 字节（约 24 个汉字）' }, 400);
  }
  if (!/^\d{6}$/.test(code)) {
    return c.json({ error: '验证码格式不正确' }, 400);
  }

  // 校验验证码
  const record = await dbGet(c.env.DB, 'SELECT * FROM email_codes WHERE email = ?', email);
  const now = Date.now();
  if (!record || now > record.expires_at) {
    return c.json({ error: '验证码已过期，请重新获取' }, 400);
  }
  if (record.attempts >= MAX_CODE_ATTEMPTS) {
    return c.json({ error: '验证码错误次数过多，请重新获取' }, 400);
  }

  const valid = record.code_hash.startsWith('scrypt$')
    ? await comparePassword(code, record.code_hash)
    : record.code_hash === (await hashCode(code));

  if (!valid) {
    await dbRun(c.env.DB, 'UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?', email);
    return c.json({ error: '验证码错误' }, 400);
  }

  if ((record.uses ?? 0) >= MAX_CODE_USES) {
    return c.json({ error: '该验证码使用次数过多，请重新获取' }, 400);
  }
  await dbRun(c.env.DB, 'UPDATE email_codes SET uses = uses + 1 WHERE email = ?', email);

  // 用户名与邮箱冲突返回同一文案
  const dupUser = await dbGet(c.env.DB, 'SELECT id FROM users WHERE username = ?', username);
  const dupEmail = await dbGet(c.env.DB, 'SELECT id FROM users WHERE email = ?', email);
  if (dupUser || dupEmail) {
    return c.json({ error: '用户名或邮箱已被使用' }, 409);
  }

  const passwordHash = await hashPassword(password);
  const res = await dbRun(
    c.env.DB,
    `INSERT INTO users (username, password_hash, role, created_at, email, token_epoch)
     VALUES (?, ?, 'user', ?, ?, 0)`,
    username,
    passwordHash,
    now,
    email
  );

  await dbRun(c.env.DB, 'DELETE FROM email_codes WHERE email = ?', email);

  const newId = res.lastInsertRowid;
  const token = await signToken(
    { id: newId, username, role: 'user', token_epoch: 0 },
    c.env.JWT_SECRET,
    c.env.JWT_EXPIRES_IN || '7d'
  );

  return c.json({
    token,
    user: { id: newId, username, role: 'user', email },
  });
});

app.get('/me', (c) => {
  const user = c.get('user');
  return c.json({ user: user || null });
});

export default app;
