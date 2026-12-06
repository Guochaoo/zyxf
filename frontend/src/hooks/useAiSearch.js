import { useCallback, useEffect, useRef, useState } from 'react';
import { chatStream } from '../api.js';

/* ─────────────────────────────────────────────────────────
 * AI 搜索：搜索候选框顶部的一次性检索（统一走服务端 Workers AI）。
 * 状态机 idle → loading → done / error；只取检索结果（files 事件），
 * 正文增量不消费也不落地——卡片只展示命中条目（见 AiSearchCard）。
 * ───────────────────────────────────────────────────────── */

export function useAiSearch() {
  const [status, setStatus] = useState('idle');
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const abortRef = useRef(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  /** 回到入口态（关键词变了、用户清空搜索时调用）。 */
  const reset = useCallback(() => {
    stop();
    setStatus('idle');
    setItems(null);
    setError('');
  }, [stop]);

  // BUG-61：卸载时中止在途流，否则 SSE 继续消费、对已卸载组件 setState。
  useEffect(() => () => stop(), [stop]);

  const run = useCallback(
    async (query) => {
      const question = (query || '').trim();
      if (!question) return;
      stop();
      const abort = new AbortController();
      abortRef.current = abort;
      setStatus('loading');
      setItems(null);
      setError('');

      try {
        // 不接 onDelta：正文不展示，逐 token setState 也一并省掉。
        await chatStream([{ role: 'user', content: question }], {
          signal: abort.signal,
          onFiles: (files) => {
            // 中止后已 resolve 的回调仍会各触发一次，所以要判「这轮是否还有效」。
            if (abortRef.current === abort && !abort.signal.aborted) setItems(files);
          },
        });
        if (abortRef.current === abort) setStatus('done');
      } catch (err) {
        // 只有 abortRef 已被清空/换人（reset、发起了下一轮、卸载）才彻底丢弃。
        if (abortRef.current !== abort) return;
        // 关键词被改动引起的中止不算失败：状态已由 reset 接管，别再落一条错误。
        if (err.name !== 'AbortError') {
          setError(err.message);
          setStatus('error');
        }
      } finally {
        if (abortRef.current === abort) abortRef.current = null;
      }
    },
    [stop]
  );

  return { status, items, error, run, reset };
}
