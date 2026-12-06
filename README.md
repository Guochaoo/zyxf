# 仲英学辅 · 资料库（zyxf）

> 西安交通大学仲英书院学业辅导中心的在线资料库：按文件夹层级组织 PPT / Word / PDF / 图片 / 音视频等学习资料，提供智能搜索、AI 搜索、知识图谱与下载统计。生产环境采用 **Cloudflare Workers 一体化架构**（Static Assets + Hono + D1 + R2 + Workers AI），资料直存 Cloudflare R2 并经自定义下载域边缘直出。

- 线上主站：<https://zyxf.top>
- R2 下载域：<https://dl.zyxf.top>

## 功能特性

- **资料管理**：文件夹任意嵌套；按名称、大小、时间排序，升降序可切换；拖拽 / 点击上传（前端 S3 Presigned PUT 直传 R2）；后端返回面包屑数据（前端当前未在 UI 展示）
- **智能搜索**：名称子串、汉字缩写（搜「高数」命中「高等数学」）、拼音全拼与首字母（`gaoshu` / `gdsx`）、所在文件夹路径命中；名称命中排在路径命中之前，结果标注所属文件夹
- **AI 搜索**：搜索候选框顶部提供「AI 搜索更多结果」入口，点击即用当前关键词触发一次 AI 检索——LLM 按需调用资料库工具检索，命中的资料以可点击条目列在卡片里（跳转 / 预览），**不展示 LLM 正文**。线上生产直接绑定 **Cloudflare Workers AI**（`@cf/zai-org/glm-4.7-flash`），免 Key 开箱即用（本地 Node `backend/` 可通过 `.env` 配置 `LLM_*` 上游协议）
- **全格式在线查看**：PDF 在浮层内用浏览器自带阅读器打开；代码 / 纯文本 / Markdown（30+ 种格式）按纯文本解码渲染（兼容 UTF-8 / GB18030）；图片（PNG、JPG、WebP、GIF、SVG 等）支持缩放、旋转、拖拽平移；音视频（MP4、WebM、MP3、WAV、OGG 等）支持 `Range` 分片流式播放；Office 文档（Word / PPT / Excel）通过微软官方 Office Web Viewer 免下载预览；压缩包及可执行文件提示安全下载
- **下载**：点击条目打开浮层或直接下载；客户端请求 `/api/files/:id/url` 完成下载记账后，由 `dl.zyxf.top` R2 自定义域边缘直出（未配公共下载域时回落同源 `/api/files/:id/raw`）
- **知识图谱**：按目录连接关系的力导向图，点击节点跳转文件夹或打开文件浮层，支持全库视图与当前文件夹邻域放大
- **统计面板**（`/dashboard`）：近一年 GitHub 式下载热力图、文件类型分布、下载 / 占用排行、今日上传下载动态与累计下载量；Worker 侧对目录树（60s）与统计数据（30s）接入 **Cloudflare Cache API（`caches.default`）**，写路径主动失效，并每天定时清理超过保留期的 `download_logs`
- **权限模型**：仅保留登录入口（已下线邮箱注册与 DirectMail 发信）；管理员可新建文件夹、上传、删除、改名、移动、排序；游客与登录用户只读，并可点「刷新」触发 R2 → D1 同步（若运行 Node 版 `backend/`，同时提供基于 `express-rate-limit` 的分层接口限流）

## 技术栈

| 分层 | 技术 | 说明 |
|---|---|---|
| 前端 | React 19 · React Router 7 · i18next · axios | SPA；登录态用 React Context 管理；中英双语；已迁入 Workers Static Assets 同源托管 |
| 构建 / 测试 | Vite 8 · Vitest 5 + Testing Library | 前端测试跑 jsdom；Worker 与 Node 后端测试均使用 Node 内置 `node:test` |
| 样式 | TailwindCSS 4 | 设计 token 与断点覆写见 `tailwind.config.js` / [docs/DESIGN.md](docs/DESIGN.md) |
| 动效 / 可视化 | framer-motion · GSAP · three.js · d3-force · lucide-react · react-icons | three.js 渲染登录页 WebGL 背景；d3-force 驱动知识图谱；图标用 lucide-react 与 react-icons |
| 生产边缘后端 | Cloudflare Workers · Hono · D1 · R2 · Workers AI | 生产核心：`worker/` 承担 API、Static Assets SPA 兜底、Edge Cache、Cron 日志清理与 R2 签名 |
| 兼容本地后端 | Node.js ≥ 24.15 · Express 5 · node:sqlite | 保留在 `backend/` 供本地开发与单测，核心纯函数（`searchMatch.js`）由 `worker/` 直接复用 |
| 安全与搜索 | WebCrypto JWT · scrypt / bcryptjs · pinyin-pro | Worker 使用原生 WebCrypto（兼容历史 Node JWT 与 bcrypt 密码）；拼音全拼 / 首字母 / 汉字缩写匹配 |
| 部署与 CI | Cloudflare Workers Builds · GitHub Actions | 推代码触发 GitHub Actions 全端测试与 `npm audit`；合入 `main` 后由 Workers Builds 自动构建并 `wrangler deploy` |

