export type XauStrategy = 'MACD' | 'SNR' | 'Swing';

/** What price did on a Swing trade (two TPs; 50% off at TP1; trail = TP1 level). */
export type SwingPath = 'sl' | 'tp2' | 'entry-tp2' | 'tp1' | 'entry';

export interface TradeSection {
  id: string;
  title: string;
  options: string[];
  colors?: Record<string, string>;
}

export type SnrFormSectionId =
  | 'foundations'
  | 'categories'
  | 'confirmation'
  | 'conditions'
  | 'timeframe'
  | 'confluence'
  | 'maxRr'
  | 'pnl'
  | 'be'
  | 'regret'
  | `custom:${string}`;

export type SnrFormSectionWidth = 4 | 6 | 8 | 12;
export type SnrFormSectionHeight = 'compact' | 'regular' | 'tall';

export interface SnrFormLayoutItem {
  id: SnrFormSectionId;
  width: SnrFormSectionWidth;
  height: SnrFormSectionHeight;
}

export interface Account {
  id: string;
  name: string;
  type: 'Live' | 'Demo' | 'Challenge';
  instrument?: 'US100' | 'XAUUSD'; // Trading mode. Undefined = US100 (legacy accounts).
  strategy?: XauStrategy; // XAUUSD only. Undefined on an existing XAU portfolio means MACD.
  riskPerTrade?: number; // Fixed SNR/Swing risk in USD; MACD keeps its existing $100 R-unit.
  defaultWinRr?: number; // Legacy storage key: SNR Max RR preselected for new trades and no-hover wins. Never an outcome threshold.
  defaultCategories?: string[]; // Categories preselected for new trades in this portfolio.
  timezoneOffset?: number; // Hours offset from UTC for logging, e.g., -4 NY, 8 MYT, 0 UTC. Undefined = 8 (legacy MYT).
  defaultTimeframe?: string; // SNR timeframe locked for new trades, e.g., "1m" for entry TF. Undefined = not locked.
  defaultEntryTimeframe?: string | null; // SNR multi-TF entry TF, null = single TF mode
  createdAt: string;
  startingBalance?: number;
}

export interface Trade {
  id: string;
  userId: string; // Local journal compatibility identifier
  accountId: string; // Ties execution to specific file system account
  timestamp: string; // ISO string: exit/close for MACD, entry time for SNR and US100.
  createdAt?: string; // ISO String of when it was actually logged
  pair: 'US100' | 'XAUUSD';
  tradeType: 'Long' | 'Short';
  trend: 'Bull' | 'Bear' | 'Ranging';
  outcome: 'Win' | 'Lose' | 'Break even' | 'Break even win' | 'Break even loss' | 'Missed' | 'Faded';
  categories: string[]; // e.g., ['Continuation', 'Judas Swing']
  foundations?: string[]; // SNR-only structural basis, kept separate from setup categories.
  confirmations?: string[]; // SNR-only entry confirmation. New trades use one choice; migration preserves legacy dual selections.
  customSections?: Record<string, string[]>; // User-defined SNR multi-select sections, keyed by stable section id.
  grade: 'A+' | 'A' | 'B' | 'C' | 'F';
  rr: number; // XAUUSD Max RR Reached. SNR outcome is recorded independently; MACD retains its automatic 2R rule.
  reachedRr?: number; // Legacy MACD losses: how far price ran up before reversing (target analysis).
  pipsUsd: number; // PNL in dollars
  testers: string[]; // Array of conditions met
  timeframe?: string; // XAUUSD: trade timeframe e.g. '15m', '1h', '1d', '1w'
  entryTimeframe?: string | null; // Optional SNR multi-TF entry chart; timeframe remains the structure/signal TF.
  entryTimestamp?: string | null; // MACD entry; SNR intentionally leaves this null because timestamp is its entry.
  tfShifted?: boolean; // Times already shifted candle-open -> close (new trades + migrated ones); prevents double-shift
  durationOverride?: number | null; // XAUUSD: manual duration in days; overrides entry->exit derivation
  tzLocked?: boolean; // Opt-out of the timezone auto-fix: this trade's offset is final (e.g. pre-flip UTC-4 trades after a lock change to +8)
  confluence: string; // Text notes
  regret: boolean; // Did the trader regret this?
  beTag?: boolean; // Analysis-only: a break-even stop would have made this a $0 trade (does NOT change pipsUsd/outcome)
  beLabel?: 'BEW' | 'BEL' | null; // Legacy Swing BE label (replaced by swingPath on 2026-12-15); still shown on old trades.
  swingTp1Rr?: number; // Swing: typed RR of TP1 (50% closes there; also the trail level)
  swingTp2Rr?: number; // Swing: typed RR of TP2 (the rest)
  swingPath?: SwingPath; // Swing: what price did after entry (see SWING_PATHS)
  swingSlAfterEntry?: boolean; // Swing 'entry' path only: price then went on to the original SL (hold-stop comparison)
  zeroFloat?: boolean; // 0 Float: entered with no float/wait — instant vs waiting to enter
  mistakes: string[]; // Moved SL too early, FOMO, etc.
  imageUrl: string; // Link to TradingView screenshot (single per tweaks)
  timeRange?: string; // Optional field for filtering data by 30-min blocks
  starred?: boolean; // Starred execution for highlighting
  timezoneOffset?: number; // Hours offset from UTC used when logging (e.g., -4 NY, 8 MYT). For display/session.
}

