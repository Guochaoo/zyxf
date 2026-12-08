// 「使用须知」卡片本体（纯展示，无 hook、无副作用）。
//
// 为什么单独拆出来：这张卡的正文是首屏最大的文字块，也就是 **LCP 元素**——实测在
// 移动档（1.6 Mbps / 4x CPU）下 LCP 时间点就是 `.notice-item-text` 首次绘制。
// 所以它要在 index.html 里**预渲染**（构建期用 scripts/prerender-boot.mjs 渲染成静态
// HTML），浏览器拿到 HTML+CSS 就有内容可画，不必等 JS。预渲染与运行时必须用同一份
// 组件，否则两边会漂移——所以这里必须是纯展示件：
//   - NoticeModal（客户端，createPortal + localStorage 状态）→ 包一层壳渲染它；
//   - src/shell/boot.jsx（构建期 SSR）→ 直接 renderToStaticMarkup 它。
// ⚠️ 加 hook / 读 window / 依赖 context 都会让构建期 SSR 直接崩。
import {
  BadgeCheck,
  BookOpenCheck,
  Copyright,
  ExternalLink,
  GraduationCap,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
} from 'lucide-react';

// 字典 notice.items 的 icon 字符串键 → lucide 组件映射。
const NOTICE_ICONS = {
  book: BookOpenCheck,
  shield: ShieldAlert,
  copyright: Copyright,
  alert: TriangleAlert,
  grad: GraduationCap,
  lock: LockKeyhole,
  external: ExternalLink,
  refresh: RefreshCw,
};

export default function NoticeCard({ items, title, agreeLabel, caption, onAgree }) {
  return (
    <div className="notice-card">
      <div className="notice-head">
        <h2 className="notice-title">{title}</h2>
      </div>

      <ul className="notice-list">
        {(items || []).map(({ icon, title: itemTitle, text }) => {
          const Icon = NOTICE_ICONS[icon] || BookOpenCheck;
          return (
            <li key={itemTitle} className="notice-item">
              <span className="notice-chip">
                <Icon size={15} />
              </span>
              <p className="notice-item-text">
                <strong className="notice-item-title">{itemTitle}：</strong>
                {text}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="px-6 pb-5 pt-4">
        <button type="button" onClick={onAgree} className="notice-agree">
          <BadgeCheck size={16} />
          {agreeLabel}
        </button>
        <p className="notice-caption">{caption}</p>
      </div>
    </div>
  );
}
