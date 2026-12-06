import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleUserRound, Monitor, Moon, Palette, Sun, X } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import useTheme from '../hooks/useTheme.js';
import useLocale from '../hooks/useLocale.js';
import { useClickOutside } from '../hooks/useClickOutside.js';
import useMediaQuery from '../hooks/useMediaQuery.js';
import './SettingsModal.css';

// 账户信息当前 user 对象里可展示的字段（后端 JWT 仅含 id/username/role）。
function AccountInfo({ t }) {
  const { user } = useAuth();
  if (!user) {
    return (
      <div className="settings-empty">
        <CircleUserRound size={26} strokeWidth={1.4} aria-hidden="true" />
        <p className="settings-empty-title">{t('settings.account.notLogin')}</p>
        <p className="settings-empty-sub">{t('settings.account.notLoginSub')}</p>
      </div>
    );
  }
  const role = user.role === 'admin' ? t('app.account.admin') : t('app.account.normalUser');
  return (
    <dl className="settings-rows">
      <div className="settings-row">
        <dt>{t('settings.account.username')}</dt>
        <dd>{user.username}</dd>
      </div>
      <div className="settings-row">
        <dt>{t('settings.account.role')}</dt>
        <dd>{role}</dd>
      </div>
      <div className="settings-row">
        <dt>{t('settings.account.id')}</dt>
        <dd>{user.id}</dd>
      </div>
    </dl>
  );
}

