import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const THEME_OPTIONS = [
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
  { value: 'system', Icon: Monitor },
];

const LANG_OPTIONS = ['zh', 'en'];

// 主题（3 档图标）与语言（2 档短文案）紧凑分段滑块，置于「官方渠道」标题行右侧。
// 选中底块用 CSS translateX(calc(var(--seg-idx) * 100%)) 滑动；外层保留 .sm-seg 类名供 GSAP 入场动画使用。
export default function PrefsRow({ theme, setTheme, locale, setLocale }) {
  const { t } = useTranslation();
  const activeLocale = locale === 'en' ? 'en' : 'zh';
  const themeIdx = Math.max(0, THEME_OPTIONS.findIndex((o) => o.value === theme));
  const langIdx = Math.max(0, LANG_OPTIONS.indexOf(activeLocale));

  return (
    <div className="sm-prefs">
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
    </div>
  );
}
