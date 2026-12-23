import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, ExternalLink, Folder, Loader2, RotateCw, Sparkles } from 'lucide-react';
import FileIcon from './FileIcon.jsx';

const FORKLEARN_SEARCH_URL = 'https://forklearn.ythqwq.xyz/?from=zyxf-ai';

/* ─────────────────────────────────────────────────────────
 * AI 搜索卡（搜索候选框顶部，DESIGN.md §4）
 * 三个形态：入口 → 查找中（彩虹流光泛光）→ 结果卡。
 * 结果卡只给「一句固定说明 + 命中条目」：LLM 的正文（markdown）不渲染。
 * 纯展示：请求状态由 useAiSearch 持有，这里只按 status 换形态。
 * ───────────────────────────────────────────────────────── */

// AI 图标：RiSearchAiLine（放大镜 + 星芒），透明底、图标自身走渐变填充。
// 渐变要在文档里有个 <defs> 才解析得出来，所以随图标渲染一段 0×0 的 svg；
// id 按实例唯一（移动端 / 桌面端两个 SearchBar 可能同时挂载），React 的 useId
// 带冒号，塞进 CSS 的 url() 前先洗掉。
function AiIcon() {
  const gid = `rb-ai-grad-${useId().replace(/:/g, '')}`;
  return (
    <>
      <svg aria-hidden="true" className="absolute h-0 w-0 overflow-hidden">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: 'var(--rb-ai-c1)' }} />
            <stop offset="45%" style={{ stopColor: 'var(--rb-ai-c3)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--rb-ai-c6)' }} />
          </linearGradient>
        </defs>
      </svg>
      <span className="rb-ai-icon" aria-hidden="true">
        {/* 内联原 RiSearchAiLine 单路径 SVG（保留像素级一致，同时省去整个 react-icons 依赖）。
            末尾那支颜色是兜底：渐变引用万一解析不到，图标仍以品牌紫渲染而不是消失。 */}
        <svg viewBox="0 0 24 24" style={{ fill: `url(#${gid}) var(--rb-ai-c1)` }}>
          <path d="M11 1.99964C11.2639 1.99964 11.525 2.01348 11.7832 2.03578C11.4424 2.63427 11.202 3.29716 11.084 4.0016C11.056 4.00127 11.028 3.99965 11 3.99965C7.13263 3.99965 4.00021 7.13233 4 10.9997C4 14.8672 7.1325 17.9997 11 17.9997C12.8956 17.9997 14.6148 17.2468 15.875 16.0241L16.0244 15.8747C17.247 14.6145 18 12.8951 18 10.9997C18 10.9714 17.9974 10.9429 17.9971 10.9147C18.7018 10.7968 19.3642 10.5563 19.9629 10.2155C19.9852 10.4739 20 10.7355 20 10.9997C20 13.1235 19.2632 15.077 18.0312 16.6169L22.3135 20.8991L20.8994 22.3132L16.6172 18.0309C15.0773 19.263 13.124 19.9997 11 19.9997C6.032 19.9997 2 15.9677 2 10.9997C2.00021 6.03182 6.03213 1.99964 11 1.99964ZM16.5293 1.31898C16.7059 0.893192 17.2942 0.89318 17.4707 1.31898L17.7236 1.93031C18.1556 2.9731 18.9616 3.80582 19.9746 4.25648L20.6924 4.57582C21.1026 4.75864 21.1026 5.35584 20.6924 5.53871L19.9326 5.8766C18.9449 6.31588 18.1534 7.11911 17.7139 8.12758L17.4668 8.69302C17.2864 9.10715 16.7137 9.10715 16.5332 8.69302L16.2871 8.12758C15.8476 7.11895 15.0552 6.31593 14.0674 5.8766L13.3076 5.53871C12.8974 5.35585 12.8974 4.75863 13.3076 4.57582L14.0254 4.25648C15.0385 3.80582 15.8445 2.97312 16.2764 1.93031L16.5293 1.31898Z" />
        </svg>
      </span>
    </>
  );
}

