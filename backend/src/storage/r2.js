import { AwsClient } from 'aws4fetch';
import { envOrThrow } from '../env.js';

/**
 * Cloudflare R2 驱动（S3 兼容 API + SigV4）。
 *
 * 与 OSS 的差异（docs/DEPLOY.md §2.2 / §4.2.6）：
 * - **没有 PostObject**：浏览器直传改成「后端签发 presigned PUT，前端 PUT 原文件」。
 * - region 固定 `auto`，endpoint 是 `<account>.r2.cloudflarestorage.com`。
 * - 公开读不能走 S3 endpoint（匿名一律 400/401），要配 `R2_PUBLIC_BASE`
 *   （r2.dev 开发域或绑定的自定义域名）。
 */

function config() {
  return {
    accountId: envOrThrow('R2_ACCOUNT_ID'),
    bucket: envOrThrow('R2_BUCKET'),
    accessKeyId: envOrThrow('R2_ACCESS_KEY_ID'),
    secretAccessKey: envOrThrow('R2_ACCESS_KEY_SECRET'),
  };
}

let _client = null;
function client() {
  if (_client) return _client;
  const c = config();
  // service/region 必须显式给：aws4fetch 否则会从 hostname 猜，猜出 cn-beijing 这类值签名必错。
  _client = new AwsClient({
    accessKeyId: c.accessKeyId,
    secretAccessKey: c.secretAccessKey,
    service: 's3',
    region: 'auto',
  });
  return _client;
}

function endpoint() {
  return `https://${config().accountId}.r2.cloudflarestorage.com`;
}

/** 逐段编码、保留 `/`——与 oss.js 的 fileUrl 同口径（key 里可能有中文、空格、`#`、`?`）。 */
export function encodeKey(key) {
  return String(key)
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function objectUrl(key) {
  return `${endpoint()}/${config().bucket}/${encodeKey(key)}`;
}

function xmlDecode(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * 解析 ListObjectsV2 的 XML。只取同步需要的 Key/Size 与分页游标，
 * 不引入 XML 解析依赖（响应结构固定，正则足够且可测）。
 */
export function parseListObjectsXml(xml) {
  const objects = [];
  const block = /<Contents>([\s\S]*?)<\/Contents>/g;
  let m;
  while ((m = block.exec(xml)) !== null) {
    const key = /<Key>([\s\S]*?)<\/Key>/.exec(m[1]);
    if (!key) continue;
    const size = /<Size>(\d+)<\/Size>/.exec(m[1]);
    objects.push({ key: xmlDecode(key[1]), size: size ? Number(size[1]) : 0 });
  }
  const token = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml);
  return {
    objects,
    truncated: /<IsTruncated>true<\/IsTruncated>/i.test(xml),
    nextToken: token ? xmlDecode(token[1]) : null,
  };
}

/** 签发一个只允许 PUT 该 key 的临时 URL（浏览器直传用）。 */
export async function presignPut(key, { expiresSec = 600 } = {}) {
  const url = new URL(objectUrl(key));
  // aws4fetch 对 s3 会默认塞 86400；先占位才能用自己的有效期。
  url.searchParams.set('X-Amz-Expires', String(expiresSec));
  const signed = await client().sign(url.toString(), {
    method: 'PUT',
    aws: { signQuery: true },
  });
  return { method: 'PUT', url: signed.url, key, expiresSec };
}

/** 列出 prefix 下全部对象（分页到底）。 */
export async function listObjects(prefix = '') {
  const out = [];
  let token = null;
  do {
    const url = new URL(`${endpoint()}/${config().bucket}`);
    url.searchParams.set('list-type', '2');
    url.searchParams.set('max-keys', '1000');
    if (prefix) url.searchParams.set('prefix', prefix);
    if (token) url.searchParams.set('continuation-token', token);
    const res = await client().fetch(url.toString(), { method: 'GET' });
    const body = await res.text();
    if (!res.ok) throw new Error(`R2 ListObjects 失败（${res.status}）：${body.slice(0, 200)}`);
    const page = parseListObjectsXml(body);
    out.push(...page.objects);
    token = page.truncated ? page.nextToken : null;
  } while (token);
  return out;
}

export async function deleteObject(key) {
  const res = await client().fetch(objectUrl(key), { method: 'DELETE' });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`R2 DeleteObject 失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
}

export async function putEmptyObject(key) {
  if (!key) return;
  const res = await client().fetch(objectUrl(key), { method: 'PUT', body: '' });
  if (!res.ok) throw new Error(`R2 PutObject 失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
}

export async function copyObject(fromKey, toKey) {
  if (fromKey === toKey) return;
  const res = await client().fetch(objectUrl(toKey), {
    method: 'PUT',
    headers: { 'x-amz-copy-source': `/${config().bucket}/${encodeKey(fromKey)}` },
  });
  if (!res.ok) throw new Error(`R2 CopyObject 失败（${res.status}）：${(await res.text()).slice(0, 200)}`);
}
