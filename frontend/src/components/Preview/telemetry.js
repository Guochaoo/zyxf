import { API_BASE } from '../../api.js';

/**
 * 非阻塞轻量上报预览异常 / 超时 / 回退事件，用于评估各格式线上可用性。
 * 测试环境（jsdom / vitest）或网络异常时一律静默忽略，绝不影响 UI。
 */
export function reportPreviewEvent({ file, viewer, event, detail = '' }) {
  try {
    if (typeof window === 'undefined') return;
    if (typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test') return;

    const payload = JSON.stringify({
      file_id: file?.id ?? null,
      ext: file?.ext ?? '',
      size: file?.size ?? null,
      viewer,
      event,
      detail: String(detail || '').slice(0, 160),
    });
    const endpoint = `${API_BASE}/files/preview-events`;

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(endpoint, blob)) return;
    }

    if (typeof fetch === 'function') {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    /* ignore */
  }
}
