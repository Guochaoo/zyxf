/**
 * 客户端自定义 LLM baseUrl 的 SSRF 校验纯函数层（零外部依赖，Node 与 Cloudflare Workers 共用）。
 * 只放行 https，拒绝携带凭据/查询串/片段的 URL，并拦截环回/私网/链路本地/文档/过渡/组播等特殊地址段。
 */

const RESERVED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.googleinternal',
]);

function parseIpv4Octets(host) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
  const parts = host.split('.').map(Number);
  if (parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return parts;
}

function parseIpv6Hextets(host) {
  if (!host.includes(':')) return null;
  const lower = host.toLowerCase();
  const dblIdx = lower.indexOf('::');
  if (dblIdx !== -1 && lower.indexOf('::', dblIdx + 2) !== -1) return null;

  const expandPart = (part) => {
    if (!part) return [];
    const segs = part.split(':');
    const last = segs[segs.length - 1];
    if (last && last.includes('.')) {
      const octets = parseIpv4Octets(last);
      if (!octets) return null;
      segs.pop();
      segs.push(
        ((octets[0] << 8) | octets[1]).toString(16),
        ((octets[2] << 8) | octets[3]).toString(16)
      );
    }
    const nums = [];
    for (const seg of segs) {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
      nums.push(parseInt(seg, 16));
    }
    return nums;
  };

  if (dblIdx === -1) {
    const full = expandPart(lower);
    return full && full.length === 8 ? full : null;
  }

  const head = expandPart(lower.slice(0, dblIdx));
  const tail = expandPart(lower.slice(dblIdx + 2));
  if (!head || !tail) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;
  return [...head, ...new Array(missing).fill(0), ...tail];
}

function isForbiddenIpv4Octets([a, b, c]) {
  if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 链路本地与云元数据
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 6to4 任播中继
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 基准测试段
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 组播与 240.0.0.0/4 保留段
  return false;
}

export function isForbiddenLiteralIp(host) {
  const clean = String(host || '').replace(/^\[|\]$/g, '').trim();
  const ipv4 = parseIpv4Octets(clean);
  if (ipv4) return isForbiddenIpv4Octets(ipv4);

  if (!clean.includes(':')) return false;
  const h = parseIpv6Hextets(clean);
  if (!h) return true; // 畸形 IPv6 保守拦截

  // ::ffff:0:0/96（IPv4 映射）与 ::0.0.0.0/96（IPv4 兼容）：还原 4 字节按 IPv4 规则校验
  const isV4Mapped = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff;
  const isV4Compat = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0 && (h[6] !== 0 || h[7] > 1);
  if (isV4Mapped || isV4Compat) {
    return isForbiddenIpv4Octets([h[6] >> 8, h[6] & 0xff, h[7] >> 8, h[7] & 0xff]);
  }

  // 只放行全局单播 2000::/3（自动拦截 ::/128, ::1/128, fc00::/7, fe80::/10, fec0::/10, ff00::/8）
  if ((h[0] & 0xe000) !== 0x2000) return true;
  // IANA 特殊用途全局前缀：2001::/23（含 Teredo/基准测试）、2001:db8::/32（文档）、2002::/16（6to4）、3fff::/20（文档）
  if (h[0] === 0x2001 && (h[1] & 0xfe00) === 0x0000) return true;
  if (h[0] === 0x2001 && h[1] === 0x0db8) return true;
  if (h[0] === 0x2002) return true;
  if (h[0] === 0x3fff && (h[1] & 0xf000) === 0x0000) return true;
  return false;
}

export function parseSafeLlmBaseUrl(baseUrlRaw) {
  let url;
  try {
    url = new URL(baseUrlRaw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password || url.search || url.hash) return null;

  const host = (url.hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return null;
  if (RESERVED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return null;
  if (isForbiddenLiteralIp(host)) return null;

  return {
    host,
    normalizedBaseUrl: url.toString().replace(/\/+$/, ''),
  };
}
