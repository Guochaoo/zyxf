// Adapted from BoardUI SocialButton (https://www.boardui.com/zh-hans/components/social-button).
// Lightweight JSX port using this repository's Tailwind v4 tokens and zero extra dependencies.

const cx = (...parts) => parts.filter(Boolean).join(' ');

export const SOCIAL_PROVIDERS = {
  github: {
    label: 'GitHub',
    brand: '#181717',
    viewBox: '0 0 24 24',
    path: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  },
};

const STYLES = {
  base: [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap overflow-hidden',
    'font-sans select-none cursor-pointer',
    'transition-[background-color,border-color,box-shadow,color,filter,transform] duration-150 ease-out active:scale-[0.985]',
    'outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-neutral-400',
    'disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
  ].join(' '),
  size: {
    medium: 'h-9 w-[300px] rounded-control px-3 text-sm font-medium',
    small: 'h-8 w-[250px] rounded-lg px-2.5 text-sm font-medium',
  },
  iconOnlySize: {
    medium: 'size-9 w-9 rounded-control px-0',
    small: 'size-8 w-8 rounded-lg px-0',
  },
  glyph: {
    medium: 'size-[18px] shrink-0',
    small: 'size-4 shrink-0',
  },
  appearance: {
    colorful: 'text-white shadow-xs hover:brightness-[1.06] active:brightness-95',
    black: 'bg-neutral-950 text-white shadow-xs hover:bg-neutral-800 active:bg-neutral-900',
    white: [
      'bg-white text-neutral-900',
      'border border-neutral-200 shadow-xs',
      'hover:bg-neutral-50 hover:border-neutral-300',
      'active:bg-neutral-100 active:border-neutral-300',
    ].join(' '),
  },
};

export function SocialButton({
  brand,
  config,
  size = 'medium',
  appearance = 'colorful',
  iconOnly = false,
  fullWidth = false,
  href,
  children,
  className,
  style,
  ref,
  ...rest
}) {
  const custom = brand === 'custom';
  const meta = custom ? undefined : SOCIAL_PROVIDERS[brand];
  const label = custom ? (config?.label ?? 'SSO') : (meta?.label ?? String(brand));
  const fill = custom ? (config?.color ?? '#000000') : (meta?.brand ?? '#000000');

  const glyph = custom ? (
    <span className={cx(STYLES.glyph[size], 'inline-flex items-center justify-center')}>
      {config?.icon}
    </span>
  ) : meta ? (
    <svg
      viewBox={meta.viewBox}
      aria-hidden="true"
      className={STYLES.glyph[size]}
      style={appearance === 'white' ? { color: meta.brand } : undefined}
    >
      <path d={meta.path} fill="currentColor" />
    </svg>
  ) : null;

  const content = (
    <>
      {glyph}
      {iconOnly ? null : <span className="truncate">{children ?? `Continue with ${label}`}</span>}
    </>
  );

  const classes = cx(
    STYLES.base,
    iconOnly ? STYLES.iconOnlySize[size] : STYLES.size[size],
    STYLES.appearance[appearance],
    fullWidth && !iconOnly && 'w-full',
    className
  );

  const accessibleName = iconOnly ? `Continue with ${label}` : undefined;
  const inlineStyle =
    appearance === 'colorful'
      ? {
          backgroundImage: `linear-gradient(180deg, ${fill} 0%, oklch(from ${fill} calc(l - 0.04) calc(c + 0.01) h) 100%)`,
          ...style,
        }
      : style;

  if (href !== undefined) {
    return (
      <a
        ref={ref}
        href={href}
        aria-label={accessibleName}
        className={classes}
        style={inlineStyle}
        {...rest}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      ref={ref}
      type="button"
      aria-label={accessibleName}
      className={classes}
      style={inlineStyle}
      {...rest}
    >
      {content}
    </button>
  );
}
