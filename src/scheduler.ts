/**
 * Scheduler — TypeScript port of `app/scheduler.py` `_loop` body.
 *
 * One `runReconcile(env)` call is one reconcile round; it is invoked by
 * the Workers Cron Trigger (every minute, see wrangler.toml) and by
 * `scheduled()` in `index.ts`.
 *
 * DEGRADATIONS vs the Python original (deliberate — Workers has no
 * long-lived threads):
 * - No 5-second event-confirm thread (`_confirm_loop` /
 *   `_confirm_pending_events`). A manual start/stop (or any event waiting
 *   for an instance state) is only confirmed on the next reconcile step,
 *   i.e. on the next 1-minute cron tick, instead of within ~5 seconds.
 *   Confirmation logic lives in `shift.ts` (`confirmPendingEvents`,
 *   called from `reconcileAll`): it covers manual, keepalive,
 *   keepalive_stop and limit_stop events, sends the keepalive
 *   "抢占恢复" notification (gated by `notify_on_keepalive`, silent for
 *   window-resume events), and times out non-keepalive waits after
 *   10 minutes so a stuck event can never block later manual control.
 * - No fast-reconcile window (`request_fast_reconcile`, 10 s interval for
 *   90 s after a group is created). The cron interval is fixed at 1
 *   minute; the API's group-save handler still bootstraps a new group
 *   synchronously, so the "save and see members settle" behaviour is
 *   preserved for that path. Use POST /api/v1/reconcile for an on-demand
 *   round instead of waiting for the next tick.
 * - No grid alignment to `reconcile_offset`: Workers Cron Triggers fire
 *   at minute boundaries, so the configured "巡检起始秒" offset is
 *   effectively ignored. The `reconcile_interval` setting is likewise
 *   not honoured by the trigger (minimum cron cadence is 1 minute);
 *   `CDT_RECONCILE_INTERVAL` only matters if a future driver re-implements
 *   the wait loop.
 * - No wake-up signal (`_wake`): on-demand rounds go through the API.
 * - Daily-report dedup and the hourly prune timestamp are kept in D1
 *   flags (`daily_report:<date>` is checked inside `engine.dailyReport`;
 *   `scheduler_last_prune` here) instead of module globals, because a
 *   Workers isolate may be recycled between ticks and globals do not
 *   survive across isolates.
 */

import type { Env } from "./env";
import * as repo from "./repo";
import * as dns from "./dns";
import * as billing from "./billing";
import * as telegram from "./telegram";
import { dailyReport, reconcileAll } from "./shift";
import { resolveSettings } from "./settings";
import { tzNow } from "./utils";

const PRUNE_INTERVAL_SECONDS = 3600;
const LAST_PRUNE_FLAG = "scheduler_last_prune";

async function maybeDailyReport(env: Env, config: Record<string, string>): Promise<void> {
  if (config["daily_report_enabled"] !== "1") return;
  if (config["initialized"] !== "1") return;

  const tzName = config["timezone"] || "Asia/Shanghai";
  const { hour, minute } = tzNow(tzName);
  const target = config["daily_report_time"] || "23:58";
  const [targetHour, targetMinute] = target.split(":").map((v) => Number(v) || 0);
  if (hour * 60 + minute < (targetHour ?? 23) * 60 + (targetMinute ?? 58)) return;
  await dailyReport(env);
}

export async function runReconcile(env: Env): Promise<void> {
  try {
    await reconcileAll(env);
  } catch (e) {
    console.error("reconcile round failed", e);
  }

  const config = await repo.getSettings(env);

  await Promise.allSettled([
    maybeDailyReport(env, config).catch((e) =>
      console.error("daily report check failed", e),
    ),
    dns.reconcile(env, config).catch((e) =>
      console.error("DNS reconcile failed", e),
    ),
    billing.refreshDue(env).catch((e) =>
      console.error("billing refresh failed", e),
    ),
    telegram.ensureTelegramWebhook(env).catch((e) =>
      console.error("telegram webhook 自举失败", e),
    ),
    (async () => {
      const age = await repo.flagAge(env, LAST_PRUNE_FLAG);
      if (age < 0 || age > PRUNE_INTERVAL_SECONDS) {
        await repo.pruneEvents(env, resolveSettings(env).eventRetainDays);
        await repo.clearFlag(env, LAST_PRUNE_FLAG);
        await repo.setFlag(env, LAST_PRUNE_FLAG);
      }
    })().catch((e) => console.error("prune events failed", e)),
  ]);
}
