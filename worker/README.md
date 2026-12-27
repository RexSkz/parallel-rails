# Parallel Rails Beatmap API (Cloudflare Workers + D1)

提供谱面的公开读取（`GET /api/beatmaps/:songId`）与带口令鉴权的云端保存（`PUT /api/beatmaps/:songId`），默认绑定自定义域名 `parallel-rails-api.rexskz.info`。

## 首次部署步骤

1. 安装依赖并登录 Cloudflare：

```bash
cd worker
pnpm install
pnpm exec wrangler login
```

2. 创建 D1 数据库，并把返回的 `database_id` 填入 `worker/wrangler.toml`：

```bash
pnpm exec wrangler d1 create parallel-rails-db
```

3. 执行远端建表迁移：

```bash
pnpm run db:migrate:remote
```

4. 部署 Worker（Cloudflare 会自动为 `parallel-rails-api.rexskz.info` 配置自定义域名与 HTTPS 证书，同时构建并上传 Source Maps 到 Sentry）：

```bash
# 如未通过 `sentry auth login` 登录，需先设置 SENTRY_AUTH_TOKEN 环境变量
pnpm run deploy
```

> 如需跳过 Sentry Source Maps 上传仅部署 Worker，可执行 `pnpm run deploy:wrangler`。

5. **配置写接口口令（Secret）**（首次需在部署 Worker 后执行）：

```bash
pnpm exec wrangler secret put EDITOR_TOKEN
```

按提示输入你自定义的保存口令（或随机长字符串）。口令仅加密保存在 Cloudflare，不会写入代码仓库。
也可以在 Cloudflare Dashboard：`Workers & Pages → parallel-rails-api → Settings → Variables and Secrets → Add (Secret)` 添加同名变量 `EDITOR_TOKEN`。

6. 验证健康检查：

```bash
curl https://parallel-rails-api.rexskz.info/api/health
```

## 本地调试

在 `worker/.dev.vars` 中写入（已被 `.gitignore` 忽略）：

```text
EDITOR_TOKEN=dev-secret-token
```

然后执行：

```bash
pnpm run db:migrate:local
pnpm run dev
```

## GitHub Pages 自定义域名（`parallel-rails.rexskz.info`）

1. 在 Cloudflare DNS 为 `rexskz.info` 添加一条 CNAME 记录：`parallel-rails` → `rexskz.github.io`（建议先选 DNS only，待 GitHub 签发 HTTPS 证书后再按需开启代理）。
2. 在 GitHub 仓库 `Settings → Pages → Custom domain` 填入 `parallel-rails.rexskz.info` 并勾选 `Enforce HTTPS`。
