// 页脚法务条：首页必须给出 ICP 备案链接（《互联网信息服务管理办法》要求备案号
// 可见可点），并且不再出现字体署名——OPPO Sans 已于 2026-12 移除，全站改用
// 系统字体，授权里的署名 / 随附协议义务不再适用（见 docs/DESIGN.md §3「字体」）。
import { describe, test, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n/index.js';

const { AuthProvider } = await import('../auth.jsx');

// 审计：原先 stub 全局 fetch 是死代码（页面走 axios/XHR），且不 mock api 模块时
// 每次运行都向 jsdom 默认 origin 发真实请求、靠连接失败进错误态。改为标准 mock。
vi.mock('../api.js', () => ({
  default: { get: vi.fn(), post: vi.fn() },
  TOKEN_KEY: 'zyxf_token',
  listFolder: vi.fn(() =>
    Promise.resolve({ folder: { id: 0, name: '首页' }, breadcrumb: [], folders: [], files: [] })
  ),
  getFolderTree: vi.fn(() => Promise.resolve({ tree: [], files: [] })),
  createFolder: vi.fn(),
  deleteFolder: vi.fn(),
  deleteFile: vi.fn(),
  renameFile: vi.fn(),
  renameFolder: vi.fn(),
  getFileUrl: vi.fn(),
  chatStream: vi.fn(),
}));
const { default: BrowsePage } = await import('../pages/BrowsePage.jsx');

function renderAt(path) {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <BrowsePage />
        </AuthProvider>
      </MemoryRouter>
    </I18nextProvider>
  );
}

describe('页脚法务条', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh');
  });

  test('首页页脚有 ICP 备案链接，指向工信部备案系统', async () => {
    renderAt('/');
    const link = await screen.findByRole('link', { name: /陕ICP备/ });
    expect(link).toHaveAttribute('href', 'https://beian.miit.gov.cn');
  });

  test('字体署名已随 OPPO Sans 一并移除', async () => {
    renderAt('/');
    await screen.findByRole('link', { name: /陕ICP备/ });
    expect(screen.queryByRole('link', { name: 'OPPO Sans' })).toBeNull();
  });
});
