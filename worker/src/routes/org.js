import { Hono } from 'hono';
import { getOrgStructureForUser } from '../org.js';

const app = new Hono();

app.get('/structure', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'unauthenticated' }, 401);
  const data = await getOrgStructureForUser(c.env.DB, user);
  return c.json(data);
});

export default app;
