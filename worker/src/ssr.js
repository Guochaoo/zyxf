/**
 * 首屏目录 SSR 预渲染与数据预注入（issue #162）。
 *
 * 面向已同意「使用须知」的回访用户（html.boot-agreed）：
 * 1. 把目录前 MAX_SSR_ROWS 行以纯 HTML 静态列表（#boot-list）注入 #root，
 *    使浏览器拿到 HTML 即刻绘制真实文件名与大小，无需等待 JS 或二次 API 请求；
 * 2. 同时把完整目录 payload 内联为 <script type="application/json" id="boot-contents">，
 *    客户端启动前写入 resource.js 缓存，React 首次渲染即无缝接管、零骨架屏闪烁、零 hydrateRoot 失配风险。
 */

const MAX_SSR_ROWS = 24;
const SIZE_TONES = ['lime', 'cyan', 'blue', 'purple', 'orange', 'rose'];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatSize(bytes) {
  if (bytes == null) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function formatDateUtc8(ts) {
  if (!ts) return '-';
  // 固定按东八区格式化，避免边缘节点时区差异
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function sizeThresholds(sizes) {
  const sorted = [...sizes].sort((a, b) => a - b);
  if (!sorted.length) return [];
  const out = [];
  for (let i = 1; i < SIZE_TONES.length; i += 1) {
    out.push(sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * i) / SIZE_TONES.length))]);
  }
  return out;
}

function toneFor(size, thresholds) {
  let i = 0;
  while (i < thresholds.length && size >= thresholds[i]) i += 1;
  return SIZE_TONES[i] || SIZE_TONES[0];
}

export function renderBootListHtml(payload) {
  const ordered = Array.isArray(payload?.items)
    ? payload.items
    : [
        ...(payload?.folders || []).map((f) => ({ ...f, type: 'folder' })),
        ...(payload?.files || []).map((f) => ({ ...f, type: 'file' })),
      ];

  const thresholds = sizeThresholds(
    ordered.map((it) => it.size).filter((n) => Number.isFinite(n))
  );

  const visible = ordered.slice(0, MAX_SSR_ROWS);
  const crumbs = (payload?.breadcrumbs || []).map((b) => escapeHtml(b.name));
  const heading = crumbs.length ? crumbs.join(' / ') : '仲英学辅资料库';

  const rowsHtml = visible
    .map((item) => {
      const isFolder = item.type === 'folder';
      const tone = toneFor(item.size, thresholds);
      const badge = isFolder ? '📁' : '📄';
      return `<li class="boot-list-row"><span class="boot-list-name"><span aria-hidden="true">${badge}</span><span>${escapeHtml(item.name)}</span></span><span class="boot-list-meta"><span class="records-tag" data-tone="${tone}">${escapeHtml(formatSize(item.size))}</span><span class="boot-list-date">${escapeHtml(formatDateUtc8(item.created_at))}</span></span></li>`;
    })
    .join('');

  return `<main id="boot-list" class="boot-list" aria-busy="true"><div class="boot-list-head">${heading}</div><ul class="boot-list-card">${rowsHtml}</ul></main>`;
}

export function injectFolderBootIntoHtml(html, folderId, payload) {
  if (!html || !payload || !html.includes('<div id="root"></div>')) return html;

  const key = `contents:${folderId}:manual:asc`;
  const bootListHtml = renderBootListHtml(payload);
  const dataScript = `<script type="application/json" id="boot-contents">${safeJsonForScript({ key, data: payload })}</script>`;

  let out = html.replace('<div id="root"></div>', `<div id="root">${bootListHtml}</div>`);
  if (out.includes('<script type="module"')) {
    out = out.replace('<script type="module"', `${dataScript}\n    <script type="module"`);
  } else if (out.includes('</body>')) {
    out = out.replace('</body>', `${dataScript}\n  </body>`);
  }
  return out;
}
