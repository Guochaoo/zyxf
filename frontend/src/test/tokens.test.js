// 设计令牌与工程常量自动门禁（对标 i18n.test.js，防止裸数字、撞层与暗色低对比度回流）。
// 规范总表见 docs/TOKENS.md；唯一 CSS 定义源见 src/styles/tokens.css。
import { describe, test, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = join(TEST_DIR, '..');
const REPO_ROOT = join(SRC_DIR, '..', '..');
const TOKENS_CSS = readFileSync(join(SRC_DIR, 'styles', 'tokens.css'), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === 'test' || name === 'Dzhz' || name === 'i18n') continue;
      walk(full, out);
    } else if (/\.(js|jsx|css)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const SOURCE_FILES = walk(SRC_DIR);

// 去掉行/块注释，避免文档示例触发误报（例如 BUG-94 的注释说明）。
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function parseBlockVars(css, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`${esc}\\s*\\{([\\s\\S]*?)\\}`));
  if (!m) throw new Error(`Missing CSS block: ${selector}`);
  const vars = {};
  for (const line of m[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[line[1]] = line[2].trim();
  }
  return vars;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('设计令牌门禁', () => {
  const light = parseBlockVars(TOKENS_CSS, ':root');
  const dark = { ...light, ...parseBlockVars(TOKENS_CSS, "[data-theme='dark']") };

  test('源码禁止使用 Tailwind dark: 前缀（本仓库未启用 @custom-variant dark）', () => {
    const hits = [];
    for (const f of SOURCE_FILES) {
      if (!f.endsWith('.js') && !f.endsWith('.jsx')) continue;
      const code = stripComments(readFileSync(f, 'utf8'));
      if (/\bdark:/.test(code)) hits.push(relative(SRC_DIR, f));
    }
    expect(hits).toEqual([]);
  });

  test('源码禁止使用任意 z-[NN]（请用 z-base / z-raised / z-sticky / z-menu / z-popover / z-modal / z-confirm / z-toast / z-gate）', () => {
    const hits = [];
    for (const f of SOURCE_FILES) {
      if (!f.endsWith('.js') && !f.endsWith('.jsx')) continue;
      const code = stripComments(readFileSync(f, 'utf8'));
      const m = code.match(/\bz-\[\d+\]/g);
      if (m) hits.push(`${relative(SRC_DIR, f)}: ${m.join(', ')}`);
    }
    expect(hits).toEqual([]);
  });

  test('源码禁止裸写已收口的圆角任意值（rounded-[6|7|8|9|10|12|14px]）', () => {
    const hits = [];
    for (const f of SOURCE_FILES) {
      if (!f.endsWith('.js') && !f.endsWith('.jsx')) continue;
      const code = stripComments(readFileSync(f, 'utf8'));
      const m = code.match(/\brounded-\[(?:6|7|8|9|10|12|14)px\]/g);
      if (m) hits.push(`${relative(SRC_DIR, f)}: ${m.join(', ')}`);
    }
    expect(hits).toEqual([]);
  });

  test('源码禁止裸写已收口的字号任意值（text-[10|11|12|13|14|17px]）', () => {
    const hits = [];
    for (const f of SOURCE_FILES) {
      if (!f.endsWith('.js') && !f.endsWith('.jsx')) continue;
      const code = stripComments(readFileSync(f, 'utf8'));
      const m = code.match(/\btext-\[(?:10|11|12|13|14|17)px\]/g);
      if (m) hits.push(`${relative(SRC_DIR, f)}: ${m.join(', ')}`);
    }
    expect(hits).toEqual([]);
  });

  test('源码禁止拼模板插值 Tailwind duration 类名（BUG-94）或手抄 shadow-btn rgba', () => {
    const hits = [];
    for (const f of SOURCE_FILES) {
      if (!f.endsWith('.js') && !f.endsWith('.jsx')) continue;
      const code = stripComments(readFileSync(f, 'utf8'));
      if (/duration-\[\$\{/.test(code)) hits.push(`${relative(SRC_DIR, f)}: dynamic duration`);
      if (/rgba\(23,23,23,0\.12\)_0_0_0_1px/.test(code)) {
        hits.push(`${relative(SRC_DIR, f)}: inline shadow-btn copy`);
      }
    }
    expect(hits).toEqual([]);
  });

  test('z-index 层叠栈严格递增（防止 Toast 被上传弹窗遮盖、NoticeModal 与搜索下拉撞层）', () => {
    const order = [
      '--z-base',
      '--z-raised',
      '--z-sticky',
      '--z-menu',
      '--z-popover',
      '--z-modal',
      '--z-confirm',
      '--z-toast',
      '--z-gate',
    ];
    const values = order.map((k) => Number(light[k]));
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i], `${order[i]} (${values[i]}) 必须大于 ${order[i - 1]} (${values[i - 1]})`).toBeGreaterThan(
        values[i - 1]
      );
    }
  });

  test('亮色与暗色语义文字对比度达标（正文与状态文字 >= 4.5:1）', () => {
    const textTokens = [
      '--ink',
      '--brand-text',
      '--accent-text',
      '--orange-text',
      '--red-text',
      '--green-text',
      '--sm-accent-text',
    ];
    for (const [mode, vars] of [['light', light], ['dark', dark]]) {
      const bg = vars['--surface'];
      for (const tok of textTokens) {
        const ratio = contrastRatio(vars[tok], bg);
        expect(ratio, `${mode} ${tok} (${vars[tok]}) on ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
      const inkPage = contrastRatio(vars['--ink'], vars['--page']);
      expect(inkPage, `${mode} --ink on --page = ${inkPage.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('后端 search.js 与 chat.js 不再重复定义 PATH_PENALTY / MAX_QUERY_LEN', () => {
    const searchSrc = stripComments(readFileSync(join(REPO_ROOT, 'worker/src/routes/search.js'), 'utf8'));
    const chatSrc = stripComments(readFileSync(join(REPO_ROOT, 'worker/src/routes/chat.js'), 'utf8'));
    for (const [name, src] of [['search.js', searchSrc], ['chat.js', chatSrc]]) {
      expect(src, `${name} 应从 constants.js 导入 PATH_PENALTY`).not.toMatch(/const\s+PATH_PENALTY\s*=/);
      expect(src, `${name} 应从 constants.js 导入 MAX_QUERY_LEN`).not.toMatch(/const\s+MAX_QUERY_LEN\s*=/);
    }
  });
});
