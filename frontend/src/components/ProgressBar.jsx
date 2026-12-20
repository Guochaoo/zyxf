// 进度条组件（借鉴 BoardUI ProgressBar / ProgressTrack）：
// 确定态走 translate 合成层动画（500ms cubic-bezier(0.22, 1, 0.36, 1)），不触发 layout；
// 不定态（时长未知或刚启动 0%）渲染带柔光晕染的扫光条，reduced-motion 下放慢至 4s。

const TRACK_HEIGHT = {
  sm: 'h-1',
  md: 'h-1.5',
  lg: 'h-2',
};

const TONE_TEXT = {
  accent: 'text-[var(--upload-ring)]',
  green: 'text-green',
  red: 'text-red',
};

function clampPct(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

function Sweep() {
  return (
    <span aria-hidden className="rb-progress-sweep-clip absolute inset-0">
      <span className="rb-progress-sweep-beam absolute inset-y-0 left-0 w-2/5">
        <span className="rb-progress-glow-wide absolute -inset-y-[5px] right-[10px] left-0 rounded-pill" />
        <span className="rb-progress-glow-tight absolute -inset-y-[1.5px] right-[4px] left-1/4 rounded-pill" />
        <span className="rb-progress-glow-core absolute inset-y-0 right-0 left-[35%] rounded-pill" />
      </span>
    </span>
  );
}

export function ProgressTrack({
  value = 0,
  size = 'md',
  isIndeterminate = false,
  tone = 'accent',
  ariaLabel,
  className = '',
}) {
  const pct = clampPct(value);
  const offset = 100 - pct;

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={isIndeterminate ? undefined : Math.round(pct)}
      className={`rb-progress-track relative w-full rounded-pill ${
        TRACK_HEIGHT[size] || TRACK_HEIGHT.md
      } ${TONE_TEXT[tone] || TONE_TEXT.accent} ${className}`}
    >
      {isIndeterminate ? (
        <Sweep />
      ) : (
        <span className="absolute inset-0 overflow-hidden rounded-pill">
          <span
            className="rb-progress-fill absolute inset-0 rounded-pill bg-current"
            style={{ transform: `translateX(-${offset}%)` }}
          />
        </span>
      )}
    </div>
  );
}

export function ProgressBar({
  label,
  description,
  value = 0,
  size = 'md',
  isIndeterminate = false,
  showValueLabel,
  tone = 'accent',
  className = '',
}) {
  const pct = Math.round(clampPct(value));
  const showValue = showValueLabel ?? (label != null && !isIndeterminate);

  return (
    <div className={`flex w-full flex-col gap-1.5 ${className}`}>
      {(label != null || showValue) && (
        <div className="flex items-baseline justify-between gap-3">
          {label != null ? (
            <span className="min-w-0 truncate text-ui font-medium text-ink">{label}</span>
          ) : (
            <span />
          )}
          {showValue && (
            <span className="shrink-0 text-meta font-medium text-ink-2 tabular-nums">
              {pct}%
            </span>
          )}
        </div>
      )}
      <ProgressTrack
        value={pct}
        size={size}
        isIndeterminate={isIndeterminate}
        tone={tone}
        ariaLabel={typeof label === 'string' ? label : undefined}
      />
      {description && <span className="text-caption text-ink-2">{description}</span>}
    </div>
  );
}
