import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getAuthProviders = vi.fn();
const startOAuthBind = vi.fn();
const unbindAuthIdentity = vi.fn();

vi.mock('../api.js', () => ({
  getAuthProviders: (...a) => getAuthProviders(...a),
  startOAuthBind: (...a) => startOAuthBind(...a),
  unbindAuthIdentity: (...a) => unbindAuthIdentity(...a),
}));

const { default: AccountModal } = await import('../components/AccountModal.jsx');

beforeEach(() => {
  getAuthProviders.mockReset();
  startOAuthBind.mockReset();
  unbindAuthIdentity.mockReset();
  getAuthProviders.mockResolvedValue(['github', 'qq']);
});

describe('AccountModal', () => {
  test('shows unified usr_<ULID> ID and disables unbind when only one identity exists', async () => {
    const user = {
      id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
      role: 'admin',
      display_name: 'Alice',
      avatar_url: null,
      email: 'alice@example.com',
      identities: [{ provider: 'github', login: 'alice', display_name: 'Alice' }],
    };
    render(<AccountModal open user={user} onClose={vi.fn()} onUserChange={vi.fn()} />);

    expect(screen.getByText('usr_01JHR4V9X8M2N7P3Q5R6S8T9VW')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '绑定' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '解绑' })).toBeDisabled();
  });

  test('allows unbinding when two identities are linked', async () => {
    const onUserChange = vi.fn();
    unbindAuthIdentity.mockResolvedValue({
      user: {
        id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
        role: 'admin',
        display_name: 'Alice',
        identities: [{ provider: 'github', login: 'alice', display_name: 'Alice' }],
      },
    });
    const user = {
      id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
      role: 'admin',
      display_name: 'Alice',
      identities: [
        { provider: 'github', login: 'alice', display_name: 'Alice' },
        { provider: 'qq', login: null, display_name: '爱丽丝' },
      ],
    };
    render(<AccountModal open user={user} onClose={vi.fn()} onUserChange={onUserChange} />);

    const unbindBtns = await screen.findAllByRole('button', { name: '解绑' });
    expect(unbindBtns).toHaveLength(2);
    expect(unbindBtns[1]).toBeEnabled();

    fireEvent.click(unbindBtns[1]);
    await waitFor(() => expect(unbindAuthIdentity).toHaveBeenCalledWith('qq'));
    expect(onUserChange).toHaveBeenCalled();
  });
});
