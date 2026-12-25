import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StaggeredMenu from '../components/StaggeredMenu.jsx';
import { __resetStarsForTest } from '../components/GithubStarButton.jsx';
import i18n from '../i18n/index.js';
import { THEME_KEY } from '../ui.js';

// 折叠菜单的按钮文字（打开菜单 / 关闭菜单）来自 t()。它被存进 useState 初值、
// 之后仅由开合动画重建，因此语言切换时必须有一个 effect 把它拉回当前语言——
// 否则切语言后按钮文字停在旧语言，要等点一下菜单或刷新页面才更新。

const items = [
  { label: 'Library', ariaLabel: 'Browse library', link: '/' },
];
const account = { guest: true, name: 'Guest', onLogin: () => {}, onLogout: () => {} };

function renderMenu() {
  return render(
    <MemoryRouter>
      <StaggeredMenu items={items} account={account} displaySocials={false} />
    </MemoryRouter>
  );
}

// jsdom 未实现 innerText，用 textContent（可见的那一行由 CSS 裁剪决定）。
const toggleText = () => document.querySelector('.sm-toggle').textContent.replace(/\s+/g, '').trim();

beforeEach(async () => {
  await i18n.changeLanguage('zh');
  // 菜单打开会挂载 GitHub Star 按钮并请求 GitHub API——stub 掉，测试不连外网。
  __resetStarsForTest();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ stargazers_count: 7 }) }))
  );
});

afterEach(async () => {
  localStorage.removeItem(THEME_KEY);
  localStorage.removeItem('zyxf_lang');
  document.documentElement.removeAttribute('data-theme');
  await i18n.changeLanguage('zh');
  vi.unstubAllGlobals();
});

describe('StaggeredMenu 菜单按钮随语言切换更新', () => {
  test('切到英文后按钮文字立即变为 Menu（无需点击或刷新）', async () => {
    renderMenu();
    expect(toggleText()).toBe('菜单');

    await i18n.changeLanguage('en');

    await waitFor(() => expect(toggleText()).toBe('Menu'));
    // 与 aria-label 同源，不应出现「文字旧语言、aria 新语言」的不一致
    expect(document.querySelector('.sm-toggle').getAttribute('aria-label')).toBe('Open menu');
  });

  test('切回中文同样立即生效', async () => {
    await i18n.changeLanguage('en');
    renderMenu();
    expect(toggleText()).toBe('Menu');

    await i18n.changeLanguage('zh');

    await waitFor(() => expect(toggleText()).toBe('菜单'));
    expect(document.querySelector('.sm-toggle').getAttribute('aria-label')).toBe('打开菜单');
  });

  test('语言切换后不残留动画序列（只渲染当前一行）', async () => {
    renderMenu();
    await i18n.changeLanguage('en');
    await waitFor(() => expect(toggleText()).toBe('Menu'));

    // 切换前若进行过开合动画，textLines 会留有多行；effect 应把它收敛为一行，
    // 否则按钮文字会被裁剪/错位。
    const lines = document.querySelectorAll('.sm-toggle-line');
    expect(lines.length).toBe(1);
  });
});

// 关闭态面板只是 opacity:0 + 平移出屏，子项仍在 Tab 顺序里；inert 让可聚焦性与
// aria-hidden 一致（否则键盘能聚焦到完全看不见的「资料库 / 登录」并回车触发）。
describe('StaggeredMenu 关闭态面板不可聚焦', () => {
  test('关闭时 aside 带 inert，打开后移除', async () => {
    renderMenu();
    const panel = () => document.getElementById('staggered-menu-panel');
    expect(panel().hasAttribute('inert')).toBe(true);
    expect(panel().getAttribute('aria-hidden')).toBe('true');

    document.querySelector('.sm-toggle').click();
    await waitFor(() => expect(panel().hasAttribute('inert')).toBe(false));
    expect(panel().getAttribute('aria-hidden')).toBe('false');

    document.querySelector('.sm-toggle').click();
    await waitFor(() => expect(panel().hasAttribute('inert')).toBe(true));
  });
});

