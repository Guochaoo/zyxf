import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const getAuthProviders = vi.fn();

vi.mock('../api.js', () => {
  const api = { get: vi.fn(), post: vi.fn() };
  return {
    default: api,
    API_BASE: '/api',
    TOKEN_KEY: 'zyxf_token',
    getAuthProviders: (...args) => getAuthProviders(...args),
    exchangeOAuthCode: vi.fn(),
  };
});

// Silk 的 WebGL 动效在 jsdom 中无法运行，stub 掉。
vi.mock('../components/Silk.jsx', () => ({ default: () => null }));

const { default: AuthPage } = await import('../pages/AuthPage.jsx');
const { AuthProvider } = await import('../auth.jsx');

function renderPage(initialEntries = ['/login']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <AuthPage />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('AuthPage (pure OAuth)', () => {
  beforeEach(() => {
    localStorage.clear();
    getAuthProviders.mockReset();
    getAuthProviders.mockResolvedValue([]);
  });

  test('renders OAuth-only login buttons without password inputs', () => {
    renderPage(['/login']);
    expect(screen.getByText('欢迎回来')).toBeInTheDocument();
    expect(screen.queryByLabelText('用户名或邮箱')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('密码')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '注册账号' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '使用 GitHub 登录' })).toHaveAttribute(
      'href',
      '/api/auth/oauth/github/start'
    );
  });

  test('always shows GitHub login link even when providers request fails', async () => {
    getAuthProviders.mockRejectedValue(new Error('network error'));
    renderPage(['/login']);
    const link = await screen.findByRole('link', { name: '使用 GitHub 登录' });
    expect(link).toHaveAttribute('href', '/api/auth/oauth/github/start');
  });

  test('shows disabled QQ button when qq provider is not enabled yet', async () => {
    renderPage(['/login']);
    const btn = await screen.findByRole('button', { name: '使用 QQ 登录（暂未开放）' });
    expect(btn).toBeDisabled();
  });

  test('shows active QQ login link when qq provider is enabled', async () => {
    getAuthProviders.mockResolvedValue(['qq']);
    renderPage(['/login']);
    const link = await screen.findByRole('link', { name: '使用 QQ 登录' });
    expect(link).toHaveAttribute('href', '/api/auth/oauth/qq/start');
  });

  test('shows mapped error toast from oauth_error query parameter', async () => {
    renderPage(['/login?oauth_error=oauth_identity_taken']);
    expect(
      await screen.findByText('该第三方账号已绑定其他账户，请先在原账户解绑后再试')
    ).toBeInTheDocument();
  });
});
