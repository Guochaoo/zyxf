// Centralized file-extension policy.
// ---------------------------------------------------------------
// ALLOWED_EXTS    -> accepted by the upload endpoint
// INLINE_SAFE_EXTS -> allow-listed documents that may be served inline
// INLINE_IMAGE_EXTS -> legacy raster images may still be served inline
// BLOCKED_EXTS    -> never accepted, even if mis-listed above.
// ---------------------------------------------------------------

export const BLOCKED_EXTS = new Set([
  // executable / scripts
  'exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'cpl', 'jar',
  'sh', 'bash', 'zsh', 'ps1', 'psm1', 'vbs', 'vbe', 'wsf', 'wsh',
  'apk', 'ipa', 'app', 'dmg', 'pkg',
  // active web content (would execute on storage origin if opened directly)
  'html', 'htm', 'mhtml', 'xhtml', 'shtml',
  'js', 'mjs', 'cjs', 'jse',
  // dlls / shared libs
  'dll', 'so', 'dylib',
]);

// Archives are download-only; unknown types are also forced to download at
// serve time.
export const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2']);

// Only these file types are allowed for upload.
// Archives are download-only. Macro-enabled Office formats (docm/dotm/xlsm/xltm/
// pptm/potm/ppsm/ppam) are rejected: they are the standard malware vector (BUG-50)。
export const ALLOWED_EXTS = new Set([
  // Word
  'doc', 'dot', 'wps', 'wpt', 'docx', 'dotx', 'rtf',
  // PPT
  'ppt', 'pptx', 'ppsx', 'pps', 'potx', 'dpt', 'dps',
  // Excel
  'xls', 'xlt', 'et', 'xlsx', 'xltx', 'csv',
  // PDF
  'pdf',
  // 文本
  'txt',
  // 压缩包（仅下载，不预览）
  ...ARCHIVE_EXTS,
]);

// Everything on the allow-list that isn't an archive may be served inline;
// archives and unknown types are forced to attachment.
export const INLINE_SAFE_EXTS = new Set(
  [...ALLOWED_EXTS].filter((e) => !ARCHIVE_EXTS.has(e))
);

// Raster images are not on the upload allow-list but may exist as legacy
// objects imported by sync; they are inert (no script execution), so they
// may still be served inline.
const INLINE_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);

export function normalizeExt(ext) {
  return String(ext || '').toLowerCase().replace(/^\./, '');
}

const MIME_MAP = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  aac: 'audio/aac',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  rtf: 'application/rtf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  tgz: 'application/gzip',
  bz2: 'application/x-bzip2',
  json: 'application/json; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
};

const TEXT_EXTS = new Set([
  'txt', 'c', 'cpp', 'cc', 'cxx', 'h', 'hpp',
  'py', 'java', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'scss', 'less',
  'sql', 'sh', 'bash', 'bat', 'cmd', 'tex', 'log', 'ini', 'conf', 'env', 'toml', 'yaml', 'yml', 'xml',
]);

// Single source of truth for extension -> MIME type (used by upload, /raw, and R2 sync).
export function getContentType(ext) {
  const e = normalizeExt(ext);
  if (MIME_MAP[e]) return MIME_MAP[e];
  if (TEXT_EXTS.has(e)) return 'text/plain; charset=utf-8';
  return 'application/octet-stream';
}

export function isExtAllowed(ext) {
  const e = normalizeExt(ext);
  if (!e) return false;
  if (BLOCKED_EXTS.has(e)) return false;
  return ALLOWED_EXTS.has(e);
}

// Default-deny inline: only allow-listed non-archive documents and inert
// raster images are served inline; everything else (svg, html-ish, unknown
// extensions imported from storage) is forced to download. The R2 bucket may be
// bound to a custom domain, so an inline SVG/HTML object could execute scripts
// on that origin — never allow that.
export function shouldForceDownload(ext) {
  const e = normalizeExt(ext);
  if (!e) return true;
  if (BLOCKED_EXTS.has(e)) return true;
  return !(INLINE_SAFE_EXTS.has(e) || INLINE_IMAGE_EXTS.has(e));
}
