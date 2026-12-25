# 仲英学辅资料库 · 设计系统规范

> **令牌与常量真值表**：色值、字号、圆角、阴影、`z-index`、模糊、动效与前后端共享常量的**完整数值表**已独立收口至 [TOKENS.md](file:///f:/Code/zyxf/docs/TOKENS.md)（CSS 唯一定义源：`frontend/src/styles/tokens.css`，自动门禁：`frontend/src/test/tokens.test.js`）。本文档聚焦设计哲学、页面/组件排版与关键实现约束。
>
> **文档定位**：本文档描述 zyxf（仲英学辅资料库）**已经实现**的界面规范，每条都能在代码里找到出处。设计语言受 Vercel 启发（压缩字距、shadow-as-border、多值阴影栈），但 Vercel 官网里本项目**未落实**的内容（Workflow Pipeline、Trust Bar、Metric Cards、Image Treatment、多档断点表、英文示例文案等）不再收录——避免后来者照着做不存在的组件。
>
> **品牌与硬约束**
> - **字体（2026-12 起）**：**全站不加载任何 web 字体**，中文落到系统黑体（iOS/macOS 苹方、Android 思源黑体 / HarmonyOS Sans、Windows 雅黑），拉丁走 SF Pro / Segoe UI / Roboto。历史：曾用 OPPO Sans 4.0（npm 源 + 构建期子集化成两层共 2.75 MB woff2），首屏 1.74 MB 里 1.53 MB 是字体、移动端 LCP 被拖到 11 s，于是整套字体链（`build-font.mjs`、`src/assets/fonts/`、页脚署名、`public/licenses/`、两个 devDependency）一并删除。保留的只是它的排版原则：压缩、三档字重、紧字距。
> - **品牌标识**：`favicon.png` 与品牌名（仲英学辅资料库 / 仲英书院学业辅导中心 / 仲英学辅）逐字保留，不翻译、不改写。
> - **文案语言**：简体中文 / English 双语，全部走 i18next 字典（`frontend/src/i18n/zh.js`、`en.js`）——**源码里不得硬编码中文**（`frontend/src/test/i18n.test.js` 强制）。品牌名、语言自身的名字（中文 / English）不翻译。
> - **主题**：亮 / 暗 / 跟随系统三态，由 `useTheme()` 写 `<html data-theme>` 驱动 CSS 变量（`index.css` 的 `[data-theme='dark']`）并在同页面组件间通过外部订阅同步；主题按钮与语言按钮直接住在侧边栏菜单 `StaggeredMenu` 底部。组件一律消费 token，因此**不需要为暗色另写样式**。
>   - 例外是**画在 canvas 上的第三方组件**：它们读不到 CSS 变量，必须把实际主题显式传进去。liveline 的坐标轴就是例子——写死 `theme="light"` 会让暗色下的轴文字变成深色叠深色（issue #77）。这类组件用 `useResolvedTheme()`（订阅 `<html data-theme>` 变化）拿真实值。
> - **设计理念「无界」**：边界不靠边框线，而靠**表面色深浅**、**留白**与**投影海拔**表达。CSS `border` 只在功能确有必要时出现（例如关于页分隔、搜索下拉底部状态行、文件预览头部、重命名输入框）。全站**没有 topbar**：导航是各尺寸共用的 StaggeredMenu 汉堡菜单，品牌 / 搜索 / 目录树住在左栏。

## 1. 视觉主题与氛围

界面是一套克制的单色系统：页面底色 `var(--page)`（亮色 #f8f8f8、暗色 #161616），正文与标题 `var(--ink)`（亮色 #171717、暗色 #ededed），卡片是纯 `var(--surface)`（亮色 #ffffff）。层次由三层表面色加留白拉开，而不是描边：`--surface` 卡片 → `--inset` 内嵌面板（#f7f8f9）→ `--field` 头部条 / 输入槽（#efefef），左栏另有 `--app-sidebar`（#ececee）。

文字尺码整体偏小（正文/UI 12–16px），信息密度靠**小字号 + 紧字距 + 大留白**撑起：`h1/h2/h3` 分别带 −0.03em / −0.025em / −0.02em 字距，统计卡片标题只有 12–13px；留白上资料库与统计面板走 12–16px 的紧凑节奏，关于我们页这类文档流才到 40–64px。

关键特征：
- 系统黑体 + `em` 档负字距（CJK 适配）：标题「压缩」，正文「正常」
- 三栏资料库布局：左栏目录树（可收起）、中列文件列表 + 搜索、右栏知识图谱（`lg` 及以上）；AI 搜索住在搜索候选框顶部，不再占右栏
- **AI 搜索卡**（搜索候选框内）：入口 → 查找中（彩虹流光泛光）→ 结果卡三态，是**唯一使用彩色渐变**的组件（见 §2 第三处自有配色）
- **无界分层**：Dashboard 卡片与浏览页卡片都是 `bg-surface`，**无阴影无描边**；分隔靠留白与表面色深浅。`shadow-as-border` 只作为技术手段留在 ghost 按钮、搜索下拉与表单 hairline 上
- 多值阴影栈只出现在真正需要海拔的地方：上传 / 重命名弹窗（`.rb-card`，四层）、搜索下拉（四层）、图表提示（两层）、提拉式胶囊按钮 / 刷新按钮（`shadow-btn`）、使用须知弹窗（§6 Level 3）、胶囊按钮的 hover 态
- 颜色有语义：`--red` 兼作全局错误色，四个数据色只服务统计面板与文件族别徽章（§2）；除此之外界面保持单色——只有 §2 记的三处自有配色例外（导航菜单 / 关于我们页 / AI 搜索卡）
- 数字统一 `tabular-nums`（度量、日期、坐标轴）；等宽字体只用在图表提示与统计数字上（AI 正文随对话卡片的删除已不再走 markdown / 等宽）
- 键盘可达：按钮 / 链接有 2px Focus Blue 焦点环（**例外**：菜单开关、菜单项、社交链接里若干按钮显式 `outline: none` 且暂无替代样式，属已知缺口，见 issue #56）；热力图单元格进 Tab 顺序并用 `aria-label` 播报日期与下载数

## 2. 色彩与角色

### 主色
- **Vercel Black `var(--ink)` #171717**：正文、标题、深色按钮 / 表面。刻意不用纯黑，微暖以避生硬。
- **Pure White `var(--surface)` #ffffff**：卡片与面板底色。
- **页面底色 `var(--page)` #f8f8f8**：`html/body/#root` 的底色；也是 `.rb-btn-dark` 的**文字色**（暗色下按钮整体反转：底 #ededed、字 #161616）。
- **纯黑 #000000**：出现在菜单开关按钮（hover #1a1a1a）、AI「生成中」的像素网格与微光渐变，以及关于页案例卡的黑色底图——都不是通用色。

### 品牌交互色（Tailwind `brand` token）
- `brand-600` #0072f5（Link Blue）、`brand-500` #0a72ef（Develop Blue）、`brand-700` #0068d6（Badge Blue Text）
- ⚠️ **填充态被全局改成单色**：`index.css` 的 `.app-theme .bg-brand-500, .app-theme .bg-brand-600 { background: var(--ink) !important; color: var(--page) !important }`，`.app-theme .hover\:bg-brand-700:hover` 同理收成 `var(--ink-2)`。所以「登录 / 预览 / 上传 / 进度条」上写的 `bg-brand-*` 实际渲染为墨黑——CTA 保持单色是刻意设计，**不要靠 `bg-brand-*` 拿品牌蓝**。
- 品牌蓝因此只在**文字色**上生效：链接（`text-brand-600`）、加载 spinner、品牌名 hover（`hover:text-brand-500`）。

### 数据可视化 token（`index.css :root` 定义，经 Tailwind token 消费）
- `--accent` #3d9aff（下载蓝）：下载热力图色阶顶档、下载类卡片徽章
- `--orange` #f68f3c（上传橙）：近期上传徽章、word/ppt/txt 族别徽章
- `--red` #ee5c61（今日红）：「今日」卡片徽章与曲线、pdf 族别徽章、**全局错误文本**
- `--green` #3fae6b（占用/存储绿）：excel 族别徽章、环比上升提示
- 用途边界：四个 token 既服务统计面板，也承担**语义色**（错误 / 文件族别），因此不再声称「只在仪表盘使用」。除此之外的颜色只来自中性色阶，以及下面两处自有配色。

### 三处自有配色（改动时不要再扩散）
- **圆角（6 档语义 token + 2 处特例）**：`rounded-xs` 4px / `rounded-sm` 6px / `rounded-control` 10px / `rounded-card` 12px / `rounded-panel` 14px / `rounded-pill` 9999px；完整映射与 `z-index` 分层见 [TOKENS.md](file:///f:/Code/zyxf/docs/TOKENS.md)。
- **导航菜单 `StaggeredMenu`**：开关按钮黑底白字（hover #1a1a1a + 双层投影 rgba(0,0,0,.25) 0 0 0 1px / rgba(0,0,0,.2) 0 2px 4px）；面板是白底（`--surface`），强调色用紫 `--sm-accent` = #5227FF（文字/hover 用 `--sm-accent-text`，暗色下提亮为 `#a78bfa` 保对比度）；账号操作图标分色——登录 `var(--green-text)`（hover 底 `var(--green-soft)`）、退出 `var(--red-text)`（hover 底 `var(--red-soft)`）。
- **关于我们页**：直角 + 细边，配色自成一页（字体与全站同一套系统字体栈，早期文档里的 DM Sans 已不存在，见 §4）。
- **AI 搜索卡（`.rb-ai-card` / `.rb-ai-icon`，`index.css` 的 `--rb-ai-c1…c6` 与 `--rb-ai-rainbow`）**：`linear-gradient(100deg, #5227FF → #A64BFF → #FF3D9A → #FFB03D → #3DDC97 → #3D9AFF → #5227FF)`，`background-size: 300% 100%` + `rb-ai-flow` 6s 线性流动。三处用途：AI 图标自身的渐变填充（`RiSearchAiLine`，**透明底**——不做彩色底块，渐变 stop 引 `--rb-ai-c1/c3/c6` 紫→粉→蓝，小尺寸下橙/绿会显脏）、结果卡 1.5px 描边环、查找中卡片外溢的模糊泛光（`rb-ai-card__halo`，`blur(7px)` + `rb-ai-halo` 呼吸）。它是**刻意的例外**（参考效果的彩虹流光就是这样），别把这支渐变挪到别的组件上；牌面其余部分仍消费 token（卡片内层 `var(--surface)`、次级文字 `--ink-2`）。

### 中性色阶（Tailwind `slate` 被重映射为 Vercel 中性灰）
| token | 值 | 用途 |
|-------|-----|------|
| `slate-50` | #FAFAFA | 次级表面色、图表提示 |
| `slate-100` | #F5F5F5 | 软填充、登录页输入框底色 |
| `slate-200` | #EBEBEB | 浅描边 |
| `slate-300` | #D4D4D4 | 强描边 |
| `slate-400` | #808080 | 占位符、禁用态、日期 / 元信息、灰色徽章 |
| `slate-500` | #666666 | 三级文字 |
| `slate-600` | #4D4D4D | 次级文字（文件图标等） |
| `slate-700` | #404040 | hover 文字 |
| `slate-800` | #262626 | 深面 |
| `slate-900` | #171717 | 主文字（= `--ink`） |

### 语义 token（亮色；`index.css :root`）
- 文字阶：`--ink` #171717 · `--ink-2` rgba(23,23,23,.65)（次级文字，如目录树行、聊天正文）· `--ink-3` rgba(23,23,23,.45)（三级文字、占位符、目录标签）
- 表面阶：`--page` #f8f8f8 · `--surface` #ffffff · `--inset` #f7f8f9（图表 / 内嵌面板、目录树激活项）· `--field` #efefef（卡片头部条、输入槽、分段控件底、热力图空格、菜单主题/语言分段轨道底）· `--app-sidebar` #ececee（资料库左栏）
- 线与态：`--hover` rgba(23,23,23,.05)（行 hover、浮层选项 hover）· `--hover-strong` rgba(23,23,23,.09)（强调态 hover，如搜索结果下载按钮）· `--line` rgba(23,23,23,.08)（细分割线）· `--line-strong` rgba(23,23,23,.14)（**表单 hairline**、富文本引用线、图谱文件节点描边）· `--focus-ring` hsla(212,100%,48%,1)（键盘 Focus Blue 焦点环）
- 成对状态色与图表扩展：`--accent-soft` / `--orange-soft` / `--red-soft` / `--green-soft`（经 `color-mix(in oklab, var(--*) 12%–14%, var(--surface))` 随主题自适应）；`--accent-text` #124fff · `--orange-text` #b45309 · `--red-text` #d10d0d · `--green-text` #1f7a40（Toast、错误胶囊、菜单登录/退出图标）；`--chart-5` #8b5cf6 · `--chart-6` #14b8a6（类型分布第 5/6 档）· `--chart-cursor` rgba(23,23,23,.14)（图表悬停游标）
- 图谱专用：`--kg-label-stroke` #ffffff（亮色下给图谱标签白衬边；暗色为 `transparent`）

### 暗色主题（`[data-theme='dark']`）
- 反转核心阶：`--ink` #ededed · `--ink-2` rgba(237,237,237,.65) · `--ink-3` rgba(237,237,237,.45) · `--page` #161616 · `--surface` #1e1e1e · `--inset` #222222 · `--field` #282828 · `--app-sidebar` #1a1a1a
- 线与态：`--hover` rgba(255,255,255,.06) · `--hover-strong` rgba(255,255,255,.1) · `--line` rgba(255,255,255,.1) · `--line-strong` rgba(255,255,255,.16) · `--chart-cursor` rgba(237,237,237,.18)
- **四个数据原色不变**（`--accent/--orange/--red/--green` 与 `--chart-5/--chart-6` 只定义一次），成对软底通过 `color-mix` 自动随 `--surface` 转深；**成对文字色在暗色提亮**：`--accent-text` #7cb8ff · `--orange-text` #ffb066 · `--red-text` #ff7b80 · `--green-text` #62d18d
- 组件一律消费语义 token，不再依赖 Tailwind `dark:` 前缀（本仓库 Tailwind v4 未启用 `@custom-variant dark`）
- 个别组件仍需显式适配：白毛玻璃遮罩在暗色改为黑毛玻璃，菜单头像圆底在暗色回到 `--inset`，Toast 卡片补浅色细环 + 深投影

### 表面与遮罩
- **磨砂遮罩 `.rb-frost-backdrop`**：亮色 rgba(255,255,255,.46) + `backdrop-filter: blur(5px)`；暗色 rgba(0,0,0,.46)。StaggeredMenu、使用须知弹窗、知识图谱全屏弹窗共用。
- 全站**没有**自定义 `::selection`（用浏览器默认）。

### 阴影（卡片阴影是 CSS 类，不是 Tailwind token）
- **`.rb-card`**（`index.css` 内联定义）：rgba(0,0,0,.08) 0 0 0 1px + rgba(0,0,0,.04) 0 2px 2px + rgba(0,0,0,.04) 0 8px 8px -8px + #fafafa 0 0 0 1px（内环）——**只用于上传 / 重命名弹窗**。
- **`shadow-btn`**（Tailwind token）：rgba(23,23,23,.12) 0 1px 2px + rgba(23,23,23,.06) 0 0 0 1px——提拉胶囊（指标切换、刷新、聊天引用胶囊、活跃分段）。
- **`.rb-btn-ghost` 的 hairline**：rgba(0,0,0,.08) 0 0 0 1px，hover 加深为 rgba(0,0,0,.12)，背景不变。
- **搜索下拉 `.rb-search-dropdown`**：毛玻璃背景（`blur(16px) saturate(180%)` + 亮色 65% / 暗色 72% `--surface` 半透明底色），1px 细描边 + 内嵌高光环 + 柔光阴影 `0 20px 40px -15px`；纵向高度按结果自适应紧贴包裹（无底部空白），上限为**浏览器高度的 70%**（`min(70vh, 输入框下方剩余高度)`），超出即在结果区内部滚动。
- **使用须知弹窗卡片**：0 1px 2px rgba(0,0,0,.04) + 0 28px 64px -20px rgba(0,0,0,.28)，14px 圆角。
- **图表提示 `.insight-chart-tooltip`**：rgba(23,23,23,.08) 0 0 0 1px + rgba(23,23,23,.12) 0 8px 24px。
- **Toast 自带投影**：rgba(149,157,165,.2) 0 8px 24px（沿用 uiverse 通知卡样式，**不属**本系统的阴影语汇，见 §6 注）。
- **底部悬浮胶囊 `FloatingPill`**：Tailwind 默认 `shadow-md`（同样不在 token 体系内，见 §6 注）。
- 已从 `tailwind.config.js` 移除且全仓零引用：`shadow-card`、`shadow-ring`、`shadow-ringlight`、`shadow-card-subtle`、`shadow-hairline`；卡片阴影栈只以 `.rb-card` 类存在。

## 3. 排版规则

### 字体
- **全站不加载 web 字体**：`body/button/input/textarea/select` 统一继承系统栈 `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'HarmonyOS Sans SC', 'Noto Sans CJK SC', 'Source Han Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei', Roboto, Arial, sans-serif`，并开 `text-rendering: geometricPrecision` 与灰度抗锯齿。首屏因此**没有字体请求**（`font-src` 的 CSP 仍在，只是没有资源会命中它）。
- **已知代价（接受）**：字形不再跨平台统一。**Windows 只有雅黑 Regular/Bold 两档**，`font-weight: 300`（关于页主标题）会退化成 Regular、500/600 走合成粗体；iOS 苹方 6 档、Android 思源 7 档，层次正常。对外物料若要和设计稿字形对齐，需按平台各出一版。
- **`'SF Mono'` 别名已删除**：liveline 图表内部硬编码 `"SF Mono", Menlo, monospace`，现在按系统等宽渲染（macOS 真 SF Mono、Windows Consolas、Android monospace）；`index.css` 只保留 `.insight-chart-stage button { font-family: inherit }`，把图表控件自带的 `system-ui` 内联字体拉回全站栈。
- **关于我们页**：与全站同一套系统字体栈（早期文档写的 DM Sans / Google Fonts 已不在仓库里，`index.html` 也无外链字体）。它与资料库主页的调性差异只在**排版**：主标题 `font-light`（300）+ `clamp(1.8rem,3.2vw,2.8rem)`、直角 + 细边（见 §4）。
- **等宽**：本项目未覆写 `fontFamily`，`font-mono` 就是 Tailwind 默认栈（Menlo / Monaco / Consolas / "Liberation Mono" / "Courier New"）。对话卡片删除后全站已无 `font-mono` 消费方（AI 消息的耗时计时器与行内 `code` 随卡片一并删除，见 §4），代码里的等宽意图统一由 `tabular-nums` 承担（见 §1）。
- **OpenType**：全仓未启用任何 `liga`；`tabular-nums` 用在图表提示、度量数字与统计面板的列表数字上（`font-variant-numeric: tabular-nums`）。

### 字距（CJK 适配，`index.css` 的 `.app-theme h1/h2/h3`）
- h1 −0.03em · h2 −0.025em · h3 −0.02em
- 卡片标题与度量数字 −0.01em；品牌名 `.rb-brand-title` 17px/500/−0.01em
- 特例（**正**字距，用于小字号提升可读性）：图表提示的时间戳 10px + `letter-spacing: .08em` + `uppercase`；使用须知标题 +0.01em；关于我们页的标签徽章与跑马灯文字 `tracking-wide`（+0.025em）
- 正文（`.app-theme` 根）`letter-spacing: 0`、`font-weight: 400`

### 实际字号表（按代码里真实出现的档位）
| 角色 | 字号 / 字重 | 说明 |
|------|-------------|------|
| 登录页品牌主标题 | 40px / 600 / tracking-tight | `AuthPage` 左栏暗色品牌面板 |
| 关于我们主标题 | `clamp(1.8rem, 3.2vw, 2.8rem)` / 300 / tracking-tight | 上限约 44.8px |
| 登录面板品牌名 | 22–26px（`sm:` 抬升）/ 700 | 唯一在大字号上用 700 的地方 |
| 度量数值 | 17px / 600 + `tabular-nums` | 「今日」大数字、类型分布主数值 20px |
| 表单标题 | 20–22px / 600 | 登录页标题 |
| 品牌名 | 17px / 500 / −0.01em | `.rb-brand-title`（浏览器标题行、左栏与统计面板标题共用） |
| Toast 主行 | 15px / 700（副行 13px #555） | 沿用通知卡样式 |
| 正文 / 目录树行 | 14px / 400–500 | 列表行、目录树行（菜单项另见下行） |
| 导航菜单项 | `clamp(1.8rem, 8vw, 2.2rem)`（约 29–35px）/ 600 | StaggeredMenu 面板主项，全站最大的常驻文字 |
| 卡片标题 / 聊天标签 | 13px / 500–600 | `PanelHeader` 标题、弹窗下拉选项 |
| 元信息 / 表头 / 按钮小字 | 12px / 400–500 | 日期、表头、排序段、文件大小胶囊 |
| 图表提示行 | 11px / 400–600 | 时间戳 10px |
| 热力图轴 | 10px | 月份 / 星期标签、图例方块 9px |
| 徽章字形 | 8px / 700（类型缩写 7px） | 彩色圆底徽章内的 lucide 图标为 8px |

### 原则
- **三档字重** 400（阅读）/ 500（交互）/ 600（标题与强调）承担几乎所有层级；700 只用于登录品牌名、Toast 主行与微徽章，300 只用于关于我们主标题。
- **压缩作为身份**：字号越小，字距越接近 0；字号越大，负字距越明显。
- 层级靠字号 + 字距 + 颜色深浅（`--ink` → `--ink-2` → `--ink-3`）建立，不靠粗体堆叠。

## 4. 组件样式

### 按钮
**主按钮 `.rb-btn-dark`**（`index.css`）
- 底色 `var(--ink)`、文字 `var(--page)`；hover 变 `var(--ink-2)`（**比常态更浅，不是纯黑**）；禁用 opacity .5
- 内边距 8px 16px、**圆角 14px**、14px / 500 / line-height 1.43、`inline-flex` + 0.4rem 间距
- 用例：工具栏「上传」（加 `h-[34px]`）、重命名弹窗「保存」

**次级按钮 `.rb-btn-ghost`**
- 白底（`var(--surface)`）、文字 `var(--ink)`、圆角 **6px**、内边距同主按钮
- 边界用 shadow-as-border：rgba(0,0,0,.08) 0 0 0 1px；**hover 只把 ring 加深到 rgba(0,0,0,.12)，背景不变**
- 用例：重命名弹窗「取消」

**工具栏按钮 `.rb-toolbar-btn`**
- 34px 高、`var(--surface)` 底、`var(--ink-2)` 文字、**圆角 14px**、13px / 500；hover 加轻投影（hairline + 2px 模糊）
- 用例：「新建文件夹」、刷新 / 返回上级图标按钮、排序分段控件外壳（`!px-0`）

**提拉胶囊 / 刷新（`shadow-btn`）**
- `bg-surface` + 全圆角 + `shadow-btn`；活跃为「抬起的白胶囊」，非活跃为 `text-ink-3 hover:text-ink-2`
- 用例：「今日」卡片的下载 / 上传指标切换（底槽是 `bg-field` 分段控件，活跃项 `bg-surface shadow-btn`）、刷新按钮

**图标按钮 `ICON_BUTTON_CLASS`**（`components/ui.js`，头部通用）
- 24px（`size-6`）圆角 6px、`text-ink-3`，hover `bg-hover` + `text-ink-2`；知识图谱全屏弹窗的关闭按钮是 36px 版本

### 彩色图标徽章（`IconBadge`）
- 14px 圆形（`size-3.5 rounded-full`）+ 纯色实底 + 白色 8px lucide 图标（`size-2`，`strokeWidth={3}`）
- 颜色随语义：下载 `bg-accent`、上传 `bg-orange`、今日 `bg-red`
- 用于下载热力图、今日动态、下载量、近期上传、近期下载等卡片标题行
- **例外**：类型分布卡用的是同尺寸的**实心圆形** + 8px 粗体文字缩写（`word/ppt/xls…`），不用 lucide 图标

### 卡片与容器
- **Dashboard 卡片**（`rounded-card bg-surface p-3`）：白底、12px 圆角、**无阴影无描边**、12px 内边距；卡片间距与区块间距都是 12px（`gap-3` / `space-y-3`）
- **内嵌面板**（`rounded-control bg-inset`）：10px 圆角、#f7f8f9 底，用于今日曲线绘图区、类型分布等内嵌区
- **卡片头部 `PanelHeader`**：`bg-field` 灰条 + `p-1.5`，标题 13px / 500，右侧图标按钮 24px / 圆角 6px + 收起 chevron；原由知识图谱与智能对话两张卡片共用，对话卡片迁入搜索候选框后只剩知识图谱一个消费方
- **浏览页卡片**（文件列表 / 知识图谱）：`bg-surface rounded-[14px]`，**无边框无阴影**；卡片内部用 `PanelHeader` 灰条（文件列表用的是表头行）
- **图表舞台**：`.insight-chart-stage` + `.insight-chart-cursor`（1px 竖线）+ `.insight-chart-tooltip`（圆角 10px、11px 文字、`min-width: 132px`、双层投影）；liveline 自带的悬浮气泡被 CSS 隐藏，只用自绘提示

### 文件列表（资料库中列，借鉴 BoardUI `Table`）
- **结构**：复用 `components/Table.jsx` 原生语义 `<table>`（`size="sm"`，行高 `44px`），自带零重渲染横向浮动滚动条与溢出边缘渐隐；加载中通过 `isLoading` 保持真实表头不闪烁，仅在 `<tbody>` 渲染同形状 `Skeleton` 行。
- **表头行与列头排序**：`bg-field` 底色、12px / 500；「名称 / 大小 / 修改时间」三列可点击排序（`aria-sort`，三态循环：`asc → desc → manual` 恢复默认手动顺序），工具栏不再保留独立排序分段框。窄屏（`< sm`）隐藏「大小 / 修改时间」列。
- **行与分隔**：极淡 `border-b border-line` 横向分隔线（末行无），hover `bg-hover`（150ms）；键盘焦点 `focus-visible:ring-2 ring-inset ring-ink/30`
- **日期 / 元信息**：12px `text-ink-3`
- **大小胶囊 `.records-tag`**：借鉴 BoardUI Chip `caption` 变体——无边框、圆角 6px、`padding: 4px 6px`（高 24px 与行内操作按钮齐平）、`12px / 16px / 500 / +0.012em` + `tabular-nums`；组件仅传入语义色名 `data-tone="lime|cyan|blue|purple|orange|rose"`，亮/暗成对底字由 `tokens.css` 的 `--chip-*-{bg,fg}` 提供（列表里唯一的彩色元素）
- **行操作按钮**：单色图标，`p-1 rounded`（4px）+ hover `bg-black/5`
- **行操作按钮的命中区**：视觉盒/灰底仍是 **24×24**，命中区用 `::after` 外扩到 **28×44**——横向各 2px 是上限（按钮间距 `gap-1` = 4px，各扩一半正好在中线相遇，不会吃掉相邻按钮的盒子），纵向撑满行高。原因：按钮只有 24px 见方而行高 44px，紧贴按钮的那一圈（含灰框圆角**外侧**）原先命中的是**行本身**，点偏一点就从「下载」变成「打开预览 / 进入文件夹」。操作列容器自身也 `self-stretch` 撑满行高，列内点空处一律不落到行上。⚠️ 行按下缩放会把按钮从光标下移开：按钮在行最右端，以**行中心**为原点缩放 0.98 会让它左移约 6.6px，光标抬起时已落在按钮外、click 归给行——所以按在按钮上时行不缩放（`not-has-[button:active]:active:scale-[0.98]`）
- **拖放指示**：中性——拖入 `bg-hover` 底 + `ring-1 ring-inset ring-line-strong`，插入线 `inset 0 2px 0 var(--ink-2)`
- **浮动提示胶囊**：中性（`bg-black/5` + 1px `black/10` 边框）；错误态用语义红成对 token（`text-red-text bg-red-soft border-red/30`）

### 目录树（左栏 `FolderTree`）
- 区块标签「目录」：12px / 500，色 `--ink-3`
- 行：14px / 400，色 `--ink-2`，高 32px、圆角 6px、缩进 8px + 每级 16px
- 当前文件夹：`bg-inset`（#f7f8f9）底 + 500 字重 + `var(--ink)`——是**底色块**，不是描边
- hover：GlideList 滑动高亮条（`bg-hover`）
- 展开 chevron 14px，展开时旋转 90°；点击文件名跳转；当前路径的祖先链自动展开
- 根节点（「首页」，id 0）**每次导航都展开**：它不在活动路径里（活动路径只遍历 `tree`），不展开的话深链 / 刷新 `/folder/:id` 时整棵树只渲染出「首页」一行、当前文件夹看不到也不高亮（issue #62，回归用例 `frontend/src/test/FolderTree.test.jsx`）。手动收起根节点仍被尊重——展开 effect 只在导航/树加载时运行
- 监听全局 `folders-changed` 事件刷新；数据来自 `GET /api/folders/tree`
- 滚动条：`.rb-side-scroll` 静止时隐藏、滚动或 hover 时显示（8px 圆角滑块），并把**底部** 16px 用 mask 渐隐融入栏底

### 搜索（中列工具栏与移动端）
- **位置**：宽屏（`lg` 及以上）下常驻于中列工具栏左侧，弹性自适应延展至排序分段按钮前（`flex-1 max-w-none`，34px 高度与右侧工具按钮严格齐平），左栏不再放置搜索框；移动端（`lg` 以下）独立一行（`w-[92%]` 居中），位于品牌行下方
- **胶囊 `.rb-search-pill`**：白底、圆角 14px、**无描边**；`focus-within` 只加一层极浅投影 rgba(0,0,0,.05) 0 2px 4px；内部 `input` 背景 / 描边 / 焦点环全部清空
- **下拉 `.rb-search-dropdown`**：圆角 14px、毛玻璃背景（`blur(16px) saturate(180%)` + 亮色 65% / 暗色 72% 表面色半透明）、1px 细环 + 内嵌高光 + 柔光投影；结果行 hover 用语义 `hover:bg-hover`（下载按钮用 `hover:bg-hover-strong`），文字与占位统一消费 `text-ink` / `text-ink-2` / `text-ink-3`；纵向高度按候选条目自适应包裹（无底部空白），上限 **70vh**——候选很多时面板涨到浏览器高度的 70% 后在结果区内部滚动；矮窗口下再被「输入框下方剩余高度」夹住，绝不溢出视口底部。**有输入就展开**（不再等本地搜索返回）：AI 入口不依赖命中结果，等请求回来才展开会让入口慢半拍
- 下拉容器自身定色 `.rb-search-dropdown { color: var(--ink) }`，子元素靠继承；**不要写成 `.rb-search-dropdown *`**——未分层（unlayered）规则按 Cascade Level 5 优先于任何 `@layer`，递归刷色会把框内 `text-slate-400` / `text-red` / `text-amber-400` 全部压成墨色（issue #69，2026-11 修）。次级色 / 语义色直接用 utilities 即可；`.rb-ai-card__sub` / `.rb-ai-card__error` 保留为组件自有类，不再承担「压过层外规则」的职责。
- **AI 搜索卡 `.rb-ai-card`**（下拉顶部常驻，三态）：
  - **入口态**：一行 hover 高亮（与结果行同语汇，不是卡片）＝ 渐变填充的 AI 图标 `RiSearchAiLine`（19px、**透明底**，紫→粉→蓝）+ 「AI 搜索更多结果」+ 右 chevron
  - **查找中**：换成渐变描边卡片——外层 1.5px 渐变环 + 内层 `var(--surface)`，环外再叠一层 `blur(7px)` 的模糊泛光（`rb-ai-card__halo`，呼吸 + 流动），标题行「AI 搜索正在查找…」+ 转圈
  - **结果卡**：标题「AI 搜索」+ **固定说明行**「基于你的描述，你可能想找以下资料」（12.5px `--ink-2`）+ 命中条目行（`bg-inset` 圆角 9px，文件夹琥珀色图标 / 文件族别图标 + 名称 + 所属路径 + chevron，整行可点，与普通搜索结果同一条打开路径）；无命中给空态，失败给错误 + 「重试」
  - **不渲染 LLM 正文**：正文是 markdown（本项目已不再装 markdown 渲染器），剥掉【文件N】引用后仍与下方清单内容重复，`**` 之类的记号还会直接露给用户——所以卡片只输出「固定说明 + 条目」，`useAiSearch` 连 `onDelta` 都不订阅（顺带省掉逐 token 重渲染）
  - 关键词一变即作废回入口态；请求走 `POST /api/chat`（与后端同一套检索工具），结果取自 `files` 事件
  - ⚠️ **三态共用同一层几何**：入口态与结果卡同为 `.rb-ai-card`（外环 + 1.5px 内缩），内层内边距逐项一致（入口按钮与卡片头部行都是 `px-3 py-2.5`），入口态只把渐变环与内层底色置空。否则点击那一下内容会整体位移——改前实测：图标右移 3.5px、下移 3.5px（盒高 35.5 → 39.5）。**改一处内边距必须两处一起改**
  - ⚠️ **泛光层外溢 2px**：`.rb-ai-card__halo` 是 `inset: -2px` 的绝对定位元素，虽不占文档流，却会把滚动容器的**可滚动区**撑大——包着卡片的容器四周必须留 ≥2px 内边距（候选框里是 `px-2 pt-2 pb-2`），否则凭空冒出滚动条、整行被压窄一个滚动条宽度（实测 10px）
  - 内层圆角恒为 **10.5px = 外层 12px − 内缩 1.5px**（同心圆弧，环的厚度在四角才均匀）
  - ⚠️ **入口态的悬停底色写在 `index.css` 里**（`.rb-ai-card--idle .rb-ai-card__inner:enabled:hover { background: var(--hover) }`）：入口内层那条 `background: none` 是未分层规则，照抄普通结果行的 `hover:bg-black/5` 会被它整条压掉、悬停毫无反馈（issue #69 的同一族层序坑）。CDP 强制 `:hover` 实测：Tailwind 写法 = `rgba(0,0,0,0)`，本规则 = `rgba(23,23,23,.05)`（暗色下 `--hover` 自动变白色 6%）

### 导航（`StaggeredMenu`，全尺寸通用）
- 全站**没有 topbar**：导航开关钉在右上角（`top: 5px`），所有尺寸一致；点击向右滑出面板。面板宽 `clamp(240px, 30vw, 340px)`；`≤1100px` 时 `clamp(280px, 48vw, 340px)`；`≤640px` 时随一个 92% 宽的菜单头条（`left: 6.5%`）布局，面板 `clamp(240px, 78vw, 340px)`
- 开关按钮：黑底白字、最小高 34px、**14px 圆角**、14px / 600（不是 50% 圆形，也不是白底）；hover #1a1a1a + 双层投影（见 §2 自有配色）
- GitHub Star 按钮（`.sm-gh-star`，`GithubStarButton.jsx`）：**wrapper 直接子级**（不在面板内），absolute 终位 `left: calc(100% - var(--sm-panel-w) + 2em)`——面板宽抽成 `--sm-panel-w` 变量（面板 / 预层 / 按钮三处同源），与「资料库」等条目左缘对齐且断点自动同步；top 12px 与开关垂直持平；z-index 15（面板 10 之上、header 20 之下）。开合由菜单 gsap 时间线驱动：打开时从开关按钮下方**淡入并向左流出**（起点右缘与开关右缘重合，不从屏幕边缘进场），关闭时流回；关闭态 `opacity: 0` + `pointer-events: none` + `tabIndex: -1`。黑底胶囊 34px / 14px 圆角与开关成对，扫光 + 金星 hover 保留；star 数挂载时请求一次 GitHub API（模块缓存，失败则隐藏数字块）；**≤480px 紧凑形态**只显示图标 + 「GitHub」+ star 数（隐藏 Star on 前缀，媒体规则须放在各 display 规则之后）；在面板外但参与 click-outside 豁免（点击不收起菜单）。**图标 fill 必须直接写在 path 上**——`fill: currentColor` 以未解析关键字继承、在 path 自己的 color 上解析，祖先墨色染色规则会把它染黑（BUG-107/108/109 根因）
- 面板内容自上而下：主导航（资料库 / 统计面板 / 公示栏 / 关于我们 / 岱宗盒子 / 服务状态，**没有 active 态**）+ `.sm-panel-bottom`（「官方渠道」同行均匀分布标题、主题滑块与语言滑块，下方为社交渠道 Bilibili）+ 底部账号条
- **主题与语言分段滑块（`.sm-prefs` / `.sm-seg`）**：不再单设设置弹窗也不单独占行，主题（`亮色` / `暗色` / `跟随系统` 三档图标，宽 `76px`）与语言（`中` / `EN` 两档短文案，宽 `56px`）各自做成带滑动底块的分段控件（`--field` 轨道、`rounded-sm` 6px 圆角、高 28px；亮色滑块为 `--surface`，暗色滑块为浅半透白）；与「官方渠道」（英文缩短为 `Channels`）作为三个直接子项通过 `justify-content: space-between` 在同一行均匀分布，中英文均保持单行，随菜单面板一起参与 GSAP 错峰入场动画
- 面板**自身不滚动**（`overflow: hidden`）：滚动条与左右 `2em` 内边距都落在内层 `.sm-panel-inner`（`min-height: 0` 是它能滚的前提）。账号条是 `aside` 的直接子级、在滚动容器之外，所以列表滚动时它常驻贴底；放进滚动容器里则会被滚动条槽挤窄约 15px（实测 `cardRight` 短一截）
- 账号条：**通栏贴底的矩形条**——宽 = 面板宽（`--sm-panel-w`）、左右下三边与面板边缘齐平、无圆角，底色沿用原胶囊的 `--field`；内容贴条的两端（头像左边距 = 图标组右边距 = `1rem`），不再跟着列表的 `2em` 内容栏。未登录时是中立条（图标头像 + 「未登录 / 游客」文案，头像为 34px 纯白圆底 `#ffffff`，暗色下回到 `--inset` 灰底——纯白配上被强制反转的浅色图标会看不见），点整条进登录；已登录显示用户名 + 角色，右侧为登录 / 退出图标操作（配色见 §2）
- 打开时用 `.rb-frost-backdrop` 遮罩；面板内文字与图标在打开态强制白 / 黑配对，避免被全局 `.app-theme svg { color: var(--ink) }` 规则染成墨色

### 知识图谱（右栏卡片）
- 位置：`lg` 及以上固定在右栏（300px，右栏现在只放它一张卡片；图谱卡仍是固定 258px 高，下方留白待定，见 issue #70）；`lg` 以下整栏隐藏，不做内联回退
- 头部条可经 chevron 收起为一条灰底胶囊（高度 360ms 过渡），收起时 globe / 全屏按钮隐藏，收起状态跨路由保留
- 力导向布局（d3-force）：节点半径按度数缩放 `2 + sqrt(degree) * 2.2`；文件夹实心 `var(--ink)`，文件 `var(--surface)` 填充 + `var(--line-strong)` 描边；当前文件夹多一圈外环（`r + 3`，`var(--ink)`，opacity .5）
- ⚠️ 实现约束：局部子图每次都从 `fullGraph` 的**拷贝**构建、端点交回字符串 id —— d3-force 会就地改写传入对象（link 端点变节点对象、节点被写 x/y），共享 memo 里的对象会让「第二次进入同一处」的局部子图退化成单节点、度数也记到 `"[object Object]"` 上（BUG-98）
- **局部视图**：当前文件夹 + 直接邻居；globe 按钮打开全库弹窗（最大 1200×85vh、圆角 14px、投影 rgba(0,0,0,.12) 0 16px 48px）
- hover 高亮该节点与邻居：其余节点透明度 0.12，连线 0.7 / 其余 0.05
- 标签：hover 或放大超过 1.2× 时显示，10px，节点上方 6px，带 `--kg-label-stroke` 衬边
- 交互：拖背景平移、滚轮缩放（0.25–2.5）、拖节点、单击（未拖动）进入文件夹 / 预览文件；静止后自动适配视野
- 画布四边 16px mask 渐隐（`.kg-graph`），避免节点在卡片边缘被硬裁

### AI 搜索（原右栏「智能对话」卡片，已迁入搜索候选框）
- **右栏不再有对话卡片**：AI 能力收敛为搜索候选框顶部的一次性检索，结构与样式见上面「搜索」里的 **AI 搜索卡**
- 一次性而非多轮：点一下用当前关键词检索，命中条目直接点开（跳转 / 预览）；关键词一变即作废回入口态
- 随卡片一并删除的旧实现：消息气泡、输入槽与发送 / 停止按钮、清空会话、耗时计时器、像素网格 + 微光文字的「生成中」loading、`react-markdown` 渲染的 markdown 正文（`.chat-md`），以及 `chat.*` 字典段和 `.chat-prompt` / `.shimmer-label` / `pixel-on` 样式
- 线上生产直接使用 **Cloudflare Workers AI**（`env.AI`），未绑定时接口返回 503 → 「AI 功能未配置」；已移除设置页

### 弹窗、通知与遮罩
- **通用模态框 `Modal`（上传 / 新建文件夹 / 重命名 / 确认）**：全部统一复用 `components/Modal.jsx`（借鉴 BoardUI `ModalHeader` / `ModalBody` / `ModalFooter` 三段式）。容器为 `--surface` 底、14px 圆角（`rounded-panel`）、`border-line` 细边、`shadow-dialog` 阴影栈；遮罩为 `.rb-modal-backdrop`（`--modal-backdrop` + `backdrop-filter: blur(5px)`，亮暗双色自动切换）；底栏 `ModalFooter` 带 `border-t border-line` 与 `--inset` 浅托底，主次按钮统一 `ModalButton`（`primary` 反色墨黑 / `secondary` 细环白底）；输入弹窗统一 `.rb-modal-input`（聚焦 `--focus-ring`）。上传弹窗（`size="lg"`）含 BoardUI `FileUpload` 风格拖放区、周边 SVG 进度环、顶部浮动百分比徽章与并行度 3 的多文件队列，单文件进度条统一复用 `components/ProgressBar.jsx`（`translate` 合成层动画 + `0%` 不定态扫光）。
- **底部悬浮胶囊 `FloatingPill`**：拖拽提示 / 移动错误 / 同步结果共用骨架，`fixed` 居中 + 全圆角 + Tailwind 默认 `shadow-md` + 12px 文字
- **使用须知 `NoticeModal`**：首次访问的条款弹窗，`localStorage` 记录同意状态（升级条款递增版本号即重新展示）；用磨砂遮罩，**没有关闭按钮**，不同意无法进入站点。卡片最大 520px、圆角 14px、`--surface` 底、走 §6 的 Modal 阴影栈；标题 18px / 600 / +0.01em，条目 12.5px（`--ink-2`，标题 600），列表底部 16px 渐隐；同意按钮是**全宽反色主按钮**（`bg-ink text-page`、hover `var(--ink-2)`、圆角 12px、14px / 600），暗色下自动反转不出现白底白字。**卡片本体拆在 `NoticeCard.jsx`（纯展示件）**：它是首屏最长的正文、也就是 LCP 元素，构建期由 `src/shell/boot.jsx` 预渲染进 `index.html`，React 挂载时**接管而不是重画**——重画会把 LCP 推回 JS 就绪时刻。
- **Toast / 轻提示**：借鉴 BoardUI `Toast & Notification`，锚定**右下角**（`bottom-end`，距底/右 `16px`，宽 `360px`、`rounded-card`、`--surface` 底、`border-line` 细边 + `shadow-toast`）。根节点挂载 `<Toaster position="bottom-end" limit={3} />`，任意模块可调用 `toast.success / error / info / warning / update / dismiss`；既有声明式 `<Toast />` 复用同一张卡片。底部附 `2px` 合成层倒计时进度条，悬停或聚焦整栈自动暂停。
- **遮罩分两种**：磨砂 `.rb-frost-backdrop`（§2）用于 StaggeredMenu、使用须知、知识图谱全屏弹窗；通用 `Modal`（上传 / 新建 / 重命名 / 确认）用同源磨砂 `.rb-modal-backdrop`；文件预览（`bg-black/60`）用纯黑半透明遮罩。打开任一弹层都锁 `body` 滚动
- **启动失败兜底（白屏）**：模块求值或首屏渲染抛错时 `#root` 会空着，`bootError.js` 直接接管并画一张卡（原生 DOM + 内联样式——此时的成因可能就是样式表没加载，不能依赖 Tailwind）：面向用户只有「页面出了点问题」+ 一句怎么办（含联系邮箱）+ 墨黑刷新按钮（14px 圆角、与站点 CTA 同款，但内联写死）；**原始错误与堆栈只在开发环境展开**（`import.meta.env.DEV`），生产环境仅 `console.error`，不把内部标识符摆到用户面前。只在 `#root` 无子元素时接管，运行期偶发错误不会清掉已经可用的界面

### 资料库之外的页面
- **统计面板 `/dashboard`**：独立页（`mx-auto w-full`），标题行 = `components/PageTitle`（28px 圆形 logo + `.rb-brand-title`，与公示栏**共用同一个组件**，位置逐像素一致：logo `x=16 / y=14`，标题 `x=52`、17px / 500 / −0.17px）（**没有**右侧控件：时间范围固定 30 天，数据靠挂载时的静默 revalidate 保鲜）；主体是三段 12 栅格（8/4、7/5、6/6，`gap-3`）：下载热力图 + 类型分布、今日动态 + 下载量、近期上传 + 近期下载
- **关于我们 `/about`**：独立页，**自成一套「直角 + 细边」语言**（字体仍是全站那套系统字体栈，无 DM Sans / 外链字体）：页头用与统计面板、公示栏同一个 `PageTitle`（logo + 「关于我们」，三个页面位置逐像素一致；它挂在页面左上角、在关于页自己的 `<section>` **之外**，免得继承这一页的特殊排版），下面是居中的 hero（`仲英学辅` 黑底标签 + `我们做了什么` 大标题 + `资料 · 讲座 · 答疑`）；标签是 0 圆角 + `--line-strong` 细边，按钮不遵循 14px 圆角规范；「加入我们」CTA（`.about-cta`）是**黑底白字 + 无描边**的直角块（去掉描边时把 `px-3 py-2` 补偿成 `px-[13px] py-[9px]`，外框尺寸不变），hover 为**斜切扫过**——`::after` 铺 `var(--surface)`（亮色 = 纯白、暗色 = 面板色）、`skewX(-45deg) scale(0→1)` 0.5s 展开，文字同时翻成 `var(--ink)`；实现约束三条：宿主需 `position: relative; z-index: 1; overflow: hidden` 才能让 `z-index:-1` 的伪元素显形；**横向外扩必须 ≥ 高度的一半**（`left/right: -50%`），否则斜切后左上 / 右下会各露一个露黑的小三角（`-20%` 只够 `H/W ≤ 0.4`）；**按钮右侧没有紧贴的箭头方块**。案例卡是 4:3 直角图块（黑底 + 白信息牌，**图片上没有 hover 遮罩**），页脚是文案 CTA + 活动名跑马灯（`border-t border-line` 分隔，`md` 以上去掉该线）
- **登录 / 注册 `/login`、`/register`**：外层是 `max-w-7xl`（1280px）的居中单列，卡片本身 `max-w-[1100px]`；左栏是 Silk WebGL 暗色品牌面板（40px 品牌主标题），右栏固定白底深字，输入框是 `#f5f5f5` 平底、`!rounded-[14px]`、无描边无聚焦效果；两路由共用同一个 `AuthPage` 实例（切换不重挂载）
- **公示栏 `/disclosure`**：独立页（**四节都是真实内容**：讲座是实际排期（2026-09-27 / 10-23 / 10-25，时间写死为带 `+08:00` 的 ISO 串），资料编写计划与课程指南共建计划来自编写组，经费账目取自阿里云月度账单概览；结构性数据在 `pages/Disclosure/data.js`、展示文案在 i18n 的 `disclosure` 段。投稿邮箱属数据住在 `data.js`；四节区块头右上角只记 `更新于 <时间>`，时间存在 `data.js` 的 `UPDATED_AT`）。一页四节（讲座计划 / 资料编写计划 / 书院课程指南共建计划 / 本网站经费支出），**节内版式各不相同但共用一套骨架**——这是它不像「四个小组件拼起来」的原因：
  - **区块头**统一为「12px 序号（`--ink-3`、tabular-nums）+ 17px/600 标题 + 右侧 12px `更新于 <年月日 时刻>`」——**序号只出现在区块头**（顶部那行 `01–04` 锚点目录已按需求删除；区块的 `id` 保留给深链与测试）；区块是无阴影无描边的 `rounded-card bg-surface` 白卡（与统计面板 / 浏览页卡片同一套语汇），区块之间 16px。**标题不加装饰字符**（早先按征集通知的草稿试过 emoji 前缀，已去掉）
  - **行**统一为「左信息列 + 右数值 / 状态位」，状态位**只用单色两档**：`bg-ink text-page`（实心墨，强调「报名中」）与纯 `--ink-3` 文字（「已结束」）。两档盒子几何完全一致（同 `px-2.5 py-[3px] text-[11px] leading-[16px]`），否则右列会参差不齐；**不新增第二个强调色**
  - **01 讲座计划** = 时间序列：104px 日期列（`10月15日` + 周几两行）+ 内容列（标题 + `时间 · 地点 · 主讲` 一行元信息）+ 状态位；已结束的行整体降一级（日期 `--ink-3`、标题 `--ink-2`），状态由时间推导而不写在数据里；列表下方一行 12px `--ink-3` 小字（`lectures.invite`）征集愿意做分享的同学私聊群管理 / 群主，左缘与行的 `px-3` 对齐，不画分隔线、不加底色
  - **02 资料编写计划** = 四列表：**资料名称 / 预计完成时间 / 志愿者人数 / 工资**（就是文档要求的四项）。宽容器排成表（`bg-field` 表头 + `rounded-control`，与经费表同一套语汇），窄容器（手机）改成「名称 + 工资」一行、「时间 · 人数」一行的两行式——四列在 358px 上塞不下，**切换看卡片自身宽度**（`@container @[540px]`）。**这一卡没有进度条**：计划本身没有百分比，不为好看编一个；未定的项如实写「暂定」「按标准计算」。**共建计划不在这张表里**：它有自己的区块（03），时间 / 人数 / 奖励都住那一节——表格再留一行就是同一件事写两份。
  - **03 书院课程指南共建计划** = 导语 + 三块 `bg-inset` 内嵌面板（课程指南 / 竞赛指南 / 参与方式）：两条线各一份 5 条的清单（自绘 4px `bg-ink-3` 圆点，不用 `list-disc`——盘符圆点大小随字体变、还会带上默认缩进），参与方式含可点的 `mailto:` 邮箱（地址在 `data.js`）、「邮件请注明」一行（每一项自己 `whitespace-nowrap`、分隔符 `attachSep` 跟着前一项——zh 是 `、`、en 是 `,`；**整项换行**，否则窄面板里会把「志愿汇编号（选择工时）」断成两行，1280 下出现过孤立的两字行）与「奖励 每篇指南 ¥200」一行（13px / 500 / `tabular-nums`，与编写计划「工资」列同一档；金额是字典里的**展示串**——走 `Intl` 会渲染成 `¥200.00`，整数报酬不想要分位）。最后一行 `注意` 提醒标注年份与来源——它是给贡献者的约束，不做成清单项。**文案按公示栏的书面语重写**（原征集通知是口语稿：「同学们可以……附带上自己的班级……」），改文案时别把口语稿抄回来。
  - **04 本网站经费支出** = 账目（记的是**本站自己的开销**：云服务器 / 域名 / 对象存储 / 证书等，不是书院活动经费）。数据取自**阿里云月度账单概览**（2026-03 至 2026-09，口径为「应付金额」，只收有实际支出的账目）；页脚那行来源 / 口径说明已按需求删除，区块头右上角只记该节的 `更新于` 时间。账号 ID / 账号名属于隐私，不进仓库。先 `rounded-control bg-inset` 内嵌小结（预算 / 已支出 / 结余三个 `tabular-nums` 数字 + 有预算时一条支出率细条），再是真表格——**四列：账期 / 事由 / 类别 / 金额**（服务主体全是阿里云，恒定值的「经办 / 服务商」列只是占宽度，砍掉），表头 `bg-field` + `.rb-table-heading`，金额列右对齐 `tabular-nums`，末行 `colSpan={4}` 满行后**内部 flex 两端对齐**（窄屏会隐藏类别列，逐列对位的写法在断点处必然错位）。**小结是一条 47px 的读数带**：宽容器里三个数并排（`@[420px]:grid-cols-3`，每格「标签 + 数值」一行、两端对齐），刻意**不**把标签压到数值上方（那样带子会从 47px 涨到 110px，而行内已经没有多余空间）；表格行 `py-2`（36px，介于经费表前身的 40px 与编写计划的 32px 之间）。**账期只有「月」**（月账单没有「日」）：数据里存 `'YYYY-MM'`，组件用 `Intl` 渲染成 `2026年9月` / `September 2026`，窄屏只留 `9月` / `Sep`——不编一个日出来。
  - **预算目前还没有**：`BUDGET_CENTS === null` → 预算与结余两格显示 `-`（用 `--ink-3`，位置字号不变），支出率细条与「已使用 N%」整块**不渲染**、改显示「预算尚未设置」——百分比的分母不存在，就不编一个（与 02 计划卡不编进度条同一条原则）。用 `null` 而不是 `0`：`0` 会被读成「预算为零」。定了预算只需改 `data.js` 这一处，细条与百分比自动回来。
  - **宽屏分列（lg 起）：按「内容需要的宽度」给列，不是排满一行**——12 栅格里的 **6 / 6 ｜ 7 / 5**：01 讲座计划与 02 编写计划各 6 列并排（这两张卡的自然高度 482 / 466px，差 16px），03 共建计划 7 列、04 本网站经费支出 5 列并排。四组数字都是量出来的：
    - 01 / 02 用 **5 / 7** 时，01 的「时间 · 地点 · 主讲」在 1280 视口下折成两行、长到 602px，02 只有 466px，行内空出 **136px**；改成 6 / 6 后 1280 下也是 482 / 466（差 16px）。02 不能再窄：`@[540px]` 的四列表需要卡片 ≥572px（571px 会掉回两行式，高度从 466 涨到 696）。
    - 03 取 7 列：正好落在内部两栏档（两条清单并排 + 参与方式横跨两列），自然高度 573px；再宽只是把两栏拉长，不会多出信息。
    - 04 只取 5 列：这张表只有四列窄内容（账期 / 事由 / 类别 / 金额）。给它 12 列时「事由」列被撑到 **438px**（1440 实测，一眼一大片空白），5 列（571px）里事由列约 172px。**别为了"排满一行"把 04 拉宽**。
  - **同一行的卡片等高（`items-stretch`，不是 `items-start`）**：矮卡的下方留白**收进卡片内部**，而不是在两张卡之间留一个洞。这是实测换来的——1280 视口下 01 讲座卡的元信息折行、长到 602px，而 02 编写计划只有 466px，用 `items-start` 时 02 下面白出 **136px**（1920 / 1568 / 1440 下只差 16px，所以这个洞在宽屏看不出来、在 1280 附近最刺眼）。改成等高后每行的卡片底边严丝合缝（实测四档视口 `blankBelow` 全为 0），代价是矮卡内部多出一截底部留白——卡片有底色，读起来就是内边距。
  - ⚠️ **别指望 masonry / 瀑布流来"自动排版"**：CSS Grid Lanes（`display: grid-lanes`，2026-11 定名后 `display: masonry` 与 `grid-template-rows: masonry` 都已废弃）目前只有 **Safari 26.4+** 默认支持，Chrome / Edge 仍在 flag 后——2026 实测 Edge 153：`CSS.supports('display','grid-lanes')`、`('display','masonry')`、`('grid-template-rows','masonry')` 全为 false，行为探针也只是普通 grid（全球覆盖约 11%）。就算支持了，这里也不合适：公示栏是**编号文档**——lane 会把 03 提到 02 结束之前，视觉顺序与阅读 / Tab 顺序错位（规范自己要求「尽量减少回跳」）；而且这四张卡的宽度是**按内容量出来的**（6 / 6 ｜ 7 / 5），瀑布流会把它们拉成等宽，04 的表格被拉宽后「事由」列又会撑到 438px。JS 库（Masonry.js / @egjs/react-infinitegrid / masonic / muuri）能强行做瀑布流，但改不了这两条。
  - **03 内部三块按容器宽度降档**：`@[660px]` 两块一行（参与方式 `col-span-2` 横跨两列、内部再按「标题在左 / 说明在右」排）、`@[1080px]` 起三块各占一列（参与方式落回上下两行、段落量得约 30 字/行）。两栏档取 **660** 而不是 720：03 在 12 栅格里只占 7 列，1280 视口下卡片 713px、容器 673px——卡在 720 上会掉回单栏（三块竖排 816px），与右边 636px 的经费卡差出 180px 空白。1440 实测三块各 443px（12 列时）/ 603px（前身布局），卡片整体 573px。
  - ⚠️ **那张「参与方式」面板的断点必须查外层（Section）的容器宽度，不能给自己挂 `@container`**：`@container` 只对**后代**生效，给面板自己挂上再写 `@[560px]:` 判的是外面那张卡的宽度——面板只有 443px 也会走进「标题在左」的两栏，正文被压成 271px 一列（实测过一次）。所以它的三档（`@[720px]:grid-cols-[7.5rem_1fr]` → `@[1080px]:block`）全部挂在 Section 容器上。
  - **四边边距全部来自 `App.jsx` 的 main**（`px-4 pt-[11px] pb-6`），与统计面板同源：页面铺满可用宽度，**自己不加 `max-width`**、也不再自留 `pb-16`。实测 1920 视口下两者的左 / 右 / 上 / 下完全一致（16 / 16 / 11 / 24；右侧多出的 15px 是 `scrollbar-gutter`）；早先的 `max-w-[1600px]` 会让公示栏左右各多出 137px。
  - **经费小结横排在顶部，不再分「窄轨 + 表格」两栏**：`rounded-control bg-inset` 一条 47px 的读数带（三个数并排，每格「标签 + 数值」一行；窄容器里竖排三行），下面接表格。早先是 `lg:flex` 的 **320px 窄轨** + 右侧表格——预算没定之后小结只剩三行，右边却有 10 行账目，窄轨下方空出约 **380px**（1440 实测），一眼就是个洞。
  - ⚠️ **卡片内部的断点用容器查询，不用视口断点**：共建计划的三块按 `@[660px]` / `@[1080px]`、编写计划的「四列表 ↔ 两行式」按 `@[540px]`、经费小结的三个数是否并排按 `@[420px]`。理由是同一张卡在不同视口下的宽度并不跟着视口走——lg 刚生效（1100px）时「编写计划」只有约 616px、共建计划的三栏只有约 340px，此时用 `sm:` 会让四列压成一团、或让三个数在窄处并排（而「已支出 ¥11,430.00」自己就要 90px；预算定下来后最宽那格还会更长）。
  - **页头**用与统计面板同一个 `PageTitle`（logo + 「公示栏」，位置逐像素一致，由 `App.jsx` 的 main 内边距 `px-4 pt-[11px]` 定位到页面左上角）；正文紧接页头开始——**没有导语条、没有目录行**（都按需求删除）；「更新于」现在只出现在四节区块头右上角。**页头在页面左上角、正文是栅格流**，两者不在同一条左基准线上（刻意的：页头跟统计面板走）
  - 日期 / 金额 / 百分比**全部走 `Intl`**（`zh` → `10月15日` / `¥20,000.00`，`en` → `October 15` / `CN¥20,000.00`），源码里没有写死的「10月15日」这类字面量；金额以**分**为单位存整数，求和不会有浮点误差
  - **页脚已整条删除**（原来那一行来源 / 口径说明，以及右侧跳 `/about` 的「关于我们 · 联系方式」链接，都按需求去掉了）。
- **岱宗盒子 `/dzhz`**：**刻意不遵循本文件的任何规范**——它是 `deepseek.com/harness` 的临时 1:1 复刻件（用户 2026-10-28 指定「能复制的都先复制」）。整页 DOM 存在 `pages/Dzhz/content.html`（构建期 `?raw` 注入），原站四个生产 CSS 原样拼在 `pages/Dzhz/base.css`（只删了 `@font-face`、把字体令牌换成本站字体栈），所以 Tailwind 工具类、`ds-*` 设计令牌、42 条关键帧都不走本站的 `tailwind.config.js`。两块行为由脚本补：`heroScroll.js`（Hero 预览窗口随滚动后仰）、`headerScroll.js`（滚过 80px 后 header 收成 980/1180 宽的毛玻璃胶囊；原语言切换位置改成「返回资料库」，滚动态再追加 GitHub + 下载分体按钮）。下载入口按项目实际在售客户端重做：Hero 与顶栏的分体按钮主操作（Hero 文案为「下载 Android 版」）与下拉菜单目前只列 Android（APK，指向阿里云渠道的固定别名 `https://dzhz.zyxf.top/xjtu-toolbox/apk/latest/app-release.apk`，每次正式版发布时由那边 CI 覆盖写入；发版前该地址会 404），桌面端的 Windows / Linux 安装包在 CI 里只留 artifact、尚未发进 Release，所以暂不入菜单；分体按钮 + 下拉的结构保留，后续发布时在 `content.html` 两处菜单（顶栏与 Hero）里加条目即可。菜单进场动画也从原站的 `scale(.95)→1` 换成了 4px 位移 + 淡入：scale 的原点在顶部，盒子会从 95% 撑到 100%、底边先缩约 3px 再落回，看着像高度跳变。Hero 的 WebGL 流体背景已移除，只剩静态 radial-gradient + 页面色遮罩。配色已从原页的深色切到 privacy 页的浅色主题：根节点 `data-theme="light"`、页面底色 `#F8F8F8`、主按钮黑底白字、顶栏滚动后为 `rgba(255,255,255,.84)` + `blur(12px)` + `rgba(32,33,36,.14)` 边框；Hero 背景是静态 radial-gradient 叠加 82–96% 的页面底色渐变（原 WebGL 流体已删除），能力卡里的插件/工作流画布补了 `#1a1a1c` 深色底（里面的工具行/状态字是浅色固定色）。页面的 UI 图标（下载 / 折叠箭头 / Sparkles / 文档 / 插件 / 论文 / 汉堡 / 关闭）已换成 `lucide-react` 的图形，GitHub 保留品牌字形（Lucide v1.45 已移除品牌图标；页脚微信入口已删除）；因为 Lucide 用 `currentColor` 描边，`dzhz.css` 里把 `.ds-btn-primary svg` 的 color 强制为 `inherit`（原页 svg 在本项目里会继承到 #ededed，白底白图标）。全局菜单按钮在 `/dzhz` 上隐藏（顶态右上角是「返回资料库」，滚动态与 GitHub / 下载并列；移动端也在同一位置放了一个返回按钮）。页脚只剩一行居中的「开源协议 / 用户协议与隐私政策」两个链接，间距 12px 且不靠「·」分隔，分别指向站内 `/dzhz/license` 与 `/dzhz/legal`；不再外链 DeepSeek。头部品牌区已换成「小人头像 + 岱宗盒子」文本（头像为绿幕抠底的透明 webp `public/dzhz-assets/images/brand-avatar.webp`，`.dz-brand-mark` 高 28px、底部两角 10px 圆角（收掉抠图的直切边）；品牌字 `.dz-brand-name`，20px/600），HARNESS 小标签与「预览版」徽标已移除；GitHub 链接统一指向 `https://github.com/yeliqin666/xjtu-toolbox-android`（含 `git clone` 命令）。Hero 大标题已换成「岱宗盒子 / 简洁方便的校园助手」（≤407px 降到 34px，避免 9 个汉字掉成孤字换行），副文案改成课表/考勤/成绩/图书馆座位这些校园服务语境；「多项功能，一手掌握」区（原站标题为「能力不断拓展，工作由你掌握」）已从原站的四张卡（插件/轨迹/工作流/开发者工具，带 DeepSeek 演示动画）换成项目功能的八张卡：查询课程表、查询考勤、查询成绩、智能助手、查询校园卡余额、查询资料、查询空闲教室、图书馆座位预约。每张卡的画面改成对应功能的真机整屏截图，文案在上、截图在下的紧凑网格（`.dz-feat-frame` 168px 宽，四角圆角 + 投影；截图只显示上部 80%，底部 20% 用 `mask-image` 渐隐到卡片底色，卡片底边不留内边距、与渐隐终点对齐；xl 排 4×2、lg 排 3 列且末行两张居中、sm 2 列、手机 1 列；外层 media 必须 `overflow: visible`，否则投影会被按直角矩形裁掉、圆角处露出直角灰块）（`public/dzhz-assets/images/feat-*.webp`，1264×2780 原始截屏缩到 900×1979），截图里的数据同样是展示用假值（同学 / ¥999.90 / 3.94 GPA / 92–95 分 / 计算机网络 第 1-2 节 / 考勤 正常 14 等），由 App 的 `ShotMode` 临时注入后截图并立即回滚。原站的两张 `feat-*.webp` 与二维码资源已删除。Hero 下方的演示界面已从「DeepSeek 桌面窗口」换成真机截图：Pixel 7 模拟器 1264×2780，导出为 `public/dzhz-assets/images/app-home.webp`，外面套一層 CSS 手机外框（`.dz-app-phone`，随宽度缩到 375 屏也不溢出）。截图里的数据是展示用假值（同学 / 校园卡 ¥999.9 / 体测 999.9 / 计算机网络 周五第 1-2 节 / 待办 9 件 · 未读 9 组），由 App 侧临时的 `SHOT_MODE` 注入后截图、随即回滚，仓库与 App 里都不保留。`App.jsx` 对它用 `mainLayout = mx-auto w-full` + `p-0`，使用须知不拦这个公开落地页。图片统一放 `public/dzhz-assets/`（不能放 `public/dzhz/`：构建出的 `dist/dzhz/` 会和 `/dzhz` 路由同名，nginx 的 `$uri/` 命中目录后 403）。⚠️ **版权未清**：`base.css` 与 `content.html` 的 DOM/类名仍是从原站复刻（可见文案、品牌与截图已换成自有内容；移动端菜单里的原站入口与未引用的 file-types 图标已删除）。上线前需取得授权，或改用本站设计体系重写。
- **岱宗盒子 · 用户协议与隐私政策 `/dzhz/legal`**：正文由 App 仓库 `feature/settings/src/commonMain/kotlin/com/xjtu/toolbox/legal/Eula.kt`（`CURRENT_EULA_VERSION = 4`）解析成 `pages/Dzhz/legalContent.json`，八节逐字一致；页面与开源协议页共用 `pages/Dzhz/DocPageShell.jsx`——顶栏直接复用 `content.html` 里的 `/dzhz` 顶栏（含滚动收缩与下载下拉），标题 60/38px、正文 `.legal-document`（960px、17px/1.9），页面底色 #F8F8F8（原站为纯白），页脚左侧「返回岱宗盒子」、右侧链到另一份文档。正文按 App 的节序与加粗强调渲染，并保留 `#terms`（标题）/ `#privacy`（第二节「数据来源与使用」）深链。页面沿用 `/dzhz` 的公开属性：不弹使用须知、不叠全局菜单。App 改条款时重新生成 `legalContent.json` 并同步其中的 `version`。
- **岱宗盒子 · 开源协议 `/dzhz/license`**：正文是 App 仓库 `LICENSE` 的 GNU GPL v3.0 原文（`pages/Dzhz/gpl-3.0.txt`）；`parseGpl.js` 按空行分段、把段内硬换行拼回整段，并把 Preamble / TERMS AND CONDITIONS / 0–17 节标题标成 h2，正文铺满 960px（只归一化空白，不丢字），页面同样走 `DocPageShell`，标题「开源协议」，页脚链回 `/dzhz/legal`。仓库换许可证时同步替换该文件。
- **文件预览**：按 viewer 独立 `lazy()` 拆包（PDF 桌面原生 + 移动端 PDF.js、文本/代码/Markdown、图片手势缩放、音视频、Office 外链 + 本地 DOCX/XLSX/CSV 兜底、ZIP 目录清单）；顶栏支持同目录上/下一份切换、复制分享链接、下载与关闭；`≤640px` 走移动端整屏布局

### 类型分布（统计面板首行右卡）
- 结构：标题 + 主数值（当前选中类型的百分比）+ 分段条（`h-9` 圆角药丸、按 `pct` 分宽、选中 1 不透明 / 其余 .58）+ 图例 + 底部说明条（类型名 + 文件数 + 总大小）
- **图例列数按卡片自身宽度降档**（容器查询，`AllocationCard` 根节点 `@container`）：`grid-cols-2 @[280px]:grid-cols-3 @[366px]:grid-cols-4`。阈值来自实测：每项自然宽最宽 80px（`DOCX 6.7%`）、列间距 6px、卡片两侧 `p-3` 共 24px → 4 列需卡片 ≥362px、3 列 ≥276px、2 列 ≥190px。切列数比让文字省略好：只做 `shrink-0` 时类型名会被截成「P… 61.9%」，信息反而更少（BUG-113）
- 图例项内**圆点必须 `shrink-0`**：它是 flex 子项，卡片窄（图例 4 列每列约 66px）时会被一路压到 0px 宽而彻底看不见；名称允许收缩省略、百分比 `shrink-0` 保完整

### 下载热力图（统计面板首行左卡）
- GitHub 风格年度网格：**周一开头**的周列 × 7 行，顶部月份轴（1月 … 12月，`whitespace-nowrap` 单行，允许向右溢出），左侧星期标签每两行标一个
- 颜色 = 5 档蓝色 ramp：`var(--field)` → `color-mix(in srgb, var(--accent) 35%/55%/78%, transparent)` → `var(--accent)`；档位 = `min(4, ceil(sqrt(当日下载数 / 峰值) × 4))`（开方，避免单日尖峰压平其余活跃日）
- 格子自适应 12–22px（取高度优先、宽度封顶），间隙 5px、内边距 `px-3 pb-3`；宽度不够时**从最左侧（最旧周）裁剪**而不是滚动，网格在剩余空间居中；面板 `rounded-control bg-surface`（10px 圆角、无边框无阴影、随行高撑满）
- 标题行 = 蓝色圆底徽章 + 白色下载箭头 + 卡片名 + 右侧「少 ▫▫▫▫▫ 多」图例（9px 方块）
- 悬浮 / 聚焦 tooltip：日期 + 当日下载数，优先显示在格子上方，顶部行翻转到下方，绝不遮挡被悬停格子；单元格本身 `tabIndex=0` + `aria-label` 播报
- tooltip 横向以 `74px` 半宽钳制（`TIP_HALF`，对应 `.insight-chart-tooltip` 的 132px `min-width`）。⚠️ 钳制上界必须用 **tooltip 自身 `offsetParent`（`.relative w-max` 网格容器）的宽度**——`offsetLeft` 的基准就是它；外层那圈 `px-3` 滚动容器比网格宽出两侧内边距（实测 38px），拿它的 `clientWidth` 当上界会让上界永远取不到，末列 tooltip 向右溢出卡片、被面板根节点的 `overflow-hidden` 切掉一截。网格窄于 tooltip 时退化为居中
- 数据源 `GET /api/stats/heatmap`（近 365 天，与 `GET /api/stats` 概览的 `?range=` 无关——面板固定传 30）
- 星期标签与网格同源：字典是**周日开头**（`日一二三四五六`），而网格是周一开头，所以第 `i` 行取字典的 `(i + 1) % 7` 项（隔行显示策略 `i % 2 === 0` 不变，中英双语同规则）。按行号直接取会让标签整体早一天（BUG-93，回归用例 `frontend/src/test/ActivityHeatmap.test.jsx`）

### 近期上传 / 近期下载（统计面板第三行双卡）
- 两张卡共用同一个列表组件 `RecentFileList`：文件图标 + 名称（`truncate`）+ 大小 + 相对时间；两者只差时间字段（`created_at` / `downloaded_at`，用 `timeKey` 传入）。后端 `recent_uploads` / `recent_downloads` 两组条目已同形（`id` / `name` / `ext` / `size` / `folder_id`），加字段时两边都要保持
- 行链接指向**所在文件夹**（`folderTarget`），与下载量 / 近期上传一致，不直接触发预览
- 「近期下载」的数据契约（`GET /api/stats` 的 `recent_downloads`）：按 `file_id` **去重**，取每个文件**最近一次**下载时间，按该时间倒序，**最多 8 个**——所以它是「最近被下载过的 8 个文件」，而不是「最近 8 条下载记录」。刻意**不加时间窗**（加了之后低活跃期整卡会空掉）
- 卡片标题徽章：上传 = `bg-orange` + `ArrowUp`，下载 = `bg-accent` + `ArrowDown`（与下载热力图 / 下载量同色系）

## 5. 布局原则

### 栅格与容器
- **浏览路由**（`/`、`/folder/:id`）使用两栏 docs 布局：左栏 **250px**（`fixed`、通到视口左缘、`--app-sidebar` 底色、无分割线）+ 中列 `w-full min-w-0`（**自身不滚动**，滚动发生在文档层：`html` 有 `overflow-y: scroll` + `scrollbar-gutter: stable`）；原右侧 `300px` 知识图谱栏已移除，宽屏工具栏右侧留 `lg:pr-[112px]` 让开固定「菜单」按钮，文件列表本体铺满整行。
- 左栏可收起（默认展开）：收起时中列 `padding-left` 归零（文件列表保持原左边距），需要让开左上角浮动按钮的**只有工具栏那一行**——工具栏自己按根节点的 `data-sidebar` 加 `lg:pl-[32px]`（`[.app-theme[data-sidebar='collapsed']_&]`）。32 的来历：浮动按钮占 `x=2~30`（宽 28），工具栏留到 32 之后，搜索胶囊左缘落在 `x=32`，于是「页面左缘 → 按钮左缘」与「按钮右缘 → 胶囊左缘」**都是 2px**，视觉上按钮正好居中于这段留白；**别把缩进加到整列上**，那会让文件列表一起右移、左侧空出一条。左上角浮出「展开侧边栏」按钮（`fixed left-[2px] top-[13px]`，`z-20`——`x=2` 与工具栏的 32px 一起构成上面那个「两侧都是 2px」的居中；**别写 `left: calc(50% - 14px)`**，`fixed` 的百分比参照视口而非这段留白，按钮会被推到屏幕中间；靠位置让开而非 z-index 压制），收起态与展开态给中列与按钮做 320ms 过渡，缓动用项目级 `EASE_COLLAPSE`（`cubic-bezier(0.22, 1, 0.36, 1)`）。**浮动按钮的淡入要延迟 240ms**（`transitionDelay`）——左轨从 `x=0` 滑到 `-250` 的途中会扫过按钮所在的 `x=2~30`，若瞬间淡入，前 ~130ms 会同时看到「半透明的浮动按钮」和「正在外滑的收起按钮」两个图标叠在浅色轨道底上，即点击收起时的闪动。240ms 的依据：实测左轨让开 `x=2` 在 243ms，而按钮要再过 ~30ms 才爬到肉眼可见（opacity ≥5% 在 276ms），所以这个提前量不会露出重叠，同时比保守的 320ms 更早出现。**淡入 150ms、淡出 320ms**：淡入只需尽快就位（150ms → 376ms 完全就位），淡出必须与开合同长，否则轨道还没盖住按钮它就淡完了，看着是「先没了」而不是「被收走」（实测 150ms 时 58ms 处只剩 0.28）。⚠️ 该按钮不能用 `transition-all`：`transition-property` 初始值是 `all`，会把 `left` 也带上过渡，悬停改样式时按钮会横向漂移。中列的内边距过渡**只在手动开合侧栏的短窗口内挂载**——路由进入资料库时 padding 会长大到 266px，常驻过渡会变成「两侧向中间收拢」的假入场动画（BUG-112）。⚠️ 时长 / 缓动必须**走内联样式**（`App.jsx` 顶部的 `SIDEBAR_TRANSITION`），不能拼成模板插值类名——Tailwind 只静态扫描源码文本，`lg:duration-[${SIDEBAR_MS}ms]` 这类插值一个规则都不会生成，动效会静默退化成默认 150ms（BUG-94；回归用例 `frontend/src/test/App.test.jsx`）。同理别给「只在某段时间才需要过渡」的元素单独挂 `transitionDuration`：`transition-property` 的初始值是 `all`，会把该元素所有可动画属性都带上过渡（中列那处因此显式写 `transitionProperty: 'padding'`）
- **独立页**：外层都是 `mx-auto w-full`。统计面板直接铺满可用宽度；关于我们在外层内部再用 `max-w-7xl` 居中文档流；**公示栏与统计面板同一套边距**（四边都由 main 的 `px-4 pt-[11px] pb-6` 给出，内容铺满可用宽度，正文按 5/7/12/12 栅格铺开）；登录 / 注册外层 `max-w-7xl`，卡片 `max-w-[1100px]`
- 中列工具栏：宽屏下左侧常驻搜索输入框（`flex-1`，34px 高度与右侧齐平）；各部分间距统一 `gap-2`（8px）。右侧仅管理员可见「刷新同步」「新建文件夹」「上传」；原返回上级按钮与排序分段框已分别由面包屑导航与文件列表表头点击排序替代。**工具栏自身没有底色**，白底的是它内部的按钮

### 间距
- 沿用 **Tailwind 默认 4px 步进**（未自定义 `spacing`）；实际高频值：4 / 6 / 8 / 10 / 12 / 14 / 15 / 16px
- 区块节奏：Dashboard 卡片间与区块间都是 12px；浏览页中列 `space-y-4`（16px）；右栏两张卡片 15px
- 留白：文档流页面（关于我们）到 40–64px（`pb-16`、头部 `lg:pt-[60px]`），96px 只出现在加载 / 空态占位；资料库与统计面板走 12–16px 的紧凑节奏

### 留白与分隔
- **优先留白与表面色深浅**：卡片之间靠间距，列表行靠 hover 底色块，栏之间靠底色差
- **细线只在功能必需处**：关于页 `border-t border-line`（`md` 以上去掉）与 CTA 按钮的 `border-line-strong`、通用 `Modal` 面板细边与底栏 `border-t border-line`、文件预览头部 `border-b border-line`、上传弹窗的虚线拖放区

### 圆角表
| 半径 | 用例 |
|------|------|
| 2px | 热力图格子与图例方块 |
| 4px | 行内小控件的 `rounded-sm`：上传弹窗的关闭按钮与进度条、文件预览头部按钮、文件列表行内操作按钮 |
| 6px | ghost 按钮、表单控件**默认**半径、目录树行、`.records-tag`、图标按钮、图谱全屏关闭按钮（`rounded-md`） |
| 7px | 左栏开合按钮（`rounded-[7px]`） |
| 8px | 上传 / 重命名弹窗容器（`rounded-lg`）、浮层选项、Toast |
| 9px | AI 搜索卡结果区的命中条目行（`rounded-[9px]`，内缩 8px 后的 10.5px 内层里） |
| 10px | `rounded-control`（内嵌面板）、图表提示 |
| 12px | `rounded-card`（Dashboard 卡片）、搜索下拉、文件预览弹窗（`sm:rounded-xl`） |
| 14px | **按钮主导半径**（主 / 工具栏 / 搜索胶囊 / 排序指示器 / 登录页按钮与输入框）、浏览页三卡片、图谱全屏卡片、使用须知卡片 |
| 9999px | 胶囊按钮、建议 chip、徽章圆底、滚动条滑块 |
| 50% | 头像、品牌 logo 圆 |

**同心圆角**：内层贴合外层、四周等距内缩时，要满足 `外圆角 = 内圆角 + 内缩`，否则**转角处的间距会被挤得比直边窄**。AI 搜索卡就是这么定的：外 12 − 内缩 1.5 = 内 10.5。但这条**只在 `外圆角 > 内缩` 时成立**——当内缩 ≥ 外圆角时公式给出的「正确」内圆角是 0px，而 0px 在这里更难看：Dashboard 卡（外 12px + `p-3` 12px）的内嵌面板实测过 A/B，改成直角后灰色面板在圆角卡里显得又硬又割裂，所以那里**保留 `rounded-control` 的 10px**，接受轻微的挤角（结论见 issue [#76](https://github.com/xjtu-zyxf/zyxf/issues/76)）。

**档位纪律**：上表已是 10 档，够用。同一类元素必须同档（主按钮 14 / 卡片 12·14 / 表单与行 6 / 弹窗 8·16 / 内嵌面 10 各有分工），**不要再新增第 11 档**——6 与 7、8 与 9 与 10、12 与 14 都是肉眼难辨的近邻，再细分只会让「拼凑感」回来。

### 动效
- **可逆的交互状态一律用 `transition`，不用 `@keyframes`**：keyframes 被打断时会跳回起点重来，transition 会就地折返。侧栏开合、排序指示器、图谱高度、浮层与菜单项都是「随时可能被反向点击」的状态动效。全仓 `transition*` 出现 113 处，而 `@keyframes` 只剩 6 个，且都是**非状态**动效：跑马灯与 AI 流光 / 泛光（常驻循环）、`fade-up`（登录 ↔ 注册切换时的表单入场，靠 `key` 重挂载触发）、Toast 的进出场（自动消失，不可逆）。
- **缓动与时长统一走项目级 `EASE_COLLAPSE`**（`components/ui.js`，`cubic-bezier(0.22, 1, 0.36, 1)`），并且**必须内联下发**——不能拼成 `lg:duration-[${MS}ms]` 这类模板插值类名（Tailwind 静态扫描扫不到，动画静默退化成默认 150ms，BUG-94）。同理，`transition-property` 只在「需要过渡的那段时间」挂：它的初始值是 `all`，常驻会把不该动的属性也带上（BUG-112 的假入场）。
- 唯一用 gsap 时间线的是 `StaggeredMenu` 的开合（预层与色带的历史问题见 BUG-107/108/109）；它的开关是「随时可反向点击」的典型，改这里要按上面两条复核。

## 6. 层级与投影

| 层级 | 处理 | 用途 |
|------|------|------|
| Flat（Level 0） | 无阴影 | 页面底色、文字块、**热力图面板**（刻意无边界） |
| Inset（Level 1） | `--inset` #f7f8f9 底（`bg-inset`），无阴影 | 图表绘图区、今日曲线区、目录树激活项、聊天引用胶囊底 |
| Card（Level 2） | `.rb-card` 四层栈（§2） | 上传 / 重命名弹窗；**Dashboard 与浏览页卡片是 `bg-surface` 无阴影**（无界） |
| Raised（Level 2b） | `shadow-btn` | 提拉胶囊、刷新按钮、聊天引用胶囊、活跃分段项 |
| Modal（Level 3） | 0 1px 2px rgba(0,0,0,.04) + 0 28px 64px -20px rgba(0,0,0,.28) | 「使用须知」卡片（520px / 14px 圆角）的浮起阴影 |
| Input hairline | `var(--line-strong)` 0 0 0 1px，**聚焦态同款**（不加蓝色光晕） | 表单控件（CSS 里内联，不是 token） |
| Focus（无障碍） | 2px solid hsla(212, 100%, 48%, 1) + 2px offset | 只给按钮 / 链接 / `[role=button]`；`input/textarea/select` 无聚焦效果（无界，见 §2 与 issue #56） |

> 注：**有两处阴影不在本系统的 token 体系里**——`Toast` 的 rgba(149,157,165,.2) 0 8px 24px（沿用 uiverse 通知卡样式，主行 15px/700 也是三档字重之外的例外，见 §3）与 `FloatingPill` 的 Tailwind 默认 `shadow-md`。要用阴影请优先 `shadow-btn` / `.rb-card` / Level 3 那三套。
>
> 已从配置移除且零引用：`shadow-card`、`shadow-ring`、`shadow-ringlight`、`shadow-card-subtle`、`shadow-hairline`。

**阴影哲学**：多值阴影栈里每层各司其职——一层当「边」（0 偏移 1px 扩散）、一层做贴近的柔和（2px 模糊）、一层管远处海拔（8px 模糊 + 负扩散）、内环 #fafafa 让卡片「从里面透出光」。所以卡片看起来是「被造出来的」，不是「浮着的」。

## 7. 规范与禁忌

### 应当
- 颜色、圆角、阴影一律用 token / 类（`var(--*)`、`rounded-card`、`shadow-btn`、`.rb-card`），不在组件里写死十六进制。**现有写死的场景**（改动时别再扩散）：关于我们页（自成一套配色）、登录页右栏固定浅色表单（`rb-auth-light`）、StaggeredMenu 的自定义菜单配色（`--sm-accent` 与开关黑底白字）
- 优先用留白与表面色深浅做分隔；细线只留给关于页与搜索下拉这类功能必需处
- 三档字重：400 阅读 / 500 交互 / 600 标题；大字号用负字距（`h1/h2/h3` 已由 CSS 兜底）
- 数据色只按语义用：下载 `--accent`、上传 `--orange`、今日与错误 `--red`、存储 / 成功 `--green`
- 弹窗用 `.rb-card`，Dashboard 卡片保持无边界（无界）
- 正文用 `var(--ink)` / `var(--ink-2)`，不要用纯黑
- 文案走 i18n 字典（zh + en），品牌名逐字保留

### 禁止
- **不要在源码里硬编码中文文案**——`test/i18n.test.js` 会失败；新增文案必须同时补 `zh.js` 与 `en.js`
- 不要指望 `.app-theme` 里的 `bg-brand-*` 渲染成蓝色（已被全局改成 `var(--ink)`）；需要品牌蓝请用 `text-brand-*`
- 不要给表单控件加焦点描边 / 光晕（无界：聚焦态 = 常驻态；可访问性权衡见 issue #56）
- 不要把表单控件的 hairline 写成 `rgba(0,0,0,.08)`——那是 ghost 按钮的值，表单控件用的是 `var(--line-strong)`（rgba(23,23,23,.14)）
- 不要给 Dashboard 卡片加阴影或描边（无界），也不要画全宽分割线
- 不要在 Dashboard 之外随手引入新的强调色；彩色只允许出现在语义位（错误、文件族别、大小胶囊、类型分布）与 §2 记录的三处自有配色（导航菜单 / 关于我们页 / AI 搜索卡），别新增第四处
- 不要把主按钮做成 pill——胶囊只给徽章、建议 chip、分段控件与提拉按钮
- 不要随手加 >0.1 不透明度的重投影：系统的海拔语汇只有 §6 那几套。现有带大投影的都是浮层 / 弹窗类（使用须知的 64px 那层、图谱全屏的 48px、浮层与图表提示的 32px / 24px，以及历史遗留的 Toast 与 `FloatingPill`，见 §6 注）
- 本项目没有营销截图区：关于页的案例图是唯一的图片场景（直角、无边框、无圆角），不要引入带边框 / 圆角的截图排版

## 8. 响应式行为

### 断点
使用 Tailwind 断点，**`lg` 覆写为 1100px**（Tailwind 4：覆写在 `src/index.css` 的 `@theme --breakpoint-lg: 68.75rem`，**必须写 rem**——v4 按媒体条件字符串的字典序输出媒体块，写 `1100px` 会排到 `sm`/`md` 之前破坏级联，`68.75rem` 恰好落在 `48rem` 与 `80rem` 之间；其余 token 仍在 `tailwind.config.js`，经 index.css 的 `@config` 兼容引入）：`sm` 640px · `md` 768px · `lg` 1100px · `xl` 1280px · `2xl` 1536px（`xl`/`2xl` 目前未使用）。真正承担布局职责的是 **640 / 768 / 1100** 三个：

| 断点 | 变化 |
|------|------|
| `≤640px`（`max-width` 查询） | 文件预览改成整屏版式；菜单头条缩到 92% 宽、面板 `clamp(240px, 78vw, 340px)` |
| `768px`（`md`） | 关于我们页内容开始双列（`md:grid-cols-2`）；跑马灯那侧的顶部分隔线去掉（`md:border-t-0`） |
| `1100px`（`lg`，覆写） | 三栏 docs 布局生效（左栏 250px + 右栏 300px）、Dashboard 12 栅格开始分栏；反向就是「`lg` 以下」——左右栏整栏隐藏（不做内联回退），改用移动端细品牌行（`h-14`）+ 92% 宽的搜索行 + 菜单导航；`StaggeredMenu` 自己也有一层 `@media (max-width: 1100px)` 把面板收窄到 `clamp(280px, 48vw, 340px)`（JS 侧 `useMediaQuery('(min-width: 1100px)')` 与之同源，改断点要三处一起动） |

### 塌陷策略
- 导航在所有尺寸都是 StaggeredMenu 汉堡面板（无 topbar），面板宽 `clamp(240px, 30vw, 340px)`，从右侧滑出；开关按钮固定在右上（深色实心、14px 圆角、14px / 600）
- 左栏（品牌 + 目录树，搜索在宽屏下移入中列工具栏）在 `lg` 以下消失，由移动端品牌行 + 搜索行 + 菜单接管；右栏（知识图谱）同样只在 `lg` 以上出现
- Dashboard 卡片：12 栅格 → 单列堆叠；标题行只剩左侧品牌块（右侧的时间范围 / 刷新按钮已移除，连带的 `pr-[110px]` 与 `flex-wrap` 一并不需要了，`whitespace-nowrap` 的标题不会撞上右上角菜单按钮）；关于我们：双列 → 单列；公示栏：`lg` 以下单列堆叠，`lg` 起按 **6 / 6 ｜ 7 / 5** 分列（共建计划一节内部再按容器宽度 1 → 2 → 3 块，编写计划的四列表在窄卡片里落回两行式）；经费表格窄屏隐藏「类别」列、完整账期换成「9月」（否则「事由」列被挤成三行），小结的三个数在窄容器里由并排改为竖排
- 横向溢出优先「裁剪 / 隐藏滚动条」而不是摆一条滚动条：排序分段用 `.sort-scroll` 隐去滚动条、热力图裁掉最旧的周、目录树滚动条只在滚动 / hover 时显形

### 触摸与可达性
- 按钮纵向内边距 8px（主 / 次按钮）、工具栏按钮 34px、图标按钮 24px（`size-6`）、左栏开合 28px、图谱全屏关闭 36px；行高 32px（目录树）以上
- 列表行按下缩放 `active:scale-[0.98]` 提供触感反馈（按在行内操作按钮上时除外——缩放会把按钮从光标下移开，见 §4「文件列表」）
- 键盘：按钮 / 链接 2px Focus Blue 环（例外见 §1）；列表行 `ring-inset`；热力图单元格可 Tab 且有 `aria-label`
- 尊重系统偏好：主题「跟随系统」读 `prefers-color-scheme: dark`

## 9. Agent 提示词与自检清单

### 快速参考
- 页面底 `var(--page)` #f8f8f8 · 卡片 `var(--surface)` #ffffff · 主文字 `var(--ink)` #171717 · 次级 `var(--ink-2)` · 三级 / 占位 `var(--ink-3)`
- 按钮圆角 **14px**（主 / 工具栏）、ghost 与表单控件默认 6px（登录页输入框 14px）、卡片 `rounded-card` 12px、浏览页卡片 `rounded-[14px]`、内嵌面板与菜单快捷按钮 `rounded-control` 10px
- 阴影：弹窗 `.rb-card` · 提拉胶囊 `shadow-btn` · 浮层 Level 3（§6）· Dashboard 卡片**无阴影**
- 数据色：下载 `--accent` #3d9aff · 上传 `--orange` #f68f3c · 今日 / 错误 `--red` #ee5c61 · 存储 `--green` #3fae6b（配对软底 `--*-soft` 与暗色提亮前景色 `--*-text`；类型分布第 5/6 档 `--chart-5`/`--chart-6`）
- 焦点环 `var(--focus-ring)`（hsla(212,100%,48%,1)），只给按钮 / 链接；表单控件聚焦无视觉

### 示例提示词（按本项目写）
- 「做一个统计卡片：`rounded-card bg-surface p-3`，标题行 = 14px 彩色圆底徽章（`IconBadge`，内含 `size-2` 的 lucide 图标、`strokeWidth={3}`）+ 13px/600 标题（下载热力图那种紧凑标题行才用 12px/500），主数值 17px/600 + `tabular-nums`，绘图区 `rounded-control bg-inset`。」
- 「做一个工具栏按钮：`rb-toolbar-btn`（34px 高、白底、`--ink-2` 文字、14px 圆角、13px/500），hover 叠 1px 环 + 2px 极浅投影。」
- 「做一个拖拽移动失败时浮现的错误胶囊（`FloatingPill`）：中性版是 `bg-black/5` + `black/10` 细边 + 全圆角；错误版换成语义红成对 token（`text-red-text bg-red-soft border-red/30`），约 4 秒后自动消失。」
- 「做一个下载热力图卡片：GitHub 式周列 × 7 行、5 档蓝色 ramp（`var(--field)` → `var(--accent)`）、格子 12–22px / 间隙 5px、无边框白面板、标题行带蓝色徽章与「少 ▫▫▫▫▫ 多」图例、tooltip 在格子上方（顶部行翻到下方）。」

### 改动自检清单
1. 用 token 还是写死了颜色 / 圆角 / 阴影？写死要有理由（自绘视觉才允许）。
2. 新增文案是否同时补了 `zh.js` 与 `en.js`，源码里没有硬编码中文？
3. 暗色主题下是否仍然成立（是否只消费了 token，没写死 `#fff` / `#f5f5f5`）？
4. 是否遵守无界：卡片没有描边 / 阴影，分隔靠留白与表面色，细线只用在该用的地方？
5. 表单控件是否避免了聚焦描边 / 光晕？按钮 / 链接是否保留了 Focus Blue 焦点环？
6. 断点是否只用 640 / 768 / 1100（加必要的 `max-[480px]` 特例）？`lg` 以下是否有合理回退？
7. 键盘与读屏：新交互元素是否可 Tab、有 `aria-label` / `aria-pressed`？
8. 用 Tailwind 的任意值类名时，**不要用模板字符串插值拼类名**（Tailwind 静态扫描扫不到，样式会静默失效——现有 BUG-94 就是这么来的）。

---

> 维护约定：本规范与代码必须保持一致（见 `AGENTS.md` §1）。改动影响颜色 / 字距 / 圆角 / 断点 / 组件外观时，请同步更新本文档；发现代码偏离规范或规范漏记的偏差，按 `AGENTS.md` §4 开 GitHub issue 而不在本文档里留吐槽。
