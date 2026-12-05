import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const login = vi.fn();

vi.mock('../api.js', () => {
  const api = { get: vi.fn(), post: vi.fn() };
  return {
    default: api,
    TOKEN_KEY: 'zyxf_token',
    login: (...args) => login(...args),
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

describe('AuthPage', () => {
  beforeEach(() => {
    localStorage.clear();
    login.mockReset();
  });

  test('renders the login form on /login without register link', () => {
    renderPage(['/login']);
    expect(screen.getByText('欢迎回来')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '注册账号' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('邮箱验证码')).not.toBeInTheDocument();
  });

  test('submits login credentials', async () => {
    login.mockResolvedValue({ token: 'tok', user: { id: 1, username: 'admin', role: 'admin' } });
    renderPage();
    fireEvent.change(screen.getByLabelText('用户名或邮箱'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith('admin', 'secret123'));
  });

  test('shows the backend error message on failed login', async () => {
    login.mockRejectedValue({ response: { data: { error: '用户名或密码错误' } } });
    renderPage();
    fireEvent.change(screen.getByLabelText('用户名或邮箱'), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: '登录' }));
    expect(await screen.findByText('用户名或密码错误')).toBeInTheDocument();
  });
});
