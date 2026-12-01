import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import { resolveClientLlmConfig } from '../src/llm.js';

const VALID = { apiKey: 'k', model: 'm' };

describe('BUG-20: resolveClientLlmConfig SSRF hardening', () => {
  test('rejects non-https protocols', async () => {
    const http = await resolveClientLlmConfig({ ...VALID, baseUrl: 'http://llm.test/v1' });
    assert.equal(http, null);
    const ftp = await resolveClientLlmConfig({ ...VALID, baseUrl: 'ftp://llm.test' });
    assert.equal(ftp, null);
  });

  test('rejects loopback literal IPv4/IPv6', async () => {
    const v4 = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://127.0.0.1:8080/v1' });
    assert.equal(v4, null);
    const v6 = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://[::1]:8080/v1' });
    assert.equal(v6, null);
    const localhost = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://localhost/v1' });
    assert.equal(localhost, null);
  });

  test('rejects private RFC1918 ranges', async () => {
    for (const ip of ['10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1']) {
      const r = await resolveClientLlmConfig({ ...VALID, baseUrl: `https://${ip}/v1` });
      assert.equal(r, null, `${ip} should be rejected`);
    }
  });

  test('rejects link-local and cloud metadata addresses', async () => {
    const linkLocal = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://169.254.169.254/latest/meta-data' });
    assert.equal(linkLocal, null);
    const cgnat = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://100.64.0.1/v1' });
    assert.equal(cgnat, null);
  });

  test('rejects 0.0.0.0/8 and IPv4-mapped loopback', async () => {
    const zero = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://0.0.0.0/v1' });
    assert.equal(zero, null);
    const mapped = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://[::ffff:127.0.0.1]/v1' });
    assert.equal(mapped, null);
  });

  test('accepts a public https literal IP without DNS lookup', async () => {
    const ok = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://8.8.8.8/v1/' });
    assert.ok(ok);
    assert.equal(ok.baseUrl, 'https://8.8.8.8/v1');
  });

  // 审计修复：IPv6 分支原先只拦 ::1 / ::ffff:，整个内网地址族（fc00::/7 ULA、
  // fe80::/10 链路本地、ff00::/8 组播）都能绕过。阿里云内网元数据在 IPv6 下就是
  // fd00:0:0:0::1，恰在未拦截段内。
  test('rejects IPv6 private / link-local / multicast / site-local ranges', async () => {
    const cases = [
      'https://[fd00:0:0:0::1]/v1', // ULA（阿里云 IPv6 元数据）
      'https://[fc00::1]/v1', // ULA
      'https://[fe80::1]/v1', // 链路本地
      'https://[fec0::1]/v1', // 站点本地（已废弃）
      'https://[ff02::1]/v1', // 组播
      'https://[::]/v1', // 未指定
    ];
    for (const baseUrl of cases) {
      assert.equal(await resolveClientLlmConfig({ ...VALID, baseUrl }), null, `${baseUrl} 应被拒绝`);
    }
  });

  test('accepts a public global-unicast IPv6 literal', async () => {
    const ok = await resolveClientLlmConfig({ ...VALID, baseUrl: 'https://[2606:4700:4700::1111]/v1' });
    assert.ok(ok, '全局单播 2000::/3 应放行');
  });
});


describe('validated endpoint resolution', () => {
  test('DNS failure and empty results fail closed', async (t) => {
    const lookup = t.mock.method(dns.promises, 'lookup', async () => { throw new Error('test DNS failure'); });
    assert.equal(await resolveClientLlmConfig({...VALID, baseUrl:'https://fixture.example/v1'}), null);
    lookup.mock.mockImplementation(async () => []);
    assert.equal(await resolveClientLlmConfig({...VALID, baseUrl:'https://fixture.example/v1'}), null);
  });

  test('rejects mixed non-public DNS results and accepts public-only results', async (t) => {
    const lookup = t.mock.method(dns.promises, 'lookup', async () => [
      {address:'8.8.8.8',family:4},{address:'192.168.0.1',family:4},
    ]);
    assert.equal(await resolveClientLlmConfig({...VALID,baseUrl:'https://fixture.example/v1'}),null);
    lookup.mock.mockImplementation(async () => [{address:'8.8.8.8',family:4}]);
    assert.ok(await resolveClientLlmConfig({...VALID,baseUrl:'https://fixture.example/v1'}));
  });

  test('rejects unsupported URL components and special-purpose addresses', async () => {
    for (const baseUrl of [
      'https://8.8.8.8/v1?extra=1', 'https://8.8.8.8/v1#x',
      'https://user@8.8.8.8/v1', 'https://224.0.0.1/v1',
      'https://[2001:db8::1]/v1',
    ]) assert.equal(await resolveClientLlmConfig({...VALID,baseUrl}),null);
  });
});


test('rejects benchmarking and additional special-use CIDRs, including boundaries', async () => {
  for (const host of ['198.18.0.0','198.19.255.255','[2001:2::]','[2001:2:0:ffff:ffff:ffff:ffff:ffff]','192.0.0.1','192.88.99.1','[2002::1]','[3fff::1]','[3fff:fff:ffff:ffff:ffff:ffff:ffff:ffff]']) {
    assert.equal(await resolveClientLlmConfig({...VALID,baseUrl:'https://'+host+'/v1'}),null,host);
  }
  for (const host of ['198.17.255.255','198.20.0.0','[2001:4860::8888]','8.8.8.8']) {
    assert.ok(await resolveClientLlmConfig({...VALID,baseUrl:'https://'+host+'/v1'}),host);
  }
});
