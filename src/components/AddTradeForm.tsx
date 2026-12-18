import { useState, useEffect, useRef, useCallback } from 'react';
import type { FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTradeContext } from '../context/TradeContext';
import type { Trade } from '../types';
import { parseDDMMYY, xauPnl, formatDuration, formatDays, overnightHolds, overnightLabel, SWING_PATHS, swingNetR } from '../lib/tradeMath';
import { categoriesForAccount, DEFAULT_SNR_CONFIRMATIONS, defaultTrendForTradeType, fixedRiskForAccount, foundationsForAccount, labelFieldForAccount, lockedRrForAccount, macdOutcomeForRr, normalizeRrTiers, normalizeSnrFormLayout, portfolioDefaultCategories, portfolioDefaultTimeframe, rrTiersForAccount, setPortfolioDefaultCategories, setPortfolioDefaultTimeframe, setPortfolioLockedRr, testersForAccount, timeframesForAccount, xauStrategy } from '../lib/tradeDefaults';
import { sessionOf, sessionColor } from '../lib/sessions';
import { accountTimezoneOffset, createTimestampFromLocal, formatDDMMYYInTimezone, formatTimeInTimezone, nowInTimezone, setPortfolioTimezoneOffset, timezoneDisplayLabel, timezoneOffsetLabel } from '../lib/timezone';
import { X, CheckCircle, Save, ScanLine, Lock, LockOpen, ListOrdered, Eye, Image as ImageIcon, Pin, PinOff, Layers3, CalendarDays } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { screenshotPreview } from '../lib/screenshotPreview';
import { ReorderableLabels } from './ReorderableLabels';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Trade | null;
}

const PREVIEW_LOCK_KEY = 'tradelog:image-preview-locked';

// One masked text input over a raw-digit string (dates DD/MM/YY, times HH:MM). It's a single field,
// so highlight / delete-all / copy-paste all work normally; a caret-restore keeps mid-field edits sane.
// Times are 24-hour (a plain field — no locale AM/PM to mangle "13:00").
function MaskedDigits({ value, onChange, groups, sep, placeholder, invalid = false }: { value: string; onChange: (digits: string) => void; groups: number[]; sep: string; placeholder: string; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);
  const maxLen = groups.reduce((a, b) => a + b, 0);
  const fmt = (digits: string) => {
    const parts: string[] = []; let i = 0;
    for (let g = 0; g < groups.length && i < digits.length; g++) { parts.push(digits.slice(i, i + groups[g])); i += groups[g]; }
    return parts.join(sep);
  };
  useEffect(() => {
    if (caretRef.current != null && ref.current) { ref.current.setSelectionRange(caretRef.current, caretRef.current); caretRef.current = null; }
  });
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    const digitsBefore = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '').slice(0, maxLen);
    const nf = fmt(digits);
    let pos = 0, seen = 0;
    while (pos < nf.length && seen < digitsBefore) { if (/\d/.test(nf[pos])) seen++; pos++; }
    caretRef.current = pos;
    onChange(digits);
  };
  return <input ref={ref} type="text" inputMode="numeric" value={fmt(value)} onChange={handle} placeholder={placeholder} aria-invalid={invalid}
    className={`w-full rounded-xl border px-4 py-3 font-data tracking-widest text-white outline-none transition-colors ${invalid ? 'border-loss/70 bg-loss/10 focus:border-loss' : 'border-white/10 bg-chrome-900 focus:border-white/30'}`} />;
}
const DateInput = ({ value, onChange, invalid = false }: { value: string; onChange: (v: string) => void; invalid?: boolean }) =>
  <MaskedDigits value={value} onChange={onChange} groups={[2, 2, 2]} sep="/" placeholder="DD/MM/YY" invalid={invalid} />;
// timeStr is stored "HH:MM"; the field works on the digits and rebuilds the colon.
const TimeInput = ({ value, onChange, invalid = false }: { value: string; onChange: (v: string) => void; invalid?: boolean }) =>
  <MaskedDigits value={value.replace(/\D/g, '')} onChange={d => onChange(d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d)} groups={[2, 2]} sep=":" placeholder="HH:MM" invalid={invalid} />;

