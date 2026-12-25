import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../auth.jsx';

export default function OAuthCallbackPage() {
  const { t } = useTranslation();
  const { completeOAuthLogin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const authCode = searchParams.get('auth_code');
    const bindProvider = searchParams.get('bind_provider');
    const bindStatus = searchParams.get('bind_status');
    if (!authCode) {
      navigate('/login?oauth_error=oauth_state_invalid', { replace: true });
      return;
    }

    completeOAuthLogin(authCode)
      .then(() => {
        if (bindProvider && bindStatus) {
          const qs = new URLSearchParams({
            bind_provider: bindProvider,
            bind_status: bindStatus,
          });
          navigate(`/?${qs.toString()}`, { replace: true });
        } else {
          navigate('/', { replace: true });
        }
      })
      .catch(() => {
        navigate('/login?oauth_error=oauth_exchange_failed', { replace: true });
      });
  }, [completeOAuthLogin, navigate, searchParams]);

  return (
    <div className="flex min-h-[calc(100vh_-_24px)] flex-col items-center justify-center gap-3 text-sm text-neutral-500">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span>{t('auth.oauthCompleting')}</span>
    </div>
  );
}
