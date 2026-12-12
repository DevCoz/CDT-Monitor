/**
 * Shared row-narrowing and timezone formatting helpers.
 * Deduplicated from api.ts, telegram.ts, scheduler.ts, and notify.ts.
 */

export type AnyRow = Record<string, unknown>;

export const isRow = (v: unknown): v is AnyRow =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const rowOf = (v: unknown): AnyRow => (isRow(v) ? v : {});

export const rowsOf = (v: unknown): AnyRow[] =>
  Array.isArray(v) ? v.filter(isRow) : [];

export const strOf = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : v === null || v === undefined ? fallback : String(v);

export const numOf = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const boolOf = (v: unknown): boolean => v === true || v === 1 || v === "1";

export interface TzNow {
  epoch: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  iso: string;
  label: string;
  dateStr: string;
  monthDays: number;
}

export function tzNow(tzName: string, at?: Date): TzNow {
  const date = at ?? new Date();
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tzName,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
  const year = Number(parts["year"]);
  const month = Number(parts["month"]);
  const day = Number(parts["day"]);
  let hour = Number(parts["hour"]);
  if (hour === 24) hour = 0;
  const minute = Number(parts["minute"]);
  const second = Number(parts["second"]);
  const pad = (n: number) => String(n).padStart(2, "0");
  const monthDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dateStr = `${year}-${pad(month)}-${pad(day)}`;
  return {
    epoch: Math.floor(date.getTime() / 1000),
    year,
    month,
    day,
    hour,
    minute,
    iso: `${dateStr}T${pad(hour)}:${pad(minute)}:${pad(second)}`,
    label: `${dateStr} ${pad(hour)}:${pad(minute)}`,
    dateStr,
    monthDays,
  };
}

export function fmtDateTime(ts: number, tz: string): string {
  try {
    return tzNow(tz, new Date(ts * 1000)).label;
  } catch {
    return new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ");
  }
}

export function todayKey(tz: string): string {
  try {
    return tzNow(tz).dateStr;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Validate that a webhook URL uses HTTPS and does not target localhost/private IPs. */
export function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "[::1]") {
      return false;
    }
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      const [a, b] = host.split(".").map(Number) as [number, number];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
