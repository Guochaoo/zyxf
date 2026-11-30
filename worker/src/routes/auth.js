import { Hono } from 'hono';
import { dbGet, dbRun } from '../db.js';
import { signToken, comparePassword, hashPassword } from '../auth.js';

const app = new Hono();

app.post('/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  if (!username || !password) {
    return c.json({ error: '用户名和密码不能为空' }, 400);
  }

  // 允许通过用户名或邮箱登录
  const user = await dbGet(
    c.env.DB,
    'SELECT id, username, password_hash, role, token_epoch, email FROM users WHERE username = ? OR email = ?',
    username,
    username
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
  const body = await c.req.json().catch(() => ({}));
  const email = String(body.email || '').trim().toLowerCase();

  if (!email || !/^[\w.%+-]+@[\w.-]+\.[a-zA-Z]{2,}$/.test(email)) {
    return c.json({ error: '邮箱格式不正确' }, 400);
  }

  // 检查是否已被注册
  const existing = await dbGet(c.env.DB, 'SELECT id FROM users WHERE email = ?', email);
  if (existing) {
    return c.json({ error: '该邮箱已被注册' }, 409);
  }

  // 生成 6 位随机验证码
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const codeHash = await hashPassword(code);
  const now = Date.now();
  const expiresAt = now + 10 * 60 * 1000; // 10分钟有效期

  // 存储或更新验证码记录
  await dbRun(
    c.env.DB,
    `INSERT INTO email_codes (email, code_hash, attempts, expires_at, created_at, sent_count, first_sent_at, uses)
     VALUES (?, ?, 0, ?, ?, 1, ?, 0)
     ON CONFLICT(email) DO UPDATE SET
       code_hash = excluded.code_hash,
       attempts = 0,
       expires_at = excluded.expires_at,
       created_at = excluded.created_at,
       sent_count = email_codes.sent_count + 1,
       uses = 0`,
    email,
    codeHash,
    expiresAt,
    now,
    now
  );

  // 发信支持（如果配置了发信，如 DirectMail 或 Resend）
  if (c.env.RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${c.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: c.env.EMAIL_FROM || 'noreply@zyxf.top',
          to: email,
          subject: '【zyxf】注册验证码',
          text: `您的注册验证码为：${code}，有效期 10 分钟。`,
        }),
      });
    } catch (err) {
      console.error('发信失败:', err);
    }
  }

  return c.json({ ok: true, message: '验证码已发送' });
});

app.post('/register', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const code = String(body.code || '').trim();

  if (!username || !email || !password || !code) {
    return c.json({ error: '所有字段均为必填' }, 400);
  }

  if (password.length < 8) {
    return c.json({ error: '密码长度至少需 8 位' }, 400);
  }

  // 校验验证码
  const record = await dbGet(c.env.DB, 'SELECT * FROM email_codes WHERE email = ?', email);
  if (!record || Date.now() > record.expires_at) {
    return c.json({ error: '验证码已失效，请重新获取' }, 400);
  }

  if (record.attempts >= 5) {
    return c.json({ error: '验证码错误次数过多，请重新获取' }, 400);
  }

  const valid = await comparePassword(code, record.code_hash);
  if (!valid) {
    await dbRun(c.env.DB, 'UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?', email);
    return c.json({ error: '验证码错误' }, 400);
  }

  // 查重
  const dupUser = await dbGet(c.env.DB, 'SELECT id FROM users WHERE username = ?', username);
  if (dupUser) {
    return c.json({ error: '用户名已被占用' }, 409);
  }

  const dupEmail = await dbGet(c.env.DB, 'SELECT id FROM users WHERE email = ?', email);
  if (dupEmail) {
    return c.json({ error: '邮箱已被占用' }, 409);
  }

  // 写入新用户
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const res = await dbRun(
    c.env.DB,
    `INSERT INTO users (username, password_hash, role, created_at, email, token_epoch)
     VALUES (?, ?, 'user', ?, ?, 0)`,
    username,
    passwordHash,
    now,
    email
  );

  // 清除用过的验证码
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
