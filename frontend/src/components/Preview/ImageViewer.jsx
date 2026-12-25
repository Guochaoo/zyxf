import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, RefreshCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { reportPreviewEvent } from './telemetry.js';

const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
const clampScale = (v) => Math.min(Math.max(v, MIN_SCALE), MAX_SCALE);

function pointerDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export default function ImageViewer({ url, file, name, onDownload }) {
  const { t } = useTranslation();
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const containerRef = useRef(null);
  const pointersRef = useRef(new Map());
  const panOriginRef = useRef(null);
  const pinchRef = useRef(null);
  const lastTapRef = useRef(0);
  const scaleRef = useRef(scale);
  const posRef = useRef(pos);
  scaleRef.current = scale;
  posRef.current = pos;

  useEffect(() => {
    setLoading(true);
    setError(false);
    setScale(1);
    setRotation(0);
    setPos({ x: 0, y: 0 });
    pointersRef.current.clear();
    panOriginRef.current = null;
    pinchRef.current = null;
  }, [url]);

  const handleZoomIn = useCallback(() => setScale((s) => clampScale(s + 0.25)), []);
  const handleZoomOut = useCallback(() => setScale((s) => clampScale(s - 0.25)), []);
  const handleRotate = useCallback(() => setRotation((r) => (r + 90) % 360), []);
  const handleReset = useCallback(() => {
    setScale(1);
    setRotation(0);
    setPos({ x: 0, y: 0 });
  }, []);

  const toggleDoubleZoom = useCallback(() => {
    if (scaleRef.current > 1.05) {
      setScale(1);
      setPos({ x: 0, y: 0 });
    } else {
      setScale(2);
    }
  }, []);

  // React 合成 onWheel 在现代浏览器为 passive，无法 preventDefault；改用原生非被动监听
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setScale((s) => clampScale(s + delta));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // 桌面快捷键：+ / - / 0 / R
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleReset();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRotate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReset, handleRotate, handleZoomIn, handleZoomOut]);

  const handlePointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pts = [...pointersRef.current.values()];
    if (pts.length === 2) {
      pinchRef.current = {
        dist: pointerDistance(pts[0], pts[1]) || 1,
        baseScale: scaleRef.current,
      };
      panOriginRef.current = null;
      setDragging(false);
    } else if (pts.length === 1) {
      if (e.pointerType === 'touch') {
        const now = Date.now();
        if (now - lastTapRef.current < 280) {
          lastTapRef.current = 0;
          toggleDoubleZoom();
          return;
        }
        lastTapRef.current = now;
      }
      panOriginRef.current = {
        x: e.clientX - posRef.current.x,
        y: e.clientY - posRef.current.y,
      };
      setDragging(true);
    }
  };

  const handlePointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointersRef.current.values()];

    if (pts.length === 2 && pinchRef.current) {
      const dist = pointerDistance(pts[0], pts[1]);
      if (dist > 0) {
        setScale(clampScale(pinchRef.current.baseScale * (dist / pinchRef.current.dist)));
      }
      return;
    }

    if (pts.length === 1 && panOriginRef.current) {
      setPos({
        x: e.clientX - panOriginRef.current.x,
        y: e.clientY - panOriginRef.current.y,
      });
    }
  };

  const handlePointerUpOrCancel = (e) => {
    pointersRef.current.delete(e.pointerId);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const pts = [...pointersRef.current.values()];
    if (pts.length < 2) {
      pinchRef.current = null;
    }
    if (pts.length === 1) {
      panOriginRef.current = {
        x: pts[0].x - posRef.current.x,
        y: pts[0].y - posRef.current.y,
      };
      setDragging(true);
    } else {
      panOriginRef.current = null;
      setDragging(false);
    }
  };

  const isZoomed = scale > 1.01;

  return (
    <div
      ref={containerRef}
      data-preview-zoomed={isZoomed ? 'true' : 'false'}
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none bg-black/5 touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onDoubleClick={toggleDoubleZoom}
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
    >
      {/* 快捷操作浮动工具栏 */}
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-raised flex items-center gap-1.5 px-3 py-1.5 rounded-pill bg-surface/90 shadow-popover border border-line backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleZoomIn}
          className="p-1.5 rounded-pill text-ink-2 hover:text-ink hover:bg-hover transition-colors cursor-pointer"
          title={`${t('preview.zoomIn')} (+)`}
          aria-label={t('preview.zoomIn')}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          className="p-1.5 rounded-pill text-ink-2 hover:text-ink hover:bg-hover transition-colors cursor-pointer"
          title={`${t('preview.zoomOut')} (-)`}
          aria-label={t('preview.zoomOut')}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-meta tabular-nums text-ink-3 px-1 min-w-[3rem] text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          onClick={handleRotate}
          className="p-1.5 rounded-pill text-ink-2 hover:text-ink hover:bg-hover transition-colors cursor-pointer"
          title={`${t('preview.rotate')} (R)`}
          aria-label={t('preview.rotate')}
        >
          <RotateCw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="p-1.5 rounded-pill text-ink-2 hover:text-ink hover:bg-hover transition-colors cursor-pointer"
          title={`${t('preview.reset')} (0)`}
          aria-label={t('preview.reset')}
        >
          <RefreshCcw className="w-4 h-4" />
        </button>
      </div>

      {loading && !error && (
        <div className="absolute inset-0 flex items-center justify-center text-ink-3 gap-2">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      )}

      {error ? (
        <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="text-sm text-ink-2">{t('preview.imageFailed')}</div>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              className="flex items-center gap-2 px-4 py-2 rounded-control bg-ink hover:opacity-90 text-page text-ui font-medium transition-opacity cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('preview.downloadFile')}
            </button>
          )}
        </div>
      ) : (
        <img
          src={url}
          alt={name}
          onLoad={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setError(true);
            reportPreviewEvent({
              file,
              viewer: 'image',
              event: 'error',
              detail: 'image_load_error',
            });
          }}
          className="max-w-none transition-transform duration-75 ease-out pointer-events-none"
          style={{
            transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale}) rotate(${rotation}deg)`,
            maxHeight: scale === 1 ? '85%' : undefined,
            maxWidth: scale === 1 ? '85%' : undefined,
            objectFit: 'contain',
          }}
          draggable={false}
        />
      )}
    </div>
  );
}
