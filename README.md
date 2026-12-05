# 仲英学辅 · 资料库（zyxf）

> 西安交通大学仲英书院学业辅导中心的全栈在线资料库：按文件夹层级组织 PPT / Word / PDF / 图片等学习资料，提供智能搜索、AI 搜索、知识图谱与下载统计。文件直存阿里云 OSS，不占应用服务器带宽。

线上地址：<https://zyxf.top>

## 功能特性

- **资料管理**：文件夹任意嵌套；按名称、大小、时间排序，升降序可切换；拖拽 / 点击上传（前端直传 OSS）；后端提供面包屑数据（前端当前未在 UI 展示）
- **智能搜索**：名称子串、汉字缩写（搜「高数」命中「高等数学」）、拼音全拼与首字母（`gaoshu` / `gdsx`）、所在文件夹路径命中；名称命中排在路径命中之前，结果标注所属文件夹
- **AI 搜索**（可选）：搜索候选框顶部常驻「AI 搜索更多结果」入口，点一下即用当前关键词做一次 AI 检索——LLM 按需调用智能检索，命中的资料以可点击条目列在卡片里（跳转 / 预览），**不展示 LLM 正文**（只有一句固定说明）；查找中卡片四周为彩虹流光泛光。支持三种上游协议（OpenAI Chat Completions / OpenAI Responses / Anthropic Messages），浏览器端配置或服务器端 env 配置均可；游客限流、管理员豁免
- **全格式在线查看**：PDF 在浮层内用浏览器自带阅读器打开；代码 / 纯文本 / Markdown（支持 C/C++、Python、Java、JS/TS、SQL、TeX、YAML 等 30+ 种格式）按纯文本优雅渲染；图片类（PNG、JPG、WebP、GIF、SVG 等）支持缩放、旋转、拖拽平移；音视频（MP4、WebM、MP3、WAV、OGG 等）支持浏览器原生流式播放；Office 文档（Word / PPT / Excel）通过微软官方 Office Web Viewer 在线免下载预览；压缩包及二进制可执行文件提示安全下载。全套实现零按次计费成本，无商业预览服务依赖
- **下载**：点列表条目打开浮层，一键下载原文件
- **知识图谱**：按目录连接关系的力导向图，点击节点跳转到对应文件夹或打开文件浮层，支持全库视图与当前文件夹邻域放大
- **统计面板**（`/dashboard`）：近一年 GitHub 式下载热力图、文件类型分布、下载 / 占用排行、今日上传下载动态与累计下载量
- **权限模型**：管理员可新建文件夹、上传、删除、改名、移动、排序；游客与登录用户只读，但均可点「刷新」触发 OSS→本地库同步（按身份分层限流：游客 2 次/分钟 < 登录用户 5 次/分钟 < 管理员豁免）。全站还有一层 300 次/分钟/IP 的匿名兜底，昂贵的读接口另挂专属分层配额：智能搜索 60/240、统计（概览 + 热力图共用一桶）30/120（依次为游客次/分钟 · 登录用户次/分钟，管理员一律豁免、登录用户按 user id 计数不占出口 IP）

## 技术栈

| 分层 | 技术 | 说明 |
|---|---|---|
| 前端 | React 19 · React Router 7 · i18next · axios | SPA；登录态用 React Context 管理；i18next 中英双语 |
| 构建 / 测试 | Vite 8 · Vitest 5 + Testing Library | 前端测试跑 jsdom；后端测试用 Node 内置 node:test |
| 样式 | TailwindCSS 4 | 设计 token 与断点覆写见 `tailwind.config.js` / [docs/DESIGN.md](docs/DESIGN.md) |
| 动效 / 可视化 | framer-motion · GSAP · three.js · d3-force · lucide-react · react-icons | three.js 渲染登录页 WebGL 背景；d3-force 驱动知识图谱；图标用 lucide-react 与 react-icons |
| 后端 | Node.js ≥ 24.15 · Express 5 · node:sqlite | SQLite 为 Node 24 内置模块（WAL 模式），无原生编译依赖；24.15 是测试用的 `mock.module({ exports })` 的下界 |
| 后端安全 | jsonwebtoken（JWT）· bcryptjs · helmet · express-rate-limit | 生产启动时强校验 `JWT_SECRET` / `ADMIN_PASSWORD` / `CORS_ORIGIN` |
| 搜索辅助 | pinyin-pro | 拼音全拼 / 首字母 / 汉字缩写匹配 |
| 云服务 | Cloudflare Workers · D1 · R2 · Workers AI · 阿里云 DirectMail | 边缘一体化部署（Workers Static Assets + Hono + D1 + R2），注册验证码走阿里云 DirectMail（本地/自建部署亦兼容 Node + SQLite + OSS，见 `backend/`） |
| AI | Cloudflare Workers AI（`@cf/zai-org/glm-4.7-flash`） | 免 API Key 原生绑定，支持工具调用与 SSE 流式检索；亦支持前端自带 Key（OpenAI / Responses / Anthropic 协议） |
| 部署 | Cloudflare Workers（生产） / systemd + nginx（自建） | 生产环境运行于 Cloudflare（见 [worker/README.md](worker/README.md)）；原阿里云轻量服务器部署指南保留于 [docs/DEPLOY.md](docs/DEPLOY.md) |

