import { AwsClient } from 'aws4fetch';

/**
 * 存储门面：同时支持 Cloudflare R2 与 阿里云 OSS。
 */

export function isR2Driver(env) {
  const driver = (env.STORAGE_DRIVER || 'r2').trim().toLowerCase();
  return driver === 'r2';
}

export function getPublicBase(env) {
  const isR2 = isR2Driver(env);
  const raw = isR2 ? env.R2_PUBLIC_BASE : env.OSS_PUBLIC_BASE;
  return (raw || '').trim().replace(/\/+$/, '');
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
 * 生成直传目标
 * - R2: 返回 presigned PUT（通过 aws4fetch 或 R2 凭证）
 * - OSS: 计算 PostObject policy 表单
 */
export async function buildUploadTarget(key, env, { expiresSec = 900 } = {}) {
  const isR2 = isR2Driver(env);

  if (isR2) {
    const accountId = env.R2_ACCOUNT_ID;
    const accessKeyId = env.R2_ACCESS_KEY_ID;
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY || env.R2_ACCESS_KEY_SECRET;
    const bucket = env.R2_BUCKET || 'zyxf';

    if (!accountId || !accessKeyId || !secretAccessKey) {
      // 如果未配置 R2 S3 凭据，尝试通过公共下载域预填
      const publicBase = getPublicBase(env);
      return {
        method: 'PUT',
        url: `${publicBase}/${encodeURIComponent(key)}`,
        key,
      };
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
    const signed = await aws.sign(new Request(url.toString(), { method: 'PUT' }), {
      aws: { signQuery: true, datetime: new Date().toISOString() },
    });

    return {
      method: 'PUT',
      url: signed.url,
      key,
      expiresSec,
    };
  }

  // 阿里云 OSS PostObject 签名
  return buildOssPostPolicy(key, env, { expiresSec });
}

async function buildOssPostPolicy(key, env, { expiresSec = 900, maxSizeBytes = 200 * 1024 * 1024 } = {}) {
  const accessKeyId = env.OSS_ACCESS_KEY_ID || '';
  const accessKeySecret = env.OSS_ACCESS_KEY_SECRET || '';
  const bucket = env.OSS_BUCKET || '';
  const region = env.OSS_REGION || 'oss-cn-beijing';

  const host = env.OSS_ENDPOINT || `https://${bucket}.${region}.aliyuncs.com`;
  const expiration = new Date(Date.now() + expiresSec * 1000).toISOString();

  const policyObj = {
    expiration,
    conditions: [
      { key },
      { bucket },
      ['content-length-range', 0, maxSizeBytes],
      ['eq', '$success_action_status', '200'],
    ],
  };

  const policyBase64 = btoa(JSON.stringify(policyObj));

  // HMAC-SHA1 签名
  const enc = new TextEncoder();
  const keyObj = await crypto.subtle.importKey(
    'raw',
    enc.encode(accessKeySecret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', keyObj, enc.encode(policyBase64));
  let binarySig = '';
  const bytes = new Uint8Array(sigBytes);
  for (let i = 0; i < bytes.byteLength; i++) {
    binarySig += String.fromCharCode(bytes[i]);
  }
  const signature = btoa(binarySig);

  return {
    method: 'POST',
    host,
    key,
    policy: policyBase64,
    OSSAccessKeyId: accessKeyId,
    signature,
    success_action_status: '200',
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
