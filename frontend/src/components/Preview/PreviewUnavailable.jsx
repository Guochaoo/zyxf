import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

/**
 * PreviewUnavailable — 暂不支持在线预览的文件类型（如 .rar/.7z/.tar 等归档或未知二进制）
 * 的兜底提示与下载入口；各可预览类型加载失败时由对应 viewer 自行给出重试与下载按钮。
 */
export default function PreviewUnavailable({ onDownload }) {
  const { t } = useTranslation();
  return (
    <div className="h-full flex flex-col items-center justify-center text-ink-2 gap-3 p-8">
      <div className="text-3xl" aria-hidden>⚠️</div>
      <div className="text-sm text-center text-ink-2">{t('preview.unavailable')}</div>
      <button
        type="button"
        onClick={onDownload}
        className="flex items-center gap-2 px-4 py-2.5 rounded-control bg-ink hover:opacity-90 text-page text-ui font-medium transition-opacity cursor-pointer"
      >
        <Download className="w-4 h-4" />
        {t('preview.downloadFile')}
      </button>
    </div>
  );
}
