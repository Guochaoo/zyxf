import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';

// 侧边栏底部的主题与语言快捷切换条（保持 .sm-prefs / .sm-pref-btn 类名以兼容 GSAP 入场动画）。
export default function PrefsRow({ ThemeIcon, themeLabel, nextTheme, setTheme, langLabel, nextLocale, setLocale }) {
  const { t } = useTranslation();
  return (
    <div className="sm-prefs" role="group" aria-label={t('menu.appearance')}>
      <button
        type="button"
        className="sm-pref-btn"
        aria-label={t('menu.themeSwitch', { mode: themeLabel })}
        title={t('menu.themeSwitch', { mode: themeLabel })}
        onClick={() => setTheme(nextTheme)}
      >
        <ThemeIcon size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>{themeLabel}</span>
      </button>
      <button
        type="button"
        className="sm-pref-btn"
        aria-label={t('menu.langSwitch', { lang: langLabel })}
        title={t('menu.langSwitch', { lang: langLabel })}
        onClick={() => setLocale(nextLocale)}
      >
        <Globe size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>{langLabel}</span>
      </button>
    </div>
  );
}
