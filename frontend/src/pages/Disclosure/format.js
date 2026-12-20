// 公示栏国际化的日期 / 时间 / 金额格式化纯函数（全部走 Intl，不写死日期或货币字面量）。

export const intlLocale = (lang) => (String(lang || '').startsWith('en') ? 'en-US' : 'zh-CN');

export const dayLong = (iso, locale) =>
  new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(new Date(iso));

// 'YYYY-MM' 按本地时间构造，避免 UTC+8 跨月偏移。
const monthDate = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1);

export const monthLong = (ym, locale) =>
  new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(monthDate(ym));

export const monthShort = (ym, locale) =>
  new Intl.DateTimeFormat(locale, { month: 'short' }).format(monthDate(ym));

export const weekday = (iso, locale) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(iso));

export const clock = (date, locale) =>
  new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);

export const money = (cents, locale) =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(cents / 100);

export const updatedAt = (iso, locale) =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));

export const isPast = (item) => new Date(item.start).getTime() + item.minutes * 60000 < Date.now();
