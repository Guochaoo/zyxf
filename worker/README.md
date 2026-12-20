# zyxf — Cloudflare Workers 一体化架构

本项目采用 **Cloudflare Workers Static Assets** 一体化架构，将 React 前端单页应用与 Hono 后端 API 整合部署在同一个 Worker 项目中。

## 1. 架构总览

- **前端托管**：由 Cloudflare 边缘全球 CDN 直接托管静态编译资产（`frontend/dist`），不消耗 Worker CPU 时间；支持单页应用（SPA）前端路由兜底。
- **后端 API**：基于轻量极速的 **Hono** 框架，拦截 `/api/*` 路径。
- **关系数据库**：**Cloudflare D1** (`zyxf-db`)，部署在香港/亚太（APAC/HKG）低延迟区域，100% 兼容 SQLite。
- **对象存储**：**Cloudflare R2** (`zyxf` 存储桶)，支持通过 Worker 原生 binding 零内网流量费流式直出，同时兼容 S3 预签名直传协议与公共 CDN 域名加速。
- **安全与认证**：使用原生 WebCrypto 实现 HMAC-SHA256 JWT 签发与核验；密码采用 `scrypt`（兼容历史 bcrypt）存储。

## 2. 线上绑定的 Cloudflare 资源

- **Worker 应用名称**：`zyxf`
- **D1 数据库**：
  - 数据库名：`zyxf-db`
  - 数据库 ID：`01fa99b3-4957-41b5-a218-551f658950fc`
  - 所在区域：`APAC`（绑定 HKG 香港数据中心）
- **R2 存储桶**：
  - 存储桶名：`zyxf`
  - 所在区域：`APAC`

## 3. 开发与部署指令

```bash
# 1. 安装依赖
npm install

# 2. 运行单测
npm test

# 3. 本地开发调试（自动模拟本地 D1 与 R2）
npm run dev

# 4. 前端构建与部署（仅推远端后由 Cloudflare Workers Builds 自动执行）
cd ../frontend && npm run build
cd ../worker && npm run deploy
```

## 4. 敏感 Secrets 与变量管理

非敏感变量集中在 `wrangler.toml` `[vars]`（`R2_PUBLIC_BASE`、`R2_KEY_PREFIX`、`WORKERS_AI_MODEL`、`DOWNLOAD_LOG_RETENTION_DAYS`、`CORS_ORIGIN`、`JWT_EXPIRES_IN`、`GITHUB_ORG`、`GITHUB_ADMIN_TEAM`、`OAUTH_PUBLIC_ORIGIN`）。

敏感密钥通过 Cloudflare Wrangler 命令行安全设置（本地开发写入 `worker/.dev.vars`，本地联调 GitHub 登录时可覆写 `OAUTH_PUBLIC_ORIGIN=http://localhost:5173`）：
```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_USER
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
```

### GitHub OAuth 授权与团队权限说明
- 仅申请只读 Scope：`read:user user:email read:org`（不含任何仓库写权限）。
- 登录回调校验 `GET /orgs/{GITHUB_ORG}/teams/{GITHUB_ADMIN_TEAM}/memberships/{username}`（默认 `xjtu-zyxf` / `web-admin`）：仅当 `state === "active"` 时授予网站 `admin` 权限，否则降级为 `user` 并递增 `token_epoch` 失效旧令牌。
- 建议直接在 **`xjtu-zyxf` 组织** 下创建 OAuth App，回调 URL 填 `https://zyxf.top/api/auth/oauth/github/callback`。
