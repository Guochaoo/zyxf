# AGENTS.md — Agent 协作规范

> 本文件是 agent（与开发者）在本仓库协作时必须遵守的硬性约定。
> 每次开工前先读本文件；改动涉及文档/行为时，必须遵守下文相应条款。

## 0. 项目仓库布局与启动方式

### 0.1 仓库布局

```
zyxf/
├── backend/               # Express 后端（资源库 API、智能搜索、AI 搜索服务）
│   ├── src/
│   │   ├── index.js       # 入口：helmet / 限流 / 生产安全校验
│   │   ├── db.js          # SQLite 初始化
│   │   ├── auth.js        # JWT 签发与鉴权
│   │   ├── oss.js         # OSS 直传 / 下载签名
│   │   ├── searchService.js / searchMatch.js   # 智能搜索（路由与 AI 工具共用）
│   │   ├── llm.js         # LLM 流式客户端（OpenAI / Anthropic，可选启用）
│   │   ├── llmProtocols.js # 上游协议适配（请求体与 SSE 形状翻译，纯函数）
│   │   ├── services/      # 领域业务层：folders（子树搬迁/整树/面包屑）/ files（上传校验/下载记账）
│   │   ├── libraryCaches.js # 树/搜索/统计三缓存的统一失效入口（写路径必须调）
│   │   └── routes/        # auth / folders / files / search / chat / stats / sync（薄路由：参数+权限+HTTP 映射）
│   └── test/
├── frontend/              # React 前端（Vite + TailwindCSS）
│   ├── src/
│   │   ├── pages/         # BrowsePage / DashboardPage / AuthPage（登录+注册） / AboutPage / DisclosurePage（公示栏） / DzhzPage（岱宗盒子） / DzhzLegalPage（/dzhz/legal 用户协议与隐私政策） / DzhzLicensePage（/dzhz/license 开源协议）
│   │   │                  #   页面级子模块：pages/Browse/、pages/Dashboard/（容器 + 数据 hook + 纯展示件）、
│   │   │                  #   pages/Disclosure/（公示页结构性数据 + 投稿邮箱，展示文案在 i18n 的 disclosure 段）、
│   │   │                  #   pages/Dzhz/（deepseek.com/harness 的临时 1:1 复刻：content.html + base.css + Hero 着色器/滚动脚本）
│   │   ├── components/    # 文件列表 / 预览 / 知识图谱 / AI 搜索卡 / 菜单等
│   │   ├── hooks/         # 跨组件复用的 hook（useAiSearch / useSettingsRoute / useMediaQuery 等）
│   │   ├── data/          # resource.js：轻量数据层（请求去重/取消/缓存/失效），新数据请求优先复用
│   │   └── test/          # vitest 测试
├── docs/
│   ├── DEPLOY.md          # 部署指南（systemd + nginx + HTTPS）
│   └── DESIGN.md          # 设计系统规范
├── .env                   # 唯一配置文件（已被 .gitignore 忽略，绝不提交）
└── .env.example           # 环境变量模板
```

> 缺陷与改进追踪在 **GitHub Issues**（<https://github.com/Guochaoo/zyxf/issues>），仓库内不再维护清单文档（§4）。

### 0.2 启动方式

```bash
# 后端 → http://localhost:4000
cd backend && npm install && npm run dev

# 前端 → http://localhost:5173（/api 已代理到 4000）
cd frontend && npm install && npm run dev
```

- 首次启动自动创建 SQLite 数据库 `backend/data.db` 并按 `.env` 的 `ADMIN_USER`/`ADMIN_PASSWORD` 写入管理员账号；`.env` 至少需填写 `OSS_*` 凭证（见 README）。用户注册（邮箱验证码）需额外填写 `DM_*` 三项，未配置时仅注册功能返回 503。
- ⚠️ **「测试过了但页面不对」先怀疑 Vite 的 transform 缓存**（2026-10-12 一天内踩了两次）：同一文件被连续写入（agent 批量编辑尤其常见）时，dev server 可能留着两份写入之间的**中间态模块**，表现为白屏或 `ReferenceError: X is not defined`，而磁盘上的源码与 `npm test` 都是对的。`touch` 那个文件或重启 dev server 即可恢复。**所以改完必须在真页面里看一遍**，测试绿不等于浏览器里跑的是新代码。

## 1. 文档维护（docs/ + README）

仓库内的文档（`README.md`、`docs/DEPLOY.md`、`docs/DESIGN.md`）必须与代码保持一致；**缺陷与改进追踪在 GitHub Issues**（见 §4），仓库内不再维护清单文档。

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

### 2.3 提交、合并与自动部署
- 完成改动后：提交到本地 `dev` → **push 到远程 `dev`**。
- 仅当人类明确要求时，才从 `dev` 提交 PR 到 **`main`**，审核后合并进生产分支。
- **线上部署一律由远程仓库推送触发 Cloudflare Workers Builds 自动完成**：对于修改的代码必须先提交并推送到远程仓库，由 Cloudflare 自动构建发布，**严禁未推送代码就直接在本地执行 `wrangler deploy` 手动上线**（避免线上运行版本与仓库脱节）。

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

> 追踪载体是 **GitHub Issues**：<https://github.com/Guochaoo/zyxf/issues>。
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
