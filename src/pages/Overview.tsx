import { useTradeContext } from '../context/TradeContext';
import { Target, Activity, LayoutGrid, Globe, Zap, CheckCircle2 } from 'lucide-react';

export default function Overview() {
  const { allTrades, settings, isLoading } = useTradeContext() as any;

  if (isLoading) return <div className="animate-pulse text-chrome-400 text-center mt-20 font-data">Compiling macro analytics...</div>;
  if (!allTrades || allTrades.length === 0) return <div className="text-chrome-400 text-center mt-20 font-data animate-in fade-in">No macro data available.</div>;

  // --- Global Calculations ---
  let totalEquity = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let winsCount = 0;
  let lossesCount = 0;

  const dayPnl: Record<string, number> = {};
  const catPnl: Record<string, number> = {};

  const activeAccounts = settings?.accounts?.map((a: any) => a.id) || [];

  allTrades.forEach((t: any) => {
    if (!activeAccounts.includes(t.accountId)) return;

    totalEquity += t.pipsUsd;
    if (t.pipsUsd > 0) grossProfit += t.pipsUsd;
    if (t.pipsUsd < 0) grossLoss += Math.abs(t.pipsUsd);
    
    // Strict Win Rate Math
    if (t.outcome === 'Win') winsCount++;
    if (t.outcome === 'Lose') lossesCount++;

    // Edge Definer Data — weekday in trade's logged timezone
    const off = typeof (t as any).timezoneOffset === 'number' ? (t as any).timezoneOffset : 8;
    const day = new Date(new Date(t.timestamp).getTime() + off * 3600000).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    dayPnl[day] = (dayPnl[day] || 0) + t.pipsUsd;

    t.categories?.forEach((c: string) => {
      catPnl[c] = (catPnl[c] || 0) + t.pipsUsd;
    });
  });

  const validTrades = winsCount + lossesCount;
  const globalWinRate = validTrades > 0 ? (winsCount / validTrades) * 100 : 0;
  const globalProfitFactor = grossLoss > 0 ? (grossProfit / grossLoss) : (grossProfit > 0 ? 999 : 0);

  // Find Best Edges
  const bestDay = Object.keys(dayPnl).length ? Object.keys(dayPnl).reduce((a, b) => dayPnl[a] > dayPnl[b] ? a : b) : 'N/A';
  const bestCat = Object.keys(catPnl).length ? Object.keys(catPnl).reduce((a, b) => catPnl[a] > catPnl[b] ? a : b) : 'N/A';

  // --- Portfolio Capsules Calculations ---
  const renderCapsule = (acc: any) => {
    const accTrades = allTrades.filter((t: any) => t.accountId === acc.id);
    let pnl = 0;
    let wins = 0;
    let losses = 0;
    
    accTrades.forEach((t: any) => {
      pnl += t.pipsUsd;
      if (t.outcome === 'Win') wins++;
      if (t.outcome === 'Lose') losses++;
    });
    
    const valid = wins + losses;
    const wr = valid > 0 ? (wins / valid) * 100 : 0;

    return (
      <div key={acc.id} className="min-w-[280px] p-5 glass border border-white/10 rounded-2xl chrome-border shrink-0 hover:border-white/20 transition-colors">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h4 className="font-header font-bold text-white tracking-tight">{acc.name}</h4>
            <span className={`text-[10px] uppercase font-data px-1.5 py-0.5 rounded mt-1 inline-block ${
               acc.type === 'Live' ? 'bg-win/20 text-win' : 
               acc.type === 'Challenge' ? 'bg-regret/20 text-regret' : 
               'bg-white/10 text-white'
             }`}>{acc.type}</span>
          </div>
          <span className="text-chrome-400 text-xs font-data">{accTrades.length} Trades</span>
        </div>
        <div className="flex justify-between items-end">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-chrome-400 font-data mb-1">Win Rate</p>
            <p className="font-data font-bold text-white">{wr.toFixed(1)}%</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-widest text-chrome-400 font-data mb-1">Net PNL</p>
            <p className={`font-data font-bold ${pnl >= 0 ? 'text-win' : 'text-loss'}`}>
              {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
            </p>
          </div>
        </div>
      </div>
    );
  };

  const MetricCard = ({ title, value, unit = '', icon: Icon, trend }: any) => (
    <div className="glass p-6 rounded-2xl chrome-border relative overflow-hidden">
      <div className="absolute -right-6 -top-6 opacity-5">
        <Icon className="w-32 h-32" />
      </div>
      <div className="flex items-start justify-between mb-4 relative z-10">
        <h3 className="font-data text-xs uppercase tracking-widest text-chrome-400">{title}</h3>
        <Icon className={`w-5 h-5 ${trend === 'up' ? 'text-win' : trend === 'down' ? 'text-loss' : 'text-chrome-400'}`} />
      </div>
      <p className="font-data text-2xl font-bold text-white relative z-10">
        {value} <span className="text-xl text-chrome-400">{unit}</span>
      </p>
    </div>
  );

  return (
    <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-20">
      
      {/* Portfolio Capsules Section */}
      <section>
        <div className="flex items-center gap-3 mb-4 pl-2">
          <LayoutGrid className="w-5 h-5 text-chrome-400" />
          <h2 className="font-header text-lg font-bold tracking-tight uppercase">Isolated Portfolios</h2>
        </div>
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
          {settings?.accounts?.map(renderCapsule)}
        </div>
      </section>

      {/* Global Section */}
      <section className="space-y-6">
        <div className="flex items-center gap-3 mb-6 pl-2">
          <Globe className="w-5 h-5 text-chrome-400" />
          <h2 className="font-header text-lg font-bold tracking-tight uppercase text-gradient">Global Network Data</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <MetricCard title="Total Network PNL" value={totalEquity >= 0 ? `+$${totalEquity.toFixed(2)}` : `-$${Math.abs(totalEquity).toFixed(2)}`} trend={totalEquity >= 0 ? 'up' : 'down'} icon={Activity} />
          <MetricCard title="Global Win Rate" value={globalWinRate.toFixed(1)} unit="%" trend={globalWinRate > 50 ? 'up' : 'down'} icon={Target} />
          <MetricCard title="Macro Profit Factor" value={globalProfitFactor.toFixed(2)} trend={globalProfitFactor > 1.5 ? 'up' : 'down'} icon={Zap} />
        </div>

        {/* System Edge Definer Replacement */}
        <div className="glass p-6 md:p-10 rounded-2xl chrome-border mt-6 relative overflow-hidden">
           <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-win/0 via-win to-win/0 opacity-50"></div>
           
           <h3 className="font-header text-xl font-bold text-gradient mb-8 flex items-center gap-3">
             <Zap className="w-6 h-6 text-win" /> System Core Edge Finder
           </h3>

           <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
             
             <div className="bg-chrome-900/50 rounded-2xl p-6 border border-white/5">
                <span className="text-[10px] text-chrome-400 uppercase tracking-widest font-data block mb-2">Most Profitable Trait</span>
                <p className="text-2xl font-bold text-white tracking-tight flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-win" /> {bestCat}
                </p>
                <div className="mt-4 text-sm font-data text-chrome-400 leading-relaxed">
                  Mathematical scanning indicates that focusing your capital on <strong>{bestCat}</strong> setups generates the highest gross yield across your entire network.
                </div>
             </div>

             <div className="bg-chrome-900/50 rounded-2xl p-6 border border-white/5">
                <span className="text-[10px] text-chrome-400 uppercase tracking-widest font-data block mb-2">Highest Value Variance</span>
                <p className="text-2xl font-bold text-white tracking-tight flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-win" /> {bestDay}
                </p>
                <div className="mt-4 text-sm font-data text-chrome-400 leading-relaxed">
                  Execution data proves that <strong>{bestDay}s</strong> hold the highest cumulative value distribution for your specific operational edge.
                </div>
             </div>

           </div>
        </div>

      </section>

    </div>
  );
}
