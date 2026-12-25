import { CircleUserRound, LogIn, LogOut, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// 菜单面板通栏贴底账户条（保持 .sm-account-card 等类名以兼容 GSAP 入场动画）。
export default function AccountBar({ account, avatarFailed, setAvatarFailed, onAction }) {
  const { t } = useTranslation();
  if (!account) return null;

  return (
    <div className="sm-account-card" aria-label={t('menu.currentAccount')}>
      {account.guest ? (
        <button
          type="button"
          className="sm-account-go"
          aria-label={t('menu.login')}
          title={t('menu.login')}
          onClick={() => onAction(account.onLogin)}
        >
          <span className="sm-account-avatar sm-account-avatar--guest" aria-hidden="true">
            <CircleUserRound className="h-5 w-5" strokeWidth={1.6} />
          </span>
          <span className="sm-account-meta">
            <span className="sm-account-name">{account.name}</span>
            {account.subtitle && (
              <span className="sm-account-sub">{account.subtitle}</span>
            )}
          </span>
        </button>
      ) : (
        <button
          type="button"
          className="sm-account-go"
          aria-label={t('account.manageAria')}
          title={t('account.manageAria')}
          onClick={() => onAction(account.onManage)}
        >
          <span className="sm-account-avatar" aria-hidden="true">
            {account.avatarUrl && !avatarFailed ? (
              <img
                src={account.avatarUrl}
                alt=""
                className="sm-account-avatar-img"
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              account.avatarText
            )}
          </span>
          <span className="sm-account-meta">
            <span className="sm-account-name">{account.name}</span>
            {account.subtitle && (
              <span className="sm-account-sub">{account.subtitle}</span>
            )}
          </span>
        </button>
      )}
      <span className="sm-account-actions">
        {account.onSettings && (
          <button
            type="button"
            className="sm-account-action sm-account-action--settings"
            aria-label={t('settings.openAria')}
            title={t('settings.openAria')}
            onClick={() => onAction(account.onSettings)}
          >
            <Settings size={17} strokeWidth={1.7} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={`sm-account-action ${account.guest ? 'sm-account-action--login' : 'sm-account-action--logout'}`}
          aria-label={account.guest ? t('menu.login') : t('menu.logout')}
          title={account.guest ? t('menu.login') : t('menu.logout')}
          onClick={() => onAction(account.guest ? account.onLogin : account.onLogout)}
        >
          {account.guest ? (
            <LogIn size={18} strokeWidth={1.6} aria-hidden="true" />
          ) : (
            <LogOut size={18} strokeWidth={1.6} aria-hidden="true" />
          )}
        </button>
      </span>
    </div>
  );
}
