import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Music, RefreshCw } from 'lucide-react';
import { reportPreviewEvent } from './telemetry.js';

export default function MediaViewer({ url, file, name, isAudio, onDownload }) {
  const { t } = useTranslation();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(false);
  }, [url]);

  const handleError = () => {
    setError(true);
    reportPreviewEvent({
      file,
      viewer: isAudio ? 'audio' : 'video',
      event: 'error',
      detail: 'media_element_error',
    });
  };

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="text-sm text-ink-2">{t('preview.mediaFailed')}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setError(false);
              setAttempt((n) => n + 1);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-field hover:bg-hover text-ink text-ui font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {t('preview.reload')}
          </button>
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
      </div>
    );
  }

  if (isAudio) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-6 p-8">
        <div className="w-24 h-24 rounded-panel bg-field border border-line flex items-center justify-center text-brand-text shadow-raised">
          <Music className="w-12 h-12" />
        </div>
        <div className="text-sm font-medium text-ink max-w-md truncate text-center" title={name}>
          {name}
        </div>
        <audio
          key={`${url}-${attempt}`}
          src={url}
          controls
          preload="metadata"
          className="w-full max-w-md"
          onError={handleError}
        >
          {t('preview.audioUnsupported')}
        </audio>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex items-center justify-center p-4 bg-black/90">
      <video
        key={`${url}-${attempt}`}
        src={url}
        controls
        preload="metadata"
        playsInline
        className="max-h-full max-w-full rounded-control shadow-dialog"
        onError={handleError}
      >
        {t('preview.videoUnsupported')}
      </video>
    </div>
  );
}
