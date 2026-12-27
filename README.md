# smtc2web-themes

[smtc2web](https://smtc2web.org) 主题商店（https://themes.smtc2web.org）：浏览、搜索、下载社区主题；使用 GitHub 账号登录后可上传并管理自己的主题。

## 功能

- 公开目录：搜索、标签筛选、按更新/下载/名称排序
- 主题详情：预览图、描述、标签、版本历史、下载
- 评论：登录用户可在主题详情页发表评论，评论作者、主题作者或管理员可删除评论；评论列表公开可读
- 举报：登录用户可举报主题并填写原因与补充说明；管理员在 `/admin` 查看并处理（标记已处理 / 忽略 / 重新打开）
- 用户封禁：管理员在 `/admin/users` 搜索用户并执行临时封禁（按小时 / 天设置时长）或永久封禁，可随时解除封禁；被封禁用户无法发表评论、举报或发布 / 管理主题
- 社区规范：`/guidelines` 页面展示主题社区规范，页脚、举报表单与封禁提示均有入口
- 登录页（`/login`）：支持「使用 GitHub 登录」与「使用 通行密钥 登录」两种方式
- 通行密钥（WebAuthn / Passkey）：登录后在「我的主题」中添加 / 移除通行密钥，之后可在登录页用指纹、面容或 PIN 直接登录
- GitHub 登录：上传 ZIP、发布新版本、下架 / 恢复 / 删除自己的主题
- 自动发布：主题仓库接入 [`smtc2web/theme-upload`](https://github.com/smtc2web/theme-upload) 工作流后，推送 `v*` tag 即可自动发布（OIDC 认证，无需任何 secret）
- 公开 JSON API：供 smtc2web v0.7.0 及第三方接入

主题 ZIP 要求：压缩包内恰好一个根文件夹，根文件夹中包含 `theme.toml` 且带 `[smtc2web.theme]` 配置节。

## 开发

```sh
pnpm install
pnpm db:migrate:local   # 首次运行时初始化本地 D1
pnpm dev
```

本地开发需要在 `.dev.vars` 中配置（可从 `.dev.vars.example` 复制）：

```
GITHUB_CLIENT_ID=你的 dev OAuth App Client ID
GITHUB_CLIENT_SECRET=你的 dev OAuth App Client Secret
SESSION_SECRET=任意随机字符串
```

常用命令：

```sh
pnpm type-check   # 类型检查（app / node / worker 三个 TS 项目）
pnpm test         # 主题包校验单测（node --test）
pnpm build        # 类型检查 + 构建
pnpm deploy       # 构建 + 自动执行未应用的 D1 迁移 + 部署到 Cloudflare Workers
pnpm cf-typegen   # 修改 wrangler.jsonc 绑定后重新生成类型
```

## GitHub OAuth App

在 GitHub → Settings → Developer settings → OAuth Apps 创建：

- 生产：Homepage `https://themes.smtc2web.org`，Callback `https://themes.smtc2web.org/api/auth/github/callback`
- 开发：Callback `http://localhost:5173/api/auth/github/callback`

## 通行密钥（WebAuthn）

- 通行密钥绑定到当前域名（RP ID 默认取请求的 hostname，来源默认取请求的 origin）。如需覆盖，可设置 `PASSKEY_RP_ID` / `PASSKEY_ORIGIN`（`wrangler.jsonc` 的 `vars` 或 `.dev.vars`）。
- 仅支持 ES256（P-256）算法，覆盖 Windows Hello、Touch ID、Android、iCloud 钥匙串及安全密钥等常见认证器。
- `pnpm deploy` 会自动执行未应用的 D1 迁移（`scripts/migrate-if-d1.mjs`）；也可以手动运行 `pnpm db:migrate:remote`。
- 首次登录仍需使用 GitHub；登录后在「我的主题」→「通行密钥」中添加，之后即可在 `/login` 使用通行密钥登录。

然后配置生产环境（Client ID 写入 `wrangler.jsonc` 的 `vars`）：

```sh
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET
pnpm exec wrangler secret put SESSION_SECRET
pnpm deploy
```

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/themes?q=&tag=&sort=&page=` | 主题列表（`sort`: `newest` / `popular` / `name`） |
| GET | `/api/themes/:slug` | 主题详情与版本历史 |
| GET | `/api/themes/:slug/screenshot` | 最新版本截图 |
| GET | `/api/themes/:slug/download?version=` | 下载 ZIP（未指定 version 时为最新版） |
| GET | `/api/themes/:slug/comments` | 主题评论列表（公开，登录后返回 `can_delete`） |
| POST | `/api/themes/:slug/comments` | 发表评论：`{"content":"..."}` |
| DELETE | `/api/themes/:slug/comments/:id` | 删除评论（评论作者、主题作者或管理员） |
| POST | `/api/themes/:slug/reports` | 举报主题：`{"reason":"spam"｜"malware"｜"inappropriate"｜"copyright"｜"other","details":"..."}` |
| GET | `/api/tags` | 标签及数量 |
| GET | `/api/me` | 当前登录用户 |
| GET | `/api/me/themes` | 自己发布的主题（含已下架） |
| POST | `/api/themes` | 网页上传 ZIP（multipart：`file`、可选 `slug`） |
| PATCH | `/api/themes/:slug` | 修改状态：`{"status":"hidden"｜"published"}` |
| DELETE | `/api/themes/:slug` | 删除主题及其全部版本 |
| GET | `/api/admin/reports?status=open` | 管理员查看举报列表（`status`: `open` / `resolved` / `dismissed` / `all`） |
| PATCH | `/api/admin/reports/:id` | 管理员更新举报状态：`{"status":"resolved"｜"dismissed"｜"open"}` |
| GET | `/api/admin/users?q=` | 管理员搜索用户及封禁状态 |
| POST | `/api/admin/users/:id/ban` | 管理员封禁用户：`{"type":"temporary","hours":24,"reason":"..."}` 或 `{"type":"permanent","reason":"..."}` |
| DELETE | `/api/admin/users/:id/ban` | 管理员解除封禁 |
| POST | `/api/actions/publish` | GitHub Actions OIDC 自动发布（`Authorization: Bearer <JWT>`） |
| POST | `/api/auth/passkey/options` | 获取通行密钥登录挑战（设置签名 cookie） |
| POST | `/api/auth/passkey/verify` | 校验通行密钥断言并登录：`{"credential":..., "next":"/"}` |
| GET | `/api/me/passkeys` | 当前用户已注册的通行密钥 |
| POST | `/api/me/passkeys/options` | 获取添加通行密钥的注册选项 |
| POST | `/api/me/passkeys` | 校验并保存新通行密钥：`{"credential":..., "name":"我的电脑"}` |
| DELETE | `/api/me/passkeys/:id` | 移除通行密钥 |
