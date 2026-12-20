# AGENTS.md — Agent 协作规范

> 本文件是 agent（与开发者）在本仓库协作时必须遵守的硬性约定。
> 每次开工前先读本文件；改动涉及文档/行为时，必须遵守下文相应条款。

## 0. 项目仓库布局与启动方式

### 0.1 仓库布局

```
zyxf/
├── worker/                # Cloudflare Worker 后端（Hono + Static Assets + D1 + R2 + Workers AI）
│   ├── src/
│   │   ├── index.js       # 入口：requestId / CORS / 安全头 / 认证中间件 / Cron 日志清理 / Static Assets 兜底
│   │   ├── constants.js   # 前后端共享常量（DAY_MS / 搜索与 AI 限额 / 上传上限 / 缓存 TTL，前端经 @worker/constants.js 复用）
│   │   ├── logger.js      # 结构化 JSON 日志（附带 requestId / method / path）
│   │   ├── cache.js       # Cloudflare Cache API 封装（tree 60s / stats 30s，写路径失效）
│   │   ├── db.js          # D1 查询封装
│   │   ├── auth.js        # WebCrypto JWT 与 scrypt/bcrypt 密码校验
│   │   ├── oauth.js       # OAuth 统一出口（实现拆在 src/oauth/{crypto,github,users}.js）
│   │   ├── storage.js     # R2 预签名 PUT 与对象管理
│   │   ├── searchMatch.js # 搜索匹配纯函数（前缀 / 子串 / 汉字缩写 / 拼音）
│   │   ├── extPolicy.js   # 扩展名策略纯函数（前端经 vite @worker 别名复用）
│   │   └── routes/        # auth / folders / files / search / chat / stats / sync
│   ├── schema.sql         # D1 建表脚本
│   ├── wrangler.toml      # Worker 绑定、Cron 与变量配置
│   └── test/              # node:test 测试（含 openapi.test.js 路由契约校验）
├── frontend/              # React 前端（Vite + TailwindCSS + ESLint flat config）
│   ├── src/
│   │   ├── styles/        # tokens.css：全站唯一 CSS 变量定义源（详见 docs/TOKENS.md）
│   │   ├── constants/     # layout / motion / interaction / events / storageKeys / routes
│   │   ├── pages/         # BrowsePage / DashboardPage / AuthPage（登录） / AboutPage / DisclosurePage（公示栏）
│   │   │                  #   页面级子模块：pages/Browse/、pages/Dashboard/、pages/Disclosure/
│   │   ├── components/    # 文件列表 / 预览 / 知识图谱（KnowledgeGraph/）/ 菜单（StaggeredMenu/）/ AI 搜索卡等
│   │   ├── hooks/         # 跨组件复用的 hook（useAiSearch / useTheme / useLocale / useMediaQuery 等）
│   │   ├── data/          # resource.js：轻量数据层（请求去重/取消/缓存/失效），新数据请求优先复用
│   │   └── test/          # vitest 测试（含 tokens.test.js 令牌/层叠/对比度门禁）
│   └── eslint.config.js   # ESLint flat config（npm run lint，已接入 CI）
└── docs/
    ├── DESIGN.md          # 设计理念、布局与组件规范
    ├── TOKENS.md          # 设计令牌与工程常量真值表
    └── openapi.yaml       # Cloudflare Web Assets 用 OpenAPI 3.0.3 架构
```

> 缺陷与改进追踪在 **GitHub Issues**（<https://github.com/xjtu-zyxf/zyxf/issues>），仓库内不再维护清单文档（§4）。

### 0.2 启动方式

```bash
# Worker 后端 → http://127.0.0.1:8787（本地模拟 D1 / R2 / Workers AI）
cd worker && npm install && npm run migrate:local && npm run dev

# 前端 → http://localhost:5173（/api 已代理到 8787）
cd frontend && npm install && npm run dev
```

- 敏感配置通过 `worker/.dev.vars`（本地）或 `wrangler secret put`（线上）写入，详见 `worker/README.md`。
- ⚠️ **「测试过了但页面不对」先怀疑 Vite 的 transform 缓存**（2026-10-12 一天内踩了两次）：同一文件被连续写入（agent 批量编辑尤其常见）时，dev server 可能留着两份写入之间的**中间态模块**，表现为白屏或 `ReferenceError: X is not defined`，而磁盘上的源码与 `npm test` 都是对的。`touch` 那个文件或重启 dev server 即可恢复。**所以改完必须在真页面里看一遍**，测试绿不等于浏览器里跑的是新代码。

