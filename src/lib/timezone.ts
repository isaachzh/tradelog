import type { Account, Trade } from '../types';
import { parseDDMMYY } from './tradeMath';

// Common timezone choices — NY (UTC-4 EDT) and MYT (UTC+8) first, then full range for flexibility.
export const TIMEZONE_OPTIONS: Array<{ label: string; offset: number; short: string }> = [
  { label: 'New York (UTC-4)', offset: -4, short: 'UTC-4' },
  { label: 'New York EST (UTC-5)', offset: -5, short: 'UTC-5' },
  { label: 'Chicago (UTC-5 / UTC-6)', offset: -6, short: 'UTC-6' },
  { label: 'London (UTC+0 / UTC+1)', offset: 0, short: 'UTC+0' },
  { label: 'Central Europe (UTC+1)', offset: 1, short: 'UTC+1' },
  { label: 'Kuala Lumpur / MYT (UTC+8)', offset: 8, short: 'UTC+8' },
  { label: 'Tokyo (UTC+9)', offset: 9, short: 'UTC+9' },
  // Full integer range for power users
  { label: 'UTC-12', offset: -12, short: 'UTC-12' },
  { label: 'UTC-11', offset: -11, short: 'UTC-11' },
  { label: 'UTC-10', offset: -10, short: 'UTC-10' },
  { label: 'UTC-9', offset: -9, short: 'UTC-9' },
  { label: 'UTC-8', offset: -8, short: 'UTC-8' },
  { label: 'UTC-7', offset: -7, short: 'UTC-7' },
  { label: 'UTC-3', offset: -3, short: 'UTC-3' },
  { label: 'UTC-2', offset: -2, short: 'UTC-2' },
  { label: 'UTC-1', offset: -1, short: 'UTC-1' },
  { label: 'UTC+2', offset: 2, short: 'UTC+2' },
  { label: 'UTC+3', offset: 3, short: 'UTC+3' },
  { label: 'UTC+4', offset: 4, short: 'UTC+4' },
  { label: 'UTC+5', offset: 5, short: 'UTC+5' },
  { label: 'UTC+6', offset: 6, short: 'UTC+6' },
  { label: 'UTC+7', offset: 7, short: 'UTC+7' },
  { label: 'UTC+10', offset: 10, short: 'UTC+10' },
  { label: 'UTC+11', offset: 11, short: 'UTC+11' },
  { label: 'UTC+12', offset: 12, short: 'UTC+12' },
];

