import { useEffect, useRef, useState } from 'react';

/**
 * 滑动高亮列表：单一背景高亮条，鼠标悬浮到哪一行就平滑滑动到哪一行。
 * 用法：给列表项加 `data-glide-row` 属性（或用 rowSelector 自定义），其余照常。
 * 高亮用 z-index:-1 垫底，不遮挡行内容；滚动时自动跟随当前悬浮行。
 */
export default function GlideList({
  as: Tag = 'div',
  children,
  className = '',
  highlightClassName = 'bg-hover',
  barClassName = 'rounded-sm',
  rowSelector = '[data-glide-row]',
  offsetY = 0,
  ...rest
}) {
  const boxRef = useRef(null);
  const barRef = useRef(null);
  const hoveredRef = useRef(null);
  const goneRef = useRef(true);
  const [gone, setGone] = useState(true);

  const place = (row) => {
    const bar = barRef.current;
    const box = boxRef.current;
    if (!bar || !box || !row) return;
    const boxRect = box.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    bar.style.top = `${rowRect.top - boxRect.top + offsetY}px`;
    bar.style.left = `${rowRect.left - boxRect.left}px`;
    bar.style.width = `${rowRect.width}px`;
    bar.style.height = `${rowRect.height}px`;
  };

  const hide = () => {
    hoveredRef.current = null;
    if (!goneRef.current) {
      goneRef.current = true;
      setGone(true);
    }
  };

  const moveTo = (row) => {
    hoveredRef.current = row;
    const bar = barRef.current;
    if (goneRef.current && bar) {
      // 首次进入时直接落位并淡入，避免高亮条从 (0,0) 飞过去
      bar.style.transition = 'opacity var(--duration-normal) var(--ease-out)';
      place(row);
      void bar.offsetHeight;
      bar.style.transition = '';
    } else {
      place(row);
    }
    if (goneRef.current) {
      goneRef.current = false;
      setGone(false);
    }
  };

  const onMouseOver = (e) => {
    const row = e.target.closest?.(rowSelector);
    if (row && boxRef.current?.contains(row)) {
      if (row !== hoveredRef.current) moveTo(row);
    } else {
      hide();
    }
  };

  const onMouseLeave = () => {
    hide();
  };

  // 尺寸变化（行增删/容器变宽）时，高亮条继续对准当前悬浮行
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const recompute = () => {
      const active = hoveredRef.current;
      if (!active) return;
      if (!box.contains(active)) {
        hide();
        return;
      }
      place(active);
    };
    const ro = new ResizeObserver(recompute);
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Tag
      ref={boxRef}
      className={`relative isolate ${className}`}
      onMouseOver={onMouseOver}
      onMouseLeave={onMouseLeave}
      onScroll={() => hoveredRef.current && place(hoveredRef.current)}
      {...rest}
    >
      <span
        ref={barRef}
        data-glide-bar
        aria-hidden
        className={`pointer-events-none absolute -z-10 transition-[top,left,width,height,opacity] duration-normal motion-reduce:transition-none ${barClassName} ${highlightClassName}`}
        style={{
          top: 0,
          left: 0,
          width: 0,
          height: 0,
          opacity: gone ? 0 : 1,
          transitionTimingFunction: 'var(--ease-out)',
        }}
      />
      {children}
    </Tag>
  );
}
