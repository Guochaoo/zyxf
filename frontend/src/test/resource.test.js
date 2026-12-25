// data/resource.js 专属单测（IMPROVE-56 审计跟进：重构核心模块此前零覆盖，
// Dashboard 的旧竞态用例在数据层迁移后也已测不到守卫本体，守护卫的职责收拢到这里）。
// 覆盖：同 key 去重、迟到响应丢弃、换 key 中止在途请求、stale-while-revalidate、
// revalidateOnMount:false、cache:false、invalidateResource、错误与恢复、enabled:false。
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useResource,
  invalidateResource,
  seedResource,
  hydrateBootContents,
  __resetResourceStore,
} from '../data/resource.js';

beforeEach(() => {
  __resetResourceStore();
});

describe('useResource：请求去重与竞态', () => {
  test('同 key 并发挂载只发一次请求，订阅者共享同一份数据', async () => {
    const fetcher = vi.fn(() => Promise.resolve('A'));
    const a = renderHook(() => useResource('k', fetcher));
    const b = renderHook(() => useResource('k', fetcher));

    await waitFor(() => expect(a.result.current.data).toBe('A'));
    expect(b.result.current.data).toBe('A');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('同 key 被取代的旧响应不得覆盖新数据，且在途请求被中止', async () => {
    let resolveOld;
    const signals = [];
    const fetcher = vi.fn((_key, { signal }) => {
      signals.push(signal);
      if (signals.length === 1) return new Promise((res) => { resolveOld = res; });
      return Promise.resolve('new');
    });
    const { result } = renderHook(() => useResource('k', fetcher));
    await waitFor(() => expect(signals.length).toBe(1));

    act(() => { result.current.reload(); }); // force 取代旧请求
    await waitFor(() => expect(result.current.data).toBe('new'));

    // 迟到的旧响应：既不能写快照，其连接也应已被中止
    await act(async () => { resolveOld('stale'); });
    expect(result.current.data).toBe('new');
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
  });

  test('key 变化不中止旧请求——其结果落缓存，供返回导航即时呈现', async () => {
    // 设计语义：切 key 只是不再订阅旧请求，并不取消它——旧 key 的响应落缓存，
    // 返回导航才有「即时呈现」。真正的中止发生在同 key 请求被取代时（上一条用例）。
    const resolvers = [];
    const signals = [];
    const fetcher = vi.fn((_key, { signal }) => {
      signals.push(signal);
      return new Promise((res) => resolvers.push(res));
    });
    const { result, rerender } = renderHook(({ id }) => useResource(`item:${id}`, fetcher), {
      initialProps: { id: 1 },
    });
    await waitFor(() => expect(signals.length).toBe(1));

    rerender({ id: 2 });
    await waitFor(() => expect(signals.length).toBe(2));
    expect(signals[0].aborted).toBe(false);
    expect(result.current.data).toBeUndefined(); // 新 key 尚无数据，不得串旧数据

    // 旧请求落地后写入自己的缓存；切回同 key 即时呈现
    await act(async () => { resolvers[0]('old-data'); });
    rerender({ id: 1 });
    await waitFor(() => expect(result.current.data).toBe('old-data'));

    // 收尾：放掉第二个挂起请求，避免悬挂 promise
    await act(async () => { resolvers[1]('new-data'); });
  });
});

describe('useResource：缓存语义', () => {
  test('有缓存时重挂载即时呈现（不闪 loading），并后台静默刷新到新值', async () => {
    let n = 0;
    const fetcher = vi.fn(() => Promise.resolve(`v${++n}`));
    const first = renderHook(() => useResource('k', fetcher));
    await waitFor(() => expect(first.result.current.data).toBe('v1'));
    first.unmount();

    const second = renderHook(() => useResource('k', fetcher));
    // 缓存即时呈现：这一帧没有 loading（浏览返回不再闪转圈的行为基础）
    expect(second.result.current.data).toBe('v1');
    expect(second.result.current.loading).toBe(false);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(second.result.current.data).toBe('v2'));
  });

  test('revalidateOnMount:false 有缓存不重取（目录树语义：靠失效保鲜）', async () => {
    let n = 0;
    const fetcher = vi.fn(() => Promise.resolve(`v${++n}`));
    const first = renderHook(() => useResource('k', fetcher, { revalidateOnMount: false }));
    await waitFor(() => expect(first.result.current.data).toBe('v1'));
    first.unmount();

    const second = renderHook(() => useResource('k', fetcher, { revalidateOnMount: false }));
    expect(second.result.current.data).toBe('v1');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('cache:false 不落缓存：重挂载重新请求且不呈现旧数据（搜索语义）', async () => {
    let n = 0;
    const fetcher = vi.fn(() => Promise.resolve(`v${++n}`));
    const first = renderHook(() => useResource('k', fetcher, { cache: false }));
    await waitFor(() => expect(first.result.current.data).toBe('v1'));
    first.unmount();

    const second = renderHook(() => useResource('k', fetcher, { cache: false }));
    expect(second.result.current.data).toBeUndefined(); // 旧关键词的命中列表不得展示
    expect(second.result.current.loading).toBe(true);
    await waitFor(() => expect(second.result.current.data).toBe('v2'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('invalidateResource 清缓存并让挂载中的消费方立即重取', async () => {
    let n = 0;
    const fetcher = vi.fn(() => Promise.resolve(`v${++n}`));
    const { result } = renderHook(() => useResource('k', fetcher, { revalidateOnMount: false }));
    await waitFor(() => expect(result.current.data).toBe('v1'));

    act(() => { invalidateResource('k'); });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.data).toBe('v2'));
  });

  test('invalidateResource 后已卸载的 key 缓存清空，下次挂载重取', async () => {
    let n = 0;
    const fetcher = vi.fn(() => Promise.resolve(`v${++n}`));
    const first = renderHook(() => useResource('k', fetcher, { revalidateOnMount: false }));
    await waitFor(() => expect(first.result.current.data).toBe('v1'));
    first.unmount();

    act(() => { invalidateResource('k'); });
    const second = renderHook(() => useResource('k', fetcher, { revalidateOnMount: false }));
    expect(second.result.current.data).toBeUndefined();
    await waitFor(() => expect(second.result.current.data).toBe('v2'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('useResource：开关', () => {
  test('enabled:false 不发请求', () => {
    const fetcher = vi.fn(() => Promise.resolve('x'));
    const { result } = renderHook(() => useResource('k', fetcher, { enabled: false }));
    expect(result.current.data).toBeUndefined();
    expect(result.current.loading).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('useResource：错误与恢复', () => {
  test('失败写入 error 且 loading 复位，reload 可恢复', async () => {
    const fetcher = vi.fn()
      .mockImplementationOnce(() => Promise.reject(new Error('boom')))
      .mockImplementation(() => Promise.resolve('ok'));
    const { result } = renderHook(() => useResource('k', fetcher));

    await waitFor(() => expect(result.current.error?.message).toBe('boom'));
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeUndefined();

    act(() => { result.current.reload(); });
    await waitFor(() => expect(result.current.data).toBe('ok'));
    expect(result.current.error).toBeNull();
  });
});

describe('useResource：首屏 SSR 预热（#162）', () => {
  test('hydrateBootContents 预填缓存后，首次渲染直接拿到数据且仅做静默 revalidate', async () => {
    const el = document.createElement('script');
    el.id = 'boot-contents';
    el.type = 'application/json';
    el.textContent = JSON.stringify({
      key: 'contents:0:manual:asc',
      data: { folder: { id: 0, name: '根目录' }, folders: [{ id: 1, name: '高数' }], files: [] },
    });
    document.body.appendChild(el);

    expect(hydrateBootContents()).toBe(true);
    expect(document.getElementById('boot-contents')).toBeNull();

    let resolveRefresh;
    const fetcher = vi.fn(() => new Promise((r) => { resolveRefresh = r; }));
    const { result } = renderHook(() => useResource('contents:0:manual:asc', fetcher));

    // 首帧零等待拿到预热数据，不闪 loading
    expect(result.current.loading).toBe(false);
    expect(result.current.data.folders[0].name).toBe('高数');

    // 后台静默 revalidate 完成后平滑更新
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    resolveRefresh({ folder: { id: 0, name: '根目录' }, folders: [{ id: 1, name: '高数（新）' }], files: [] });
    await waitFor(() => expect(result.current.data.folders[0].name).toBe('高数（新）'));
  });

  test('seedResource 不覆盖已有运行期数据', () => {
    seedResource('contents:9:manual:asc', { total: 1 });
    seedResource('contents:9:manual:asc', { total: 99 });
    const fetcher = vi.fn(() => new Promise(() => {}));
    const { result } = renderHook(() => useResource('contents:9:manual:asc', fetcher, { revalidateOnMount: false }));
    expect(result.current.data).toEqual({ total: 1 });
  });
});