function ItemRow({ item, onOpen }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full items-center gap-2.5 rounded-control bg-inset px-2.5 py-2 text-left transition-colors duration-normal hover:bg-hover"
    >
      {item.type === 'folder' ? (
        <Folder className="h-4 w-4 shrink-0 text-amber-400" strokeWidth={1.75} />
      ) : (
        <FileIcon type="file" ext={item.ext} className="h-4 w-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui leading-[1.35]">{item.name}</span>
        {item.folder_path && (
          <span className="rb-ai-card__sub block truncate text-caption leading-[1.4]">
            {item.folder_path}
          </span>
        )}
      </span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-35" />
    </button>
  );
}

export default function AiSearchCard({ query, ai, onOpenItem }) {
  const { t } = useTranslation();
  const { status, items, error, run } = ai;
  const q = (query || '').trim();

  // 入口态：与结果卡**共用同一层几何**——外层同样是 .rb-ai-card（只把渐变环与
  // 内层底色藏起来），内层是按钮，内边距与卡片头部逐项一致。这样点击前后内容
  // 一动不动（只有环浮现、右侧 chevron 换成转圈），内层圆角也恒为 12 − 1.5 = 10.5px。
  if (status === 'idle') {
    return (
      <div className="rb-ai-card rb-ai-card--idle">
        <button
          type="button"
          disabled={!q}
          onClick={() => run(q)}
          className="rb-ai-card__inner flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors duration-200 disabled:cursor-default"
        >
          <AiIcon />
          <span className="min-w-0 flex-1 truncate text-ui">
            {t('aiSearch.entry')}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 opacity-35" />
        </button>
      </div>
    );
  }

  const loading = status === 'loading';
  const failed = status === 'error';
  const hits = failed ? null : items;

  return (
    <div className="rb-ai-card">
      {/* 泛光只在查找中出现（内层卡片盖住中央，只留一圈外溢的流光）。 */}
      {loading && <span className="rb-ai-card__halo" aria-hidden="true" />}
      <div className="rb-ai-card__inner">
        {/* 头部行的内边距必须与入口态按钮逐项相同（px-3 py-2.5），否则点击后
            内容会位移几个像素——两处一起改。 */}
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          <AiIcon />
          <span className="min-w-0 flex-1 truncate text-ui font-medium" aria-live="polite">
            {loading ? t('aiSearch.searching') : t('aiSearch.title')}
          </span>
          {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin opacity-45" />}
        </div>

        {/* LLM 的正文不渲染：它本来是 markdown，剥掉引用后仍会与下方清单重复，
            还会把 ** 之类的记号露给用户。命中资料由下面的条目行承担，说明行固定。 */}
        {hits?.length > 0 && (
          <>
            <p className="rb-ai-card__sub px-3 pb-2 text-[12.5px]">{t('aiSearch.describe')}</p>
            <div className="flex flex-col gap-1 px-2 pb-2">
              {hits.map((item) => (
                <ItemRow key={`${item.type}-${item.id}`} item={item} onOpen={onOpenItem} />
              ))}
            </div>
            <div className="border-t border-line px-3 py-2">
              <a
                href={FORKLEARN_SEARCH_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 text-caption text-ink-3 transition-colors hover:text-ink"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-green-text" />
                  <span className="truncate">{t('aiSearch.forklearnTip')}</span>
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
              </a>
            </div>
          </>
        )}

        {!loading && !failed && !hits?.length && (
          <p className="rb-ai-card__sub px-3 pb-2.5 text-[12.5px]">{t('aiSearch.noResult')}</p>
        )}

        {failed && (
          <div className="flex items-start gap-3 px-3 pb-2.5 text-[12.5px]">
            <span className="rb-ai-card__error min-w-0 flex-1">{error}</span>
            <button
              type="button"
              onClick={() => run(q)}
              className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-meta hover:bg-hover"
            >
              <RotateCw className="h-3 w-3" />
              {t('aiSearch.retry')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
