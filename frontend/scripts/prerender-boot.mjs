// 构建期预渲染「使用须知」静态壳，注入 dist/index.html 的 #root。
//
// 为什么：实测（移动档 1.6 Mbps / 4x CPU）首屏 LCP 元素就是这张卡的最长正文——
// 它只出现在 JS 执行之后，于是 LCP ≈ JS 到齐的时间。预渲染后 HTML + CSS 一到就能画。
//
// 做法：用 Vite 把 src/shell/boot.jsx 单独构建成 SSR 产物，Node 里调用它的
// renderBootShell()（与运行时同一份 NoticeCard），把结果替换掉占位符。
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
const shell = renderBootShell();
if (!shell.includes('id="boot-shell"')) {
  throw new Error('[prerender-boot] renderBootShell() 没有返回 #boot-shell');
}

const html = readFileSync(DIST_HTML, 'utf8');
if (!html.includes(PLACEHOLDER)) {
  throw new Error(`[prerender-boot] dist/index.html 里找不到占位符 ${PLACEHOLDER}`);
}

writeFileSync(DIST_HTML, html.replace(PLACEHOLDER, shell));
rmSync(SSR_OUT, { recursive: true, force: true });
console.log(`[prerender-boot] 已注入首屏静态壳：${shell.length} 字节（zh + en 各一份）`);