// GitHub Star 按钮常驻 wrapper 内（面板条目左缘延长位），star 数来自挂载时的一次
// GitHub API 请求（fetch 已在文件级 stub），失败则隐藏数字块、按钮本体保留；
// 开合动画由 gsap 时间线驱动（从开关按钮下方流出/流回），关闭态不可聚焦。
describe('StaggeredMenu GitHub Star 按钮', () => {
  test('常驻 wrapper 内、链接正确并显示拉取到的 star 数', async () => {
    renderMenu();
    const star = document.querySelector('.sm-gh-star');
    expect(star).not.toBeNull();
    expect(star.closest('.staggered-menu-wrapper')).not.toBeNull();
    expect(star.getAttribute('href')).toBe('https://github.com/xjtu-zyxf/zyxf');
    expect(star.getAttribute('target')).toBe('_blank');
    await waitFor(() => expect(document.querySelector('.sm-gh-star-num').textContent).toBe('7'));
  });

  test('关闭态 tabIndex -1 且 aria-hidden，打开后可聚焦', async () => {
    renderMenu();
    const star = document.querySelector('.sm-gh-star');
    expect(star.getAttribute('tabIndex')).toBe('-1');
    expect(star.getAttribute('aria-hidden')).toBe('true');

    document.querySelector('.sm-toggle').click();
    await waitFor(() => expect(star.getAttribute('tabIndex')).toBe('0'));
    expect(star.getAttribute('aria-hidden')).toBeNull();
  });

  test('star 数请求失败时隐藏数字块，按钮本体仍在', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    renderMenu();
    expect(document.querySelector('.sm-gh-star')).not.toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelector('.sm-gh-star-num')).toBeNull();
  });
});

