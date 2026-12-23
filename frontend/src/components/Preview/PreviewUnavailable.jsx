import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, Sparkles } from 'lucide-react';

const FORKLEARN_URL = 'https://forklearn.ythqwq.xyz/?from=zyxf';

/**
 * PreviewUnavailable — 「暂不支持预览此类型」提示 + 下载按钮。
 * 对 .forklearn 互动课程包展示专属引导卡片。
 */
export default function PreviewUnavailable({ ext, onDownload }) {
  const { t } = useTranslation();
  const isForkLearn = String(ext || '').toLowerCase() === 'forklearn';

  if (isForkLearn) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-ink-2 gap-3 p-8 text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-card bg-green-soft text-green-text">
          <Sparkles className="w-6 h-6" />
        </span>
        <div className="text-base font-semibold text-ink">{t('preview.forklearnPackTitle')}</div>
        <div className="max-w-md text-ui text-ink-2">{t('preview.forklearnPackDesc')}</div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            onClick={onDownload}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-card bg-ink hover:opacity-90 text-page text-ui font-semibold transition-opacity cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {t('preview.downloadFile')}
          </button>
          <a
            href={FORKLEARN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-card bg-field hover:bg-hover text-ink text-ui font-medium transition-colors"
          >
            {t('forklearn.downloadApp')}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col items-center justify-center text-ink-2 gap-3 p-8">
      <div className="text-3xl">⚠️</div>
      <div className="text-sm text-center text-ink-2">{t('preview.unavailable')}</div>
      <button
        onClick={onDownload}
        className="flex items-center gap-2 px-4 py-2.5 rounded-card bg-ink hover:opacity-90 text-page text-ui font-semibold transition-opacity cursor-pointer"
      >
        <Download className="w-4 h-4" />
        {t('preview.downloadFile')}
      </button>
    </div>
  );
}
