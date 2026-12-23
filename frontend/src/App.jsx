import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Route, Routes, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from './auth.jsx';
import BrowsePage from './pages/BrowsePage.jsx';
// 非首屏路由按需加载（BUG-21）：AuthPage 依赖 three（最大依赖），DashboardPage 依赖
// liveline，AboutPage 依赖 framer-motion——懒加载后这些都不进首屏 chunk。
const AuthPage = lazy(() => import('./pages/AuthPage.jsx'));
const OAuthCallbackPage = lazy(() => import('./pages/OAuthCallbackPage.jsx'));
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
// 公示栏：纯前端版式样例（数据在 pages/Disclosure/data.js），无重依赖，
// 同样懒加载——首屏不为它多下一个字节。
const DisclosurePage = lazy(() => import('./pages/DisclosurePage.jsx'));
const AdminPage = lazy(() => import('./pages/AdminPage.jsx'));
const SettingsModal = lazy(() => import('./components/SettingsModal.jsx'));
import { accountSubtitle } from './utils/roleLabels.js';
import StaggeredMenu from './components/StaggeredMenu.jsx';
import SearchBar from './components/SearchBar.jsx';
import FolderTree from './components/FolderTree.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import useTheme from './hooks/useTheme.js';
import useLocale from './hooks/useLocale.js';
import useMediaQuery from './hooks/useMediaQuery.js';
import { MEDIA_QUERIES } from './constants/layout.js';
import NoticeModal from './components/NoticeModal.jsx';
import { Toaster, toast } from './components/Toast.jsx';
import { RouteSkeleton } from './components/Skeleton.jsx';

// Social links shown in the menu footer, static (brand names are not translated).
const socialItems = [
  { label: 'Bilibili', link: 'https://space.bilibili.com/549612395' },
];

// 服务状态页（UptimeRobot 托管，外部站点）。菜单里用站外链接 + 小图标提示「会跳出去」。
const FORKLEARN_URL = 'https://forklearn.ythqwq.xyz/?from=zyxf';
const DZHZ_URL = 'https://dzhz.top/';
const STATUS_URL = 'https://stats.uptimerobot.com/dD0YPS6tpQ';

// 侧边栏开合的缓动曲线与时长。
// ⚠️ BUG-94：这两个值**必须**通过内联样式下发，不能拼进模板字符串当 Tailwind 类名
// （`lg:duration-[${SIDEBAR_MS}ms]`）——Tailwind 只静态扫描源码文本，插值处构建期不存在
// 字面量类名，规则从未生成，动画会静默退化成 `transition-*` 的默认 150ms + 默认缓动。
// 同理，别给「不总是需要过渡」的元素单独挂 transitionDuration：transition-property 的
// 初始值是 all，会把该元素所有可动画属性都带上过渡（BUG-112 的 padding 假入场会复发）。
import {
  EASE_COLLAPSE,
  SIDEBAR_FADE_DELAY_MS,
  SIDEBAR_FADE_IN_MS,
  SIDEBAR_MS,
} from './constants/motion.js';

const SIDEBAR_EASE = EASE_COLLAPSE;
const SIDEBAR_TRANSITION = {
  transitionDuration: `${SIDEBAR_MS}ms`,
  transitionTimingFunction: SIDEBAR_EASE,
};

