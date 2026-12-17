# CDT Monitor

Cloudflare Workers + D1 版 CDT 管理面板，提供阿里云抢占式实例的单机保活、联合换班、DDNS 和通知功能。前端使用 React + Vite，后端使用 Hono，定时巡检由 Workers Cron Triggers 驱动。

## 公共代码与私有认证

本仓库公开界面、业务 API、调度逻辑和数据库迁移。管理员登录、账号修改、会话及 Webhook 认证实现由本地私有模块提供，不提交到公共仓库。

`src/auth.ts` 是公共适配接口。缺少私有实现时，受保护接口返回认证模块未配置的错误，禁止访问。

以下文件由维护者在本地保管，并已加入 `.gitignore`：

- `src/auth.private.ts`
- `src/security.private.ts`
- `wrangler.private.toml`
- `tsconfig.private.json`

真实密码、密钥、Cloudflare 账号及数据库绑定也由本地配置和 Cloudflare Secrets 管理。仓库中的 `wrangler.toml` 仅作为公共模板。

## 本地检查

需要 Node.js 和 npm。

```bash
npm install
npm run build:web
npm run check
```

公共代码可以构建界面并进行类型检查。完整登录功能需要维护者的私有认证模块。

## 维护者部署

准备上述私有文件，在 `wrangler.private.toml` 中绑定现有 D1 数据库，并把 `cdt-auth` 指向私有模块：

```toml
[alias]
"cdt-auth" = "./src/auth.private.ts"
```

通过 Cloudflare Secrets 设置所需密钥后，执行：

```bash
npm run build:web
npm run deploy -- --dry-run
npm run deploy
```

部署脚本会检查私有模块和部署配置，再检查类型、应用远端迁移并发布。缺少私有文件时会停止。

请保留加密密钥备份；恢复 D1 中的加密凭据需要原密钥。

## 使用

登录后添加阿里云服务器，再配置单机保活或联合换班、DNS 和通知。巡检每分钟执行一次。阿里云实例所需权限为 `AliyunECSFullAccess`、`AliyunCDTReadOnlyAccess` 和 `AliyunBSSReadOnlyAccess`。

邮件通知通过外部 Webhook 转发服务发送。

## 致谢与许可

MIT 许可，见 `LICENSE` 与 `NOTICE.md`。

- 业务功能移植自 [BeacherZ/cdt-management](https://github.com/BeacherZ/cdt-management)（MIT）。
- 界面与安装体验参考了 [wang4386/CDT-Monitor](https://github.com/wang4386/CDT-Monitor)（MIT）。
