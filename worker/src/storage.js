/**
 * Cloudflare R2 存储封装（全部通过 Worker 原生 env.BUCKET 绑定访问，无需 S3 API 密钥）。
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
 * 计算文件对应的 .preview/ 影子 PDF 对象键（保留原后缀再拼 .pdf，避免同目录同名 .doc/.ppt 冲突）
 */
export function buildPreviewKey(ossKey, prefix = 'zyxf/') {
  const cleanPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
  const key = String(ossKey || '');
  const rel = cleanPrefix && key.startsWith(`${cleanPrefix}/`)
    ? key.slice(cleanPrefix.length + 1)
    : key.replace(/^\/+/, '');
  if (!rel) return '';
  return cleanPrefix ? `${cleanPrefix}/.preview/${rel}.pdf` : `.preview/${rel}.pdf`;
}

/**
 * 通过 Worker 原生 R2 绑定流式写入对象
 */
export async function putStorageObject(key, body, env, { contentType } = {}) {
  if (!env.BUCKET) {
    const err = new Error('未绑定 R2 存储桶');
    err.status = 503;
    throw err;
  }
  const payload = body ?? new Uint8Array(0);
  const options = contentType ? { httpMetadata: { contentType } } : undefined;
  return await env.BUCKET.put(key, payload, options);
}

/**
 * 删除对象
 */
export async function deleteStorageObject(key, env) {
  if (env.BUCKET) {
    await env.BUCKET.delete(key);
  }
}

/**
 * 写入空占位符对象（如文件夹）
 */
export async function putEmptyStorageObject(key, env) {
  if (env.BUCKET) {
    await env.BUCKET.put(key, new Uint8Array(0));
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
  }
}

/**
 * 单次分页遍历同时收集正常对象与 .preview/ 影子 PDF 映射（减少一半 R2 Class A list 调用）
 */
export async function listStorageAndPreviews(env, prefix = '') {
  if (!env.BUCKET) return { objects: [], previews: new Map() };
  const cleanPrefix = (prefix || '').replace(/^\/+|\/+$/g, '');
  const previewPrefix = cleanPrefix ? `${cleanPrefix}/.preview/` : '.preview/';
  const objects = [];
  const previews = new Map();
  let cursor;
  do {
    const list = await env.BUCKET.list({
      prefix,
      ...(cursor ? { cursor } : {}),
    });
    for (const o of list.objects || []) {
      if (o.key.startsWith(previewPrefix)) {
        if (o.key.endsWith('.pdf')) {
          const origRel = o.key.slice(previewPrefix.length, -4);
          if (origRel) {
            const origKey = cleanPrefix ? `${cleanPrefix}/${origRel}` : origRel;
            previews.set(origKey, o.key);
          }
        }
      } else {
        objects.push({
          key: o.key,
          size: o.size,
          lastModified: o.uploaded,
        });
      }
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return { objects, previews };
}

/**
 * 列出所有对象（支持 cursor 分页，排除 .preview/ 影子目录）
 */
export async function listStorageObjects(env, prefix = '') {
  const { objects } = await listStorageAndPreviews(env, prefix);
  return objects;
}
