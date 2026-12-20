// 布局尺寸与核心断点常量（与 src/styles/tokens.css 及 docs/TOKENS.md §7 同步）。

export const SIDEBAR_W = 250;
export const RIGHT_RAIL_W = 300;
export const TOOLBAR_H = 34;
export const GRAPH_H = '258px';

export const BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1100,
};

export const MEDIA_QUERIES = {
  SM_UP: `(min-width: ${BREAKPOINTS.sm}px)`,
  SM_DOWN: `(max-width: ${BREAKPOINTS.sm}px)`,
  LG_UP: `(min-width: ${BREAKPOINTS.lg}px)`,
};
