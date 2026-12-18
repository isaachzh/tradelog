import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTradeContext } from '../context/TradeContext';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from 'lucide-react';

const dayStartInTimezone = (iso: string, offset: number) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const off = typeof offset === 'number' && Number.isFinite(offset) ? offset : 8;
  const shifted = new Date(d.getTime() + off * 3600000);
  // shifted's UTC date is the wall date in that timezone
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
};
const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const mondayOf = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const fmtPnl = (v: number) => (v === 0 ? '$0' : v > 0 ? `+$${v.toFixed(0)}` : `-$${Math.abs(v).toFixed(0)}`);

export type PnlBand = 'red' | 'orange' | 'green' | 'neon' | 'neutral';

/** Day cells: red below zero, orange for dust/small days under 37.5,
 *  green up to 100, neon above. Exactly zero stays neutral. */
export function dayPnlBand(pnl: number): PnlBand {
  if (pnl === 0) return 'neutral';
  if (pnl < 0) return 'red';
  if (pnl < 37.5) return 'orange';
  if (pnl <= 100) return 'green';
  return 'neon';
}

/** Week totals: red below zero, orange up to 100, green 101-300, neon above. */
export function weekPnlBand(pnl: number): PnlBand {
  if (pnl === 0) return 'neutral';
  if (pnl < 0) return 'red';
  if (pnl <= 100) return 'orange';
  if (pnl <= 300) return 'green';
  return 'neon';
}

export const bandCell = (band: PnlBand): string => {
  switch (band) {
    case 'red': return 'bg-loss/15';
    case 'orange': return 'bg-regret/15';
    case 'green': return 'bg-win/15';
    case 'neon': return 'bg-neon/15';
    default: return '';
  }
};

export const bandText = (band: PnlBand): string => {
  switch (band) {
    case 'red': return 'text-loss';
    case 'orange': return 'text-regret';
    case 'green': return 'text-win';
    case 'neon': return 'text-neon';
    default: return 'text-white';
  }
};

interface DayStat { n: number; wins: number; losses: number; pnl: number; }
const emptyStat = (): DayStat => ({ n: 0, wins: 0, losses: 0, pnl: 0 });

