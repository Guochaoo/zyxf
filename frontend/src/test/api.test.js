import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('axios', () => {
  const reqHandlers = [];
  const resHandlers = [];
  const instance = {
    interceptors: {
      request: { use: (fn) => reqHandlers.push(fn) },
      response: { use: (fn, errFn) => resHandlers.push({ ok: fn, err: errFn }) },
    },
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  };
  return {
    default: {
      create: () => instance,
      post: vi.fn(), // used by uploadFile for the direct-to-OSS POST
      __instance: instance,
      __reqHandlers: reqHandlers,
      __resHandlers: resHandlers,
    },
  };
});

// Imported after axios is mocked (vi.mock is hoisted above these).
import axios from 'axios';
import { login, uploadFile } from '../api.js';
import { TOKEN_KEY } from '../ui.js';

const instance = axios.__instance;
const reqHandlers = axios.__reqHandlers;
const resHandlers = axios.__resHandlers;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('request interceptor', () => {
  test('attaches Bearer token when present', () => {
    localStorage.setItem(TOKEN_KEY, 'secret-token');
    const config = { headers: {} };
    reqHandlers[0](config);
    expect(config.headers.Authorization).toBe('Bearer secret-token');
  });

  test('does nothing without a token', () => {
    const config = { headers: {} };
    reqHandlers[0](config);
    expect(config.headers.Authorization).toBeUndefined();
  });
});

describe('response interceptor', () => {
  test('on 401 clears the token and notifies the app', async () => {
    localStorage.setItem(TOKEN_KEY, 'expired');
    const dispatched = [];
    window.addEventListener('auth:expired', () => dispatched.push(1));

    const { err: errFn } = resHandlers[0];
    await errFn({ response: { status: 401 } }).catch(() => {});

    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(dispatched).toHaveLength(1);
  });

  test('non-401 errors keep the token and reject', async () => {
    localStorage.setItem(TOKEN_KEY, 'keep');
    const { err: errFn } = resHandlers[0];
    await expect(errFn({ response: { status: 500 } })).rejects.toMatchObject({
      response: { status: 500 },
    });
    expect(localStorage.getItem(TOKEN_KEY)).toBe('keep');
  });
});

describe('login', () => {
  test('posts credentials to /auth/login', async () => {
    instance.post.mockResolvedValue({ data: { token: 't', user: { id: 1 } } });
    const data = await login('admin', 'pw');
    expect(instance.post).toHaveBeenCalledWith('/auth/login', { username: 'admin', password: 'pw' });
    expect(data.user.id).toBe(1);
  });
});

describe('uploadFile', () => {
  test('gets a policy, uploads to OSS, then registers metadata', async () => {
    const policy = {
      key: 'zyxf-test/a.pdf',
      policy: 'base64',
      OSSAccessKeyId: 'ak',
      signature: 'sig',
      success_action_status: '200',
      host: 'https://oss.test',
    };
    instance.post.mockResolvedValueOnce({ data: policy }).mockResolvedValueOnce({ data: { id: 42 } });
    axios.post.mockResolvedValue({});

    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
    const result = await uploadFile({ file, folderId: 1 });

    expect(instance.post).toHaveBeenNthCalledWith(1, '/files/upload-url', {
      filename: 'a.pdf',
      folder_id: 1,
    }, expect.objectContaining({timeout:30000}));
    expect(axios.post).toHaveBeenCalledWith('https://oss.test', expect.any(FormData), expect.anything());
    // 不上报 mime_type：服务端按扩展名派生为权威值（BUG-26）。
    expect(instance.post).toHaveBeenNthCalledWith(2, '/files', {
      name: 'a.pdf',
      oss_key: 'zyxf-test/a.pdf',
      size: 1,
      folder_id: 1,
    }, expect.objectContaining({timeout:30000}));
    expect(result).toEqual({ id: 42 });
  });

  test('cleans up the orphaned object when registration fails', async () => {
    const policy = {
      key: 'zyxf-test/a.pdf',
      policy: 'p',
      OSSAccessKeyId: 'a',
      signature: 's',
      success_action_status: '200',
      host: 'https://oss.test',
    };
    instance.post.mockResolvedValueOnce({ data: policy }).mockRejectedValueOnce(Object.assign(new Error('boom'), {response:{status:400}}));
    axios.post.mockResolvedValue({});

    await expect(uploadFile({ file: new File(['x'], 'a.pdf'), folderId: null })).rejects.toThrow('boom');
    expect(instance.post).toHaveBeenCalledWith('/files/cleanup-upload', { oss_key: 'zyxf-test/a.pdf' }, expect.objectContaining({timeout:30000}));
  });
});

