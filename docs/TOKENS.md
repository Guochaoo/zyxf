# TOKENS.md — 全仓设计令牌与常量真值表

> **单一真值源原则**：值只在一处定义，代码只引用名字，约束靠测试守住。
>
> - **CSS 变量唯一定义源**：[tokens.css](file:///f:/Code/zyxf/frontend/src/styles/tokens.css)（经 [tailwind.config.js](file:///f:/Code/zyxf/frontend/tailwind.config.js) 映射为语义类）
> - **前端 JS 常量**：`frontend/src/constants/{layout,motion,interaction,routes,storageKeys,events}.js`
> - **后端与共享常量**：[worker/src/constants.js](file:///f:/Code/zyxf/worker/src/constants.js)（前端经 `@worker/constants.js` 别名复用）
> - **自动门禁**：[tokens.test.js](file:///f:/Code/zyxf/frontend/src/test/tokens.test.js)
> - **设计哲学与页面规范**：[DESIGN.md](file:///f:/Code/zyxf/docs/DESIGN.md)

---

## 1. 色彩（Color）

### 1.1 中性表面、文字与交互态

| 语义名 | Tailwind 类 | 亮色 (`:root`) | 暗色 (`[data-theme='dark']`) | 用途 |
|--------|-------------|---------------|------------------------------|------|
| `--ink` | `text-ink` / `bg-ink` | `#171717` | `#ededed` | 正文、标题、主按钮底色 |
| `--ink-2` | `text-ink-2` | `rgba(23,23,23,.65)` | `rgba(237,237,237,.65)` | 次级文字、表头、树行、图标 |
| `--ink-3` | `text-ink-3` | `rgba(23,23,23,.45)` | `rgba(237,237,237,.45)` | 三级文字、占位符、日期、加载态 |
| `--page` | `bg-page` / `text-page` | `#f8f8f8` | `#161616` | 页面背景、反色主按钮文字 |
| `--surface` | `bg-surface` | `#ffffff` | `#1e1e1e` | 卡片、弹窗、输入框底色 |
| `--inset` | `bg-inset` | `#f7f8f9` | `#222222` | 内嵌绘图区、树选中项 |
| `--app-sidebar` | — | `#ececee` | `#1a1a1a` | 资料库左栏 |
| `--field` | `bg-field` | `#efefef` | `#282828` | 表头、分段底槽、热力图空格 |
| `--hover` | `hover:bg-hover` | `rgba(23,23,23,.05)` | `rgba(255,255,255,.06)` | 列表行、选项、图标按钮 hover |
| `--hover-strong` | `hover:bg-hover-strong` | `rgba(23,23,23,.09)` | `rgba(255,255,255,.10)` | 次级操作强调 hover |
| `--line` | `border-line` | `rgba(23,23,23,.08)` | `rgba(255,255,255,.10)` | 细分割线 |
| `--line-strong` | `border-line-strong` | `rgba(23,23,23,.14)` | `rgba(255,255,255,.16)` | 表单 hairline、图谱节点边 |
| `--tree-guide` | — | `#d1d1d4` | `#3a3a3d` | 目录树导轨与弧形分支（不透明实色防叠加发黑） |
| `--focus-ring` | — | `hsla(212,100%,48%,1)` | 同亮色 | 键盘焦点环（仅按钮/链接） |
| `--brand-text` | `text-brand-text` | `#0068d6` | `#7cb8ff` | 文本链接、加载 spinner |

### 1.2 成对状态色与图表色

| 族别 | 原色 | 软底 (`*-soft`) | 亮色文字 (`*-text`) | 暗色文字 (`*-text`) | 用途 |
|------|------|----------------|--------------------|--------------------|------|
| 下载/信息 | `--accent` `#3d9aff` | `14%` mix `--surface` | `#124fff` | `#7cb8ff` | 下载热力图、info Toast |
| 上传/警告 | `--orange` `#f68f3c` | `14%` mix `--surface` | `#b45309` | `#ffb066` | 上传徽章、warning Toast |
| 今日/错误 | `--red` `#ee5c61` | `12%` mix `--surface` | `#d10d0d` | `#ff7b80` | 今日徽章、错误胶囊、error Toast、退出 |
| 存储/成功 | `--green` `#3fae6b` | `14%` mix `--surface` | `#1f7a40` | `#62d18d` | 存储徽章、进度完成、success Toast、登录 |

- 图表扩展：`--chart-5` `#8b5cf6` · `--chart-6` `#14b8a6` · `--chart-track` `var(--field)` · `--chart-cursor` `rgba(23,23,23,.14)` / 暗色 `rgba(237,237,237,.18)`。
- 知识图谱：`--kg-label-stroke` `#ffffff` / 暗色 `transparent`。
- **自有例外（隔离区，禁止扩散）**：`--sm-accent` `#5227ff`（暗色文字 `--sm-accent-text` `#a78bfa`）、AI 搜索卡 `--rb-ai-c1…c6` 彩虹流光；全部业务弹窗（`UploadDialog` / `NamePromptDialog` / `RenameDialog` / `ConfirmDialog`）已统一复用 [Modal.jsx](file:///f:/Code/zyxf/frontend/src/components/Modal.jsx) 并走全语义令牌适配暗色，`tailwind.config.js` 的静态 `slate` 色阶已移除。

### 1.3 文件大小标签 Chip（`--chip-*-{bg,fg}`，小→大 6 档）

| 档位 | 色名 | 亮色底 / 字 | 暗色底 / 字 |
|------|------|------------|------------|
| 0 | `lime` | `#e4f8c0` / `#3c6300` | `rgba(25,46,3,.65)` / `#9ae600` |
| 1 | `cyan` | `#cefafe` / `#155e75` | `rgba(8,51,68,.65)` / `#22d3ee` |
| 2 | `blue` | `#dbeafe` / `#1e40af` | `rgba(23,37,84,.65)` / `#93c5fd` |
| 3 | `purple` | `#f3e8ff` / `#6b21a8` | `rgba(59,7,100,.55)` / `#d8b4fe` |
| 4 | `orange` | `#ffedd5` / `#9a3412` | `rgba(67,20,7,.65)` / `#fdba74` |
| 5 | `rose` | `#ffe4e6` / `#9f1239` | `rgba(76,5,25,.65)` / `#fb7185` |

### 1.4 文件上传弹窗 UploadDialog（借鉴 BoardUI `FileUpload`）

| 语义名 | 亮色 (`:root`) | 暗色 (`[data-theme='dark']`) | 用途 |
|--------|---------------|------------------------------|------|
| `--upload-icon-bg` | `#ffffff` | `rgba(255,255,255,.08)` | 拖拽区中央圆形云图标底色 |
| `--upload-ring` | `#0a72ef` | `#3d9aff` | 拖拽高亮描边与周边进度环 |
| `--upload-badge-bg` | `#0068d6` | `#7cb8ff` | 顶部百分比徽章底色 |
| `--upload-badge-fg` | `#ffffff` | `#141414` | 顶部百分比徽章文字 |

---

## 2. 排版（Typography）

| 语义名 | 字号 / 行高 / 字距 | 说明 |
|--------|-------------------|------|
| `text-micro` | `10px / 12px` | 热力图轴、图表时间戳 |
| `text-caption` | `11px / 15px` (`+0.018em`) | 徽章、图表提示、状态位、注脚 |
| `text-meta` | `12px / 16px` (`+0.012em`) | 表头、日期、大小胶囊、卡片标题 |
| `text-ui` | `13px / 18px` | 工具栏按钮、次级正文、弹窗选项 |
| `text-body` | `14px / 20px` | 正文、文件行、目录树行、主按钮 |
| `text-title` | `17px / 20px` (`-0.01em`) | 品牌名、区块标题、度量数字 |

- 字重只用 3 档：`400` 正文 / `500` 交互 / `600` 标题。数字统一 `tabular-nums`。
- 全站不加载 web 字体，使用系统黑体栈。
- 以上 6 档已全量收口并纳入 [tokens.test.js](file:///f:/Code/zyxf/frontend/src/test/tokens.test.js) 门禁，禁止新增 `text-[10|11|12|13|14|17px]`（`10.5/11.5/12.5px` 微调、`8px` 微徽章与 `20/22/40px` 大标题属既有保留）。

---

## 3. 圆角（Radius）

| 语义名 | CSS 变量 | Tailwind | 值 | 用途 |
|--------|----------|----------|----|------|
| 超小 | `--radius-xs` | `rounded-xs` | `4px` | 行内小按钮、进度条 |
| 小 | `--radius-sm` | `rounded-sm` | `6px` | ghost 按钮、表单控件、树行、大小胶囊、图标按钮 |
| 内嵌 | `--radius-control` | `rounded-control` | `10px` | 内嵌面板、图表提示、偏好按钮 |
| 卡片 | `--radius-card` | `rounded-card` | `12px` | Dashboard 卡片、AI 搜索卡外框 |
| 面板/主按钮 | `--radius-panel` | `rounded-panel` | `14px` | 主按钮、工具栏按钮、搜索胶囊、下拉、浏览页大卡、Modal |
| 胶囊 | `--radius-pill` | `rounded-pill` | `9999px` | 分段胶囊、徽章圆底、滚动条滑块 |

> 特例：热力图方格 `2px`；AI 搜索卡内层 `10.5px`（同心圆角：`12 - 1.5`）。

---

## 4. 阴影与海拔（Elevation）

| 语义名 | CSS 变量 | Tailwind | 用途 |
|--------|----------|----------|------|
| 提拉 | `--shadow-raised` | `shadow-raised` / `shadow-btn` | 提拉胶囊、刷新按钮、全屏关闭按钮 |
| 细环 | `--shadow-hairline` | `shadow-hairline` | 轻量描边 |
| 卡片弹窗 | `--shadow-card` | `.rb-card` | 上传 / 重命名 / 确认 / 命名弹窗 |
| 浮层提示 | `--shadow-popover` | `shadow-popover` | 图表 tooltip |
| 模态框 | `--shadow-dialog` | `shadow-dialog` | 使用须知、全屏知识图谱、通用 `Modal`（上传 / 新建 / 重命名 / 确认） |
| 通知 | `--shadow-toast` | `shadow-toast` | 右下角 `Toaster` / `Toast` 轻提示卡 |

---

## 5. Z-Index 层叠栈（全仓唯一顺序表）

| 语义名 | CSS 变量 | Tailwind | 值 | 归属 |
|--------|----------|----------|----|------|
| 底层 | `--z-base` | `z-base` | `0` | 装饰层（AI 泛光等） |
| 抬起 | `--z-raised` | `z-raised` | `10` | 卡片内叠层、弹窗关闭按钮 |
| 固定 | `--z-sticky` | `z-sticky` | `20` | 侧栏浮动展开按钮、搜索容器 |
| 菜单 | `--z-menu` | `z-menu` | `40` | `StaggeredMenu` 常规包装层 |
| 浮层 | `--z-popover` | `z-popover` | `60` | 搜索下拉框（Portal） |
| 弹窗 | `--z-modal` | `z-modal` | `80` | 上传弹窗、预览弹窗、图谱全屏弹窗 |
| 确认 | `--z-confirm` | `z-confirm` | `100` | 二次确认、重命名、新建文件夹 |
| 通知 | `--z-toast` | `z-toast` | `120` | 全局 `Toast`（高于普通弹窗） |
| 门禁 | `--z-gate` | `z-gate` | `200` | `NoticeModal` 首屏使用须知 |

---

## 6. 毛玻璃、遮罩与动效

| 分类 | 语义名 | 值 | 用途 |
|------|--------|----|------|
| 模糊 | `--blur-backdrop` / `--blur-halo` / `--blur-panel` / `--blur-popover` | `5px` / `7px` / `12px` / `16px` | 全屏遮罩 / AI 泛光 / 菜单面板 / 搜索下拉 |
| 遮罩 | `--frost-backdrop-bg` | 白 `46%` / 黑 `46%` | 磨砂遮罩 |
| 遮罩 | `--scrim-soft` / `--scrim-strong` / `--modal-backdrop` | 黑 `35%` / 黑 `60%` / 亮 `42%`·暗 `64%` | 轻量遮罩 / 预览遮罩 / 通用 `Modal` 磨砂遮罩 |
| 缓动 | `--ease-out` (`EASE_COLLAPSE`) | `cubic-bezier(0.22, 1, 0.36, 1)` | 侧栏、排序、图谱、浮层主缓动 |
| 时长 | `--duration-fast` / `normal` / `panel` / `chart` / `slow` | `150` / `200` / `320` / `360` / `500ms` | 微反馈 / 按钮 / 侧栏 / 图表排序 / 进度 |

> JS 同步动画必须通过 `frontend/src/constants/motion.js` 内联 `style` 下发，**禁止**拼接 Tailwind 模板字符串类名（防 BUG-94）。

---

## 7. 布局与断点

| 常量 | 值 | 说明 |
|------|----|------|
| `--sidebar-w` / `SIDEBAR_W` | `250px` | 资料库左栏宽度 |
| `--right-rail-w` / `RIGHT_RAIL_W` | `300px` | 资料库右栏宽度 |
| `--toolbar-h` / `TOOLBAR_H` | `34px` | 工具栏与搜索胶囊高度 |
| `GRAPH_H` | `258px` | 右栏知识图谱默认高度 |
| `BREAKPOINTS` | `sm: 640` / `md: 768` / `lg: 1100` (`68.75rem`) | 三栏与菜单收窄断点 |

---

## 8. 工程常量与契约（非设计）

### 8.1 后端与共享常量 (`worker/src/constants.js`)

| 常量名 | 值 | 用途 |
|--------|----|------|
| `DAY_MS` | `86_400_000` | 一天毫秒数（前后端共用） |
| `DEFAULT_WORKERS_AI_MODEL` | `'@cf/zai-org/glm-4.7-flash'` | 默认 Workers AI 模型 |
| `MAX_QUERY_LEN` | `64` | 搜索关键词最大长度（`search.js` / `chat.js` 共用） |
| `PATH_PENALTY` | `60` | 仅命中路径时的检索扣分（`search.js` / `chat.js` 共用） |
| `MAX_PINYIN_QUERY_LEN` | `32` | 拼音展开查询上限 |
| `MAX_MESSAGE_LEN` | `500` | AI 对话单条输入上限 |
| `MAX_HISTORY` | `8` | AI 上下文最大条数 |
| `MAX_TOOL_ROUNDS` | `2` | AI 工具调用最大轮次 |
| `TOOL_RESULT_LIMIT` | `8` | AI 单次检索返回上限 |
| `MAX_UPLOAD_BYTES` | `104_857_600` (100 MB) | 单次上传体积上限 |
| `FOLDER_BATCH_SIZE` | `50` | 递归文件夹统计分批大小 |
| `STATS_TOP_DOWNLOADS_LIMIT` / `STATS_RECENT_LIMIT` / `STATS_TYPE_LIMIT` | `10` / `8` / `8` | 统计面板榜单与分布条数上限 |
| `TREE_CACHE_TTL_SEC` / `STATS_CACHE_TTL_SEC` | `60` / `30` | 目录树与统计面板边缘缓存 TTL |
| `CORS_MAX_AGE_SEC` / `DEFAULT_LOG_RETENTION_DAYS` | `86_400` / `400` | CORS 预检缓存与日志保留天数 |
| `OAUTH_STATE_TTL_SEC` / `OAUTH_EXCHANGE_CODE_TTL_MS` | `600` / `60_000` | OAuth state Cookie 与交换码有效期 |

### 8.2 前端常量 (`frontend/src/constants/`)

| 模块 | 导出内容 |
|------|---------|
| `motion.js` | `EASE_COLLAPSE`、`SIDEBAR_MS` (320)、`SIDEBAR_FADE_IN_MS` (150)、`SIDEBAR_FADE_DELAY_MS` (240) |
| `layout.js` | `SIDEBAR_W` (250)、`RIGHT_RAIL_W` (300)、`TOOLBAR_H` (34)、`GRAPH_H` (`'258px'`)、`BREAKPOINTS`、`MEDIA_QUERIES` |
| `interaction.js` | `SEARCH_DEBOUNCE_MS` (250)、`SCROLL_HIDE_DELAY_MS` (700)、`TOAST_CLOSE_FALLBACK_MS` (500)、`MOVE_ERROR_TIMEOUT_MS` (4000)、`BLOB_REVOKE_DELAY_MS` (1000)、`UPLOAD_CONCURRENCY` (3)、`TEXT_PREVIEW_MAX_CHARS` (200000) |
| `events.js` | `EVENTS.FOLDERS_CHANGED` (`'folders-changed'`)、`EVENTS.AUTH_EXPIRED` (`'auth:expired'`) |
| `storageKeys.js` | `TOKEN_KEY` (`'zyxf_token'`)、`THEME_KEY` (`'zyxf_theme'`)、`LOCALE_KEY` (`'zyxf_lang'`)、`NOTICE_AGREED_KEY` (`'usage-notice-v2-agreed'`，需与 `public/boot.js` 同步) |
| `routes.js` | `ROUTES` 与 `folderTarget(id)` |
