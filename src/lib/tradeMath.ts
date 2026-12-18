// Trade date + P&L helpers. Kept pure and separate so the money/date paths are testable.
import type { SwingPath } from '../types';

/**
 * Parse a 6-digit DDMMYY string (century-less, all backtests are >= 2000) into
 * an ISO date part 'YYYY-MM-DD'. Returns null if not 6 digits or not a real date.
 * e.g. '111122' -> '2022-11-11', '310222' -> null (Feb 31 doesn't exist).
 */
export function parseDDMMYY(input: string): string | null {
  if (!/^\d{6}$/.test(input)) return null;
  const d = +input.slice(0, 2);
  const m = +input.slice(2, 4);
  const y = 2000 + +input.slice(4, 6);
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  // Reject impossible dates: JS rolls Feb 31 into March, so the parts won't match.
  if (isNaN(dt.getTime()) || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return iso;
}

/** App timeframe id ('15m', '4h', '1d', '1w') -> minutes. */
export function timeframeMinutes(tf?: string): number {
  const m = tf?.match(/^(\d+)(m|h|d|w)$/);
  if (!m) return 0;
  const n = +m[1];
  return m[2] === 'm' ? n : m[2] === 'h' ? n * 60 : m[2] === 'd' ? n * 1440 : n * 10080;
}

/** Add `minutes` to a DDMMYY + HH:MM, returning the shifted DDMMYY + HH:MM (rolls over days/months). */
export function shiftDDMMYY(ddmmyy: string, hhmm: string, minutes: number): { dateStr: string; timeStr: string } {
  const iso = parseDDMMYY(ddmmyy);
  if (!iso || !hhmm || !minutes) return { dateStr: ddmmyy, timeStr: hhmm };
  const d = new Date(`${iso}T${hhmm}:00Z`);
  if (isNaN(d.getTime())) return { dateStr: ddmmyy, timeStr: hhmm };
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    dateStr: `${p(d.getUTCDate())}${p(d.getUTCMonth() + 1)}${p(d.getUTCFullYear() % 100)}`,
    timeStr: `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
  };
}

/** Format an ISO timestamp into the DDMMYY input string (UTC, matches parseDDMMYY). */
export function formatDDMMYY(timestamp: string): string {
  const dt = new Date(timestamp);
  if (isNaN(dt.getTime())) return '';
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(dt.getUTCFullYear() % 100).padStart(2, '0');
  return `${dd}${mm}${yy}`;
}

/**
 * Human duration between entry and exit: under a day -> hours ("8h"),
 * else days with one decimal ("1.3d", whole days as "3d"). Invalid/backwards -> "-".
 */
export function formatDuration(entryIso: string | null | undefined, exitIso: string | null | undefined): string {
  if (!entryIso || !exitIso) return '-';
  const ms = new Date(exitIso).getTime() - new Date(entryIso).getTime();
  return formatDurationMs(ms);
}

/** Format a non-negative duration in milliseconds for dashboard display. */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  const hours = ms / 3600000;
  if (hours < 1) return `${Math.round(ms / 60000)}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  const rounded = Math.round(days * 10) / 10;
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}d`;
}

/** Format a raw day count (manual override) the same way formatDuration reads: hours under a day, else days. */
export function formatDays(days: number): string {
  if (isNaN(days) || days < 0) return '-';
  if (days < 1) {
    const h = days * 24;
    return h < 1 ? `${Math.round(h * 60)}m` : `${Math.round(h)}h`;
  }
  const r = Math.round(days * 10) / 10;
  return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)}d`;
}

/** Duration label for a trade: manual override wins, else derived from entry->exit. */
export function tradeDurationLabel(t: { entryTimestamp?: string | null; timestamp?: string; durationOverride?: number | null }): string {
  if (t.durationOverride != null) return formatDays(t.durationOverride);
  return formatDuration(t.entryTimestamp, t.timestamp);
}

type HoldingTimeTrade = { entryTimestamp?: string | null; timestamp?: string; durationOverride?: number | null };

