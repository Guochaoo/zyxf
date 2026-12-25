// 交互节流、并发、定时与预览上限常量（规范总表见 docs/TOKENS.md §8.2）。

export const SEARCH_DEBOUNCE_MS = 250;
export const SCROLL_HIDE_DELAY_MS = 700;
export const TOAST_CLOSE_FALLBACK_MS = 500;
export const MOVE_ERROR_TIMEOUT_MS = 4000;
export const BLOB_REVOKE_DELAY_MS = 1000;
export const UPLOAD_CONCURRENCY = 3;
export const TEXT_PREVIEW_MAX_CHARS = 200_000;
export const TEXT_PREVIEW_RANGE_BYTES = 512 * 1024;
export const OFFICE_SOFT_TIMEOUT_MS = 10_000;
export const ZIP_EOCD_TAIL_BYTES = 65_557;
export const ZIP_FALLBACK_MAX_BYTES = 5 * 1024 * 1024;
export const SPREADSHEET_MAX_ROWS = 2_000;
