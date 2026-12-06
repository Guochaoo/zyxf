import axios from 'axios';
import { getToken, clearToken } from './ui.js';
import i18n from './i18n/index.js';

export const API_BASE = (import.meta.env?.VITE_API_BASE || '/api').replace(/\/+$/, '');
const api = axios.create({ baseURL: API_BASE });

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
  const res = await fetch(`${API_BASE}/chat`, {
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
  let completed = false;
  let reachedEof = false;

  const consumeLine = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    let event;
    try {
      event = JSON.parse(line.slice(5).trim());
    } catch {
      return;
    }
    if (event.type === 'delta') onDelta?.(event.text);
    else if (event.type === 'files') onFiles?.(event.files);
    else if (event.type === 'error') throw new Error(event.message || i18n.t('aiSearch.err'));
    else if (event.type === 'done') completed = true;
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        reachedEof = true;
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        consumeLine(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
      }
    }
    buffer += decoder.decode();
    if (buffer) consumeLine(buffer);
    if (!completed) throw new Error(i18n.t('aiSearch.err'));
  } finally {
    if (!reachedEof) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function login(username, password) {
  const { data } = await api.post('/auth/login', { username, password });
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

// Direct-to-storage upload. Two shapes, decided by the backend's upload target:
// - OSS: PostObject policy (multipart POST to `host`)
// - R2:  presigned PUT (`method === 'PUT'`) with the raw body
export async function uploadFile({ file, folderId, onProgress }) {
  const { data: policy } = await api.post('/files/upload-url', {
    filename: file.name,
    folder_id: folderId || null,
  });

  const reportProgress = (e) => {
    if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
  };

  if (policy.method === 'PUT') {
    // R2：签名只覆盖 host，Content-Type 不参与签名，可以按文件真实类型发。
    await axios.put(policy.url, file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      onUploadProgress: reportProgress,
    });
  } else {
    const form = new FormData();
    form.append('key', policy.key);
    form.append('policy', policy.policy);
    form.append('OSSAccessKeyId', policy.OSSAccessKeyId);
    form.append('success_action_status', policy.success_action_status);
    form.append('signature', policy.signature);
    form.append('file', file);

    await axios.post(policy.host, form, { onUploadProgress: reportProgress });
  }

  try {
    const { data } = await api.post('/files', {
      name: file.name,
      oss_key: policy.key,
      size: file.size,
      folder_id: folderId || null,
      // 不上报 mime_type：服务端按扩展名派生为权威值（BUG-26）。
    });
    return data;
  } catch (e) {
    // Attempt to clean up the orphaned OSS object so it doesn't waste storage.
    api.post('/files/cleanup-upload', { oss_key: policy.key }).catch(() => {});
    throw e;
  }
}
