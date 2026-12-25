import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Folder, Loader2, Search, X } from 'lucide-react';
import { getFileUrl, search as searchApi } from '../api.js';
import { downloadAndAlert, errMsg } from '../utils.js';
import FileIcon from './FileIcon.jsx';
import AiSearchCard from './AiSearchCard.jsx';
import { openFolderOrFile } from '../ui.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import { useAiSearch } from '../hooks/useAiSearch.js';
import { useResource } from '../data/resource.js';
import { SEARCH_DEBOUNCE_MS } from '../constants/interaction.js';

export default function SearchBar({ className = '' }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  // 输入即时更新 q（驱动输入框与清除按钮）；请求键用防抖后的 debouncedQ。
  const [debouncedQ, setDebouncedQ] = useState('');
  const [open, setOpen] = useState(false);
  const [dropdownRect, setDropdownRect] = useState(null);
  const popupId = useId();
  const inputRef = useRef(null);
  const wrapRef = useRef(null);
  const dropdownRef = useRef(null);
  const timerRef = useRef(null);
  const navigate = useNavigate();
  const ai = useAiSearch();
  const aiReset = ai.reset;

  // IMPROVE-54：请求去重/取消下沉到 data/resource.js。cache:false 是刻意的——
  // 旧关键词的命中列表绝不能展示给新关键词（原先的 P1 修复）；同时仅在候选框展开且
  // 防抖词与当前输入一致时发起请求，避免关闭或清空后迟到响应重新弹出候选框。
  const { data: results, error: searchError, loading, reload } = useResource(
    `search:${debouncedQ}`,
    (_key, { signal }) => searchApi(debouncedQ, { signal }),
    { enabled: open && q === debouncedQ && debouncedQ.trim().length > 0, cache: false }
  );
  const err = searchError ? errMsg(searchError, t('search.failed')) : '';
  const hasQuery = q.trim().length > 0;

  const onChange = (e) => {
    const v = e.target.value;
    setQ(v);
    // 有输入就展开候选框（AI 入口不依赖本地搜索结果，不必等请求回来），清空即收起。
    setOpen(Boolean(v.trim()));
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedQ(v), SEARCH_DEBOUNCE_MS);
  };

  const clear = () => {
    clearTimeout(timerRef.current);
    setQ('');
    setDebouncedQ('');
    setOpen(false);
    inputRef.current?.focus();
  };

  // Clear any pending debounce timer on unmount so a late fire can't setState
  // after the component is gone (and to avoid a stray request from the old q).
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // 关键词一变，上一轮的 AI 结果就作废（它属于旧关键词）——回到入口态。
  // aiReset 是稳定的 useCallback，别依赖整个 ai 对象（每次渲染都是新引用）。
  useEffect(() => {
    aiReset();
  }, [q, aiReset]);

  useEffect(() => {
    const onKey = (e) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        inputRef.current?.getClientRects().length &&
        !document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open || !wrapRef.current) return undefined;
    const update = () => {
      const rect = wrapRef.current.getBoundingClientRect();
      // 位置没变就不 setState：scroll 是 capture 监听（任何容器滚动都触发），
      // 逐帧新对象会让整个下拉（含全部结果行）无意义重渲染。
      setDropdownRect((prev) => {
        const top = rect.bottom + 8;
        if (prev && prev.top === top && prev.left === rect.left && prev.width === rect.width) {
          return prev;
        }
        return { top, left: rect.left, width: rect.width };
      });
    };
    // rAF 合并同一帧内的多次 scroll 事件（IMPROVE-52）。
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };
    update();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [open]);

  useClickOutside(open, () => setOpen(false), wrapRef, dropdownRef);

  // 搜索结果含独立下载按钮与 AI 操作，保留原生按钮与 Tab 顺序，方向键只在主要结果间移动焦点。
  const resultButtons = () =>
    Array.from(dropdownRef.current?.querySelectorAll('[data-search-result]') || []);

  const onSearchKey = (e) => {
    if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (!hasQuery || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
    const buttons = resultButtons();
    if (!buttons.length) {
      if (e.key !== 'Enter') setOpen(true);
      return;
    }
    e.preventDefault();
    if (e.key === 'Enter') buttons[0].click();
    else buttons[e.key === 'ArrowDown' ? 0 : buttons.length - 1].focus();
  };

  const onPopupKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      inputRef.current?.focus();
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const buttons = resultButtons();
    const index = buttons.indexOf(document.activeElement);
    if (index === -1) return;
    e.preventDefault();
    const next = index + (e.key === 'ArrowDown' ? 1 : -1);
    if (next < 0) inputRef.current?.focus();
    else buttons[Math.min(next, buttons.length - 1)]?.focus();
  };

  const handleResult = (item) => {
    clearTimeout(timerRef.current);
    setOpen(false);
    setQ('');
    setDebouncedQ('');
    openFolderOrFile(item, navigate);
  };

  const total = results ? (results.folders?.length || 0) + (results.files?.length || 0) : 0;

  const handleDownload = async (e, file) => {
    e.preventDefault();
    e.stopPropagation();
    await downloadAndAlert(file, getFileUrl);
  };

  const maxW = className.includes('max-w-') ? '' : 'max-w-[520px]';

  // 候选栏占浏览器高度的 70%（原为固定 max-h-80 = 320px，高屏上浪费空间）。
  // 取「上限」而非固定高度：命中少时面板仍紧贴结果自适应（DESIGN.md §2 无底部空白），
  // 命中多时才涨到 70vh 后滚动。再嵌一层 min() 兜底——输入框下方剩余高度不足 70vh 时
  // （矮窗口 / 手机横屏）不能让面板溢出视口底部，即原来 `calc(100vh - top - 16px)` 的语义。
  // 选择器名必须是 max-height：.rb-search-dropdown 带 `height: auto !important`，
  // 写成固定 height 会被它压掉。
  const dropdownMaxHeight = dropdownRect
    ? `min(70vh, ${Math.max(window.innerHeight - dropdownRect.top - 16, 0)}px)`
    : undefined;

  return (
    <div ref={wrapRef} className={`relative z-sticky w-full ${maxW} ${className}`.trim()}>
      <div className="rb-search-pill relative">
        <Search className="absolute left-[15px] top-1/2 w-4 h-4 -translate-y-1/2 text-ink-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={q}
          onChange={onChange}
          onKeyDown={onSearchKey}
          aria-label={t('search.placeholder')}
          aria-expanded={Boolean(open && hasQuery && dropdownRect)}
          aria-controls={open && hasQuery && dropdownRect ? popupId : undefined}
          onFocus={() => hasQuery && setOpen(true)}
          placeholder={t('search.placeholder')}
          className="w-full h-[34px] rounded-full border-0 bg-transparent py-0 pl-11 pr-10 text-sm text-ink placeholder:text-ink-3 outline-hidden focus:outline-hidden focus:ring-0"
        />
        {q && (
          <button
            type="button"
            onClick={clear}
            aria-label={loading ? t('search.loadingAria') : t('search.clear')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <X className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {open && hasQuery && dropdownRect && createPortal(
        <div
          id={popupId}
          ref={dropdownRef}
          role="region"
          aria-label={t('search.placeholder')}
          onKeyDown={onPopupKey}
          className="rb-search-dropdown app-theme fixed z-popover flex flex-col overflow-hidden min-h-0"
          style={{
            top: dropdownRect.top,
            left: dropdownRect.left,
            width: dropdownRect.width,
            maxHeight: dropdownMaxHeight,
            backdropFilter: 'blur(var(--blur-popover)) saturate(180%)',
            WebkitBackdropFilter: 'blur(var(--blur-popover)) saturate(180%)',
          }}
        >
          {/* AI 搜索卡常驻顶部（有输入就在），本地命中在它下方；两者同处一个
              滚动区，候选很多时一起滚。
              ⚠️ 四周内边距必须给够（尤其 pb）：卡片的泛光层是 inset:-2px 的外溢
              元素，底边不给够会让滚动容器多出 2px 可滚动区——凭空冒出滚动条、整行
              被压窄一个滚动条宽度（实测 10px）。左右 8px 同理，给泛光留外溢空间。 */}
          <div className="min-h-0 flex-1 overflow-y-auto rb-side-scroll">
            <div className="px-2 pt-2 pb-2">
              <AiSearchCard
                query={q}
                ai={ai}
                onOpenItem={handleResult}
              />
            </div>
            {err ? (
              <div className="flex items-center justify-between gap-3 px-4 py-4 text-sm">
                <span className="text-red">{err}</span>
                <button
                  type="button"
                  onClick={reload}
                  className="shrink-0 rounded-full bg-field px-3 py-1 text-xs text-ink-2 hover:bg-hover"
                >
                  {t('search.retry')}
                </button>
              </div>
            ) : total === 0 ? (
              // 请求在途时先不落「无匹配结果」——防抖 + 往返期间那句话会闪一下。
              loading ? null : (
                <div className="px-4 py-6 text-center text-sm text-ink-2">
                  {t('search.noResult')}
                </div>
              )
            ) : (
              <>
                {results.folders.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-xs text-ink-2 font-medium">{t('search.folders')}</div>
                    {results.folders.map((f) => (
                      <button
                        key={`d-${f.id}`}
                        type="button"
                        data-search-result
                        onClick={() => handleResult(f)}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-hover transition-colors"
                      >
                        <Folder className="w-4 h-4 text-amber-400 shrink-0" strokeWidth={1.75} />
                        <span className="text-sm text-ink truncate">{f.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                {results.files.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-xs text-ink-2 font-medium">{t('search.files')}</div>
                    {results.files.map((f) => (
                      <div
                        key={`f-${f.id}`}
                        className="flex w-full items-center gap-1 hover:bg-hover transition-colors"
                      >
                        <button
                          type="button"
                          data-search-result
                          onClick={() => handleResult(f)}
                          className="min-w-0 flex flex-1 items-center gap-3 py-2.5 pl-4 pr-1 text-left"
                        >
                          <FileIcon type="file" ext={f.ext} className="w-4 h-4 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm text-ink truncate">{f.name}</span>
                            {f.folder_path && (
                              <span className="block text-xs text-ink-3 truncate">{f.folder_path}</span>
                            )}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDownload(e, f)}
                          className="mr-2 flex w-8 h-8 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-hover-strong hover:text-ink"
                          title={t('common.download')}
                          aria-label={t('search.download', { name: f.name })}
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
