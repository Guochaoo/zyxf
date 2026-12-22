import { getToken, clearToken } from './ui.js';
import i18n from './i18n/index.js';
import { EVENTS } from './constants/events.js';

export const API_BASE = (import.meta.env?.VITE_API_BASE || '/api').replace(/\/+$/, '');

// 统一的 401 处理：清 token 并通知 AuthProvider 复位登录态。
// 所有 fetch / XHR / SSE 请求共用，避免 token 过期后界面仍显示已登录。
function handleUnauthorized(status) {
  if (status === 401 && getToken()) {
    clearToken();
    window.dispatchEvent(new CustomEvent(EVENTS.AUTH_EXPIRED));
  }
}

function buildUrl(path, params) {
  const base = `${API_BASE}${path}`;
  if (!params) return base;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) sp.append(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `${base}?${qs}` : base;
}

function buildError(status, data) {
  const message =
    (data && typeof data === 'object' && data.error) ||
    i18n.t('common.requestFailed', { status });
  const err = new Error(message);
  err.response = { status, data };
  return err;
}

function parseJsonSafe(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request(method, path, { params, body, headers = {}, signal } = {}) {
  const token = getToken();
  const finalHeaders = { ...headers };
  if (token) finalHeaders.Authorization = `Bearer ${token}`;

  const init = { method, headers: finalHeaders, signal };
  if (body !== undefined) {
    if (body instanceof Blob || body instanceof ArrayBuffer || typeof body === 'string') {
      init.body = body;
    } else {
      if (!finalHeaders['Content-Type'] && !finalHeaders['content-type']) {
        finalHeaders['Content-Type'] = 'application/json';
      }
      init.body = JSON.stringify(body);
    }
  }

  const res = await fetch(buildUrl(path, params), init);
  const ct = res.headers?.get?.('content-type') || '';
  let data = null;
  if (res.status !== 204) {
    if (ct.includes('application/json')) {
      data = await res.json().catch(() => null);
    } else if (typeof res.text === 'function') {
      const text = await res.text().catch(() => '');
      data = parseJsonSafe(text) ?? text;
    }
  }

  if (!res.ok) {
    handleUnauthorized(res.status);
    throw buildError(res.status, data);
  }

  return { data, status: res.status, headers: res.headers };
}

// 轻量兼容对象：保持与原 axios 实例一致的 .get/.post/.patch/.put/.delete 签名，
// 返回 { data, status, headers }，错误挂 err.response = { status, data }。
const api = {
  get: (path, opts) => request('GET', path, opts),
  delete: (path, opts) => request('DELETE', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
};

export default api;

// ---- helpers ----

/**
 * AI 聊天（SSE 流式）。原生 fetch 逐行解析。
 * 事件回调：onDelta（文本增量）、onFiles（引用的文件列表）。
 * 用 AbortSignal 中止；非 2xx 抛 Error（message 为后端提示）。
 */
export async function chatStream(messages, { onDelta, onFiles, signal } = {}) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ messages }),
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

export async function getAuthProviders({ signal } = {}) {
  const { data } = await api.get('/auth/providers', { signal });
  return Array.isArray(data?.providers) ? data.providers : [];
}

export async function exchangeOAuthCode(authCode) {
  const { data } = await api.post('/auth/oauth/exchange', { auth_code: authCode });
  return data;
}

export async function startOAuthBind(provider) {
  const { data } = await api.post(`/auth/oauth/${encodeURIComponent(provider)}/bind-start`);
  return data;
}

export async function getAuthIdentities({ signal } = {}) {
  const { data } = await api.get('/auth/identities', { signal });
  return Array.isArray(data?.identities) ? data.identities : [];
}

export async function unbindAuthIdentity(provider) {
  const { data } = await api.delete(`/auth/identities/${encodeURIComponent(provider)}`);
  return data;
}

export async function getOrgStructure({ signal } = {}) {
  const { data } = await api.get('/org/structure', { signal });
  return data;
}

export async function getAdminUsers(params = {}, { signal } = {}) {
  const { data } = await api.get('/admin/users', { params, signal });
  return data;
}

export async function updateAdminUserRole(userId, role) {
  const { data } = await api.patch(`/admin/users/${encodeURIComponent(userId)}/role`, { role });
  return data;
}

export async function revokeAdminUserSessions(userId) {
  const { data } = await api.post(`/admin/users/${encodeURIComponent(userId)}/revoke`);
  return data;
}

export async function getAdminDepartments({ signal } = {}) {
  const { data } = await api.get('/admin/departments', { signal });
  return data;
}

export async function assignAdminOrgRole(payload) {
  const { data } = await api.post('/admin/org-roles', payload);
  return data;
}

export async function updateAdminOrgRole(roleId, payload) {
  const { data } = await api.patch(`/admin/org-roles/${roleId}`, payload);
  return data;
}

export async function removeAdminOrgRole(roleId) {
  const { data } = await api.delete(`/admin/org-roles/${roleId}`);
  return data;
}

export async function getAdminAuditLogs({ limit = 30, signal } = {}) {
  const { data } = await api.get('/admin/audit-logs', { params: { limit }, signal });
  return Array.isArray(data?.logs) ? data.logs : [];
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

// 统计面板固定看 30 天：显式带上 range，避免后端改默认值时面板口径静默变化。
export async function getStats({ signal } = {}) {
  const { data } = await api.get('/stats', { params: { range: 30 }, signal });
  return data;
}

// Trailing-year daily activity for the dashboard heatmap — independent of getStats' range.
export async function getHeatmap({ signal } = {}) {
  const { data } = await api.get('/stats/heatmap', { signal });
  return data;
}

// Sync the D1 index with the R2 bucket.
export async function syncOss() {
  const { data } = await api.post('/sync');
  return data;
}

export async function search(q, { signal } = {}) {
  const { data } = await api.get('/search', { params: { q }, signal });
  return data;
}

// Upload file directly through Worker native R2 binding (single PUT, max 100 MB).
// 使用原生 XHR 保留精确上传进度回调（fetch 目前仍无稳定的 upload progress）。
export function uploadFile({ file, folderId, onProgress }) {
  const url = buildUrl('/files/upload', {
    filename: file.name,
    folder_id: folderId || null,
    size: file.size,
  });

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    if (onProgress && xhr.upload) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      };
    }

    xhr.onload = () => {
      const data = parseJsonSafe(xhr.responseText) ?? xhr.responseText;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        handleUnauthorized(xhr.status);
        reject(buildError(xhr.status, data));
      }
    };

    xhr.onerror = () => reject(new Error(i18n.t('common.actionFailed')));
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
    xhr.send(file);
  });
}
