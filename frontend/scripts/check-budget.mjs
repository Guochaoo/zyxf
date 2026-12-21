// 产物体积门禁（防回归）：首屏 JS/CSS 的 brotli 体积超预算、或者有人把 web 字体 /
// 大依赖塞回首屏，这里直接失败，不让它上线。
//
// 为什么需要：2026-12 两次改造（移除 1.5 MB 字体、把 framer-motion 挪出首屏）把首屏
// 从 1.74 MB 压到 ~0.16 MB，但这些都是「配置层面的取舍」——一次不经意的
// `manualChunks` 改动或新依赖就能悄悄退回去，而单元测试不会发现。
//
// 运行：npm run build 之后自动跑（postbuild），CI 与 Cloudflare Workers Builds 都会执行。
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const DIST = join(ROOT, 'dist');
const INDEX = join(DIST, 'index.html');

// 预算（brotli 后字节）。留约 10% 余量：正常的小改动不该失败，加一个大依赖才该失败。
const BUDGET = {
  initialJs: 165 * 1024, // 现在约 142 KB
  initialCss: 20 * 1024, // 现在约 12 KB
  initialTotal: 180 * 1024, // 现在约 155 KB
};

const failures = [];
const brotliSize = (file) =>
  zlib.brotliCompressSync(readFileSync(file), {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;

const KB = (n) => `${(n / 1024).toFixed(1)} KB`;

// ---- 1. 从 index.html 里取首屏真正会加载的资源 ----
const html = readFileSync(INDEX, 'utf8');
const refs = new Set();
for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) refs.add(m[1]);

const rows = [];
let jsTotal = 0;
let cssTotal = 0;
for (const ref of [...refs].sort()) {
  const file = join(DIST, ref.replace(/^\//, ''));
  let size;
  try {
    size = brotliSize(file);
  } catch {
    failures.push(`index.html 引用了不存在的资源：${ref}`);
    continue;
  }
  const isCss = extname(file) === '.css';
  if (isCss) cssTotal += size;
  else jsTotal += size;
  rows.push([isCss ? 'css' : 'js', KB(size), ref.split('/').pop()]);
}

// ---- 2. 体积预算 ----
if (jsTotal > BUDGET.initialJs) {
  failures.push(`首屏 JS ${KB(jsTotal)} 超过预算 ${KB(BUDGET.initialJs)}`);
}
if (cssTotal > BUDGET.initialCss) {
  failures.push(`首屏 CSS ${KB(cssTotal)} 超过预算 ${KB(BUDGET.initialCss)}`);
}
if (jsTotal + cssTotal > BUDGET.initialTotal) {
  failures.push(`首屏合计 ${KB(jsTotal + cssTotal)} 超过预算 ${KB(BUDGET.initialTotal)}`);
}

// ---- 3. 不允许再出现 web 字体（2026-12 起全站系统字体，见 docs/DESIGN.md §3）----
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );
const files = walk(DIST);
const fontFiles = files.filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
if (fontFiles.length) {
  failures.push(`dist 里出现了字体文件：${fontFiles.map((f) => relative(DIST, f)).join(', ')}`);
}
for (const f of files.filter((f) => extname(f) === '.css')) {
  if (readFileSync(f, 'utf8').includes('@font-face')) {
    failures.push(`CSS 里出现 @font-face：${relative(DIST, f)}`);
  }
}

// ---- 4. 首屏静态壳（预渲染）不能被删掉 ----
if (!html.includes('id="boot-shell"')) {
  failures.push('index.html 缺少预渲染的首屏壳（id="boot-shell"）——prerender-boot 没跑？');
}
if (!html.includes('id="boot-script"') || !html.includes('usage-notice-v2-agreed')) {
  failures.push('index.html 缺少内联 boot-script（首屏壳的开关脚本）——否则老访客会看到一闪的遮罩');
}
if (!html.includes('id="boot-critical"')) {
  failures.push('index.html 缺少内联关键 CSS（id="boot-critical"）——首屏静态壳无法零阻塞绘制');
}

// ---- 输出 ----
console.log('\n首屏资源（brotli）：');
for (const [kind, size, name] of rows) console.log(`  ${kind.padEnd(3)} ${size.padStart(9)}  ${name}`);
console.log(`  ${'js '.padEnd(4)}${KB(jsTotal).padStart(9)}  / 预算 ${KB(BUDGET.initialJs)}`);
console.log(`  ${'css'.padEnd(4)}${KB(cssTotal).padStart(9)}  / 预算 ${KB(BUDGET.initialCss)}`);
console.log(`  总计 ${KB(jsTotal + cssTotal)} / 预算 ${KB(BUDGET.initialTotal)}`);
console.log(`  字体文件 ${fontFiles.length} 个（应为 0）`);
console.log(`  dist 总体积 ${KB(files.reduce((a, f) => a + statSync(f).size, 0))}`);

if (failures.length) {
  console.error('\n✗ 体积/结构门禁未通过：');
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log('\n✓ 首屏体积与结构门禁通过\n');
