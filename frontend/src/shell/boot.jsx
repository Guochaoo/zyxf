// 构建期 SSR 入口：把「使用须知」渲染成静态 HTML，注入 dist/index.html 的 #root。
//
// 为什么只预渲染这张卡：实测（移动档 1.6 Mbps / 4x CPU）首屏 LCP 元素就是
// `.notice-item-text`——这张卡最长的那段正文。预渲染后浏览器拿到 HTML + CSS 就有
// 内容可画（≈0.6 s），不必等 React 执行（≈3.3 s）。
//
// 与运行时共用 NoticeCard，避免「静态壳和真弹窗不一样」的漂移。
// 只被 scripts/prerender-boot.mjs 以 SSR 方式构建并调用，不进客户端 bundle。
import { renderToStaticMarkup } from 'react-dom/server';
import NoticeCard from '../components/NoticeCard.jsx';
import zh from '../i18n/zh.js';
import en from '../i18n/en.js';

function modalHTML(locale, notice) {
  return renderToStaticMarkup(
    <div
      id={`boot-modal-${locale}`}
      className="notice-backdrop rb-frost-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={notice.title}
      // 默认隐藏由内联关键 CSS（#boot-shell #boot-modal-en { display: none }）负责：
      // 不能挂 hidden 属性，Tailwind v4 Preflight 的 `@layer base { [hidden]{display:none!important} }`
      // 会反超未分层的 display:flex!important，导致英文访客弹窗完全不显示。
    >
      <NoticeCard
        items={notice.items}
        title={notice.title}
        agreeLabel={notice.agree}
        caption={notice.caption}
      />
    </div>
  );
}

/**
 * 两种语言各渲染一份；由 public/boot.js 在读 localStorage 后给 <html> 打
 * data-boot-lang / boot-agreed，CSS 据此决定显示哪一份、要不要显示（见 index.css）。
 * 不依赖 JS 也能工作：默认显示中文那份。
 */
export function renderBootShell() {
  return `<div id="boot-shell">${modalHTML('zh', zh.notice)}${modalHTML('en', en.notice)}</div>`;
}
