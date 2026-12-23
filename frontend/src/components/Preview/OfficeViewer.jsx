import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, ExternalLink, Download } from 'lucide-react';

const OFFICE_TIMEOUT_MS = 12_000;

export default function OfficeViewer({ url, name, onDownload }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);

  // 微软官方在线文档预览服务地址
  const officeViewerUrl = `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`;

  useEffect(() => {
    setLoading(true);
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), OFFICE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [officeViewerUrl]);

  return (
    <div className="relative w-full h-full flex flex-col bg-surface">
      {/* 顶部辅助提示栏 */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-field/60 border-b border-line text-meta text-ink-3">
        <span>{t('preview.officePoweredBy')}</span>
        <div className="flex items-center gap-3">
          <a
            href={officeViewerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-brand-text hover:underline"
          >
            {t('preview.openInNewTab')} <ExternalLink className="w-3 h-3" />
          </a>
          {onDownload && (
            <button
              onClick={onDownload}
              className="flex items-center gap-1 text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" /> {t('preview.directDownload')}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 w-full h-full">
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-ink-3 gap-2.5 bg-surface z-raised p-4 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-brand-text" />
            <div className="text-meta">{t('preview.officeLoading')}</div>
            {slow && (
              <div className="mt-1 flex flex-col items-center gap-2">
                <div className="text-meta text-ink-2">{t('preview.officeSlowHint')}</div>
                {onDownload && (
                  <button
                    type="button"
                    onClick={onDownload}
                    className="inline-flex h-8 items-center gap-1.5 rounded-control bg-ink px-3 text-ui font-medium text-page hover:opacity-90 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {t('preview.directDownload')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <iframe
          src={officeViewerUrl}
          title={name}
          className="w-full h-full border-0"
          onLoad={() => {
            setLoading(false);
            setSlow(false);
          }}
          allowFullScreen
        />
      </div>
    </div>
  );
}
