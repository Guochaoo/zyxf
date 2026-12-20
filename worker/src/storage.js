import { AwsClient } from 'aws4fetch';

/**
 * Cloudflare R2 存储封装（支持 Worker R2 binding 与 S3 presigned PUT 直传）。
 */

export function getPublicBase(env) {
  return (env.R2_PUBLIC_BASE || '').trim().replace(/\/+$/, '');
}

export function encodeKey(key) {
  return String(key).split('/').map(encodeURIComponent).join('/');
}

export function buildFileDownloadUrl(key, env, fileId) {
  const base = getPublicBase(env);
  if (!base) {
    return fileId ? `/api/files/${fileId}/raw` : '';
  }
  return `${base}/${encodeKey(key)}`;
}

/**
 * 生成 R2 预签名 PUT 直传目标。
 */
export async function buildUploadTarget(key, env, { expiresSec = 900 } = {}) {
  const accountId = (env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || env.R2_ACCESS_KEY_SECRET || '').trim();
  const bucket = (env.R2_BUCKET || 'zyxf').trim();

  if (!accountId || !accessKeyId || !secretAccessKey) {
    const err = new Error('未配置 R2 S3 直传凭据（R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY）');
    err.status = 503;
    throw err;
  }

  const aws = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: 's3',
    region: 'auto',
  });

  const endpoint = `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${encodeKey(key)}`;
  const url = new URL(endpoint);
  url.searchParams.set('X-Amz-Expires', String(expiresSec));
  // 不传 datetime：aws4fetch 仅在缺省时才会把时间戳规整为 SigV4 的 YYYYMMDDTHHMMSSZ，
  // 传入 ISO 字符串会导致 X-Amz-Date 含连字符/毫秒且 Credential 日期被截成 YYYY-MM-。
  const signed = await aws.sign(url.toString(), {
    method: 'PUT',
    aws: { signQuery: true },
  });

  return {
    method: 'PUT',
    url: signed.url,
    key,
    expiresSec,
  };
}

/**
 * 删除对象
 */
export async function deleteStorageObject(key, env) {
  if (env.BUCKET) {
    await env.BUCKET.delete(key);
    return;
  }
}

/**
 * 写入空占位符对象（如文件夹）
 */
export async function putEmptyStorageObject(key, env) {
  if (env.BUCKET) {
    await env.BUCKET.put(key, new Uint8Array(0));
    return;
  }
}

/**
 * 复制对象（改名/移动时）
 */
export async function copyStorageObject(fromKey, toKey, env) {
  if (env.BUCKET) {
    const obj = await env.BUCKET.get(fromKey);
    if (!obj) throw new Error(`源对象不存在: ${fromKey}`);
    await env.BUCKET.put(toKey, obj.body, {
      httpMetadata: obj.httpMetadata,
      customMetadata: obj.customMetadata,
    });
    return;
  }
}

/**
 * 列出所有对象（支持 cursor 分页，排除 .preview/ 影子目录）
 */
export async function listStorageObjects(env, prefix = '') {
  if (!env.BUCKET) return [];
  const cleanPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
  const previewPrefix = cleanPrefix ? `${cleanPrefix}/.preview/` : '.preview/';
  const out = [];
  let cursor;
  do {
    const list = await env.BUCKET.list({
      prefix,
      ...(cursor ? { cursor } : {}),
    });
    for (const o of list.objects || []) {
      if (!o.key.startsWith(previewPrefix)) {
        out.push({
          key: o.key,
          size: o.size,
          lastModified: o.uploaded,
        });
      }
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return out;
}