## 快速开始

### 前置条件

- Node.js **≥ 24.15**（`backend/` 使用内置 `node:sqlite` 与测试 `mock.module({ exports })`；纯跑 `frontend/` 或 `worker/` 需 Node ≥ 24）

### 方式 A：Cloudflare Worker 本地开发（推荐，贴近生产）

```bash
# 1. 构建前端静态产物（供 Worker Static Assets 托管）
cd frontend && npm install && npm run build

# 2. 初始化本地 D1 表结构并启动 Wrangler 本地模拟环境（D1 / R2 / Workers AI）
cd ../worker && npm install
npm run migrate:local
npm run dev
```

敏感配置通过 `worker/.dev.vars`（本地）或 `npx wrangler secret put`（线上）提供，详见 [worker/README.md](worker/README.md)。

### 方式 B：Node 后端 + Vite 前端本地联调（兼容模式）

```bash
cp .env.example .env   # 编辑 .env，按需填写存储凭证（R2 或 OSS）

# 后端（http://localhost:4000）
cd backend && npm install && npm run dev

# 前端（http://localhost:5173，/api 已代理到 4000）
cd frontend && npm install && npm run dev
```

首次启动 `backend/` 会自动创建 SQLite 数据库 `backend/data.db` 并按 `.env` 写入管理员账号。

## 环境变量与配置

### 1. 生产环境（`worker/wrangler.toml` + `wrangler secret`）

非敏感配置收敛在 [worker/wrangler.toml](worker/wrangler.toml)（含 D1 `zyxf-db`、R2 `zyxf`、Workers AI、Cron `0 3 * * *` 与 `R2_PUBLIC_BASE = "https://dl.zyxf.top"` 等）；敏感密钥通过 `npx wrangler secret put` 写入 Cloudflare：

| Secret / 变量 | 位置 | 说明 |
|---|---|---|
| `JWT_SECRET` | Secret（必填） | ≥ 32 位随机串，用于签发/校验 HMAC-SHA256 JWT |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Secret（必填） | 管理员账号凭证（线上密码走 `scrypt`/兼容 `bcrypt`） |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Secret（上传必填） | R2 S3 API 凭证，用于签发浏览器直传预签名 `PUT` URL |
| `R2_PUBLIC_BASE` / `R2_KEY_PREFIX` | `wrangler.toml` `[vars]` | 下载自定义域（`https://dl.zyxf.top`）与对象键前缀（`zyxf/`） |
| `WORKERS_AI_MODEL` | `wrangler.toml` `[vars]` | Workers AI 模型（当前 `@cf/zai-org/glm-4.7-flash`） |
| `DOWNLOAD_LOG_RETENTION_DAYS` | `wrangler.toml` `[vars]` | 下载日志保留天数（默认 `400`，由 Cron 定时清理） |
| `CORS_ORIGIN` | `wrangler.toml` `[vars]` | 允许跨域来源（`https://zyxf.top`） |

### 2. 本地兼容后端（根目录 `.env`）

使用 `backend/` 本地启动或自建部署时，参考 [.env.example](.env.example) 配置 `PORT`、`JWT_SECRET`、`ADMIN_USER`/`ADMIN_PASSWORD`、`STORAGE_DRIVER`（`r2` 或 `oss`）与对应存储/LLM 变量（已被 `.gitignore` 忽略，绝不提交）。

## 项目结构

