import { Hono } from 'hono';
import { dbGet } from '../db.js';
import { signToken, comparePassword } from '../auth.js';

const app = new Hono();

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

  // 允许通过用户名或邮箱登录（兼容存量已注册账号）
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

app.get('/me', (c) => {
  const user = c.get('user');
  return c.json({ user: user || null });
});

export default app;
