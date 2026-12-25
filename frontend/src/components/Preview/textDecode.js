/**
 * 当文本通过 HTTP Range 截断返回时，末尾 1~3 个字节可能把 UTF-8 多字节字符拦腰斩断。
 * 若直接用 `TextDecoder('utf-8', { fatal: true })` 解码，会误判整份文件不是 UTF-8 而错落到
 * GB18030（导致整篇中文乱码）。这里先剥离尾部不完整的 UTF-8 序列。
 */
export function trimIncompleteUtf8Tail(bytes) {
  const len = bytes.length;
  if (len === 0) return bytes;

  // 从末尾最多回退 3 个续字节（10xxxxxx）
  let i = len - 1;
  let contCount = 0;
  while (i >= 0 && contCount < 3 && (bytes[i] & 0xc0) === 0x80) {
    i -= 1;
    contCount += 1;
  }

  if (i < 0) return bytes.subarray(0, 0);

  const lead = bytes[i];
  let expected;
  if ((lead & 0x80) === 0) expected = 1;
  else if ((lead & 0xe0) === 0xc0) expected = 2;
  else if ((lead & 0xf0) === 0xe0) expected = 3;
  else if ((lead & 0xf8) === 0xf0) expected = 4;
  else {
    // 末尾出现孤立续字节或非法首字节，截断时切掉该尾巴
    return bytes.subarray(0, i);
  }

  const actual = len - i;
  if (actual < expected) {
    return bytes.subarray(0, i);
  }
  return bytes;
}

/**
 * 校园资料常见 UTF-8 与 Windows 记事本 ANSI（GBK/GB18030）编码。
 * 先按 UTF-8 严格解码；失败时回退 GB18030，并在 Range 截断时剥离尾部因半个汉字产生的 U+FFFD。
 */
export function decodeTextBuffer(buffer, { isPartial = false } = {}) {
  const raw = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const utf8View = isPartial ? trimIncompleteUtf8Tail(raw) : raw;

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(utf8View).replace(/^\uFEFF/, '');
  } catch {
    let decoded = new TextDecoder('gb18030').decode(raw).replace(/^\uFEFF/, '');
    if (isPartial) {
      decoded = decoded.replace(/\uFFFD+$/, '');
    }
    return decoded;
  }
}

/**
 * 从响应头 Content-Range（例如 `bytes 0-524287/2097152`）判断当前分片是否尚未读完整个文件。
 */
export function isRangeResponsePartial(resp) {
  if (!resp || resp.status !== 206) return false;
  const header = resp.headers?.get?.('content-range') || '';
  const match = header.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
  if (!match) return true;
  if (match[3] === '*') return true;
  const end = Number(match[2]);
  const total = Number(match[3]);
  return Number.isFinite(end) && Number.isFinite(total) ? end + 1 < total : true;
}
