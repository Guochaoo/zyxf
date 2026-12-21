import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const THEME_OPTIONS = [
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
  { value: 'system', Icon: Monitor },
];

const LANG_OPTIONS = ['zh', 'en'];

// 主题（3 档图标）紧凑分段滑块；外层保留 .sm-seg 类名供 GSAP 入场动画使用。
export function ThemeSwitch({ theme, setTheme }) {
  const { t } = useTranslation();
  const themeIdx = Math.max(0, THEME_OPTIONS.findIndex((o) => o.value === theme));

  return (
    <div
      className="sm-seg sm-seg--3"
      role="radiogroup"
      aria-label={t('menu.appearance')}
      style={{ '--seg-idx': themeIdx }}
    >
      <span className="sm-seg-thumb" aria-hidden="true" />
      {THEME_OPTIONS.map(({ value, Icon }) => {
        const active = theme === value;
        const label = t(`menu.theme.${value}`);
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            data-active={active ? 'true' : undefined}
            className="sm-seg-btn sm-seg-btn--icon"
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
          >
            <Icon size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

// 语言（2 档短文案）紧凑分段滑块；外层保留 .sm-seg 类名供 GSAP 入场动画使用。
export function LocaleSwitch({ locale, setLocale }) {
  const { t } = useTranslation();
  const activeLocale = locale === 'en' ? 'en' : 'zh';
  const langIdx = Math.max(0, LANG_OPTIONS.indexOf(activeLocale));

  return (
    <div
      className="sm-seg sm-seg--2"
      role="radiogroup"
      aria-label={t('menu.language')}
      style={{ '--seg-idx': langIdx }}
    >
      <span className="sm-seg-thumb" aria-hidden="true" />
      {LANG_OPTIONS.map((value) => {
        const active = activeLocale === value;
        const label = t(`menu.langOptions.${value}`);
        const short = t(`menu.langShort.${value}`);
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            data-active={active ? 'true' : undefined}
            className="sm-seg-btn"
            aria-label={label}
            title={label}
            onClick={() => setLocale(value)}
          >
            {short}
          </button>
        );
      })}
    </div>
  );
}

// 无官方渠道时的并排兜底容器。
export default function PrefsRow({ theme, setTheme, locale, setLocale }) {
  return (
    <div className="sm-prefs">
      <ThemeSwitch theme={theme} setTheme={setTheme} />
      <LocaleSwitch locale={locale} setLocale={setLocale} />
    </div>
  );
}