/** Holding time in milliseconds. Manual days override derived entry-to-exit time. */
export function tradeDurationMs(t: HoldingTimeTrade): number | null {
  if (t.durationOverride != null) {
    return Number.isFinite(t.durationOverride) && t.durationOverride >= 0
      ? t.durationOverride * 86400000
      : null;
  }
  if (!t.entryTimestamp || !t.timestamp) return null;
  const ms = new Date(t.timestamp).getTime() - new Date(t.entryTimestamp).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** Average only trades with real holding-time data; missing/invalid rows do not become zeroes. */
export function averageTradeDuration(trades: HoldingTimeTrade[]): { ms: number | null; count: number; label: string } {
  const durations = trades.map(tradeDurationMs).filter((ms): ms is number => ms != null);
  if (!durations.length) return { ms: null, count: 0, label: 'N/A' };
  const ms = durations.reduce((sum, value) => sum + value, 0) / durations.length;
  return { ms, count: durations.length, label: formatDurationMs(ms) };
}

export const SWING_PATHS: { id: SwingPath; label: string; short: string }[] = [
  { id: 'sl', label: 'SL hit before TP1', short: 'SL' },
  { id: 'tp2', label: 'TP1 hit → TP2 hit', short: 'TP2' },
  { id: 'entry-tp2', label: 'TP1 hit → dipped to entry → TP2 hit', short: 'Entry→TP2' },
  { id: 'tp1', label: 'TP1 hit → TP2 missed, back to TP1', short: 'Back to TP1' },
  { id: 'entry', label: 'TP1 hit → TP2 not close, back to entry', short: 'Back to entry' },
];

/**
 * Net R of a Swing trade under both break-even rules, from what price did. 50% closes at TP1;
 * the other 50% reaches TP2, or closes at the TP1 level (trail), at entry, or at the original SL.
 *   toEntry: at TP1 the stop moves to entry — any dip to entry ends the rest.
 *   holdSl:  at TP1 the stop stays put until the run — a dip to entry survives; only the SL ends it.
 * ponytail: 'entry' without slAfterEntry counts the rest as closed at entry under both rules.
 */
export function swingNetR(path: SwingPath, tp1: number, tp2: number, slAfterEntry = false): { toEntry: number; holdSl: number } {
  const r = (v: number) => Math.round(v * 100) / 100;
  const half = tp1 / 2;
  switch (path) {
    case 'sl': return { toEntry: -1, holdSl: -1 };
    case 'tp2': return { toEntry: r(half + tp2 / 2), holdSl: r(half + tp2 / 2) };
    case 'entry-tp2': return { toEntry: r(half), holdSl: r(half + tp2 / 2) };
    case 'tp1': return { toEntry: r(tp1), holdSl: r(tp1) };
    case 'entry': return { toEntry: r(half), holdSl: r(slAfterEntry ? half - 0.5 : half) };
  }
}

const nyHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

/**
 * Broker rollovers a hold sat through: every Mon–Fri 17:00 New York close strictly between
 * start and end is one overnight (05:00 MYT in US summer, 06:00 in US winter). Friday's close
 * also counts as a weekend, so Fri→Mon = 1 overnight · 1 weekend. null when times are missing/backwards.
 * ponytail: bank-holiday early closes aren't modelled; a holiday still counts as a normal close.
 */
export function overnightHolds(entryIso: string | null | undefined, exitIso: string | null | undefined): { overnight: number; weekend: number } | null {
  if (!entryIso || !exitIso) return null;
  const start = new Date(entryIso).getTime();
  const end = new Date(exitIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  let overnight = 0, weekend = 0;
  // Walk calendar dates; 17:00 New York on date D is 21:00 UTC (EDT) or 22:00 UTC (EST) of D.
  const day = new Date(start - 86400000);
  day.setUTCHours(0, 0, 0, 0);
  for (let d = day.getTime(); d <= end + 86400000; d += 86400000) {
    const weekday = new Date(d).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const edt = d + 21 * 3600000;
    const close = nyHour.format(edt) === '17' ? edt : d + 22 * 3600000;
    if (close > start && close < end) {
      overnight++;
      if (weekday === 5) weekend++;
    }
  }
  return { overnight, weekend };
}

/** "2 overnight · 1 weekend", or '' when the hold never crossed a 5 pm New York close. */
export function overnightLabel(holds: { overnight: number; weekend: number } | null): string {
  if (!holds || !holds.overnight) return '';
  return `${holds.overnight} overnight${holds.weekend ? ` · ${holds.weekend} weekend` : ''}`;
}

/**
 * XAUUSD fixed P&L from outcome + RR. MACD keeps its historical $100 default;
 * SNR passes its portfolio's saved risk amount.
 *   Win  -> RR * risk
 *   Lose -> -risk
 *   else -> 0          (break-even variants / missed / faded)
 */
export function xauPnl(outcome: string | undefined, rr: number, risk = 100): number {
  const fixedRisk = Number.isFinite(risk) && risk > 0 ? risk : 100;
  if (outcome === 'Win') return Math.round(rr * fixedRisk * 100) / 100;
  if (outcome === 'Lose') return -fixedRisk;
  return 0;
}
