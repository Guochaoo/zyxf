import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const getAuthProviders = vi.fn();
const startOAuthBind = vi.fn();
const unbindAuthIdentity = vi.fn();
const getOrgStructure = vi.fn();

vi.mock('../api.js', () => ({
  getAuthProviders: (...a) => getAuthProviders(...a),
  startOAuthBind: (...a) => startOAuthBind(...a),
  unbindAuthIdentity: (...a) => unbindAuthIdentity(...a),
  getOrgStructure: (...a) => getOrgStructure(...a),
}));

const { default: SettingsModal } = await import('../components/SettingsModal.jsx');

function renderModal(props) {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <SettingsModal {...props} />
    </MemoryRouter>
  );
}

beforeEach(() => {
  getAuthProviders.mockReset();
  startOAuthBind.mockReset();
  unbindAuthIdentity.mockReset();
  getOrgStructure.mockReset();
  getAuthProviders.mockResolvedValue(['github', 'qq']);
  getOrgStructure.mockResolvedValue({ scope: 'none', departments: [], memberships: [] });
});

describe('SettingsModal', () => {
  test('shows unified ID and org roles on profile tab', async () => {
    const user = {
      id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
      role: 'super_admin',
      display_name: 'Alice',
      email: 'alice@example.com',
      identities: [{ provider: 'github', login: 'alice' }],
      org_roles: [
        { id: 1, department_id: 'vol', department_name: '志愿者部', position: 'head', is_primary: true },
      ],
    };
    renderModal({ open: true, user, onClose: vi.fn(), onUserChange: vi.fn() });

    expect(screen.getByText('usr_01JHR4V9X8M2N7P3Q5R6S8T9VW')).toBeInTheDocument();
    expect(screen.getAllByText('超级管理员').length).toBeGreaterThan(0);
    expect(screen.getAllByText('志愿者部部长').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: '管理后台' })).toBeInTheDocument();
  });

  test('disables unbind when only one identity exists and allows unbinding when two exist', async () => {
    const onUserChange = vi.fn();
    unbindAuthIdentity.mockResolvedValue({
      user: {
        id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
        role: 'doc_admin',
        display_name: 'Alice',
        identities: [{ provider: 'github', login: 'alice' }],
      },
    });
    const singleUser = {
      id: 'usr_01JHR4V9X8M2N7P3Q5R6S8T9VW',
      role: 'doc_admin',
      display_name: 'Alice',
      identities: [{ provider: 'github', login: 'alice' }],
    };
    const { unmount } = renderModal({
      open: true,
      user: singleUser,
      defaultTab: 'connections',
      onClose: vi.fn(),
      onUserChange,
    });

    expect(await screen.findByRole('button', { name: '绑定' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '解绑' })).toBeDisabled();
    unmount();

    const dualUser = {
      ...singleUser,
      identities: [
        { provider: 'github', login: 'alice' },
        { provider: 'qq', display_name: '爱丽丝' },
      ],
    };
    renderModal({
      open: true,
      user: dualUser,
      defaultTab: 'connections',
      onClose: vi.fn(),
      onUserChange,
    });

    const unbindBtns = await screen.findAllByRole('button', { name: '解绑' });
    expect(unbindBtns).toHaveLength(2);
    expect(unbindBtns[1]).toBeEnabled();
    fireEvent.click(unbindBtns[1]);
    await waitFor(() => expect(unbindAuthIdentity).toHaveBeenCalledWith('qq'));
    expect(onUserChange).toHaveBeenCalled();
  });

  test('hides admin console entry for non-super-admin and loads org structure tab', async () => {
    getOrgStructure.mockResolvedValue({
      scope: 'own',
      departments: [{ id: 'vol_write', name: '资料编写组', kind: 'group', parent_id: 'vol' }],
      memberships: [{ id: 1, user_id: 'usr_m', department_id: 'vol_write', position: 'member', display_name: 'Bob' }],
    });
    const user = {
      id: 'usr_m',
      role: 'user',
      display_name: 'Bob',
      identities: [{ provider: 'qq', display_name: 'Bob' }],
    };
    renderModal({ open: true, user, onClose: vi.fn(), onUserChange: vi.fn() });

    expect(screen.queryByRole('button', { name: '管理后台' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '组织架构' }));
    expect(await screen.findByText('资料编写组')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('当前可见范围：仅自己所在部门')).toBeInTheDocument();
  });
});
