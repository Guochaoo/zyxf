import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import zh from './zh.js';
import { storageGet } from '../ui.js';
import { LOCALE_KEY } from '../constants/storageKeys.js';

export { LOCALE_KEY };

// 默认仅同步打包中文词典；英文词典 en.js 按需动态加载，从首屏移除 ~20 KB 体积。
const initialLocale = (() => {
  const s = storageGet(LOCALE_KEY);
  return s === 'en' ? 'en' : 'zh';
})();

let enLoadPromise = null;

export async function ensureLocale(locale) {
  if (locale !== 'en' || i18n.hasResourceBundle('en', 'translation')) return;
  if (!enLoadPromise) {
    enLoadPromise = import('./en.js')
      .then((mod) => {
        i18n.addResourceBundle('en', 'translation', mod.default, true, true);
      })
      .finally(() => {
        enLoadPromise = null;
      });
  }
  await enLoadPromise;
}

i18n.use(initReactI18next).init({
  resources: { zh: { translation: zh } },
  lng: 'zh',
  fallbackLng: 'zh',
  interpolation: { escapeValue: false },
});

// 统一拦截 changeLanguage：任何调用方（应用或测试）切到 'en' 时都会先按需加载 en.js，
// 防止资源包尚未注入就切语言导致回落成中文。
const rawChangeLanguage = i18n.changeLanguage.bind(i18n);
i18n.changeLanguage = async (lng, callback) => {
  await ensureLocale(lng);
  return rawChangeLanguage(lng, callback);
};

// 访客偏好已是英文时，立即异步拉取英文包并切换。
if (initialLocale === 'en') {
  i18n.changeLanguage('en');
}

// 同步 <html lang>，便于无障碍/翻译工具识别当前语言。
export function syncHtmlLang(locale) {
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
}

export { i18n };
export default i18n;
