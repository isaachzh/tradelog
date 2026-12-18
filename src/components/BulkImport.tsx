import { useState } from 'react';
import { useTradeContext } from '../context/TradeContext';
import { X, Upload, Check, AlertCircle, FileText } from 'lucide-react';
import type { Trade } from '../types';
import { lockedRrForAccount, xauStrategy } from '../lib/tradeDefaults';
import { localScreenshot } from '../lib/screenshotPreview';
import { accountTimezoneOffset } from '../lib/timezone';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export function BulkImport({ isOpen, onClose }: Props) {
  const { bulkAddTrades, settings } = useTradeContext();
  const [rawData, setRawData] = useState('');
  const [preview, setPreview] = useState<Partial<Trade>[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // CSV with quoted fields (export) + legacy tab support — so Settings export round-trips
  const parseCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (c === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    out.push(cur);
    return out.map(v => {
      let s = v.trim();
      if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) s = s.slice(1, -1).replace(/""/g, '"');
      return s.trim();
    });
  };

  const parseData = () => {
    try {
      const rawLines = rawData.trim().split(/\r?\n/).filter(l => l.trim());
      if (!rawLines.length) { setPreview([]); setError('No data found.'); return; }
      // header detection first, then per-line delimiter: export CSV uses commas, legacy uses tabs
      const firstColsForDetect = parseCsvLine(rawLines[0]).map(c => c.toLowerCase());
      const isExportCsv = firstColsForDetect.includes('id') && firstColsForDetect.includes('date') && firstColsForDetect.includes('pair');
      // per-line split: keep tab for legacy rows only when not export CSV and line contains tab
      const splitLine = (line: string) => (!isExportCsv && line.includes('\t')) ? line.split('\t').map(c => c.trim()) : parseCsvLine(line);
      const firstCols = splitLine(rawLines[0]).map(c => c.toLowerCase());
      const dataLines = isExportCsv ? rawLines.slice(1) : rawLines;
      const headerMap = isExportCsv ? Object.fromEntries(firstCols.map((h, i) => [h, i])) : null;

      const activeAccount = settings?.accounts.find(a => a.id === settings.activeAccountId);
      const isXau = activeAccount?.instrument === 'XAUUSD';
      const isSnr = xauStrategy(activeAccount) === 'SNR';
      const lockedRr = lockedRrForAccount(activeAccount);
      const defaultPair: Trade['pair'] = isXau ? 'XAUUSD' : 'US100';
      const defaultRr = isSnr ? lockedRr : 2;
      const defaultTz = accountTimezoneOffset(activeAccount);

      const parsedTrades: Partial<Trade>[] = dataLines.map(line => {
        const cols = splitLine(line);
        if (cols.length < 5) return {};

        // Export CSV round-trip path — map by header names
        if (isExportCsv && headerMap) {
          const get = (name: string) => {
            const idx = headerMap[name.toLowerCase()];
            return idx != null ? (cols[idx] || '') : '';
          };
          const foundationRaw = get('foundations');
          const categoryRaw = get('category');
          const testerRaw = get('testers');
          const mistakeRaw = get('mistakes');
          const beTagRaw = get('be tag');
          const zeroFloatRaw = get('zero float');
          const starredRaw = get('starred');
          const regretRaw = get('regret');
          const durationRaw = get('duration override');
          const outcomeRaw = (get('outcome') || 'Win').trim();
          let outcome: Trade['outcome'] = 'Win';
          const outLower = outcomeRaw.toLowerCase();
          if (outLower.includes('faded')) outcome = 'Faded';
          else if (outLower.includes('missed')) outcome = 'Missed';
          else if (outLower.includes('break even')) {
            if (outLower.includes('win')) outcome = 'Break even win';
            else if (outLower.includes('loss')) outcome = 'Break even loss';
            else outcome = 'Break even';
          } else if (outLower.includes('lose') || outLower.includes('lost')) outcome = 'Lose';
          else if (outLower.includes('win')) outcome = 'Win';

          const tradeType: Trade['tradeType'] = get('type').toLowerCase().includes('short') ? 'Short' : 'Long';
          const trendRaw = get('trend').toLowerCase();
          let trend: Trade['trend'] = 'Bull';
          if (trendRaw.includes('bear') || trendRaw.includes('short')) trend = 'Bear';
          else if (trendRaw.includes('ranging') || trendRaw.includes('sideways')) trend = 'Ranging';
          else if (trendRaw.includes('bull')) trend = 'Bull';

          const pipsUsdRaw = get('pnl (usd)') || get('pnl') || '';
          const pipsUsdParsed = parseFloat(pipsUsdRaw.replace(/[$,\s]/g, ''));
          const pipsUsd = Number.isFinite(pipsUsdParsed) ? pipsUsdParsed : 0;
          const rrRaw = parseFloat(get('rr'));
          const rr = Number.isFinite(rrRaw) ? rrRaw : defaultRr;
          const grade = (['A+', 'A', 'B', 'C', 'F'] as const).find(g => get('grade').toUpperCase().includes(g)) || 'A';
          const foundations = foundationRaw ? foundationRaw.split(';').map(s => s.trim()).filter(Boolean) : [];
          const categories = categoryRaw ? categoryRaw.split(';').map(s => s.trim()).filter(Boolean) : [];
          const testers = testerRaw ? testerRaw.split(';').map(s => s.trim()).filter(Boolean) : [];
          const mistakes = mistakeRaw ? mistakeRaw.split(';').map(s => s.trim()).filter(Boolean) : [];
          const confluence = (get('notes') || get('confluence') || '').replace(/\\n/g, '\n');
          const imageUrl = localScreenshot(get('image url') || get('image'));
          const timeframe = get('timeframe') || undefined;
          const entryTimeframe = get('entry timeframe') || null;
          const pairVal = (get('pair') as Trade['pair']) || defaultPair;
          const tsRaw = get('date');
          let timestamp: string;
          try { timestamp = tsRaw ? new Date(tsRaw).toISOString() : new Date().toISOString(); } catch { timestamp = new Date().toISOString(); }
          const timezoneRaw = get('timezone') || get('time zone') || '';
          let tzParsed: number | null = null;
          if (timezoneRaw) {
            const m = timezoneRaw.match(/-?\d+(\.\d+)?/);
            if (m) {
              const v = parseFloat(m[0]);
              if (Number.isFinite(v) && v >= -12 && v <= 14) tzParsed = v;
            }
          }
          const tzOffset = Number.isFinite(tzParsed as number) ? (tzParsed as number) : defaultTz;
          // custom SNR sections are between Foundations and Category — collect any remaining header not in known set
          const known = new Set(['id','date','timeframe','entry timeframe','pair','type','trend','outcome','foundations','category','grade','rr','pnl (usd)','pnl','lot size','be tag','zero float','starred','regret','duration override','timezone','time zone','testers','mistakes','notes','confluence','image url','image']);
          const customSections: Record<string, string[]> = {};
          if (isExportCsv) {
            const customHeaders = Object.keys(headerMap).filter(h => !known.has(h));
            for (const h of customHeaders) {
              const idx = headerMap[h];
              const raw = cols[idx] || '';
              if (raw) customSections[h] = raw.split(';').map(s => s.trim()).filter(Boolean);
            }
            // map header title back to section id via settings lookup if possible — avoid duplicate keys
            const idMap: Record<string,string> = {};
            for (const sec of (settings?.snrCustomSections ?? [])) idMap[sec.title.toLowerCase()] = sec.id;
            const byId: Record<string,string[]> = {};
            for (const [title, vals] of Object.entries(customSections)) {
              const id = idMap[title] || title;
              byId[id] = vals;
            }
            if (Object.keys(byId).length) {
              // replace title-keyed map with id-keyed map to avoid duplicate title+id entries
              for (const k of Object.keys(customSections)) delete customSections[k];
              Object.assign(customSections, byId);
            }
          }
          const durationParsed = durationRaw ? parseFloat(durationRaw) : NaN;
          const durationOverride = Number.isFinite(durationParsed) ? durationParsed : null;
          return {
            pair: pairVal,
            timestamp,
            timeframe: timeframe || undefined,
            entryTimeframe: entryTimeframe || null,
            tradeType,
            trend,
            pipsUsd,
            outcome,
            categories,
            foundations,
            customSections: Object.keys(customSections).length ? customSections : undefined,
            grade,
            testers,
            confluence,
            imageUrl,
            rr,
            beTag: beTagRaw.toLowerCase() === 'yes' || beTagRaw.toLowerCase() === 'true',
            zeroFloat: zeroFloatRaw.toLowerCase() === 'yes' || zeroFloatRaw.toLowerCase() === 'true',
            starred: starredRaw.toLowerCase() === 'yes' || starredRaw.toLowerCase() === 'true',
            regret: regretRaw.toLowerCase() === 'yes' || regretRaw.toLowerCase() === 'true',
            durationOverride: durationOverride != null && !isNaN(durationOverride) ? durationOverride : null,
            timezoneOffset: tzOffset,
            mistakes,
          } as Partial<Trade>;
        }

        // Legacy path: Type, Trend, PNL, Outcome, Category, Grade, Testers, Notes, Image

        // 1. Type
        let tradeType: 'Long' | 'Short' = 'Long';
        if (cols[0].toLowerCase().includes('short')) tradeType = 'Short';

        // 2. Trend (Bulls/Bears)
        let trend: 'Bull' | 'Bear' | 'Ranging' = 'Bull';
        const trendCol = cols[1].toLowerCase();
        if (trendCol.includes('bear') || trendCol.includes('short')) trend = 'Bear';
        else if (trendCol.includes('ranging') || trendCol.includes('sideways')) trend = 'Ranging';

        // 3. PNL
        const pnlStr = cols[2].replace(/[$,\s]/g, '');
        const pipsUsd = parseFloat(pnlStr) || 0;

        // 4. Outcome mapping
        const outCol = cols[3].toLowerCase();
        let outcome: Trade['outcome'] = 'Win';
        if (outCol.includes('faded')) outcome = 'Faded';
        else if (outCol.includes('missed')) outcome = 'Missed';
        else if (outCol.includes('break even')) {
          if (outCol.includes('win')) outcome = 'Break even win';
          else if (outCol.includes('lost') || outCol.includes('lose')) outcome = 'Break even loss';
          else outcome = 'Break even';
        } else if (outCol.includes('lost') || outCol.includes('lose')) {
          outcome = 'Lose';
        }

        // 5. Category (multiple) — match canonical across all strategy lists so SNR/XAU imports stay visible
        const catCol = cols[4] || '';
        const rawCats = catCol.split(/[,;\/]/).map(c => c.trim()).filter(Boolean);
        const allCats = [...(settings?.customCategories || []), ...(settings?.xauCategories || []), ...(settings?.snrCategories || []), ...(settings?.swingCategories || [])];
        const categories = rawCats.map(rc => {
          const matched = allCats.find(cc => cc.toLowerCase() === rc.toLowerCase());
          return matched || rc;
        });

        // 6. Grade
        const gradeCol = (cols[5] || 'A').toUpperCase().trim();
        const grade = (['A+', 'A', 'B', 'C', 'F'] as const).find(g => gradeCol.includes(g)) || 'A';

        // 7. Testers (Conditionals)
        const testerCol = cols[6] || '';
        const rawTesters = testerCol.split(/[,;\/]/).map(c => c.trim()).filter(Boolean);
        const allTesters = [...(settings?.customTesters || []), ...(settings?.xauTesters || []), ...(settings?.snrTesters || []), ...(settings?.swingTesters || [])];
        const testers = rawTesters.map(rt => {
          const matched = allTesters.find(ct => ct.toLowerCase() === rt.toLowerCase());
          return matched || rt;
        });

        // 8. Notes
        const confluence = cols[7] || '';

        // 9. Image
        const imageUrl = localScreenshot(cols[8]);

        return {
          pair: defaultPair,
          timestamp: new Date().toISOString(),
          timezoneOffset: defaultTz,
          tradeType,
          trend,
          pipsUsd,
          outcome,
          categories,
          grade,
          testers,
          confluence,
          imageUrl,
          rr: defaultRr,
          regret: false,
          mistakes: []
        };
      }).filter(t => Object.keys(t).length > 0);

      setPreview(parsedTrades);
      setError(parsedTrades.length === 0 ? 'No valid data found. Make sure columns are comma or tab separated with quoted fields.' : null);
    } catch (err) {
      setError('Error parsing data. Check the format.');
      console.error(err);
    }
  };

  const handleImport = async () => {
    if (preview.length === 0) return;
    setIsProcessing(true);
    try {
      await bulkAddTrades(preview as Omit<Trade, 'id' | 'userId' | 'accountId'>[]);
      onClose();
      setRawData('');
      setPreview([]);
    } catch (err) {
      setError('Import failed. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-chrome-950/90 backdrop-blur-xl" onClick={onClose} />
      
      <div className="relative w-full max-w-5xl max-h-[90vh] flex flex-col glass rounded-3xl chrome-border animate-in fade-in zoom-in-95 duration-200 overflow-hidden">
        
        <div className="p-6 border-b border-white/5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/5 rounded-xl">
              <Upload className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-header font-bold text-white uppercase tracking-tight">Bulk Import Trades</h2>
              <p className="text-xs text-chrome-400 font-data">Paste CSV (exported) or tab-separated data — comma with quoted fields supported</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-chrome-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          <div className="space-y-3">
            <label className="text-xs text-chrome-400 font-data uppercase tracking-widest flex items-center gap-2">
              <FileText className="w-4 h-4" /> Raw Data Sheet Paste
            </label>
            <div className="relative group">
              <textarea 
                value={rawData}
                onChange={(e) => setRawData(e.target.value)}
                onBlur={parseData}
                placeholder='Long,bull,$26.33,Win,"continuation",A,... or paste exported CSV — Long	bull	$26.33	Win	continuation	A'
                className="w-full h-48 bg-chrome-900/50 border border-white/10 rounded-2xl p-4 font-data text-xs text-white focus:outline-none focus:border-white/30 transition-all resize-none scrollbar-hide"
              />
              {rawData && (
                <button 
                  onClick={parseData}
                  className="absolute bottom-4 right-4 bg-white text-black px-4 py-2 rounded-xl text-xs font-bold shadow-xl hover:scale-105 active:scale-95 transition-all"
                >
                  Verify Data
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="bg-loss/10 border border-loss/20 p-4 rounded-2xl flex items-center gap-3 text-loss text-sm animate-in slide-in-from-top-2">
              <AlertCircle className="w-5 h-5 shrink-0" /> {error}
            </div>
          )}

          {preview.length > 0 && (
            <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-header font-bold text-white uppercase tracking-widest">Preview ({preview.length} Trades)</h3>
                <div className="text-[10px] text-chrome-400 font-data bg-white/5 px-3 py-1 rounded-full border border-white/5">
                  Instrument: <span className="text-white">{preview[0]?.pair || (settings?.accounts.find(a => a.id === settings.activeAccountId)?.instrument || 'US100')}</span> • Preview: <span className="text-white">{preview[0]?.rr ?? '-'}R</span>
                </div>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-white/5 bg-chrome-900/30">
                <table className="w-full text-left text-xs font-data border-collapse">
                  <thead>
                    <tr className="bg-white/5 text-chrome-400 uppercase tracking-tighter">
                      <th className="p-3 font-semibold">Type</th>
                      <th className="p-3 font-semibold">Trend</th>
                      <th className="p-3 font-semibold text-right">PNL</th>
                      <th className="p-3 font-semibold">Outcome</th>
                      <th className="p-3 font-semibold">Categories</th>
                      <th className="p-3 font-semibold">Grade</th>
                      <th className="p-3 font-semibold">Image</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {preview.map((t, i) => (
                      <tr key={i} className="hover:bg-white/5 transition-colors">
                        <td className={`p-3 font-bold ${t.tradeType === 'Long' ? 'text-win' : 'text-loss'}`}>{t.tradeType}</td>
                        <td className="p-3 text-chrome-300">{t.trend}</td>
                        <td className={`p-3 text-right font-bold ${t.pipsUsd && t.pipsUsd > 0 ? 'text-win' : 'text-loss'}`}>
                          {t.pipsUsd?.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full bg-white/5 text-xs">{t.outcome}</span>
                        </td>
                        <td className="p-3 text-chrome-400">
                          <div className="flex flex-wrap gap-1">
                            {t.categories?.map((cat, idx) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded-md bg-white/5 border border-white/5 truncate max-w-[70px]">
                                {cat}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-white">{t.grade}</td>
                        <td className="p-3">
                          {t.imageUrl ? <Check className="w-4 h-4 text-win" /> : <X className="w-4 h-4 text-chrome-500" />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-white/5 bg-chrome-950/50 flex justify-end gap-4 shrink-0">
          <button 
            onClick={onClose} 
            className="px-6 py-3 rounded-2xl font-medium text-chrome-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button 
            onClick={handleImport}
            disabled={preview.length === 0 || isProcessing}
            className="px-8 py-3 rounded-2xl font-bold bg-white text-black hover:bg-chrome-300 disabled:opacity-30 disabled:pointer-events-none shadow-[0_0_30px_rgba(255,255,255,0.15)] flex items-center gap-2 transition-all"
          >
            {isProcessing ? (
              <div className="w-5 h-5 border-2 border-black/20 border-t-black rounded-full animate-spin" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
            {isProcessing ? 'Importing...' : `Complete Import (${preview.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
