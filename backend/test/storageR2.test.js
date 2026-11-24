import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseListObjectsXml, encodeKey, presignPut } from '../src/storage/r2.js';

// R2 驱动是纯函数 + SigV4，不依赖真实桶，适合单测；真实往返见 docs/DEPLOY.md §2.2 的验证步骤。

test('parseListObjectsXml：取出 key/size，并正确解 XML 实体', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult>
  <IsTruncated>false</IsTruncated>
  <Contents><Key>zyxf/a&amp;b.pptx</Key><Size>123</Size></Contents>
  <Contents><Key>zyxf/中文 文件.pdf</Key><Size>456</Size></Contents>
</ListBucketResult>`;
  const r = parseListObjectsXml(xml);
  assert.equal(r.truncated, false);
  assert.equal(r.nextToken, null);
  assert.deepEqual(r.objects, [
    { key: 'zyxf/a&b.pptx', size: 123 },
    { key: 'zyxf/中文 文件.pdf', size: 456 },
  ]);
});

test('parseListObjectsXml：截断时返回 continuation token', () => {
  const xml = `<ListBucketResult><IsTruncated>true</IsTruncated>
  <Contents><Key>k1</Key><Size>1</Size></Contents>
  <NextContinuationToken>tok/abc+def=</NextContinuationToken></ListBucketResult>`;
  const r = parseListObjectsXml(xml);
  assert.equal(r.truncated, true);
  assert.equal(r.nextToken, 'tok/abc+def=');
  assert.equal(r.objects.length, 1);
});

test('encodeKey：保留 / 分隔，逐段编码', () => {
  assert.equal(encodeKey('a/b c/中文#1?.pptx'), 'a/b%20c/%E4%B8%AD%E6%96%87%231%3F.pptx');
});

test('presignPut：签发 PUT URL，有效期用自己的值而不是 aws4fetch 默认的 86400', async () => {
  process.env.R2_ACCOUNT_ID = 'acct123';
  process.env.R2_BUCKET = 'test';
  process.env.R2_ACCESS_KEY_ID = 'AKIAEXAMPLE';
  process.env.R2_ACCESS_KEY_SECRET = 'secret';
  const out = await presignPut('zyxf/DP.pptx', { expiresSec: 600 });
  assert.equal(out.method, 'PUT');
  assert.equal(out.key, 'zyxf/DP.pptx');
  const u = new URL(out.url);
  assert.equal(u.host, 'acct123.r2.cloudflarestorage.com');
  assert.equal(u.pathname, '/test/zyxf/DP.pptx');
  assert.equal(u.searchParams.get('X-Amz-Expires'), '600');
  assert.match(u.searchParams.get('X-Amz-Algorithm'), /^AWS4-HMAC-SHA256$/);
  assert.ok(u.searchParams.get('X-Amz-Signature'));
  // 凭证不能泄进 URL（只有 access key id 允许出现）
  assert.equal(u.searchParams.get('X-Amz-Credential').includes('secret'), false);
});