/** Normalise a possibly-partial "HH:MM" to a valid 24h "HH:MM". */
function timePart(ts: string): string {
  const [h, m] = (ts || '').split(':');
  const hh = String(Math.min(23, Math.max(0, parseInt(h) || 0))).padStart(2, '0');
  const mm = String(Math.min(59, Math.max(0, parseInt(m) || 0))).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function AddTradeForm({ isOpen, onClose, initialData }: Props) {
  const { addTrade, updateTrade, settings, updateSettings, renameLabel, trades } = useTradeContext();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [newCond, setNewCond] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newFoundation, setNewFoundation] = useState('');

  // Mode = the instrument of the account this trade belongs to (the trade's own for edits,
  // else the active account). Legacy accounts with no instrument fall back to US100.
  const acctId = initialData?.accountId ?? settings?.activeAccountId;
  const acctName = acctId === 'master' ? 'Master' : settings?.accounts.find(a => a.id === acctId)?.name;
  const activeAccount = settings?.accounts.find(a => a.id === acctId);
  const isXau = activeAccount?.instrument === 'XAUUSD';
  const strategy = xauStrategy(activeAccount);
  const isSnr = strategy === 'SNR';
  const isSwing = strategy === 'Swing';
  // SNR and Swing share the editable-list form: own lists, manual outcome, fixed portfolio risk.
  // Swing differs only in time: it keeps MACD's entry + exit (start/end) instead of SNR's entry-only.
  const ownLists = isSnr || isSwing;
  const isLive = activeAccount?.type === 'Live';
  const categoryList = categoriesForAccount(settings, activeAccount);
  const testerList = testersForAccount(settings, activeAccount);
  const foundationList = foundationsForAccount(settings, activeAccount);
  const timeframeList = timeframesForAccount(settings, activeAccount);
  const rrTiers = rrTiersForAccount(settings, activeAccount);
  const customSections = isSnr ? (settings?.snrCustomSections ?? []) : [];
  const confirmationList = isSnr ? (settings?.snrConfirmations ?? DEFAULT_SNR_CONFIRMATIONS) : [];
  // kept for future layout prefs, not used after 2026-09-11 static layout
  void normalizeSnrFormLayout;
  const lockedRr = lockedRrForAccount(activeAccount);
  const fixedRisk = ownLists ? fixedRiskForAccount(activeAccount, settings?.riskPerTrade ?? 50) : 100;
  const lockedCategories = portfolioDefaultCategories(settings?.accounts ?? [], acctId, categoryList);

  const [formData, setFormData] = useState<Partial<Trade>>({
    pair: 'US100',
    categories: [],
    confirmations: [],
    customSections: {},
    rr: 1,
    pipsUsd: 0,
    testers: [],
    confluence: '',
    regret: false,
    mistakes: [],
    imageUrl: '',
    timestamp: new Date().toISOString(),
    starred: false
  });

  const [dateStr, setDateStr] = useState(''); // DDMMYY: MACD exit/close, SNR exact entry.
  const [timeStr, setTimeStr] = useState('');
  const [entryDateStr, setEntryDateStr] = useState(''); // XAU: entry, DDMMYY
  const [entryTimeStr, setEntryTimeStr] = useState('');
  const [durationStr, setDurationStr] = useState(''); // XAU: manual duration override, days
  const [pipsUsdStr, setPipsUsdStr] = useState('0');
  const [rrStr, setRrStr] = useState('1');
  const [tp1Str, setTp1Str] = useState(''); // Swing: typed TP1 RR
  const [tp2Str, setTp2Str] = useState(''); // Swing: typed TP2 RR
  const [calcLots, setCalcLots] = useState('');
  const [calcPips, setCalcPips] = useState('');
  const [scanState, setScanState] = useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [scanMsg, setScanMsg] = useState('');
  const [scanProgress, setScanProgress] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [categoryLockBusy, setCategoryLockBusy] = useState(false);
  const [rrLockBusy, setRrLockBusy] = useState(false);
  const [arrangingCategories, setArrangingCategories] = useState(false);
  const [arrangingConditions, setArrangingConditions] = useState(false);
  const [arrangingFoundations, setArrangingFoundations] = useState(false);
  const [entryVerification, setEntryVerification] = useState({ date: false, time: false });
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPinned, setPreviewPinned] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem(PREVIEW_LOCK_KEY) === '1');
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [timezoneOffset, setTimezoneOffset] = useState<number>(() => accountTimezoneOffset(activeAccount));
  const [timezoneLockBusy, setTimezoneLockBusy] = useState(false);
  const [timeframeLockBusy, setTimeframeLockBusy] = useState(false);
  const formSessionRef = useRef('');
  // OCR scan generation: bumped on every new scan AND on link clear/change, so a
  // stale in-flight scan can never overwrite the form. Ref-only — zero re-renders.
  const scanSeqRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);

  // Cancel any in-flight scan and park the UI back at idle. All setStates below
  // bail out when already idle, so calling this on every keystroke costs nothing.
  // Also kills the shared OCR worker mid-recognize (tesseract has no cancel) so a
  // superseded scan stops burning CPU instead of running to completion in background.
  const cancelScan = () => {
    scanSeqRef.current += 1;
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    if (scanState === 'working') {
      import('../lib/ocrExtract').then(m => m.abortOcr()).catch(() => {});
    }
    setScanState('idle');
    setScanMsg('');
    setScanProgress(0);
  };

  // Never setState on an unmounted form from a late scan. Also stop a
  // mid-recognize worker so closing the form mid-scan doesn't burn CPU.
  // Guarded by scanSeqRef so forms that never scanned skip the module load.
  useEffect(() => () => {
    const everScanned = scanSeqRef.current > 0;
    scanSeqRef.current += 1;
    scanAbortRef.current?.abort();
    if (everScanned) {
      import('../lib/ocrExtract').then(m => m.abortOcr()).catch(() => {});
    }
  }, []);

  const previewUrl = formData.imageUrl || '';
  const previewVisible = previewOpen || previewPinned;
  const previewUrlValid = /^data:image\/jpeg;base64,/.test(previewUrl);
  const panelTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const };

  const togglePreviewPin = () => {
    const next = !previewPinned;
    setPreviewPinned(next);
    if (next) setPreviewOpen(true);
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem(PREVIEW_LOCK_KEY, '1');
      else window.localStorage.removeItem(PREVIEW_LOCK_KEY);
    }
  };

  const closePreview = () => {
    setPreviewOpen(false);
    if (previewPinned) {
      setPreviewPinned(false);
      if (typeof window !== 'undefined') window.localStorage.removeItem(PREVIEW_LOCK_KEY);
    }
  };

  useEffect(() => {
    if (!previewVisible) return;
    setPreviewState(previewUrl ? 'loading' : 'idle');
  }, [previewUrl, previewVisible]);

  // Free in-browser OCR: reads a TradingView replay screenshot and pre-fills the form.
  // A new scan supersedes the previous one so stale results cannot update the form.
  const runScan = useCallback(async (src: File) => {
    const mySeq = scanSeqRef.current + 1;
    scanSeqRef.current = mySeq;
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    const isCurrent = () => scanSeqRef.current === mySeq;
    setScanState('working');
    setScanMsg('');
    setScanProgress(6);
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(src.type) || src.size > 10 * 1024 * 1024) {
        throw new Error('Choose a PNG, JPEG or WebP image no larger than 10 MB.');
      }
      const screenshot = await screenshotPreview(src);
      if (!isCurrent()) return;
      setFormData(previous => ({ ...previous, imageUrl: screenshot }));

      const { extractTradeFromImage, abortOcr } = await import('../lib/ocrExtract');
      if (!isCurrent()) return;
      // Kill a still-running previous scan's worker (warm reuse is preserved when idle).
      abortOcr();
      const r = await extractTradeFromImage(src, m => {
        if (!isCurrent()) return;
        if (/loading image/i.test(m)) {
          const pct = m.match(/(\d+)%/);
          setScanProgress(p => Math.max(p, pct ? 6 + Math.round(+pct[1] * 0.06) : 8)); // 6..12 during download
          return;
        }
        const pct = m.match(/(\d+)%/);
        if (/ocr engine/i.test(m)) setScanProgress(p => Math.max(p, 14));
        else if (pct) setScanProgress(18 + Math.round(+pct[1] * 0.42)); // 18..60 during pass 1
        else if (/time axis/i.test(m)) setScanProgress(p => Math.max(p, 72));
        else setScanProgress(p => Math.max(p, 10));
      }, strategy ?? 'MACD', lockedRr, { signal: controller.signal, isCancelled: () => !isCurrent() });
      if (!isCurrent()) return;
      setFormData(prev => ({
        ...prev,
        ...(r.tradeType ? { tradeType: r.tradeType, trend: defaultTrendForTradeType(r.tradeType) } : {}),
        ...(r.timeframe ? (prev.entryTimeframe != null ? { entryTimeframe: r.timeframe } : { timeframe: r.timeframe }) : {}),
        ...(r.rrTier != null ? { rr: r.rrTier } : {}),
        ...(isSnr && r.outcome ? { outcome: r.outcome } : {})
      }));
      if (isSnr) {
        if (r.entryDateStr) setDateStr(r.entryDateStr);
        if (r.entryTimeStr) setTimeStr(r.entryTimeStr);
        setEntryVerification({ date: !r.entryDateStr, time: !r.entryTimeStr });
      } else {
        if (r.dateStr) setDateStr(r.dateStr);
        if (r.timeStr) setTimeStr(r.timeStr);
        if (r.entryDateStr) setEntryDateStr(r.entryDateStr);
        if (r.entryTimeStr) setEntryTimeStr(r.entryTimeStr);
      }
      const warn = [
        ...(r.instrument && r.instrument !== 'XAUUSD' ? [`reads as ${r.instrument}`] : []),
        ...r.warnings
      ];
      setScanProgress(100);
      setScanState(warn.length ? 'error' : 'done');
      setScanMsg(warn.length ? `Check: ${warn.join('; ')}` : '');
    } catch (err) {
      // Superseded by a newer scan or a cleared link — stay quiet, UI already reset.
      if (!isCurrent() || (err instanceof DOMException && err.name === 'AbortError')) return;
      if (isSnr) setEntryVerification({ date: true, time: true });
      setScanProgress(100);
      setScanState('error');
      setScanMsg(err instanceof Error ? err.message : 'Could not read that screenshot. Enter the details manually or choose another file.');
    } finally {
      if (scanAbortRef.current === controller) scanAbortRef.current = null;
    }
  }, [strategy, lockedRr, isSnr]);

  useEffect(() => {
    if (!isOpen || !isXau) return;

    function pasteScreenshot(event: ClipboardEvent) {
      const clipboard = event.clipboardData;
      if (!clipboard || event.defaultPrevented) return;

      // Preserve text paste in date, time, notes and other editable controls.
      const target = event.target;
      if (target instanceof HTMLElement
          && (target.isContentEditable || target.closest('input, textarea'))
          && clipboard.types.includes('text/plain')) return;

      const image = Array.from(clipboard.files).find(file => file.type.startsWith('image/'));
      if (!image) return;
      event.preventDefault();
      void runScan(image);
    }

    window.addEventListener('paste', pasteScreenshot);
    return () => window.removeEventListener('paste', pasteScreenshot);
  }, [isOpen, isXau, runScan]);

  // Auto-calculator effect (US100 only): PNL = Lot Size * Pips
  useEffect(() => {
    const l = parseFloat(calcLots);
    const p = parseFloat(calcPips);
    if (!isNaN(l) && !isNaN(p)) {
      const result = l * p;
      // If outcome is Lose, Break even loss, etc, ensure result is negative
      const isNegativeOutcome = ['lose', 'break even loss'].some(o => formData.outcome?.toLowerCase().includes(o));
      const finalResult = isNegativeOutcome ? -Math.abs(result) : result;
      setPipsUsdStr(finalResult.toFixed(2));
    }
  }, [calcLots, calcPips, formData.outcome]);

  useEffect(() => {
    if (!isOpen) {
      formSessionRef.current = '';
      return;
    }
    const sessionKey = `${initialData?.id ?? 'new'}:${acctId ?? ''}`;
    // Settings updates made inside this form (such as locking categories) must not erase the draft.
    if (formSessionRef.current === sessionKey) return;
    formSessionRef.current = sessionKey;

    if (initialData && isOpen) {
      setFormData(initialData);
      setEntryVerification({ date: false, time: false });
      setNotesExpanded(false);
      const tz = typeof (initialData as any).timezoneOffset === 'number' && Number.isFinite((initialData as any).timezoneOffset) ? (initialData as any).timezoneOffset : 8;
      setTimezoneOffset(tz);
      setDateStr(formatDDMMYYInTimezone(initialData.timestamp, tz));
      setTimeStr(formatTimeInTimezone(initialData.timestamp, tz));
      setEntryDateStr(initialData.entryTimestamp ? formatDDMMYYInTimezone(initialData.entryTimestamp, tz) : '');
      setEntryTimeStr(initialData.entryTimestamp ? formatTimeInTimezone(initialData.entryTimestamp, tz) : '');
      setDurationStr(initialData.durationOverride != null ? String(initialData.durationOverride) : '');
      setPipsUsdStr(initialData.pipsUsd?.toString() || '0');
      setRrStr(initialData.rr?.toString() || '1');
      setTp1Str(initialData.swingTp1Rr != null ? String(initialData.swingTp1Rr) : '');
      setTp2Str(initialData.swingTp2Rr != null ? String(initialData.swingTp2Rr) : '');
      setPreviewOpen(previewPinned);
      setPreviewState(initialData.imageUrl && previewPinned ? 'loading' : 'idle');
    } else if (isOpen) {
      // Reset for new trade
      const tfDef = portfolioDefaultTimeframe(settings?.accounts ?? [], acctId);
      setFormData({
        pair: isXau ? 'XAUUSD' : 'US100',
        categories: lockedCategories,
        confirmations: [],
        customSections: {},
        foundations: [],
        rr: isSnr ? (isLive ? 1.5 : lockedRr) : isXau ? undefined : 1,
        timeframe: ownLists ? tfDef.timeframe : undefined,
        entryTimeframe: ownLists ? (tfDef.entryTimeframe ?? undefined) : undefined,
        pipsUsd: 0,
        testers: [],
        confluence: '',
        regret: false,
        mistakes: [],
        imageUrl: '',
        timestamp: new Date().toISOString(),
        starred: false
      });
      const tz = accountTimezoneOffset(activeAccount);
      setTimezoneOffset(tz);
      const now = nowInTimezone(tz);
      // Swing: end starts blank (the scan or the reviewer fills it) so an unread end can never save as "now".
      setDateStr(isSwing ? '' : now.dateStr);
      setTimeStr(isSwing ? '' : now.timeStr);
      setEntryDateStr('');
      setEntryTimeStr('');
      setDurationStr('');
      setPipsUsdStr(isLive ? '' : '0');
      setRrStr(isLive && isXau ? '1.5' : '1');
      setTp1Str('');
      setTp2Str('');
      setScanState('idle');
      setScanMsg('');
      setScanProgress(0);
      setNewCategory('');
      setNewCond('');
      setNewFoundation('');
      setArrangingCategories(false);
      setArrangingConditions(false);
      setArrangingFoundations(false);
      setEntryVerification({ date: false, time: false });
      setNotesExpanded(false);
      setPreviewOpen(previewPinned);
      setPreviewState('idle');
    }
  }, [initialData, isOpen, acctId, isXau, isSnr, isSwing, ownLists, isLive, lockedCategories, lockedRr, previewPinned, activeAccount?.timezoneOffset]);

  // Calendar jump: go to the P&L calendar at your most recently LOGGED trade's entry
  // month, same tab. The form lives in Layout (persistent across routes), so the draft
  // is kept and the modal stays open — close it to see the calendar underneath.
  // Falls back to the date typed in the form when there are no logged trades yet.
  const latestLoggedMonth = (() => {
    let latest: string | null = null;
    for (const t of trades as Trade[]) {
      const day = (t.entryTimestamp || t.timestamp || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (!latest || day > latest)) latest = day;
    }
    return latest ? latest.slice(0, 7) : null; // YYYY-MM
  })();
  const calendarJump = (() => {
    const iso = parseDDMMYY(isSnr ? dateStr : (entryDateStr || dateStr));
    const param = latestLoggedMonth ?? (iso ? iso.slice(0, 7) : null);
    if (!param) return null;
    const [y, m] = param.split('-').map(Number);
    if (!y || !m) return null;
    return {
      param,
      label: new Date(y, m - 1, 1).toLocaleDateString([], { month: 'short', year: 'numeric' })
    };
  })();
  const openCalendarMonth = () => {
    if (calendarJump) navigate(`/calendar?month=${calendarJump.param}`);
  };
  const calendarJumpBtn = calendarJump ? (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={openCalendarMonth}
        title={`Open the P&L calendar at ${calendarJump.label} (form stays open, close it to see the calendar)`}
        className="flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider text-chrome-400 transition-colors hover:bg-white/5 hover:text-white"
      >
        <CalendarDays className="h-3.5 w-3.5" />
        View {calendarJump.label} in Calendar
      </button>
    </div>
  ) : null;

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;

    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else if (name === 'tradeType') {
      const tradeType = value as Trade['tradeType'];
      setFormData(prev => ({ ...prev, tradeType, trend: defaultTrendForTradeType(tradeType) }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleArrayToggle = (field: 'testers' | 'mistakes' | 'categories' | 'foundations', value: string) => {
    setFormData(prev => {
      const arr = prev[field] || [];
      // Special handling for categories to find existing one case-insensitively
      if (field === 'categories' || field === 'foundations') {
        const index = arr.findIndex(v => v.toLowerCase() === value.toLowerCase());
        if (index > -1) {
          return { ...prev, [field]: arr.filter((_, i) => i !== index) };
        } else {
          return { ...prev, [field]: [...arr, value] };
        }
      }

      if (arr.includes(value)) {
        return { ...prev, [field]: arr.filter(v => v !== value) };
      } else {
        return { ...prev, [field]: [...arr, value] };
      }
    });
  };

  const toggleCustomSectionOption = (sectionId: string, value: string) => {
    setFormData(previous => {
      const current = previous.customSections?.[sectionId] ?? [];
      const exists = current.some(option => option.toLowerCase() === value.toLowerCase());
      return {
        ...previous,
        customSections: {
          ...(previous.customSections ?? {}),
          [sectionId]: exists
            ? current.filter(option => option.toLowerCase() !== value.toLowerCase())
            : [...current, value]
        }
      };
    });
  };

  const selectedCategories = formData.categories || [];
  const selectedTimeframes = [formData.timeframe, formData.entryTimeframe].filter((value): value is string => !!value);
  const shownTimeframes = [...timeframeList, ...selectedTimeframes.filter(value => !timeframeList.includes(value))];
  const isMultiTimeframe = ownLists && formData.entryTimeframe != null;
  const shownRrTiers = normalizeRrTiers([
    ...rrTiers,
    ...(isSnr ? [lockedRr] : []),
    ...(formData.rr != null && formData.rr > 0 ? [formData.rr] : [])
  ]);
  const sameCategoryDefault = lockedCategories.length > 0 && selectedCategories.length === lockedCategories.length
    && selectedCategories.every(category => lockedCategories.some(locked => locked.toLowerCase() === category.toLowerCase()));

  const handleCategoryLock = async () => {
    if (!settings || !activeAccount || categoryLockBusy) return;
    const nextDefault = sameCategoryDefault ? [] : selectedCategories;
    setCategoryLockBusy(true);
    try {
      await updateSettings({
        accounts: setPortfolioDefaultCategories(settings.accounts, activeAccount.id, nextDefault)
      });
    } finally {
      setCategoryLockBusy(false);
    }
  };

  const sameRrLock = isSnr && formData.rr != null && Math.abs(formData.rr - lockedRr) < 0.001;
  const handleRrLock = async () => {
    if (!settings || !activeAccount || !isSnr || rrLockBusy || formData.rr == null || formData.rr <= 0) return;
    setRrLockBusy(true);
    try {
      await updateSettings({
        accounts: setPortfolioLockedRr(settings.accounts, activeAccount.id, formData.rr)
      });
    } finally {
      setRrLockBusy(false);
    }
  };

  const lockedTimezone = typeof activeAccount?.timezoneOffset === 'number' ? activeAccount.timezoneOffset : null;
  const isTimezoneLocked = lockedTimezone != null && lockedTimezone === timezoneOffset;
  const handleTimezoneLock = async () => {
    if (!settings || !activeAccount || timezoneLockBusy) return;
    setTimezoneLockBusy(true);
    try {
      if (isTimezoneLocked) {
        // unlock: remove timezoneOffset field (revert to default MYT 8 but not locked)
        const updated = settings.accounts.map(a => {
          if (a.id !== activeAccount.id) return a;
          const { timezoneOffset: _tz, ...rest } = a as any;
          return rest as typeof a;
        });
        await updateSettings({ accounts: updated });
      } else {
        await updateSettings({ accounts: setPortfolioTimezoneOffset(settings.accounts, activeAccount.id, timezoneOffset) });
      }
    } finally {
      setTimezoneLockBusy(false);
    }
  };

  const lockedTimeframe = portfolioDefaultTimeframe(settings?.accounts ?? [], acctId);
  const isTimeframeLocked = ownLists && lockedTimeframe.timeframe === formData.timeframe && lockedTimeframe.entryTimeframe === formData.entryTimeframe;
  const handleTimeframeLock = async () => {
    if (!settings || !activeAccount || timeframeLockBusy || !ownLists) return;
    setTimeframeLockBusy(true);
    try {
      if (isTimeframeLocked) {
        await updateSettings({ accounts: setPortfolioDefaultTimeframe(settings.accounts, activeAccount.id, undefined, null) });
      } else {
        await updateSettings({ accounts: setPortfolioDefaultTimeframe(settings.accounts, activeAccount.id, formData.timeframe, formData.entryTimeframe ?? null) });
      }
    } finally {
      setTimeframeLockBusy(false);
    }
  };

  // Swing: 50% at TP1, the rest per the picked scenario. P&L uses the current rule (stop -> entry at TP1);
  // holdSl is the same trade with the stop left in place, for the BE-rule test. Win = net profit above 0.
  const tp1 = parseFloat(tp1Str), tp2 = parseFloat(tp2Str);
  const swingR = isSwing && formData.swingPath && tp1 > 0 && tp2 > 0
    ? swingNetR(formData.swingPath, tp1, tp2, formData.swingPath === 'entry' && !!formData.swingSlAfterEntry)
    : null;

  // SNR/Swing store the observed Max RR and final result independently. MACD retains its historical 2R automatic rule. Live adds BEW/BEL.
  const xauOutcome: 'Win' | 'Lose' | 'Break even' | 'Break even win' | 'Break even loss' | undefined = !isXau
    ? undefined
    : isSwing
      ? (swingR ? ((isLive ? parseFloat(pipsUsdStr) || 0 : swingR.toEntry) > 0 ? 'Win' : 'Lose') : undefined)
    : ownLists
      ? (formData.outcome === 'Win' || formData.outcome === 'Lose' || (isLive && !isSwing && (formData.outcome === 'Break even win' || formData.outcome === 'Break even loss')) ? formData.outcome as 'Win' | 'Lose' | 'Break even' | 'Break even win' | 'Break even loss' : undefined)
      : macdOutcomeForRr(formData.rr);

  // One producer for inline category/condition creation: persist to this strategy's isolated list,
  // then select the canonical label on the current draft without resetting the rest of the form.
  type InlineLabelKind = 'category' | 'condition' | 'foundation';
  const labelListKey = (kind: InlineLabelKind) => labelFieldForAccount(activeAccount, kind);

  const addInlineLabel = async (kind: InlineLabelKind) => {
    const isCategory = kind === 'category';
    const isFoundation = kind === 'foundation';
    const v = (isCategory ? newCategory : isFoundation ? newFoundation : newCond).trim();
    if (!v) return;
    const key = labelListKey(kind);
    const field: 'categories' | 'testers' | 'foundations' = isCategory ? 'categories' : isFoundation ? 'foundations' : 'testers';
    const current = isCategory ? categoryList : isFoundation ? foundationList : testerList;
    const canonical = current.find(item => item.toLowerCase() === v.toLowerCase()) ?? v;
    if (!current.some(item => item.toLowerCase() === v.toLowerCase())) {
      await updateSettings({ [key]: [...current, canonical] });
    }
    setFormData(previous => ({
      ...previous,
      [field]: [...(previous[field] || []).filter(item => item.toLowerCase() !== canonical.toLowerCase()), canonical]
    }));
    if (isCategory) setNewCategory('');
    else if (isFoundation) setNewFoundation('');
    else setNewCond('');
  };

  const addCategory = () => addInlineLabel('category');
  const addCondition = () => addInlineLabel('condition');
  const addFoundation = () => addInlineLabel('foundation');
  const reorderInlineLabels = (kind: InlineLabelKind, next: string[]) =>
    updateSettings({ [labelListKey(kind)]: next });
  const renameInlineLabel = async (kind: InlineLabelKind, from: string, to: string) => {
    await renameLabel(labelListKey(kind), from, to);
    const field: 'categories' | 'testers' | 'foundations' = kind === 'category' ? 'categories' : kind === 'foundation' ? 'foundations' : 'testers';
    setFormData(previous => ({
      ...previous,
      [field]: (previous[field] ?? []).map(value => value.toLowerCase() === from.toLowerCase() ? to.trim() : value)
    }));
  };
  const updateInlineLabelColor = (kind: InlineLabelKind, value: string, color: string) => {
    if (!settings) return Promise.resolve();
    const field = kind === 'foundation' ? 'foundationColors' : kind === 'category' ? 'categoryColors' : 'testerColors';
    return updateSettings({ [field]: { ...settings[field], [value]: color } });
  };

  const toggleMultiTimeframe = () => {
    setFormData(previous => previous.entryTimeframe != null
      ? { ...previous, timeframe: previous.entryTimeframe || previous.timeframe, entryTimeframe: undefined }
      : { ...previous, timeframe: undefined, entryTimeframe: previous.timeframe || '' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return; // double-click guard: one save per press
    if (isLive && (!pipsUsdStr || isNaN(parseFloat(pipsUsdStr)))) { alert('Enter PNL for live trade.'); return; }
    if (isXau) {
      if (isSwing) {
        if (!(tp1 > 0) || !(tp2 > 0)) { alert('Type the TP1 and TP2 RR.'); return; }
        if (tp2 <= tp1) { alert('TP2 RR must be above TP1 RR.'); return; }
        if (!formData.swingPath) { alert('Pick what price did (the Swing scenario).'); return; }
      } else if (formData.rr == null) { alert('Select the Max RR reached.'); return; }
      if (ownLists && !xauOutcome) { alert(isLive && !isSwing ? 'Select Win, Lose, BEW or BEL.' : `Select whether the ${strategy} trade was a Win or Lose.`); return; }
      if (isSwing && (!entryDateStr || !entryTimeStr.trim() || !dateStr || !timeStr.trim())) { alert('Enter the Swing start and end (date + time).'); return; }
      if (!ownLists && !formData.timeframe) { alert('Pick the MACD timeframe.'); return; }
      if (isSwing && !formData.timeframe && !formData.entryTimeframe) { alert('Pick the Swing timeframe.'); return; }
      if (isSnr && !formData.confirmations?.length) { alert('Select the entry Confirmation: Breakout Pullback or SBR.'); return; }
      if (!formData.tradeType || !formData.trend) {
        alert('Please fill in Type and Trend.'); return;
      }
      if (isMultiTimeframe && (!formData.timeframe || !formData.entryTimeframe)) {
        alert('Select both the Structure TF and Entry TF, or switch back to a single timeframe.'); return;
      }
    } else {
      if (!formData.outcome) { alert('Please select an Outcome first.'); return; }
      if (formData.outcome !== 'Faded' && (!formData.tradeType || !formData.trend || !formData.grade)) {
        alert('Please fill in Type, Trend and Grade.'); return;
      }
    }
    // Full timestamp is wall time in the selected timezone (NY UTC-4 vs MYT UTC+8)
    const fullTimestamp = createTimestampFromLocal(dateStr, timeStr, timezoneOffset);
    if (!fullTimestamp) { alert('Enter the date as DD/MM/YY — e.g. 12/11/22 for 12 Nov 2022.'); return; }
    if (isSnr && (entryVerification.date || entryVerification.time)) {
      const missing = [entryVerification.date ? 'date' : '', entryVerification.time ? 'time' : ''].filter(Boolean).join(' and ');
      if (!window.confirm(`OCR could not verify the entry ${missing}. Save the displayed date and time anyway?`)) return;
    }
    let entryTimestamp: string | null = null;
    if (isXau && !isSnr && entryDateStr) {
      const entryIsoCheck = parseDDMMYY(entryDateStr);
      if (!entryIsoCheck) { alert('Entry date must be DD/MM/YY (or leave it empty).'); return; }
      entryTimestamp = createTimestampFromLocal(entryDateStr, entryTimeStr, timezoneOffset);
      if (!entryTimestamp) { alert('Entry date must be DD/MM/YY (or leave it empty).'); return; }
    }
    try {
      if (entryTimestamp && entryTimestamp > fullTimestamp) {
        alert('Entry time is after the exit time — check the dates.'); return;
      }
      const rrValue = swingR ? swingR.toEntry : isXau ? (formData.rr ?? 0) : (parseFloat(rrStr) || 0);
      const outcomeValue = isXau ? xauOutcome : formData.outcome;
      const pnlValue = (isXau && !isLive)
        ? (swingR ? Math.round(swingR.toEntry * fixedRisk * 100) / 100 : xauPnl(outcomeValue, rrValue, fixedRisk))
        : (parseFloat(pipsUsdStr) || 0);
      const durOv = durationStr.trim() ? parseFloat(durationStr) : NaN;
      const payload = {
        ...formData,
        outcome: outcomeValue,
        grade: isXau ? 'A+' : formData.grade, // XAUUSD trades are all A+; no grade input needed
        pair: isXau ? 'XAUUSD' : formData.pair,
        timestamp: fullTimestamp,
        entryTimestamp: isXau ? (isSnr ? null : entryTimestamp) : (formData.entryTimestamp ?? null),
        entryTimeframe: isMultiTimeframe ? formData.entryTimeframe : null,
        // A missing timeframe is stored as null.
        timeframe: formData.timeframe ?? null,
        // Swing duration and overnight count always come from start -> end, never a manual override.
        durationOverride: isXau ? (ownLists ? null : (!isNaN(durOv) ? durOv : null)) : (formData.durationOverride ?? null),
        reachedRr: isXau && !isSnr && rrValue === 0 ? (formData.reachedRr ?? null) : null,
        pipsUsd: pnlValue,
        rr: rrValue,
        ...(isSwing && swingR ? { swingTp1Rr: tp1, swingTp2Rr: tp2, swingPath: formData.swingPath, swingSlAfterEntry: formData.swingPath === 'entry' && !!formData.swingSlAfterEntry } : {}),
        timezoneOffset: timezoneOffset
      };

      setIsSaving(true);
      if (initialData) {
        await updateTrade(payload as Trade);
      } else {
        await addTrade(payload as Omit<Trade, 'id' | 'userId' | 'accountId'>);
      }
      onClose();
    } catch (err) {
      console.error(err);
      alert('Error saving trade');
    } finally {
      setIsSaving(false);
    }
  };

  const isFaded = !isXau && formData.outcome === 'Faded';
  const xauComputedPnl = xauPnl(xauOutcome, formData.rr ?? 0, fixedRisk);
  // Capsule colors — all sourced from live settings so editing a color in Settings updates here too.
  const outcomeColor = isXau
    ? (xauOutcome ? (settings?.outcomeColors?.[xauOutcome] || (xauOutcome === 'Break even win' ? '#065f46' : xauOutcome === 'Break even loss' ? '#991b1b' : undefined)) : undefined)
    : (formData.outcome ? (settings?.outcomeColors?.[formData.outcome] || (formData.outcome === 'Break even win' ? '#065f46' : formData.outcome === 'Break even loss' ? '#991b1b' : undefined)) : undefined);
  const typeColor = formData.tradeType ? (formData.tradeType === 'Long' ? '#10b981' : '#ef4444') : undefined;
  const trendColor = formData.trend === 'Bull' ? (settings?.bullColor || '#d4af37')
    : formData.trend === 'Bear' ? (settings?.bearColor || '#3c094d')
    : undefined; // Ranging → neutral
  const gradeColor = formData.grade
    ? (settings?.gradeColors?.[formData.grade] || (formData.grade.includes('A') ? '#10b981' : formData.grade === 'F' ? '#ef4444' : undefined))
    : undefined;
  const capsule = (c?: string) => (c ? { backgroundColor: `${c}22`, borderColor: `${c}66`, color: c } : undefined);
  // Toggle-pill style shared by categories / conditions, tinted by their saved color.
  const pill = (active: boolean, color?: string) => ({
    backgroundColor: active ? (color ? `${color}40` : 'rgba(255,255,255,0.1)') : 'transparent',
    borderColor: active ? (color ? `${color}80` : 'rgba(255,255,255,0.2)') : undefined,
    color: active ? '#ffffff' : (color ? `${color}cc` : undefined),
    boxShadow: active && color ? `0 0 10px ${color}20` : undefined
  });

  // MACD entry/exit block, reused by Swing as start/end (same red-marker OCR fields: entry = red, exit = dark).
  const startLabel = isSwing ? 'Start' : 'Entry';
  const endLabel = isSwing ? 'End' : 'Exit';
  const entryExitTimes = (
    <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{startLabel} Date <span className="text-chrome-600 normal-case tracking-normal">(DD/MM/YY)</span></label>
                  <DateInput value={entryDateStr} onChange={setEntryDateStr} />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{startLabel} Time</label>
                  <TimeInput value={entryTimeStr} onChange={setEntryTimeStr} />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{endLabel} Date <span className="text-chrome-600 normal-case tracking-normal">(DD/MM/YY)</span></label>
                  <DateInput value={dateStr} onChange={setDateStr} />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{endLabel} Time</label>
                  <TimeInput value={timeStr} onChange={setTimeStr} />
                </div>
              </div>
              {(() => {
                const eIso = parseDDMMYY(entryDateStr);
                const xIso = parseDDMMYY(dateStr);
                const derived = eIso && xIso ? formatDuration(`${eIso}T${timePart(entryTimeStr)}:00`, `${xIso}T${timePart(timeStr)}:00`) : '-';
                const ov = durationStr.trim() ? parseFloat(durationStr) : NaN;
                const shown = !isNaN(ov) ? formatDays(ov) : derived;
                const sess = eIso ? sessionOf({ entryTimestamp: `${eIso}T${timePart(entryTimeStr)}:00` }) : null;
                const sc = sessionColor(sess, settings);
                // Swing: same instants handleSubmit saves (portfolio timezone), so the 5 pm New York close lands right.
                const holds = isSwing && entryDateStr && dateStr
                  ? overnightHolds(createTimestampFromLocal(entryDateStr, entryTimeStr, timezoneOffset), createTimestampFromLocal(dateStr, timeStr, timezoneOffset))
                  : null;
                return (
                  <div className="flex items-center flex-wrap gap-x-4 gap-y-2 pl-1">
                    <span className="text-[11px] font-data text-chrome-400 uppercase tracking-widest">
                      Duration: <span className={shown === '-' ? 'text-regret' : 'text-white font-bold'}>{shown === '-' ? (derived === '-' && eIso && xIso ? `${startLabel.toLowerCase()} after ${endLabel.toLowerCase()}!` : '—') : shown}</span>
                    </span>
                    {sess && (
                      <span className="text-[11px] font-data text-chrome-400 uppercase tracking-widest">
                        Session: <span className="px-2 py-0.5 rounded border font-bold" style={{ backgroundColor: `${sc}22`, color: sc, borderColor: `${sc}55` }}>{sess}</span>
                      </span>
                    )}
                    {holds && (
                      <span className="text-[11px] font-data text-chrome-400 uppercase tracking-widest" title="5 pm New York closes held through (05:00 MYT in US summer, 06:00 in US winter)">
                        Held: <span className={holds.overnight ? 'text-regret font-bold' : 'text-white font-bold'}>{overnightLabel(holds) || 'intraday'}</span>
                      </span>
                    )}
                    {!isSwing && <div className="flex items-center gap-2">
                      <span className="text-[10px] font-data text-chrome-500 uppercase tracking-widest">override (days)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={durationStr}
                        onChange={e => setDurationStr(e.target.value.replace(/[^\d.]/g, ''))}
                        placeholder="auto"
                        className="w-16 bg-chrome-900 border border-white/10 rounded-lg px-2 py-1 text-xs font-data text-white text-center focus:outline-none focus:border-white/30"
                      />
                    </div>}
                  </div>
                );
              })()}
    </>
  );

  const conditionsSection = (
    <div className="space-y-3" style={isSnr ? { order: 3 } : undefined}>
      <div className="flex min-h-10 items-center justify-between gap-3">
        <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Conditions</label>
        {testerList.length > 1 && (
          <button
            type="button"
            onClick={() => setArrangingConditions(previous => !previous)}
            aria-pressed={arrangingConditions}
            className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingConditions ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            {arrangingConditions ? 'Done' : 'Reorder'}
          </button>
        )}
      </div>
      {arrangingConditions ? (
        <ReorderableLabels
          items={testerList}
          onReorder={next => reorderInlineLabels('condition', next)}
          onRename={(from, to) => renameInlineLabel('condition', from, to)}
          colorFor={tester => settings?.testerColors?.[tester]}
          onColorChange={(tester, color) => updateInlineLabelColor('condition', tester, color)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {testerList.map(tester => {
            const active = formData.testers?.includes(tester);
            const color = settings?.testerColors?.[tester];
            return (
              <button
                key={tester}
                type="button"
                onClick={() => handleArrayToggle('testers', tester)}
                className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                style={pill(!!active, color)}
              >
                {tester}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={newCond}
          onChange={event => setNewCond(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCondition(); } }}
          placeholder="New condition to test…"
          className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-chrome-900 px-3 py-1.5 text-xs font-data text-white outline-none transition-colors focus:border-white/30"
        />
        <button type="button" onClick={addCondition} className="min-h-10 shrink-0 rounded-lg border border-white/5 bg-white/10 px-3 text-xs font-bold text-white transition-colors hover:bg-white/20">+ Add</button>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[100000] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-chrome-950/80 backdrop-blur-md"
        onClick={onClose}
      />

      {/* Deliberately a plain div: framer-motion's `layout` runtime measured and
          re-projected this panel after every keystroke. That is the one motion
          path present in Log Execution and absent from Settings (where the same
          fields never lost focus) — it is not needed for any intended animation. */}
      <div
        className={`relative max-h-[92vh] w-full overflow-y-auto glass rounded-2xl chrome-border p-4 sm:p-6 lg:p-8 ${previewVisible ? 'max-w-[96rem]' : 'max-w-4xl'}`}
      >

        <div className="flex items-center justify-between mb-8 border-b border-white/5 pb-4">
          <h2 className="text-2xl font-header font-bold text-gradient uppercase tracking-tight flex items-center gap-3 flex-wrap">
            {initialData ? 'Edit Execution' : 'Log Execution'}
            {isXau && <span className="text-[10px] font-data tracking-widest px-2 py-1 rounded bg-bull/20 text-bull border border-bull/30">XAUUSD · {strategy}</span>}
            {acctName && <span className="text-xs font-data tracking-wide px-2.5 py-1 rounded-lg bg-white/10 text-white border border-white/25 normal-case">→ {acctName}</span>}
          </h2>
          <button onClick={onClose} className="p-2 text-chrome-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <AnimatePresence>
          {notesExpanded && (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[140] flex items-center justify-center bg-chrome-950/80 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Edit confluence notes"
              onMouseDown={event => { if (event.currentTarget === event.target) setNotesExpanded(false); }}
            >
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.99 }}
                transition={panelTransition}
                className="w-full max-w-2xl rounded-2xl border border-white/15 bg-chrome-950 p-4 shadow-2xl sm:p-6"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-header text-lg font-semibold text-white">Confluence / Notes</h3>
                    <p className="text-xs text-chrome-500">This editor floats over the form, so the layout stays compact.</p>
                  </div>
                  <button type="button" onClick={() => setNotesExpanded(false)} className="flex h-10 w-10 items-center justify-center rounded-lg text-chrome-400 transition-colors hover:bg-white/5 hover:text-white" aria-label="Close notes editor">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <textarea
                  autoFocus
                  name="confluence"
                  value={formData.confluence}
                  onChange={handleChange}
                  rows={10}
                  placeholder="Write the confluence behind this trade…"
                  className="min-h-64 w-full resize-y rounded-xl border border-white/10 bg-chrome-900 px-4 py-3 text-white outline-none transition-colors focus:border-white/30"
                />
                <div className="mt-4 flex justify-end">
                  <button type="button" onClick={() => setNotesExpanded(false)} className="min-h-11 rounded-xl bg-white px-5 text-sm font-semibold text-black transition-colors hover:bg-chrome-300">Done</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <form className={`grid items-start gap-6 ${previewVisible ? 'lg:grid-cols-[minmax(24rem,0.95fr)_minmax(34rem,1.05fr)] xl:gap-8' : 'grid-cols-1'}`}>
          <AnimatePresence initial={false} mode="popLayout">
            {previewVisible && (
              <motion.aside
                key="trade-image-preview"
                layout
                initial={reduceMotion ? false : { opacity: 0, x: -16, filter: 'blur(3px)' }}
                animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -8, filter: 'blur(2px)' }}
                transition={panelTransition}
                className="self-start overflow-hidden rounded-2xl border border-white/10 bg-chrome-950/80 lg:sticky lg:top-0"
                aria-label="Trade image preview"
              >
                <div className="flex min-h-12 items-center justify-between gap-3 border-b border-white/10 px-3 sm:px-4">
                  <div className="flex min-w-0 items-center gap-2">
                    <ImageIcon className="h-4 w-4 shrink-0 text-bull" aria-hidden="true" />
                    <span className="truncate text-[10px] font-data uppercase tracking-widest text-chrome-300">Trade preview</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={togglePreviewPin}
                      aria-pressed={previewPinned}
                      className={`flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-[10px] font-data uppercase tracking-wider transition-colors ${previewPinned ? 'bg-bull/10 text-bull' : 'text-chrome-400 hover:bg-white/5 hover:text-white'}`}
                      title={previewPinned ? 'Unlock automatic preview' : 'Always show preview when logging'}
                    >
                      {previewPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                      <span className="hidden sm:inline">{previewPinned ? 'Locked' : 'Lock'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={closePreview}
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-chrome-400 transition-colors hover:bg-white/5 hover:text-white"
                      aria-label="Close image preview"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="relative flex min-h-72 items-center justify-center bg-black/25 p-2 sm:p-3 lg:h-[calc(92vh-12rem)]">
                  {!previewUrl && (
                    <div className="max-w-xs px-6 text-center">
                      <ImageIcon className="mx-auto mb-3 h-8 w-8 text-chrome-600" aria-hidden="true" />
                      <p className="text-sm font-medium text-chrome-300">Choose a screenshot to keep the chart beside the form.</p>
                    </div>
                  )}
                  {previewUrl && !previewUrlValid && (
                    <p className="max-w-sm px-6 text-center text-sm text-loss">This entry has no local image preview.</p>
                  )}
                  {previewUrlValid && (
                    <>
                      <img
                        key={previewUrl}
                        src={previewUrl}
                        alt={`${acctName || 'Trade'} chart preview`}
                        referrerPolicy="no-referrer"
                        onLoad={() => setPreviewState('ready')}
                        onError={() => setPreviewState('error')}
                        className={`max-h-full max-w-full object-contain ${reduceMotion ? '' : 'transition-opacity duration-200'} ${previewState === 'ready' ? 'opacity-100' : 'opacity-0'}`}
                      />
                      {previewState === 'loading' && (
                        <p className="absolute text-xs font-data uppercase tracking-widest text-chrome-500">Loading preview…</p>
                      )}
                      {previewState === 'error' && (
                        <div className="absolute max-w-sm px-6 text-center">
                          <p className="text-sm font-medium text-loss">Could not display this screenshot.</p>
                          <p className="mt-2 text-xs text-chrome-500">Choose a PNG, JPEG or WebP screenshot.</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          <div className="min-w-0 space-y-8">

          {isXau && (
            <div className="p-4 bg-white/5 border border-white/10 rounded-xl space-y-3">
              <div className="flex items-center gap-2">
                <ScanLine className="w-4 h-4 text-bull" />
                <span className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">{strategy} Screenshot Auto-Fill — free, runs in your browser</span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  disabled={!previewUrl}
                  className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-bold text-chrome-200 transition-colors hover:border-white/30 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Eye className="h-4 w-4" />
                  {previewVisible ? 'Preview shown' : 'Preview'}
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      cancelScan();
                      setFormData(previous => ({ ...previous, imageUrl: '' }));
                    }}
                    className="min-h-10 rounded-lg border border-white/15 px-3 text-xs text-chrome-200 hover:border-white/30"
                  >
                    Remove screenshot
                  </button>
                )}
              </div>
              <label
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void runScan(f); }}
                className="block border border-dashed border-white/15 rounded-lg p-2.5 text-center text-[11px] text-chrome-400 cursor-pointer hover:border-white/30 transition-colors"
              >
                Choose or drop a screenshot, or press Ctrl+V to paste a snip
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void runScan(f); e.target.value = ''; }} />
              </label>
              {scanState !== 'idle' && (
                <div className="space-y-1.5">
                  <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${scanState === 'error' ? 'bg-regret' : 'bg-win'}`}
                      style={{ width: `${scanProgress}%` }}
                    />
                  </div>
                  {scanMsg && <p className={`text-[11px] font-data ${scanState === 'error' ? 'text-regret' : 'text-chrome-400'}`}>{scanMsg}</p>}
                </div>
              )}
            </div>
          )}

          {/* Timezone — per-portfolio lock, like categories */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3 p-3 bg-white/[0.04] border border-white/10 rounded-xl">
              <span className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Log Timezone</span>
              <select
                value={String(timezoneOffset)}
                onChange={e => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v)) setTimezoneOffset(v);
                }}
                className="min-h-9 bg-chrome-900 border border-white/10 rounded-lg px-3 text-xs font-data text-white focus:outline-none focus:border-white/30"
              >
                <option value="-4">New York (UTC-4)</option>
                <option value="-5">New York EST (UTC-5)</option>
                <option value="0">UTC (UTC+0)</option>
                <option value="8">Kuala Lumpur / MYT (UTC+8)</option>
                <option disabled>──────────</option>
                {Array.from(new Set([-12,-11,-10,-9,-8,-7,-6,-5,-4,-3,-2,-1,0,1,2,3,4,5,6,7,8,9,10,11,12])).filter(off => ![-4,-5,0,8].includes(off)).map(off => (
                  <option key={`tz-${off}`} value={String(off)}>{timezoneOffsetLabel(off)}</option>
                ))}
              </select>
              <span className="text-[10px] text-chrome-500 font-data">{timezoneDisplayLabel(timezoneOffset)} • {timezoneOffsetLabel(timezoneOffset)}</span>
              {activeAccount && (
                <button
                  type="button"
                  onClick={handleTimezoneLock}
                  disabled={timezoneLockBusy}
                  aria-label={isTimezoneLocked ? `Unlock timezone default for ${activeAccount.name}` : `Lock ${timezoneDisplayLabel(timezoneOffset)} as default for ${activeAccount.name}`}
                  className="flex min-h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider text-chrome-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isTimezoneLocked ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {timezoneLockBusy ? 'Saving' : isTimezoneLocked ? 'Unlock default' : lockedTimezone != null ? 'Update default' : 'Lock selected'}
                </button>
              )}
            </div>
            {lockedTimezone != null && (
              <p className="text-[10px] text-chrome-500 font-data">
                {acctName}: {timezoneDisplayLabel(lockedTimezone)} starts selected on every new trade. You can still change it per trade.
              </p>
            )}
          </div>

          {ownLists ? (
            <>
              <div className="space-y-3">
                {isSwing && entryExitTimes}
                <div className={`grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 items-end ${isSwing ? '' : 'xl:grid-cols-5'}`}>
                  {!isSwing && <>
                  <div className="space-y-2">
                    <label className="flex items-baseline gap-1.5 text-xs text-chrome-400 font-data uppercase tracking-widest">Entry Date <span className="text-[10px] text-chrome-600 normal-case tracking-normal">(DD/MM/YY)</span></label>
                    <DateInput value={dateStr} invalid={entryVerification.date} onChange={value => { setDateStr(value); setEntryVerification(previous => ({ ...previous, date: false })); }} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Entry Time</label>
                    <TimeInput value={timeStr} invalid={entryVerification.time} onChange={value => { setTimeStr(value); setEntryVerification(previous => ({ ...previous, time: false })); }} />
                  </div>
                  </>}
                  <div className="space-y-2 sm:col-span-2 lg:col-span-1 xl:col-span-1">
                    <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{isSwing ? 'What price did' : 'Outcome'}</label>
                    {isSwing ? (
                      <div className="space-y-1.5">
                        {SWING_PATHS.map(path => {
                          const active = formData.swingPath === path.id;
                          return (
                            <button
                              key={path.id}
                              type="button"
                              onClick={() => setFormData(previous => ({ ...previous, swingPath: path.id }))}
                              aria-pressed={active}
                              className={`w-full min-h-9 rounded-lg border px-3 py-1.5 text-left text-xs font-semibold transition-colors ${active ? (path.id === 'sl' ? 'border-loss/60 bg-loss/15 text-loss' : 'border-win/60 bg-win/15 text-win') : 'border-white/10 bg-chrome-900 text-chrome-400 hover:border-white/25 hover:text-white'}`}
                            >
                              {path.label}
                            </button>
                          );
                        })}
                        {formData.swingPath === 'entry' && (
                          <label className="flex items-center gap-2 pl-1 pt-1 text-[11px] text-chrome-400">
                            <input type="checkbox" checked={!!formData.swingSlAfterEntry} onChange={e => setFormData(previous => ({ ...previous, swingSlAfterEntry: e.target.checked }))} />
                            …then went on to my original SL
                          </label>
                        )}
                      </div>
                    ) : (
                    <div className={`grid gap-2 ${isLive ? 'grid-cols-2' : 'grid-cols-2'}`}>
                      {(isLive && !isSwing ? ['Win', 'Lose', 'Break even win', 'Break even loss'] : ['Win', 'Lose']).map((outcome) => {
                        const display = outcome === 'Break even win' ? 'BEW' : outcome === 'Break even loss' ? 'BEL' : outcome;
                        const active = formData.outcome === outcome;
                        const color = settings?.outcomeColors?.[outcome as string] || (outcome === 'Break even win' ? '#065f46' : outcome === 'Break even loss' ? '#991b1b' : undefined);
                        return (
                          <button
                            key={outcome}
                            type="button"
                            onClick={() => setFormData(previous => ({ ...previous, outcome: outcome as Trade['outcome'] }))}
                            aria-pressed={active}
                            className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors ${active ? 'text-white' : 'border-white/10 bg-chrome-900 text-chrome-400 hover:border-white/25 hover:text-white'}`}
                            style={active ? capsule(color) : undefined}
                          >
                            {display}
                          </button>
                        );
                      })}
                    </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Type</label>
                    <select name="tradeType" value={formData.tradeType ?? ''} onChange={handleChange} style={capsule(typeColor)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white font-semibold">
                      <option value="" disabled>-</option>
                      <option>Long</option><option>Short</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Trend</label>
                    <select name="trend" value={formData.trend ?? ''} onChange={handleChange} style={capsule(trendColor)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white font-semibold">
                      <option value="" disabled>-</option>
                      <option>Bull</option><option>Bear</option><option>Ranging</option>
                    </select>
                  </div>
                </div>
                {isSwing ? (
                  <p className="text-[10px] text-chrome-500 font-data uppercase tracking-widest">Swing stores start → end exactly as marked (scan: red marker = start, dark crosshair = end). No candle-close shift.</p>
                ) : (entryVerification.date || entryVerification.time) ? (
                  <p className="text-[10px] text-loss font-data uppercase tracking-widest">OCR did not verify the highlighted field. Correct it, or confirm the displayed values when saving.</p>
                ) : (
                  <p className="text-[10px] text-chrome-500 font-data uppercase tracking-widest">SNR stores the exact rightmost red-marker entry time. No exit time or candle-close shift.</p>
                )}
                {calendarJumpBtn}
              </div>

                            <div className="space-y-6" data-testid="snr-form-static">
                {/* Top: Foundations + Categories */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                    {(() => {
                      if (true) {
                        return (
                      <div className="space-y-3">
                        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
                          <div>
                            <label className="text-xs text-chrome-300 font-data uppercase tracking-widest">Foundations</label>
                            <p className="mt-1 text-[10px] text-chrome-500 font-data">The market structure behind this setup.</p>
                          </div>
                          {foundationList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setArrangingFoundations(previous => !previous)}
                              aria-pressed={arrangingFoundations}
                              className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingFoundations ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                            >
                              <ListOrdered className="h-3.5 w-3.5" />
                              {arrangingFoundations ? 'Done' : 'Reorder'}
                            </button>
                          )}
                        </div>
                        {arrangingFoundations ? (
                          <ReorderableLabels
                            items={foundationList}
                            onReorder={next => reorderInlineLabels('foundation', next)}
                            onRename={(from, to) => renameInlineLabel('foundation', from, to)}
                            colorFor={foundation => settings?.foundationColors?.[foundation]}
                            onColorChange={(foundation, color) => updateInlineLabelColor('foundation', foundation, color)}
                          />
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {foundationList.map(foundation => {
                              const active = formData.foundations?.some(value => value.toLowerCase() === foundation.toLowerCase());
                              const color = settings?.foundationColors?.[foundation];
                              return (
                                <button
                                  key={foundation}
                                  type="button"
                                  onClick={() => handleArrayToggle('foundations', foundation)}
                                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                  style={pill(!!active, color)}
                                >
                                  {foundation}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            value={newFoundation}
                            onChange={event => setNewFoundation(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addFoundation(); } }}
                            placeholder="New foundation…"
                            className="min-h-10 flex-1 bg-chrome-900 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-data text-white focus:outline-none focus:border-white/30"
                          />
                          <button type="button" onClick={addFoundation} className="min-h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/5 text-white text-xs font-bold transition-colors">+ Add</button>
                        </div>
                      </div>
                        );
                      }
                      return null;
                    })()}
                  </section>
                  <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                    {(() => {
                      return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Categories</label>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {categoryList.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setArrangingCategories(previous => !previous)}
                                aria-pressed={arrangingCategories}
                                className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingCategories ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                              >
                                <ListOrdered className="h-3.5 w-3.5" />
                                {arrangingCategories ? 'Done' : 'Reorder'}
                              </button>
                            )}
                            {activeAccount && (
                              <button
                                type="button"
                                onClick={handleCategoryLock}
                                disabled={categoryLockBusy || (!selectedCategories.length && !lockedCategories.length)}
                                aria-label={sameCategoryDefault ? `Unlock category default for ${activeAccount.name}` : `Save selected categories as the default for ${activeAccount.name}`}
                                className="flex min-h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider text-chrome-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {sameCategoryDefault ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                                {categoryLockBusy ? 'Saving' : sameCategoryDefault ? 'Unlock default' : selectedCategories.length ? (lockedCategories.length ? 'Update default' : 'Lock selected') : 'Clear default'}
                              </button>
                            )}
                          </div>
                        </div>
                        {lockedCategories.length > 0 && (
                          <p className="text-[10px] text-chrome-500 font-data">
                            {acctName}: {lockedCategories.join(', ')} starts selected on every new trade. You can still change it per trade.
                          </p>
                        )}
                        {arrangingCategories ? (
                          <ReorderableLabels
                            items={categoryList}
                            onReorder={next => reorderInlineLabels('category', next)}
                            onRename={(from, to) => renameInlineLabel('category', from, to)}
                            colorFor={cat => settings?.categoryColors?.[cat]}
                            onColorChange={(cat, color) => updateInlineLabelColor('category', cat, color)}
                          />
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {categoryList.map(cat => {
                              const active = formData.categories?.some(c => c.toLowerCase() === cat.toLowerCase());
                              const color = settings?.categoryColors?.[cat];
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => handleArrayToggle('categories', cat)}
                                  className={`px-3 py-1.5 rounded-lg border text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                  style={pill(!!active, color)}
                                >
                                  {cat}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            value={newCategory}
                            onChange={e => setNewCategory(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                            placeholder="New category…"
                            className="flex-1 bg-chrome-900 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-data text-white focus:outline-none focus:border-white/30"
                          />
                          <button type="button" onClick={addCategory} className="px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/5 text-white text-xs font-bold transition-colors">+ Add</button>
                        </div>
                      </div>
                      );
                    })()}
                  </section>
                </div>
                {/* Left / Right columns */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="space-y-6">
                    {isSnr && <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Confirmation</label>
                          <p className="mt-1 text-[10px] text-chrome-500 font-data">Choose the entry confirmation for this SNR trade.</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {confirmationList.map(option => {
                            const active = formData.confirmations?.some(value => value.toLowerCase() === option.toLowerCase());
                            const color = settings?.confirmationColors?.[option];
                            return (
                              <button
                                key={option}
                                type="button"
                                onClick={() => setFormData(previous => ({ ...previous, confirmations: [option] }))}
                                aria-pressed={!!active}
                                className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                style={pill(!!active, color)}
                              >
                                {option}
                              </button>
                            );
                          })}
                        </div>
                        {confirmationList.length === 0 && (
                          <p className="text-xs text-chrome-600">Add confirmation choices in Settings.</p>
                        )}
                      </div>
                    </section>}
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{isSwing ? <>TP1 / TP2 RR <span className="text-chrome-600 normal-case tracking-normal">(50% off at TP1)</span></> : <>Max RR Reached <span className="text-chrome-600 normal-case tracking-normal">(before reversal)</span></>}</label>
                          {isSnr && (
                            <button
                              type="button"
                              onClick={handleRrLock}
                              disabled={rrLockBusy || formData.rr == null || formData.rr <= 0 || sameRrLock}
                              aria-label={sameRrLock ? `${lockedRr}R is the locked Max RR for ${acctName}` : `Lock ${formData.rr ?? ''}R as the default Max RR for ${acctName}`}
                              className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${sameRrLock ? 'border-bull/40 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-70`}
                            >
                              <Lock className="h-3.5 w-3.5" />
                              {rrLockBusy ? 'Saving' : sameRrLock ? `Locked ${lockedRr}R` : formData.rr != null && formData.rr > 0 ? `Lock ${formData.rr}R` : 'Choose RR to lock'}
                            </button>
                          )}
                        </div>
                        {isSwing ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-3">
                              {([['TP1', tp1Str, setTp1Str, 'e.g. 1.87'], ['TP2', tp2Str, setTp2Str, 'e.g. 4.77']] as const).map(([name, value, set, hint]) => (
                                <label key={name} className="flex items-center gap-2 text-[11px] font-data uppercase tracking-widest text-chrome-400">
                                  {name}
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label={`${name} RR`}
                                    value={value}
                                    onChange={e => set(e.target.value.replace(/[^\d.]/g, ''))}
                                    placeholder={hint}
                                    className="w-24 bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-sm font-data text-white normal-case tracking-normal focus:outline-none focus:border-white/30"
                                  />
                                </label>
                              ))}
                            </div>
                            {tp1 > 0 && tp1 < 1.5 && <p className="text-[10px] font-data text-regret">TP1 is under 1.5R: below your usual minimum.</p>}
                            {swingR && (
                              <p className="text-[11px] font-data text-chrome-300">
                                Stop → entry at TP1: <span className={swingR.toEntry > 0 ? 'text-win font-bold' : 'text-loss font-bold'}>{swingR.toEntry > 0 ? '+' : ''}{swingR.toEntry}R ({swingR.toEntry < 0 ? '-' : ''}${Math.abs(swingR.toEntry * fixedRisk).toFixed(2)})</span>
                                {' · '}Hold stop: <span className={swingR.holdSl > 0 ? 'text-win font-bold' : 'text-loss font-bold'}>{swingR.holdSl > 0 ? '+' : ''}{swingR.holdSl}R ({swingR.holdSl < 0 ? '-' : ''}${Math.abs(swingR.holdSl * fixedRisk).toFixed(2)})</span>
                              </p>
                            )}
                          </div>
                        ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setFormData(p => ({ ...p, rr: 0 }))}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${formData.rr === 0 ? 'bg-loss/20 border-loss/60 text-loss' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                          >
                            0
                          </button>
                          {shownRrTiers.map(t => {
                            const active = formData.rr === t;
                            return (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setFormData(p => ({ ...p, rr: t }))}
                                className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${active ? 'bg-bull/20 border-bull/60 text-bull' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                              >
                                {t}{t === shownRrTiers[shownRrTiers.length - 1] ? ' (max)' : ''}
                              </button>
                            );
                          })}
                        </div>
                        )}
                        <p className="text-[10px] font-data text-chrome-500">
                          {isSwing
                            ? 'The trade\'s P&L uses stop → entry at TP1 (your current rule); "Hold stop" is the same trade for the BE-rule test.'
                            : formData.rr == null ? (isSnr ? `Choose the observed Max RR. ${lockedRr}R is preselected on new trades.` : 'Choose the observed Max RR.') : `Max reached: ${formData.rr}R. Outcome is recorded separately.`}
                        </p>
                      </div>
                    </section>
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-3">
                        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
                          <div>
                            <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Timeframe</label>
                            {lockedTimeframe.timeframe && (
                              <p className="mt-1 text-[10px] text-chrome-500 font-data">{lockedTimeframe.timeframe}{lockedTimeframe.entryTimeframe ? ` → ${lockedTimeframe.entryTimeframe}` : ''} locked as default</p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {ownLists && (
                              <button
                                type="button"
                                onClick={handleTimeframeLock}
                                disabled={timeframeLockBusy || (!formData.timeframe && !formData.entryTimeframe)}
                                aria-label={isTimeframeLocked ? `Unlock timeframe default for ${activeAccount?.name}` : `Lock ${formData.timeframe || ''}${formData.entryTimeframe ? `→${formData.entryTimeframe}` : ''} as default`}
                                className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${isTimeframeLocked ? 'border-bull/40 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-40`}
                              >
                                {isTimeframeLocked ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                                {timeframeLockBusy ? 'Saving' : isTimeframeLocked ? 'Unlock default' : 'Lock selected'}
                              </button>
                            )}
                            {ownLists && (
                              <button
                                type="button"
                                onClick={toggleMultiTimeframe}
                                aria-pressed={isMultiTimeframe}
                                className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${isMultiTimeframe ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                              >
                                <Layers3 className="h-3.5 w-3.5" />
                                {isMultiTimeframe ? 'Use single TF' : 'Multi-TF breakdown'}
                              </button>
                            )}
                          </div>
                        </div>
                        {isMultiTimeframe ? (
                          <div className="grid gap-3 rounded-xl border border-white/10 bg-chrome-950/40 p-3 sm:grid-cols-2">
                            {([
                              { field: 'timeframe' as const, label: 'Structure TF', hint: 'Signal / overall structure' },
                              { field: 'entryTimeframe' as const, label: 'Entry TF', hint: 'Precise entry chart' }
                            ]).map(group => (
                              <div key={group.field} className="space-y-2">
                                <div>
                                  <div className="text-[10px] font-data uppercase tracking-widest text-chrome-300">{group.label}</div>
                                  <div className="text-[10px] text-chrome-600">{group.hint}</div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {shownTimeframes.map(tf => {
                                    const active = formData[group.field] === tf;
                                    return (
                                      <button
                                        key={`${group.field}-${tf}`}
                                        type="button"
                                        onClick={() => setFormData(previous => ({ ...previous, [group.field]: active ? '' : tf }))}
                                        className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-data transition-all ${active ? 'bg-white/10 border-white/30 text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                      >
                                        {tf}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : isSwing && !shownTimeframes.length ? (
                          <p className="text-xs text-chrome-600">Add Swing timeframes in Settings.</p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {shownTimeframes.map(tf => {
                              const active = formData.timeframe === tf;
                              return (
                                <button
                                  key={tf}
                                  type="button"
                                  onClick={() => setFormData(previous => ({ ...previous, timeframe: active ? undefined : tf }))}
                                  className={`px-3 py-1.5 rounded-lg border text-xs font-data transition-all ${active ? 'bg-white/10 border-white/30 text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                >
                                  {tf}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-4">
{!isLive && !isSwing && (
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <div className="relative">
                            <input type="checkbox" checked={!!formData.beTag} onChange={() => setFormData(p => ({ ...p, beTag: !p.beTag }))} className="sr-only" />
                            <div className={`w-12 h-6 rounded-full transition-colors ${formData.beTag ? 'bg-win' : 'bg-chrome-900 border border-white/10'}`}></div>
                            <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.beTag ? 'translate-x-6' : ''}`}></div>
                          </div>
                          <span className={`text-sm font-medium ${formData.beTag ? 'text-win' : 'text-chrome-400 group-hover:text-white'}`}>
                            BE Would Trigger <span className="text-chrome-500 font-normal text-xs">(analysis only · loss→$0, win→$0)</span>
                          </span>
                        </label>
                        )}
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <div className="relative">
                            <input type="checkbox" checked={!!formData.zeroFloat} onChange={() => setFormData(p => ({ ...p, zeroFloat: !p.zeroFloat }))} className="sr-only" />
                            <div className={`w-12 h-6 rounded-full transition-colors ${formData.zeroFloat ? 'bg-bull' : 'bg-chrome-900 border border-white/10'}`}></div>
                            <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.zeroFloat ? 'translate-x-6' : ''}`}></div>
                          </div>
                          <span className={`text-sm font-medium ${formData.zeroFloat ? 'text-bull' : 'text-chrome-400 group-hover:text-white'}`}>
                            0 Float <span className="text-chrome-500 font-normal text-xs">(instant entry · no wait)</span>
                          </span>
                        </label>
                      </div>
                    </section>
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-3">
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <div className="relative">
                            <input type="checkbox" name="regret" checked={formData.regret} onChange={handleChange} className="sr-only" />
                            <div className={`w-12 h-6 rounded-full transition-colors ${formData.regret ? 'bg-regret' : 'bg-chrome-900 border border-white/10'}`}></div>
                            <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.regret ? 'translate-x-6' : ''}`}></div>
                          </div>
                          <span className={`text-sm font-medium ${formData.regret ? 'text-regret' : 'text-chrome-400 group-hover:text-white'}`}>I Regret This Trade</span>
                        </label>
                        {formData.regret && (
                          <div className="space-y-3 p-4 bg-regret/10 border border-regret/20 rounded-xl">
                            <label className="text-xs text-regret font-data uppercase tracking-widest">Identify Mechanical Mistakes</label>
                            <div className="flex flex-wrap gap-2">
                              {settings?.customMistakes.map(mistake => {
                                const active = formData.mistakes?.includes(mistake);
                                return (
                                  <button
                                    key={mistake}
                                    type="button"
                                    onClick={() => handleArrayToggle('mistakes', mistake)}
                                    className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${active ? 'bg-regret border-regret text-black font-semibold' : 'border-regret/30 text-regret hover:bg-regret/20'}`}
                                  >
                                    {mistake}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                  <div className="space-y-6">
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-3">
                        <div className="flex min-h-10 items-center justify-between gap-3">
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Conditions</label>
                          {testerList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setArrangingConditions(previous => !previous)}
                              aria-pressed={arrangingConditions}
                              className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingConditions ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                            >
                              <ListOrdered className="h-3.5 w-3.5" />
                              {arrangingConditions ? 'Done' : 'Reorder'}
                            </button>
                          )}
                        </div>
                        {arrangingConditions ? (
                          <ReorderableLabels
                            items={testerList}
                            onReorder={next => reorderInlineLabels('condition', next)}
                            onRename={(from, to) => renameInlineLabel('condition', from, to)}
                            colorFor={tester => settings?.testerColors?.[tester]}
                            onColorChange={(tester, color) => updateInlineLabelColor('condition', tester, color)}
                          />
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {testerList.map(tester => {
                              const active = formData.testers?.includes(tester);
                              const color = settings?.testerColors?.[tester];
                              return (
                                <button
                                  key={tester}
                                  type="button"
                                  onClick={() => handleArrayToggle('testers', tester)}
                                  className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                  style={pill(!!active, color)}
                                >
                                  {tester}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            value={newCond}
                            onChange={event => setNewCond(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCondition(); } }}
                            placeholder="New condition to test…"
                            className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-chrome-900 px-3 py-1.5 text-xs font-data text-white outline-none transition-colors focus:border-white/30"
                          />
                          <button type="button" onClick={addCondition} className="min-h-10 shrink-0 rounded-lg border border-white/5 bg-white/10 px-3 text-xs font-bold text-white transition-colors hover:bg-white/20">+ Add</button>
                        </div>
                      </div>
                    </section>
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      {isLive ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">PNL (Live) <span className="text-chrome-600 normal-case tracking-normal">— manual</span></label>
                          <input type="text" inputMode="decimal" value={pipsUsdStr} onChange={e => setPipsUsdStr(e.target.value.replace(/[^-\d.]/g, ''))} placeholder="e.g. 12.50" className="w-28 bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-sm font-data text-white focus:outline-none focus:border-white/30" />
                          <span className="text-xs text-chrome-500 font-data">RR 1.5R fixed</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">PNL <span className="text-chrome-600 normal-case tracking-normal">— auto · ${fixedRisk} risk</span></label>
                          <div className={`min-w-24 rounded-lg border border-white/10 bg-chrome-950/60 px-3 py-2 text-center font-data text-sm font-bold ${xauComputedPnl > 0 ? 'text-win' : xauComputedPnl < 0 ? 'text-loss' : 'text-chrome-400'}`}>
                            {xauComputedPnl > 0 ? '+' : ''}{xauComputedPnl}
                          </div>
                        </div>
                      )}
                    </section>
                    <section className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                      <div className="space-y-2">
                        <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Confluence / Notes</label>
                        <button
                          type="button"
                          onClick={() => setNotesExpanded(true)}
                          className="flex min-h-11 w-full items-center rounded-xl border border-white/10 bg-chrome-900 px-4 text-left text-sm text-chrome-300 outline-none transition-colors hover:border-white/25 focus:border-white/30"
                        >
                          <span className="min-w-0 flex-1 truncate">{formData.confluence?.trim() || 'Add confluence or notes…'}</span>
                          <span className="ml-3 shrink-0 text-[10px] font-data uppercase tracking-widest text-chrome-600">Expand</span>
                        </button>
                      </div>
                    </section>
                    {customSections.map((section) => (
                      <section key={section.id} className="rounded-xl border border-white/[0.08] bg-chrome-950/20 p-4">
                        <div className="space-y-3">
                          <div>
                            <label className="text-xs text-chrome-300 font-data uppercase tracking-widest">{section.title}</label>
                            <p className="mt-1 text-[10px] text-chrome-500 font-data">Choose every option that applies.</p>
                          </div>
                          {section.options.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {section.options.map(option => {
                                const active = formData.customSections?.[section.id]?.some(value => value.toLowerCase() === option.toLowerCase());
                                return (
                                  <button
                                    key={option}
                                    type="button"
                                    onClick={() => toggleCustomSectionOption(section.id, option)}
                                    className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                    style={pill(!!active, section.colors?.[option])}
                                  >
                                    {option}
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-xs text-chrome-600">Add choices for this section in Settings.</p>
                          )}
                        </div>
                      </section>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/5 flex justify-end gap-4">
                <button type="button" onClick={onClose} className="px-6 py-3 rounded-xl font-medium text-chrome-400 hover:text-white hover:bg-white/5 transition-colors">
                  Cancel
                </button>
                <button type="button" onClick={handleSubmit} disabled={isSaving} className="px-8 py-3 rounded-xl font-medium bg-white text-black hover:bg-chrome-400 shadow-[0_0_20px_rgba(255,255,255,0.1)] flex items-center gap-2 transition-all disabled:opacity-60">
                  {initialData ? <Save className="w-5 h-5" /> : <CheckCircle className="w-5 h-5" />}
                  {isSaving ? 'Saving…' : initialData ? 'Save Changes' : 'Log Execution'}
                </button>
              </div>
            </>
          ) : (
            <>
          {isXau ? (
            <div className="space-y-2">
              {entryExitTimes}
              {calendarJumpBtn}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:gap-6 md:grid-cols-3">
              <div className="space-y-2">
                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Instrument</label>
                <div className="flex bg-chrome-900 border border-white/10 rounded-xl p-1 h-[50px]">
                  {(['US100', 'XAUUSD'] as const).map(pair => (
                    <button
                      key={pair}
                      type="button"
                      onClick={() => setFormData(p => ({ ...p, pair }))}
                      className={`flex-1 rounded-lg text-sm font-medium transition-all ${formData.pair === pair ? 'bg-white/10 text-white shadow-sm' : 'text-chrome-400 hover:text-white'}`}
                    >
                      {pair}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Date <span className="text-chrome-600 normal-case tracking-normal">(DD/MM/YY)</span></label>
                <DateInput value={dateStr} onChange={setDateStr} />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Time</label>
                <TimeInput value={timeStr} onChange={setTimeStr} />
              </div>
            </div>
          )}
          {!isXau && calendarJumpBtn}

             <div className={`grid grid-cols-1 items-start gap-6 md:grid-cols-2 ${isSnr ? 'md:gap-6' : 'md:gap-8'}`}>

               <div className={isSnr ? 'contents' : 'space-y-6'}>
                 <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" style={isSnr ? { order: 4 + customSections.length } : undefined}>
                   <div className="space-y-2">
                      <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Outcome{isXau && !isSnr && <span className="text-chrome-600 normal-case tracking-normal"> — auto</span>}</label>
                      {isXau ? (
                        isSnr ? (
                          <div className={`grid gap-2 ${isLive ? 'grid-cols-2' : 'grid-cols-2'}`}>
                            {(isLive ? ['Win', 'Lose', 'Break even win', 'Break even loss'] : ['Win', 'Lose']).map((outcome) => {
                              const active = formData.outcome === outcome;
                              const color = settings?.outcomeColors?.[outcome as string] || (outcome === 'Break even win' ? '#065f46' : outcome === 'Break even loss' ? '#991b1b' : undefined);
                              return (
                                <button
                                  key={outcome}
                                  type="button"
                                  onClick={() => setFormData(previous => ({ ...previous, outcome: outcome as Trade['outcome'] }))}
                                  aria-pressed={active}
                                  className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition-colors ${active ? 'text-white' : 'border-white/10 bg-chrome-900 text-chrome-400 hover:border-white/25 hover:text-white'}`}
                                  style={active ? capsule(color) : undefined}
                                >
                                  {outcome}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div
                            className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 font-semibold text-chrome-500 shadow-inner"
                            style={capsule(outcomeColor)}
                          >
                            {xauOutcome ?? '-'}
                          </div>
                        )
                      ) : (
                       <select
                         name="outcome"
                         value={formData.outcome ?? ''}
                         onChange={handleChange}
                         className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 appearance-none text-white shadow-inner font-semibold"
                         style={capsule(outcomeColor)}
                       >
                         <option value="" disabled>-</option>
                         {['Win', 'Lose', 'Break even', 'Break even win', 'Break even loss', 'Missed', 'Faded'].map(o => (
                           <option key={o} value={o}>{o}</option>
                         ))}
                       </select>
                     )}
                   </div>
                   {!isFaded && (
                     <>
                       <div className="space-y-2">
                         <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Type</label>
                         <select name="tradeType" value={formData.tradeType ?? ''} onChange={handleChange} style={capsule(typeColor)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white font-semibold">
                           <option value="" disabled>-</option>
                           <option>Long</option><option>Short</option>
                         </select>
                       </div>
                       <div className="space-y-2">
                         <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Trend</label>
                         <select name="trend" value={formData.trend ?? ''} onChange={handleChange} style={capsule(trendColor)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white font-semibold">
                           <option value="" disabled>-</option>
                           <option>Bull</option><option>Bear</option><option>Ranging</option>
                         </select>
                       </div>
                     </>
                   )}
                 </div>

                 {isFaded ? (
                   <div className="space-y-2">
                     <label className="text-xs text-regret font-data uppercase tracking-widest">Why did you fade this setup?</label>
                     <textarea
                        name="confluence"
                        value={formData.confluence}
                        onChange={handleChange}
                        rows={6}
                        placeholder="Explain your reasoning here..."
                        className="w-full bg-chrome-900 border border-regret/30 rounded-xl px-4 py-4 focus:outline-none focus:border-regret transition-colors resize-none text-white shadow-inner"
                     />
                   </div>
                  ) : (
                    <>
                      {isSnr && (
                        <div className="space-y-3 rounded-xl border border-bull/15 bg-bull/[0.03] p-3 sm:p-4" style={{ order: 1 }}>
                          <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
                            <div>
                              <label className="text-xs text-chrome-300 font-data uppercase tracking-widest">Foundations</label>
                              <p className="mt-1 text-[10px] text-chrome-500 font-data">The market structure behind this setup.</p>
                            </div>
                            {foundationList.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setArrangingFoundations(previous => !previous)}
                                aria-pressed={arrangingFoundations}
                                className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingFoundations ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                              >
                                <ListOrdered className="h-3.5 w-3.5" />
                                {arrangingFoundations ? 'Done' : 'Reorder'}
                              </button>
                            )}
                          </div>
                          {arrangingFoundations ? (
                            <ReorderableLabels
                              items={foundationList}
                              onReorder={next => reorderInlineLabels('foundation', next)}
                              onRename={(from, to) => renameInlineLabel('foundation', from, to)}
                              colorFor={foundation => settings?.foundationColors?.[foundation]}
                              onColorChange={(foundation, color) => updateInlineLabelColor('foundation', foundation, color)}
                            />
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {foundationList.map(foundation => {
                                const active = formData.foundations?.some(value => value.toLowerCase() === foundation.toLowerCase());
                                const color = settings?.foundationColors?.[foundation];
                                return (
                                  <button
                                    key={foundation}
                                    type="button"
                                    onClick={() => handleArrayToggle('foundations', foundation)}
                                    className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                    style={pill(!!active, color)}
                                  >
                                    {foundation}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex gap-2">
                            <input
                              value={newFoundation}
                              onChange={event => setNewFoundation(event.target.value)}
                              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addFoundation(); } }}
                              placeholder="New foundation…"
                              className="min-h-10 flex-1 bg-chrome-900 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-data text-white focus:outline-none focus:border-white/30"
                            />
                            <button type="button" onClick={addFoundation} className="min-h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/5 text-white text-xs font-bold transition-colors">+ Add</button>
                          </div>
                        </div>
                      )}

                       <div className="space-y-4" style={isSnr ? { order: 2 } : undefined}>
                         <div className="space-y-2">
                           <div className="flex flex-wrap items-center justify-between gap-2">
                             <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Categories</label>
                             <div className="flex flex-wrap items-center justify-end gap-2">
                             {categoryList.length > 1 && (
                               <button
                                 type="button"
                                 onClick={() => setArrangingCategories(previous => !previous)}
                                 aria-pressed={arrangingCategories}
                                 className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${arrangingCategories ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                               >
                                 <ListOrdered className="h-3.5 w-3.5" />
                                 {arrangingCategories ? 'Done' : 'Reorder'}
                               </button>
                             )}
                             {activeAccount && (
                               <button
                                 type="button"
                                 onClick={handleCategoryLock}
                                 disabled={categoryLockBusy || (!selectedCategories.length && !lockedCategories.length)}
                                 aria-label={sameCategoryDefault ? `Unlock category default for ${activeAccount.name}` : `Save selected categories as the default for ${activeAccount.name}`}
                                 className="flex min-h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider text-chrome-300 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                               >
                                 {sameCategoryDefault ? <LockOpen className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                                 {categoryLockBusy ? 'Saving' : sameCategoryDefault ? 'Unlock default' : selectedCategories.length ? (lockedCategories.length ? 'Update default' : 'Lock selected') : 'Clear default'}
                               </button>
                             )}
                             </div>
                           </div>
                           {lockedCategories.length > 0 && (
                             <p className="text-[10px] text-chrome-500 font-data">
                               {acctName}: {lockedCategories.join(', ')} starts selected on every new trade. You can still change it per trade.
                             </p>
                           )}
                           {arrangingCategories ? (
                             <ReorderableLabels
                                items={categoryList}
                                onReorder={next => reorderInlineLabels('category', next)}
                                onRename={(from, to) => renameInlineLabel('category', from, to)}
                                colorFor={cat => settings?.categoryColors?.[cat]}
                                onColorChange={(cat, color) => updateInlineLabelColor('category', cat, color)}
                             />
                           ) : (
                           <div className="flex flex-wrap gap-2">
                             {categoryList.map(cat => {
                               const active = formData.categories?.some(c => c.toLowerCase() === cat.toLowerCase());
                               const color = settings?.categoryColors?.[cat];
                               return (
                                 <button
                                   key={cat}
                                   type="button"
                                   onClick={() => handleArrayToggle('categories', cat)}
                                   className={`px-3 py-1.5 rounded-lg border text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                   style={pill(!!active, color)}
                                 >
                                   {cat}
                                 </button>
                               );
                             })}
                          </div>
                           )}
                          <div className="flex gap-2">
                            <input
                              value={newCategory}
                              onChange={e => setNewCategory(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(); } }}
                              placeholder="New category…"
                              className="flex-1 bg-chrome-900 border border-white/10 rounded-lg px-3 py-1.5 text-xs font-data text-white focus:outline-none focus:border-white/30"
                            />
                            <button type="button" onClick={addCategory} className="px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/5 text-white text-xs font-bold transition-colors">+ Add</button>
                          </div>
                        </div>
                        {!isXau && (
                          <div className="space-y-2">
                            <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Grade</label>
                            <select name="grade" value={formData.grade ?? ''} onChange={handleChange} style={capsule(gradeColor)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white font-semibold">
                              <option value="" disabled>-</option>
                              {settings?.customGrades.map(g => <option key={g} value={g}>{g}</option>)}
                            </select>
                          </div>
                        )}
                       </div>

                       {isSnr && conditionsSection}

                       {isSnr && customSections.map((section, sectionIndex) => (
                         <div key={section.id} className="space-y-3 rounded-xl border border-white/10 bg-chrome-950/30 p-3 sm:p-4" style={{ order: 4 + sectionIndex }}>
                           <div>
                             <label className="text-xs text-chrome-300 font-data uppercase tracking-widest">{section.title}</label>
                             <p className="mt-1 text-[10px] text-chrome-500 font-data">Choose every option that applies.</p>
                           </div>
                           {section.options.length > 0 ? (
                             <div className="flex flex-wrap gap-2">
                               {section.options.map(option => {
                                 const active = formData.customSections?.[section.id]?.some(value => value.toLowerCase() === option.toLowerCase());
                                 return (
                                   <button
                                     key={option}
                                     type="button"
                                     onClick={() => toggleCustomSectionOption(section.id, option)}
                                     className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs transition-all ${active ? 'text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                     style={pill(!!active, section.colors?.[option])}
                                   >
                                     {option}
                                   </button>
                                 );
                               })}
                             </div>
                           ) : (
                             <p className="text-xs text-chrome-600">Add choices for this section in Settings.</p>
                           )}
                         </div>
                       ))}

                       {isXau ? (
                        <>
                           <div className="space-y-2" style={isSnr ? { order: 5 + customSections.length } : undefined}>
                             <div className="flex flex-wrap items-center justify-between gap-2">
                               <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Max RR Reached <span className="text-chrome-600 normal-case tracking-normal">(before reversal)</span></label>
                               {isSnr && (
                                 <button
                                   type="button"
                                   onClick={handleRrLock}
                                   disabled={rrLockBusy || formData.rr == null || formData.rr <= 0 || sameRrLock}
                                   aria-label={sameRrLock ? `${lockedRr}R is the locked Max RR for ${acctName}` : `Lock ${formData.rr ?? ''}R as the default Max RR for ${acctName}`}
                                   className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${sameRrLock ? 'border-bull/40 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'} disabled:cursor-not-allowed disabled:opacity-70`}
                                 >
                                   <Lock className="h-3.5 w-3.5" />
                                   {rrLockBusy ? 'Saving' : sameRrLock ? `Locked ${lockedRr}R` : formData.rr != null && formData.rr > 0 ? `Lock ${formData.rr}R` : 'Choose RR to lock'}
                                 </button>
                               )}
                             </div>
                             <div className="flex flex-wrap gap-2">
                               <button
                                 type="button"
                                 onClick={() => setFormData(p => ({ ...p, rr: 0 }))}
                                 className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${formData.rr === 0 ? 'bg-loss/20 border-loss/60 text-loss' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                               >
                                 {isSnr ? '0' : '<2R'}
                               </button>
                               {shownRrTiers.map(t => {
                                 const active = isSnr ? formData.rr === t : formData.rr != null && formData.rr >= t;
                                 return (
                                   <button
                                     key={t}
                                     type="button"
                                     onClick={() => setFormData(p => ({ ...p, rr: t }))}
                                     className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${active ? (isSnr ? 'bg-bull/20 border-bull/60 text-bull' : 'bg-win/20 border-win/60 text-win') : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                   >
                                     {t}{t === shownRrTiers[shownRrTiers.length - 1] ? ' (max)' : ''}
                                   </button>
                                 );
                               })}
                             </div>
                             <p className={`text-[10px] font-data ${!isSnr && xauOutcome === 'Win' ? 'text-win' : !isSnr && xauOutcome === 'Lose' ? 'text-loss' : 'text-chrome-500'}`}>
                               {isSnr
                                 ? (formData.rr == null ? `Choose the observed Max RR. ${lockedRr}R is preselected on new trades.` : `Max reached: ${formData.rr}R. Outcome is recorded separately.`)
                                 : (formData.rr == null ? 'Win starts at 2R.' : `${xauOutcome} · ${formData.rr >= 2 ? 'reached at least 2R' : 'below the 2R target'}`)}
                             </p>
                          </div>

                          {!isSnr && formData.rr === 0 && (
                            <div className="space-y-2">
                              <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Reached RR <span className="text-chrome-600 normal-case tracking-normal">(if the loss ran up first — for target analysis)</span></label>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setFormData(p => ({ ...p, reachedRr: undefined }))}
                                  className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${formData.reachedRr == null ? 'bg-white/10 border-white/30 text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                >
                                  none
                                </button>
                                {rrTiers.map(t => {
                                  const active = formData.reachedRr != null && formData.reachedRr >= t;
                                  return (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() => setFormData(p => ({ ...p, reachedRr: t }))}
                                      className={`px-3 py-1.5 rounded-lg border text-xs font-data font-bold transition-all ${active ? 'bg-bull/20 border-bull/60 text-bull' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                    >
                                      {t}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <div className="space-y-3" style={isSnr ? { order: 6 + customSections.length } : undefined}>
                            <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
                              <div>
                                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{isMultiTimeframe ? 'Timeframe breakdown' : 'Timeframe'}</label>
                                {isMultiTimeframe && <p className="mt-1 text-[10px] text-chrome-500 font-data">Record where the setup formed and where the entry was refined.</p>}
                              </div>
                              {isSnr && (
                                <button
                                  type="button"
                                  onClick={toggleMultiTimeframe}
                                  aria-pressed={isMultiTimeframe}
                                  className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-data uppercase tracking-wider transition-colors ${isMultiTimeframe ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
                                >
                                  <Layers3 className="h-3.5 w-3.5" />
                                  {isMultiTimeframe ? 'Use single TF' : 'Multi-TF breakdown'}
                                </button>
                              )}
                            </div>
                            {isMultiTimeframe ? (
                              <div className="grid gap-3 rounded-xl border border-white/10 bg-chrome-950/40 p-3 sm:grid-cols-2">
                                {([
                                  { field: 'timeframe' as const, label: 'Structure TF', hint: 'Signal / overall structure' },
                                  { field: 'entryTimeframe' as const, label: 'Entry TF', hint: 'Precise entry chart' }
                                ]).map(group => (
                                  <div key={group.field} className="space-y-2">
                                    <div>
                                      <div className="text-[10px] font-data uppercase tracking-widest text-chrome-300">{group.label}</div>
                                      <div className="text-[10px] text-chrome-600">{group.hint}</div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      {shownTimeframes.map(tf => {
                                        const active = formData[group.field] === tf;
                                        return (
                                          <button
                                            key={`${group.field}-${tf}`}
                                            type="button"
                                            onClick={() => setFormData(previous => ({ ...previous, [group.field]: active ? '' : tf }))}
                                            className={`min-h-10 rounded-lg border px-3 py-1.5 text-xs font-data transition-all ${active ? 'bg-white/10 border-white/30 text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                          >
                                            {tf}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                {shownTimeframes.map(tf => {
                                  const active = formData.timeframe === tf;
                                  return (
                                    <button
                                      key={tf}
                                      type="button"
                                      onClick={() => setFormData(previous => ({ ...previous, timeframe: active ? undefined : tf }))}
                                      className={`px-3 py-1.5 rounded-lg border text-xs font-data transition-all ${active ? 'bg-white/10 border-white/30 text-white' : 'border-white/5 text-chrome-400 hover:border-white/10'}`}
                                    >
                                      {tf}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {isLive ? (
                            isSnr ? (
                              <div className="flex flex-wrap items-center gap-3" style={{ order: 7 + customSections.length }}>
                                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">PNL (Live) <span className="text-chrome-600 normal-case tracking-normal">— manual</span></label>
                                <input type="text" inputMode="decimal" value={pipsUsdStr} onChange={e => setPipsUsdStr(e.target.value.replace(/[^-\d.]/g, ''))} placeholder="e.g. 12.50" className="w-28 bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-sm font-data text-white focus:outline-none focus:border-white/30" />
                                <span className="text-xs text-chrome-500 font-data">RR 1.5R fixed</span>
                              </div>
                            ) : (
                              <div className="space-y-3" style={isSnr ? { order: 7 + customSections.length } : undefined}>
                                <div className="flex flex-wrap items-center gap-3">
                                  <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">PNL (Live) <span className="text-chrome-600 normal-case tracking-normal">— manual</span></label>
                                  <input type="text" inputMode="decimal" value={pipsUsdStr} onChange={e => setPipsUsdStr(e.target.value.replace(/[^-\d.]/g, ''))} placeholder="e.g. 12.50" className="w-28 bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-sm font-data text-white focus:outline-none focus:border-white/30" />
                                  <span className="text-xs text-chrome-500 font-data">RR 1.5R fixed</span>
                                </div>
                              </div>
                            )
                          ) : (
                            <div className="flex flex-wrap items-center gap-3" style={isSnr ? { order: 7 + customSections.length } : undefined}>
                              <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">PNL <span className="text-chrome-600 normal-case tracking-normal">— auto{isSnr ? ` · $${fixedRisk} risk` : ''}</span></label>
                              <div className={`min-w-24 rounded-lg border border-white/10 bg-chrome-950/60 px-3 py-2 text-center font-data text-sm font-bold ${xauComputedPnl > 0 ? 'text-win' : xauComputedPnl < 0 ? 'text-loss' : 'text-chrome-400'}`}>
                                {xauComputedPnl > 0 ? '+' : ''}{xauComputedPnl}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <label className="text-xs text-chrome-400 font-data uppercase tracking-widest pl-1">Target RR</label>
                              <input type="text" inputMode="decimal" name="rrStr" value={rrStr} onChange={e => setRrStr(e.target.value)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white" />
                            </div>
                            <div className="space-y-2">
                               <label className="text-xs text-chrome-400 font-data uppercase tracking-widest pl-1">PNL (USD)</label>
                               <input type="text" inputMode="decimal" name="pipsUsdStr" value={pipsUsdStr} onChange={e => setPipsUsdStr(e.target.value)} className="w-full bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 focus:outline-none focus:border-white/30 text-white" />
                            </div>
                          </div>

                          <div className="p-4 bg-white/5 rounded-xl border border-white/10 space-y-4">
                            <div className="flex items-center gap-2 mb-2">
                              <div className="w-1.5 h-1.5 rounded-full bg-win" />
                              <span className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Quick Calculator (Lot x Pips)</span>
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                              <div className="space-y-1">
                                <label className="text-[10px] text-chrome-500 uppercase tracking-widest font-data pl-1">Lot Size</label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={calcLots}
                                  onChange={e => setCalcLots(e.target.value)}
                                  placeholder="e.g. 1.0"
                                  className="w-full bg-chrome-950/50 border border-white/5 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-white/20"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] text-chrome-500 uppercase tracking-widest font-data pl-1">Pips</label>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={calcPips}
                                  onChange={e => setCalcPips(e.target.value)}
                                  placeholder="e.g. 50"
                                  className="w-full bg-chrome-950/50 border border-white/5 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-white/20"
                                />
                              </div>
                            </div>
                          </div>
                        </>
                      )}
                   </>
                 )}
               </div>

               <div className="space-y-6" style={isSnr ? { order: 8 + customSections.length } : undefined}>
                 {!isSnr && conditionsSection}

                 <div className="space-y-2">
                    <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">Confluence / Notes</label>
                    <button
                      type="button"
                      onClick={() => setNotesExpanded(true)}
                      className="flex min-h-11 w-full items-center rounded-xl border border-white/10 bg-chrome-900 px-4 text-left text-sm text-chrome-300 outline-none transition-colors hover:border-white/25 focus:border-white/30"
                    >
                      <span className="min-w-0 flex-1 truncate">{formData.confluence?.trim() || 'Add confluence or notes…'}</span>
                      <span className="ml-3 shrink-0 text-[10px] font-data uppercase tracking-widest text-chrome-600">Expand</span>
                    </button>
                 </div>

                  <div className="pt-4 border-t border-white/5 space-y-4">
                    <label className="flex items-center gap-3 cursor-pointer group">
                      <div className="relative">
                        <input type="checkbox" checked={!!formData.beTag} onChange={() => setFormData(p => ({ ...p, beTag: !p.beTag }))} className="sr-only" />
                        <div className={`w-12 h-6 rounded-full transition-colors ${formData.beTag ? 'bg-win' : 'bg-chrome-900 border border-white/10'}`}></div>
                        <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.beTag ? 'translate-x-6' : ''}`}></div>
                      </div>
                      <span className={`text-sm font-medium ${formData.beTag ? 'text-win' : 'text-chrome-400 group-hover:text-white'}`}>
                        BE Would Trigger <span className="text-chrome-500 font-normal text-xs">(analysis only · loss→$0, win→$0)</span>
                      </span>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer group">
                      <div className="relative">
                        <input type="checkbox" checked={!!formData.zeroFloat} onChange={() => setFormData(p => ({ ...p, zeroFloat: !p.zeroFloat }))} className="sr-only" />
                        <div className={`w-12 h-6 rounded-full transition-colors ${formData.zeroFloat ? 'bg-bull' : 'bg-chrome-900 border border-white/10'}`}></div>
                        <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.zeroFloat ? 'translate-x-6' : ''}`}></div>
                      </div>
                      <span className={`text-sm font-medium ${formData.zeroFloat ? 'text-bull' : 'text-chrome-400 group-hover:text-white'}`}>
                        0 Float <span className="text-chrome-500 font-normal text-xs">(instant entry · no wait)</span>
                      </span>
                    </label>

                    <label className="flex items-center gap-3 cursor-pointer group">
                      <div className="relative">
                        <input type="checkbox" name="regret" checked={formData.regret} onChange={handleChange} className="sr-only" />
                        <div className={`w-12 h-6 rounded-full transition-colors ${formData.regret ? 'bg-regret' : 'bg-chrome-900 border border-white/10'}`}></div>
                        <div className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${formData.regret ? 'translate-x-6' : ''}`}></div>
                      </div>
                      <span className={`text-sm font-medium ${formData.regret ? 'text-regret' : 'text-chrome-400 group-hover:text-white'}`}>I Regret This Trade</span>
                    </label>

                   {formData.regret && (
                     <div className="space-y-3 p-4 bg-regret/10 border border-regret/20 rounded-xl">
                       <label className="text-xs text-regret font-data uppercase tracking-widest">Identify Mechanical Mistakes</label>
                       <div className="flex flex-wrap gap-2">
                         {settings?.customMistakes.map(mistake => {
                           const active = formData.mistakes?.includes(mistake);
                           return (
                             <button
                               key={mistake}
                               type="button"
                               onClick={() => handleArrayToggle('mistakes', mistake)}
                               className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${active ? 'bg-regret border-regret text-black font-semibold' : 'border-regret/30 text-regret hover:bg-regret/20'}`}
                             >
                               {mistake}
                             </button>
                           );
                         })}
                       </div>
                     </div>
                   )}
                 </div>

               </div>
             </div>


          <div className="pt-6 border-t border-white/5 flex justify-end gap-4">
            <button type="button" onClick={onClose} className="px-6 py-3 rounded-xl font-medium text-chrome-400 hover:text-white hover:bg-white/5 transition-colors">
              Cancel
            </button>
            <button type="button" onClick={handleSubmit} className="px-8 py-3 rounded-xl font-medium bg-white text-black hover:bg-chrome-400 shadow-[0_0_20px_rgba(255,255,255,0.1)] flex items-center gap-2 transition-all">
              {initialData ? <Save className="w-5 h-5" /> : <CheckCircle className="w-5 h-5" />}
              {initialData ? 'Save Changes' : 'Log Execution'}
            </button>
          </div>


            </>
          )}
          </div>
        </form>
      </div>
    </div>
  );
}
