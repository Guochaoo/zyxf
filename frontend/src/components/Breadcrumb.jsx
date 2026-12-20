// 面包屑导航（借鉴 BoardUI Breadcrumb）：
// 子项之间自动插入 ChevronRight 分隔符；可交互项悬停时加深文字并浮现柔和胶囊底，
// 当前项标记 aria-current="page" 且不可点击。配色全部走 tokens.css 语义令牌。
import { Children, Fragment, isValidElement } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function Breadcrumb({ children, ariaLabel = 'Breadcrumb', className = '' }) {
  const items = Children.toArray(children).filter(isValidElement);

  return (
    <nav
      aria-label={ariaLabel}
      className={`flex w-full items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      <ol className="flex items-center gap-2 px-1">
        {items.map((item, index) => (
          <Fragment key={item.key ?? index}>
            {index > 0 && (
              <li aria-hidden className="flex shrink-0 items-center">
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-ink-3"
                  strokeWidth={2}
                  aria-hidden
                />
              </li>
            )}
            {item}
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

const BASE_ITEM_CLS =
  '-mx-1 flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 whitespace-nowrap text-meta font-medium';

export function BreadcrumbItem({
  children,
  icon: Icon,
  to,
  href,
  onClick,
  current = false,
  className = '',
}) {
  const content = (
    <>
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-current" strokeWidth={1.75} aria-hidden />}
      <span className="truncate max-w-[200px]">{children}</span>
    </>
  );

  // current 与可交互态共用同一套内/外边距，避免首页↔子目录切换时整行宽高突变导致表格跳动
  if (current) {
    return (
      <li
        aria-current="page"
        className={`${BASE_ITEM_CLS} text-ink ${className}`}
      >
        {content}
      </li>
    );
  }

  const interactiveCls = `${BASE_ITEM_CLS} text-ink-3 outline-none transition-colors duration-fast hover:bg-hover hover:text-ink-2 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${className}`;

  return (
    <li className="flex items-center">
      {to != null ? (
        <Link to={to} className={interactiveCls}>
          {content}
        </Link>
      ) : href ? (
        <a href={href} className={interactiveCls}>
          {content}
        </a>
      ) : (
        <button type="button" onClick={onClick} className={`cursor-pointer ${interactiveCls}`}>
          {content}
        </button>
      )}
    </li>
  );
}
