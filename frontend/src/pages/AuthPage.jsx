import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { BsCaretLeftFill, BsEyeFill, BsEyeSlashFill } from 'react-icons/bs';
import { SocialButton } from '../components/SocialButton.jsx';
import { API_BASE, getAuthProviders } from '../api.js';
import { errMsg } from '../utils.js';
import Toast from '../components/Toast.jsx';
import useMediaQuery from '../hooks/useMediaQuery.js';

// three.js 的 Silk 背景（521 KB 的独立 chunk）懒加载，并只在品牌面板真正可见时挂载。
// 面板是 `hidden sm:flex`，但 CSS 隐藏不会阻止 React 挂载——不判断断点的话，手机用户
// 照样要下载 521 KB 并创建一个 WebGL 上下文，去渲染一块看不见的区域。
const Silk = lazy(() => import('../components/Silk.jsx'));

/* ─────────────────────────────────────────────────────────
 * AUTH — 登录页。左侧 Silk 品牌面板常驻，右侧登录表单走 fade-up 过渡。
 * ───────────────────────────────────────────────────────── */

const FORM_ANIM = 'fade-up 400ms cubic-bezier(0.23,1,0.32,1) both';
const INPUT_CLS =
  'rb-auth-input w-full !rounded-[14px] border-0 bg-neutral-100 px-3.5 py-2.5 sm:py-3 text-sm text-neutral-900 transition-colors focus:outline-hidden';
const LABEL_CLS = 'mb-2 block text-xs font-medium text-neutral-700';
const SUBMIT_CLS =
  'mt-2 inline-flex w-full items-center justify-center gap-2 rounded-[14px] bg-brand-600 px-4 py-2.5 sm:py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60';

const SubmitButton = ({ loading, idleText, loadingText }) => (
  <button type="submit" disabled={loading} className={SUBMIT_CLS}>
    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
    {loading ? loadingText : idleText}
  </button>
);

function PasswordInput({ id, value, onChange, autoComplete }) {
  const { t } = useTranslation();
  const [showPwd, setShowPwd] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={showPwd ? 'text' : 'password'}
        className={`${INPUT_CLS} pr-11`}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setShowPwd((v) => !v)}
        aria-label={showPwd ? t('auth.pwdHide') : t('auth.pwdShow')}
        className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex w-8 h-8 items-center justify-center text-neutral-400 transition-colors hover:text-neutral-700"
      >
        {showPwd ? <BsEyeSlashFill className="w-4 h-4" /> : <BsEyeFill className="w-4 h-4" />}
      </button>
    </div>
  );
}

const AuthHeading = ({ title, sub }) => (
  <div className="mb-5">
    <h1 className="text-[20px] sm:text-[22px] font-semibold leading-tight tracking-tight text-neutral-900">
      {title}
    </h1>
    <p className="mt-1.5 sm:mt-2.5 text-[13px] sm:text-sm text-neutral-500">{sub}</p>
  </div>
);

