// 构建期预渲染「使用须知」静态壳，并内联 boot.js + 首屏关键 CSS + 异步化完整 CSS。
//
// 为什么：
// 1. 预渲染 #boot-shell（与运行时共用 NoticeCard），让浏览器拿到 HTML 就有 LCP 内容可画；
// 2. 内联压缩后的 public/boot.js，去掉 <head> 里 1 个同步渲染阻塞 RTT（仍以 public/boot.js 为唯一源）；
// 3. 从 tokens.css / NoticeModal.css 提取 #boot-shell 所需最小关键 CSS 内联进 <head>；
//    新访客（boot-notice，全屏已被静态壳覆盖）异步加载完整 CSS（zero-FOUC）；
//    老访客（boot-agreed）同步切回 media="all"，避免无样式闪屏；
// 4. 复用中英文双份弹窗里重复的 9 个内联 SVG 图标（<symbol>/<use>），缩小 HTML。
// 运行：npm run build（client build 之后自动执行）。
import { build } from 'vite';
import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SSR_OUT = join(ROOT, '.ssr-boot');
const DIST_HTML = join(ROOT, 'dist', 'index.html');
const PLACEHOLDER = '<!--boot-shell-->';

const CRITICAL_TOKENS = [
  '--ink',
  '--ink-2',
  '--ink-3',
  '--page',
  '--surface',
  '--radius-card',
  '--radius-panel',
  '--shadow-dialog',
  '--z-gate',
  '--blur-backdrop',
  '--frost-backdrop-bg',
];

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function minifyCss(css) {
  return stripCssComments(css)
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function minifyJs(js) {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractVars(css, selector, keys) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = stripCssComments(css).match(new RegExp(`${esc}\\s*\\{([\\s\\S]*?)\\}`));
  if (!m) throw new Error(`[prerender-boot] tokens.css 里找不到块：${selector}`);
  const want = new Set(keys);
  const picked = [];
  for (const decl of m[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    if (want.has(decl[1])) picked.push(`${decl[1]}:${decl[2].trim()}`);
  }
  if (!picked.length) throw new Error(`[prerender-boot] ${selector} 未提取到任何关键令牌`);
  return `${selector}{${picked.join(';')}}`;
}

function buildCriticalCss() {
  const tokensCss = readFileSync(join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
  const noticeCss = readFileSync(join(ROOT, 'src', 'components', 'NoticeModal.css'), 'utf8');
  const rootVars = extractVars(tokensCss, ':root', CRITICAL_TOKENS);
  const darkVars = extractVars(tokensCss, "[data-theme='dark']", CRITICAL_TOKENS);

  // 与 Tailwind v4 Preflight 及 src/index.css 对齐的最小作用域重置：
  // 保证完整 CSS 异步到达前后 #boot-shell 零几何跳变（CLS = 0）。
  const baseCss = `
    html{line-height:1.5;scrollbar-gutter:stable;overflow-y:scroll}
    html,body,#root{height:100%;margin:0;background:var(--page);color:var(--ink)}
    body,#boot-shell button{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','HarmonyOS Sans SC','Noto Sans CJK SC','Source Han Sans SC','Microsoft YaHei UI','Microsoft YaHei',Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:geometricPrecision}
    #boot-shell,#boot-shell *,#boot-shell *::before,#boot-shell *::after{box-sizing:border-box}
    #boot-shell h2,#boot-shell p,#boot-shell ul{margin:0;padding:0}
    #boot-shell ul{list-style:none}
    #boot-shell button{margin:0;border:0;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #boot-shell #boot-modal-en{display:none}
    html.boot-agreed #boot-shell{display:none}
    html[data-boot-lang='en'] #boot-shell #boot-modal-zh{display:none}
    html[data-boot-lang='en'] #boot-shell #boot-modal-en{display:flex}
    html.boot-notice body{overflow:hidden}
    html:not(.boot-agreed) #boot-list{display:none}
    #boot-list{max-width:1100px;margin:0 auto;padding:20px 16px}
    .boot-list-head{font-size:15px;font-weight:600;color:var(--ink);margin-bottom:12px}
    .boot-list-card{background:var(--surface);border-radius:var(--radius-panel);list-style:none;margin:0;padding:4px 0;overflow:hidden}
    .boot-list-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;font-size:14px;color:var(--ink)}
    .boot-list-name{display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .boot-list-meta{display:flex;align-items:center;gap:12px;flex-shrink:0;font-size:12px;color:var(--ink-3)}
    .rb-frost-backdrop{background:var(--frost-backdrop-bg);-webkit-backdrop-filter:blur(var(--blur-backdrop));backdrop-filter:blur(var(--blur-backdrop))}
  `;

  return minifyCss(`${rootVars}${darkVars}${baseCss}${noticeCss}`);
}

function dedupeShellSvgs(shell) {
  const symbols = new Map();
  let nextId = 0;
  const deduped = shell.replace(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g, (_full, attrs, inner) => {
    const viewBoxMatch = attrs.match(/\sviewBox="([^"]*)"/);
    const viewBox = viewBoxMatch ? viewBoxMatch[1] : '0 0 24 24';
    const key = `${viewBox}|${inner}`;
    let id = symbols.get(key);
    if (!id) {
      id = `bi-${nextId++}`;
      symbols.set(key, id);
    }
    const cleanAttrs = attrs.replace(/\sviewBox="[^"]*"/, '');
    return `<svg${cleanAttrs}><use href="#${id}"/></svg>`;
  });
  if (!symbols.size) return shell;
  const defs = [...symbols.entries()]
    .map(([key, id]) => {
      const sep = key.indexOf('|');
      return `<symbol id="${id}" viewBox="${key.slice(0, sep)}">${key.slice(sep + 1)}</symbol>`;
    })
    .join('');
  const sprite = `<svg aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"><defs>${defs}</defs></svg>`;
  return deduped.replace('<div id="boot-shell">', `<div id="boot-shell">${sprite}`);
}

await build({
  root: ROOT,
  logLevel: 'warn',
  build: {
    ssr: 'src/shell/boot.jsx',
    outDir: '.ssr-boot',
    emptyOutDir: true,
    ssrEmitAssets: false,
    minify: false,
  },
});

const entry = readdirSync(SSR_OUT).find((f) => /\.(mjs|js)$/.test(f));
if (!entry) throw new Error(`[prerender-boot] SSR 产物为空：${SSR_OUT}`);

const { renderBootShell } = await import(pathToFileURL(join(SSR_OUT, entry)).href);
const rawShell = renderBootShell();
if (!rawShell.includes('id="boot-shell"')) {
  throw new Error('[prerender-boot] renderBootShell() 没有返回 #boot-shell');
}
const shell = dedupeShellSvgs(rawShell);

let html = readFileSync(DIST_HTML, 'utf8');
if (!html.includes(PLACEHOLDER)) {
  throw new Error(`[prerender-boot] dist/index.html 里找不到占位符 ${PLACEHOLDER}`);
}

// 1. 内联压缩后的 public/boot.js，去掉同步外部请求。
const bootScriptSrc = readFileSync(join(ROOT, 'public', 'boot.js'), 'utf8');
const bootScriptMin = minifyJs(bootScriptSrc);
const bootTag = '<script src="/boot.js"></script>';
if (!html.includes(bootTag)) {
  throw new Error(`[prerender-boot] dist/index.html 里找不到 ${bootTag}`);
}
html = html.replace(bootTag, `<script id="boot-script">${bootScriptMin}</script>`);

// 2. 内联关键 CSS，并让完整 CSS 在新访客（boot-notice）路径上非阻塞加载；
//    老访客（boot-agreed）同步切回 media="all"，避免 FOUC。
const criticalCss = buildCriticalCss();
const cssLinkRe = /<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+\.css)">/;
const cssMatch = html.match(cssLinkRe);
if (!cssMatch) {
  throw new Error('[prerender-boot] dist/index.html 里找不到主样式表 <link rel="stylesheet">');
}
const cssHref = cssMatch[1];
const asyncCssSnippet =
  `<style id="boot-critical">${criticalCss}</style>` +
  `<link id="app-css" rel="stylesheet" crossorigin href="${cssHref}" media="print">` +
  `<script>(function(){var l=document.getElementById('app-css');if(!l)return;if(document.documentElement.classList.contains('boot-agreed')||l.sheet){l.media='all';}else{l.addEventListener('load',function(){l.media='all';},{once:true});}})();</script>` +
  `<noscript><link rel="stylesheet" crossorigin href="${cssHref}"></noscript>`;
html = html.replace(cssLinkRe, asyncCssSnippet);

// 3. 注入去重 SVG 后的首屏静态壳。
html = html.replace(PLACEHOLDER, shell);

writeFileSync(DIST_HTML, html);
rmSync(SSR_OUT, { recursive: true, force: true });
console.log(
  `[prerender-boot] 已注入静态壳 ${shell.length}B（原始 ${rawShell.length}B，SVG 已复用）、内联 boot.js ${bootScriptMin.length}B、关键 CSS ${criticalCss.length}B`
);
