// 骨架屏组件（借鉴 BoardUI Skeleton）：
// 使用 8% 当前前景色（var(--ink)）作为底色，在亮/暗双主题的任何表面上都清晰可见；
// 统一节奏的柔光波纹扫过块面，reduced-motion 下切换为轻柔透明度呼吸。
// 骨架本身全部 aria-hidden，加载中的容器请标注 aria-busy="true"。

const SHAPE_CLASS = {
  rect: 'rounded-card',
  text: 'rounded-sm',
  circle: 'rounded-pill',
};

const FADE_CLASS = 'transition-[opacity,filter] duration-panel ease-out-ui motion-reduce:transition-none';

export function Skeleton({ shape = 'rect', isLoaded = false, className = '', style, children }) {
  const shapeCls = SHAPE_CLASS[shape] || SHAPE_CLASS.rect;

  if (children === undefined) {
    return (
      <span
        aria-hidden
        className={`rb-skeleton block ${shapeCls} ${className}`}
        style={style}
      />
    );
  }

  return (
    <span className={`relative block ${className}`} style={style}>
      <span
        aria-hidden={!isLoaded || undefined}
        inert={!isLoaded ? true : undefined}
        className={`block ${FADE_CLASS} ${
          isLoaded ? 'opacity-100 blur-none' : 'opacity-0 motion-safe:blur-[4px]'
        }`}
      >
        {children}
      </span>
      <span
        aria-hidden
        className={`rb-skeleton pointer-events-none absolute inset-0 ${shapeCls} ${FADE_CLASS} ${
          isLoaded ? 'opacity-0' : 'opacity-100'
        }`}
      />
    </span>
  );
}

export function SkeletonText({ lines = 3, lineClassName = 'h-3.5', className = '' }) {
  return (
    <span aria-hidden className={`flex w-full flex-col gap-2.5 ${className}`}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          shape="text"
          className={`${lineClassName} ${index === lines - 1 && lines > 1 ? 'w-3/5' : 'w-full'}`}
        />
      ))}
    </span>
  );
}

const ROW_NAME_WIDTHS = ['w-2/5', 'w-3/5', 'w-1/2', 'w-2/3', 'w-2/5', 'w-1/2', 'w-3/5'];

export function FileListSkeleton({ rows = 7, isAdmin = false }) {
  const actionWidthClass = isAdmin ? 'w-28' : 'w-16';
  return (
    <div aria-busy="true" className="w-full">
      <div className="hidden sm:flex items-center gap-2 px-4 py-2 bg-field">
        {isAdmin && <span className="w-4 h-4 -ml-1 sm:mr-1 sm:-ml-2 shrink-0" />}
        <span className="flex-1 flex items-center gap-2 min-w-0">
          <span className="w-5 h-5 shrink-0" />
          <Skeleton shape="text" className="h-3 w-10" />
        </span>
        <span className="w-24 flex justify-end">
          <Skeleton shape="text" className="h-3 w-9" />
        </span>
        <span className="w-28 flex justify-end">
          <Skeleton shape="text" className="h-3 w-14" />
        </span>
        <span className={`${actionWidthClass} flex justify-end`}>
          <Skeleton shape="text" className="h-3 w-9" />
        </span>
      </div>
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center gap-2 px-4 py-2.5">
            {isAdmin && <span className="w-4 h-4 -ml-1 sm:mr-1 sm:-ml-2 shrink-0" />}
            <span className="flex-1 flex items-center gap-2 min-w-0">
              <Skeleton shape="text" className="w-5 h-5 shrink-0" />
              <Skeleton shape="text" className={`h-3.5 ${ROW_NAME_WIDTHS[i % ROW_NAME_WIDTHS.length]}`} />
            </span>
            <span className="hidden sm:flex w-24 justify-end">
              <Skeleton shape="text" className="h-6 w-14" />
            </span>
            <span className="hidden sm:flex w-28 justify-end">
              <Skeleton shape="text" className="h-3.5 w-20" />
            </span>
            <span className={`${actionWidthClass} flex justify-end gap-1.5`}>
              <Skeleton shape="circle" className="w-6 h-6" />
              {isAdmin && <Skeleton shape="circle" className="w-6 h-6" />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TREE_WIDTHS = ['w-20', 'w-28', 'w-24', 'w-32', 'w-20', 'w-24', 'w-16'];

export function FolderTreeSkeleton() {
  return (
    <aside aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-2">
        <Skeleton shape="text" className="h-3 w-12" />
      </div>
      <div className="flex flex-col gap-1 px-1">
        {TREE_WIDTHS.map((w, i) => (
          <div
            key={i}
            className="flex h-8 items-center gap-2 px-2"
            style={{ paddingLeft: `${8 + (i === 0 ? 0 : i % 3 === 0 ? 32 : 16)}px` }}
          >
            <Skeleton shape="text" className="w-4 h-4 shrink-0" />
            <Skeleton shape="text" className={`h-3.5 ${w}`} />
          </div>
        ))}
      </div>
    </aside>
  );
}

function DashboardCardSkeleton({ className = '', bodyHeight = 'h-48' }) {
  return (
    <div className={`rounded-panel bg-surface p-4 sm:p-5 flex flex-col gap-4 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <Skeleton shape="text" className="h-3.5 w-24" />
        <Skeleton shape="text" className="h-3 w-14" />
      </div>
      <Skeleton className={`w-full ${bodyHeight}`} />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="flex items-center gap-2.5 h-8">
        <Skeleton shape="circle" className="w-7 h-7 shrink-0" />
        <Skeleton shape="text" className="h-4 w-24" />
      </div>
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <DashboardCardSkeleton className="lg:col-span-8" bodyHeight="h-44" />
        <DashboardCardSkeleton className="lg:col-span-4" bodyHeight="h-44" />
      </section>
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <DashboardCardSkeleton className="lg:col-span-7" bodyHeight="h-52" />
        <DashboardCardSkeleton className="lg:col-span-5" bodyHeight="h-52" />
      </section>
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <DashboardCardSkeleton className="lg:col-span-6" bodyHeight="h-56" />
        <DashboardCardSkeleton className="lg:col-span-6" bodyHeight="h-56" />
      </section>
    </div>
  );
}

export function RouteSkeleton({ label }) {
  return (
    <div aria-busy="true" className="w-full space-y-4 py-2">
      {label && <span className="sr-only">{label}</span>}
      <div className="flex items-center gap-2.5">
        <Skeleton shape="circle" className="w-7 h-7 shrink-0" />
        <Skeleton shape="text" className="h-4 w-28" />
      </div>
      <div className="rounded-panel bg-surface p-5 space-y-4">
        <Skeleton shape="text" className="h-5 w-40" />
        <SkeletonText lines={3} />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}
