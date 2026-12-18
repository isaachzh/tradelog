import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Maximize2, Minimize2, ZoomIn, ZoomOut, Trash2, Edit3, PanelRightClose, PanelRightOpen, GripVertical, ExternalLink, Star } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Trade } from '../types';
import { useTradeContext } from '../context/TradeContext';
import { timeframeLabel } from '../lib/tradeDefaults';
import { SWING_PATHS } from '../lib/tradeMath';
import { formatDateTimeInTimezone, timezoneOffsetLabel } from '../lib/timezone';

interface Props {
  isOpen: boolean;
  trade: Trade | null;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  hasNext: boolean;
  hasPrev: boolean;
  onEdit: (trade: Trade) => void;
}

export function TradeReview({ isOpen, trade, onClose, onNext, onPrev, hasNext, hasPrev, onEdit }: Props) {
  const { deleteTrade, updateTrade, settings } = useTradeContext();
  const [zenMode, setZenMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [showZenPanel, setShowZenPanel] = useState(false);
  const [isFullscreenImage, setIsFullscreenImage] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  
  // Detect mobile vs desktop — must be a state so it triggers re-render on resize
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Custom Slidable Resizer State
  const [sidebarPercent, setSidebarPercent] = useState(32);
  const [isDraggingSidebar, setIsDraggingSidebar] = useState(false);

  // Reset states when changing trade
  useEffect(() => {
    setZoom(1);
    setShowZenPanel(false);
  }, [trade]);

  // Sidebar Drag Hook
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingSidebar) return;
      // Calculate % based on window width
      const newPercent = 100 - (e.clientX / window.innerWidth) * 100;
      setSidebarPercent(Math.max(20, Math.min(50, newPercent))); // Clamp between 20% and 50%
    };
    const handleMouseUp = () => setIsDraggingSidebar(false);

    if (isDraggingSidebar) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    } else {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSidebar]);

  // Global keybinds
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      // Never hijack keystrokes aimed at a form control — the edit form opens on
      // top of this overlay, so arrows/Escape must stay inside the field.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && hasNext) onNext();
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, hasNext, hasPrev, onClose, onNext, onPrev]);

  if (!isOpen || !trade) return null;

  const handleDelete = async () => {
    if (window.confirm("Are you sure you want to permanently delete this execution?")) {
      await deleteTrade(trade.id);
      onClose();
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.deltaY > 0) setZoom(z => Math.max(0.5, z - 0.1));
    else setZoom(z => Math.min(5, z + 0.1));
  };

  const isWin = Number.isFinite(trade.pipsUsd) && trade.pipsUsd > 0;
  const isLoss = Number.isFinite(trade.pipsUsd) && trade.pipsUsd < 0;
  const safePnl = Number.isFinite(trade.pipsUsd) ? trade.pipsUsd : 0;

  const SidebarContent = () => (
    <div className="p-6 md:p-8 space-y-6 h-full text-left bg-chrome-950/95 backdrop-blur-xl border-l border-white/5 shadow-[-10px_0_30px_rgba(0,0,0,0.5)] overflow-y-auto w-full">
       <div className="flex items-center justify-between">
         <div className="flex items-center gap-3">
           <h2 className="font-header text-2xl font-bold tracking-tight">{trade.pair}</h2>
              <span 
                   className="px-2 py-1 text-[10px] rounded border font-bold uppercase tracking-wider"
                   style={{ 
                     backgroundColor: `${(settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#ffffff'))}15`,
                     color: (settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#94a3b8')) || '#94a3b8',
                     borderColor: `${(settings?.outcomeColors?.[trade.outcome] || (trade.outcome === 'Break even win' ? '#065f46' : trade.outcome === 'Break even loss' ? '#991b1b' : '#ffffff'))}25`
                   }}
                >
                  {trade.outcome === 'Break even win' ? 'BEW' : trade.outcome === 'Break even loss' ? 'BEL' : trade.outcome}
             </span>
             {trade.swingPath && <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] border border-white/20 font-bold text-chrome-300" title="What price did (Swing)">{SWING_PATHS.find(p => p.id === trade.swingPath)?.label}</span>}
             {trade.beLabel && <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] border border-dashed border-white/30 font-bold text-chrome-300" title="Break-even label only, the outcome stays the real result">{trade.beLabel}</span>}
         </div>
       </div>
        <p className="font-data text-chrome-400 text-sm border-b border-white/5 pb-4">
          {formatDateTimeInTimezone(trade.timestamp, typeof (trade as any).timezoneOffset === 'number' ? (trade as any).timezoneOffset : 8, { withWeekday: true })} <span className="text-chrome-600 text-xs">• {timezoneOffsetLabel(typeof (trade as any).timezoneOffset === 'number' ? (trade as any).timezoneOffset : 8)}</span>
        </p>

       <div className="grid grid-cols-2 gap-4">
          <div className="bg-chrome-900 border border-white/5 rounded-2xl p-4">
            <p className="font-data text-xs uppercase tracking-widest text-chrome-400 mb-1">PNL</p>
            <p className={`font-data text-xl font-bold ${isWin ? 'text-win tracking-tighter' : isLoss ? 'text-loss tracking-tighter' : 'text-white'}`}>
              {isWin ? '+' : ''}{safePnl.toFixed(2)}
            </p>
          </div>
         <div className="bg-chrome-900 border border-white/5 rounded-2xl p-4">
           <p className="font-data text-xs uppercase tracking-widest text-chrome-400 mb-1">Target RR</p>
           <p className="font-data text-xl font-bold text-white tracking-tighter">{trade.rr}R</p>
         </div>
         <div className="bg-chrome-900 border border-white/5 rounded-2xl p-4">
           <p className="font-data text-xs uppercase tracking-widest text-chrome-400 mb-1">Type</p>
           <p className="font-data text-xl font-bold text-white tracking-tighter">{trade.tradeType}</p>
         </div>
         <div className="bg-chrome-900 border border-white/5 rounded-2xl p-4">
           <p className="font-data text-xs uppercase tracking-widest text-chrome-400 mb-1">Grade</p>
           <p className="font-data text-xl font-bold text-white tracking-tighter">{trade.grade}</p>
         </div>
       </div>

       {trade.regret && (
         <div className="bg-regret/10 border border-regret/20 rounded-2xl p-4">
           <h3 className="font-header text-regret text-sm font-semibold flex items-center gap-2 mb-2">
             <span className="w-1.5 h-1.5 rounded-full bg-regret"></span> Regretted Setup
           </h3>
           {trade.mistakes?.length > 0 && (
             <div className="flex flex-wrap gap-1.5 mt-2">
               {trade.mistakes.map(m => (
                 <span key={m} className="px-2 py-0.5 bg-regret/20 text-regret rounded text-[10px] uppercase tracking-wider font-bold">{m}</span>
               ))}
             </div>
           )}
         </div>
       )}

       <div className="space-y-4 border-t border-white/5 pt-4">
         <div className="bg-chrome-900 border border-white/5 rounded-2xl p-4 space-y-2 text-sm">
           <div className="flex justify-between">
             <span className="text-chrome-400">Trend</span>
             <span 
                className="font-medium uppercase tracking-widest text-[10px] font-bold"
                style={{ color: trade.trend === 'Bull' ? (settings?.bullColor || 'var(--color-bull)') : trade.trend === 'Bear' ? (settings?.bearColor || 'var(--color-bear)') : '#ffffff' }}
              >
                {trade.trend}
              </span>
           </div>
           {(trade.timeframe || trade.entryTimeframe) && (
             <div className="flex justify-between border-t border-white/5 pt-2 mt-2">
               <span className="text-chrome-400">Timeframe</span>
               <span className="text-bull font-data text-xs font-medium">{timeframeLabel(trade)}</span>
             </div>
           )}
           {trade.foundations && trade.foundations.length > 0 && (
             <div className="flex flex-col gap-1 items-end border-t border-white/5 pt-2 mt-2">
               <span className="text-chrome-400 text-xs uppercase tracking-widest font-data">Foundations</span>
               <div className="flex flex-wrap gap-1 justify-end max-w-[240px]">
                 {trade.foundations.map((foundation: string) => (
                   <span
                     key={foundation}
                     className="px-2 py-0.5 rounded border text-[10px] uppercase tracking-wider font-bold"
                     style={{
                       backgroundColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}15`,
                       color: settings?.foundationColors?.[foundation] || '#94a3b8',
                       borderColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}25`
                     }}
                   >
                     {foundation}
                   </span>
                 ))}
               </div>
             </div>
           )}
            <div className="flex flex-col gap-1 items-end">
              <span className="text-chrome-400 text-xs uppercase tracking-widest font-data">Categories</span>
              <div className="flex flex-wrap gap-1 justify-end max-w-[200px]">
                {trade.categories?.map((cat: string, i: number) => (
                  <span 
                    key={i} 
                    className="px-2 py-0.5 rounded border text-[10px] uppercase tracking-wider font-bold"
                    style={{ 
                      backgroundColor: `${settings?.categoryColors?.[cat] || '#ffffff'}15`,
                      color: settings?.categoryColors?.[cat] || '#94a3b8',
                      borderColor: `${settings?.categoryColors?.[cat] || '#ffffff'}25`
                    }}
                  >
                    {cat}
                  </span>
                )) || <span className="text-chrome-600">—</span>}
              </div>
            </div>
            <div className="flex justify-between border-t border-white/5 pt-2 mt-2">
              <span className="text-chrome-400">RR Multiplier</span>
              <span className="text-white font-medium">{trade.rr}R</span>
            </div>
            {trade.zeroFloat && (
              <div className="flex justify-between border-t border-white/5 pt-2 mt-2">
                <span className="text-chrome-400">Float</span>
                <span className="text-bull font-bold text-xs px-2 py-0.5 rounded bg-bull/15 border border-bull/30">0 Float</span>
              </div>
            )}
          </div>
        </div>

        {trade.testers?.length > 0 && (
         <div className="space-y-2">
           <h3 className="font-data text-[10px] uppercase tracking-widest text-chrome-400">Testers Conflating</h3>
           <div className="flex flex-wrap gap-2">
             {trade.testers.map(t => (
               <span 
                 key={t} 
                 className="px-2 py-1 rounded border text-[10px] uppercase tracking-wider font-bold"
                 style={{ 
                   backgroundColor: `${settings?.testerColors?.[t] || '#ffffff'}15`,
                   color: settings?.testerColors?.[t] || '#94a3b8',
                   borderColor: `${settings?.testerColors?.[t] || '#ffffff'}25`
                 }}
               >
                 {t}
               </span>
             ))}
           </div>
         </div>
       )}

       {(settings?.snrCustomSections ?? []).map(section => {
         const selected = trade.customSections?.[section.id] ?? [];
         if (!selected.length) return null;
         return (
           <div key={section.id} className="space-y-2">
             <h3 className="font-data text-[10px] uppercase tracking-widest text-chrome-400">{section.title}</h3>
             <div className="flex flex-wrap gap-2">
               {selected.map(option => {
                 const color = section.colors?.[option] || '#94a3b8';
                 return (
                   <span key={option} className="rounded border px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ backgroundColor: `${color}15`, color, borderColor: `${color}25` }}>
                     {option}
                   </span>
                 );
               })}
             </div>
           </div>
         );
       })}

       {trade.confluence && (
         <div className="space-y-2 rounded-xl border border-white/10 bg-chrome-900/70 p-4">
           <h3 className="font-data text-[10px] uppercase tracking-widest text-chrome-400">Journal Notes</h3>
           <p className="whitespace-pre-wrap break-words text-sm leading-6 text-chrome-200">
             {trade.confluence}
           </p>
         </div>
       )}

       <button 
         onClick={() => { setZenMode(!zenMode); setShowZenPanel(false); }} 
         className="w-full mt-6 py-3 bg-chrome-900 border border-white/10 rounded-xl transition-colors hover:bg-white/10 text-white shadow-md flex items-center justify-center gap-2 font-data text-xs uppercase tracking-widest font-bold"
         title="Toggle Zen Mode"
       >
         {zenMode ? <><Minimize2 className="w-4 h-4" /> Exit Zen Mode</> : <><Maximize2 className="w-4 h-4" /> Enter Zen Mode</>}
       </button>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-chrome-950/95" onClick={onClose} />

      {/* Absolute Fullscreen Image Lightbox */}
      <AnimatePresence>
        {isFullscreenImage && trade.imageUrl && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[99999] bg-chrome-950 flex flex-col items-center justify-center p-2"
          >
            <div className="absolute top-4 right-4 z-50 flex gap-4">
               <button onClick={() => window.open(trade.imageUrl, '_blank')} className="p-3 bg-white/10 rounded-full text-white hover:bg-white/30 backdrop-blur-md">
                 <ExternalLink className="w-5 h-5" />
               </button>
               <button onClick={() => setIsFullscreenImage(false)} className="p-3 bg-white/10 rounded-full text-white hover:bg-loss/80 backdrop-blur-md">
                 <X className="w-6 h-6" />
               </button>
            </div>
            <div className="w-full h-full overflow-auto flex items-center justify-center touch-pan-x touch-pan-y">
               <img src={trade.imageUrl} alt="Fullscreen Trade" className="max-w-[150vw] max-h-[150vh] object-contain rounded" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Reviewer Container: stacks vertically on mobile, side-by-side on desktop */}
      <div className="relative w-full h-[100dvh] flex shadow-2xl animate-in fade-in duration-300 overflow-hidden"
        style={{ flexDirection: isMobile ? 'column' : 'row' }}
      >
        
        {/* Left Side: Chart Section */}
        <div 
          className="relative flex items-center justify-center overflow-hidden transition-all duration-300"
          style={{ 
            height: isMobile ? '55%' : '100%',
            width: isMobile ? '100%' : (zenMode ? (showZenPanel ? `calc(100% - ${sidebarPercent}vw)` : '100%') : `${100 - sidebarPercent}%`)
          }}
        >
          
          {/* Top Bar Over Image */}
          <div className="absolute top-4 left-4 right-4 flex justify-between items-center z-20 pointer-events-none">
            
            <div className="flex gap-2 pointer-events-auto">
              {hasPrev && (
                <button onClick={onPrev} className="p-3 glass rounded-xl hover:bg-white/10 transition-colors">
                  <ChevronLeft className="w-5 h-5 text-white" />
                </button>
              )}
              {hasNext && (
                <button onClick={onNext} className="p-3 glass rounded-xl hover:bg-white/10 transition-colors">
                  <ChevronRight className="w-5 h-5 text-white" />
                </button>
              )}
            </div>

            <div className="flex gap-3 pointer-events-auto">
              {/* CRUD Ops */}
              <div className="flex gap-2 mr-4 border-r border-white/10 pr-4">
                <button onClick={() => updateTrade({ ...trade, starred: !trade.starred })} className={`p-3 glass rounded-xl transition-colors ${trade.starred ? 'text-win bg-win/10 border-win/30 shadow-[0_0_15px_rgba(16,185,129,0.3)]' : 'text-chrome-400 hover:text-white hover:bg-white/10'}`} title={trade.starred ? "Unstar Execution" : "Star Execution"}>
                  <Star className={`w-4 h-4 ${trade.starred ? 'fill-win' : ''}`} />
                </button>
                <button onClick={() => updateTrade({ ...trade, beTag: !trade.beTag })} className={`px-3 glass rounded-xl transition-colors text-xs font-data font-bold ${trade.beTag ? 'text-win bg-win/10 border-win/30' : 'text-chrome-400 hover:text-white hover:bg-white/10'}`} title="BE Would Trigger — analysis only (loss→$0, win→$0)">
                  BE
                </button>
                <button onClick={() => updateTrade({ ...trade, zeroFloat: !trade.zeroFloat })} className={`px-3 glass rounded-xl transition-colors text-xs font-data font-bold ${trade.zeroFloat ? 'text-bull bg-bull/10 border-bull/30' : 'text-chrome-400 hover:text-white hover:bg-white/10'}`} title="0 Float — entered instantly with no float/wait">
                  0 Float
                </button>
                <button onClick={() => onEdit(trade)} className="p-3 glass rounded-xl text-chrome-400 hover:text-white hover:bg-white/10 transition-colors" title="Edit Execution">
                  <Edit3 className="w-4 h-4" />
                </button>
                <button onClick={handleDelete} className="p-3 glass rounded-xl text-chrome-400 hover:text-loss hover:bg-loss/10 hover:border-loss/30 transition-colors" title="Delete Execution">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="glass px-2 py-1 rounded-xl flex items-center gap-1">
                 <button onClick={() => setZoom(z => Math.max(0.5, z - 0.2))} className="p-2 hover:bg-white/10 rounded-lg text-chrome-400 hover:text-white transition-colors">
                   <ZoomOut className="w-4 h-4" />
                 </button>
                 <span className="font-data text-xs text-center w-12 text-chrome-400">{(zoom * 100).toFixed(0)}%</span>
                 <button onClick={() => setZoom(z => Math.min(5, z + 0.2))} className="p-2 hover:bg-white/10 rounded-lg text-chrome-400 hover:text-white transition-colors">
                   <ZoomIn className="w-4 h-4" />
                 </button>
              </div>

              <button 
                onClick={() => { setZenMode(!zenMode); setShowZenPanel(false); }} 
                className={`p-3 glass rounded-xl transition-all ${zenMode ? 'bg-white/20 text-white shadow-[0_0_15px_rgba(255,255,255,0.1)] border-white/30' : 'hover:bg-white/10 text-chrome-400 hover:text-white'}`}
                title="Toggle Zen Mode"
              >
                {zenMode ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
              </button>
              <button onClick={onClose} className="p-3 glass rounded-xl hover:bg-white/10 transition-colors text-chrome-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Chart Image Viewer with Static Frame (No Ping Pong Drag) */}
          {trade.imageUrl ? (
             <div 
               onWheel={handleWheel}
               className="w-full h-full flex items-center justify-center p-4 md:p-12 overflow-hidden cursor-grab active:cursor-grabbing"
             >
                <motion.img 
                  drag // Kept for pan ability
                  dragMomentum={false} // DESTROYS PING PONG SCROLL COMPLETELY (Instant deadstop)
                  dragConstraints={{ left: -1000, right: 1000, top: -1000, bottom: 1000 }} // Wide bounds let you pan visually
                  src={trade.imageUrl} 
                  alt="Trade Chart" 
                  className="w-full h-full object-contain rounded-lg shadow-2xl cursor-grab active:cursor-grabbing"
                  animate={{ scale: zoom }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                />
                <button 
                  onClick={() => setIsFullscreenImage(true)}
                  className="absolute bottom-6 right-6 p-4 glass bg-chrome-950/80 rounded-2xl text-white hover:bg-white hover:text-black transition-colors shadow-2xl z-40 hidden md:flex items-center gap-2"
                >
                  <Maximize2 className="w-5 h-5" /> <span className="font-header text-sm font-bold tracking-widest uppercase">HD View</span>
                </button>
                <button 
                  onClick={() => setIsFullscreenImage(true)}
                  className="absolute bottom-4 right-4 p-4 glass bg-chrome-950/90 rounded-2xl text-white hover:bg-white transition-colors shadow-2xl z-40 md:hidden flex items-center justify-center"
                >
                  <Maximize2 className="w-6 h-6" />
                </button>
             </div>
          ) : (
            <div className="text-chrome-400 font-data flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full border border-white/10 flex items-center justify-center border-dashed">
                <X className="w-6 h-6 opacity-30" />
              </div>
              No TradingView link provided.
            </div>
          )}

          {/* Zen Mode Floating Bubble Expansion */}
          <AnimatePresence>
            {zenMode && !showZenPanel && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                drag 
                dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
                dragMomentum={false}
                onClick={() => { setZenMode(false); setShowZenPanel(false); }}
                className="absolute bottom-4 left-4 md:bottom-10 md:left-10 glass bg-chrome-950/95 rounded-2xl md:rounded-3xl p-3 md:p-6 chrome-border cursor-pointer hover:bg-chrome-950 hover:border-white/30 transition-colors shadow-[0_15px_50px_rgba(0,0,0,0.9)] z-30 min-w-0 md:min-w-[320px] max-w-[calc(100vw-32px)]"
              >
                <div className="flex items-center justify-between mb-4 pointer-events-none">
                  <div className="flex items-center gap-3">
                     <span className="font-header font-bold text-base tracking-widest text-white text-shadow-glow uppercase">{trade.pair}</span>
                     <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-widest ${trade.grade.includes('A') ? 'bg-win/20 text-win' : 'bg-white/10 text-white'}`}>{trade.grade} Grade</span>
                  </div>
                  {showZenPanel ? <PanelRightClose className="w-5 h-5 text-chrome-400" /> : <PanelRightOpen className="w-5 h-5 text-white animate-pulse" />}
                </div>

                <div className="pointer-events-none border-t border-white/10 pt-4">
                   <h3 className={`text-2xl md:text-4xl font-data font-bold tracking-tighter text-shadow-glow ${isWin ? 'text-win' : isLoss ? 'text-loss' : 'text-white'}`}>
                      {isWin ? '+' : ''}{safePnl.toFixed(2)} USD
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-3 text-[10px] uppercase font-data font-bold text-chrome-300">
                      <span className="bg-chrome-900 border border-white/5 px-2 py-1 rounded shadow-sm">{trade.rr}R</span>
                      <span className="bg-chrome-900 border border-white/10 px-2 py-1 rounded shadow-sm">{trade.tradeType}</span>
                      {(trade.timeframe || trade.entryTimeframe) && <span className="bg-bull/10 border border-bull/20 px-2 py-1 rounded shadow-sm text-bull">{timeframeLabel(trade)}</span>}
                      <span 
                        className="bg-chrome-900 border border-white/10 px-2 py-1 rounded shadow-sm"
                        style={{ color: trade.trend === 'Bull' ? (settings?.bullColor || 'var(--color-bull)') : trade.trend === 'Bear' ? (settings?.bearColor || 'var(--color-bear)') : 'inherit' }}
                      >
                        {trade.trend} Trend
                      </span>
                    </div>
                    {trade.foundations && trade.foundations.length > 0 && (
                     <div className="flex flex-wrap gap-2 mt-4">
                        {trade.foundations.map(foundation => (
                          <span
                            key={foundation}
                            className="px-2 py-0.5 text-[10px] rounded border uppercase tracking-wider font-bold"
                            style={{
                              backgroundColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}15`,
                              color: settings?.foundationColors?.[foundation] || '#94a3b8',
                              borderColor: `${settings?.foundationColors?.[foundation] || '#ffffff'}25`
                            }}
                          >
                            {foundation}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 mt-4">
                      {trade.categories?.map((cat: string, i: number) => (
                        <span 
                          key={i} 
                          className="px-2 py-0.5 text-[10px] rounded border uppercase tracking-wider font-bold"
                          style={{ 
                            backgroundColor: `${settings?.categoryColors?.[cat] || '#ffffff'}15`,
                            color: settings?.categoryColors?.[cat] || '#94a3b8',
                            borderColor: `${settings?.categoryColors?.[cat] || '#ffffff'}25`
                          }}
                        >
                          {cat}
                        </span>
                      ))}
                     </div>
                     {(settings?.snrCustomSections ?? []).map(section => {
                       const selected = trade.customSections?.[section.id] ?? [];
                       if (!selected.length) return null;
                       return (
                         <div key={section.id} className="mt-4">
                           <div className="mb-1 text-[9px] font-data uppercase tracking-widest text-chrome-500">{section.title}</div>
                           <div className="flex flex-wrap gap-2">
                             {selected.map(option => {
                               const color = section.colors?.[option] || '#94a3b8';
                               return <span key={option} className="rounded border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider" style={{ backgroundColor: `${color}15`, color, borderColor: `${color}25` }}>{option}</span>;
                             })}
                           </div>
                         </div>
                       );
                     })}
                 </div>
              </motion.div>
            )}
          </AnimatePresence>

        </div>

        {/* Floating Slidable Side Panel in Zen Mode */}
        <AnimatePresence>
          {zenMode && showZenPanel && (
            <motion.div
              initial={{ x: '100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute top-0 bottom-0 right-0 bg-chrome-950/98 z-20 border-l border-white/10 shadow-[0_0_50px_rgba(0,0,0,0.8)]"
              style={{ width: `${sidebarPercent}vw`, willChange: 'transform, opacity' }} 
            >
               <SidebarContent />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Resizer Handle (Only visible when ZenMode is off structure) */}
        {!zenMode && (
          <div 
            onMouseDown={() => setIsDraggingSidebar(true)}
            className="hidden md:flex w-2 cursor-col-resize hover:bg-white/20 transition-colors bg-chrome-900 z-50 flex-col items-center justify-center group"
          >
             <GripVertical className="w-4 h-4 text-white/30 group-hover:text-white transition-opacity opacity-0 group-hover:opacity-100" />
          </div>
        )}

        {/* Right Side: Data Rail */}
        {!zenMode && (
          <div 
            className="overflow-y-auto relative z-10 transition-all duration-300"
            style={{
              height: isMobile ? '45%' : '100%',
              width: isMobile ? '100%' : `${sidebarPercent}%`
            }}
          >
            <SidebarContent />
          </div>
        )}

      </div>
    </div>,
    document.body
  );
}