```text
zyxf/
├── worker/                # Cloudflare Worker 生产后端（Hono + Static Assets + D1 + R2 + Workers AI）
│   ├── src/
│   │   ├── index.js       # 入口：CORS / 安全头 / 认证中间件 / Cron 日志清理 / Static Assets 兜底
│   │   ├── cache.js       # Cloudflare Cache API 封装（tree 60s / stats 30s，写路径失效）
│   │   ├── db.js / auth.js / storage.js   # D1 查询、WebCrypto JWT/scrypt、R2 预签名/对象管理
│   │   └── routes/        # auth / folders / files / search / chat / stats / sync
│   ├── scripts/           # SQLite → D1 导出脚本、OSS → R2 迁移脚本
│   ├── schema.sql         # D1 数据库表结构
│   ├── wrangler.toml      # Worker 绑定、模块别名（pinyin-pro）、Cron 与生产变量配置
│   └── test/              # node:test Worker 集成测试
├── frontend/              # React 前端（Vite + TailwindCSS）
│   ├── src/
│   │   ├── pages/         # BrowsePage / DashboardPage / AuthPage（登录） / AboutPage / DisclosurePage（公示栏）
│   │   │                  #   页面级子模块：pages/Browse/、pages/Dashboard/、pages/Disclosure/
│   │   ├── components/    # 文件列表 / 预览 / 知识图谱 / AI 搜索卡 / 菜单等
│   │   ├── hooks/         # 跨组件复用 hook（useAiSearch / useTheme / useLocale / useMediaQuery 等）
│   │   ├── data/          # resource.js：轻量请求去重、取消与内存缓存层
│   │   └── test/          # Vitest 测试
├── backend/               # Node.js Express 本地/兼容后端，并存放跨端共享纯函数模块
│   ├── src/
│   │   ├── searchMatch.js     # 供 backend 与 worker 共用的搜索匹配纯函数
│   │   ├── llmProtocols.js    # 本地 backend 上游 LLM 协议适配纯函数
│   │   ├── index.js / db.js / auth.js / oss.js / storage/ / llm.js / services/ / libraryCaches.js
│   │   └── routes/        # auth / folders / files / search / chat / stats / sync
│   └── test/              # node:test 后端测试
└── docs/
    ├── DEPLOY.md          # 自建服务器部署参考（systemd + nginx + HTTPS，历史归档备查）
    ├── DESIGN.md          # 设计系统规范
    └── openapi.yaml       # Cloudflare Web Assets / Schema Validation 用 OpenAPI 3.0.3 架构
```

> 缺陷与改进追踪在 **GitHub Issues**：<https://github.com/Guochaoo/zyxf/issues>（约定见 `AGENTS.md` §4）。

## 测试与持续集成

```bash
cd backend  && npm test    # node:test（Node 后端与共用纯函数）
cd frontend && npm test    # Vitest + Testing Library
cd worker   && npm test    # node:test（Worker 路由 / Cache API / Cron）
```

推送到 `dev` 或向 `main` 提交 Pull Request 时，GitHub Actions（[.github/workflows/ci.yml](.github/workflows/ci.yml)）自动执行 `Backend tests`、`Frontend tests + build` 与 `Worker tests`（三端均含 `npm audit --omit=dev --audit-level=high` 安全门禁与前端构建产物校验）。

## 部署

- **生产自动部署**：所有改动在 `dev` 开发并推送验证后，按需经 PR 合入 `main`，由 **Cloudflare Workers Builds** 自动执行前端构建（`cd ../frontend && npm ci && npm run build`）与 `npx wrangler deploy` 发布到 `zyxf.top`（不要在代码未推送远端时本地手动 `wrangler deploy`，约定见 `AGENTS.md` §2.3）。更多资源配置见 [worker/README.md](worker/README.md)。
- **历史冷回滚保留**：[.github/workflows/deploy.yml](.github/workflows/deploy.yml) 与 [docs/DEPLOY.md](docs/DEPLOY.md) 仅作手动冷回滚/自建部署历史参考，不再监听 `main` 自动推送。

## 设计规范

UI 遵循以「无界」（边界靠表面色深浅 / 留白 / 投影海拔，而非边框线）为核心的设计系统：色彩 token、OPPO Sans 排版、组件样式、三栏布局与阴影层级，详见 **[docs/DESIGN.md](docs/DESIGN.md)**。

## 许可证

代码以 [Apache-2.0](LICENSE) 协议发布。构建期从 npm 拉取的 OPPO Sans 字体遵循其自身协议（协议原文随构建产物分发，见 `frontend/public/licenses/`）。

## 关于

仲英书院学业辅导中心 · 学业资料共享平台。问题反馈请联系 [xjtuzyxf@163.com](mailto:xjtuzyxf@163.com)。
