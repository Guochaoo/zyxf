import * as oss from './oss.js';
import * as r2 from './storage/r2.js';
import { ossPrefix } from './storagePath.js';

/**
 * 存储驱动门面。上层路由/服务只 import 这里，不直接碰具体云厂商。
 *
 * `STORAGE_DRIVER=oss`（默认）走阿里云 OSS；`STORAGE_DRIVER=r2` 走 Cloudflare R2。
 * 两个驱动对外语义保持一致，差异见各驱动的注释与 docs/DEPLOY.md §2.2。
 */

const DRIVER = (process.env.STORAGE_DRIVER || 'oss').trim().toLowerCase();
export const storageDriver = DRIVER === 'r2' ? 'r2' : 'oss';
export const isR2 = storageDriver === 'r2';

/** 下载 URL 前缀：OSS 是 ESA 下载域，R2 是 r2.dev 开发域或已绑定的自定义域名。 */
export function ossPublicBase() {
  const raw = isR2 ? process.env.R2_PUBLIC_BASE : process.env.OSS_PUBLIC_BASE;
  return (raw || '').trim().replace(/\/+$/, '');
}

/**
 * 库对象 URL：`<base>/<key>`。逐段编码、保留 `/`——key 里可能有中文、空格、`#`、`?`。
 * 没有任何「回退到签名直链」：漏配时宁可启动即失败（生产校验在 index.js）。
 */
export function fileUrl(key) {
  const base = ossPublicBase();
  if (!base) throw new Error(`${isR2 ? 'R2_PUBLIC_BASE' : 'OSS_PUBLIC_BASE'} 未配置，无法生成下载 URL`);
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * 前端直传目标。
 * - OSS：PostObject 策略（multipart POST 到 `host`）
 * - R2：presigned PUT（`method: 'PUT'`，前端直接 PUT 原始字节）
 * 前端按返回里的 `method` 分支，因此两套驱动可共存。
 */
export async function buildUploadTarget({ key, maxSizeBytes, expiresSec } = {}) {
  if (isR2) return r2.presignPut(key, { expiresSec });
  return oss.buildPostPolicy({ key, maxSizeBytes, expiresSec });
}

/** 列出 OSS_KEY_PREFIX 下的全部对象（含文件夹占位符）。 */
export async function listOssObjects() {
  const prefix = ossPrefix() ? `${ossPrefix()}/` : '';
  // 历史 IMM 预览件的影子副本永不入库，同步时跳过。
  const previewPrefix = `${prefix}.preview/`;
  const all = isR2 ? await r2.listObjects(prefix) : await oss.listOssObjects();
  return all.filter((o) => !o.key.startsWith(previewPrefix));
}

export async function deleteOssObjectIfExists(key) {
  if (isR2) return r2.deleteObject(key);
  return oss.deleteOssObjectIfExists(key);
}

export async function putEmptyOssObject(key) {
  if (isR2) return r2.putEmptyObject(key);
  return oss.putEmptyOssObject(key);
}

export async function copyOssObject(fromKey, toKey) {
  if (isR2) return r2.copyObject(fromKey, toKey);
  return oss.copyOssObject(fromKey, toKey);
}
