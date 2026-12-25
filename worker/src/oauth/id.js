// 零依赖生成带语义前缀的 ULID 用户 ID（usr_ + 26 位 Crockford Base32）：
// 前 48 位为毫秒时间戳（D1 / SQLite B-tree 追加友好），后 80 位为加密随机数（不可枚举）。
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const USER_ID_PREFIX = 'usr_';
const USER_ID_RE = /^usr_[0-9A-HJKMNP-TV-Z]{26}$/;

function encodeTime(nowMs) {
  let time = Math.max(0, Math.floor(nowMs));
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    out = CROCKFORD[time % 32] + out;
    time = Math.floor(time / 32);
  }
  return out;
}

function encodeRandom80() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let bitCount = 0;
  let out = '';
  for (const byte of bytes) {
    bits = (bits << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      out += CROCKFORD[(bits >>> bitCount) & 31];
    }
  }
  return out;
}

export function generateUserId(nowMs = Date.now()) {
  return `${USER_ID_PREFIX}${encodeTime(nowMs)}${encodeRandom80()}`;
}

export function isValidUserId(id) {
  return typeof id === 'string' && USER_ID_RE.test(id);
}
