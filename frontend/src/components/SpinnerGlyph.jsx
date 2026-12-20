// 环形加载指示器（借鉴 BoardUI SpinnerGlyph）：
// 跟随 currentColor（在深色/反色主按钮内保持高对比度），
// reduced-motion 下放慢旋转而不是彻底静止，确保「仍在运行」可见。

const SPINNER_SPEC = {
  sm: { box: 14, stroke: 2 },
  md: { box: 18, stroke: 2.25 },
  lg: { box: 24, stroke: 2.5 },
  xl: { box: 32, stroke: 3 },
};

export function SpinnerGlyph({ size = 'sm', className = '' }) {
  const { box, stroke } = SPINNER_SPEC[size] || SPINNER_SPEC.sm;
  const r = (box - stroke) / 2;
  const c = 2 * Math.PI * r;

  return (
    <svg
      aria-hidden="true"
      width={box}
      height={box}
      viewBox={`0 0 ${box} ${box}`}
      className={`rb-spinner shrink-0 text-current ${className}`}
    >
      <circle
        cx={box / 2}
        cy={box / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        opacity="0.22"
      />
      <circle
        cx={box / 2}
        cy={box / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * 0.28} ${c}`}
      />
    </svg>
  );
}
