import { createContext, useContext, useState, useEffect } from 'react';
import { localScreenshot } from '../lib/screenshotPreview';
import type { ReactNode } from 'react';
import type { Trade, UserSettings, Account, XauStrategy } from '../types';
import { DEFAULT_SNR_CONFIRMATIONS, DEFAULT_SNR_FORM_LAYOUT, DEFAULT_SNR_FOUNDATIONS, removeLabelEverywhere, renameLabelEverywhere } from '../lib/tradeDefaults';
import type { RenamableLabelField } from '../lib/tradeDefaults';

interface TradeContextState {
  trades: Trade[]; // Filtered by active account
  allTrades: Trade[]; // Unfiltered for aggregate analytics
  settings: UserSettings;
  isLoading: boolean;
  addTrade: (trade: Omit<Trade, 'id' | 'userId' | 'accountId'>) => Promise<void>;
  bulkAddTrades: (trades: Omit<Trade, 'id' | 'userId' | 'accountId'>[]) => Promise<void>;
  updateTrade: (trade: Trade) => Promise<void>;
  bulkUpdateTrades: (trades: Trade[]) => Promise<void>;
  deleteTrade: (id: string) => Promise<void>;
  bulkDeleteTrades: (ids: string[]) => Promise<void>;
  updateSettings: (settings: Partial<UserSettings>) => Promise<void>;
  renameLabel: (field: RenamableLabelField, from: string, to: string) => Promise<void>;
  deleteLabel: (field: RenamableLabelField, value: string) => Promise<void>;
  switchAccount: (accountId: string) => Promise<void>;
  createAccount: (name: string, type: 'Live' | 'Demo' | 'Challenge', instrument: 'US100' | 'XAUUSD', strategy?: XauStrategy, riskPerTrade?: number, lockedRr?: number, timezoneOffset?: number) => Promise<void>;
  duplicateAccount: (sourceId: string, newName: string) => Promise<number>;
  deleteAccount: (id: string) => Promise<void>;
}

const defaultAccount: Account = { 
  id: 'default', 
  name: 'Local Journal', 
  type: 'Demo',
  instrument: 'XAUUSD',
  strategy: 'SNR', 
  timezoneOffset: 8,
  createdAt: new Date().toISOString(),
  startingBalance: 0
};

const defaultSettings: UserSettings = {
  riskPerTrade: 50,
  accounts: [defaultAccount],
  activeAccountId: 'default',
  savedViews: [],
  customCategories: ['Continuation', 'Reversal', 'Judas Swing', 'Not Following Bias'],
  customGrades: ['A+', 'A', 'B', 'C', 'F'],
  customTesters: ['Late Trade', 'TP Too Deep', 'Tiny gap inversion', 'Long opposing wicks', 'Bad structure', 'Continuation at ATH', 'SMT', 'No IFVG'],
  customMistakes: ['Moved SL too early', 'FOMO Entry', 'Over-leveraged', "Didn't wait for inversion"],
  // Starter categories are editable in Settings.
  xauCategories: ['Macd Rebounce', 'Divergence', 'Normal Cross'],
  xauTesters: ['2nd divergence', '3 divergence', 'low normal cross', 'mid normal cross', 'high normal cross', '1st cross', '2nd cross', '3rd cross', '1st rebounded', '2nd rebounded', '3rd rebounded'],
  snrCategories: [],
  snrTesters: [],
  snrFoundations: DEFAULT_SNR_FOUNDATIONS,
  snrConfirmations: DEFAULT_SNR_CONFIRMATIONS,
  snrCustomSections: [],
  snrFormLayout: DEFAULT_SNR_FORM_LAYOUT,
  snrConfirmationMigrationVersion: 1,
  snrTimeframes: ['1m', '3m', '5m', '15m'],
  snrRrTiers: [1, 1.5, 2, 2.5, 3],
  outcomeColors: {
    'Win': '#10b981',
    'Lose': '#f43f5e',
    'Break even': '#94a3b8',
    'Break even win': '#34d399',
    'Break even loss': '#fb7185',
    'Missed': '#64748b',
    'Faded': '#8b4513'
  },
  sessionColors: {
    'Asia': '#3b82f6',
    'Asia-London': '#a855f7',
    'London': '#f97316',
    'London-NY': '#eab308',
    'NY': '#4ade80'
  }
};

type Journal = { settings: UserSettings, trades: Trade[] };
const storageKey = 'tradelog-local-v1';
const TradeContext = createContext<TradeContextState | undefined>(undefined);

function localImages(journal: Journal): Journal {
  return { ...journal, trades: journal.trades.map(trade => ({
    ...trade, imageUrl: localScreenshot(trade.imageUrl),
  })) };
}

function readJournal(): Journal {
  const stored = localStorage.getItem(storageKey);
  if (!stored) return { settings: structuredClone(defaultSettings), trades: [] };
  const journal = JSON.parse(stored) as Journal;
  if (!Array.isArray(journal.trades) || !journal.settings?.accounts?.length) {
    throw new Error('Local journal data could not be read');
  }
  return localImages(journal);
}