export default function App() {
  const { t } = useTranslation();
  // 主题与语言按钮住在 StaggeredMenu 里；App 挂载时同步 <html lang>/<html data-theme> 与标题。
  useLocale();
  const { user, setUser, logout, ready, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const { pathname: pagePath, search: pageSearch } = useLocation();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState(undefined);
  const openSettings = useCallback((tab) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);
  useTheme();
  // Menus are language-reactive (labels come from the dictionary).
  const menuItems = useMemo(
    () => [
      { label: t('menu.library'), ariaLabel: t('menu.libraryAria'), link: '/' },
      { label: t('menu.dashboard'), ariaLabel: t('menu.dashboardAria'), link: '/dashboard' },
      { label: t('menu.disclosure'), ariaLabel: t('menu.disclosureAria'), link: '/disclosure' },
      { label: t('menu.about'), ariaLabel: t('menu.aboutAria'), link: '/about' },
      ...(isSuperAdmin
        ? [{ label: t('menu.admin'), ariaLabel: t('menu.adminAria'), link: '/admin' }]
        : []),
      {
        label: t('menu.forklearn'),
        ariaLabel: t('menu.forklearnAria'),
        link: FORKLEARN_URL,
        external: true,
        externalIcon: true,
      },
      {
        label: t('menu.dzhz'),
        ariaLabel: t('menu.dzhzAria'),
        link: DZHZ_URL,
        external: true,
        externalIcon: true,
      },
      {
        label: t('menu.status'),
        ariaLabel: t('menu.statusAria'),
        link: STATUS_URL,
        external: true,
        externalIcon: true,
      },
    ],
    [t, isSuperAdmin]
  );
  // Collapsible left rail (docs layout) on wide screens. Defaults open.
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // 手机端 CSS hidden 不会阻止 FolderTree 挂载和请求整棵目录树（/api/folders/tree），只在宽屏才挂载。
  const isDesktop = useMediaQuery(MEDIA_QUERIES.LG_UP);
  // 中列内边距是否处于「刚被手动开合过」的窗口内（见下方 animateLayoutOnce）。
  const [layoutAnimating, setLayoutAnimating] = useState(false);

  // 侧边栏开合的缓动曲线与时长见文件顶部 SIDEBAR_TRANSITION（BUG-94：走内联样式，
  // 不走 Tailwind 类名——插值类名 Tailwind 扫不到）。

  // 中列内边距的过渡**只在用户手动开合侧栏的那一下**启用：路由从别的页面进资料库时，
  // padding 会从 0 变成 266/316，若此时带着过渡类，就会被动画化成「两侧向中间收拢」的
  // 假入场动画（BUG-112）。所以过渡类由这里短暂置位，而不是常驻在 mainLayout 里。
  const layoutAnimTimer = useRef(null);
  const animateLayoutOnce = useCallback(() => {
    setLayoutAnimating(true);
    clearTimeout(layoutAnimTimer.current);
    layoutAnimTimer.current = setTimeout(() => setLayoutAnimating(false), SIDEBAR_MS + 80);
  }, []);
  useEffect(() => () => clearTimeout(layoutAnimTimer.current), []);
  const toggleSidebar = useCallback(() => {
    animateLayoutOnce();
    setSidebarOpen((v) => !v);
  }, [animateLayoutOnce]);
  const expandSidebar = useCallback(() => {
    animateLayoutOnce();
    setSidebarOpen(true);
  }, [animateLayoutOnce]);

  // Docs layout: brand + search + folder tree live in the left rail, which
  // appears on browse routes only. Other pages are standalone.
  const isBrowse = pagePath === '/' || pagePath.startsWith('/folder/');
  const isDashboard = pagePath === '/dashboard';
  const isAbout = pagePath === '/about';
  // 公示栏也是文档流独立页：铺满可用宽度，宽度由页面自己用 max-w-5xl 收窄
  // （读长文 / 看表格都需要比 7xl 更短的测量宽度）。
  const isDisclosure = pagePath === '/disclosure';
  const isAdminPage = pagePath === '/admin';
  const folderId = Number(pagePath.match(/^\/folder\/(\d+)/)?.[1]) || 0;

  // 绑定第三方登录回调跳回首页时弹出提示并清理 URL 参数。
  useEffect(() => {
    if (!pageSearch) return;
    const params = new URLSearchParams(pageSearch);
    const bindProvider = params.get('bind_provider');
    const bindStatus = params.get('bind_status');
    const oauthError = params.get('oauth_error');
    if (!bindProvider && !oauthError) return;

    if (bindProvider) {
      const label = bindProvider.toUpperCase();
      toast.success(
        bindStatus === 'already_bound'
          ? t('account.alreadyBound', { provider: label })
          : t('account.bindSuccess', { provider: label })
      );
      params.delete('bind_provider');
      params.delete('bind_status');
    }
    if (oauthError) {
      toast.error(t(`auth.oauthErrors.${oauthError}`, { defaultValue: t('auth.oauthErrors.oauth_exchange_failed') }));
      params.delete('oauth_error');
    }
    const qs = params.toString();
    navigate(`${pagePath}${qs ? `?${qs}` : ''}`, { replace: true });
  }, [navigate, pagePath, pageSearch, t]);

  // Bottom account card on the menu panel. Logged-in shows display name + role
  // and opens AccountModal when clicked; guests show a neutral "未登录" state.
  const account = useMemo(
    () =>
      user
        ? {
            name: user.display_name || user.username || t('app.account.defaultName'),
            subtitle: accountSubtitle(user, t),
            avatarText: (user.display_name || user.username || t('app.account.guestName')).slice(0, 1).toUpperCase(),
            avatarUrl: user.avatar_url || null,
            onManage: () => openSettings('profile'),
            onSettings: () => openSettings('profile'),
            onLogout: logout,
          }
        : {
            name: t('app.account.guestName'),
            subtitle: t('app.account.guestSub'),
            guest: true,
            avatarText: '',
            onSettings: () => openSettings('appearance'),
            onLogin: () => navigate('/login'),
          },
    [user, logout, navigate, openSettings, t]
  );

  const brand = useMemo(
    () => (
      <Link to="/" className="flex items-center gap-2 shrink-0 hover:text-brand-500">
        <img
          src="/favicon.png"
          alt=""
          aria-hidden="true"
          className="w-7 h-7 rounded-full object-cover"
        />
        <span className="rb-brand-title whitespace-nowrap">{t('app.brand')}</span>
      </Link>
    ),
    [t]
  );

  // 资料库标题行右侧的侧边栏开关按钮。展开时常驻侧边栏内（显示 PanelLeftClose，
  // 点击收起）；收起时由左上角浮动按钮接管（显示 PanelLeftOpen，点击展开）。
  // 图标刻意做细（1.7 线宽、18px），颜色偏浅，避免显得粗重。
  const sidebarToggle = (className) => (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={sidebarOpen ? t('app.collapsedSidebar') : t('app.expandSidebar')}
      aria-pressed={sidebarOpen}
      title={sidebarOpen ? t('app.collapsedSidebar') : t('app.expandSidebar')}
      className={`flex items-center justify-center rounded-sm text-ink-3 transition-colors duration-fast hover:bg-hover hover:text-ink ${className}`}
    >
      <PanelLeftClose className="h-[18px] w-[18px]" strokeWidth={1.7} />
    </button>
  );

  // Middle-column layout: browse routes flank the fixed rails; dashboard &
  // about fill the viewport width; everything else is a centered column.
  let mainLayout;
  if (isBrowse) {
    // 宽屏为「左树 + 中列表」两栏结构（右栏知识图谱已移除）。
    // 收起态左侧归零，由 BrowsePage 工具栏自行让开左上角浮动展开按钮。
    mainLayout = `w-full ${
      sidebarOpen ? 'lg:pl-[266px]' : 'lg:pl-0'
    } ${layoutAnimating ? 'lg:transition-[padding]' : ''}`;
  } else if (isDashboard || isAbout || isDisclosure || isAdminPage) {
    mainLayout = 'mx-auto w-full';
  } else {
    mainLayout = 'mx-auto w-full max-w-7xl';
  }

  // ---- Document title ----
  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  if (!ready) {
    return (
      <div className="app-theme min-h-full bg-page px-4 pt-4 sm:pt-[11px]">
        <div className="mx-auto w-full max-w-4xl">
          <RouteSkeleton label={t('app.loading')} />
        </div>
      </div>
    );
  }

  return (
    // data-sidebar 供中列内部的元素按开合态调布局（工具栏要让开收起后左上角的浮动按钮，
    // 见 BrowsePage 工具栏的 [.app-theme[data-sidebar='collapsed']_&]:lg:pl-[46px]）。
    <div
      className="app-theme min-h-full flex flex-col relative bg-page"
      data-sidebar={sidebarOpen ? 'open' : 'collapsed'}
    >
      {/* Mobile-only brand row on browse pages (no topbar on any layout) */}
      {isBrowse && (
        <div className="flex h-14 items-center px-4 lg:hidden">
          {brand}
        </div>
      )}
      {isBrowse && (
        <div className="mx-auto mt-3 flex w-[92%] justify-center lg:hidden">
          <SearchBar />
        </div>
      )}

      {/* Docs layout: three columns on wide screens.
          Left rail = folder tree, right column = knowledge graph. Both are
          position:fixed to the viewport edges so they never move while the
          page scrolls (sticky rails drift at scroll extremes).
          开合用 transform:translateX 滑入/滑出（非线性缓动），而非瞬间显隐。 */}
      {isBrowse && (
        <div
          className={`hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-10 lg:flex lg:flex-col lg:gap-4 lg:overflow-hidden lg:bg-[var(--app-sidebar)] lg:px-4 lg:pt-[11px] lg:w-[250px] ${
            sidebarOpen ? 'lg:translate-x-0' : 'lg:-translate-x-full'
          } transition-transform will-change-transform ${
            sidebarOpen ? 'lg:pointer-events-auto' : 'lg:pointer-events-none'
          }`}
          style={SIDEBAR_TRANSITION}
        >
          {/* 34px-high row keeps the brand aligned with the middle toolbar (41px center). */}
          <div className="flex h-[34px] items-center justify-between gap-2">
            {brand}
            <span
              className={`transition-opacity ${
                sidebarOpen ? 'opacity-100' : 'opacity-0'
              }`}
              style={SIDEBAR_TRANSITION}
            >
              {sidebarToggle('shrink-0 h-7 w-7')}
            </span>
          </div>
          {isDesktop && <FolderTree currentId={folderId} />}
        </div>
      )}
      {/* 折叠后，左上角浮现一个固定的「展开侧边栏」按钮；展开时它淡出消失，
          避免与侧边栏内的收起按钮同时出现。
          让开它的是工具栏那一行自己（BrowsePage 按 data-sidebar 加 lg:pl-[32px]），
          不是整列内边距——整列右移会让文件列表左侧空出一条。
          横向 x=2 + 工具栏 32px 一起让按钮居中于这段留白：按钮占 2~30，
          于是「页面左缘 → 按钮左缘」2px 与「按钮右缘 → 搜索胶囊左缘（32）」2px 相等。
          ⚠️ 别改成 left: calc(50% - 14px)：fixed 元素的百分比参照视口，不是这段留白，
          按钮会被推到屏幕中间（实测 x≈779）。

          ⚠️ 淡入必须等左轨滑走：左轨从 x=0 滑到 -250 要 320ms，中途会扫过本按钮所在的
          2~30。若照常瞬间淡入，前 ~130ms 是「半透明的本按钮 + 正在外滑的收起按钮」
          叠在浅色轨道底上，两个图标同时可见 —— 这就是点击收起时的闪动。所以给淡入挂
          SIDEBAR_MS 的延迟（左轨滑完才出现），淡出不加延迟（展开时随左轨滑入一起消失，
          不残留）。勿用 transition-all：属性初始值是 all，会把 left 也带上过渡，
          悬停改样式时按钮会横向漂移。 */}
      {isBrowse && (
        <button
          type="button"
          onClick={expandSidebar}
          aria-label={t('app.expandSidebar')}
          title={t('app.expandSidebar')}
          aria-hidden={sidebarOpen}
          tabIndex={sidebarOpen ? -1 : 0}
          className={`fixed left-[2px] top-[13px] z-sticky hidden lg:flex h-7 w-7 items-center justify-center rounded-sm text-ink-3 hover:bg-hover hover:text-ink ${
            sidebarOpen ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
          }`}
          style={{
            ...SIDEBAR_TRANSITION,
            transitionProperty: 'opacity',
            transitionDuration: `${sidebarOpen ? SIDEBAR_MS : SIDEBAR_FADE_IN_MS}ms`,
            transitionDelay: sidebarOpen ? '0ms' : `${SIDEBAR_FADE_DELAY_MS}ms`,
          }}
        >
          <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </button>
      )}
      <main
        className={`min-w-0 overflow-x-hidden ${
          // 统计面板 / 公示栏 / 关于我们都用同一个「logo + 页面名」页头
          // （components/PageTitle），统一用固定的 pt-[11px] 把它按到与资料库左栏
          // 品牌行同一水平线；登录注册页走自己的版式，用下面那档内边距。
          isDashboard || isDisclosure || isAbout || isAdminPage
            ? 'px-4 pt-[11px] pb-6'
            : 'px-3 pt-4 pb-2 sm:px-4 sm:pt-[10.5px] sm:pb-2'
        } ${mainLayout}`}
        // 中列 padding 与左栏轨道同步成 320ms（BUG-94 补充），且只在手动开合窗口内挂
        // transition-property:padding——绝不能只给 transitionDuration：property 的初始值
        // 是 all，会把路由切换时的 padding 变化也动画成假入场（BUG-112 复发）。
        style={layoutAnimating ? { transitionProperty: 'padding', ...SIDEBAR_TRANSITION } : undefined}
      >
        {/* 路由出口的 ErrorBoundary（IMPROVE-55）：懒 chunk 加载失败或页面渲染抛错
            不再整树卸载白屏，给出可原地重试的界面。包在 Suspense 外层（标准顺序），
            挂起走 Suspense 的 fallback、抛错走这里。 */}
        <ErrorBoundary>
          <Suspense fallback={<RouteSkeleton label={t('app.loading')} />}>
            <Routes>
              <Route path="/" element={<BrowsePage />} />
              <Route path="/folder/:id" element={<BrowsePage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/disclosure" element={<DisclosurePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/auth/callback" element={<OAuthCallbackPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <StaggeredMenu
        position="right"
        items={menuItems}
        socialItems={socialItems}
        account={account}
        displaySocials
        displayItemNumbering={false}
        menuButtonColor="#ffffff"
        openMenuButtonColor="#ffffff"
        changeMenuColorOnOpen
        accentColor="#5227FF"
        colors={['#B497CF', '#5227FF']}
        isFixed
      />

      {/* 首次访问的注意清单弹窗：同意后写入 localStorage 才放行站点操作。 */}
      <NoticeModal />
      {/* 全局右下角轻提示栈（任意模块可直接调用 toast.success / error / info / warning）。 */}
      <Toaster position="bottom-end" />
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            user={user}
            defaultTab={settingsTab}
            onClose={() => setSettingsOpen(false)}
            onUserChange={setUser}
          />
        </Suspense>
      )}
    </div>
  );
}
