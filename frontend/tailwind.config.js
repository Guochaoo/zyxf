/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      // （原 screens.lg: '1100px' 覆写已迁至 src/index.css 的 @theme --breakpoint-lg：
      //   v4 的 @config 兼容模式会把 JS screens 的媒体块排到 sm/md 之前，破坏级联顺序。）
      colors: {
        // Fixed light-dialog neutral scale (Rename/Confirm/NamePrompt dialogs only).
        // Theme-aware UI (incl. UploadDialog) MUST use semantic tokens (ink / surface / inset / field / line).
        slate: {
          50: '#FAFAFA',
          100: '#F5F5F5',
          200: '#EBEBEB',
          300: '#D4D4D4',
          400: '#808080',
          500: '#666666',
          600: '#4D4D4D',
          700: '#404040',
          800: '#262626',
          900: '#171717',
        },
        brand: {
          // docs/TOKENS.md interaction palette (bg-brand-* fills are overridden to monochrome ink)
          500: '#0A72EF',
          600: '#0072F5',
          700: '#0068D6',
        },
        // Semantic theme tokens (single source: src/styles/tokens.css)
        page: 'var(--page)',
        ink: 'var(--ink)',
        'ink-2': 'var(--ink-2)',
        'ink-3': 'var(--ink-3)',
        surface: 'var(--surface)',
        inset: 'var(--inset)',
        field: 'var(--field)',
        hover: 'var(--hover)',
        'hover-strong': 'var(--hover-strong)',
        line: 'var(--line)',
        'line-strong': 'var(--line-strong)',
        'brand-text': 'var(--brand-text)',
        accent: 'var(--accent)',
        orange: 'var(--orange)',
        red: 'var(--red)',
        green: 'var(--green)',
        'accent-soft': 'var(--accent-soft)',
        'orange-soft': 'var(--orange-soft)',
        'red-soft': 'var(--red-soft)',
        'green-soft': 'var(--green-soft)',
        'accent-text': 'var(--accent-text)',
        'orange-text': 'var(--orange-text)',
        'red-text': 'var(--red-text)',
        'green-text': 'var(--green-text)',
        'chart-5': 'var(--chart-5)',
        'chart-6': 'var(--chart-6)',
      },
      boxShadow: {
        // btn preserved as alias of raised for backwards compatibility
        btn: 'var(--shadow-raised)',
        raised: 'var(--shadow-raised)',
        hairline: 'var(--shadow-hairline)',
        popover: 'var(--shadow-popover)',
        dialog: 'var(--shadow-dialog)',
        toast: 'var(--shadow-toast)',
      },
      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        control: 'var(--radius-control)',
        card: 'var(--radius-card)',
        panel: 'var(--radius-panel)',
        pill: 'var(--radius-pill)',
      },
      zIndex: {
        base: 'var(--z-base)',
        raised: 'var(--z-raised)',
        sticky: 'var(--z-sticky)',
        menu: 'var(--z-menu)',
        popover: 'var(--z-popover)',
        modal: 'var(--z-modal)',
        confirm: 'var(--z-confirm)',
        toast: 'var(--z-toast)',
        gate: 'var(--z-gate)',
      },
      fontSize: {
        micro: ['10px', { lineHeight: '12px' }],
        caption: ['11px', { lineHeight: '15px', letterSpacing: '0.018em' }],
        meta: ['12px', { lineHeight: '16px', letterSpacing: '0.012em' }],
        ui: ['13px', { lineHeight: '18px' }],
        body: ['14px', { lineHeight: '20px' }],
        title: ['17px', { lineHeight: '20px', letterSpacing: '-0.01em' }],
      },
      transitionTimingFunction: {
        'out-ui': 'var(--ease-out)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        normal: 'var(--duration-normal)',
        panel: 'var(--duration-panel)',
        chart: 'var(--duration-chart)',
        slow: 'var(--duration-slow)',
        250: '250ms',
      },
      maxWidth: {
        95: '23.75rem',
      },
      minHeight: {
        4.5: '1.125rem',
      },
    },
  },
  plugins: [],
};
