import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../api.js', () => {
  const api = { get: vi.fn(), post: vi.fn() };
  return {
    default: api,
    TOKEN_KEY: 'zyxf_token',
    exchangeOAuthCode: vi.fn(),
  };
});

const api = (await import('../api.js')).default;
const { TOKEN_KEY, exchangeOAuthCode } = await import('../api.js');

const { AuthProvider, useAuth } = await import('../auth.jsx');

function renderAuth() {
  return renderHook(() => useAuth(), { wrapper: AuthProvider });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('AuthProvider', () => {
  test('starts ready with no user when there is no token', () => {
    const { result } = renderAuth();
    expect(result.current.ready).toBe(true);
    expect(result.current.user).toBeNull();
    expect(result.current.isAdmin).toBe(false);
  });

  test('fetches the profile when a token exists', async () => {
    localStorage.setItem(TOKEN_KEY, 't');
    api.get.mockResolvedValue({
      data: { user: { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', display_name: 'Admin', role: 'doc_admin' } },
    });

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/auth/me');
    expect(result.current.user.id).toBe('usr_01JHR4V9X8M2N7P3Q5R6S8T9VW');
    expect(result.current.isAdmin).toBe(true);
  });

  test('clears the user when /auth/me fails', async () => {
    localStorage.setItem(TOKEN_KEY, 'bad');
    api.get.mockRejectedValue(new Error('401'));

    const { result } = renderAuth();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.user).toBeNull();
  });

  test('completeOAuthLogin stores the token and sets the user', async () => {
    exchangeOAuthCode.mockResolvedValue({
      token: 'new-token',
      user: { id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW', display_name: 'Alice', role: 'doc_admin' },
    });
    const { result } = renderAuth();
    await act(async () => {
      await result.current.completeOAuthLogin('code_123');
    });
    expect(localStorage.getItem(TOKEN_KEY)).toBe('new-token');
    expect(result.current.user.display_name).toBe('Alice');
  });

  test('logout clears token and user', async () => {
    localStorage.setItem(TOKEN_KEY, 't');
    api.get.mockResolvedValue({ data: { user: { id: 'usr_01', role: 'doc_admin' } } });
    const { result } = renderAuth();
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => result.current.logout());
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.isAdmin).toBe(false);
  });

  test('reacts to the auth:expired event (401 anywhere)', () => {
    const { result } = renderAuth();
    act(() => {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    });
    expect(result.current.user).toBeNull();
  });
});
