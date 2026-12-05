#!/usr/bin/env node
import { AwsClient } from 'aws4fetch';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../../.env') });

const accountId = process.env.R2_ACCOUNT_ID;
const bucket = process.env.R2_BUCKET || 'zyxf';
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_ACCESS_KEY_SECRET;
const ossBase = process.env.OSS_PUBLIC_BASE || 'https://oss.zyxf.top';

if (!accountId || !accessKeyId || !secretAccessKey) {
  console.error('缺少 R2 凭证信息');
  process.exit(1);
}

const aws = new AwsClient({
  accessKeyId,
  secretAccessKey,
  service: 's3',
  region: 'auto',
});

const missingFiles = [
  'zyxf/自动控制原理/自动控制原理小助手 (1).pdf',
  'zyxf/通信电子线路/通信电子线路复习资料.pdf',
  'zyxf/信号与系统/信号与系统复习资料，红重点，绿理解，蓝不考.pdf',
  'zyxf/dsp/DSP数字信号处理复习资料简要版.pdf',
  'zyxf/dsp/DSP复习资料正式版.pdf',
];

console.log(`开始同步 ${missingFiles.length} 个缺失文件到 R2 桶 ${bucket}...`);

for (const key of missingFiles) {
  const downloadUrl = `${ossBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
  console.log(`[下载] ${downloadUrl}`);
  
  const res = await fetch(downloadUrl);
  if (!res.ok) {
    console.error(`下载失败 (${res.status}): ${key}`);
    continue;
  }

  const contentType = res.headers.get('content-type') || 'application/pdf';
  const data = await res.arrayBuffer();
  console.log(`[上传] 上传 ${key} (${data.byteLength} 字节) 到 R2...`);

  const uploadEndpoint = `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const putRes = await aws.fetch(uploadEndpoint, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
    },
    body: data,
  });

  if (!putRes.ok) {
    console.error(`上传到 R2 失败 (${putRes.status}):`, await putRes.text());
  } else {
    console.log(`[成功] 已同步到 R2: ${key}`);
  }
}

console.log('同步完成！');
