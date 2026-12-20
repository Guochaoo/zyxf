import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import i18n, { LOCALE_KEY, syncHtmlLang } from '../i18n/index.js';
import { storageSet } from '../ui.js';

/**
 * 界面语言状态管理（简体中文 / English）。
 *
 * - locale：当前语言，取值 'zh' | 'en'（持久化到 localStorage `zyxf_lang`）。
 * - setLocale：切换语言（en.js 由 i18n/index.js 自动按需加载）+ 持久化 + 同步 <html lang>。
 */
export default function useLocale() {
  const { i18n: i18nInstance } = useTranslation();
  const locale = i18nInstance.language === 'en' ? 'en' : 'zh';

  const setLocale = useCallback((value) => {
    if (value !== 'zh' && value !== 'en') return;
    storageSet(LOCALE_KEY, value);
    syncHtmlLang(value);
    i18n.changeLanguage(value);
  }, []);

  return { locale, setLocale };
}
