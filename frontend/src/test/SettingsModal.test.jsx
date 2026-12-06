import { useState } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SettingsModal from '../components/SettingsModal.jsx';
import { AuthProvider } from '../auth.jsx';

// 组件是「受控」的：板块与手机端层级都来自外层路由（App 里是 /settings 与 /settings/:section）。
// 测试里用一个很小的宿主复刻这层状态，于是点条目 = 进二级、点返回 = 回列表，与线上行为一致。
// 直接渲染弹窗即可（它用 createPortal，查询走 document.body）。
function renderModal({ onClose = () => {}, initialSection = 'account', initialPanelOpen = false } = {}) {
  function Harness() {
    const [section, setSection] = useState(initialSection);
    const [panelOpen, setPanelOpen] = useState(initialPanelOpen);
    return (
      <SettingsModal
        open
        section={section}
        panelOpen={panelOpen}
        onSectionChange={(id) => {
          setSection(id);
          setPanelOpen(true);
        }}
        onBack={() => setPanelOpen(false)}
        onClose={onClose}
      />
    );
  }
  return render(
    <AuthProvider>
      <Harness />
    </AuthProvider>
  );
}

// jsdom 没有 matchMedia：默认按「非手机」渲染（即桌面端左右分栏）。
// 需要验证手机端两级结构时，用下面的 mockMobile() 让 max-width:640px 匹配。
const realMatchMedia = window.matchMedia;
function mockMobile() {
  window.matchMedia = (query) => ({
    matches: query.includes('max-width: 640px'),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  });
}
afterEach(() => {
  window.matchMedia = realMatchMedia;
});

// 进入「外观」板块（语言下拉所在处）。
async function goToAppearance() {
  fireEvent.click(screen.getByRole('button', { name: '外观' }));
  await waitFor(() => expect(screen.getByText('字体和语言')).toBeInTheDocument());
}

const langRow = () => screen.getByRole('button', { name: /语言/ });
const langMenu = () => document.querySelector('.settings-lang-menu');

beforeEach(() => {
  localStorage.clear();
});

describe('SettingsModal 语言下拉：点击空白收起', () => {
  test('点击行展开菜单，再点弹窗内空白处收起', async () => {
    renderModal();
    await goToAppearance();

    expect(langMenu()).toBeNull();
    fireEvent.click(langRow());
    expect(langMenu()).not.toBeNull();

    // 点击弹窗内的非交互空白（板块标题）——mousedown 在容器外即收起
    fireEvent.mouseDown(screen.getByText('字体和语言'));
    await waitFor(() => expect(langMenu()).toBeNull());
  });

  test('点击遮罩（弹窗卡片之外）同样收起菜单', async () => {
    renderModal();
    await goToAppearance();
    fireEvent.click(langRow());
    expect(langMenu()).not.toBeNull();

    fireEvent.mouseDown(document.querySelector('.settings-backdrop'));
    await waitFor(() => expect(langMenu()).toBeNull());
  });

  test('点击行自身不会因外部监听而立刻收起（仍可切换）', async () => {
    renderModal();
    await goToAppearance();

    fireEvent.click(langRow());
    expect(langMenu()).not.toBeNull();
    // 再点一次行：由行自身的切换逻辑收起，而非外部监听误触发
    fireEvent.click(langRow());
    await waitFor(() => expect(langMenu()).toBeNull());

    fireEvent.click(langRow());
    expect(langMenu()).not.toBeNull();
  });

  test('选择语言后菜单收起且应用生效', async () => {
    renderModal();
    await goToAppearance();
    fireEvent.click(langRow());

    fireEvent.click(screen.getByRole('option', { name: 'English' }));

    await waitFor(() => expect(langMenu()).toBeNull());
    expect(localStorage.getItem('zyxf_lang')).toBe('en');
    // 复位，避免影响其他用例（i18n 由 setup 的 beforeEach 兜底）
    localStorage.setItem('zyxf_lang', 'zh');
  });
});

// 手机端是两级结构（仿原生 App 设置页）：一级是设置列表，点进某个板块才显示其内容。
describe('SettingsModal 手机端：两级结构', () => {
  const row = (name) => screen.getByRole('button', { name });

  // 左栏两个板块的自上而下顺序由 navItems 数组决定：账户信息 → 外观。
  test('板块顺序：账户信息 / 外观', () => {
    renderModal();
    const nav = screen.getByRole('navigation', { name: '设置板块' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent.trim())).toEqual([
      '账户信息',
      '外观',
    ]);
  });

  test('传入已移除的 ai 板块时回退到账户信息', () => {
    renderModal({ initialSection: 'ai' });
    expect(screen.getByRole('heading', { name: '账户信息' })).toBeInTheDocument();
  });

  test('一级只显示设置列表；点行进二级显示该板块内容，返回后回到列表', () => {
    mockMobile();
    renderModal();

    // 一级：居中标题是「设置」，列表行都在，板块内容不渲染
    expect(screen.getByText('设置')).toBeInTheDocument();
    expect(row('账户信息')).toBeInTheDocument();
    expect(row('外观')).toBeInTheDocument();
    expect(screen.queryByText('界面主题')).toBeNull();
    expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument();

    // 进二级：内容出现、列表收起、左上角按钮变成「返回」
    fireEvent.click(row('外观'));
    expect(screen.getByText('界面主题')).toBeInTheDocument();
    expect(screen.getByText('字体和语言')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '账户信息' })).toBeNull();
    expect(screen.queryByRole('button', { name: '关闭' })).toBeNull();

    // 返回一级
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.queryByText('界面主题')).toBeNull();
    expect(row('账户信息')).toBeInTheDocument();
    expect(screen.getByText('设置')).toBeInTheDocument();
  });

  test('二级页面的标题跟随所选板块，内容整页展示不再往下拆', () => {
    mockMobile();
    renderModal();

    fireEvent.click(row('外观'));
    expect(screen.queryByText('设置')).toBeNull();
    expect(screen.getAllByText('外观').length).toBeGreaterThan(0);
    expect(screen.getByText('界面主题')).toBeInTheDocument();
    expect(screen.getByText('字体和语言')).toBeInTheDocument();
  });

  test('桌面端（不匹配手机断点）仍是左右分栏，不出现返回按钮', () => {
    renderModal();

    fireEvent.click(row('外观'));
    expect(screen.getByText('字体和语言')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '返回' })).toBeNull();
    expect(screen.getByRole('button', { name: '关闭' })).toBeInTheDocument();
  });

  // 桌面端左栏顶部新增「设置」标题；手机端仍用顶部条的居中标题，两者互斥渲染（同一个词只出现一次）
  test('桌面端左栏有「设置」标题，手机端顶部标题不渲染', () => {
    renderModal();

    expect(document.querySelector('.settings-sidebar-title')).toHaveTextContent('设置');
    expect(document.querySelector('.settings-mobile-title')).toBeNull();
  });

  test('手机端一级用顶部条标题，不渲染桌面端左栏标题', () => {
    mockMobile();
    renderModal();

    expect(screen.getByText('设置')).toBeInTheDocument();
    expect(document.querySelector('.settings-sidebar-title')).toBeNull();
  });
});
