// 可访问表格原语（借鉴 BoardUI Table）：
// 原生语义 <table> / <thead> / <tbody> / <th> / <td>，自带零重渲染的横向浮动滚动条、
// 溢出边缘渐隐，以及支持 aria-sort 的可排序列头；无需引入 react-aria-components。
import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import GlideList from './GlideList.jsx';

const EDGE_FADE_WIDTH = 32;
const EDGE_FADE_DISTANCE = 24;
const MIN_THUMB_WIDTH = 32;
const SCROLL_IDLE_MS = 800;

function useOverlayScrollbar(rootRef, scrollerRef, trackRef, thumbRef) {
  useEffect(() => {
    const root = rootRef.current;
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!root || !scroller || !track || !thumb) return undefined;

    let lastScrollLeft = scroller.scrollLeft;
    let idleTimer;
    let drag = null;

    const update = () => {
      const max = scroller.scrollWidth - scroller.clientWidth;
      if (max < 1) {
        delete root.dataset.overflow;
        scroller.style.setProperty('--rb-table-fade-left', '0px');
        scroller.style.setProperty('--rb-table-fade-right', '0px');
        return;
      }
      root.dataset.overflow = '';

      const hiddenLeft = Math.min(max, Math.max(0, scroller.scrollLeft));
      const hiddenRight = max - hiddenLeft;
      const fade = (hidden) =>
        `${Math.min(1, hidden / EDGE_FADE_DISTANCE) * EDGE_FADE_WIDTH}px`;
      scroller.style.setProperty('--rb-table-fade-left', fade(hiddenLeft));
      scroller.style.setProperty('--rb-table-fade-right', fade(hiddenRight));

      const trackWidth = track.clientWidth;
      if (trackWidth <= 0) return;
      const thumbWidth = Math.min(
        trackWidth,
        Math.max(MIN_THUMB_WIDTH, (trackWidth * scroller.clientWidth) / scroller.scrollWidth)
      );
      thumb.style.width = `${thumbWidth}px`;
      thumb.style.transform = `translateX(${(hiddenLeft / max) * (trackWidth - thumbWidth)}px)`;
    };

    const onScroll = () => {
      if (scroller.scrollLeft === lastScrollLeft) return;
      lastScrollLeft = scroller.scrollLeft;
      update();
      root.dataset.scrolling = '';
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => delete root.dataset.scrolling, SCROLL_IDLE_MS);
    };

    const onPointerDown = (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      thumb.setPointerCapture(event.pointerId);
      drag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startScroll: scroller.scrollLeft,
      };
      root.dataset.dragging = '';
    };

    const onPointerMove = (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const max = scroller.scrollWidth - scroller.clientWidth;
      const range = track.clientWidth - thumb.offsetWidth;
      if (max < 1 || range <= 0) return;
      scroller.scrollLeft = drag.startScroll + ((event.clientX - drag.startX) * max) / range;
    };

    const endDrag = () => {
      drag = null;
      delete root.dataset.dragging;
    };

    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    thumb.addEventListener('pointerdown', onPointerDown);
    thumb.addEventListener('pointermove', onPointerMove);
    thumb.addEventListener('pointerup', endDrag);
    thumb.addEventListener('pointercancel', endDrag);
    thumb.addEventListener('lostpointercapture', endDrag);

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(scroller);
      if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    }

    return () => {
      clearTimeout(idleTimer);
      observer?.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      thumb.removeEventListener('pointerdown', onPointerDown);
      thumb.removeEventListener('pointermove', onPointerMove);
      thumb.removeEventListener('pointerup', endDrag);
      thumb.removeEventListener('pointercancel', endDrag);
      thumb.removeEventListener('lostpointercapture', endDrag);
    };
  }, [rootRef, scrollerRef, trackRef, thumbRef]);
}

export function Table({
  size = 'md',
  glide = false,
  className = '',
  containerClassName = '',
  ariaLabel,
  children,
}) {
  const rootRef = useRef(null);
  const scrollerRef = useRef(null);
  const trackRef = useRef(null);
  const thumbRef = useRef(null);
  useOverlayScrollbar(rootRef, scrollerRef, trackRef, thumbRef);

  const tableEl = (
    <table
      aria-label={ariaLabel}
      data-glide={glide ? 'true' : undefined}
      className={`rb-table ${size === 'sm' ? 'rb-table-sm' : ''} ${className}`}
    >
      {children}
    </table>
  );

  return (
    <div ref={rootRef} className="rb-table-root relative isolate w-full">
      <div
        ref={scrollerRef}
        className={`rb-table-scroller w-full overflow-x-auto ${containerClassName}`}
      >
        {glide ? (
          <GlideList highlightClassName="bg-hover" barClassName="rounded-none">
            {tableEl}
          </GlideList>
        ) : (
          tableEl
        )}
      </div>
      <div
        ref={trackRef}
        aria-hidden
        className="rb-table-scroll-track absolute inset-x-1 -bottom-px z-raised hidden h-3"
      >
        <div
          ref={thumbRef}
          className="rb-table-scroll-thumb absolute inset-y-0 left-0 flex items-center"
        >
          <div className="rb-table-scroll-bar w-full" />
        </div>
      </div>
    </div>
  );
}

export function TableHeader({ className = '', children }) {
  return (
    <thead className={className}>
      <tr>{children}</tr>
    </thead>
  );
}

export function TableColumn({
  align = 'left',
  sortable = false,
  sortDirection = null, // 'asc' | 'desc' | null
  onSort,
  className = '',
  children,
}) {
  const ariaSort = sortable
    ? sortDirection === 'asc'
      ? 'ascending'
      : sortDirection === 'desc'
        ? 'descending'
        : 'none'
    : undefined;
  const alignCls =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

  const Icon =
    sortDirection === 'asc' ? ArrowUp : sortDirection === 'desc' ? ArrowDown : ArrowUpDown;

  return (
    <th scope="col" aria-sort={ariaSort} className={`${alignCls} ${className}`}>
      {sortable ? (
        <button
          type="button"
          onClick={onSort}
          data-active={sortDirection ? 'true' : undefined}
          className="rb-table-sort-btn group/sort"
        >
          <span>{children}</span>
          <Icon
            className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
              sortDirection
                ? 'opacity-100 text-ink'
                : 'opacity-40 group-hover/sort:opacity-80 text-ink-3'
            }`}
            strokeWidth={1.75}
            aria-hidden
          />
        </button>
      ) : (
        children
      )}
    </th>
  );
}

export function TableBody({ isBusy = false, className = '', children }) {
  return (
    <tbody aria-busy={isBusy || undefined} className={className}>
      {children}
    </tbody>
  );
}

export function TableRow({ className = '', children, ...props }) {
  return (
    <tr className={className} {...props}>
      {children}
    </tr>
  );
}

export function TableCell({ align = 'left', className = '', children, ...props }) {
  const alignCls =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  return (
    <td className={`${alignCls} ${className}`} {...props}>
      {children}
    </td>
  );
}
