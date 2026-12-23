# zyxf — Cloudflare Workers 一体化架构

本项目采用 **Cloudflare Workers Static Assets** 一体化架构，将 React 前端单页应用与 Hono 后端 API 整合部署在同一个 Worker 项目中。

## 1. 架构总览

- **前端托管**：由 Cloudflare 边缘全球 CDN 直接托管静态编译资产（`frontend/dist`），不消耗 Worker CPU 时间；支持单页应用（SPA）前端路由兜底。
- **后端 API**：基于轻量极速的 **Hono** 框架，拦截 `/api/*` 路径。
- **关系数据库**：**Cloudflare D1** (`zyxf-db`)，部署在香港/亚太（APAC/HKG）低延迟区域，100% 兼容 SQLite。
- **对象存储**：**Cloudflare R2** (`zyxf` 存储桶)，全部通过 Worker 原生 `env.BUCKET` 绑定读写（流式上传上限 100 MB，零 S3 API 密钥），下载支持自定义域 `dl.zyxf.top` 边缘直出。
- **安全与认证**：纯 OAuth 登录（GitHub + QQ，已移除邮箱密码登录与 `bcryptjs`）；统一用户主键为不可枚举的 `usr_<ULID>`，支持同一账号显式绑定/解绑多个第三方登录方式。使用原生 WebCrypto 实现 HMAC-SHA256 JWT 签发与核验。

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

敏感密钥（R2 通过 Worker 原生 `env.BUCKET` 绑定访问，无需 S3 密钥；本地开发写入 `worker/.dev.vars`）：
```bash
JWT_SECRET
GITHUB_CLIENT_ID
GITHUB_CLIENT_SECRET
# 启用 QQ 登录时额外配置（回调 URL：https://zyxf.top/api/auth/oauth/qq/callback）：
QQ_APP_ID
QQ_APP_KEY
```

### OAuth 授权、统一账号与团队权限说明
- **统一账号模型**：`users.id` 为 `usr_<ULID>`（不暴露自增数字、不存密码、不存 OAuth `access_token`）；`user_identities` 保存 `1:N` 绑定关系，严禁按邮箱自动合并，仅允许已登录后通过 `POST /api/auth/oauth/:provider/bind-start` 显式绑定。
- **GitHub OAuth**：仅申请只读 Scope `read:user user:email read:org`；校验 `GET /orgs/{GITHUB_ORG}/teams/{GITHUB_ADMIN_TEAM}/memberships/{username}`（默认 `xjtu-zyxf` / `web-admin`），仅 `state === "active"` 时赋予 `doc_admin`（资料管理员）。
- **QQ OAuth**：3 步换取 `access_token` → `openid`（含可选 `unionid`）→ `get_user_info`；头像强转 `https://` 后过白名单校验；**QQ 登录传 `isTeamAdmin: null`，绝不覆盖已有管理员角色**。
- **存量数据库迁移**：
  - `migrations/001_oauth_unified_ids.sql`（执行前务必备份 D1 并确认所有管理员 GitHub 已在 `web-admin` 团队内）；
  - `migrations/002_roles_and_org.sql`（将存量 `admin` 升级为 `doc_admin`，并新增部门树、用户组织任职与审计日志表，幂等可执行）；
  - `migrations/003_preview_key.sql`（为 `files` 表新增 `preview_key TEXT` 影子 PDF 预览列；未迁移前接口自动降级兼容，迁移后无需重新部署即可自动生效）。
- **`super_admin` 与组织架构权限**：
  - 系统角色分三档：`user`（普通用户）/ `doc_admin`（资料管理员，负责资料库文件与目录管理）/ `super_admin`（超级管理员，负责用户授权与组织架构管理）；`super_admin` 可由已有 `super_admin` 在 `/admin` 管理后台手动授权，也可配置可选环境变量 `GITHUB_SUPER_ADMIN_TEAM` 或 `GITHUB_SUPER_ADMIN_LOGINS`（逗号分隔）在 GitHub 登录时自动提权（常规 `web-admin` 团队校验绝不会降级已有 `super_admin`）。
  - 部门树与职务（「主任」/「部长」/「干事」）独立于系统角色存放在 `departments` + `user_org_roles`；「主任」与 `super_admin` 解耦。
  - 组织架构可见性（`GET /api/org/structure`）：部长及以上（`super_admin` / 主任 / 部长）可见全量脱敏架构，干事仅可见自己所在部门/小组，普通用户不可见。
