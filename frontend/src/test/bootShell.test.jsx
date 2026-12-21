// 首屏静态壳（构建期预渲染的「使用须知」）的不变量。它绕开了运行时，靠三样东西
// 才能工作，任何一样漂移都会静默坏掉（表现为「老访客看到一闪的遮罩」或「LCP 又回去了」）：
//   1. public/boot.js 里的存储键 —— 它必须是最小经典 script（同步、在样式表之前跑），
//      没法 import 源码常量，只能靠这个测试盯漂移；
//   2. index.html 里的预渲染占位符 —— scripts/prerender-boot.mjs 靠它定位注入点；
//   3. NoticeCard 必须是纯展示件 —— 构建期 SSR（src/shell/boot.jsx）会在没有 DOM 的
//      Node 里渲染它，加 hook / 读 window 会直接把构建打断。
import { describe, test, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import NoticeCard from '../components/NoticeCard.jsx';
import { STORAGE_KEY } from '../components/NoticeModal.jsx';
import { LOCALE_KEY } from '../i18n/index.js';
import { THEME_KEY } from '../ui.js';
import zh from '../i18n/zh.js';

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const bootScript = readFileSync(join(FRONTEND, 'public', 'boot.js'), 'utf8');
const indexHTML = readFileSync(join(FRONTEND, 'index.html'), 'utf8');

describe('首屏静态壳', () => {
  test('public/boot.js 与源码的存储键一致（漂移会让已同意的访客看到闪过的遮罩）', () => {
    expect(bootScript).toContain(STORAGE_KEY);
    expect(bootScript).toContain(LOCALE_KEY);
    expect(bootScript).toContain(THEME_KEY);
  });

  test('index.html 保留预渲染占位符与开关脚本', () => {
    expect(indexHTML).toContain('<!--boot-shell-->');
    expect(indexHTML).toContain('src="/boot.js"');
    // 占位符必须在 #root 外作为兄弟节点：避免 React 启动时搬迁 DOM 重置 LCP
    expect(indexHTML).toMatch(/<div id="root"><\/div>[\s\S]*<!--boot-shell-->/);
    expect(indexHTML).not.toMatch(/<div id="root"><!--boot-shell--><\/div>/);
  });

  test('NoticeCard 可在无 DOM 环境静态渲染（构建期 SSR 的前提）', () => {
    const html = renderToStaticMarkup(
      <NoticeCard
        items={zh.notice.items}
        title={zh.notice.title}
        agreeLabel={zh.notice.agree}
        caption={zh.notice.caption}
      />
    );
    expect(html).toContain('notice-card');
    expect(html).toContain(zh.notice.title);
    expect(html).toContain(zh.notice.items[0].title);
    // LCP 元素就是这段正文：条目数变了要能在这里看出来
    expect((html.match(/notice-item-text/g) || []).length).toBe(zh.notice.items.length);
  });
});