export interface UserSettings {
  riskPerTrade: number;
  accounts: Account[];
  activeAccountId: string;
  savedViews: Array<{
    id: string;
    name: string;
    filters: Partial<Trade>;
  }>;
  customCategories: string[];
  customGrades: string[];
  customTesters: string[];
  customMistakes: string[]; // Regret explanations
  xauCategories?: string[]; // XAUUSD-mode categories (share categoryColors)
  xauTesters?: string[]; // XAUUSD-mode conditions (share testerColors)
  snrCategories?: string[]; // SNR-only categories; intentionally separate from MACD.
  snrTesters?: string[]; // SNR-only conditions; intentionally separate from MACD.
  snrFoundations?: string[]; // SNR-only structural foundation choices.
  snrConfirmations?: string[]; // SNR-only entry confirmation choices.
  snrCustomSections?: TradeSection[]; // User-defined SNR multi-select sections.
  snrFormLayout?: SnrFormLayoutItem[]; // User-arranged SNR Log Execution section order and size.
  snrConfirmationMigrationVersion?: number; // One-time historical Conditions -> Confirmation migration marker.
  snrTimeframes?: string[]; // Editable SNR timeframe choices.
  snrRrTiers?: number[]; // Editable SNR Max RR buttons; SNR outcome is recorded independently.
  swingCategories?: string[]; // Swing-only lists, all user-filled and independent from MACD/SNR.
  swingTesters?: string[];
  swingFoundations?: string[];
  swingTimeframes?: string[];
  outcomeColors?: Record<string, string>; // e.g., { 'Faded': '#8B4513' }
  categoryColors?: Record<string, string>; // Custom colors for categories
  testerColors?: Record<string, string>; // Custom colors for testers
  foundationColors?: Record<string, string>; // Custom colors for SNR foundations
  confirmationColors?: Record<string, string>; // Custom colors for SNR confirmations
  gradeColors?: Record<string, string>; // Custom hex colors for grades (A, B, C, F)
  bullColor?: string; // Custom color for Long/Bull trend
  bearColor?: string; // Custom color for Short/Bear trend
  sessionColors?: Record<string, string>; // Custom colors per trading session
  columnWidths?: number[]; // Persistent table column widths
  playbookRules?: string[]; // Hard rules
  playbookSetups?: Array<{ id: string; title: string; imageUrl: string }>; // Perfect examples
}
