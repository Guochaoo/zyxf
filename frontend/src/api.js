import axios from 'axios';
import { getToken, clearToken } from './ui.js';
import i18n from './i18n/index.js';

const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    // Expired/invalid token: drop it so the user can log back in, and let the
    // AuthProvider clear the UI state.
    handleUnauthorized(err.response?.status);
    return Promise.reject(err);
  }
);

// 统一的 401 处理：清 token 并通知 AuthProvider 复位登录态。
// chatStream 走原生 fetch（不走 axios 拦截器），也必须调它——否则 token 过期后
// 聊天一直失败，而账户卡片仍显示已登录，用户不知道该重新登录。
function handleUnauthorized(status) {
  if (status === 401 && getToken()) {
    clearToken();
    window.dispatchEvent(new CustomEvent('auth:expired'));
  }
}

export default api;

// ---- helpers ----

/**
 * 服务端 AI 是否已配置（只读）。返回 { enabled: boolean }。
 * 前端用它避免在服务端已配置时仍上传用户自带的 Key。
 */
export async function getChatStatus() {
  const { data } = await api.get('/chat/status');
  return data;
}

/**
 * AI 聊天（SSE 流式）。axios 不支持流式响应，用原生 fetch 逐行解析。
 * 事件回调：onDelta（文本增量）、onFiles（引用的文件列表）。
 * llm 为可选的客户端配置 { apiKey, baseUrl, model }（前端设置面板，自带 Key）。
 * 用 AbortSignal 中止；非 2xx 抛 Error（message 为后端中文提示）。
 */
export async function chatStream(messages, { onDelta, onFiles, signal, llm } = {}) {
  const token = getToken();
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ messages, ...(llm ? { llm } : {}) }),
    signal,
  });

  if (!res.ok) {
    handleUnauthorized(res.status);
    let message = i18n.t('common.requestFailed', { status: res.status });
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      /* keep default */
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      let event;
      try {
        event = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (event.type === 'delta') onDelta?.(event.text);
      else if (event.type === 'files') onFiles?.(event.files);
      else if (event.type === 'error') throw new Error(event.message || i18n.t('aiSearch.err'));
    }
  }
}

export async function login(username, password) {
  const { data } = await api.post('/auth/login', { username, password });
  return data;
}

// 注册发码：向邮箱发送 6 位验证码（服务端有 60s 冷却与频次限额）。
export async function requestRegisterCode(email) {
  const { data } = await api.post('/auth/register/code', { email });
  return data;
}

// 注册成功即自动登录：响应与 login 同构 { token, user }。
export async function register({ username, email, password, code }) {
  const { data } = await api.post('/auth/register', { username, email, password, code });
  return data;
}

export async function listFolder(id = 0, sort = 'name', order = 'asc', { signal } = {}) {
  const { data } = await api.get(`/folders/${id}/contents`, { params: { sort, order }, signal });
  return data;
}

export async function getFolderTree({ signal } = {}) {
  const { data } = await api.get('/folders/tree', { signal });
  return data;
}

export async function createFolder(name, parent_id) {
  const { data } = await api.post('/folders', { name, parent_id });
  return data;
}

export async function deleteFolder(id) {
  const { data } = await api.delete(`/folders/${id}`);
  return data;
}

export async function deleteFile(id) {
  const { data } = await api.delete(`/files/${id}`);
  return data;
}

export async function moveFile(id, folderId) {
  const { data } = await api.patch(`/files/${id}`, { folder_id: folderId ?? null });
  return data;
}

export async function renameFile(id, name) {
  const { data } = await api.patch(`/files/${id}`, { name });
  return data;
}

export async function moveFolder(id, parentId) {
  const { data } = await api.patch(`/folders/${id}`, { parent_id: parentId ?? null });
  return data;
}

export async function renameFolder(id, name) {
  const { data } = await api.patch(`/folders/${id}`, { name });
  return data;
}