export function timezoneOffsetLabel(offset: number): string {
  if (offset === 0) return 'UTC+0';
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const hours = Math.floor(abs);
  const mins = Math.round((abs - hours) * 60);
  if (mins === 0) return `UTC${sign}${hours}`;
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function timezoneDisplayLabel(offset: number): string {
  const found = TIMEZONE_OPTIONS.find(o => o.offset === offset);
  if (found && (found.label.includes('New York') || found.label.includes('Kuala Lumpur') || found.label === 'UTC+0' || found.label.includes('London'))) return found.label;
  return timezoneOffsetLabel(offset);
}

export function offsetToIso(offset: number): string {
  if (offset === 0) return 'Z';
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const hours = Math.floor(abs);
  const mins = Math.round((abs - hours) * 60);
  return `${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function accountTimezoneOffset(account?: Account | null): number {
  if (typeof account?.timezoneOffset === 'number' && Number.isFinite(account.timezoneOffset)) return account.timezoneOffset;
  return 8; // legacy MYT
}

export function tradeTimezoneOffset(trade: Pick<Trade, 'timezoneOffset' | 'accountId'>, account?: Account | null): number {
  if (typeof (trade as any).timezoneOffset === 'number' && Number.isFinite((trade as any).timezoneOffset)) return (trade as any).timezoneOffset;
  return accountTimezoneOffset(account);
}

export function tradeTimezoneOffsetFromSettings(trade: Pick<Trade, 'timezoneOffset' | 'accountId'>, settings: { accounts?: Account[] } | null | undefined): number {
  const account = settings?.accounts?.find(a => a.id === (trade as any).accountId);
  return tradeTimezoneOffset(trade as any, account);
}

/**
 * Build a UTC ISO string from a DDMMYY + HH:MM interpreted in the given offset.
 * e.g., date 12/09/26 time 09:30 offset -4 => "2026-09-12T13:30:00.000Z"
 */
export function createTimestampFromLocal(dateStr: string, timeStr: string, offsetHours: number): string | null {
  const isoDate = parseDDMMYY(dateStr);
  if (!isoDate) return null;
  const time = timeStr.includes(':') ? timeStr : `${timeStr.slice(0, 2)}:${timeStr.slice(2)}`;
  const [hStr, mStr] = time.split(':');
  const hh = String(Math.min(23, Math.max(0, parseInt(hStr) || 0))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, parseInt(mStr) || 0))).padStart(2, '0');
  const isoWithOffset = `${isoDate}T${hh}:${mm}:00${offsetToIso(offsetHours)}`;
  const d = new Date(isoWithOffset);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

/**
 * Shift a UTC ISO into the wall time of the given offset.
 * Returns a Date that when you call getUTCHours/minutes you get the offset's wall time.
 */
export function shiftToTimezone(iso: string, offsetHours: number): Date | null {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  // Add offset hours to UTC to get wall time as UTC fields
  const shifted = new Date(d.getTime() + offsetHours * 3600000);
  return shifted;
}

export function formatDDMMYYInTimezone(iso: string, offsetHours: number): string {
  const shifted = shiftToTimezone(iso, offsetHours);
  if (!shifted) return '';
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(shifted.getUTCFullYear() % 100).padStart(2, '0');
  return `${dd}${mm}${yy}`;
}

export function formatTimeInTimezone(iso: string, offsetHours: number): string {
  const shifted = shiftToTimezone(iso, offsetHours);
  if (!shifted) return '';
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDateTimeInTimezone(iso: string, offsetHours: number, opts?: { withWeekday?: boolean }): string {
  const shifted = shiftToTimezone(iso, offsetHours);
  if (!shifted) return '';
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const wd = weekdays[shifted.getUTCDay()];
  const mon = months[shifted.getUTCMonth()];
  const day = shifted.getUTCDate();
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  if (opts?.withWeekday) return `${wd}, ${mon} ${day} ${hh}:${mm} ${timezoneOffsetLabel(offsetHours)}`;
  return `${mon} ${day}, ${hh}:${mm} ${timezoneOffsetLabel(offsetHours)}`;
}

export function getHoursInTimezone(iso: string, offsetHours: number): number | null {
  const shifted = shiftToTimezone(iso, offsetHours);
  if (!shifted) return null;
  return shifted.getUTCHours();
}

export function getMinutesInTimezone(iso: string, offsetHours: number): number | null {
  const shifted = shiftToTimezone(iso, offsetHours);
  if (!shifted) return null;
  return shifted.getUTCMinutes();
}

/**
 * Get current date/time in the given offset as DDMMYY + HH:MM for initializing the form.
 */
export function nowInTimezone(offsetHours: number): { dateStr: string; timeStr: string; iso: string } {
  const nowUtc = new Date();
  const shifted = new Date(nowUtc.getTime() + offsetHours * 3600000);
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(shifted.getUTCFullYear() % 100).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  return { dateStr: `${dd}${mm}${yy}`, timeStr: `${hh}:${min}`, iso: nowUtc.toISOString() };
}

// Helpers for portfolio lock
export function setPortfolioTimezoneOffset(accounts: Account[], accountId: string, offset: number): Account[] {
  if (!Number.isFinite(offset) || offset < -12 || offset > 14) return accounts;
  return accounts.map(a => a.id === accountId ? { ...a, timezoneOffset: offset } : a);
}

export function portfolioTimezoneLabel(accounts: Account[], accountId: string | undefined, fallback: number = 8): string {
  const acc = accounts.find(a => a.id === accountId);
  const offset = typeof acc?.timezoneOffset === 'number' ? acc.timezoneOffset : fallback;
  return timezoneDisplayLabel(offset);
}
