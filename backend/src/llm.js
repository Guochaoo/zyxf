// OpenAI 兼容 / Anthropic 兼容 LLM 客户端（流式）。服务器配置使用 Node fetch，自定义地址使用固定解析的 HTTPS dispatcher。
// 外部服务调用约定：envOrThrow、非 2xx 抛结构化错误。
// 协议差异（请求体、鉴权头、SSE 形状）收敛在 llmProtocols.js，本文件只负责取配置、发请求、转发事件。

import net from 'node:net';
import dns from 'node:dns';
import ipaddr from 'ipaddr.js';
import { Agent, fetch as guardedFetch } from 'undici';
import { envStr } from './env.js';
import {
  isSupportedProtocol,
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

const MAX_KEY_LEN = 500;
const MAX_URL_LEN = 300;
const MAX_MODEL_LEN = 100;

// Client-provided destinations are resolved once and restricted to approved
// public addresses. The actual HTTPS connection uses that same resolution.
// Conservative application policy for special-use ranges missing from ipaddr.js 1.x.
// IANA IPv4/IPv6 Special-Purpose Address Registries; reject special protocol space
// even where a more specific anycast allocation might be globally reachable.
const extraNonPublic = [
  '192.0.0.0/24', '192.88.99.0/24', '198.18.0.0/15',
  '2001::/23', '2002::/16', '3fff::/20',
].map(cidr => ipaddr.parseCIDR(cidr));
function publicAddress(value) {
  try {
    const addr = ipaddr.process(value);
    return !extraNonPublic.some(([prefix, bits]) => addr.kind() === prefix.kind() && addr.match(prefix, bits)) &&
      addr.range() === 'unicast' &&
      (addr.kind() === 'ipv4' || addr.match(ipaddr.parse('2000::'), 3));
  } catch {
    return false;
  }
}

async function lookupWithTimeout(host, timeoutMs = 1500) {
  let timer;
  try {
    return await Promise.race([
      dns.promises.lookup(host, { all: true }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('DNS timeout')), timeoutMs); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function resolvePublicEndpoint(raw, lookup = lookupWithTimeout) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return null;
  let addresses;
  try {
    addresses = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await lookup(host);
  } catch { return null; }
  if (!Array.isArray(addresses) || !addresses.length ||
      !addresses.every(a => net.isIP(a.address) === a.family && publicAddress(a.address))) return null;
  return { host, addresses: addresses.map(a => ({ address: a.address, family: a.family })) };
}

// Only validated request-scoped configurations carry this private resolution.
// TLS still verifies the requested hostname; no redirects to another destination.
const validatedEndpoints = new WeakMap();
function createPinnedDispatcher(endpoint) {
  return new Agent({
    connect: {
      lookup(host, options, callback) {
        const family = Number(options?.family) || 0;
        const addresses = host.toLowerCase() === endpoint.host
          ? endpoint.addresses.filter(a => !family || a.family === family) : [];
        if (!addresses.length) return callback(new Error('Unapproved destination'));
        if (options?.all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
      },
    },
  });
}

/**
 * 校验请求携带的客户端 LLM 配置（前端设置面板可让用户自带 Key）。
 * 三项齐全且合法才有效；baseUrl 仅允许 https（SSRF 防护）并去掉尾部斜杠；
 * protocol 缺省按 openai，显式填了不支持的值则整份配置作废（不静默降级，避免用户以为切了协议）。
 * 返回归一化后的 { apiKey, baseUrl, model, protocol } 或 null。
 */
export async function resolveClientLlmConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const baseUrlRaw = typeof raw.baseUrl === 'string' ? raw.baseUrl.trim() : '';
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  if (!apiKey || !baseUrlRaw || !model) return null;
  if (apiKey.length > MAX_KEY_LEN || baseUrlRaw.length > MAX_URL_LEN || model.length > MAX_MODEL_LEN) {
    return null;
  }
  const protocolRaw = typeof raw.protocol === 'string' ? raw.protocol.trim() : '';
  if (protocolRaw && !isSupportedProtocol(protocolRaw)) return null;
  const endpoint = await resolvePublicEndpoint(baseUrlRaw);
  if (!endpoint) return null;
  let baseUrl;
  try {
    baseUrl = new URL(baseUrlRaw).toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
  const config = { apiKey, baseUrl, model, protocol: normalizeProtocol(protocolRaw) };
  validatedEndpoints.set(config, endpoint);
  return config;
}

/**
 * 流式对话补全。yield 事件（与上游协议无关）：
 *   { type: 'delta', text }                      — 文本增量
 *   { type: 'tool_calls', tool_calls: [...] }    — 完整的工具调用（流结束时产出）
 * config 可传请求级配置（覆盖 env，见 resolveClientLlmConfig）。
 * @param {{ messages: Array, tools?: Array, signal?: AbortSignal, config?: object }} opts
 */
export async function* chatStream({ messages, tools, signal, config }) {
  const apiKey = config?.apiKey || LLM_API_KEY;
  const baseUrl = config?.baseUrl || LLM_BASE_URL;
  const model = config?.model || LLM_MODEL;
  // 有请求级配置就用它自己的协议（缺省 openai-completions，与 resolveClientLlmConfig 的归一化一致），
  // 只有走服务端 env 时才看 LLM_PROTOCOL——否则用户没填协议时会静默继承服务端协议。
  const protocol = normalizeProtocol(config ? config.protocol : LLM_PROTOCOL);
  const { buildRequest, createReducer } = PROTOCOL_IMPLS[protocol];

  const req = buildRequest({ baseUrl, apiKey, model, messages, tools });
  const endpoint = config && validatedEndpoints.get(config);
  const dispatcher = endpoint ? createPinnedDispatcher(endpoint) : null;
  const request = dispatcher ? guardedFetch : fetch;
  try {

    // 免费额度（智谱 GLM-*-Flash、硅基流动免费模型）在高峰期会直接回 429/503，
    // 但重试一两次大多能成功；不做重试时用户看到的就是「AI 服务暂时不可用」。
    // 只在**尚未消费响应体**时重试，所以不会重复输出半截内容。
    const RETRY_STATUSES = new Set([429, 503]);
    const MAX_ATTEMPTS = 3;
    let res;
    for (let attempt = 1; ; attempt++) {
      res = await request(req.url, {
        method: 'POST',
        headers: req.headers,
        body: JSON.stringify(req.body),
        signal,
        ...(dispatcher ? { dispatcher, redirect: 'error' } : {}),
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
  } finally {
    if (dispatcher) await dispatcher.destroy();
  }
}
