import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTradeContext } from '../context/TradeContext';
import { Filter, ChevronRight, Image as ImageIcon, X, FileSpreadsheet, Star, Save, Clock, CalendarDays } from 'lucide-react';
import type { Trade } from '../types';
import { averageTradeDuration, overnightHolds, overnightLabel, SWING_PATHS, swingNetR, tradeDurationLabel } from '../lib/tradeMath';
import { sessionOf, SESSIONS, sessionColor } from '../lib/sessions';
import { formatTimeInTimezone, formatDateTimeInTimezone, timezoneOffsetLabel } from '../lib/timezone';
import { TradeReview } from '../components/TradeReview';
import { AddTradeForm } from '../components/AddTradeForm';
import { BulkImport } from '../components/BulkImport';
import { categoriesForAccount, DEFAULT_SNR_FOUNDATIONS, foundationsForAccount, MACD_TIMEFRAMES, testersForAccount, timeframeLabel, timeframesForAccount, tradeUsesTimeframe, xauStrategy } from '../lib/tradeDefaults';

export default function Executions() {
  const { trades, settings, updateSettings, updateTrade, isLoading } = useTradeContext();
  const navigate = useNavigate();
  const [selectedTradeIndex, setSelectedTradeIndex] = useState<number | null>(null);
  const [lastViewedTradeId, setLastViewedTradeId] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem('tradelog:last-viewed-trade');
    } catch {
      return null;
    }
  });
  const [isAddTradeOpen, setIsAddTradeOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);

  // Keep the last reviewer target visible in the table after the modal closes.
  // Session storage preserves the cue across route changes without making it part of the trade record.
  useEffect(() => {
    try {
      if (lastViewedTradeId) window.sessionStorage.setItem('tradelog:last-viewed-trade', lastViewedTradeId);
      else window.sessionStorage.removeItem('tradelog:last-viewed-trade');
    } catch {
      // Storage can be disabled; the in-memory marker still provides the cue for this render.
    }
  }, [lastViewedTradeId]);

  // Selection State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // Ignored trades: temporarily excluded from the list + all stats (what-if analysis).
  // Session-only, never saved — Cancel/Undo restores everything.
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  // Gallery-style drag select: press on a row, sweep across rows to add the range.
  // Touch excluded (would fight scrolling) — mouse/pen only.
  const dragAnchorRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const { bulkDeleteTrades } = useTradeContext();

  // Live multi-filter: arrays = OR within a dimension, AND across dimensions.
  const EMPTY_FILTERS = { session: [], pair: [], tradeType: [], trend: [], outcome: [], grade: [], foundations: [], categories: [], testers: [], timeframe: [], confirmations: [], customSections: {}, starred: false, regret: '', beTag: '', zeroFloat: '' };
  const [filters, setFilters] = useState<Record<string, any>>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const toggleF = (dim: string, val: string) => setFilters(prev => {
    const arr = prev[dim] as string[];
    return { ...prev, [dim]: arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val] };
  });
  const toggleCustomF = (sectionId: string, value: string) => setFilters(previous => {
    const custom = previous.customSections as Record<string, string[]>;
    const current = custom[sectionId] ?? [];
    return {
      ...previous,
      customSections: {
        ...custom,
        [sectionId]: current.includes(value) ? current.filter(option => option !== value) : [...current, value]
      }
    };
  });
  const activeFilterCount = ['session', 'pair', 'tradeType', 'trend', 'outcome', 'grade', 'foundations', 'categories', 'testers', 'timeframe', 'confirmations']
    .reduce((n, d) => n + (filters[d] as string[]).length, 0)
    + Object.values(filters.customSections as Record<string, string[]>).reduce((count, values) => count + values.length, 0)
    + (filters.starred ? 1 : 0) + (filters.regret ? 1 : 0) + (filters.beTag ? 1 : 0) + (filters.zeroFloat ? 1 : 0);

  // Column Resizing State
  // [Selection, Date, Session, Origin, TF, Pair, Type, Trend, PNL, Outcome, Foundation, Category, Grade, Testers, RR, Days, ★, Details]
  const defaultWidths = [40, 140, 110, 100, 90, 80, 80, 90, 100, 100, 150, 140, 70, 150, 80, 60, 50, 60];
  const [colWidths, setColWidths] = useState<number[]>(settings?.columnWidths?.length === defaultWidths.length ? settings.columnWidths : defaultWidths);
  const [isResizing, setIsResizing] = useState<number | null>(null);

  // Sync with saved settings when they change (ignore stale arrays from before the Days column)
  useEffect(() => {
    if (settings?.columnWidths?.length === defaultWidths.length) {
      setColWidths(settings.columnWidths);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.columnWidths]);

  const handleMouseDown = (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    setIsResizing(index);
    const startX = e.pageX;
    const startWidth = colWidths[index];
    // Capture current widths at drag-start to avoid stale closure
    const snapshotWidths = [...colWidths];

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const newWidth = Math.max(50, startWidth + (moveEvent.pageX - startX));
      setColWidths(prev => {
        const next = [...prev];
        next[index] = newWidth;
        return next;
      });
    };

    const handleMouseUp = async (upEvent: MouseEvent) => {
      setIsResizing(null);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      
      // Compute final width from the snapshot, not from stale state
      const finalWidth = Math.max(50, startWidth + (upEvent.pageX - startX));
      const nextWidths = [...snapshotWidths];
      nextWidths[index] = finalWidth;
      setColWidths(nextWidths);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  // ─── Browser Back Button Integration (Mouse 4 / Alt+Left) ───
  // When the reviewer opens, push a history entry.
  // When back is pressed, the popstate fires and closes the reviewer.
  const selectedTradeIndexRef = useRef(selectedTradeIndex);
  selectedTradeIndexRef.current = selectedTradeIndex;

  useEffect(() => {
    if (selectedTradeIndex !== null) {
      // Reviewer just opened — push a history state
      window.history.pushState({ tradeReviewOpen: true }, '');
    }
  }, [selectedTradeIndex !== null]); // Only trigger on open/close, not on index change

  useEffect(() => {
    const handlePopState = () => {
      // If reviewer is open and user pressed back, close it
      if (selectedTradeIndexRef.current !== null) {
        setSelectedTradeIndex(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []); // Empty deps — stable listener, uses ref for current state

  useEffect(() => {
    // End OUR drag-select when the button releases anywhere (incl. off-table).
    // Must stay scoped to an actual sweep: this used to run on every mouseup in
    // the app and purge document.body.userSelect + the document selection even
    // while a modal text field had focus, which fought typing in Log Execution.
    const handleUp = () => {
      if (dragAnchorRef.current === null) return;
      dragAnchorRef.current = null;
      document.body.style.userSelect = '';
    };
    // mouseup alone leaks the body style when the gesture ends off-window, on a
    // touch tap, or when the pointer is cancelled — so clear on all of them.
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchend', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('blur', handleUp);
    return () => {
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('touchend', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('blur', handleUp);
      document.body.style.userSelect = '';
    };
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full animate-pulse text-chrome-400 font-data">
        Loading local journal…
      </div>
    );
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === displayedTrades.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(displayedTrades.map(t => t.id));
    }
  };

  const toggleSelect = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Are you sure you want to delete ${selectedIds.length} executions?`)) return;
    await bulkDeleteTrades(selectedIds);
    setSelectedIds([]);
  };

  const handleIgnoreSelected = () => {
    setIgnoredIds(prev => [...new Set([...prev, ...selectedIds])]);
    setSelectedIds([]);
  };

  const displayedTrades = trades.filter((t: any) => {
    if (filters.session.length && !filters.session.includes(sessionOf(t) as string)) return false;
    if (filters.pair.length && !filters.pair.includes(t.pair)) return false;
    if (filters.tradeType.length && !filters.tradeType.includes(t.tradeType)) return false;
    if (filters.trend.length && !filters.trend.includes(t.trend)) return false;
    if (filters.outcome.length && !filters.outcome.includes(t.outcome)) return false;
    if (filters.grade.length && !filters.grade.includes(t.grade)) return false;
    if (filters.foundations.length && !filters.foundations.some((foundation: string) => t.foundations?.includes(foundation))) return false;
    if (filters.categories.length && !filters.categories.some((c: string) => t.categories?.includes(c))) return false;
    if (filters.testers.length && !filters.testers.some((c: string) => t.testers?.includes(c))) return false;
    if (filters.timeframe.length && !filters.timeframe.some((timeframe: string) => tradeUsesTimeframe(t, timeframe))) return false;
    if (filters.confirmations.length && !filters.confirmations.some((c: string) => t.confirmations?.includes(c))) return false;
    for (const [sectionId, selected] of Object.entries(filters.customSections as Record<string, string[]>)) {
      if (selected.length && !selected.some(value => t.customSections?.[sectionId]?.includes(value))) return false;
    }
    if (filters.starred && !t.starred) return false;
    if (filters.regret === 'Yes' && !t.regret) return false;
    if (filters.regret === 'No' && t.regret) return false;
    if (filters.beTag === 'Yes' && !t.beTag) return false;
    if (filters.beTag === 'No' && t.beTag) return false;
    if (filters.zeroFloat === 'Yes' && !t.zeroFloat) return false;
    if (filters.zeroFloat === 'No' && t.zeroFloat) return false;
    if (ignoredIds.includes(t.id)) return false;
    return true;
  });
  // Stat scope: a live selection scopes every number (banner + avg hold) to just those
  // trades; otherwise the whole filtered list. Ignored trades are already excluded above.
  const statTrades = selectedIds.length
    ? displayedTrades.filter(t => selectedIds.includes(t.id))
    : displayedTrades;
  const averageHolding = averageTradeDuration(statTrades);

  const handleNext = () => {
    if (selectedTradeIndex !== null && selectedTradeIndex > 0) {
      const nextTrade = displayedTrades[selectedTradeIndex - 1];
      if (nextTrade) setLastViewedTradeId(nextTrade.id);
      setSelectedTradeIndex(selectedTradeIndex - 1);
    }
  };

  const handlePrev = () => {
    if (selectedTradeIndex !== null && selectedTradeIndex < displayedTrades.length - 1) {
      const previousTrade = displayedTrades[selectedTradeIndex + 1];
      if (previousTrade) setLastViewedTradeId(previousTrade.id);
      setSelectedTradeIndex(selectedTradeIndex + 1);
    }
  };
  // Columns fill the frame at any width: treat saved px as weights -> % of 100%. minWidth keeps
  // them from crushing on narrow screens (horizontal scroll kicks in, Details stays pinned right).
  const totalW = colWidths.reduce((a, b) => a + b, 0) || 1;
  const pct = (i: number) => `${((colWidths[i] || 60) / totalW * 100).toFixed(3)}%`;

  return (
    <div className="h-full flex flex-col space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${showFilters || activeFilterCount > 0 ? 'bg-white text-black shadow-lg' : 'bg-white/5 text-chrome-300 hover:text-white hover:bg-white/10 border border-white/10'}`}
        >
          <Filter className="w-4 h-4" /> Filters
          {activeFilterCount > 0 && <span className="px-1.5 py-0.5 rounded-full bg-black/20 text-[10px] font-bold font-data">{activeFilterCount}</span>}
        </button>
        <div
          className="ml-auto flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-data text-chrome-400"
          title={averageHolding.count ? `Based on ${averageHolding.count} trade${averageHolding.count === 1 ? '' : 's'} with holding-time data` : 'No trades with holding-time data'}
        >
          <Clock className="h-4 w-4" />
          <span>Avg hold</span>
          <strong className="text-white">{averageHolding.label}</strong>
          {averageHolding.count > 0 && <span className="hidden sm:inline">({averageHolding.count})</span>}
        </div>
        {activeFilterCount > 0 && (
          <button onClick={() => setFilters(EMPTY_FILTERS)} className="flex items-center gap-1 text-xs text-chrome-400 hover:text-white font-data uppercase tracking-widest transition-colors">
            <X className="w-3 h-3" /> Clear
          </button>
        )}
        <span className="text-xs font-data text-chrome-500 ml-1">{displayedTrades.length} shown</span>
        {ignoredIds.length > 0 && (
          <button onClick={() => setIgnoredIds([])} title="Restore ignored trades (back to normal)" className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-regret/15 border border-regret/40 text-regret text-[10px] font-data font-bold uppercase tracking-widest hover:bg-regret/25 transition-colors">
            <X className="w-3 h-3" /> {ignoredIds.length} ignored
          </button>
        )}

        <div className="flex-1" />

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              let latest: string | null = null;
              for (const t of trades as Trade[]) {
                const day = (t.entryTimestamp || t.timestamp || '').slice(0, 10);
                if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (!latest || day > latest)) latest = day;
              }
              navigate(latest ? `/calendar?month=${latest.slice(0, 7)}` : '/calendar');
            }}
            className="flex items-center gap-2 bg-chrome-900 border border-white/10 text-chrome-300 hover:text-white hover:bg-white/5 transition-all px-3 py-2.5 rounded-xl font-medium text-xs shadow-sm"
            title="Open the P&L calendar at your most recent trade's month"
          >
            <CalendarDays className="w-4 h-4" />
            <span className="hidden sm:inline">P&amp;L Calendar</span>
          </button>
          <button
            onClick={() => updateSettings({ columnWidths: colWidths })}
            className="flex items-center gap-2 bg-chrome-900 border border-white/10 text-white hover:bg-win/10 hover:text-win hover:border-win/30 transition-all px-3 py-2.5 rounded-xl font-medium text-xs shadow-sm"
            title="Lock current column widths"
          >
            <Save className="w-4 h-4" />
            <span className="hidden sm:inline">Save Column Sizes</span>
          </button>
          <button
            onClick={() => setIsBulkImportOpen(true)}
            className="flex items-center gap-2 bg-chrome-900 border border-white/10 text-chrome-300 hover:text-white hover:bg-white/5 transition-all px-3 py-2.5 rounded-xl font-medium text-xs shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span className="hidden sm:inline">Import Data</span>
          </button>
        </div>
      </div>

      {/* Live multi-filter panel — OR within a row, AND across rows */}
      {showFilters && (() => {
        // Mode-aware: an XAUUSD portfolio filters by XAU lists only, US100 by its own lists.
        // Master view (all accounts) offers the union so every trade stays filterable.
        const acc = settings?.accounts.find(a => a.id === settings?.activeAccountId);
        const isMaster = settings?.activeAccountId === 'master';
        const cats = isMaster
          ? Array.from(new Set([...(settings?.customCategories || []), ...(settings?.xauCategories || []), ...(settings?.snrCategories || []), ...(settings?.swingCategories || [])]))
          : categoriesForAccount(settings, acc);
        const foundations = isMaster
          ? Array.from(new Set([...(settings?.snrFoundations ?? DEFAULT_SNR_FOUNDATIONS), ...(settings?.swingFoundations || [])]))
          : foundationsForAccount(settings, acc);
        const testers = isMaster
          ? Array.from(new Set([...(settings?.customTesters || []), ...(settings?.xauTesters || []), ...(settings?.snrTesters || []), ...(settings?.swingTesters || [])]))
          : testersForAccount(settings, acc);
        const timeframes = isMaster
          ? Array.from(new Set([...MACD_TIMEFRAMES, ...(settings?.snrTimeframes || []), ...(settings?.swingTimeframes || [])]))
          : timeframesForAccount(settings, acc);
        const customSections = (isMaster || xauStrategy(acc) === 'SNR') ? (settings?.snrCustomSections ?? []) : [];
        const confirmations = (isMaster || xauStrategy(acc) === 'SNR') ? (settings?.snrConfirmations ?? []) : [];
        const isLiveFilter = !isMaster && acc?.type === 'Live';
        const outcomes = isLiveFilter ? ['Win', 'Lose', 'Break even win', 'Break even loss'] : ['Win', 'Lose', 'Break even', 'Missed', 'Faded'];
        const chip = (dim: string, val: string, colorMap?: Record<string, string>) => {
          const active = (filters[dim] as string[]).includes(val);
          const c = colorMap?.[val];
          return (
            <button key={val} type="button" onClick={() => toggleF(dim, val)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-data transition-all ${active ? 'text-white' : 'border-white/10 text-chrome-400 hover:text-white hover:border-white/25'}`}
              style={active
                ? { backgroundColor: c ? `${c}30` : 'rgba(255,255,255,0.15)', borderColor: c ? `${c}90` : 'rgba(255,255,255,0.45)', color: c || '#fff' }
                : (c ? { color: `${c}bb`, borderColor: `${c}33` } : undefined)}>
              {val}
            </button>
          );
        };
        const row = (label: string, dim: string, options: string[], colorMap?: Record<string, string>) => options.length ? (
          <div className="flex items-start gap-3">
            <span className="text-[10px] text-chrome-500 uppercase tracking-widest font-data w-24 shrink-0 pt-1.5">{label}</span>
            <div className="flex flex-wrap gap-1.5">{options.map(o => chip(dim, o, colorMap))}</div>
          </div>
        ) : null;
        return (
          <div className="p-4 bg-chrome-900 border border-white/10 rounded-xl space-y-3 shrink-0 animate-in slide-in-from-top-2 max-h-[45vh] overflow-y-auto">
            {row('Session', 'session', [...SESSIONS], Object.fromEntries(SESSIONS.map(s => [s, sessionColor(s, settings)])))}
            {row('Pair', 'pair', ['US100', 'XAUUSD'])}
            {row('Type', 'tradeType', ['Long', 'Short'])}
            {row('Trend', 'trend', ['Bull', 'Bear', 'Ranging'])}
            {row('Outcome', 'outcome', outcomes, settings?.outcomeColors)}
            {row('Grade', 'grade', settings?.customGrades || [], settings?.gradeColors)}
            {row('Foundation', 'foundations', foundations, settings?.foundationColors)}
            {row('Category', 'categories', cats, settings?.categoryColors)}
            {row('Conditions', 'testers', testers, settings?.testerColors)}
            {row('Confirmation', 'confirmations', confirmations, settings?.confirmationColors)}
            {customSections.map(section => {
              const selected = (filters.customSections as Record<string, string[]>)[section.id] ?? [];
              return section.options.length ? (
                <div key={section.id} className="flex items-start gap-3">
                  <span className="w-24 shrink-0 pt-1.5 text-[10px] font-data uppercase tracking-widest text-chrome-500">{section.title}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {section.options.map(option => {
                      const active = selected.includes(option);
                      const color = section.colors?.[option];
                      return (
                        <button key={option} type="button" onClick={() => toggleCustomF(section.id, option)} className={`rounded-lg border px-2.5 py-1 text-xs font-data transition-all ${active ? 'text-white' : 'border-white/10 text-chrome-400 hover:border-white/25 hover:text-white'}`} style={active ? { backgroundColor: color ? `${color}30` : 'rgba(255,255,255,0.15)', borderColor: color ? `${color}90` : 'rgba(255,255,255,0.45)', color: color || '#fff' } : (color ? { color: `${color}bb`, borderColor: `${color}33` } : undefined)}>
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null;
            })}
            {row('Timeframe', 'timeframe', timeframes)}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <span className="text-[10px] text-chrome-500 uppercase tracking-widest font-data w-24 shrink-0">Flags</span>
              <label className="flex items-center gap-2 cursor-pointer group">
                <input type="checkbox" checked={filters.starred} onChange={e => setFilters(p => ({ ...p, starred: e.target.checked }))} className="peer hidden" />
                <div className="w-4 h-4 rounded border border-white/20 peer-checked:bg-win peer-checked:border-win flex items-center justify-center transition-colors">
                  <Star className="w-3 h-3 text-chrome-950 opacity-0 peer-checked:opacity-100" />
                </div>
                <span className="text-xs text-chrome-400 group-hover:text-white font-data uppercase tracking-widest">Starred</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-chrome-500 uppercase tracking-widest font-data">Regret</span>
                {['Yes', 'No'].map(v => (
                  <button key={v} type="button" onClick={() => setFilters(p => ({ ...p, regret: p.regret === v ? '' : v }))}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-data transition-all ${filters.regret === v ? 'bg-regret/20 border-regret/60 text-regret' : 'border-white/10 text-chrome-400 hover:text-white hover:border-white/25'}`}>
                    {v}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-chrome-500 uppercase tracking-widest font-data">BE Tag</span>
                {['Yes', 'No'].map(v => (
                  <button key={v} type="button" onClick={() => setFilters(p => ({ ...p, beTag: p.beTag === v ? '' : v }))}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-data transition-all ${filters.beTag === v ? 'bg-win/20 border-win/60 text-win' : 'border-white/10 text-chrome-400 hover:text-white hover:border-white/25'}`}>
                    {v}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-chrome-500 uppercase tracking-widest font-data">0 Float</span>
                {['Yes', 'No'].map(v => (
                  <button key={v} type="button" onClick={() => setFilters(p => ({ ...p, zeroFloat: p.zeroFloat === v ? '' : v }))}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-data transition-all ${filters.zeroFloat === v ? 'bg-bull/20 border-bull/60 text-bull' : 'border-white/10 text-chrome-400 hover:text-white hover:border-white/25'}`}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 glass px-6 py-4 rounded-2xl border border-white/20 shadow-2xl flex items-center gap-8 animate-in slide-in-from-bottom-4 z-50">
           <div className="flex items-center gap-3">
             <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center font-data font-bold text-win text-sm">
               {selectedIds.length}
             </div>
             <span className="text-sm font-data uppercase tracking-widest text-chrome-400">Executions Selected</span>
           </div>
           <div className="h-6 w-px bg-white/10" />
            <div className="flex items-center gap-4">
              <button onClick={() => { setSelectedIds([]); setIgnoredIds([]); }} className="text-xs text-chrome-400 hover:text-white uppercase tracking-widest font-data transition-colors">Cancel</button>
              <button
                onClick={handleIgnoreSelected}
                title="Temporarily exclude these from the list and all stats (session-only, Cancel restores)"
                className="bg-white/10 text-white px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-white/20 transition-all flex items-center gap-2"
              >
                Ignore Selected
              </button>
              <button
                onClick={handleBulkDelete}
                className="bg-loss text-white px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest hover:brightness-110 transition-all flex items-center gap-2"
              >
                Delete Selected
              </button>
            </div>
        </div>
      )}

      {/* Quick Stats Banner — scoped to the live selection when one exists */}
      {(() => {
        const scoped = selectedIds.length > 0;
        let metrics = { total: statTrades.length, wins: 0, valid: 0, pnl: 0, rrScore: 0, profit: 0, loss: 0 };
        statTrades.forEach((t: any) => {
          metrics.pnl += t.pipsUsd;
          metrics.rrScore += t.rr;
          if (t.pipsUsd > 0) metrics.profit += t.pipsUsd;
          if (t.pipsUsd < 0) metrics.loss += Math.abs(t.pipsUsd);
          
          const outcome = t.outcome.toLowerCase();
          if (outcome === 'win') {
            metrics.wins++;
            metrics.valid++;
          } else if (outcome === 'lose') {
            metrics.valid++;
          }
        });
        const winTrades = statTrades.filter((t: any) => t.outcome.toLowerCase() === 'win').length;
        const lossTrades = statTrades.filter((t: any) => t.outcome.toLowerCase() === 'lose').length;
        const validTradesForWR = winTrades + lossTrades;
        const winRate = validTradesForWR > 0 ? (winTrades / validTradesForWR) * 100 : 0;
        const avgRr = metrics.total > 0 ? (metrics.rrScore / metrics.total) : 0;
        const profitFactor = metrics.loss > 0 ? (metrics.profit / metrics.loss) : metrics.profit > 0 ? 100 : 0;
        // Swing BE-rule test: the same trades under stop -> entry at TP1 vs holding the stop, in R.
        const swingTests = statTrades.flatMap((t: Trade) => t.swingPath && (t.swingTp1Rr ?? 0) > 0 && (t.swingTp2Rr ?? 0) > 0
          ? [swingNetR(t.swingPath, t.swingTp1Rr!, t.swingTp2Rr!, !!t.swingSlAfterEntry)] : []);
        const sumR = (key: 'toEntry' | 'holdSl') => Math.round(swingTests.reduce((sum, x) => sum + x[key], 0) * 100) / 100;
        const fmtR = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}R`;

        const StatCell = ({ label, value, colorClass }: any) => (
          <div className="bg-chrome-900 border border-white/5 p-3 rounded-lg text-center flex-1 min-w-[120px]">
             <p className="text-[10px] uppercase tracking-widest text-chrome-400 font-data mb-1">{label}</p>
             <p className={`font-data font-bold text-base ${colorClass || 'text-white'}`}>{value}</p>
          </div>
        );

        return metrics.total > 0 ? (
          <div className="flex gap-2 w-full overflow-x-auto scrollbar-hide shrink-0 animate-in fade-in py-1">
            {scoped && <span className="self-center shrink-0 px-2.5 py-1 rounded-lg bg-win/15 border border-win/40 text-win text-[10px] font-data font-bold uppercase tracking-widest">{metrics.total} selected</span>}
            <StatCell label="Total Trades" value={metrics.total} />
            <StatCell label="Win Rate" value={`${winRate.toFixed(1)}%`} colorClass={winRate >= 50 ? 'text-win' : 'text-chrome-400'} />
            <StatCell label="Net PNL" value={`$${metrics.pnl.toFixed(2)}`} colorClass={metrics.pnl >= 0 ? 'text-win' : 'text-loss'} />
            <StatCell label="Avg RR" value={`${avgRr.toFixed(2)}R`} />
            <StatCell label="Gross Profit" value={`+$${metrics.profit.toFixed(2)}`} colorClass="text-win" />
            <StatCell label="Gross Loss" value={`-$${metrics.loss.toFixed(2)}`} colorClass="text-loss" />
            <StatCell label="Profit Factor" value={profitFactor >= 100 ? 'MAX' : profitFactor.toFixed(2)} colorClass={profitFactor >= 1.5 ? 'text-win' : profitFactor >= 1 ? 'text-chrome-200' : 'text-loss'} />
            {swingTests.length > 0 && <>
              <StatCell label={`Stop→entry (${swingTests.length})`} value={fmtR(sumR('toEntry'))} colorClass={sumR('toEntry') >= sumR('holdSl') ? 'text-win' : 'text-chrome-400'} />
              <StatCell label={`Hold stop (${swingTests.length})`} value={fmtR(sumR('holdSl'))} colorClass={sumR('holdSl') > sumR('toEntry') ? 'text-win' : 'text-chrome-400'} />
            </>}
          </div>
        ) : null;
      })()}

       <div className="flex-1 glass rounded-2xl chrome-border overflow-hidden flex flex-col">
        <div className="overflow-x-auto">
          <table className="text-left border-separate border-spacing-0" style={{ tableLayout: 'fixed', width: '100%', minWidth: totalW }}>
            <thead>
              <tr className="border-b border-white/10 font-data text-xs uppercase tracking-widest text-chrome-400">
                <th className="px-3 py-3 font-normal border-b border-white/10" style={{ width: pct(0) }}>
                  <div className="flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === displayedTrades.length}
                      onChange={toggleSelectAll}
                      className="appearance-none w-4 h-4 rounded border border-white/20 bg-chrome-900 checked:bg-win checked:border-win transition-colors cursor-pointer"
                    />
                  </div>
                </th>
                {[
                  'Date', 'Session', 'Origin', 'TF', 'Pair', 'Type', 'Trend', 'PNL', 'Outcome', 'Foundation', 'Category', 'Grade', 'Testers', 'RR', 'Days', '★', 'Details'
                ].map((label, idx) => {
                  const isLast = label === 'Details';
                  return (
                  <th key={label} className={`relative px-3 py-3 font-normal border-b border-white/10 ${isLast ? 'sticky right-0 z-20 bg-chrome-950' : ''}`} style={{ width: pct(idx + 1) }}>
                    <div className="flex items-center justify-between group/header">
                      <span className="truncate">{label}</span>
                      <div
                        onMouseDown={(e) => handleMouseDown(e, idx + 1)}
                        className={`absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-white/30 transition-colors ${isResizing === idx + 1 ? 'bg-white/50' : 'bg-transparent'}`}
                      />
                    </div>
                  </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="text-sm font-medium">
              {displayedTrades.map((trade: Trade, idx: number) => {
                const isWin = trade.pipsUsd > 0;
                const isLoss = trade.pipsUsd < 0;
                const activeAccount = settings?.accounts.find(a => a.id === settings.activeAccountId);
                const isDemo = activeAccount?.type === 'Demo';

                const startDrag = (e: React.PointerEvent) => {
                    if (e.pointerType === 'touch' || e.button !== 0) return;
                    const el = e.target as HTMLElement;
                    // Let every form control behave normally — a pointerdown that
                    // starts a sweep steals focus from text fields.
                    if (el.closest('button, a, input, textarea, select, [contenteditable="true"]')) return;
                    suppressClickRef.current = false;
                    dragAnchorRef.current = idx;
                  };
                  const extendDrag = () => {
                    const a = dragAnchorRef.current;
                    if (a == null || a === idx) return;
                    suppressClickRef.current = true; // a real sweep — don't open the reviewer on release
                    document.body.style.userSelect = 'none';
                    const lo = Math.min(a, idx), hi = Math.max(a, idx);
                    const ids = displayedTrades.slice(lo, hi + 1).map(t => t.id);
                    setSelectedIds(prev => [...new Set([...prev, ...ids])]);
                  };
                  const rowClick = () => {
                    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
                    const viewedTrade = displayedTrades[idx];
                    if (!viewedTrade) return;
                    setLastViewedTradeId(viewedTrade.id);
                    setSelectedTradeIndex(idx);
                  };
                  return (
                  <tr
                    key={trade.id}
                    onClick={rowClick}
                    onPointerDown={startDrag}
                    onMouseEnter={extendDrag}
                    onDragStart={(e) => e.preventDefault()}
                    className={`hover:bg-white/5 transition-colors group cursor-pointer whitespace-nowrap select-none ${selectedIds.includes(trade.id) ? 'bg-white/[0.03]' : ''} ${lastViewedTradeId === trade.id ? 'ring-1 ring-inset ring-bull/70 bg-bull/[0.04]' : ''}`}>
                    <td className="px-3 py-3 border-b border-white/5" onClick={(e) => {
                      if (suppressClickRef.current) { suppressClickRef.current = false; return; }
                      toggleSelect(e, trade.id);
                    }}>
                       <div className="flex items-center justify-center">
                         <input 
                           type="checkbox" 
                           checked={selectedIds.includes(trade.id)}
                           onChange={() => {}} // Handled by parent td onClick
                           className="appearance-none w-4 h-4 rounded border border-white/20 bg-chrome-900 checked:bg-win checked:border-win transition-colors cursor-pointer"
                         />
                       </div>
                    </td>
                     <td className="px-3 py-3 font-data text-[11px] text-chrome-400 truncate border-b border-white/5" title={`${formatDateTimeInTimezone(trade.timestamp, typeof (trade as any).timezoneOffset === 'number' ? (trade as any).timezoneOffset : 8, { withWeekday: false })} • ${timezoneOffsetLabel(typeof (trade as any).timezoneOffset === 'number' ? (trade as any).timezoneOffset : 8)}`}>
                      {(() => {
                        const tz = typeof (trade as any).timezoneOffset === 'number' ? (trade as any).timezoneOffset : 8;
                        const timeStr = formatTimeInTimezone(trade.timestamp, tz);
                        if (isDemo) return <span>{timeStr} <span className="text-[9px] text-chrome-600">{timezoneOffsetLabel(tz)}</span></span>;
                        const shifted = new Date(new Date(trade.timestamp).getTime() + tz * 3600000);
                        const mon = shifted.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
                        const day = shifted.getUTCDate();
                        return <span>{mon} {day}, {timeStr} <span className="text-[9px] text-chrome-600">{timezoneOffsetLabel(tz)}</span></span>;
                      })()}
                    </td>
                    <td className="px-3 py-3 truncate border-b border-white/5">
                      {(() => {
                        const s = sessionOf(trade); const c = sessionColor(s, settings);
                        return s
                          ? <span className="px-2 py-0.5 rounded text-[10px] font-data border whitespace-nowrap" style={{ backgroundColor: `${c}22`, color: c, borderColor: `${c}55` }}>{s}</span>
                          : <span className="text-chrome-600">-</span>;
                      })()}
                    </td>
                    <td className="px-3 py-3 border-b border-white/5 truncate">
                       <span className="text-[10px] font-data uppercase tracking-widest px-2 py-0.5 rounded bg-white/5 text-chrome-400 border border-white/5">
                         {settings?.accounts.find(a => a.id === trade.accountId)?.name || 'Unknown'}
                       </span>
                    </td>
                    <td className="px-3 py-3 text-xs truncate border-b border-white/5 font-data">
                      {trade.timeframe || trade.entryTimeframe
                        ? <span className="px-1.5 py-0.5 rounded bg-bull/10 text-bull border border-bull/20 text-[10px] uppercase tracking-wider">{timeframeLabel(trade)}</span>
                        : <span className="text-chrome-600">-</span>}
                    </td>
                    <td className="px-3 py-3 font-medium text-xs truncate border-b border-white/5">{trade.pair}</td>
                    <td className="px-3 py-3 text-xs truncate border-b border-white/5 font-data uppercase tracking-wider">
                      <span className={trade.tradeType === 'Long' ? 'text-win' : 'text-loss'}>{trade.tradeType}</span> 
                    </td>
                    <td className="px-3 py-3 text-[10px] truncate border-b border-white/5 font-bold uppercase tracking-widest">
                      <span style={{ color: trade.trend === 'Bull' ? (settings?.bullColor || 'var(--color-bull)') : trade.trend === 'Bear' ? (settings?.bearColor || 'var(--color-bear)') : 'inherit' }}>
                        {trade.trend}
                      </span>
                    </td>
                    <td className={`px-3 py-3 font-data text-xs truncate border-b border-white/5 ${isWin ? 'text-win' : isLoss ? 'text-loss' : 'text-chrome-400'}`}>
                      {isWin ? '+' : ''}{trade.pipsUsd.toFixed(2)}
                    </td>
                    <td className="px-3 py-3 truncate border-b border-white/5">
                      <span 
                        className="px-2 py-0.5 rounded text-[10px] border font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${(settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#ffffff'))}15`,
                          color: (settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#94a3b8')) || '#94a3b8',
                          borderColor: `${(settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#ffffff'))}25`
                        }}
                      >
                        {trade.outcome === 'Break even win' ? 'BEW' : trade.outcome === 'Break even loss' ? 'BEL' : trade.outcome}
                      </span>
                      {trade.swingPath && <div className="mt-1 whitespace-normal"><span className="px-1.5 py-0.5 rounded text-[10px] border border-white/20 font-bold text-chrome-300" title="What price did (Swing)">{SWING_PATHS.find(p => p.id === trade.swingPath)?.short}</span></div>}
                      {trade.beLabel && <div className="mt-1"><span className="px-1.5 py-0.5 rounded text-[10px] border border-dashed border-white/30 font-bold text-chrome-300" title="Break-even label only, the outcome stays the real result">{trade.beLabel}</span></div>}
                    </td>
                    <td className="px-3 py-3 text-chrome-400 text-[10px] truncate border-b border-white/5" title={trade.foundations?.join(', ')}>
                      <div className="flex flex-wrap gap-1">
                        {trade.foundations?.map((foundation, index) => (
                          <span
                            key={index}
                            className="px-1.5 py-0.5 rounded-md truncate max-w-[100px] border border-white/5"
                            style={{
                              backgroundColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}15`,
                              color: settings?.foundationColors?.[foundation] || '#94a3b8',
                              borderColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}25`
                            }}
                          >
                            {foundation}
                          </span>
                        )) || '-'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-chrome-400 text-[10px] truncate border-b border-white/5" title={trade.categories?.join(', ')}>
                      <div className="flex flex-wrap gap-1">
                        {trade.categories?.map((cat, i) => (
                          <span 
                            key={i} 
                            className="px-1.5 py-0.5 rounded-md truncate max-w-[80px] border border-white/5"
                            style={{ 
                              backgroundColor: `${settings?.categoryColors?.[cat] || '#ffffff'}15`,
                              color: settings?.categoryColors?.[cat] || '#94a3b8',
                              borderColor: `${settings?.categoryColors?.[cat] || '#ffffff'}25`
                            }}
                          >
                            {cat}
                          </span>
                        )) || '-'}
                      </div>
                    </td>
                    <td className="px-3 py-3 truncate border-b border-white/5">
                       <span 
                         className="px-1.5 py-0.5 text-[10px] font-bold font-data rounded border"
                         style={{
                           backgroundColor: `${settings?.gradeColors?.[trade.grade] || (trade.grade.includes('A') ? '#10b981' : trade.grade === 'F' ? '#ef4444' : '#ffffff')}15`,
                           color: settings?.gradeColors?.[trade.grade] || (trade.grade.includes('A') ? '#10b981' : trade.grade === 'F' ? '#ef4444' : '#ffffff'),
                           borderColor: `${settings?.gradeColors?.[trade.grade] || (trade.grade.includes('A') ? '#10b981' : trade.grade === 'F' ? '#ef4444' : '#ffffff')}25`
                         }}
                       >
                         {trade.grade}
                       </span>
                    </td>
                    <td className="px-3 py-3 text-chrome-400 text-[10px] truncate border-b border-white/5" title={trade.testers?.join(', ')}>
                      <div className="flex flex-wrap gap-1">
                        {trade.testers?.map((t, i) => (
                           <span 
                             key={i} 
                             className="px-1.5 py-0.5 rounded-md truncate max-w-[80px] border border-white/5"
                             style={{ 
                               backgroundColor: `${settings?.testerColors?.[t] || '#ffffff'}15`,
                               color: settings?.testerColors?.[t] || '#94a3b8',
                               borderColor: `${settings?.testerColors?.[t] || '#ffffff'}25`
                             }}
                           >
                             {t}
                           </span>
                        )) || '-'}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-data text-xs truncate border-b border-white/5">{trade.rr}R</td>
                    <td className="px-3 py-3 font-data text-xs truncate border-b border-white/5 text-chrome-400">
                      {tradeDurationLabel(trade)}
                      {(() => {
                        // Swing only: flag holds past the 5 pm New York close (overnight) and over a weekend.
                        if (xauStrategy(settings?.accounts.find(a => a.id === trade.accountId)) !== 'Swing') return null;
                        const holds = overnightHolds(trade.entryTimestamp, trade.timestamp);
                        if (!holds?.overnight) return null;
                        return (
                          <div className="mt-0.5 flex flex-wrap gap-1 whitespace-normal" title={`Held through ${overnightLabel(holds)} (5 pm New York close)`}>
                            <span className="px-0.5 rounded border border-regret/40 bg-regret/10 text-regret text-[10px] font-bold">{holds.overnight}N</span>
                            {holds.weekend > 0 && <span className="px-0.5 rounded border border-loss/40 bg-loss/10 text-loss text-[10px] font-bold">WKND</span>}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-3 truncate border-b border-white/5 text-center">
                       <button
                         onClick={(e) => { e.stopPropagation(); updateTrade({ ...trade, starred: !trade.starred }); }}
                         className="p-1.5 rounded-lg transition-colors hover:bg-white/10 group/star"
                         title={trade.starred ? "Unstar Execution" : "Star Execution"}
                       >
                         <Star className={`w-3.5 h-3.5 transition-colors ${trade.starred ? 'fill-win text-win' : 'text-chrome-600 group-hover/star:text-white'}`} />
                       </button>
                    </td>
                    <td className="px-3 py-3 truncate border-b border-white/5 sticky right-0 z-10 bg-chrome-950 group-hover:bg-chrome-900">
                       <div className="flex items-center gap-2 justify-end pr-2 opacity-60 group-hover:opacity-100 transition-opacity">
                         {trade.imageUrl && <ImageIcon className="w-3.5 h-3.5 text-chrome-400" />}
                         <ChevronRight className="w-4 h-4 text-chrome-400" />
                       </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {displayedTrades.length === 0 && (
            <div className="p-12 text-center text-chrome-400 font-data">
              No executions logged matching parameters in this portfolio.
            </div>
          )}
        </div>
      </div>

      <AddTradeForm 
        isOpen={isAddTradeOpen} 
        onClose={() => setIsAddTradeOpen(false)} 
      />

      <BulkImport
        isOpen={isBulkImportOpen}
        onClose={() => setIsBulkImportOpen(false)}
      />

      <TradeReview 
        isOpen={selectedTradeIndex !== null}
        trade={selectedTradeIndex !== null ? displayedTrades[selectedTradeIndex] : null}
        onClose={() => setSelectedTradeIndex(null)}
        onNext={handleNext}
        onPrev={handlePrev}
        hasNext={selectedTradeIndex !== null && selectedTradeIndex > 0}
        hasPrev={selectedTradeIndex !== null && selectedTradeIndex < displayedTrades.length - 1}
        onEdit={(trade) => setEditingTrade(trade)}
      />

      {editingTrade && (
        <AddTradeForm 
          isOpen={true} 
          initialData={editingTrade} 
          onClose={() => setEditingTrade(null)} 
        />
      )}
    </div>
  );
}