## 1. 文档维护（docs/ + README）

仓库内的文档（`README.md`、`worker/README.md`、`docs/DESIGN.md`、`docs/openapi.yaml`）必须与代码保持一致；**缺陷与改进追踪在 GitHub Issues**（见 §4），仓库内不再维护清单文档。

- **触发时机**：每次代码改动若影响文档描述的行为、路径、端口、断点、环境变量、token、目录或组件，就必须同步更新对应文档。
  - 高频影响点：`frontend/src/test` 路径、issue 编号引用（`#NN`，以及迁移前的 `BUG-<n>` / `IMPROVE-<n>`）、tailwind token（如 `shadow-card` 是否仍存在）、右栏 `300px`/`lg` 断点、登录入口位置、`rb-btn-dark` 圆角等。
- **同步节奏**：可以每条消息后立即更新，也可以按内容分批（隔几条消息）更新一次；但**本轮会话结束前**必须确保文档与本轮所有改动一致。
- **完成时说明**：若本次改动未影响文档，明确说「无文档需更新」；若影响了，列出更新了哪些文档及对应改动。
- **追加要求**：当人类对 AGENTS.md 提出新的工程化要求时，按实际工程化结构更新本文件；保持简洁、不冗余。

## 2. Git 流程

> 本项目为个人维护的小项目，直接在 `dev` 上开发，不创建临时分支。

### 2.0 提交署名（必须先确认）

本仓库的提交必须署名到 GitHub 账号 **`Guochaoo`**，其对应邮箱为 **`2066803627@qq.com`**。

- **易错点**：本机全局 `.gitconfig` 里的 `user.email` 是 `guochao@users.noreply.github.com`，该地址在 GitHub 上归属**另一个账号** `guochao`（非 `Guochaoo`），用它提交会导致署名、头像、贡献图全部记错人。
- 由于 `.git/config` 是本地文件、不随仓库分发，**换机器或重新 clone 后要重新设置**：

  ```bash
  git config user.name "Xu Guochao"
  git config user.email "2066803627@qq.com"
  ```

- 提交前可用 `git config user.email` 复核；发现署名错误时，先纠正配置，再决定是否重写历史（改写已推送/已合并的历史需人类明确同意）。

### 2.1 开发前
- 新会话要开始改动时，**先** `git checkout dev && git pull origin dev`，确保基于最新远程 `dev`，然后直接在本地 `dev` 上改动。

### 2.2 开发中
- **提交频率由 agent 自行判断**：既不要在很长一段时间不 commit（避免改动大量积压、难以 review），也不要每个小改动都 commit（避免碎片化）。以「一个逻辑完整、可独立 review 的增量」为粒度做一次 commit。

### 2.3 提交、预览构建、合并与自动部署
- **标准工作流（预览优先）**：
  1. 在本地 `dev`（或基于 `dev` 的新分支）完成改动与本地测试（`npm test` / `npm run build`）。
  2. 提交并推送到远端 `dev`（或对应分支），由 **Cloudflare Workers Builds** 自动触发**预览构建（Preview URL）**。
  3. 在预览地址验收无误后，再通过 PR（或经人类明确要求后）合并到 `main`，由 Cloudflare Workers Builds 自动构建并发布正式版（`zyxf.top`）。
- **禁止本地执行 `wrangler` 命令**：不要在本地直接运行 `wrangler deploy`、`wrangler versions upload` 或其他 `wrangler` 部署/远端变更指令；构建、预览与发布一律通过推送远端仓库触发 Cloudflare 自动构建完成。
- **注意**：`AGENTS.md` 属于仓库规范文件，**不要加入 `.gitignore`**，随代码正常提交推送。

