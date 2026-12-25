import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const exchangeOAuthCode = vi.fn();

vi.mock('../api.js', () => {
  const api = { get: vi.fn(), post: vi.fn() };
  return {
    default: api,
    TOKEN_KEY: 'zyxf_token',
    login: vi.fn(),
    getAuthProviders: vi.fn(),
    exchangeOAuthCode: (...args) => exchangeOAuthCode(...args),
  };
});

const { default: OAuthCallbackPage } = await import('../pages/OAuthCallbackPage.jsx');
const { AuthProvider } = await import('../auth.jsx');
const { TOKEN_KEY } = await import('../ui.js');

function renderCallback(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
          <Route path="/" element={<div>home-page</div>} />
          <Route path="/login" element={<div>login-page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('OAuthCallbackPage', () => {
  beforeEach(() => {
    localStorage.clear();
    exchangeOAuthCode.mockReset();
  });

  test('exchanges auth_code, saves token, and navigates home', async () => {
    exchangeOAuthCode.mockResolvedValue({
      token: 'jwt_oauth_tok',
      user: { id: 2, username: 'gh_alice', role: 'doc_admin', display_name: 'Alice' },
    });
    renderCallback('/auth/callback?auth_code=code123');
    await waitFor(() => expect(exchangeOAuthCode).toHaveBeenCalledWith('code123'));
    expect(await screen.findByText('home-page')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt_oauth_tok');
  });

  test('redirects to /login when auth_code is missing', async () => {
    renderCallback('/auth/callback');
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(exchangeOAuthCode).not.toHaveBeenCalled();
  });

  test('redirects to /login when exchange fails', async () => {
    exchangeOAuthCode.mockRejectedValue(new Error('expired'));
    renderCallback('/auth/callback?auth_code=bad');
    expect(await screen.findByText('login-page')).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });
});
