// OpenAI 兼容 / Anthropic 兼容 LLM 客户端（流式）。零依赖：Node 24 全局 fetch + ReadableStream。
// 外部服务调用约定：envOrThrow、非 2xx 抛结构化错误。
// 协议差异（请求体、鉴权头、SSE 形状）收敛在 llmProtocols.js，本文件只负责取配置、发请求、转发事件。

import { envStr } from './env.js';
import {
  normalizeProtocol,
  createSseSplitter,
  PROTOCOL_IMPLS,
} from './llmProtocols.js';

const LLM_API_KEY = envStr('LLM_API_KEY');
const LLM_BASE_URL = envStr('LLM_BASE_URL').replace(/\/+$/, '');
const LLM_MODEL = envStr('LLM_MODEL');
// 服务端上游协议，缺省 OpenAI 兼容（OpenAI/GLM/DeepSeek 等同款接口）。
const LLM_PROTOCOL = normalizeProtocol(envStr('LLM_PROTOCOL'));

// 三个变量齐全才启用；缺失时聊天路由返回 503，不影响其他功能。
// 导出为函数而非常量：测试通过 mock.module 整体替换本模块来控制启用态（见 test/setup.js）。
export function isLlmEnabled() {
  return Boolean(LLM_API_KEY && LLM_BASE_URL && LLM_MODEL);
}

/**
 * 流式对话补全。yield 事件（与上游协议无关）：
 *   { type: 'delta', text }                      — 文本增量
 *   { type: 'tool_calls', tool_calls: [...] }    — 完整的工具调用（流结束时产出）
 * @param {{ messages: Array, tools?: Array, signal?: AbortSignal }} opts
 */
export async function* chatStream({ messages, tools, signal }) {
  const { buildRequest, createReducer } = PROTOCOL_IMPLS[LLM_PROTOCOL];

  const req = buildRequest({
    baseUrl: LLM_BASE_URL,
    apiKey: LLM_API_KEY,
    model: LLM_MODEL,
    messages,
    tools,
  });

  // 免费额度（智谱 GLM-*-Flash、硅基流动免费模型）在高峰期会直接回 429/503，
  // 但重试一两次大多能成功；不做重试时用户看到的就是「AI 服务暂时不可用」。
  // 只在**尚未消费响应体**时重试，所以不会重复输出半截内容。
  const RETRY_STATUSES = new Set([429, 503]);
  const MAX_ATTEMPTS = 3;
  let res;
  for (let attempt = 1; ; attempt++) {
    res = await fetch(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal,
    });
    if (res.ok) break;
    const detail = await res.text().catch(() => '');
    if (RETRY_STATUSES.has(res.status) && attempt < MAX_ATTEMPTS && !signal?.aborted) {
      const delay = 400 * attempt;
      console.warn(
        `[llm] upstream ${res.status} (attempt ${attempt}/${MAX_ATTEMPTS}), retry in ${delay}ms: ${detail.slice(0, 120)}`
      );
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, delay);
        signal?.addEventListener?.('abort', () => {
          clearTimeout(timer);
          resolve();
        }, { once: true });
      });
      if (signal?.aborted) throw new Error('LLM 请求已取消');
      continue;
    }
    // 落日志（不含 key / 请求体）：否则线上只能看到一句通用提示，无从排查配置类错误。
    console.error(`[llm] upstream ${res.status}: ${detail.slice(0, 300)}`);
    const err = new Error(`LLM 上游错误 ${res.status}: ${detail.slice(0, 300)}`);
    err.status = 502;
    throw err;
  }

  const decoder = new TextDecoder();
  const splitter = createSseSplitter();
  const reducer = createReducer();
  let producedOutput = false; // 是否已向客户端产出任何输出（文本或工具调用）

  // 每段 SSE 载荷交给协议 reducer 变成统一事件；流的切分逻辑各协议共用。
  const emit = function* (payloads) {
    for (const payload of payloads) {
      for (const ev of reducer.feed(payload)) {
        producedOutput = true;
        yield ev;
      }
    }
  };

  for await (const chunk of res.body) {
    yield* emit(splitter.push(decoder.decode(chunk, { stream: true })));
  }
  // 流结束：先 flush decoder（个别 provider 只在最后的 flush 中吐出字节），
  // 再由 splitter.end() 处理残留的无换行尾行（否则末尾的 data: 行会被丢弃），
  // 最后由 reducer 收尾产出工具调用。
  const tail = decoder.decode();
  if (tail) yield* emit(splitter.push(tail));
  yield* emit(splitter.end());
  for (const ev of reducer.finish()) {
    producedOutput = true;
    yield ev;
  }

  if (!reducer.sawDone && !producedOutput) {
    // 上游异常断流且没有任何输出时显式报错，避免前端无限等待。
    // 一旦已产出输出则优雅收尾（不再抛错），与注释意图一致（BUG-12）。
    const err = new Error('LLM 上游连接中断');
    err.status = 502;
    throw err;
  }
}
