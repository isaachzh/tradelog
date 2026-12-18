// Trading sessions — wall time in the trade's logged timezone (NY UTC-4 vs MYT UTC+8).
// Every trade stores its timezoneOffset, so a 09:30 NY log is correctly NY session even when viewed from MYT.
export const SESSIONS = ['Asia', 'Asia-London', 'London', 'London-NY', 'NY'] as const;
export type Session = typeof SESSIONS[number];

export const SESSION_COLORS: Record<string, string> = {
  'Asia': '#3b82f6',        // blue
  'Asia-London': '#a855f7', // purple (blue+orange blends muddy)
  'London': '#f97316',      // orange
  'London-NY': '#eab308',   // gold (between orange & green)
  'NY': '#4ade80',          // light green
};

/** Session color — user override from settings, else the default. */
export function sessionColor(s: string | null | undefined, settings?: { sessionColors?: Record<string, string> } | null): string {
  if (!s) return '#94a3b8';
  return settings?.sessionColors?.[s] || SESSION_COLORS[s] || '#94a3b8';
}

/** Session name from a trade's entry time — absolute market session in MYT (UTC+8).
 *  The trade's logged timezone (NY vs MYT) does not change the session; 09:30 NY (21:30 MYT) is NY session,
 *  20:00 NY (08:00 MYT) is Asia. We always convert UTC → MYT for the check. */
export function sessionOf(t: { entryTimestamp?: string | null; timestamp?: string }): Session | null {
  const iso = t.entryTimestamp || t.timestamp;
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const shifted = new Date(d.getTime() + 8 * 3600000); // MYT
  const m = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  if (m >= 8 * 60 && m < 12 * 60) return 'Asia';
  if (m >= 12 * 60 && m < 14 * 60) return 'Asia-London';
  if (m >= 14 * 60 && m < 17 * 60) return 'London';
  if (m >= 17 * 60 && m < 21 * 60 + 30) return 'London-NY';
  return 'NY'; // 21:30–07:59, wraps midnight
}
