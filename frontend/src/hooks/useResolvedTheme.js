import { useSyncExternalStore } from 'react';

/**
 * 读取**当前实际生效**的主题（'light' | 'dark'），并随 `<html data-theme>` 变化自动更新。
 *
 * 直接订阅 `<html data-theme>` 可避免各处额外订阅系统媒体查询，画布类组件
 * （liveline 的 axis 配色）只关心最终解析后的 'light' | 'dark'。
 */

function subscribe(onChange) {
  const root = document.documentElement;
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function getSnapshot() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

// 没有 DOM 时（SSR / 测试环境）退化为亮色，与 index.html 的默认一致。
function getServerSnapshot() {
  return 'light';
}

export default function useResolvedTheme() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
