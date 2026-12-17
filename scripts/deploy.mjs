import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const privateFiles = ["src/auth.private.ts", "src/security.private.ts", "wrangler.private.toml", "tsconfig.private.json"];
for (const file of privateFiles) {
  if (!existsSync(file)) {
    throw new Error(`缺少私有文件 ${file}，部署已停止。`);
  }
}
const config = readFileSync("wrangler.private.toml", "utf8");
if (!config.includes('"cdt-auth" = "./src/auth.private.ts"')) {
  throw new Error("部署配置未绑定私有认证模块，部署已停止。");
}
if (config.includes('database_id = "00000000-0000-0000-0000-000000000000"')) {
  throw new Error("私有部署配置中尚未填写数据库 ID，部署已停止。");
}

const run = args => {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};
const tsc = require.resolve("typescript/bin/tsc");
const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
run([tsc, "--noEmit", "-p", "tsconfig.private.json"]);
if (process.argv.includes("--dry-run")) {
  run([wrangler, "deploy", "--config", "wrangler.private.toml", "--dry-run"]);
} else {
  run([wrangler, "d1", "migrations", "apply", "cdt-management", "--config", "wrangler.private.toml", "--remote"]);
  run([wrangler, "deploy", "--config", "wrangler.private.toml"]);
}
