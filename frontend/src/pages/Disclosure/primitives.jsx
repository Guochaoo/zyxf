// 公示栏四节共用的骨架组件与基础样式常量。

export const ROW = 'rounded-lg px-3 py-3 transition-colors hover:bg-hover';
export const META = 'flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-meta text-ink-3';

const CHIP_BASE = 'shrink-0 rounded-full px-2.5 py-[3px] text-caption font-medium leading-[16px]';

export function StatusChip({ tone = 'plain', children }) {
  if (tone === 'strong') return <span className={`${CHIP_BASE} bg-ink text-page`}>{children}</span>;
  return <span className={`${CHIP_BASE} text-ink-3`}>{children}</span>;
}

export function Dot() {
  return (
    <span aria-hidden="true" className="text-ink-3/60">
      ·
    </span>
  );
}

export function Section({ id, index, title, meta, className = '', children }) {
  return (
    <section id={id} className={`scroll-mt-6 rounded-card bg-surface p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-baseline gap-2.5 text-title font-semibold text-ink">
          <span className="text-meta font-normal tabular-nums text-ink-3">{index}</span>
          {title}
        </h2>
        {meta && <p className="text-meta tabular-nums text-ink-3">{meta}</p>}
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}
