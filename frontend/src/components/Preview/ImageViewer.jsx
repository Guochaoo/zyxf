import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ZoomIn, ZoomOut, RotateCw, RefreshCcw, Download, Loader2 } from 'lucide-react';

export default function ImageViewer({ url, name, onDownload }) {
  const { t } = useTranslation();
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    setError(false);
    setScale(1);
    setRotation(0);
    setPos({ x: 0, y: 0 });
  }, [url]);

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.25, 4));
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.25, 0.25));
  const handleRotate = () => setRotation((r) => (r + 90) % 360);
  const handleReset = () => {
    setScale(1);
    setRotation(0);
    setPos({ x: 0, y: 0 });
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setScale((s) => Math.min(Math.max(s + delta, 0.25), 4));
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    setDragging(true);
    setDragStart({ x: e.clientX - pos.x, y: e.clientY - pos.y });
  };

  const handleMouseMove = (e) => {
    if (!dragging) return;
    setPos({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => setDragging(false);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none bg-black/5"
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
    >
      {/* 快捷操作浮动工具栏 */}
      <div
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface/90 shadow-lg border border-line backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={handleZoomIn}
          className="p-1.5 rounded-full text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          title={t('preview.zoomIn')}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={handleZoomOut}
          className="p-1.5 rounded-full text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          title={t('preview.zoomOut')}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="text-xs tabular-nums text-ink-3 px-1 min-w-[3rem] text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          onClick={handleRotate}
          className="p-1.5 rounded-full text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          title={t('preview.rotate')}
        >
          <RotateCw className="w-4 h-4" />
        </button>
        <button
          onClick={handleReset}
          className="p-1.5 rounded-full text-ink-2 hover:text-ink hover:bg-hover transition-colors"
          title={t('preview.reset')}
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
              onClick={onDownload}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors"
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