## 快速开始

### 前置条件

- Node.js **≥ 24.15**（`node:sqlite` 内置模块与测试用的 `mock.module({ exports })` 均要求；后者从 24.15 才有，24.13 / 24.14 上后端测试会在 import 阶段大面积崩。CI 与部署统一 24）
  - 前端单独跑只要求 ≥ 24（前端不用 `mock.module`，`frontend/package.json` 的 engines 未收紧）
- 一个阿里云 OSS Bucket（[CORS 规则](docs/DEPLOY.md)需允许你的来源域名，Methods 含 `GET, POST, PUT, HEAD`）

### 启动

```bash
cp .env.example .env   # 编辑 .env，至少填写 OSS_* 凭证

# 后端（http://localhost:4000）
cd backend && npm install && npm run dev

# 前端（http://localhost:5173，/api 已代理到 4000）
cd frontend && npm install && npm run dev
```

首次启动自动创建 SQLite 数据库 `backend/data.db` 并按 `.env` 写入管理员账号（后续启动会持续同步 `ADMIN_PASSWORD`/角色，改密后重启即生效）。开发模式下 `JWT_SECRET` / `ADMIN_PASSWORD` 不做强度校验；生产环境必须达到 [部署文档](docs/DEPLOY.md) 的安全要求。

## 环境变量

仓库根目录的 `.env` 是唯一配置文件，本地开发与生产部署共用（已被 gitignore）。

