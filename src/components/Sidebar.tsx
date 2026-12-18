import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { 
  List, 
  LineChart, 
  Calendar, 
  Settings as SettingsIcon,
  X,
  ChevronDown,
  Plus,
  Compass,
  Globe
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTradeContext } from '../context/TradeContext';
import type { XauStrategy } from '../types';
import { timezoneOffsetLabel } from '../lib/timezone';

const NAV_ITEMS = [
  { name: 'Executions', path: '/', icon: List },
  { name: 'Global Overview', path: '/overview', icon: Compass },
  { name: 'Analytics Matrix', path: '/performance', icon: LineChart },
  { name: 'P&L Calendar', path: '/calendar', icon: Calendar },
  { name: 'Settings', path: '/settings', icon: SettingsIcon },
];

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

export function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const { settings, switchAccount, createAccount } = useTradeContext();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountType, setNewAccountType] = useState<'Live' | 'Demo' | 'Challenge'>('Demo');
  const [newAccountInstrument, setNewAccountInstrument] = useState<'US100' | 'XAUUSD'>('US100');
  const [newAccountStrategy, setNewAccountStrategy] = useState<XauStrategy>('MACD');
  const [newAccountRisk, setNewAccountRisk] = useState('50');
  const [newAccountLockedRr, setNewAccountLockedRr] = useState('1');
  const [newAccountTimezone, setNewAccountTimezone] = useState('8');

  const sidebarVariants = {
    open: { x: 0, opacity: 1 },
    closed: { x: '-100%', opacity: 0 },
  };

  const handleCreateAccount = async () => {
    if (!newAccountName.trim()) return;
    const risk = parseFloat(newAccountRisk);
    const lockedRr = parseFloat(newAccountLockedRr);
    if (newAccountInstrument === 'XAUUSD' && newAccountStrategy === 'SNR' && (!Number.isFinite(lockedRr) || lockedRr <= 0)) {
      alert('Locked Max RR must be greater than 0.');
      return;
    }
    const tz = parseFloat(newAccountTimezone);
    await createAccount(
      newAccountName.trim(),
      newAccountType,
      newAccountInstrument,
      newAccountStrategy,
      (newAccountStrategy === 'SNR' || newAccountStrategy === 'Swing') && risk > 0 ? risk : settings?.riskPerTrade,
      newAccountStrategy === 'SNR' ? lockedRr : undefined,
      Number.isFinite(tz) ? tz : 8
    );
    setNewAccountName('');
    setNewAccountInstrument('US100');
    setNewAccountStrategy('MACD');
    setNewAccountRisk(String(settings?.riskPerTrade ?? 50));
    setNewAccountLockedRr('1');
    setNewAccountTimezone('8');
    setIsCreating(false);
    setIsDropdownOpen(false);
  };

  const isMaster = settings?.activeAccountId === 'master';
  const activeAccount = isMaster 
    ? { id: 'master', name: 'Master Logger', type: 'Global' }
    : settings?.accounts.find(a => a.id === settings?.activeAccountId) || settings?.accounts[0];

  const SidebarContent = () => (
    <div className="flex flex-col h-full w-64 glass border-r-white/5 shadow-2xl z-50">
      <div className="flex items-center justify-between p-6">
        <h1 className="font-header text-2xl tracking-tighter text-gradient uppercase font-bold">
          Tradelog.
        </h1>
        <button className="md:hidden text-chrome-400 hover:text-white" onClick={() => setIsOpen(false)}>
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 relative">
         <button 
           onClick={() => setIsDropdownOpen(!isDropdownOpen)}
           className="w-full bg-chrome-900 border border-white/10 rounded-xl p-3 flex items-center justify-between hover:border-white/20 transition-all font-data text-left shadow-inner"
         >
           <div>
             <p className="text-[10px] text-chrome-400 uppercase tracking-widest mb-0.5">Active Portfolio</p>
             <p className="text-sm font-bold text-white truncate max-w-[150px]">{activeAccount?.name || 'Loading...'}</p>
             <p className={`text-[10px] uppercase tracking-widest mt-1 w-max px-1.5 py-0.5 rounded shadow-sm ${
               activeAccount?.type === 'Live' ? 'bg-win/20 text-win' : 
               activeAccount?.type === 'Global' ? 'bg-white text-black' :
               activeAccount?.type === 'Challenge' ? 'bg-regret/20 text-regret' : 
               'bg-white/10 text-white'
             }`}>{activeAccount?.type || 'Portfolio'}</p>
           </div>
           <ChevronDown className={`w-4 h-4 text-chrome-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
         </button>

         <AnimatePresence>
           {isDropdownOpen && (
             <motion.div 
               initial={{ opacity: 0, y: -10 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, y: -10 }}
               className="absolute top-full left-4 right-4 mt-2 bg-chrome-950 border border-white/10 rounded-xl shadow-2xl z-50 overflow-hidden"
             >
                <div className="max-h-[300px] overflow-y-auto">
                  <div className="mb-2">
                    <button 
                      onClick={() => { switchAccount('master'); setIsDropdownOpen(false); }}
                      className={`w-full text-left px-4 py-3 text-sm font-data hover:bg-white/10 transition-colors flex justify-between items-center ${
                        settings?.activeAccountId === 'master' ? 'bg-white/10 text-white font-bold' : 'text-chrome-400'
                      }`}
                    >
                      <span className="truncate flex items-center gap-2"><Globe className="w-4 h-4 text-white/50" /> Master Global Logger</span>
                      {settings?.activeAccountId === 'master' && <div className="w-1.5 h-1.5 rounded-full bg-win"></div>}
                    </button>
                  </div>
                  {(['Live', 'Challenge', 'Demo'] as const).map(type => {
                    const typedAccounts = settings?.accounts.filter(a => a.type === type) || [];
                    if (typedAccounts.length === 0) return null;
                    return (
                      <div key={type} className="mb-2">
                        <div className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest text-chrome-400 bg-white/5 border-y border-white/5">
                          {type} Accounts
                        </div>
                        {typedAccounts.map(acc => (
                           <button 
                             key={acc.id}
                             onClick={() => { switchAccount(acc.id); setIsDropdownOpen(false); }}
                             className={`w-full text-left px-4 py-3 text-sm font-data hover:bg-white/10 transition-colors flex justify-between items-center ${
                               settings?.activeAccountId === acc.id ? 'bg-white/10 text-white font-bold' : 'text-chrome-400'
                             }`}
                           >
                             <span className="truncate">{acc.name}</span>
                             {settings?.activeAccountId === acc.id && <div className="w-1.5 h-1.5 rounded-full bg-win"></div>}
                           </button>
                        ))}
                      </div>
                    );
                  })}
                </div>
               
               {isCreating ? (
                 <div className="p-3 bg-chrome-900 border-t border-white/10 space-y-3">
                    <input 
                      type="text" 
                      placeholder="Portfolio Name..." 
                      value={newAccountName}
                      onChange={e => setNewAccountName(e.target.value)}
                      className="w-full bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-xs font-data text-white focus:border-white/30 outline-none" 
                    />
                    <select 
                      value={newAccountType} 
                      onChange={e => setNewAccountType(e.target.value as any)}
                      className="w-full bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-xs font-data text-white focus:border-white/30 outline-none"
                    >
                      <option>Demo</option><option>Challenge</option><option>Live</option>
                    </select>
                    <div className="flex gap-1 bg-chrome-950 border border-white/10 rounded-lg p-1">
                      {(['US100', 'XAUUSD'] as const).map(inst => (
                        <button
                          key={inst}
                          type="button"
                          onClick={() => setNewAccountInstrument(inst)}
                          className={`flex-1 rounded-md py-1.5 text-[11px] font-data font-bold transition-all ${newAccountInstrument === inst ? 'bg-white/10 text-white shadow-sm' : 'text-chrome-400 hover:text-white'}`}
                        >
                          {inst}
                        </button>
                      ))}
                    </div>
                    {newAccountInstrument === 'XAUUSD' && (
                      <div className="space-y-2">
                        <label className="block text-[10px] text-chrome-400 uppercase tracking-widest font-data">Gold Strategy</label>
                        <div className="flex gap-1 bg-chrome-950 border border-white/10 rounded-lg p-1">
                          {(['MACD', 'SNR', 'Swing'] as const).map(strategy => (
                            <button
                              key={strategy}
                              type="button"
                              onClick={() => setNewAccountStrategy(strategy)}
                              className={`min-h-10 flex-1 rounded-md px-2 text-[11px] font-data font-bold transition-all ${newAccountStrategy === strategy ? 'bg-white/10 text-white shadow-sm' : 'text-chrome-400 hover:text-white'}`}
                            >
                              {strategy}
                            </button>
                          ))}
                        </div>
                        {(newAccountStrategy === 'SNR' || newAccountStrategy === 'Swing') && (
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block space-y-1 text-[10px] text-chrome-400 uppercase tracking-widest font-data">
                              Fixed Risk (USD)
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={newAccountRisk}
                                onChange={e => setNewAccountRisk(e.target.value)}
                                className="min-h-10 w-full bg-chrome-950 border border-white/10 rounded-lg px-3 text-xs font-data text-white focus:border-white/30 outline-none"
                              />
                            </label>
                            {newAccountStrategy === 'SNR' && <label className="block space-y-1 text-[10px] text-chrome-400 uppercase tracking-widest font-data">
                               Locked Max RR
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                 value={newAccountLockedRr}
                                 onChange={e => setNewAccountLockedRr(e.target.value)}
                                className="min-h-10 w-full bg-chrome-950 border border-white/10 rounded-lg px-3 text-xs font-data text-white focus:border-white/30 outline-none"
                              />
                            </label>}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="space-y-2">
                      <label className="block text-[10px] text-chrome-400 uppercase tracking-widest font-data">Log Timezone</label>
                      <select
                        value={newAccountTimezone}
                        onChange={e => setNewAccountTimezone(e.target.value)}
                        className="w-full bg-chrome-950 border border-white/10 rounded-lg px-3 py-2 text-xs font-data text-white focus:border-white/30 outline-none"
                      >
                        <option value="-4">New York (UTC-4)</option>
                        <option value="-5">New York EST (UTC-5)</option>
                        <option value="0">UTC (UTC+0)</option>
                        <option value="8">Kuala Lumpur / MYT (UTC+8)</option>
                        <option disabled>──────────</option>
                        {[-12,-11,-10,-9,-8,-7,-6,-3,-2,-1,1,2,3,4,5,6,7,9,10,11,12].map(off => (
                          <option key={`new-tz-${off}`} value={String(off)}>{timezoneOffsetLabel(off)}</option>
                        ))}
                      </select>
                      <p className="text-[9px] text-chrome-500 font-data">This locks the clock for every trade in this portfolio.</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={handleCreateAccount} className="flex-1 bg-white text-black py-1.5 rounded-lg text-xs font-bold hover:bg-chrome-400 transition-colors">Save</button>
                      <button onClick={() => setIsCreating(false)} className="flex-1 bg-white/10 text-white py-1.5 rounded-lg text-xs hover:bg-white/20 transition-colors">Cancel</button>
                    </div>
                 </div>
               ) : (
                  <button 
                    onClick={() => { setNewAccountRisk(String(settings?.riskPerTrade ?? 50)); setNewAccountLockedRr('1'); setIsCreating(true); }}
                   className="w-full p-3 bg-chrome-900/50 hover:bg-chrome-900 text-white text-xs font-data border-t border-white/10 flex items-center gap-2 transition-colors"
                 >
                   <Plus className="w-3 h-3" /> Create New Portfolio
                 </button>
               )}
             </motion.div>
           )}
         </AnimatePresence>
      </div>
      
      <nav className="flex-1 px-4 space-y-2 mt-6 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.name}
              to={item.path}
              onClick={() => setIsOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 font-body text-sm font-medium ${
                  isActive 
                  ? 'bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10' 
                  : 'text-chrome-400 hover:bg-white/5 hover:text-white border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              {item.name}
            </NavLink>
          );
        })}
      </nav>
      <div className="p-6 mt-auto">
        <div className="text-[10px] text-chrome-600 font-data uppercase tracking-[0.2em] text-center border-t border-white/5 pt-4">
          Local edition
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden md:block h-screen sticky top-0 relative z-50">
        {SidebarContent()}
      </div>

      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-chrome-950/90 z-40 md:hidden"
            />
            <motion.div
              initial="closed"
              animate="open"
              exit="closed"
              variants={sidebarVariants}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 z-50 md:hidden"
              style={{ willChange: 'transform, opacity' }}
            >
              {SidebarContent()}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
