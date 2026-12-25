import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import i18n, { syncHtmlLang } from './i18n/index.js';
import { hydrateBootContents } from './data/resource.js';
import { showBootError } from './bootError.js';
import './index.css';

// 应用启动时同步 <html lang>（如英文则 en，否则 zh-CN）。
syncHtmlLang(i18n.language);
// 预填 Worker 首屏 SSR 内联的目录数据（issue #162），首帧直出列表不闪骨架屏。
hydrateBootContents();

// 启动失败要能被看见：白屏兜底界面（友好提示 + 刷新；堆栈只在开发环境展开）。见 bootError.js。
window.addEventListener('error', (e) => showBootError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showBootError(e.reason));

// 首屏静态壳（构建期预渲染的「使用须知」，见 scripts/prerender-boot.mjs）：
// 它作为 #root 的兄弟节点原地存活，createRoot 不会碰它，因此不再需要搬迁 DOM
// （搬迁会触发重新布局/绘制并把 LCP 推迟到 JS 启动时刻）。已同意的访客由 boot.js
// 打了 boot-agreed，这里顺手移出 DOM；接管细节见 components/NoticeModal.jsx 的 adopted 分支。
const bootShell = document.getElementById('boot-shell');
if (bootShell && document.documentElement.classList.contains('boot-agreed')) {
  bootShell.remove();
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
