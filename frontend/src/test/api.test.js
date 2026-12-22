import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import api, { chatStream, exchangeOAuthCode, startOAuthBind, unbindAuthIdentity, uploadFile } from '../api.js';
import { TOKEN_KEY, getToken, setToken } from '../ui.js';

const origFetch = global.fetch;
const origXHR = global.XMLHttpRequest;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  global.fetch = origFetch;
  global.XMLHttpRequest = origXHR;
});

function mockFetchJson({ ok = true, status = 200, data = {} } = {}) {
  const fn = vi.fn(async () => ({
    ok,
    status,
    headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => data,
  }));
  global.fetch = fn;
  return fn;
}

describe('api fetch wrapper', () => {
  test('attaches Bearer token when present', async () => {
    setToken('secret-token');
    const fetchMock = mockFetchJson({ data: { ok: true } });

    await api.get('/auth/me');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/me');
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
  });

  test('does not attach Authorization without a token', async () => {
    const fetchMock = mockFetchJson({ data: { ok: true } });

    await api.get('/folders/tree');

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });

  test('serializes non-null query params and skips null/undefined', async () => {
    const fetchMock = mockFetchJson({ data: { items: [] } });

    await api.get('/folders/0/contents', { params: { sort: 'name', order: 'asc', empty: null, undef: undefined } });

    const [url] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/folders/0/contents?sort=name&order=asc');
  });

  test('on 401 clears token, dispatches auth:expired, and throws error with response shape', async () => {
    setToken('expired');
    const onExpired = vi.fn();
    window.addEventListener('auth:expired', onExpired);
    mockFetchJson({ ok: false, status: 401, data: { error: '请先登录' } });

    try {
      await expect(api.get('/auth/me')).rejects.toMatchObject({
        message: '请先登录',
        response: { status: 401, data: { error: '请先登录' } },
      });
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
      expect(onExpired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('auth:expired', onExpired);
    }
  });

  test('non-401 errors keep token and reject with response shape', async () => {
    setToken('keep');
    mockFetchJson({ ok: false, status: 500, data: { error: '服务器错误' } });

    await expect(api.get('/stats')).rejects.toMatchObject({
      message: '服务器错误',
      response: { status: 500 },
    });
    expect(getToken()).toBe('keep');
  });
});

describe('oauth helpers', () => {
  test('exchangeOAuthCode posts auth_code to /auth/oauth/exchange', async () => {
    const fetchMock = mockFetchJson({
      data: { token: 't', user: { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW' } },
    });
    const data = await exchangeOAuthCode('code_abc');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/auth/oauth/exchange');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ auth_code: 'code_abc' });
    expect(data.user.id).toBe('usr_01JHR4V9X8M2N7P3Q5R6S8T9VW');
  });

  test('startOAuthBind and unbindAuthIdentity hit the expected endpoints', async () => {
    setToken('tok');
    const fetchMock = mockFetchJson({ data: { authorizeUrl: 'https://graph.qq.com/oauth2.0/authorize' } });
    const started = await startOAuthBind('qq');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/oauth/qq/bind-start');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(started.authorizeUrl).toContain('graph.qq.com');

    mockFetchJson({ data: { user: { id: 'usr_01', identities: [{ provider: 'github' }] } } });
    const unbound = await unbindAuthIdentity('qq');
    expect(unbound.user.identities[0].provider).toBe('github');
  });
});

describe('uploadFile (XHR)', () => {
  function installMockXHR({ status = 200, responseText = '{"id":42,"name":"a.pdf"}' } = {}) {
    const record = { headers: {}, sent: null, method: null, url: null };
    global.XMLHttpRequest = class MockXHR {
      constructor() {
        this.upload = {};
        this.status = status;
        this.responseText = responseText;
      }
      open(method, url) {
        record.method = method;
        record.url = url;
      }
      setRequestHeader(k, v) {
        record.headers[k] = v;
      }
      send(body) {
        record.sent = body;
        this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
        this.onload?.();
      }
    };
    return record;
  }

  test('streams file via PUT /files/upload with auth header and progress', async () => {
    setToken('upload-tok');
    const rec = installMockXHR();
    const onProgress = vi.fn();
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });

    const result = await uploadFile({ file, folderId: 1, onProgress });

    expect(rec.method).toBe('PUT');
    expect(rec.url).toBe('/api/files/upload?filename=a.pdf&folder_id=1&size=1');
    expect(rec.headers['Content-Type']).toBe('application/octet-stream');
    expect(rec.headers.Authorization).toBe('Bearer upload-tok');
    expect(rec.sent).toBe(file);
    expect(onProgress).toHaveBeenCalledWith(50);
    expect(result).toEqual({ id: 42, name: 'a.pdf' });
  });

  test('omits folder_id when uploading to root', async () => {
    const rec = installMockXHR({ responseText: '{"id":7}' });
    const file = new File(['abc'], 'note.txt', { type: 'text/plain' });

    await uploadFile({ file, folderId: null });
    expect(rec.url).toBe('/api/files/upload?filename=note.txt&size=3');
  });

  test('clears token and throws on 401 upload response', async () => {
    setToken('expired');
    installMockXHR({ status: 401, responseText: '{"error":"未授权"}' });
    const onExpired = vi.fn();
    window.addEventListener('auth:expired', onExpired);
    const file = new File(['x'], 'a.pdf');

    try {
      await expect(uploadFile({ file, folderId: 0 })).rejects.toMatchObject({
        message: '未授权',
        response: { status: 401 },
      });
      expect(getToken()).toBeNull();
      expect(onExpired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('auth:expired', onExpired);
    }
  });
});

describe('chatStream 的 401 处理', () => {
  test('清 token 并派发 auth:expired，且抛出后端文案', async () => {
    setToken('expired-token');
    const onExpired = vi.fn();
    window.addEventListener('auth:expired', onExpired);
    mockFetchJson({ ok: false, status: 401, data: { error: '请先登录' } });

    try {
      await expect(chatStream([{ role: 'user', content: 'hi' }])).rejects.toThrow('请先登录');
      expect(getToken()).toBeNull();
      expect(onExpired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('auth:expired', onExpired);
    }
  });
});

describe('chatStream 流式解析与异常断流处理', () => {
  function mockStream(chunks) {
    const bytes = new TextEncoder().encode(chunks.join(''));
    const stream = new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 3) {
          controller.enqueue(bytes.slice(i, i + 3));
        }
        controller.close();
      },
    });
    global.fetch = vi.fn(async () => ({ ok: true, body: stream }));
  }

  test('支持跨块多字节 UTF-8 拆分、CRLF 换行与 done 结束', async () => {
    mockStream([
      ': ping\r\ndata: {"type":"delta","text":"高数"}\r\n\r\n',
      'data: {"type":"files","files":[{"id":1}]}\n\ndata: {"type":"done"}\n\n',
    ]);
    const onDelta = vi.fn();
    const onFiles = vi.fn();
    await chatStream([], { onDelta, onFiles });
    expect(onDelta).toHaveBeenCalledWith('高数');
    expect(onFiles).toHaveBeenCalledWith([{ id: 1 }]);
  });

  test('流未收到 done 事件即结束时抛出错误而不是静默成功', async () => {
    mockStream(['data: {"type":"files","files":[]}\n\n']);
    await expect(chatStream([])).rejects.toThrow();
  });
});
