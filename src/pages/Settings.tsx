import { useState, useMemo } from 'react';
import { useTradeContext } from '../context/TradeContext';
import { Settings as SettingsIcon, Download, Plus, X, Copy, Trash2, ListOrdered } from 'lucide-react';
import type { TradeSection, UserSettings } from '../types';
import type { RenamableLabelField } from '../lib/tradeDefaults';
import { DEFAULT_SNR_RR_TIERS, lockedRrForAccount, normalizeRrTiers, removeCustomSectionEverywhere, removeCustomSectionOptionEverywhere, renameCustomSectionOptionEverywhere, setPortfolioLockedRr } from '../lib/tradeDefaults';
import { ReorderableLabels } from '../components/ReorderableLabels';
import { TIMEZONE_OPTIONS, accountTimezoneOffset, timezoneOffsetLabel } from '../lib/timezone';

const ArrayManager = ({ 
  title, 
  field, 
  value, 
  setter, 
  placeholder, 
  settings, 
  updateSettings, 
  renameLabel,
  handleArrayAdd, 
  handleArrayRemove,
  colorField,
  reorderable = false
}: { 
  title: string, 
  field: keyof UserSettings, 
  value: string, 
  setter: any, 
  placeholder: string,
  settings: UserSettings,
  updateSettings: (s: Partial<UserSettings>) => Promise<void>,
  renameLabel: (field: RenamableLabelField, from: string, to: string) => Promise<void>,
  handleArrayAdd: (field: keyof UserSettings, value: string, setter: any) => Promise<void>,
  handleArrayRemove: (field: keyof UserSettings, value: string) => Promise<void>,
  colorField?: 'categoryColors' | 'testerColors' | 'foundationColors' | 'gradeColors',
  reorderable?: boolean
}) => {
  const [arranging, setArranging] = useState(false);
  const items = ((settings[field] as string[]) || []);

  return (
  <div className="space-y-3">
    <div className="flex min-h-10 items-center justify-between gap-3 pl-1">
      <label className="text-xs text-chrome-400 font-data uppercase tracking-widest">{title}</label>
      {reorderable && items.length > 1 && (
        <button
          type="button"
          onClick={() => setArranging(previous => !previous)}
          aria-pressed={arranging}
          className={`flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-[10px] font-data uppercase tracking-wider transition-colors ${arranging ? 'border-bull/50 bg-bull/10 text-bull' : 'border-white/10 bg-white/5 text-chrome-300 hover:border-white/25 hover:text-white'}`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
          {arranging ? 'Done' : 'Reorder'}
        </button>
      )}
    </div>
    <div className="flex gap-2">
      <input 
        type="text" 
        value={value}
        onChange={(e) => setter(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleArrayAdd(field, value, setter)}
        placeholder={placeholder}
        className="flex-1 bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 text-white font-body focus:outline-none focus:border-white/30 transition-colors text-sm shadow-inner"
      />
      <button onClick={() => handleArrayAdd(field, value, setter)} className="px-4 bg-white/10 hover:bg-white/20 transition-colors rounded-xl flex items-center justify-center border border-white/5">
        <Plus className="w-5 h-5 text-white" />
      </button>
    </div>
    <div className="mt-3 min-h-[80px] rounded-xl border border-white/5 bg-chrome-900/50 p-4">
      {arranging ? (
        <ReorderableLabels
          items={items}
          onReorder={next => updateSettings({ [field]: next })}
          onRename={(from, to) => renameLabel(field as RenamableLabelField, from, to)}
          colorFor={colorField ? item => settings[colorField]?.[item] : undefined}
          onColorChange={colorField ? (item, color) => updateSettings({ [colorField]: { ...settings[colorField], [item]: color } }) : undefined}
          onDelete={item => handleArrayRemove(field, item)}
        />
      ) : (
      <div className="flex flex-wrap gap-2 content-start">
      {items.map(item => (
        <div key={item} className="group relative flex items-center gap-2 bg-chrome-950 border border-white/10 px-3 py-1.5 rounded-lg shadow-sm">
          {colorField && (
            <input 
              type="color" 
              value={settings[colorField]?.[item] || '#94a3b8'} 
              onChange={(e) => updateSettings({ 
                [colorField]: { ...settings[colorField], [item]: e.target.value } 
              })}
              className="w-4 h-4 rounded-full bg-transparent border-none cursor-pointer p-0 overflow-hidden"
              title="Change Label Color"
            />
          )}
          <span className="text-xs font-data text-chrome-400" style={{ color: colorField ? settings[colorField]?.[item] : undefined }}>{item}</span>
          <button onClick={() => handleArrayRemove(field, item)} className="text-chrome-400 hover:text-loss transition-colors">
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}
      </div>
      )}
    </div>
  </div>
  );
};

// SNR Max RR choices editor (Swing types its RR per trade, so it has no list).
const RrChoices = ({ kind, fallback, settings, updateSettings }: {
  kind: 'SNR',
  fallback: number[],
  settings: UserSettings,
  updateSettings: (s: Partial<UserSettings>) => Promise<void>
}) => {
  const field = 'snrRrTiers';
  const [draft, setDraft] = useState('');
  const current = settings[field] ?? fallback;
  const add = async () => {
    const value = parseFloat(draft);
    if (!Number.isFinite(value) || value <= 0) { alert('RR must be greater than 0.'); return; }
    await updateSettings({ [field]: normalizeRrTiers([...current, value]) });
    setDraft('');
  };
  const remove = (value: number) => updateSettings({ [field]: current.filter(item => item !== value) });
  return (
              <div className="space-y-3">
                <label className="text-xs text-chrome-400 font-data uppercase tracking-widest pl-1">{kind} Max RR Choices</label>
                <p className="text-[10px] text-chrome-500 font-data">Add any positive RR. A portfolio's lock only preselects Max RR; Outcome is recorded separately.</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                    placeholder="e.g. 1.25"
                    className="flex-1 bg-chrome-900 border border-white/10 rounded-xl px-4 py-3 text-white font-body focus:outline-none focus:border-white/30 transition-colors text-sm shadow-inner"
                  />
                  <button type="button" onClick={add} className="px-4 bg-white/10 hover:bg-white/20 transition-colors rounded-xl flex items-center justify-center border border-white/5" aria-label={`Add ${kind} RR choice`}>
                    <Plus className="w-5 h-5 text-white" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 p-4 bg-chrome-900/50 rounded-xl border border-white/5 min-h-[80px] content-start">
                  {current.map(value => (
                    <div key={value} className="flex items-center gap-2 bg-chrome-950 border border-white/10 px-3 py-1.5 rounded-lg shadow-sm">
                      <span className="text-xs font-data text-chrome-300">{value}R</span>
                      <button type="button" onClick={() => remove(value)} className="text-chrome-400 hover:text-loss transition-colors" aria-label={`Remove ${value}R`}>
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
  );
};

export default function Settings() {
  const { settings, updateSettings, renameLabel, deleteLabel, trades, allTrades, bulkUpdateTrades, duplicateAccount, deleteAccount, isLoading } = useTradeContext();

  const handleDeleteAccount = async (id: string, name: string) => {
    if ((settings?.accounts.length || 0) <= 1) { alert('You need at least one portfolio.'); return; }
    const count = (allTrades || []).filter(t => t.accountId === id).length;
    if (!window.confirm(`Delete portfolio "${name}" and its ${count} trade(s) permanently? This cannot be undone.`)) return;
    await deleteAccount(id);
    alert(`Deleted "${name}".`);
  };

  const handleDuplicate = async (id: string, name: string) => {
    const n = window.prompt('Name for the copy (the tighter-SL rerun):', `${name} (Tight SL)`);
    if (!n || !n.trim()) return;
    const count = (allTrades || []).filter(t => t.accountId === id).length;
    if (!window.confirm(`Copy "${name}" into a new portfolio "${n.trim()}" with all ${count} trade(s)?\n\nEverything (category, conditions, timeframe, grade, dates) carries over — you'll only re-scan each trade to update the RR. Your original stays untouched.`)) return;
    const copied = await duplicateAccount(id, n.trim());
    alert(`Created "${n.trim()}" with ${copied} trade(s) copied, and switched you to it.\n\nNow open each trade and re-scan the new screenshot to update its RR.`);
  };

  // Local states for custom array editing
  const [newCat, setNewCat] = useState('');
  const [newGrade, setNewGrade] = useState('');
  const [newTester, setNewTester] = useState('');
  const [newMistake, setNewMistake] = useState('');
  const [newXauCat, setNewXauCat] = useState('');
  const [newXauTester, setNewXauTester] = useState('');
  const [newSnrCat, setNewSnrCat] = useState('');
  const [newSnrTester, setNewSnrTester] = useState('');
  const [newSnrFoundation, setNewSnrFoundation] = useState('');
  const [newSnrTimeframe, setNewSnrTimeframe] = useState('');
  const [newSwingCat, setNewSwingCat] = useState('');
  const [newSwingTester, setNewSwingTester] = useState('');
  const [newSwingFoundation, setNewSwingFoundation] = useState('');
  const [newSwingTimeframe, setNewSwingTimeframe] = useState('');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionOptions, setNewSectionOptions] = useState<Record<string, string>>({});

  // These hooks must run before the loading return below ("Rendered more hooks" crash, fixed 2026-11-26).
  // Restores pre-flip trades (logged while the lock was UTC-4) to -4 after a lock
  // change to +8 dragged them along. Split is positional, NOT by date: the newest N
  // trades stay +8, everything older is restored (a flip-day date cutoff can't work —
  // A date range can include trades logged in different timezones. Preview-first: verify
  // the split (counts + boundary trades), then apply. Restored trades get tzLocked so
  // the auto-fix never moves them again.
  const [repairAccountId, setRepairAccountId] = useState('');
  const [repairKeepN, setRepairKeepN] = useState('20');
  const [repairBusy, setRepairBusy] = useState(false);
  const [repairMsg, setRepairMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const effRepairAccount = repairAccountId || settings?.activeAccountId || '';
  const repairPreview = useMemo(() => {
    if (!effRepairAccount) return null;
    const keep = Math.max(0, parseInt(repairKeepN, 10) || 0);
    const scoped = (allTrades || []).filter(t => t.accountId === effRepairAccount);
    // Newest first by entry instant (same order as the Executions list).
    const byNewest = [...scoped].sort((a, b) => {
      const ta = a.entryTimestamp || a.timestamp || '';
      const tb = b.entryTimestamp || b.timestamp || '';
      return tb < ta ? -1 : tb > ta ? 1 : 0;
    });
    const keepSet = new Set(byNewest.slice(0, keep).map(t => t.id));
    const toRestore = byNewest.filter(t => !keepSet.has(t.id) && !((t as any).tzLocked === true && (t as any).timezoneOffset === -4));
    const already = byNewest.length - keepSet.size - toRestore.length;
    return {
      scoped: scoped.length, keep: keepSet.size, restore: toRestore.length,
      toRestore, already,
      newestKept: byNewest[0] ?? null,
      oldestKept: byNewest[keepSet.size - 1] ?? null,
      firstRestored: toRestore[0] ?? null
    };
  }, [allTrades, effRepairAccount, repairKeepN]);

  if (isLoading || !settings) return <div className="animate-pulse text-chrome-400 text-center mt-20 font-data">Loading configuration...</div>;

  const handleArrayAdd = async (field: keyof UserSettings, value: string, setter: any) => {
    if (!value.trim()) return;
    const current = (settings[field] as string[]) || [];
    if (current.includes(value.trim())) return;
    
    await updateSettings({ [field]: [...current, value.trim()] });
    setter('');
  };

  const handleArrayRemove = async (field: keyof UserSettings, value: string) => {
    const current = (settings[field] as string[]) || [];
    const renamableFields: RenamableLabelField[] = ['customCategories', 'customTesters', 'xauCategories', 'xauTesters', 'snrCategories', 'snrTesters', 'snrFoundations', 'swingCategories', 'swingTesters', 'swingFoundations'];
    if (renamableFields.includes(field as RenamableLabelField)) {
      if (!window.confirm(`Delete “${value}”? This also removes it from every matching historical execution.`)) return;
      await deleteLabel(field as RenamableLabelField, value);
      return;
    }
    await updateSettings({ [field]: current.filter(v => v !== value) });
  };

  const handleAccountRename = async (id: string, newName: string) => {
     if (!newName.trim() || !settings) return;
     const updated = settings.accounts.map(a => a.id === id ? { ...a, name: newName.trim() } : a);
     await updateSettings({ accounts: updated });
  };

  const handleAccountTypeChange = async (id: string, newType: string) => {
     if (!settings) return;
     const updated = settings.accounts.map(a => a.id === id ? { ...a, type: newType as any } : a);
     await updateSettings({ accounts: updated });
  };

  const handleAccountBalanceChange = async (id: string, balanceStr: string) => {
     if (!settings) return;
     const val = parseFloat(balanceStr) || 0;
     const updated = settings.accounts.map(a => a.id === id ? { ...a, startingBalance: val } : a);
     await updateSettings({ accounts: updated });
  };

  const handleAccountInstrumentChange = async (id: string, instrument: string) => {
     if (!settings) return;
     const updated = settings.accounts.map(a => a.id === id ? { ...a, instrument: instrument as 'US100' | 'XAUUSD' } : a);
     await updateSettings({ accounts: updated });
  };

  const handleAccountRiskChange = async (id: string, riskStr: string) => {
     const risk = parseFloat(riskStr);
     if (!Number.isFinite(risk) || risk <= 0) { alert('Fixed risk must be greater than $0.'); return; }
     const updated = settings.accounts.map(a => a.id === id ? { ...a, riskPerTrade: risk } : a);
     await updateSettings({ accounts: updated });
  };

  const handleAccountLockedRrChange = async (id: string, rrStr: string) => {
     const lockedRr = parseFloat(rrStr);
     if (!Number.isFinite(lockedRr) || lockedRr <= 0) { alert('Locked Max RR must be greater than 0.'); return; }
     await updateSettings({ accounts: setPortfolioLockedRr(settings.accounts, id, lockedRr) });
  };

  const handleAccountTimezoneChange = async (id: string, offsetStr: string) => {
     const offset = parseFloat(offsetStr);
     if (!Number.isFinite(offset) || offset < -12 || offset > 14) { alert('Timezone offset must be between -12 and +14.'); return; }
     const updated = settings.accounts.map(a => a.id === id ? { ...a, timezoneOffset: offset } : a);
     await updateSettings({ accounts: updated });
  };

  const updateSections = (sections: TradeSection[]) => updateSettings({ snrCustomSections: sections });

  const handleSectionAdd = async () => {
    const title = newSectionTitle.trim();
    const sections = settings.snrCustomSections ?? [];
    if (!title) return;
    if (sections.some(section => section.title.toLowerCase() === title.toLowerCase())) {
      alert(`A section called “${title}” already exists.`); return;
    }
    await updateSections([...sections, { id: `snr-section-${Date.now().toString(36)}`, title, options: [], colors: {} }]);
    setNewSectionTitle('');
  };

  const handleSectionOrder = async (titles: string[]) => {
    const sections = settings.snrCustomSections ?? [];
    const byTitle = new Map(sections.map(section => [section.title, section]));
    await updateSections(titles.map(title => byTitle.get(title)).filter((section): section is TradeSection => !!section));
  };

  const handleSectionRename = async (from: string, to: string) => {
    const title = to.trim();
    const sections = settings.snrCustomSections ?? [];
    if (!title) throw new Error('Section names cannot be empty.');
    if (sections.some(section => section.title !== from && section.title.toLowerCase() === title.toLowerCase())) {
      throw new Error(`A section called “${title}” already exists.`);
    }
    await updateSections(sections.map(section => section.title === from ? { ...section, title } : section));
  };

  const handleSectionDelete = async (title: string) => {
    const section = (settings.snrCustomSections ?? []).find(item => item.title === title);
    if (!section) return;
    if (!window.confirm(`Delete the “${section.title}” section? Its selections will also be removed from every SNR execution.`)) return;
    const removed = removeCustomSectionEverywhere(settings, allTrades, section.id);
    if (removed.trades.length) await bulkUpdateTrades(removed.trades);
    await updateSections(removed.sections);
  };

  const handleSectionOptionAdd = async (sectionId: string) => {
    const value = (newSectionOptions[sectionId] ?? '').trim();
    const sections = settings.snrCustomSections ?? [];
    const section = sections.find(item => item.id === sectionId);
    if (!section || !value) return;
    if (section.options.some(option => option.toLowerCase() === value.toLowerCase())) return;
    await updateSections(sections.map(item => item.id === sectionId ? { ...item, options: [...item.options, value] } : item));
    setNewSectionOptions(previous => ({ ...previous, [sectionId]: '' }));
  };

  const handleSectionOptionOrder = (sectionId: string, options: string[]) =>
    updateSections((settings.snrCustomSections ?? []).map(section => section.id === sectionId ? { ...section, options } : section));

  const handleSectionOptionRename = async (sectionId: string, from: string, to: string) => {
    const renamed = renameCustomSectionOptionEverywhere(settings, allTrades, sectionId, from, to);
    if (renamed.trades.length) await bulkUpdateTrades(renamed.trades);
    await updateSections(renamed.sections);
  };

  const handleSectionOptionDelete = async (sectionId: string, value: string) => {
    if (!window.confirm(`Delete “${value}”? This also removes it from every matching historical SNR execution.`)) return;
    const removed = removeCustomSectionOptionEverywhere(settings, allTrades, sectionId, value);
    if (removed.trades.length) await bulkUpdateTrades(removed.trades);
    await updateSections(removed.sections);
  };

  const handleSectionOptionColor = (sectionId: string, value: string, color: string) =>
    updateSections((settings.snrCustomSections ?? []).map(section => section.id === sectionId
      ? { ...section, colors: { ...(section.colors ?? {}), [value]: color } }
      : section));

  // --- Timezone split repair ---------------------------------------------------

  const handleRepairApply = async () => {
    if (!repairPreview || !repairPreview.toRestore.length || repairBusy) return;
    if (!window.confirm(`Restore ${repairPreview.toRestore.length} trade(s) to UTC-4 (+12h shift, locked)? Newest ${repairPreview.keep} stay UTC+8.`)) return;
    setRepairBusy(true); setRepairMsg(null);
    try {
      const updates = repairPreview.toRestore.map(t => {
        const u: any = { ...t };
        const sh = (iso: any) => iso ? new Date(new Date(iso).getTime() + 12 * 3600000).toISOString() : iso;
        u.timestamp = sh(u.timestamp);
        if (u.entryTimestamp) u.entryTimestamp = sh(u.entryTimestamp);
        u.timezoneOffset = -4;
        u.tzLocked = true;
        return u;
      });
      await bulkUpdateTrades(updates);
      setRepairMsg({ ok: true, text: `Restored ${updates.length} trade(s) to UTC-4 and locked them.` });
    } catch (e: any) {
      setRepairMsg({ ok: false, text: 'Restore failed: ' + (e?.message || e) });
    } finally { setRepairBusy(false); }
  };

  const exportCSV = () => {
    if (!trades.length) return alert('No trades to export.');

    const customSections = settings.snrCustomSections ?? [];
    const headers = ['ID', 'Date', 'Timeframe', 'Entry Timeframe', 'Pair', 'Type', 'Trend', 'Outcome', 'Foundations', ...customSections.map(section => section.title), 'Category', 'Grade', 'RR', 'PNL (USD)', 'BE Tag', 'Zero Float', 'Starred', 'Regret', 'Duration Override', 'Timezone', 'Testers', 'Mistakes', 'Notes', 'Image URL'];
    const esc = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const escList = (values: string[] | undefined) => esc((values || []).join('; ').replace(/"/g, '""'));
    
    const csvContent = [
      headers.join(','),
      ...trades.map(t => [
        t.id,
        new Date(t.timestamp).toISOString(),
        t.timeframe || '',
        t.entryTimeframe || '',
        t.pair,
        t.tradeType,
        t.trend,
        t.outcome,
        escList(t.foundations),
        ...customSections.map(section => escList(t.customSections?.[section.id])),
        escList(t.categories),
        t.grade,
        String(t.rr ?? ''),
        String(t.pipsUsd ?? ''),
        t.beTag ? 'Yes' : 'No',
        t.zeroFloat ? 'Yes' : 'No',
        t.starred ? 'Yes' : 'No',
        t.regret ? 'Yes' : 'No',
        t.durationOverride != null ? String(t.durationOverride) : '',
        timezoneOffsetLabel(typeof (t as any).timezoneOffset === 'number' ? (t as any).timezoneOffset : 8),
        escList(t.testers),
        escList(t.mistakes),
        esc((t.confluence || '').replace(/\r?\n/g, '\\n')),
        t.imageUrl || ''
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tradelog_export_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-4">
          <div className="p-3 glass border border-white/10 rounded-xl shrink-0">
            <SettingsIcon className="w-6 h-6 text-chrome-400" />
          </div>
          <div>
            <h2 className="text-2xl font-header font-bold text-gradient tracking-tight uppercase">Settings & Config</h2>
            <p className="text-xs text-chrome-400 font-data tracking-widest mt-1">These settings apply across this browser’s local journal.</p>
          </div>
        </div>

        <button onClick={exportCSV} disabled={!trades.length} title={!trades.length ? 'No trades to export' : 'Download CSV'} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-white text-chrome-950 hover:bg-chrome-400 transition-all font-header tracking-wide shadow-[0_0_20px_rgba(255,255,255,0.1)] disabled:opacity-40 disabled:cursor-not-allowed">
          <Download className="w-4 h-4" /> Export CSV Data
        </button>
      </div>

      <div className="glass p-6 sm:p-8 rounded-2xl chrome-border space-y-8">
        
        <div className="space-y-2 border-b border-white/5 pb-8">
          <h3 className="font-header text-lg font-semibold text-white">Local storage</h3>
          <p className="text-xs text-chrome-400">This journal belongs to this browser profile and address. Export your trades before clearing site data.</p>
        </div>

        {/* Risk Management Settings */}
        <div className="space-y-6 border-b border-white/5 pb-8">
          <h3 className="font-header text-lg font-semibold flex items-center gap-2 text-white">
            Risk & Math Protocols
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-3">
              <label className="text-xs text-chrome-400 font-data uppercase tracking-widest pl-1">Base Risk Per Trade (USD)</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-chrome-400 font-data">$</span>
                <input 
                  type="number" 
                  value={settings.riskPerTrade}
                  onChange={(e) => updateSettings({ riskPerTrade: parseFloat(e.target.value) || 50 })}
                  className="w-full bg-chrome-900 border border-white/10 rounded-xl pl-8 pr-4 py-3 text-white font-data focus:outline-none focus:border-white/30 transition-colors shadow-inner"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Portfolio Management */}
        <div className="space-y-6 border-b border-white/5 pb-8">
           <h3 className="font-header text-lg font-semibold flex items-center gap-2 text-white">Portfolio Management</h3>
           <div className="bg-chrome-900/50 border border-white/5 rounded-xl overflow-hidden shadow-inner">
             {settings.accounts.map(acc => (
               <div key={acc.id} className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-4 p-4 border-b border-white/5 last:border-0 hover:bg-white/5 transition-colors">
                 <div className="flex flex-col gap-1 w-full sm:min-w-[220px] sm:flex-1">
                   <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Portfolio Name</label>
                   <input 
                     type="text" 
                     defaultValue={acc.name} 
                     onBlur={e => handleAccountRename(acc.id, e.target.value)}
                     className="w-full bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-data focus:outline-none focus:border-white/30"
                   />
                 </div>
                 <div className="flex flex-col gap-1 w-full sm:w-auto">
                   <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Starting Balance</label>
                   <input 
                     type="number" 
                     defaultValue={acc.startingBalance || 0}
                     onBlur={e => handleAccountBalanceChange(acc.id, e.target.value)}
                     className="w-full sm:w-32 bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-data focus:outline-none focus:border-white/30"
                   />
                 </div>
                 <div className="flex flex-col gap-1 w-full sm:w-auto">
                   <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Account Type</label>
                   <select
                     value={acc.type}
                     onChange={e => handleAccountTypeChange(acc.id, e.target.value)}
                     className="w-full sm:w-40 bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-data focus:outline-none focus:border-white/30"
                   >
                     <option value="Live">Live</option>
                     <option value="Demo">Demo</option>
                     <option value="Challenge">Challenge</option>
                   </select>
                 </div>
                 {acc.instrument === 'XAUUSD' && (
                   <div className="flex flex-col gap-1 w-full sm:w-28">
                     <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Strategy</label>
                     <div className="min-h-10 flex items-center rounded-lg border border-white/10 bg-chrome-950 px-3 text-sm font-data font-bold text-white">
                       {acc.strategy ?? 'MACD'}
                     </div>
                   </div>
                 )}
                  {acc.instrument === 'XAUUSD' && (acc.strategy === 'SNR' || acc.strategy === 'Swing') && (
                    <>
                      <label className="flex flex-col gap-1 w-full sm:w-32 text-[10px] text-chrome-400 uppercase tracking-widest font-data">
                        Fixed Risk (USD)
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          defaultValue={acc.riskPerTrade ?? settings.riskPerTrade}
                          onBlur={e => handleAccountRiskChange(acc.id, e.target.value)}
                          className="min-h-10 w-full bg-chrome-950 border border-white/10 rounded-lg px-3 text-sm text-white font-data focus:outline-none focus:border-white/30"
                        />
                      </label>
                      {acc.strategy === 'SNR' && <label className="flex flex-col gap-1 w-full sm:w-32 text-[10px] text-chrome-400 uppercase tracking-widest font-data">
                         Locked Max RR
                        <input
                          key={`${acc.id}-${lockedRrForAccount(acc)}`}
                          type="number"
                          min="0.01"
                          step="0.01"
                          defaultValue={lockedRrForAccount(acc)}
                          onBlur={e => handleAccountLockedRrChange(acc.id, e.target.value)}
                          className="min-h-10 w-full bg-chrome-950 border border-white/10 rounded-lg px-3 text-sm text-white font-data focus:outline-none focus:border-white/30"
                        />
                      </label>}
                    </>
                  )}
                  <div className="flex flex-col gap-1 w-full sm:w-auto">
                    <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Instrument</label>
                    <select
                      value={acc.instrument || 'US100'}
                      onChange={e => handleAccountInstrumentChange(acc.id, e.target.value)}
                      className="w-full sm:w-32 bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-data focus:outline-none focus:border-white/30"
                    >
                      <option value="US100">US100</option>
                      <option value="XAUUSD">XAUUSD</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1 w-full sm:w-auto">
                    <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Log Timezone</label>
                    <select
                      value={String(accountTimezoneOffset(acc))}
                      onChange={e => handleAccountTimezoneChange(acc.id, e.target.value)}
                      className="w-full sm:w-44 bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-white font-data focus:outline-none focus:border-white/30"
                      title="Timezone used when you type the entry date/time. Locked per portfolio."
                    >
                      <option value="-4">New York (UTC-4)</option>
                      <option value="-5">New York EST (UTC-5)</option>
                      <option value="0">UTC (UTC+0)</option>
                      <option value="8">Kuala Lumpur / MYT (UTC+8)</option>
                      <option disabled>──────────</option>
                      {Array.from(new Set(TIMEZONE_OPTIONS.map(o => o.offset))).filter(off => ![-4,-5,0,8].includes(off)).sort((a,b)=>a-b).map(off => (
                        <option key={`tz-${off}`} value={String(off)}>{timezoneOffsetLabel(off)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1 w-full sm:w-auto">
                    <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data sm:opacity-0">Actions</label>
                   <div className="flex gap-2">
                     <button
                       onClick={() => handleDuplicate(acc.id, acc.name)}
                       title="Duplicate this portfolio (for a tighter-SL rerun)"
                       className="flex items-center justify-center gap-2 bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-chrome-300 hover:text-white hover:border-white/30 hover:bg-white/5 font-data transition-colors"
                     >
                       <Copy className="w-4 h-4" /> Duplicate
                     </button>
                     <button
                       onClick={() => handleDeleteAccount(acc.id, acc.name)}
                       disabled={(settings.accounts.length || 0) <= 1}
                       title="Delete this portfolio and its trades"
                       className="flex items-center justify-center bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-sm text-chrome-400 hover:text-loss hover:border-loss/40 hover:bg-loss/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                     >
                       <Trash2 className="w-4 h-4" />
                     </button>
                   </div>
                 </div>
               </div>
              ))}
            </div>
         </div>

        {/* Timezone split repair */}
        <div className="glass p-6 sm:p-8 rounded-2xl chrome-border space-y-4">
          <div>
            <h3 className="font-header text-lg font-semibold text-white">Timezone Split Repair</h3>
            <p className="text-[11px] text-chrome-400 font-data mt-1">Trades logged before you flipped the lock from UTC-4 to UTC+8 were dragged to +8. The newest N stay +8, everything older goes back to UTC-4 (locked — the auto-fix will never move them again). Verify the boundary below first.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Portfolio</label>
              <select
                value={effRepairAccount}
                onChange={e => { setRepairAccountId(e.target.value); setRepairMsg(null); }}
                className="w-full bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-xs font-data text-white focus:outline-none focus:border-white/30"
              >
                {(settings?.accounts || []).map(a => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data">Newest N stay UTC+8 (rest go back to UTC-4)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={repairKeepN}
                onChange={e => { setRepairKeepN(e.target.value.replace(/[^\d]/g, '')); setRepairMsg(null); }}
                placeholder="20"
                className="w-full bg-chrome-900 border border-white/10 rounded-lg px-3 py-2 text-xs font-data text-white focus:outline-none focus:border-white/30"
              />
            </div>
          </div>
          {repairPreview && (
            <div className="rounded-xl border border-white/10 bg-chrome-950/60 p-4 text-xs font-data text-chrome-300 space-y-1">
              <p><span className="text-white font-bold">{repairPreview.keep}</span> newest stay UTC+8 · <span className="text-white font-bold">{repairPreview.restore}</span> to restore (of {repairPreview.scoped})</p>
              <p><span className="text-win font-bold">{repairPreview.toRestore.length}</span> to restore · <span className="text-chrome-400">{repairPreview.already} already UTC-4 + locked</span></p>
              {repairPreview.oldestKept && <p className="text-chrome-500">Oldest kept (stays +8): {new Date(repairPreview.oldestKept.entryTimestamp || repairPreview.oldestKept.timestamp).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {repairPreview.oldestKept.pair} {repairPreview.oldestKept.outcome}</p>}
              {repairPreview.firstRestored && <p className="text-chrome-500">First restored (→ −4): {new Date(repairPreview.firstRestored.entryTimestamp || repairPreview.firstRestored.timestamp).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {repairPreview.firstRestored.pair} {repairPreview.firstRestored.outcome}</p>}
            </div>
          )}
          <div className="flex items-center gap-3">
            <button
              onClick={handleRepairApply}
              disabled={!repairPreview || !repairPreview.toRestore.length || repairBusy}
              className="px-5 py-2.5 rounded-xl text-sm font-bold bg-white text-chrome-950 hover:bg-chrome-400 transition-all font-header tracking-wide disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {repairBusy ? 'Restoring…' : 'Preview looked right — restore to UTC-4'}
            </button>
            {repairMsg && <p className={`text-xs font-data ${repairMsg.ok ? 'text-win' : 'text-loss'}`}>{repairMsg.text}</p>}
          </div>
        </div>

        {/* Custom Lists Settings */}
        <div className="space-y-8">
          <h3 className="font-header text-lg font-semibold flex items-center gap-2 text-white">
            Dropdown Configurations
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <ArrayManager title="Review Grades" field="customGrades" value={newGrade} setter={setNewGrade} placeholder="e.g. B-" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="gradeColors" />
            <ArrayManager title="Execution Categories" field="customCategories" value={newCat} setter={setNewCat} placeholder="e.g. Reversal" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="categoryColors" reorderable />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <ArrayManager title="Condition Testers (Confluence)" field="customTesters" value={newTester} setter={setNewTester} placeholder="e.g. No IFVG" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="testerColors" reorderable />
            <ArrayManager title="Mechanical Mistakes / Regrets" field="customMistakes" value={newMistake} setter={setNewMistake} placeholder="e.g. FOMO Entry" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} />
          </div>

          <div className="pt-8 border-t border-white/10 space-y-6">
            <div>
              <h3 className="font-header text-lg font-semibold flex items-center gap-2 text-bull">MACD Strategy Lists</h3>
              <p className="text-[10px] text-chrome-400 font-data uppercase tracking-widest mt-1">Existing XAUUSD portfolios continue using these lists.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <ArrayManager title="MACD Categories" field="xauCategories" value={newXauCat} setter={setNewXauCat} placeholder="e.g. Divergence" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="categoryColors" reorderable />
              <ArrayManager title="MACD Conditions" field="xauTesters" value={newXauTester} setter={setNewXauTester} placeholder="e.g. low normal cross" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="testerColors" reorderable />
            </div>
          </div>

          <div className="pt-8 border-t border-white/10 space-y-6">
            <div>
              <h3 className="font-header text-lg font-semibold text-white">SNR Strategy Lists</h3>
              <p className="text-[10px] text-chrome-400 font-data uppercase tracking-widest mt-1">Independent from MACD. Add or remove future SNR timeframes here.</p>
            </div>
            <ArrayManager title="SNR Foundations" field="snrFoundations" value={newSnrFoundation} setter={setNewSnrFoundation} placeholder="e.g. Daily SNR" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="foundationColors" reorderable />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <ArrayManager title="SNR Categories" field="snrCategories" value={newSnrCat} setter={setNewSnrCat} placeholder="Add an SNR category" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="categoryColors" reorderable />
              <ArrayManager title="SNR Conditions" field="snrTesters" value={newSnrTester} setter={setNewSnrTester} placeholder="Add an SNR condition" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="testerColors" reorderable />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <ArrayManager title="SNR Timeframes" field="snrTimeframes" value={newSnrTimeframe} setter={setNewSnrTimeframe} placeholder="e.g. 30m" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} />
              <RrChoices kind="SNR" fallback={DEFAULT_SNR_RR_TIERS} settings={settings} updateSettings={updateSettings} />
            </div>

            <div className="space-y-4 rounded-2xl border border-white/10 bg-chrome-900/30 p-4 sm:p-5">
              <div>
                <h4 className="font-header text-base font-semibold text-white">Custom Log Sections</h4>
                <p className="mt-1 text-[10px] font-data uppercase tracking-widest text-chrome-500">
                  Create reusable multi-select sections. Their order here is the order shown in Log Execution.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={newSectionTitle}
                  onChange={event => setNewSectionTitle(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); handleSectionAdd(); } }}
                  placeholder="New section, e.g. Entry Model"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-chrome-950 px-4 text-sm text-white outline-none transition-colors focus:border-white/30"
                />
                <button type="button" onClick={handleSectionAdd} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20">
                  <Plus className="h-4 w-4" /> Add section
                </button>
              </div>

              {(settings.snrCustomSections ?? []).length > 0 && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-white/5 bg-chrome-950/40 p-3">
                    <p className="mb-3 text-[10px] font-data uppercase tracking-widest text-chrome-500">Section order and wording</p>
                    <ReorderableLabels
                      items={(settings.snrCustomSections ?? []).map(section => section.title)}
                      onReorder={handleSectionOrder}
                      onRename={handleSectionRename}
                      onDelete={handleSectionDelete}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {(settings.snrCustomSections ?? []).map(section => (
                      <div key={section.id} className="space-y-3 rounded-xl border border-white/10 bg-chrome-950/50 p-3 sm:p-4">
                        <div>
                          <h5 className="text-sm font-semibold text-white">{section.title}</h5>
                          <p className="text-[10px] font-data text-chrome-500">Choices shown as selectable capsules.</p>
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={newSectionOptions[section.id] ?? ''}
                            onChange={event => setNewSectionOptions(previous => ({ ...previous, [section.id]: event.target.value }))}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); handleSectionOptionAdd(section.id); } }}
                            placeholder={`Add a ${section.title} choice`}
                            className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-chrome-900 px-3 text-xs text-white outline-none transition-colors focus:border-white/30"
                          />
                          <button type="button" onClick={() => handleSectionOptionAdd(section.id)} aria-label={`Add ${section.title} choice`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/10 text-white transition-colors hover:bg-white/20">
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        {section.options.length > 0 ? (
                          <ReorderableLabels
                            items={section.options}
                            onReorder={options => handleSectionOptionOrder(section.id, options)}
                            onRename={(from, to) => handleSectionOptionRename(section.id, from, to)}
                            colorFor={option => section.colors?.[option]}
                            onColorChange={(option, color) => handleSectionOptionColor(section.id, option, color)}
                            onDelete={option => handleSectionOptionDelete(section.id, option)}
                          />
                        ) : (
                          <p className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-chrome-500">Add the first choice for this section.</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="pt-8 border-t border-white/10 space-y-6">
            <div>
              <h3 className="font-header text-lg font-semibold text-white">Swing Strategy Lists</h3>
              <p className="text-[10px] text-chrome-400 font-data uppercase tracking-widest mt-1">Independent from MACD and SNR. Starts empty: add your own Swing choices.</p>
            </div>
            <ArrayManager title="Swing Foundations" field="swingFoundations" value={newSwingFoundation} setter={setNewSwingFoundation} placeholder="Add a Swing foundation" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="foundationColors" reorderable />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <ArrayManager title="Swing Categories" field="swingCategories" value={newSwingCat} setter={setNewSwingCat} placeholder="Add a Swing category" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="categoryColors" reorderable />
              <ArrayManager title="Swing Conditions" field="swingTesters" value={newSwingTester} setter={setNewSwingTester} placeholder="Add a Swing condition" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} colorField="testerColors" reorderable />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <ArrayManager title="Swing Timeframes" field="swingTimeframes" value={newSwingTimeframe} setter={setNewSwingTimeframe} placeholder="e.g. 4h" settings={settings} updateSettings={updateSettings} renameLabel={renameLabel} handleArrayAdd={handleArrayAdd} handleArrayRemove={handleArrayRemove} />
            </div>
          </div>

          <div className="space-y-6 pt-8 border-t border-white/10">
            <h3 className="font-header text-lg font-semibold flex items-center gap-2 text-white">
              Core Branding & Trends
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1">Bull Trend</label>
                <div className="flex gap-2 items-center bg-chrome-900/50 border border-white/10 rounded-xl p-2">
                  <input 
                    type="color" 
                    value={settings.bullColor || '#d4af37'} 
                    onChange={e => updateSettings({ bullColor: e.target.value })} 
                    className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer" 
                  />
                  <span className="text-[10px] font-data text-chrome-300 uppercase">{settings.bullColor || '#D4AF37'}</span>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1">Bear Trend</label>
                <div className="flex gap-2 items-center bg-chrome-900/50 border border-white/10 rounded-xl p-2">
                  <input 
                    type="color" 
                    value={settings.bearColor || '#3c094d'} 
                    onChange={e => updateSettings({ bearColor: e.target.value })} 
                    className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer" 
                  />
                  <span className="text-[10px] font-data text-chrome-300 uppercase">{settings.bearColor || '#3C094D'}</span>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-white/5">
              <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1 block mb-3">Outcome Capsules</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {['Win', 'Lose', 'Break even', 'Break even win', 'Break even loss', 'Missed', 'Faded'].map(outcome => (
                  <div key={outcome} className="space-y-2">
                    <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1">{outcome}</label>
                    <div className="flex gap-2 items-center bg-chrome-900/50 border border-white/10 rounded-xl p-2">
                      <input 
                        type="color" 
                        value={settings.outcomeColors?.[outcome] || '#94a3b8'} 
                        onChange={(e) => updateSettings({ 
                          outcomeColors: { ...settings.outcomeColors, [outcome]: e.target.value } 
                        })}
                        className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer"
                      />
                      <span className="text-[10px] font-data text-chrome-300 uppercase">{settings.outcomeColors?.[outcome] || '#94A3B8'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-6 border-t border-white/5">
              <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1 block mb-3">Session Colors (MYT)</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                {['Asia', 'Asia-London', 'London', 'London-NY', 'NY'].map(session => (
                  <div key={session} className="space-y-2">
                    <label className="text-[10px] text-chrome-400 uppercase tracking-widest font-data pl-1">{session}</label>
                    <div className="flex gap-2 items-center bg-chrome-900/50 border border-white/10 rounded-xl p-2">
                      <input
                        type="color"
                        value={settings.sessionColors?.[session] || '#94a3b8'}
                        onChange={(e) => updateSettings({
                          sessionColors: { ...settings.sessionColors, [session]: e.target.value }
                        })}
                        className="w-8 h-8 rounded-lg bg-transparent border-none cursor-pointer"
                      />
                      <span className="text-[10px] font-data text-chrome-300 uppercase">{settings.sessionColors?.[session] || '#94A3B8'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