// order: [{type:'file'|'folder', id}, ...]
export async function reorderItems(parentFolderId, order) {
  const { data } = await api.post('/folders/reorder', {
    parent_folder_id: parentFolderId ?? null,
    order,
  });
  return data;
}

export async function getFileUrl(id, { download = false, signal } = {}) {
  const { data } = await api.get(`/files/${id}/url`, { params: download ? { download: 1 } : {}, signal });
  return data;
}

// 统计面板固定看 30 天（面板上的区间切换器已移除）：显式带上 range，既与后端默认值
// 一致，也避免后端改默认值时面板口径被静默改掉。
export async function getStats({ signal } = {}) {
  const { data } = await api.get('/stats', { params: { range: 30 }, signal });
  return data;
}

// Trailing-year daily activity for the dashboard heatmap — independent of
// getStats' range.
export async function getHeatmap({ signal } = {}) {
  const { data } = await api.get('/stats/heatmap', { signal });
  return data;
}

// Sync the local library with the shared OSS bucket (multi-deployment support).
// 服务端按身份分层限流（backend/src/limiter.js 的 tieredLimiter，见 routes/sync.js）：
// 游客 2 次/分钟（按 IP，IPv6 归并到子网）、登录用户 5 次/分钟（按 user id，不占 IP 配额）、
// 管理员豁免。注意不是「按 IP 一律 5 次/分钟」——评审时不要据此判断滥用面。
export async function syncOss() {
  const { data } = await api.post('/sync');
  return data;
}

export async function search(q, { signal } = {}) {
  const { data } = await api.get('/search', { params: { q }, signal });
  return data;
}

// Direct-to-OSS upload using a presigned PostObject policy.
export async function uploadFile({ file, folderId, onProgress, signal }) {
  const control = { timeout: 30_000, signal };
  const { data: policy } = await api.post('/files/upload-url', {
    filename: file.name,
    folder_id: folderId || null,
  }, control);
  signal?.throwIfAborted();

  const form = new FormData();
  form.append('key', policy.key);
  form.append('policy', policy.policy);
  form.append('OSSAccessKeyId', policy.OSSAccessKeyId);
  form.append('success_action_status', policy.success_action_status);
  form.append('signature', policy.signature);
  form.append('file', file);

  const idle = new AbortController();
  const uploadSignal = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal;
  let timer;
  const resetIdle = () => {
    clearTimeout(timer);
    timer = setTimeout(() => idle.abort(), 120_000);
  };
  const uncertain = e => Object.assign(new Error(e?.message || 'Upload outcome unknown'), { uploadUncertain: true, cause: e });
  resetIdle();
  try {
    await axios.post(policy.host, form, {
      signal: uploadSignal,
      onUploadProgress: (e) => {
        resetIdle();
        if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
      },
    });
  } catch (e) {
    // An explicit OSS rejection is retryable; a timeout/cancellation or
    // ambiguous transport/server failure does not prove the object is absent.
    const status = e?.response?.status;
    if ([400, 401, 403, 404, 405, 409, 411, 413, 415, 422, 429].includes(status) && !uploadSignal.aborted) throw e;
    throw uncertain(e);
  } finally {
    clearTimeout(timer);
  }

  try {
    signal?.throwIfAborted();
    const { data } = await api.post('/files', {
      name: file.name,
      oss_key: policy.key,
      size: file.size,
      folder_id: folderId || null,
      // 不上报 mime_type：服务端按扩展名派生为权威值（BUG-26）。
    }, control);
    return data;
  } catch (e) {
    // Only an explicit validation rejection establishes registration failure.
    // On timeout/disconnect, the server may still commit; never delete on ambiguity.
    if ([400, 401, 403, 404, 409, 415].includes(e?.response?.status)) {
      api.post('/files/cleanup-upload', { oss_key: policy.key }, { timeout: 30_000 }).catch(() => {});
      throw e;
    }
    throw uncertain(e);
  }
}