export default function Calendar() {
  const { trades, isLoading } = useTradeContext();
  const [searchParams, setSearchParams] = useSearchParams();
  // Deep link: /calendar?month=2026-09 (e.g. from Log Execution's "View in Calendar").
  const monthParam = (() => {
    const m = searchParams.get('month')?.match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const y = +m[1], mo = +m[2];
    return mo >= 1 && mo <= 12 ? new Date(y, mo - 1, 1) : null;
  })();
  const [currentDate, setCurrentDate] = useState(monthParam ?? new Date());
  useEffect(() => {
    if (monthParam) setCurrentDate(monthParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const goMonth = (d: Date) => {
    setCurrentDate(d);
    setSearchParams({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }, { replace: true });
  };
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Mon–Fri weeks only (no weekend trading); Sat/Sun stragglers fold into the week total.
  // P&L is booked on the ENTRY day, in each trade's own logged timezone.
  const { weeks, dayStats, weekStats, monthPnl } = useMemo(() => {
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0
    const lastDay = new Date(year, month + 1, 0);
    const wks: Date[][] = [];
    const cur = new Date(year, month, 1 - startOffset); // Monday on/before the 1st
    while (cur <= lastDay) {
      const wk: Date[] = [];
      for (let i = 0; i < 5; i++) { wk.push(new Date(cur)); cur.setDate(cur.getDate() + 1); }
      wks.push(wk);
      cur.setDate(cur.getDate() + 2); // skip Sat/Sun
    }

    const dayMap = new Map<string, DayStat>();
    const weekMap = new Map<string, DayStat>();
    let mPnl = 0;
    (trades as any[]).forEach(t => {
      const off = typeof t.timezoneOffset === 'number' ? t.timezoneOffset : 8;
      const e = dayStartInTimezone(t.entryTimestamp || t.timestamp, off);
      const bump = (map: Map<string, DayStat>, key: string) => {
        const s = map.get(key) ?? emptyStat();
        s.n += 1; s.pnl += t.pipsUsd;
        if (t.pipsUsd > 0) s.wins += 1;
        else if (t.pipsUsd < 0) s.losses += 1;
        map.set(key, s);
      };
      bump(dayMap, keyOf(e));
      bump(weekMap, keyOf(mondayOf(e)));
      if (e.getFullYear() === year && e.getMonth() === month) mPnl += t.pipsUsd;
    });
    return { weeks: wks, dayStats: dayMap, weekStats: weekMap, monthPnl: mPnl };
  }, [trades, year, month]);

  if (isLoading) return <div className="animate-pulse text-chrome-400 text-center mt-20 font-data">Syncing ledger...</div>;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 glass border border-white/10 rounded-xl shrink-0"><CalendarIcon className="w-6 h-6 text-chrome-400" /></div>
          <div>
            <h2 className="text-xl sm:text-2xl font-header font-bold text-gradient tracking-tight uppercase">Trade Calendar</h2>
            <p className="text-[11px] text-chrome-400 font-data mt-1">P&amp;L is booked on the entry day. Weekends fold into the week total.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 bg-chrome-900 border border-white/5 rounded-xl p-1 shadow-inner shrink-0">
          <button onClick={() => goMonth(new Date(year, month - 1, 1))} className="p-2 hover:bg-white/10 rounded-lg transition-colors text-chrome-400 hover:text-white"><ChevronLeft className="w-5 h-5" /></button>
          <span className="font-header font-semibold text-sm lg:text-base min-w-[140px] text-center uppercase tracking-widest text-white">{currentDate.toLocaleDateString([], { month: 'long', year: 'numeric' })}</span>
          <button onClick={() => goMonth(new Date(year, month + 1, 1))} className="p-2 hover:bg-white/10 rounded-lg transition-colors text-chrome-400 hover:text-white"><ChevronRight className="w-5 h-5" /></button>
        </div>
      </div>

      <div className="glass rounded-2xl chrome-border overflow-hidden shadow-2xl">
        <div className="grid grid-cols-6 border-b border-white/10 bg-chrome-950/50">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => (
            <div key={d} className="p-3 font-data text-[10px] uppercase tracking-widest text-chrome-400 text-center border-r border-white/5">{d}</div>
          ))}
          <div className="p-3 font-data text-[10px] uppercase tracking-widest text-chrome-400 text-center">Week</div>
        </div>
        {weeks.map((week, wi) => {
          const w = weekStats.get(keyOf(week[0])) ?? emptyStat();
          const wBand = w.n > 0 ? weekPnlBand(w.pnl) : 'neutral';
          return (
            <div key={wi} className="grid grid-cols-6 border-b border-white/5 last:border-0">
              {week.map((d, di) => {
                const inMonth = d.getMonth() === month;
                const s = dayStats.get(keyOf(d));
                const band = inMonth && s ? dayPnlBand(s.pnl) : 'neutral';
                return (
                  <div key={di} className={`px-2 py-2 border-r border-white/5 min-h-[86px] flex flex-col ${inMonth ? '' : 'opacity-30 bg-chrome-950/30'} ${bandCell(band)}`}>
                    <span className="text-[11px] font-data text-chrome-400">{d.getDate()}</span>
                    {inMonth && s && (
                      <div className="flex-1 flex flex-col items-center justify-center gap-0.5">
                        <span className={`font-data font-bold text-xl tracking-tighter ${bandText(band)}`}>{fmtPnl(s.pnl)}</span>
                        <span className="text-[10px] font-data text-chrome-400">{s.wins}W-{s.losses}L</span>
                      </div>
                    )}
                  </div>
                );
              })}
              <div className={`px-2 py-2 min-h-[86px] flex flex-col ${wBand === 'neutral' ? 'bg-chrome-950/40' : bandCell(wBand)}`}>
                <span className="text-[10px] font-data uppercase tracking-widest text-chrome-500">Week</span>
                {w.n > 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-0.5">
                    <span className={`font-data font-bold text-xl tracking-tighter ${bandText(wBand)}`}>{fmtPnl(w.pnl)}</span>
                    <span className="text-[10px] font-data text-chrome-400">{w.wins}W-{w.losses}L</span>
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center">
                    <span className="text-[11px] font-data text-chrome-600">—</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div className="border-t border-white/10 bg-chrome-950 p-4 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <span className="font-header text-chrome-400 font-bold uppercase tracking-widest text-sm">Monthly Net (by entry)</span>
            <p className="text-[11px] text-chrome-400 mt-1 font-data">Realized P&amp;L of trades entered this month.</p>
          </div>
          <span className={`text-3xl sm:text-4xl font-data font-bold tracking-tighter ${monthPnl > 0 ? 'text-win text-shadow-glow' : monthPnl < 0 ? 'text-loss text-shadow-glow' : 'text-white'}`}>{fmtPnl(monthPnl)}</span>
        </div>
      </div>
    </div>
  );
}