| 变量 | 必填 | 说明 |
|---|---|---|
| `OSS_REGION` / `OSS_BUCKET` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | ✅ | 阿里云 OSS 凭证（专用 RAM 用户 + 单 bucket 最小权限，见[部署文档 §2.2](docs/DEPLOY.md)） |
| `JWT_SECRET` | 生产必填 | ≥ 32 位随机串，生产环境强度不达标拒绝启动 |
| `JWT_EXPIRES_IN` |  | JWT 有效期（默认 `7d`） |
| `ADMIN_USER` / `ADMIN_PASSWORD` | 生产必填 | 管理员账号的唯一权威来源：每次启动同步密码/角色，改密后重启即生效；密码 ≥ 12 位 |
| `PORT` |  | 后端端口（默认 4000） |
| `CORS_ORIGIN` |  | 跨域来源；同源反代部署可留空 |
| `OSS_KEY_PREFIX` / `OSS_ENDPOINT` |  | 上传根前缀 / 自定义直传 endpoint |
| `OSS_PUBLIC_BASE` | 生产必填 | 下载 URL 前缀（如 `https://oss.zyxf.top`）。漏配拒绝启动，见 [docs/DEPLOY.md 4.2.6](docs/DEPLOY.md) |
| `ESA_SITE_ID` / `ESA_ACCESS_KEY_ID` / `ESA_ACCESS_KEY_SECRET` |  | 删除/改名后刷新 ESA 缓存（`PurgeCaches`）。AK 缺省复用 `OSS_*`；不填则跳过 |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` |  | 三者齐备才启用 AI 搜索，留空则该接口返回 503 |
| `LLM_PROTOCOL` |  | 上游协议：`openai-completions`（默认，OpenAI/GLM/DeepSeek 等 `/chat/completions` 接口）/ `openai-responses`（OpenAI `/responses`）/ `anthropic-messages`（Anthropic `/messages`）。旧值 `openai` / `anthropic` 仍兼容。前端设置里的「API 协议」可让用户用自带 Key 覆盖它 |
| `DM_ACCESS_KEY_ID` / `DM_ACCESS_KEY_SECRET` / `DM_ACCOUNT_NAME` |  | 三者齐备才启用用户注册（阿里云邮件推送 DirectMail 发送邮箱验证码），留空则注册发码接口返回 503 |
| `DM_FROM_ALIAS` |  | 发件人显示名（默认「仲英学辅」） |

## 项目结构

```
zyxf/
├── backend/               # Express 后端
│   ├── src/
│   │   ├── index.js       # 入口：helmet / 限流 / 生产安全校验
│   │   ├── db.js          # SQLite 初始化
│   │   ├── auth.js        # JWT 签发与鉴权
│   │   ├── oss.js         # OSS 直传 / 下载签名
│   │   ├── searchService.js / searchMatch.js   # 智能搜索（路由与 AI 工具共用）
│   │   ├── llm.js         # LLM 流式客户端（OpenAI / Anthropic，可选启用）
│   │   ├── llmProtocols.js # 上游协议适配（请求体与 SSE 形状翻译，纯函数）
│   │   └── routes/        # auth / folders / files / search / chat / stats / sync
│   └── test/
├── frontend/              # React 前端
│   ├── src/
│   │   ├── pages/         # BrowsePage / DashboardPage / AuthPage（登录+注册） / AboutPage / DisclosurePage（公示栏） / DzhzPage（岱宗盒子） / DzhzLegalPage（/dzhz/legal 用户协议与隐私政策） / DzhzLicensePage（/dzhz/license 开源协议）
│   │   │                  #   页面级子模块：pages/Browse/、pages/Dashboard/、pages/Disclosure/（结构性数据 + 投稿邮箱）、
│   │   │                  #   pages/Dzhz/（/dzhz 临时复刻页：content.html + base.css + WebGL/滚动脚本；legalContent.json 是 App 的 EULA 正文、gpl-3.0.txt 是 GPL 原文；图片在 public/dzhz-assets/）
│   │   ├── components/    # 文件列表 / 预览 / 知识图谱 / AI 搜索卡 / 菜单等
│   │   └── test/          # vitest 测试
└── docs/
│   ├── DEPLOY.md          # 部署指南（systemd + nginx + HTTPS）
│   └── DESIGN.md          # 设计系统规范
```

> 缺陷与改进追踪在 **GitHub Issues**：<https://github.com/Guochaoo/zyxf/issues>（约定见 `AGENTS.md` §4）。

## 测试与持续集成

```bash
cd backend  && npm test    # node:test（API / 搜索 / 聊天路由）
cd frontend && npm test    # vitest + Testing Library
```

推送到 `dev`、或 Pull Request 到 `main` 时，GitHub Actions 自动跑前后端测试（另含依赖漏洞门禁 `npm audit` 与前端构建产物校验）；合并到 `main` 触发部署：前端在 runner 上构建、`deploy/deploy.sh` 在服务器上换产物并重启后端，任一步失败都会自动回滚到部署前的修订与上一份产物。

## 部署

生产部署（阿里云轻量应用服务器 + **systemd 托管后端 + nginx 托管前端 + certbot/ZeroSSL 配 HTTPS**）见 **[docs/DEPLOY.md](docs/DEPLOY.md)**，含防火墙、OSS 跨域与常见故障排查。

## 设计规范

UI 遵循受 Vercel 启发、以「无界」（边界靠表面色深浅 / 留白 / 投影海拔，而非边框线）为核心的设计系统：色彩 token、OPPO Sans 排版、组件样式、三栏布局与阴影层级，详见 **[docs/DESIGN.md](docs/DESIGN.md)**（中文，逐条对应代码实现）。

## 许可证

代码以 [Apache-2.0](LICENSE) 协议发布。构建期从 npm 拉取的 OPPO Sans 字体遵循其自身协议（协议原文随构建产物分发，见 `frontend/public/licenses/`）。

## 关于

仲英书院学业辅导中心 · 学业资料共享平台。问题反馈请联系 [xjtuzyxf@163.com](mailto:xjtuzyxf@163.com)。
