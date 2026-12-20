// Worker 结构化日志工具：统一输出带 requestId / method / path 的 JSON，便于线上排查。

function formatEntry(level, tag, c, err, extra) {
  const entry = {
    level,
    tag,
    ts: new Date().toISOString(),
    requestId: c?.get?.('requestId') || null,
    method: c?.req?.method || null,
    path: c?.req?.path || null,
    ...(extra || {}),
  };
  if (err) {
    entry.error = err instanceof Error ? err.message : String(err);
  }
  return JSON.stringify(entry);
}

export function logWarn(tag, c, err, extra) {
  console.warn(formatEntry('warn', tag, c, err, extra));
}

export function logError(tag, c, err, extra) {
  console.error(formatEntry('error', tag, c, err, extra));
}
