import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const backendSrc = fileURLToPath(new URL('../backend/src/', import.meta.url));

export default defineConfig({
  plugins: [tailwindcss(), react()],
  resolve: {
    // IMPROVE-19：扩展名分类表以**后端白名单为唯一来源**。extPolicy.js 是纯数据模块
    // （无 node 依赖），前端直接读它，不再手抄副本；改名后构建期即报错，不会静默漂移。
    alias: { '@backend': backendSrc },
  },
  build: {
    rollupOptions: {
      output: {
        // 把体积大且稳定的第三方库拆成独立 chunk（BUG-21）：既缩小首屏入口，
        // 也让这些不常变的库独立缓存，业务代码更新时不必重新下载。
        // gsap 与 framer-motion 分开（IMPROVE-23）：前者由 StaggeredMenu 动态 import，
        // 合并进同一个 chunk 会让「打开页面」顺带预加载 gsap。
        manualChunks(id) {
          if (id.includes('node_modules/three') || id.includes('node_modules\\three')) return 'three';
          if (id.includes('node_modules/d3-force')) return 'graph';
          // ⚠️ framer-motion **不能**单独成 chunk（2026-12）：它只有懒加载的 AboutPage 用，
          // 但 rolldown 会把共享的 react/jsx-runtime 并进这个 manual chunk，于是每个
          // chunk（含入口）都要 `import` 它来拿 jsx-runtime —— 入口因此同步预载了整个
          // framer-motion（37 KB br，占首屏 JS 的 20%），懒加载等于白做。不指定时它会
          // 落进 AboutPage 自己的 chunk，首屏自然就没了。改回独立 chunk 前先看
          // dist/index.html 的 modulepreload 里有没有 motion-*.js。
          if (id.includes('node_modules/gsap')) return 'gsap';
          // React 核心必须单独成 chunk（IMPROVE-43）：不显式指定时 rollup 会把它塞进
          // 「第一个用到它的 manual chunk」——历史上先落进 markdown、把图谱改成懒加载后
          // 又落进 motion。入口为了拿 React 就得同步 import 那个 chunk，Vite 随即把它写成
          // modulepreload，懒加载等于白做。固定到 'react' 之后 motion / graph 才真正只在
          // 需要时下载。
          // ⚠️ 正则带尾斜杠是有意的：`includes('react')` 会误吞 react-router-dom /
          // react-i18next / react-icons / lucide-react。
          if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          return undefined;
        },
      },
    },
  },
  server: {
    host: true, // listen on 0.0.0.0 so phones on the same LAN can connect
    port: 5173,
    watch: {
      // BUG-38：编辑器/agent 工具常以「临时文件 + 原子替换」的方式写源码，会在
      // 被改文件旁留下 `<file>.<pid>.<guid>.tmpdir/xxx.tmp`。这类路径寿命只有几毫秒，
      // Vite 的 watcher 一旦抢在它被删除前监听就会抛 EBUSY，且该错误是 FSWatcher 的
      // 'error' 事件——未捕获，会直接**让整个 dev server 退出**。忽略这些模式即可。
      ignored: ['**/*.tmpdir/**', '**/*.tmp', '**/.*.tmpdir/**'],
    },
    proxy: {
      // 用 127.0.0.1 而非 localhost：后端默认只绑 IPv4 回环（HOST=127.0.0.1），
      // 而 localhost 在 Node 里优先解析为 ::1，会让每次代理请求先白试一次 IPv6；
      // 在不启用 autoSelectFamily 的环境下则会直接连不上。nginx 那边同样用 127.0.0.1。
      '/api': 'http://127.0.0.1:4000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: false,
    server: {
      deps: {
        inline: ['axios'],
      },
    },
  },
});
