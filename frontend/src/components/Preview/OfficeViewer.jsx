import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, ExternalLink, Download } from 'lucide-react';

export default function OfficeViewer({ url, name, onDownload }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);

  // 微软官方在线文档预览服务地址
  const officeViewerUrl = `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`;

  return (
    <div className="relative w-full h-full flex flex-col bg-surface">
      {/* 顶部辅助提示栏 */}
      <div className="shrink-0 flex items-center justify-between px-4 py-2 bg-field/60 border-b border-line text-xs text-ink-3">
        <span>{t('preview.officePoweredBy')}</span>
        <div className="flex items-center gap-3">
          <a
            href={officeViewerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-brand-600 hover:underline"
          >
            {t('preview.openInNewTab')} <ExternalLink className="w-3 h-3" />
          </a>
          {onDownload && (
            <button
              onClick={onDownload}
              className="flex items-center gap-1 text-ink-2 hover:text-ink transition-colors"
            >
              <Download className="w-3 h-3" /> {t('preview.directDownload')}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 w-full h-full">
        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-ink-3 gap-2 bg-surface z-10">
            <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
            <div className="text-xs">{t('preview.officeLoading')}</div>
          </div>
        )}

        <iframe
          src={officeViewerUrl}
          title={name}
          className="w-full h-full border-0"
          onLoad={() => setLoading(false)}
          allowFullScreen
        />
      </div>
    </div>
  );
}
