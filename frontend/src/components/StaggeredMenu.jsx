import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CircleUserRound, ExternalLink, LogIn, LogOut, Settings } from 'lucide-react';
import { useClickOutside } from '../hooks/useClickOutside.js';
import GithubStarButton from './GithubStarButton.jsx';
import './StaggeredMenu.css';

// Pre-layer band colors: up to 4 accent colors (fallback pair); with 3+ the
// middle one is dropped so the stack reads as two flanking bands.
function prelayerColors(colors) {
  const raw = colors && colors.length ? colors.slice(0, 4) : ['#1e1e22', '#35353c'];
  if (raw.length >= 3) raw.splice(Math.floor(raw.length / 2), 1);
  return raw;
}

const StaggeredMenu = forwardRef(function StaggeredMenu(
  {
    position = 'right',
    colors = ['#B497CF', '#5227FF'],
    items = [],
    socialItems = [],
    displaySocials = true,
    displayItemNumbering = true,
    account,
    className,
    accentColor = '#5227FF',
    isFixed = false,
    closeOnClickAway = true,
    hideToggleButton = false,
    onMenuOpen,
    onMenuClose,
    onOpenSettings
  },
  ref
) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const panelRef = useRef(null);
  const toggleBtnRef = useRef(null);
  const ghStarRef = useRef(null);

  const setMenuOpen = useCallback((next) => {
    if (openRef.current === next) return;
    openRef.current = next;
    setOpen(next);
    if (next) onMenuOpen?.();
    else onMenuClose?.();
  }, [onMenuOpen, onMenuClose]);

  const toggleMenu = useCallback(() => setMenuOpen(!openRef.current), [setMenuOpen]);
  const closeMenu = useCallback(() => setMenuOpen(false), [setMenuOpen]);

  useClickOutside(closeOnClickAway && open, closeMenu, panelRef, toggleBtnRef, ghStarRef);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeMenu();
      toggleBtnRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, closeMenu]);

  useImperativeHandle(ref, () => ({
    open: () => setMenuOpen(true),
    close: closeMenu,
    toggle: toggleMenu,
  }), [setMenuOpen, closeMenu, toggleMenu]);

  const handleAccountAction = (action) => {
    action?.();
    closeMenu();
  };

  return (
    <div
      className={(className ? className + ' ' : '') + 'staggered-menu-wrapper' + (isFixed ? ' fixed-wrapper' : '')}
      style={accentColor ? { ['--sm-accent']: accentColor } : undefined}
      data-position={position}
      data-open={open || undefined}
    >
      <div className="sm-backdrop rb-frost-backdrop" aria-hidden="true" onClick={closeMenu} />
      <div className="sm-prelayers" aria-hidden="true">
        {prelayerColors(colors).map((c, i) => (
          <div key={i} className="sm-prelayer" style={{ background: c, "--sm-delay": `${i * 40}ms` }} />
        ))}
      </div>
      {!hideToggleButton && <GithubStarButton ref={ghStarRef} active={open} />}
      <header className="staggered-menu-header" aria-label="Main navigation header">
        {!hideToggleButton && (
          <button
            ref={toggleBtnRef}
            className="sm-toggle"
            aria-label={open ? t('menu.closeAria') : t('menu.openAria')}
            aria-expanded={open}
            aria-controls="staggered-menu-panel"
            onClick={toggleMenu}
            type="button"
          >
            <span className="sm-toggle-textWrap" aria-hidden="true">
              <span className="sm-toggle-line">{open ? t('menu.toggleClose') : t('menu.toggleOpen')}</span>
            </span>
            <span className="sm-icon" aria-hidden="true">
              <span className="sm-icon-line" />
              <span className="sm-icon-line sm-icon-line-v" />
            </span>
          </button>
        )}
      </header>

      <aside
        id="staggered-menu-panel"
        ref={panelRef}
        className="staggered-menu-panel"
        aria-hidden={!open}
        // 关闭态的面板仍然常驻渲染（只是 opacity:0 + 平移出屏），子项因此还在 Tab 顺序里：
        // 键盘用户会聚焦到完全看不见的「资料库 / 登录」并回车触发。关闭时把整块设为 inert，
        // 使可聚焦性与 aria-hidden 一致。（React 19 起 inert 是布尔属性，字符串写法失效）
        inert={!open}
      >
        <div className="sm-panel-inner">
          <ul className="sm-panel-list" role="list" data-numbering={displayItemNumbering || undefined}>
            {items && items.length ? (
              items.map((it, idx) => (
                <li className="sm-panel-itemWrap" key={it.label + idx} style={{ "--sm-item-delay": `${90 + idx * 35}ms` }}>
                  {it.action ? (
                    <button className="sm-panel-item" aria-label={it.ariaLabel} data-index={idx + 1} onClick={() => { it.action(); closeMenu(); }}>
                      <span className="sm-panel-itemLabel">{it.label}</span>
                    </button>
                  ) : it.external ? (
                    <a className="sm-panel-item" href={it.link} aria-label={it.ariaLabel} data-index={idx + 1} target={it.newTab === false ? undefined : '_blank'} rel="noopener noreferrer">
                      <span className="sm-panel-itemLabel">
                        {it.label}
                        {it.externalIcon && (
                          <ExternalLink
                            className="sm-panel-itemExternal"
                            size={18}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </a>
                  ) : (
                    <Link className="sm-panel-item" to={it.link} aria-label={it.ariaLabel} data-index={idx + 1} onClick={closeMenu}>
                      <span className="sm-panel-itemLabel">{it.label}</span>
                    </Link>
                  )}
                </li>
              ))
            ) : (
              <li className="sm-panel-itemWrap" aria-hidden="true">
                <span className="sm-panel-item">
                  <span className="sm-panel-itemLabel">{t('menu.noItems')}</span>
                </span>
              </li>
            )}
          </ul>
          <div className="sm-panel-bottom">
            {displaySocials && socialItems && socialItems.length > 0 && (
              <div className="sm-socials" aria-label={t('menu.officialChannels')}>
                <h3 className="sm-socials-title">{t('menu.officialChannels')}</h3>
                <ul className="sm-socials-list" role="list">
                  {socialItems.map((s, i) => (
                    <li key={s.label + i} className="sm-socials-item">
                      <a href={s.link} target="_blank" rel="noopener noreferrer" className="sm-socials-link">
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {account && (
          <div className="sm-account-card" aria-label={t('menu.currentAccount')}>
            {account.guest ? (
              <button
                type="button"
                className="sm-account-go"
                aria-label={t('menu.login')}
                title={t('menu.login')}
                onClick={() => handleAccountAction(account.onLogin)}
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
              <>
                <span className="sm-account-avatar" aria-hidden="true">
                  {account.avatarText}
                </span>
                <span className="sm-account-meta">
                  <span className="sm-account-name">{account.name}</span>
                  {account.subtitle && (
                    <span className="sm-account-sub">{account.subtitle}</span>
                  )}
                </span>
              </>
            )}
            <span className="sm-account-actions">
              {/* 设置：打开全局设置弹窗 */}
              <button
                type="button"
                className="sm-account-action"
                aria-label={t('menu.settings')}
                title={t('menu.settings')}
                onClick={() => {
                  onOpenSettings?.();
                  closeMenu();
                }}
              >
                <Settings size={18} strokeWidth={1.6} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={`sm-account-action ${account.guest ? 'sm-account-action--login' : 'sm-account-action--logout'}`}
                aria-label={account.guest ? t('menu.login') : t('menu.logout')}
                title={account.guest ? t('menu.login') : t('menu.logout')}
                onClick={() => handleAccountAction(account.guest ? account.onLogin : account.onLogout)}
              >
                {account.guest ? (
                  <LogIn size={18} strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <LogOut size={18} strokeWidth={1.6} aria-hidden="true" />
                )}
              </button>
            </span>
          </div>
        )}
      </aside>
    </div>
  );
});

export default StaggeredMenu;