export function TradeProvider({ children }: { children: ReactNode }) {
  const [journal, setJournal] = useState(readJournal);
  const { settings, trades: allTrades } = journal;

  useEffect(() => {
    const reload = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setJournal(readJournal());
    };
    window.addEventListener('storage', reload);
    return () => window.removeEventListener('storage', reload);
  }, []);

  function commit(change: (current: Journal) => Journal) {
    const next = localImages(change(readJournal()));
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      throw new Error('TradeLog could not save to this browser. Check available local storage and try again.');
    }
    setJournal(next);
  }

  async function bulkAddTrades(rows: Omit<Trade, 'id' | 'userId' | 'accountId'>[]) {
    commit(current => {
      const accountId = current.settings.activeAccountId;
      if (!current.settings.accounts.some(account => account.id === accountId)) {
        throw new Error('Select a portfolio before logging trades.');
      }
      const added = rows.map(t => ({
        ...t, id: crypto.randomUUID(), userId: 'local', accountId, tfShifted: true,
        createdAt: new Date().toISOString(),
      }));
      return { ...current, trades: [...added, ...current.trades] };
    });
  }

  async function addTrade(trade: Omit<Trade, 'id' | 'userId' | 'accountId'>) {
    await bulkAddTrades([trade]);
  }

  async function bulkUpdateTrades(updates: Trade[]) {
    const byId = new Map(updates.map(trade => [trade.id, trade]));
    commit(current => ({ ...current, trades: current.trades.map(t => byId.get(t.id) ?? t) }));
  }

  async function updateTrade(trade: Trade) {
    await bulkUpdateTrades([trade]);
  }

  async function bulkDeleteTrades(ids: string[]) {
    const remove = new Set(ids);
    commit(current => ({ ...current, trades: current.trades.filter(t => !remove.has(t.id)) }));
  }

  async function deleteTrade(id: string) {
    await bulkDeleteTrades([id]);
  }

  async function updateSettings(updates: Partial<UserSettings>) {
    commit(current => ({ ...current, settings: { ...current.settings, ...updates } }));
  }

  async function renameLabel(field: RenamableLabelField, from: string, to: string) {
    commit(current => {
      const changed = renameLabelEverywhere(current.settings, current.trades, field, from, to);
      const byId = new Map(changed.trades.map(trade => [trade.id, trade]));
      return { settings: { ...current.settings, ...changed.settings }, trades: current.trades.map(t => byId.get(t.id) ?? t) };
    });
  }

  async function deleteLabel(field: RenamableLabelField, value: string) {
    commit(current => {
      const changed = removeLabelEverywhere(current.settings, current.trades, field, value);
      const byId = new Map(changed.trades.map(trade => [trade.id, trade]));
      return { settings: { ...current.settings, ...changed.settings }, trades: current.trades.map(t => byId.get(t.id) ?? t) };
    });
  }

  async function switchAccount(accountId: string) {
    await updateSettings({ activeAccountId: accountId });
  }

  async function createAccount(name: string, type: Account['type'], instrument: 'US100' | 'XAUUSD', strategy: XauStrategy = 'MACD', riskPerTrade?: number, lockedRr?: number, timezoneOffset = 0) {
    const account: Account = {
      id: crypto.randomUUID(), name, type, instrument,
      ...(instrument === 'XAUUSD' ? { strategy } : {}),
      ...(instrument === 'XAUUSD' && (strategy === 'SNR' || strategy === 'Swing') && riskPerTrade && riskPerTrade > 0 ? { riskPerTrade } : {}),
      ...(instrument === 'XAUUSD' && strategy === 'SNR' ? { defaultWinRr: lockedRr && lockedRr > 0 ? lockedRr : 1 } : {}),
      timezoneOffset, createdAt: new Date().toISOString(), startingBalance: 0,
    };
    commit(current => ({
      ...current,
      settings: { ...current.settings, accounts: [...current.settings.accounts, account], activeAccountId: account.id },
    }));
  }

  async function duplicateAccount(id: string, name: string) {
    let copied = 0;
    commit(current => {
      const source = current.settings.accounts.find(account => account.id === id);
      if (!source) throw new Error('Source portfolio does not exist');
      const account = { ...source, id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
      const trades = current.trades.filter(t => t.accountId === id).map(t => ({
        ...t, id: crypto.randomUUID(), accountId: account.id,
      }));
      copied = trades.length;
      return {
        settings: { ...current.settings, accounts: [...current.settings.accounts, account], activeAccountId: account.id },
        trades: [...trades, ...current.trades],
      };
    });
    return copied;
  }

  async function deleteAccount(id: string) {
    commit(current => {
      const accounts = current.settings.accounts.filter(account => account.id !== id);
      if (!accounts.length) throw new Error('Cannot delete the only portfolio');
      const activeAccountId = current.settings.activeAccountId === id ? accounts[0].id : current.settings.activeAccountId;
      return { settings: { ...current.settings, accounts, activeAccountId }, trades: current.trades.filter(t => t.accountId !== id) };
    });
  }

  const active = settings.accounts.find(account => account.id === settings.activeAccountId);
  const trades = (settings.activeAccountId === 'master' ? allTrades : allTrades.filter(t => t.accountId === settings.activeAccountId))
    .slice()
    .sort((a, b) => Date.parse(active?.type === 'Demo' ? b.createdAt ?? b.timestamp : b.timestamp)
                    - Date.parse(active?.type === 'Demo' ? a.createdAt ?? a.timestamp : a.timestamp));
  const value: TradeContextState = {
    trades, allTrades, settings, isLoading: false,
    addTrade, bulkAddTrades, updateTrade, bulkUpdateTrades, deleteTrade, bulkDeleteTrades,
    updateSettings, renameLabel, deleteLabel, switchAccount, createAccount, duplicateAccount, deleteAccount,
  };

  return <TradeContext.Provider value={value}>{children}</TradeContext.Provider>;
}

export function useTradeContext() {
  const context = useContext(TradeContext);
  if (!context) throw new Error('useTradeContext must be used within TradeProvider');
  return context;
}
