import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Music } from 'lucide-react';

export default function MediaViewer({ url, name, isAudio, onDownload }) {
  const { t } = useTranslation();
  const [error, setError] = useState(false);

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="text-sm text-ink-2">{t('preview.mediaFailed')}</div>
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
    );
  }

  if (isAudio) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-6 p-8">
        <div className="w-24 h-24 rounded-2xl bg-brand-50 border border-brand-200/50 flex items-center justify-center text-brand-600 shadow-sm">
          <Music className="w-12 h-12" />
        </div>
        <div className="text-sm font-medium text-ink max-w-md truncate text-center" title={name}>
          {name}
        </div>
        <audio
          src={url}
          controls
          autoPlay
          className="w-full max-w-md"
          onError={() => setError(true)}
        >
          {t('preview.audioUnsupported')}
        </audio>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex items-center justify-center p-4 bg-black/90">
      <video
        src={url}
        controls
        autoPlay
        playsInline
        className="max-h-full max-w-full rounded-lg shadow-2xl"
        onError={() => setError(true)}
      >
        {t('preview.videoUnsupported')}
      </video>
    </div>
  );
}
