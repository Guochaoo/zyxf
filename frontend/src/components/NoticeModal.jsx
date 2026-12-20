import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import NoticeCard from './NoticeCard.jsx';
import { storageGet, storageSet } from '../ui.js';
import { NOTICE_AGREED_KEY } from '../constants/storageKeys.js';
import './NoticeModal.css';

/**
 * NoticeModal — 首次访问弹出的「使用须知」
 *
 * - localStorage 记录同意状态（key 见 STORAGE_KEY），每位访客仅首次展示；
 *   升级条款内容时递增版本号即可强制重新展示。
 * - 遮罩复用菜单打开时的 rb-frost-backdrop 磨砂样式；不同意则无法进入站点，
 *   无关闭按钮、点击遮罩/ESC 均无效。
 * - 卡片本体在 NoticeCard.jsx（纯展示件）：同一份组件也被构建期的预渲染
 *   （src/shell/boot.jsx）用来生成 index.html 里的静态首屏壳，两处不得漂移。
 */

// 条款内容有实质变更时递增版本号，让已同意的访客重新看到更新后的须知。
// ⚠️ public/boot.js 里有一份同样的字面量（首屏静态壳的开关要先于 JS 判定），
// 改这里必须同步改它——src/test/bootShell.test.js 会盯着，漂移即失败。
export const STORAGE_KEY = NOTICE_AGREED_KEY;

function readAgreed() {
  return storageGet(STORAGE_KEY) === '1';
}

export default function NoticeModal() {
  const { t } = useTranslation();
  const [agreed, setAgreed] = useState(readAgreed);
  // 首屏静态壳接管：构建期已经把同一张卡预渲染进 index.html（LCP 元素就是它），
  // main.jsx 在 React 挂载前把壳挪到了 <body>。此时不能再画一份——重画会产生新的
  // paint，把 LCP 推回到 JS 就绪的时刻，预渲染就白做了。壳上的「同意」由
  // public/boot.js 处理（写存储、撤壳、解锁滚动）；这里只负责「别再重复渲染」。
  const [adopted] = useState(
    () => !readAgreed() && typeof document !== 'undefined' && !!document.getElementById('boot-shell')
  );
  const noticeItems = useMemo(() => t('notice.items', { returnObjects: true }), [t]);

  // 同意前锁定页面滚动，配合全屏遮罩阻断一切站点操作。
  // 走静态壳那条路时不锁：滚动锁由 CSS（html.boot-notice）持有，否则点完「同意」
  // 壳被移除而这里的 inline overflow 还挂着，整页会滚不动。
  useEffect(() => {
    if (agreed || adopted) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [agreed, adopted]);

  if (agreed || adopted) return null;

  const title = t('notice.title');
  const agree = () => {
    // 隐私模式下存储失败也放行（storageSet 内部吞掉异常），避免每次访问都被拦截。
    storageSet(STORAGE_KEY, '1');
    setAgreed(true);
  };

  return createPortal(
    <div
      className="notice-backdrop rb-frost-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <NoticeCard
        items={noticeItems}
        title={title}
        agreeLabel={t('notice.agree')}
        caption={t('notice.caption')}
        onAgree={agree}
      />
    </div>,
    document.body,
  );
}