export default function SettingsModal({
  open,
  onClose,
  section = 'account',
  panelOpen = false,
  onSectionChange = () => {},
  onBack = () => {},
}) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocale();
  const [langOpen, setLangOpen] = useState(false);
  // 手机端是两级结构（一级设置列表 → 二级板块内容），由外层路由驱动：
  // /settings 是一级，/settings/:section 是二级。这样系统返回手势天然可用
  // （二级 → 一级 → 上一页），不需要在历史里塞占位条目。
  const isMobile = useMediaQuery('(max-width: 640px)');
  const inSubPage = isMobile && panelOpen;
  // 语言下拉：点击「行 + 菜单」以外任意处收起（含弹窗内空白）。ref 挂在整个
  // .settings-lang 容器上，故点击触发按钮本身仍走它自己的切换逻辑，不会被重复收起。
  const langRef = useRef(null);
  useClickOutside(langOpen, () => setLangOpen(false), langRef);

  // 语言响应式的常量数组（切换语言时随 t 刷新）。
  const themeOptions = useMemo(
    () => [
      { id: 'light', label: t('settings.appearance.light'), icon: Sun },
      { id: 'system', label: t('settings.appearance.system'), icon: Monitor },
      { id: 'dark', label: t('settings.appearance.dark'), icon: Moon },
    ],
    [t]
  );

  // 顺序 = 左栏自上而下的呈现顺序（账户信息 → 外观）；默认打开板块由调用方传入。
  const navItems = useMemo(
    () => [
      { id: 'account', label: t('settings.nav.account'), icon: CircleUserRound },
      { id: 'appearance', label: t('settings.nav.appearance'), icon: Palette },
    ],
    [t]
  );

  // 语言下拉选项：母语名展示、不随界面语言翻译。
  const langOptions = useMemo(
    () => [
      { value: 'zh', label: t('settings.langOptions.zh') },
      { value: 'en', label: t('settings.langOptions.en') },
    ],
    [t]
  );

  // 每次打开时收起语言下拉（板块与层级由路由决定，不在这里重置）。
  useEffect(() => {
    if (open) {
      setLangOpen(false);
    }
  }, [open]);

  // 打开时锁定页面滚动，配合遮罩阻断背景操作。
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeSection = section === 'appearance' ? 'appearance' : 'account';
  const currentLabel = navItems.find((n) => n.id === activeSection)?.label ?? '';

  return createPortal(
    <div
      className="settings-backdrop rb-frost-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
      onClick={onClose}
    >
      <div className="settings-card" onClick={(e) => e.stopPropagation()}>
        <div className="settings-layout">
          {/* 左栏（手机端 = 顶部条 + 设置列表）：关闭 / 返回 + 标题 + 垂直导航 */}
          <aside className="settings-sidebar">
            {/* 桌面端左栏标题：与右栏板块标题对齐；手机端用顶部条的居中标题，不重复渲染 */}
            {!isMobile && <h2 className="settings-sidebar-title">{t('settings.title')}</h2>}
            <div className="settings-sidebar-top">
              <button
                type="button"
                className="settings-close"
                aria-label={t(inSubPage ? 'settings.back' : 'settings.close')}
                title={t(inSubPage ? 'settings.back' : 'settings.close')}
                onClick={inSubPage ? onBack : onClose}
              >
                {isMobile ? (
                  /* 手机端统一用「箭头的头」本身（‹ 那种 V 形，不带杆）：一级是关闭、二级是返回 */
                  <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <X size={20} strokeWidth={1.8} aria-hidden="true" />
                )}
              </button>
              {/* 手机端顶部条的居中标题：一级显示页面名，二级显示板块名（桌面端由左栏标题承担） */}
              {isMobile && (
                <span className="settings-mobile-title">{inSubPage ? currentLabel : t('settings.title')}</span>
              )}
            </div>
            {!inSubPage && (
              <nav className="settings-nav" aria-label={t('settings.navAria')}>
                {navItems.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`settings-nav-item ${activeSection === id ? 'settings-nav-item--active' : ''}`}
                    onClick={() => onSectionChange(id)}
                  >
                    <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
                    <span>{label}</span>
                    {/* 手机端列表行的右侧状态图标：选中打勾，未选中是「可进入」箭头 */}
                    {activeSection === id ? (
                      <Check size={16} strokeWidth={2} className="settings-nav-arrow" aria-hidden="true" />
                    ) : (
                      <ChevronRight size={16} strokeWidth={1.8} className="settings-nav-arrow" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </nav>
            )}
          </aside>

          {/* 右栏（手机端 = 二级页面）：标题 + 内容 + 底部操作条 */}
          {(!isMobile || inSubPage) && (
            <div className="settings-content">
              {!isMobile && <h2 className="settings-content-title">{currentLabel}</h2>}
              <div className="settings-content-body">
              {activeSection === 'account' && (
                <div className="settings-section">
                  <AccountInfo t={t} />
                </div>
              )}

              {activeSection === 'appearance' && (
                <div className="settings-section">
                  <div className="settings-appearance">
                    <p className="settings-group-title">{t('settings.appearance.themeTitle')}</p>
                    <div className="settings-theme-cards">
                      {themeOptions.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          className={`settings-theme-card ${theme === id ? 'settings-theme-card--active' : ''}`}
                          onClick={() => setTheme(id)}
                        >
                          <span className={`settings-theme-swatch settings-theme-swatch--${id}`} aria-hidden="true">
                            <span className="settings-theme-swatch-brand">{t('settings.appearance.brand')}</span>
                          </span>
                          <span className="settings-theme-card-label">
                            <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                            <span>{label}</span>
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="settings-group-title settings-lang-group-title">{t('settings.appearance.langGroupTitle')}</div>
                    <div className="settings-lang" ref={langRef}>
                      <button
                        type="button"
                        className="settings-lang-row"
                        aria-expanded={langOpen}
                        onClick={() => setLangOpen((v) => !v)}
                      >
                        <span className="settings-lang-label">{t('settings.language')}</span>
                        <span className="settings-lang-value">
                          {langOptions.find((o) => o.value === locale)?.label}
                          <ChevronDown
                            size={16}
                            strokeWidth={1.8}
                            aria-hidden="true"
                            style={{ transform: langOpen ? 'rotate(180deg)' : 'none', transition: 'transform 180ms' }}
                          />
                        </span>
                      </button>
                      {langOpen && (
                        <div className="settings-popover settings-lang-menu" role="listbox" aria-label={t('settings.appearance.selectLang')}>
                          {langOptions.map((o) => (
                            <button
                              key={o.value}
                              type="button"
                              role="option"
                              aria-selected={locale === o.value}
                              className={`settings-popover-option ${locale === o.value ? 'settings-popover-option--selected' : ''}`}
                              onClick={() => {
                                setLocale(o.value);
                                setLangOpen(false);
                              }}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
