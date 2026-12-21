import { useState, useMemo } from 'react';
import { useTradeContext } from '../context/TradeContext';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrendingUp, TrendingDown, Target, Activity, Filter, X } from 'lucide-react';
import { fixedRiskForAccount, rrTiersForAccount, xauStrategy } from '../lib/tradeDefaults';

export default function Performance() {
  const { trades, settings, isLoading } = useTradeContext();
  
  // Matrix Filters State
  const [activePairs, setActivePairs] = useState<string[]>([]);
  const [activeGrades, setActiveGrades] = useState<string[]>([]);
  const [activeCategories, setActiveCategories] = useState<string[]>([]);
  const [activeOutcomes, setActiveOutcomes] = useState<string[]>([]);
  const [activeTrends, setActiveTrends] = useState<string[]>([]);

  const toggleFilter = (setFn: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    setFn(prev => prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val]);
  };

  const clearAllFilters = () => {
    setActivePairs([]);
    setActiveGrades([]);
    setActiveCategories([]);
    setActiveOutcomes([]);
    setActiveTrends([]);
  };

  // Run the multi-intersection matrix filter
  const filteredTrades = useMemo(() => {
    return trades.filter((t: any) => {
      if (activePairs.length > 0 && !activePairs.includes(t.pair)) return false;
      if (activeGrades.length > 0 && !activeGrades.includes(t.grade)) return false;
      if (activeCategories.length > 0 && !activeCategories.some(cat => t.categories?.includes(cat))) return false;
      if (activeOutcomes.length > 0 && !activeOutcomes.includes(t.outcome)) return false;
      if (activeTrends.length > 0 && !activeTrends.includes(t.trend)) return false;
      return true;
    });
  }, [trades, activePairs, activeGrades, activeCategories, activeOutcomes, activeTrends]);



  // --- Calculations against Filtered Matrix ---
  const { metrics, equityData } = useMemo(() => {
    const sorted = [...filteredTrades].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    
    const activeAccIds = settings?.activeAccountId === 'master' 
      ? (settings.accounts || []).map(a => a.id) 
      : [settings?.activeAccountId];
      
    const startingBalance = (settings?.accounts || [])
      .filter(a => activeAccIds.includes(a.id))
      .reduce((sum, a) => sum + (a.startingBalance || 0), 0) || 0;

    let currentEquity = startingBalance;
    let peakEquity = startingBalance;
    let grossProfit = 0;
    let grossLoss = 0;
    let winsCount = 0;
    let lossesCount = 0;
    let costOfRegret = 0;
    
    // For System Edge:
    const dayPnl: Record<string, number> = {};
    const catPnl: Record<string, number> = {};

    const equity: Array<{ name: string, equity: number }> = [];

    // Push initial balance point
    if (sorted.length > 0) {
      equity.push({
        name: 'Start',
        equity: startingBalance
      });
    }

    sorted.forEach(t => {
      currentEquity += t.pipsUsd;
      if (currentEquity > peakEquity) peakEquity = currentEquity;
      
      if (t.pipsUsd > 0) grossProfit += t.pipsUsd;
      if (t.pipsUsd < 0) grossLoss += Math.abs(t.pipsUsd);

      if (t.outcome === 'Win') winsCount++;
      if (t.outcome === 'Lose') lossesCount++;

      if (t.regret && t.pipsUsd < 0) costOfRegret += Math.abs(t.pipsUsd);
      
      const off = typeof (t as any).timezoneOffset === 'number' ? (t as any).timezoneOffset : 8;
      const day = new Date(new Date(t.timestamp).getTime() + off * 3600000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      dayPnl[day] = (dayPnl[day] || 0) + t.pipsUsd;

      t.categories?.forEach(c => {
        catPnl[c] = (catPnl[c] || 0) + t.pipsUsd;
      });

      equity.push({
        name: new Date(new Date(t.timestamp).getTime() + off * 3600000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        equity: currentEquity
      });
    });

    const totalValid = winsCount + lossesCount;
    const wr = totalValid > 0 ? (winsCount / totalValid) * 100 : 0;
    const pf = grossLoss > 0 ? (grossProfit / grossLoss) : grossProfit > 0 ? 999 : 0;
    const dd = peakEquity - currentEquity;
    
    const bestDay = Object.keys(dayPnl).length ? Object.keys(dayPnl).reduce((a, b) => dayPnl[a] > dayPnl[b] ? a : b) : 'N/A';
    const bestCat = Object.keys(catPnl).length ? Object.keys(catPnl).reduce((a, b) => catPnl[a] > catPnl[b] ? a : b) : 'N/A';

    return {
      equityData: equity,
      metrics: {
        startingBalance,
        currentEquity,
        peakEquity,
        grossProfit,
        grossLoss,
        winsCount,
        lossesCount,
        totalValid,
        costOfRegret,
        winRate: wr,
        profitFactor: pf,
        currentDrawdown: dd,
        bestDay,
        bestCat,
        netPips: currentEquity - startingBalance
      }
    };
  }, [filteredTrades, settings]);

  // Early returns AFTER every hook: returning before useMemo crashed the page
  // ("Rendered more hooks") when data finished loading. Fixed 2026-11-26.
  if (isLoading) return <div className="animate-pulse text-chrome-400 text-center mt-20">Crunching metrics...</div>;
  if (!trades.length) return <div className="text-chrome-400 text-center mt-20 font-data animate-in fade-in">No data available in this portfolio.</div>;

  const FilterBadge = ({ active, label, onClick }: any) => (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg border text-xs font-bold font-data transition-all ${
        active 
          ? 'bg-white text-black border-white shadow-[0_0_10px_rgba(255,255,255,0.3)]' 
          : 'bg-chrome-950 border-white/10 text-chrome-400 hover:text-white hover:border-white/30'
      }`}
    >
      {label}
    </button>
  );

  const filterCount = activePairs.length + activeGrades.length + activeCategories.length + activeOutcomes.length + activeTrends.length;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20 max-w-7xl mx-auto">
      
      {/* 🚀 ADVANCED MATRIX WORKBENCH */}
      <div className="glass p-6 rounded-2xl chrome-border">
         <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
           <div className="flex items-center gap-3">
             <div className="p-2 glass border border-white/10 rounded-xl max-w-max">
               <Filter className="w-5 h-5 text-chrome-400" />
             </div>
             <div>
               <h2 className="font-header text-lg font-bold text-gradient uppercase tracking-tight">Analytics Matrix</h2>
               <p className="font-data text-xs text-chrome-400 mt-1">Isolate overlapping trading parameters.</p>
             </div>
           </div>
           
           <div className="flex items-center gap-4">
             {filterCount > 0 && (
               <button onClick={clearAllFilters} className="text-xs font-data text-chrome-400 hover:text-white flex items-center gap-1 transition-colors">
                 <X className="w-3 h-3" /> Clear Matrix ({filterCount})
               </button>
             )}
             <span className="font-data text-xl font-bold text-white tracking-widest">{filteredTrades.length} <span className="text-xs text-chrome-400 uppercase tracking-widest">Trades Matching Matrix</span></span>
           </div>
         </div>
         
         <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            <div className="space-y-3">
              <label className="text-xs uppercase tracking-widest text-chrome-400 font-data">Instrument</label>
              <div className="flex flex-wrap gap-2">
                {['US100', 'XAUUSD'].map(p => (
                  <FilterBadge key={p} active={activePairs.includes(p)} label={p} onClick={() => toggleFilter(setActivePairs, p)} />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-xs uppercase tracking-widest text-chrome-400 font-data">Grade</label>
              <div className="flex flex-wrap gap-2">
                {settings?.customGrades.map(g => (
                  <FilterBadge key={g} active={activeGrades.includes(g)} label={g} onClick={() => toggleFilter(setActiveGrades, g)} />
                ))}
              </div>
            </div>

            <div className="space-y-3 lg:col-span-1">
              <label className="text-xs uppercase tracking-widest text-chrome-400 font-data">Trend Context</label>
              <div className="flex flex-wrap gap-2">
                {['Bull', 'Bear', 'Ranging'].map(tr => (
                  <FilterBadge key={tr} active={activeTrends.includes(tr)} label={tr} onClick={() => toggleFilter(setActiveTrends, tr)} />
                ))}
              </div>
            </div>

            <div className="space-y-3 lg:col-span-2">
              <label className="text-xs uppercase tracking-widest text-chrome-400 font-data">Setup Category</label>
              <div className="flex flex-wrap gap-2">
                {settings?.customCategories.map(c => (
                  <FilterBadge key={c} active={activeCategories.includes(c)} label={c} onClick={() => toggleFilter(setActiveCategories, c)} />
                ))}
              </div>
            </div>
         </div>
      </div>

      {filteredTrades.length > 0 ? (
        <>
          {/* Top Metrics Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 animate-in slide-in-from-bottom-2 duration-300">
            <div className="glass p-6 rounded-2xl chrome-border">
              <div className="flex items-start justify-between mb-4"><h3 className="font-data text-xs uppercase tracking-widest text-chrome-400">Net Matrix PNL</h3><Activity className={`w-5 h-5 ${metrics.netPips >= 0 ? 'text-win' : 'text-loss'}`} /></div>
              <p className={`font-data text-2xl font-bold ${metrics.netPips >= 0 ? 'text-win' : 'text-loss'}`}>{metrics.netPips >= 0 ? '+' : ''}${metrics.netPips.toFixed(2)}</p>
            </div>
            <div className="glass p-6 rounded-2xl chrome-border">
              <div className="flex items-start justify-between mb-4"><h3 className="font-data text-xs uppercase tracking-widest text-chrome-400">Matrix Win Rate</h3><Target className={`w-5 h-5 ${metrics.winRate > 50 ? 'text-win' : 'text-chrome-400'}`} /></div>
              <p className="font-data text-2xl font-bold text-white">{metrics.winRate.toFixed(1)} <span className="text-xl text-chrome-400">%</span></p>
            </div>
            <div className="glass p-6 rounded-2xl chrome-border">
              <div className="flex items-start justify-between mb-4"><h3 className="font-data text-xs uppercase tracking-widest text-chrome-400">Matrix Profit Factor</h3><TrendingUp className={`w-5 h-5 ${metrics.profitFactor > 1.5 ? 'text-win' : 'text-chrome-400'}`} /></div>
              <p className="font-data text-2xl font-bold text-white">{metrics.profitFactor.toFixed(2)}</p>
            </div>
            <div className="glass p-6 rounded-2xl chrome-border">
              <div className="flex items-start justify-between mb-4"><h3 className="font-data text-xs uppercase tracking-widest text-chrome-400">Current Matrix Drawdown</h3><TrendingDown className="w-5 h-5 text-loss" /></div>
              <p className="font-data text-2xl font-bold text-white">{metrics.currentDrawdown === 0 ? '$0.00' : `-$${metrics.currentDrawdown.toFixed(2)}`}</p>
            </div>
          </div>

          {/* Strategy-aware XAUUSD RR optimizer. A mixed Master view has no single RR ladder/risk,
              so the optimizer appears only inside one concrete XAU portfolio. */}
          {(() => {
            const activeAccount = settings?.accounts.find(account => account.id === settings.activeAccountId);
            const strategy = xauStrategy(activeAccount);
            if (!strategy) return null;
            const xauTrades = filteredTrades.filter((t: any) => t.pair === 'XAUUSD' && t.rr != null && (t.outcome === 'Win' || t.outcome === 'Lose'));
            if (xauTrades.length === 0) return null;
            // Effective max RR: wins use their max; losses that ran up first use the "Reached RR" you logged.
            const eff = (t: any) => (t.rr > 0 ? t.rr : (t.reachedRr ?? 0));
            const targets = rrTiersForAccount(settings, activeAccount);
            if (!targets.length) return null;
            const minimumTarget = targets[0];
            const recovered = xauTrades.filter((t: any) => t.outcome === 'Lose' && eff(t) >= minimumTarget).length;
            const risk = strategy === 'MACD' ? 100 : fixedRiskForAccount(activeAccount, settings?.riskPerTrade ?? 50);
            const rows = targets.map(T => {
              const wins = xauTrades.filter((t: any) => eff(t) >= T).length;
              const losses = xauTrades.length - wins;
              const netR = wins * T - losses;
              return { T, wins, losses, wr: (wins / xauTrades.length) * 100, netR, netUsd: netR * risk, exp: netR / xauTrades.length };
            });
            const best = rows.reduce((a, b) => (b.netUsd > a.netUsd ? b : a), rows[0]);
            return (
              <div className="glass p-6 rounded-2xl chrome-border animate-in slide-in-from-bottom-2 duration-300">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-4 border-b border-white/5">
                  <div>
                    <h2 className="font-header text-lg font-bold text-gradient uppercase tracking-tight">XAUUSD {strategy} RR Optimizer</h2>
                    <p className="font-data text-xs text-chrome-400 mt-1">If you had taken profit at a fixed target on every trade — which target makes the most money.</p>
                  </div>
                  <span className="font-data text-xs text-chrome-400">{xauTrades.length} trades · win pays +T R · stop = -1R (${risk}/R)</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-data text-sm">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-widest text-chrome-400 border-b border-white/10">
                        <th className="py-2 pr-4">Target</th>
                        <th className="py-2 pr-4">Wins</th>
                        <th className="py-2 pr-4">Losses</th>
                        <th className="py-2 pr-4">Win Rate</th>
                        <th className="py-2 pr-4">Net R</th>
                        <th className="py-2 pr-4">Net $</th>
                        <th className="py-2">R / Trade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.T} className={`border-b border-white/5 ${r.T === best.T ? 'bg-win/10' : ''}`}>
                          <td className={`py-2.5 pr-4 font-bold ${r.T === best.T ? 'text-win' : 'text-white'}`}>{r.T}R {r.T === best.T && '★ BEST'}</td>
                          <td className="py-2.5 pr-4 text-chrome-400">{r.wins}</td>
                          <td className="py-2.5 pr-4 text-chrome-400">{r.losses}</td>
                          <td className="py-2.5 pr-4 text-white">{r.wr.toFixed(1)}%</td>
                          <td className={`py-2.5 pr-4 ${r.netR >= 0 ? 'text-win' : 'text-loss'}`}>{r.netR >= 0 ? '+' : ''}{r.netR.toFixed(1)}</td>
                          <td className={`py-2.5 pr-4 font-bold ${r.netUsd >= 0 ? 'text-win' : 'text-loss'}`}>{r.netUsd >= 0 ? '+' : '-'}${Math.abs(r.netUsd).toFixed(0)}</td>
                          <td className={`py-2.5 ${r.exp >= 0 ? 'text-win' : 'text-loss'}`}>{r.exp >= 0 ? '+' : ''}{r.exp.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {recovered > 0 && (
                  <p className="text-[10px] text-bull font-data uppercase tracking-widest mt-3">Includes {recovered} losing trade(s) that reached at least {minimumTarget}R first — counted as wins at those lower targets.</p>
                )}
                {xauTrades.length < 20 && (
                  <p className="text-[10px] text-regret font-data uppercase tracking-widest mt-3">Small sample ({xauTrades.length} trades) — treat as directional until ~20+.</p>
                )}
              </div>
            );
          })()}

          {/* BREAK-EVEN ANALYSIS — what-if: for BE-tagged trades, the result becomes $0.
              Rescued losses (-1R -> 0) vs sacrificed wins (+R -> 0). Never touches logged P&L. */}
          {(() => {
            const tagged = filteredTrades.filter((t: any) => t.beTag);
            const rescued = tagged.filter((t: any) => t.pipsUsd < 0);
            const sacrificed = tagged.filter((t: any) => t.pipsUsd > 0);
            const saved = rescued.reduce((s: number, t: any) => s + Math.abs(t.pipsUsd), 0);
            const cost = sacrificed.reduce((s: number, t: any) => s + t.pipsUsd, 0);
            const net = saved - cost;
            const withoutTotal = filteredTrades.reduce((s: number, t: any) => s + t.pipsUsd, 0);
            const withTotal = withoutTotal + net;
            const wins = filteredTrades.filter((t: any) => t.outcome === 'Win').length;
            const losses = filteredTrades.filter((t: any) => t.outcome === 'Lose').length;
            const wr = wins + losses ? (wins / (wins + losses)) * 100 : 0;
            const wWins = wins - sacrificed.length, wLosses = losses - rescued.length;
            const wrBE = wWins + wLosses ? (wWins / (wWins + wLosses)) * 100 : 0;
            const Cell = ({ label, value, cls }: any) => (
              <div className="bg-chrome-900 border border-white/5 p-4 rounded-xl">
                <p className="text-[10px] uppercase tracking-widest text-chrome-400 font-data mb-1">{label}</p>
                <p className={`font-data text-xl font-bold ${cls || 'text-white'}`}>{value}</p>
              </div>
            );
            return (
              <div className="glass p-6 rounded-2xl chrome-border animate-in slide-in-from-bottom-2 duration-300">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-4 border-b border-white/5">
                  <div>
                    <h2 className="font-header text-lg font-bold text-gradient uppercase tracking-tight">Break-Even Analysis</h2>
                    <p className="font-data text-xs text-chrome-400 mt-1">If a break-even stop had been used on every BE-tagged trade — is it worth it?</p>
                  </div>
                  <span className="font-data text-xs text-chrome-400">{tagged.length} BE-tagged of {filteredTrades.length}</span>
                </div>
                {tagged.length === 0 ? (
                  <p className="text-sm text-chrome-400 font-data py-4">Tag trades with <span className="text-win font-bold">BE</span> — open a trade (click a row) and hit the <span className="text-win font-bold">BE</span> button, or toggle "BE Would Trigger" while logging. Then this compares your results with vs without a break-even stop.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                      <Cell label="Net BE Impact" value={`${net >= 0 ? '+' : '-'}$${Math.abs(net).toFixed(0)}`} cls={net > 0 ? 'text-win' : net < 0 ? 'text-loss' : 'text-white'} />
                      <Cell label="Total P&L — No BE" value={`${withoutTotal >= 0 ? '+' : '-'}$${Math.abs(withoutTotal).toFixed(0)}`} cls={withoutTotal >= 0 ? 'text-win' : 'text-loss'} />
                      <Cell label="Total P&L — With BE" value={`${withTotal >= 0 ? '+' : '-'}$${Math.abs(withTotal).toFixed(0)}`} cls={withTotal >= 0 ? 'text-win' : 'text-loss'} />
                      <Cell label="Win Rate" value={`${wr.toFixed(0)}% → ${wrBE.toFixed(0)}%`} />
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 mt-4 font-data text-xs">
                      <span className="text-chrome-400">Rescued <span className="text-win font-bold">{rescued.length}</span> losses <span className="text-win">(+${saved.toFixed(0)})</span></span>
                      <span className="text-chrome-400">Sacrificed <span className="text-loss font-bold">{sacrificed.length}</span> wins <span className="text-loss">(-${cost.toFixed(0)})</span></span>
                    </div>
                    <div className={`mt-4 p-3 rounded-xl border font-data text-sm ${net > 0 ? 'bg-win/10 border-win/30 text-win' : net < 0 ? 'bg-loss/10 border-loss/30 text-loss' : 'bg-white/5 border-white/10 text-chrome-300'}`}>
                      {net > 0
                        ? `★ Using a break-even would have made you +$${net.toFixed(0)} more — the rescued losses outweigh the sacrificed wins.`
                        : net < 0
                          ? `A break-even would have cost you $${Math.abs(net).toFixed(0)} — you'd sacrifice more in wins than you'd save in losses. Skip it.`
                          : 'A break-even would have made no net difference on these trades.'}
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in slide-in-from-bottom-4 duration-500">
            {/* Equity Curve Chart */}
            <div className="lg:col-span-2 glass p-6 rounded-2xl chrome-border h-[400px] flex flex-col">
              <h3 className="font-header font-semibold text-lg text-gradient mb-6">Matrix Equity Curve</h3>
              <div className="flex-1 w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={equityData}>
                    <defs>
                      <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="name" stroke="#9ca3af" fontSize={10} tickLine={false} axisLine={false} />
                    <YAxis stroke="#9ca3af" fontSize={10} tickLine={false} axisLine={false} domain={['auto', 'auto']} tickFormatter={(val) => `$${val}`} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0a0a0ae6', border: '1px solid #ffffff1a', borderRadius: '12px' }}
                      itemStyle={{ color: '#fff', fontFamily: 'IBM Plex Mono' }}
                      labelStyle={{ color: '#9ca3af', fontFamily: 'IBM Plex Mono', marginBottom: '8px' }}
                      formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Equity']}
                    />
                    <Area type="natural" dataKey="equity" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#equityGradient)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Secondary Metrics & AI Alerts */}
            <div className="space-y-6">
              <div className="glass p-6 rounded-2xl chrome-border grid grid-cols-2 gap-4">
                 <div>
                   <p className="font-data text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Gross Prft</p>
                   <p className="font-data text-lg font-bold text-win">${metrics.grossProfit.toFixed(2)}</p>
                 </div>
                 <div>
                   <p className="font-data text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Gross Loss</p>
                   <p className="font-data text-lg font-bold text-loss">-${metrics.grossLoss.toFixed(2)}</p>
                 </div>
                 <div>
                   <p className="font-data text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Peak Eqty</p>
                   <p className="font-data text-lg font-bold text-white">${metrics.peakEquity.toFixed(2)}</p>
                 </div>
                  <div>
                   <p className="font-data text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Total Valid</p>
                   <p className="font-data text-lg font-bold text-white">{metrics.totalValid}</p>
                 </div>
              </div>

              <div className="glass p-6 rounded-2xl chrome-border space-y-4">
                 <h3 className="font-data text-xs uppercase tracking-widest text-chrome-400 flex items-center gap-2"><Target className="w-4 h-4 text-win" /> Matrix Edge Definer</h3>
                 {metrics.totalValid > 0 ? (
                   <div className="space-y-4">
                     <div className="bg-chrome-900/50 border border-white/5 p-4 rounded-xl shadow-[0_0_15_rgba(255,255,255,0.05)]">
                       <h4 className="font-header text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Most Profitable Trait</h4>
                       <p className="text-xl font-data text-white">{metrics.bestCat}</p>
                     </div>
                     <div className="bg-chrome-900/50 border border-white/5 p-4 rounded-xl shadow-[0_0_15_rgba(255,255,255,0.05)]">
                       <h4 className="font-header text-[10px] uppercase tracking-widest text-chrome-400 mb-1">Highest Value Variance</h4>
                       <p className="text-xl font-data text-white">{metrics.bestDay}s</p>
                     </div>
                   </div>
                 ) : (
                    <div className="p-4 rounded-xl flex gap-3 opacity-50 border border-dashed border-white/20">
                      <p className="text-xs text-chrome-400 font-data">Not enough strict execution data to define statistical edge.</p>
                    </div>
                 )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="glass py-20 px-4 rounded-2xl chrome-border border-dashed text-center flex flex-col items-center animate-in fade-in">
          <Filter className="w-10 h-10 text-chrome-400 mb-4 opacity-50" />
          <h3 className="font-header text-xl font-bold text-white">No Matched Executions</h3>
          <p className="text-chrome-400 font-data mt-2">Zero trades exist representing the exact combination of parameters you selected.</p>
        </div>
      )}

    </div>
  );
}
