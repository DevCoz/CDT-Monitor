/** Public provider contract. Supply the implementation only in a private checkout. */
import type { Context, Hono } from "hono";
import type { Env } from "./env";
import type { AnyRow } from "./utils";
import { httpErr } from "./errors";

type Bindings = { Bindings: Env };
type Ctx = Context<Bindings>;

const unavailable = () => httpErr(503, "auth_unavailable", "私有认证模块未配置");

export async function isInitialized(_env: Env): Promise<boolean> {
  throw unavailable();
}

export async function requireAdmin(_c: Ctx): Promise<string> {
  throw unavailable();
}

export function requireCsrf(_c: Ctx): void {
  throw unavailable();
}

export function registerAuthRoutes(app: Hono<Bindings>): void {
  app.all("/api/v1/auth/*", () => { throw unavailable(); });
  app.post("/api/v1/setup", () => { throw unavailable(); });
}

export async function prepareCredentialUpdates(
  _c: Ctx,
  _payload: AnyRow,
  _updates: Record<string, string>,
  _user: string,
): Promise<{ complete?: () => Promise<string> }> {
  throw unavailable();
}

export function verifyWebhookSecret(_env: Env, _headerValue: string): boolean {
  return false;
}

export function allowTelegramChat(_actual: string, _expected: string): boolean {
  return false;
}
