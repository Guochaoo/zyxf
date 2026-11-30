import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { dbAll } from '../db.js';
import { matchScore } from '../../../backend/src/searchMatch.js';

const app = new Hono();

app.get('/status', (c) => {
  const enabled = !!(c.env.LLM_API_KEY && c.env.LLM_BASE_URL);
  return c.json({
    enabled,
    model: c.env.LLM_MODEL || '',
  });
});

app.post('/', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const clientLlm = body.llm || {};

  const apiKey = clientLlm.apiKey || c.env.LLM_API_KEY;
  const baseUrl = (clientLlm.baseUrl || c.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = clientLlm.model || c.env.LLM_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    return c.json({ error: 'AI 服务未配置' }, 503);
  }

  return streamSSE(c, async (stream) => {
    try {
      const endpoint = `${baseUrl}/chat/completions`;
      const upstreamRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
        }),
      });

      if (!upstreamRes.ok) {
        const errText = await upstreamRes.text();
        await stream.writeSSE({
          data: JSON.stringify({ type: 'error', message: `上游模型接口返回错误 (${upstreamRes.status}): ${errText.slice(0, 100)}` }),
        });
        return;
      }

      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);

          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') break;

          try {
            const parsed = JSON.parse(payload);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              await stream.writeSSE({
                data: JSON.stringify({ type: 'delta', text: delta }),
              });
            }
          } catch {
            // ignore non-json SSE lines
          }
        }
      }
    } catch (err) {
      await stream.writeSSE({
        data: JSON.stringify({ type: 'error', message: err.message || 'AI 搜索发生异常' }),
      });
    }
  });
});

export default app;