function useSubmit(setErr) {
  const [busy, setBusy] = useState(false);
  const run = async (action, fallbackMsg, onSuccess) => {
    setErr('');
    setBusy(true);
    try {
      await action();
      onSuccess?.();
    } catch (error) {
      setErr(errMsg(error, fallbackMsg));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

const QQ_BRAND_CONFIG = {
  label: 'QQ',
  color: '#1EBAFC',
  icon: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-full w-full">
      <path
        fill="currentColor"
        d="M21.395 15.035a40 40 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a39 39 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673"
      />
    </svg>
  ),
};

const OAUTH_ERROR_KEYS = new Set([
  'oauth_denied',
  'oauth_state_invalid',
  'oauth_provider_unavailable',
  'oauth_exchange_failed',
  'oauth_profile_failed',
  'oauth_team_check_failed',
]);

function LoginForm() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [providers, setProviders] = useState([]);
  const { busy: loading, run } = useSubmit(setErr);

  useEffect(() => {
    const controller = new AbortController();
    getAuthProviders({ signal: controller.signal })
      .then((list) => setProviders(list))
      .catch(() => setProviders([]));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const oauthError = searchParams.get('oauth_error');
    if (!oauthError) return;
    const key = OAUTH_ERROR_KEYS.has(oauthError) ? oauthError : 'oauth_exchange_failed';
    setErr(t(`auth.oauthErrors.${key}`));
    const next = new URLSearchParams(searchParams);
    next.delete('oauth_error');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, t]);

  const onSubmit = (e) => {
    e.preventDefault();
    run(() => login(username, password), t('auth.loginFail'), () => nav('/'));
  };

  const hasGithub = providers.includes('github');
  const hasQq = providers.includes('qq');

  return (
    <div style={{ animation: FORM_ANIM }}>
      <AuthHeading title={t('auth.welcome')} sub={t('auth.welcomeSub')} />

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className={LABEL_CLS} htmlFor="login-username">
            {t('auth.usernameOrEmail')}
          </label>
          <input
            id="login-username"
            className={INPUT_CLS}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
            autoComplete="username"
          />
        </div>

        <div>
          <label className={LABEL_CLS} htmlFor="login-password">
            {t('auth.pwd')}
          </label>
          <PasswordInput
            id="login-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>

        {err && <Toast type="error" message={err} onClose={() => setErr('')} />}
        <SubmitButton
          loading={loading}
          idleText={t('auth.login')}
          loadingText={t('auth.loginLoading')}
        />
      </form>

      <div className="mt-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="h-px flex-1 bg-neutral-200" />
          <span className="text-xs text-neutral-400">{t('auth.orContinueWith')}</span>
          <span className="h-px flex-1 bg-neutral-200" />
        </div>
        <div className="flex flex-col gap-2.5">
          {hasGithub && (
            <SocialButton
              brand="github"
              appearance="black"
              fullWidth
              href={`${API_BASE}/auth/oauth/github/start`}
              className="!h-auto !rounded-[14px] px-4 py-2.5 sm:py-3"
            >
              {t('auth.githubLogin')}
            </SocialButton>
          )}
          {hasQq ? (
            <SocialButton
              brand="custom"
              config={QQ_BRAND_CONFIG}
              appearance="colorful"
              fullWidth
              href={`${API_BASE}/auth/oauth/qq/start`}
              className="!h-auto !rounded-[14px] px-4 py-2.5 sm:py-3"
            >
              {t('auth.qqLogin')}
            </SocialButton>
          ) : (
            <SocialButton
              brand="custom"
              config={QQ_BRAND_CONFIG}
              appearance="colorful"
              fullWidth
              disabled
              title={t('auth.qqComingSoon')}
              className="!h-auto !rounded-[14px] px-4 py-2.5 sm:py-3"
            >
              {t('auth.qqLoginSoon')}
            </SocialButton>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  const { t } = useTranslation();
  const showBrandPanel = useMediaQuery('(min-width: 640px)');

  return (
    <div className="flex min-h-[calc(100vh_-_24px)] items-center justify-center">
      <div className="relative mx-auto w-full max-w-[1100px] grid items-stretch overflow-hidden rounded-[14px] sm:h-[655px] sm:grid-cols-[1.15fr_1fr]">
        <div className="rb-dark relative z-0 hidden sm:flex sm:flex-col sm:justify-between p-12 overflow-hidden">
          <div className="absolute inset-0 -z-10">
            {showBrandPanel && (
              <Suspense fallback={null}>
                <Silk
                  speed={1}
                  scale={0.9}
                  color="#2d2d31"
                  noiseIntensity={0.8}
                  rotation={0}
                />
              </Suspense>
            )}
          </div>
          <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-black/20 via-transparent to-black/40" />
          <Link
            to="/"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-white/60 transition-colors hover:text-white"
          >
            <BsCaretLeftFill className="w-4 h-4" />
            {t('auth.backHome')}
          </Link>

          <div className="text-white">
            <h2 className="text-[40px] font-semibold leading-[1.1] tracking-tight">
              <span className="text-white/60">{t('auth.brandTitle1')}</span>
              <span className="text-white">{t('auth.brandTitle2')}</span>
              <br />
              <span className="text-white/60">{t('auth.brandTitle3')}</span>
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/65">
              {t('auth.brandSlogan')}
            </p>
          </div>
        </div>

        <div className="relative flex w-full items-center justify-center bg-white px-5 pt-6 pb-[76px] sm:px-14 sm:pt-0 sm:pb-14">
          <div className="w-full max-w-[360px]">
            <Link
              to="/"
              className="mb-4 sm:mb-8 inline-flex items-center gap-1.5 text-sm text-neutral-500 transition-colors hover:text-neutral-900 sm:hidden"
            >
              <BsCaretLeftFill className="w-4 h-4" />
              {t('auth.back')}
            </Link>

            <div className="mb-4 sm:mb-8 flex items-center justify-center gap-2.5">
              <img src="/favicon.png" alt={t('auth.brandAlt')} className="h-9 w-9 rounded-full object-cover" />
              <span className="text-[22px] sm:text-[26px] font-bold tracking-tight text-neutral-900">
                {t('auth.brandAlt')}
              </span>
            </div>

            <LoginForm />

            <p className="absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-neutral-400 sm:bottom-6">
              {t('auth.providedBy')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
