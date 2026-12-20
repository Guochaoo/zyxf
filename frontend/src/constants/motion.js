// 动效曲线与时长常量（与 src/styles/tokens.css 及 docs/TOKENS.md §6 同步）。
// JS 需同步计时的动画必须经内联 style 下发，禁止拼 Tailwind 模板字符串类名（防 BUG-94）。

export const EASE_COLLAPSE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const SIDEBAR_MS = 320;
export const SIDEBAR_FADE_DELAY_MS = 240;
export const SIDEBAR_FADE_IN_MS = 150;
