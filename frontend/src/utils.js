import i18n from './i18n/index.js';
// 扩展名归一化复用 Worker 端 extPolicy（别名见 vite.config.js 的 @worker），
// 手抄一份实现容易与服务端定义漂移。
import { normalizeExt } from '@worker/extPolicy.js';
import { EVENTS } from './constants/events.js';
import { BLOB_REVOKE_DELAY_MS } from './constants/interaction.js';

export function formatSize(bytes) {
  if (bytes == null) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatDate(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatMonthDay(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function timeAgo(ts) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return i18n.t('common.justNow');
  if (m < 60) return i18n.t('common.minutesAgo', { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return i18n.t('common.hoursAgo', { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return i18n.t('common.daysAgo', { count: d });
  const mo = Math.floor(d / 30);
  return i18n.t('common.monthsAgo', { count: mo });
}

// 大文件提示阈值。文案里的数值由这个常量注入（见 Preview/index.jsx），
// 两边不再各写一份——原先 i18n 字典里硬写着「>20MB」，改阈值就会说不一致。
export const LARGE_FILE_THRESHOLD = 20 * 1024 * 1024; // 20 MB

// normalizeExt 由 extPolicy.js 提供（原先这里再抄一份实现）。
export { normalizeExt };

export async function downloadFileById(file, getFileUrl) {
  const meta = await getFileUrl(file.id, { download: true });
  const resp = await fetch(meta.url);
  if (!resp.ok) throw new Error(i18n.t('common.downloadFailedStatus', { status: resp.status }));
  const blob = await resp.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), BLOB_REVOKE_DELAY_MS);
}

// Download + alert on failure (shared by BrowsePage / SearchBar).
export async function downloadAndAlert(file, getFileUrl) {
  try {
    await downloadFileById(file, getFileUrl);
  } catch (e) {
    alert(e.message || i18n.t('common.downloadFailed'));
  }
}

export function isLargeFile(size) {
  return size != null && size > LARGE_FILE_THRESHOLD;
}

// 能在浏览器里直接看、不必下载的类型。
//   pdf         → 桌面端原生 PDF 阅读器 / 移动端按需 PDF.js
//   text        → 纯文本 / 代码高亮 / Markdown 渲染
//   image       → 图片自适应缩放、旋转与手势查看
//   audio       → 原生音频播放器
//   video       → 原生视频播放器
//   office      → 微软 Office Web Viewer + 按需本地回退（DOCX / XLSX）
//   spreadsheet → 纯前端表格预览（CSV）
//   zip         → Range 读取 Central Directory 的压缩包目录树预览
//   none        → 其他压缩包或二进制可执行文件，提示下载
export function getPreviewMode(ext) {
  const e = normalizeExt(ext);
  if (!e) return 'none';
  if (e === 'pdf') return 'pdf';

  // 纯文本、代码、配置与 Markdown
  if ([
    'txt', 'md', 'markdown',
    'c', 'cpp', 'cc', 'cxx', 'h', 'hpp',
    'py', 'java', 'js', 'jsx', 'ts', 'tsx',
    'json', 'yaml', 'yml', 'xml', 'html', 'css', 'scss', 'less',
    'sql', 'sh', 'bash', 'bat', 'cmd', 'tex', 'log', 'ini', 'conf', 'env', 'toml'
  ].includes(e)) {
    return 'text';
  }

  // 图片类
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'ico'].includes(e)) {
    return 'image';
  }

  // 音频类
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(e)) {
    return 'audio';
  }

  // 视频类
  if (['mp4', 'webm', 'ogv', 'mov'].includes(e)) {
    return 'video';
  }

  // 微软 Office 类
  if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(e)) {
    return 'office';
  }

  // CSV 直接走纯前端表格预览
  if (e === 'csv') {
    return 'spreadsheet';
  }

  // ZIP 压缩包支持 Range 目录清单预览
  if (e === 'zip') {
    return 'zip';
  }

  return 'none';
}

// Pull the backend error message out of an axios error, with a fallback.
export function errMsg(e, fallback = i18n.t('common.actionFailed')) {
  return e?.response?.data?.error || e?.message || fallback;
}

// ---- 目录结构变更广播 ----
// 管理操作（新建/重命名/移动/删除/重排/同步）后广播，让侧边栏 FolderTree 与知识图谱
// 重新拉取目录树；监听方见 hooks/useFolderTree.js 与 components/FolderTree.jsx。
export function notifyFoldersChanged() {
  window.dispatchEvent(new Event(EVENTS.FOLDERS_CHANGED));
}