// BUG-106 回归：gsap 加载后开关按钮的每次 hover（pointerover 被 React 合成为
// onPointerEnter）都会触发 ensureGsap→preparePanel。菜单开着时若不跳过预置，
// 面板会被打回屏外、图标/文字复位，而 React 开合态不变——遮罩留存、面板消失。
describe('StaggeredMenu 菜单开着时 hover 开关不重置面板（BUG-106）', () => {
  test('打开动画完成后再次 hover 开关，面板仍在原位', async () => {
    const toggle = () => document.querySelector('.sm-toggle');
    const panel = () => document.getElementById('staggered-menu-panel');

    renderMenu();
    // 复刻真实交互：悬停触发 gsap 预取（此时关闭态，预置合法），再点击打开。
    toggle().dispatchEvent(new Event('pointerover', { bubbles: true }));
    toggle().click();
    // jsdom 里真实 gsap 用 rAF 实时驱动，等打开时间线跑完（全程约 1.9s）。
    await new Promise((r) => setTimeout(r, 2500));
    const t0 = panel().style.transform;
    expect(t0).not.toBe('');

    toggle().dispatchEvent(new Event('pointerover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));

    expect(panel().style.transform).toBe(t0);
    expect(panel().style.opacity).toBe('1');
  }, 15000);
});

// 手机首访复刻：gsap chunk 还在下载时用户就点了开关。此时 pointerdown/click 已经把
// openRef 置为 true，迟到的 preparePanel 被 BUG-106 的守卫跳过，preLayerElsRef 始终为空；
// 打开时间线自己回查了预层元素，关闭时间线若照着空 ref 走，预层色带就留在屏上关不掉。
describe('StaggeredMenu 首次点击遇 gsap 迟到，关闭不漏预层色带', () => {
  test('打开时兜底取回的预层，关闭时同样被推回屏外', async () => {
    const xPercent = (el) => Number(window.gsap.getProperty(el, 'xPercent'));
    const layers = () => Array.from(document.querySelectorAll('.sm-prelayer'));

    renderMenu();
    // 手机上的一次 tap：pointerdown 启动 gsap chunk 下载，click 在同一帧内就把菜单置为
    // 打开态——chunk 落地时 preparePanel 已被守卫跳过，preLayerElsRef 至此为空。
    const toggle = document.querySelector('.sm-toggle');
    toggle.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    toggle.click();
    await new Promise((r) => setTimeout(r, 2800));
    expect(xPercent(layers()[0])).toBe(0);

    document.querySelector('.sm-toggle').click(); // 关
    await new Promise((r) => setTimeout(r, 1000));

    expect(xPercent(document.getElementById('staggered-menu-panel'))).toBe(100);
    layers().forEach((el) => expect(xPercent(el)).toBe(100));
  }, 20000);
});

// BUG-110 回归：preparePanel 曾把 textInner 的 yPercent 归零——开合一轮后
// textLines[0] 是「关闭」，关闭态下悬停开关（未点击）会把可见文字打回「关闭」，
// 与 aria/图标（关闭态应为「菜单」+ 加号）错位。
describe('StaggeredMenu 关闭后悬停开关文字不复位（BUG-110）', () => {
  test('开→关一轮后 hover 开关，文字 transform 不被重置', async () => {
    const toggle = () => document.querySelector('.sm-toggle');
    const inner = () => document.querySelector('.sm-toggle-textInner');

    renderMenu();
    // 复刻真实交互：悬停先触发 gsap 预取（否则首次 click 时 animateText 拿不到
    // gsap 实例，文字 transform 不会被写入），再开→关一轮。
    toggle().dispatchEvent(new Event('pointerover', { bubbles: true }));
    toggle().click(); // 开
    await new Promise((r) => setTimeout(r, 2600));
    toggle().click(); // 关
    await new Promise((r) => setTimeout(r, 1200));
    const t0 = inner().style.transform;
    expect(t0).not.toBe('');

    toggle().dispatchEvent(new Event('pointerover', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    expect(inner().style.transform).toBe(t0);
  }, 15000);
});

describe('StaggeredMenu 主题与语言分段切换控件（无设置弹窗）', () => {
  test('底部账号栏不再渲染设置按钮', () => {
    renderMenu();
    expect(document.querySelector('[aria-label="设置"]')).toBeNull();
  });

  test('主题分段控件可直达亮色 / 暗色 / 跟随系统，同步 aria-checked、data-theme 与 localStorage', async () => {
    renderMenu();
    fireEvent.click(document.querySelector('.sm-toggle'));
    const panel = document.getElementById('staggered-menu-panel');
    await waitFor(() => expect(panel.hasAttribute('inert')).toBe(false));

    const sysRadio = screen.getByRole('radio', { name: '跟随系统' });
    const darkRadio = screen.getByRole('radio', { name: '暗色' });
    const lightRadio = screen.getByRole('radio', { name: '亮色' });
    expect(sysRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(darkRadio);
    expect(darkRadio).toHaveAttribute('aria-checked', 'true');
    expect(sysRadio).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(lightRadio);
    expect(lightRadio).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    fireEvent.click(sysRadio);
    expect(sysRadio).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(THEME_KEY)).toBe('system');
  });

  test('语言分段控件可直达简体中文与 English，同步 aria-checked 与 <html lang>', async () => {
    renderMenu();
    fireEvent.click(document.querySelector('.sm-toggle'));
    const panel = document.getElementById('staggered-menu-panel');
    await waitFor(() => expect(panel.hasAttribute('inert')).toBe(false));

    const zhRadio = screen.getByRole('radio', { name: '简体中文' });
    const enRadio = screen.getByRole('radio', { name: 'English' });
    expect(zhRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(enRadio);
    await waitFor(() => expect(i18n.language).toBe('en'));
    expect(enRadio).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('zyxf_lang')).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    fireEvent.click(zhRadio);
    await waitFor(() => expect(i18n.language).toBe('zh'));
    expect(zhRadio).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('zyxf_lang')).toBe('zh');
    expect(document.documentElement.lang).toBe('zh-CN');
  });

  test('展示官方渠道时，标题、主题滑块与语言滑块在同一行均匀分布', () => {
    const { container } = render(
      <MemoryRouter>
        <StaggeredMenu
          items={items}
          account={account}
          displaySocials
          socialItems={[{ label: 'Bilibili', link: 'https://space.bilibili.com/549612395' }]}
        />
      </MemoryRouter>
    );
    const head = container.querySelector('.sm-socials-head');
    expect(head).not.toBeNull();
    expect(head.querySelector('.sm-socials-title')).toHaveTextContent('官方渠道');
    expect(head.querySelector('.sm-seg--3')).not.toBeNull();
    expect(head.querySelector('.sm-seg--2')).not.toBeNull();
  });

  test('GithubStarButton 挂载时不阻塞同步请求，而在页面空闲时于后台拉取星标数', async () => {
    const idleCallbacks = [];
    const origRIC = window.requestIdleCallback;
    const origCIC = window.cancelIdleCallback;
    window.requestIdleCallback = vi.fn((cb) => {
      idleCallbacks.push(cb);
      return idleCallbacks.length;
    });
    window.cancelIdleCallback = vi.fn();

    try {
      const { default: GithubStarButton } = await import('../components/GithubStarButton.jsx');
      render(<GithubStarButton active={false} />);

      // 挂载当下不直接阻塞发起网络请求
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);

      // 空闲回调触发后在后台拉取并展示星标数
      idleCallbacks[0]();
      await waitFor(() => expect(screen.getByText('7')).toBeInTheDocument());
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    } finally {
      window.requestIdleCallback = origRIC;
      window.cancelIdleCallback = origCIC;
    }
  });
});
