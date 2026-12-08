/* ---- 首屏预渲染壳的开关（经典 script：同步、在 <body> 之前执行）----
 *
 * 构建期把「使用须知」渲染进 index.html 的静态壳（scripts/prerender-boot.mjs）。
 * 这个脚本要赶在首次绘制前判定三件事，否则壳会“闪”：
 *   1. 已同意（localStorage）→ 整块隐藏，老访客不该看到一闪而过的遮罩；
 *   2. 语言 → 选中文 / 英文那一份；
 *   3. 主题 → 提前给 <html> 设 data-theme，暗色用户不再“先白后黑”。
 *
 * ⚠️ 这里的三个键名与源码重复（脚本必须是最小、无依赖的经典 script，没法 import）：
 *    usage-notice-v2-agreed → src/components/NoticeModal.jsx 的 STORAGE_KEY
 *    zyxf_lang             → src/i18n/index.js 的 LOCALE_KEY
 *    zyxf_theme            → src/ui.js 的 THEME_KEY
 *    src/test/bootShell.test.js 会检查三者是否漂移。
 */
(function () {
  var d = document.documentElement;
  var agreed = false;
  try {
    agreed = localStorage.getItem('usage-notice-v2-agreed') === '1';
    if (agreed) d.classList.add('boot-agreed');
    else d.classList.add('boot-notice');
    d.setAttribute('data-boot-lang', localStorage.getItem('zyxf_lang') === 'en' ? 'en' : 'zh');
    var theme = localStorage.getItem('zyxf_theme');
    var wantDark =
      theme === 'dark' ||
      (theme !== 'light' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    d.setAttribute('data-theme', wantDark ? 'dark' : 'light');
  } catch (e) {
    /* 隐私模式（storage 不可用）：按未同意 + 中文 + 亮色处理，React 接管后照常 */
    d.classList.add('boot-notice');
    d.setAttribute('data-theme', 'light');
  }

  // 静态壳上的「同意」按钮没有 React 事件：自己记状态、撤壳、解除滚动锁，否则用户
  // 点了没反应（此时 React 可能还没接管）。React 接管后壳已被移走；它自己的弹窗
  // 不会渲染（NoticeModal 的 adopted 分支），所以这段也不会有第二份按钮命中。
  document.addEventListener(
    'click',
    function (e) {
      var t = e.target;
      var btn = t && t.closest ? t.closest('#boot-shell .notice-agree') : null;
      if (!btn) return;
      try {
        localStorage.setItem('usage-notice-v2-agreed', '1');
      } catch (_) {
        /* ignore */
      }
      var shell = document.getElementById('boot-shell');
      if (shell) shell.remove();
      d.classList.remove('boot-notice');
    },
    true
  );
})();
