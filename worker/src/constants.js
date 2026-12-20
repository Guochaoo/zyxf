// 前后端共享与 Worker 端核心常量（单一真值源，规范总表见 docs/TOKENS.md）。
// 前端经 Vite @worker/constants.js 别名直接复用，避免两端各自抄写漂移。

export const DAY_MS = 86_400_000;

// 检索与 AI 对话限额（routes/search.js 与 routes/chat.js 共用）
export const DEFAULT_WORKERS_AI_MODEL = '@cf/zai-org/glm-4.7-flash';
export const MAX_QUERY_LEN = 64;
export const PATH_PENALTY = 60;
export const MAX_PINYIN_QUERY_LEN = 32;
export const MAX_MESSAGE_LEN = 500;
export const MAX_HISTORY = 8;
export const MAX_TOOL_ROUNDS = 2;
export const TOOL_RESULT_LIMIT = 8;

// 上传、批处理与统计榜单条数
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // Cloudflare Free/Pro 单次请求体上限 100 MB
export const FOLDER_BATCH_SIZE = 50;
export const STATS_TOP_DOWNLOADS_LIMIT = 10;
export const STATS_RECENT_LIMIT = 8;
export const STATS_TYPE_LIMIT = 8;

// Cloudflare Cache API / CORS / 日志保留 / OAuth 有效期
export const TREE_CACHE_TTL_SEC = 60;
export const STATS_CACHE_TTL_SEC = 30;
export const CORS_MAX_AGE_SEC = 86_400;
export const DEFAULT_LOG_RETENTION_DAYS = 400;
export const SYNC_CRON = '0 4 */3 * *';
export const OAUTH_STATE_TTL_SEC = 600;
export const OAUTH_EXCHANGE_CODE_TTL_MS = 60_000;