// chatStream 走原生 fetch，不经过 axios 拦截器——401 必须自己走同一套处理，
// 否则 token 过期后聊天一直失败，而界面仍显示已登录。
describe('chatStream 的 401 处理', () => {
  test('清 token 并派发 auth:expired，且抛出后端文案', async () => {
    const { chatStream } = await import('../api.js');
    const { setToken, getToken } = await import('../ui.js');
    setToken('expired-token');
    const onExpired = vi.fn();
    window.addEventListener('auth:expired', onExpired);
    const prevFetch = global.fetch;
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ error: '请先登录' }),
    }));

    try {
      await expect(chatStream([{ role: 'user', content: 'hi' }])).rejects.toThrow('请先登录');
      expect(getToken()).toBeNull();
      expect(onExpired).toHaveBeenCalledTimes(1);
    } finally {
      global.fetch = prevFetch;
      window.removeEventListener('auth:expired', onExpired);
    }
  });
});


test('uncertain registration failure does not delete a possibly registered object', async () => {
  instance.post.mockResolvedValueOnce({data:{key:'zyxf-test/a.pdf',host:'https://oss.test'}}).mockRejectedValueOnce(new Error('timeout'));
  axios.post.mockResolvedValueOnce({});
  await expect(uploadFile({file:new File(['x'],'a.pdf')})).rejects.toMatchObject({uploadUncertain:true});
  expect(instance.post.mock.calls.some(c=>c[0]==='/files/cleanup-upload')).toBe(false);
});
test('cancelled OSS upload stops before registration and reports unknown outcome', async () => {
  const c=new AbortController();
  instance.post.mockResolvedValueOnce({data:{key:'zyxf-test/a.pdf',host:'https://oss.test'}});
  axios.post.mockImplementationOnce((_url,_form,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true})));
  const p=uploadFile({file:new File(['x'],'a.pdf'),signal:c.signal});
  await Promise.resolve(); await Promise.resolve();
  c.abort();
  await expect(p).rejects.toMatchObject({uploadUncertain:true});
  expect(instance.post.mock.calls.map(c=>c[0])).toEqual(['/files/upload-url']);
});


test('explicit OSS rejection preserves the original error for retry', async () => {
  const rejection=Object.assign(new Error('Signature expired'),{response:{status:403}});
  instance.post.mockResolvedValueOnce({data:{key:'zyxf-test/a.pdf',host:'https://oss.test'}});
  axios.post.mockRejectedValueOnce(rejection);
  await expect(uploadFile({file:new File(['x'],'a.pdf')})).rejects.toBe(rejection);
  expect(rejection.uploadUncertain).toBeUndefined();
  expect(instance.post.mock.calls.map(c=>c[0])).toEqual(['/files/upload-url']);
});
test.each([503,408,undefined])('ambiguous OSS failure (%s) remains uncertain', async status => {
  const error=Object.assign(new Error('upstream failure'),status?{response:{status}}:{});
  instance.post.mockResolvedValueOnce({data:{key:'zyxf-test/a.pdf',host:'https://oss.test'}});
  axios.post.mockRejectedValueOnce(error);
  await expect(uploadFile({file:new File(['x'],'a.pdf')})).rejects.toMatchObject({uploadUncertain:true});
  expect(instance.post.mock.calls.map(c=>c[0])).toEqual(['/files/upload-url']);
});