### 2.4 外网访问与代理
- 访问 GitHub（push / pull）、npm registry、外网 API 等出现**连接超时 / 连接被重置**时，先判断是否为网络可达性问题（如 `curl -sI https://github.com` 超时），再尝试走本地代理，而不是反复重试或直接判定失败。
- 代理端口**不要写死**：`7897` 是 Clash 的 mixed 口、`7890` 是它的 HTTP 口，机器上常常只监听其中一个。先确认再拼 env：

  ```powershell
  # 先看哪个在听，再用它
  Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 7890,7891,7897,10809 } | Select-Object LocalPort -Unique
  $env:HTTP_PROXY="http://127.0.0.1:7890"; $env:HTTPS_PROXY="http://127.0.0.1:7890"
  ```

  > 2026-11-21 实测：按 7897 设完报 `Could not connect to server`，而实际只有 7890 在听；同一次故障里 `api.github.com` 可达、`github.com:443` 超时（对 github.com 的干扰），走代理后 push 立刻成功。

  Git Bash / Bash（或仅给单条命令加前缀；端口同上，按实际监听的填）：

  ```bash
  export HTTP_PROXY=http://127.0.0.1:7890 HTTPS_PROXY=http://127.0.0.1:7890
  git push origin dev
  ```

- 注意：环境变量只对**当前 shell 会话**生效，新会话需重新设置；`git config` 里的 `http.proxy` 属持久配置，不要为临时故障写入。

## 3. 变更记录原则
- 行为无关的改动（纯文档/注释/格式化）与行为改动分开表述，便于 review。
- 只跑必要验证；文档改动不影响测试的，说明即可。

## 4. 缺陷与改进追踪（GitHub Issues）

> 追踪载体是 **GitHub Issues**：<https://github.com/xjtu-zyxf/zyxf/issues>。
> 2026-09-20 之前用仓库内 `docs/ISSUES.md`（`BUG-<n>` / `IMPROVE-<n>` 编号）；该文件已删除，**已归档的 151 条不迁移**
> （需要时用 `git log --all -- docs/ISSUES.md` 翻历史），当时待处理的 10 条已迁到 issue 并在标题里保留原编号前缀。

- **建档**：**agent 自己**发现的缺陷、待改进点、以及评估为误报/协议性约束的扫描标记，都要**开 issue**（`gh issue create`），不要只留在聊天或提交说明里。
  - **例外——人类直接指出并要求修的，不开 issue**：人类在对话里点名的问题（「hover 这种右侧边缘的格子有些会被挡住」）由人类自己掌握上下文，直接修即可；开 issue 反而多一份要维护的副本。
  - 类型标签：缺陷 `bug`、改进/建议 `enhancement`（沿用 GitHub 默认标签）。
  - 严重度标签：`P0` 功能错误 / 崩溃 / 安全 / 阻塞发布 · `P1` 性能退化 / 逻辑隐患 / 有成本或安全影响 · `P2` 健壮性 / 规范 / 边缘 case / 轻微改进。
  - 范围标签：`前端` / `后端` / `工程` / `安全` / `测试`；有意的取舍或暂不动再加 `暂缓`。
  - **正文写全背景**（现状 / 影响 / 修法 / 验证），保留具体数值、复现路径、约束与踩坑：目标是「以后接手的人不必重新调研就能动手」。定位写「文件 + 关键字」，别只写行号（会漂移）。
- **修复**：commit message 里写 `closes #<issue>`（如 `fix(frontend): …（closes #50）`），合并后 GitHub 自动关闭；**不在代码里回填历史编号注释**。人类直接指出的修复没有 issue 号，正常写 `fix(...)` 即可，不要为了凑 `closes` 去补建 issue。
- **注释只留在「不看就容易改错」的地方**：仅当修复的原因/约束从代码本身看不出来时，在修复处留**一行**注释，形如 `// #54：校验必须和 UPDATE 同事务，否则并发能写出环`；一行说不完就不写（背景属于 issue 与 commit message），不复述代码在做什么。
- **迁移前的旧编号**：代码里 2026-09-20 之前写的 `BUG-<n>` / `IMPROVE-<n>` 注释保留原样；迁移过来的条目标题带同样前缀，可用 `gh issue list --search "BUG-94"` 查到，已归档的只能从 `git log` 里翻。
- **收尾**：修完在 issue 里补一行验证结论（跑了哪些测试、实测数据/截图），再关闭。
