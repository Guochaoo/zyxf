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

// Archives (and ForkLearn course packages) are download-only; unknown types are also forced to download at
// serve time.
export const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'forklearn']);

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
