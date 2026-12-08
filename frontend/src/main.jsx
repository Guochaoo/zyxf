import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import i18n, { syncHtmlLang } from './i18n/index.js';
import { showBootError } from './bootError.js';
import './index.css';

// 应用启动时同步 <html lang>（如英文则 en，否则 zh-CN）。
syncHtmlLang(i18n.language);

// 启动失败要能被看见：白屏兜底界面（友好提示 + 刷新；堆栈只在开发环境展开）。见 bootError.js。
window.addEventListener('error', (e) => showBootError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showBootError(e.reason));

// 首屏静态壳（构建期预渲染的「使用须知」，见 scripts/prerender-boot.mjs）：
// 它在 #root 里，而 createRoot 首次 commit 会把 #root 清空。**先把它挪到 body**——
// 若让 React 重画这张弹窗，那个新 paint 会把 LCP 直接推回到 JS 到齐的时刻，
// 预渲染就白做了。已同意的访客由 boot.js 打了 boot-agreed，壳直接扔掉。
// 接管细节（不再重复渲染弹窗）见 components/NoticeModal.jsx 的 adopted 分支。
const bootShell = document.getElementById('boot-shell');
if (bootShell) {
  if (document.documentElement.classList.contains('boot-agreed')) bootShell.remove();
  else document.body.appendChild(bootShell);
}

try {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <I18nextProvider i18n={i18n}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </I18nextProvider>
  );
} catch (err) {
  showBootError(err);
  throw err;
}
