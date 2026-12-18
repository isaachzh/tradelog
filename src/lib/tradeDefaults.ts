import type { Account, SnrFormLayoutItem, SnrFormSectionHeight, SnrFormSectionId, SnrFormSectionWidth, Trade, TradeSection, UserSettings, XauStrategy } from '../types';

export type RenamableLabelField = 'customCategories' | 'customTesters' | 'xauCategories' | 'xauTesters' | 'snrCategories' | 'snrTesters' | 'snrFoundations' | 'swingCategories' | 'swingTesters' | 'swingFoundations';

export const MACD_TIMEFRAMES = ['15m', '30m', '45m', '1h', '2h', '3h', '4h', '6h', '12h', '1d', '2d', '3d', '4d', '6d', '1w'];
export const DEFAULT_SNR_TIMEFRAMES = ['1m', '3m', '5m', '15m'];
export const DEFAULT_SNR_FOUNDATIONS = ['HTF SNR', 'LTF SNR', 'HTF SBR', 'LTF SBR', 'HTF Trend Line', 'LTF Trend Line'];
export const DEFAULT_SNR_CONFIRMATIONS = ['Breakout Pullback', 'SBR'];
export const MACD_RR_TIERS = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
export const DEFAULT_SNR_RR_TIERS = [1, 1.5, 2, 2.5, 3];

export const DEFAULT_SNR_FORM_LAYOUT: SnrFormLayoutItem[] = [
  { id: 'foundations', width: 6, height: 'regular' },
  { id: 'categories', width: 6, height: 'regular' },
  { id: 'confirmation', width: 6, height: 'compact' },
  { id: 'conditions', width: 6, height: 'regular' },
  { id: 'maxRr', width: 6, height: 'compact' },
  { id: 'confluence', width: 6, height: 'compact' },
  { id: 'timeframe', width: 6, height: 'compact' },
  { id: 'pnl', width: 6, height: 'compact' },
  { id: 'be', width: 6, height: 'compact' },
  { id: 'regret', width: 6, height: 'compact' }
];

const SNR_LAYOUT_WIDTHS: SnrFormSectionWidth[] = [4, 6, 8, 12];
const SNR_LAYOUT_HEIGHTS: SnrFormSectionHeight[] = ['compact', 'regular', 'tall'];

function isSnrLayoutWidth(value: unknown): value is SnrFormSectionWidth {
  return typeof value === 'number' && SNR_LAYOUT_WIDTHS.includes(value as SnrFormSectionWidth);
}

function isSnrLayoutHeight(value: unknown): value is SnrFormSectionHeight {
  return typeof value === 'string' && SNR_LAYOUT_HEIGHTS.includes(value as SnrFormSectionHeight);
}

function customLayoutItem(section: TradeSection): SnrFormLayoutItem {
  return { id: `custom:${section.id}`, width: 6, height: 'compact' };
}

/**
 * Sanitize the user-editable grid without losing saved order. CSS Grid performs the final fit:
 * items whose widths exceed the 12-column row wrap to the next line instead of overlapping.
 */
export function normalizeSnrFormLayout(
  saved: readonly SnrFormLayoutItem[] | null | undefined,
  customSections: readonly TradeSection[] = []
): SnrFormLayoutItem[] {
  const defaults = [...DEFAULT_SNR_FORM_LAYOUT];
  const custom = customSections.map(customLayoutItem);
  const defaultOrder = [
    ...defaults.slice(0, 4),
    ...custom,
    ...defaults.slice(4)
  ];
  const knownIds = new Set(defaultOrder.map(item => item.id));
  const seen = new Set<SnrFormSectionId>();
  const normalized: SnrFormLayoutItem[] = [];

  for (const raw of saved ?? []) {
    if (!raw || !knownIds.has(raw.id) || seen.has(raw.id)) continue;
    seen.add(raw.id);
    const fallback = defaultOrder.find(item => item.id === raw.id) ?? { width: 6 as const, height: 'compact' as const };
    normalized.push({
      id: raw.id,
      width: isSnrLayoutWidth(raw.width) ? raw.width : fallback.width,
      height: isSnrLayoutHeight(raw.height) ? raw.height : fallback.height
    });
  }

  if (!normalized.length) return defaultOrder;

  for (let defaultIndex = 0; defaultIndex < defaultOrder.length; defaultIndex += 1) {
    const missing = defaultOrder[defaultIndex];
    if (seen.has(missing.id)) continue;
    const precedingIds = defaultOrder.slice(0, defaultIndex).map(item => item.id);
    let insertAt = -1;
    for (let index = normalized.length - 1; index >= 0; index -= 1) {
      if (precedingIds.includes(normalized[index].id)) {
        insertAt = index + 1;
        break;
      }
    }
    normalized.splice(insertAt < 0 ? 0 : insertAt, 0, missing);
    seen.add(missing.id);
  }

  return normalized;
}

function confirmationName(value: string): string | null {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key === 'breakoutpullback') return 'Breakout Pullback';
  if (key === 'sbr') return 'SBR';
  return null;
}

function uniqueLabels(values: readonly string[]): string[] {
  return values.filter((value, index) => values.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index);
}

function sameLabels(left: readonly string[] | undefined, right: readonly string[]): boolean {
  return (left?.length ?? 0) === right.length && right.every((value, index) => left?.[index] === value);
}

/** Move legacy SNR conditions into the dedicated Confirmation field without touching MACD history. */
export function migrateSnrConfirmations(
  settings: UserSettings,
  trades: readonly Trade[]
): { settings: Partial<UserSettings>; trades: Trade[] } {
  const accountIds = snrAccountIds(settings);
  const nextSettingsConfirmations = uniqueLabels([
    ...(settings.snrConfirmations ?? []),
    ...DEFAULT_SNR_CONFIRMATIONS
  ].map(value => confirmationName(value) ?? value));
  const legacyTesterColors = settings.testerColors ?? {};
  const confirmationColors = { ...(settings.confirmationColors ?? {}) };
  for (const [label, color] of Object.entries(legacyTesterColors)) {
    const canonical = confirmationName(label);
    if (canonical && !confirmationColors[canonical]) confirmationColors[canonical] = color;
  }
  const nextSnrTesters = (settings.snrTesters ?? []).filter(value => !confirmationName(value));

  const updatedTrades = trades.flatMap(trade => {
    if (!accountIds.has(trade.accountId)) return [];
    const moved = (trade.testers ?? []).map(confirmationName).filter((value): value is string => !!value);
    const existing = (trade.confirmations ?? []).map(value => confirmationName(value) ?? value);
    const confirmations = uniqueLabels([...existing, ...moved]);
    const testers = (trade.testers ?? []).filter(value => !confirmationName(value));
    if (sameLabels(trade.confirmations, confirmations) && sameLabels(trade.testers, testers)) return [];
    return [{ ...trade, confirmations, testers }];
  });

  return {
    settings: {
      snrConfirmations: nextSettingsConfirmations,
      snrTesters: nextSnrTesters,
      confirmationColors,
      snrFormLayout: normalizeSnrFormLayout(settings.snrFormLayout, settings.snrCustomSections),
      snrConfirmationMigrationVersion: 1
    },
    trades: updatedTrades
  };
}

/** Move one item without mutating the saved array. Out-of-range moves are a no-op. */
export function moveArrayItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

const CATEGORY_FIELDS: RenamableLabelField[] = ['customCategories', 'xauCategories', 'snrCategories', 'swingCategories'];
const TESTER_FIELDS: RenamableLabelField[] = ['customTesters', 'xauTesters', 'snrTesters', 'swingTesters'];
const FOUNDATION_FIELDS: RenamableLabelField[] = ['snrFoundations', 'swingFoundations'];

function accountUsesLabelField(account: Account | undefined, field: RenamableLabelField): boolean {
  if (field.startsWith('snr')) return xauStrategy(account) === 'SNR';
  if (field.startsWith('swing')) return xauStrategy(account) === 'Swing';
  if (field.startsWith('xau')) return xauStrategy(account) === 'MACD';
  return account?.instrument !== 'XAUUSD';
}

function replaceLabel(values: readonly string[] | undefined, from: string, to: string): string[] {
  const replaced = (values ?? []).map(value => value.toLowerCase() === from.toLowerCase() ? to : value);
  return replaced.filter((value, index) => replaced.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index);
}

/** Rename one saved label without splitting its history, portfolio defaults, or saved color. */
export function renameLabelEverywhere(
  settings: UserSettings,
  trades: readonly Trade[],
  field: RenamableLabelField,
  fromValue: string,
  toValue: string
): { settings: Partial<UserSettings>; trades: Trade[] } {
  const from = fromValue.trim();
  const to = toValue.trim();
  if (!from || !to) throw new Error('Label names cannot be empty.');

  const current = (settings[field] ?? []) as string[];
  const source = current.find(item => item.toLowerCase() === from.toLowerCase());
  if (!source) throw new Error(`“${from}” is no longer in this list.`);
  if (current.some(item => item !== source && item.toLowerCase() === to.toLowerCase())) {
    throw new Error(`“${to}” already exists in this list.`);
  }

  const nextList = current.map(item => item === source ? to : item);
  const isCategory = CATEGORY_FIELDS.includes(field);
  const isFoundation = FOUNDATION_FIELDS.includes(field);
  const valueKey: 'categories' | 'testers' | 'foundations' = isCategory ? 'categories' : isFoundation ? 'foundations' : 'testers';
  const accountById = new Map(settings.accounts.map(account => [account.id, account]));
  const affectedAccountIds = new Set(settings.accounts.filter(account => accountUsesLabelField(account, field)).map(account => account.id));
  const renamedTrades = trades
    .filter(trade => (affectedAccountIds.has(trade.accountId) || (!accountById.has(trade.accountId) && field.startsWith('custom')))
      && trade[valueKey]?.some(value => value.toLowerCase() === source.toLowerCase()))
    .map(trade => ({ ...trade, [valueKey]: replaceLabel(trade[valueKey], source, to) }));

  const accounts = isCategory
    ? settings.accounts.map(account => accountUsesLabelField(account, field)
      ? { ...account, defaultCategories: replaceLabel(account.defaultCategories, source, to) }
      : account)
    : settings.accounts;

  const colorField: 'categoryColors' | 'testerColors' | 'foundationColors' = isCategory ? 'categoryColors' : isFoundation ? 'foundationColors' : 'testerColors';
  const colors = { ...(settings[colorField] ?? {}) };
  if (colors[source] && !colors[to]) colors[to] = colors[source];
  const siblingFields = isCategory ? CATEGORY_FIELDS : isFoundation ? FOUNDATION_FIELDS : TESTER_FIELDS;
  const sourceStillUsed = siblingFields.some(sibling => {
    const values = sibling === field ? nextList : ((settings[sibling] ?? []) as string[]);
    return values.some(value => value.toLowerCase() === source.toLowerCase());
  });
  if (!sourceStillUsed) delete colors[source];

  return {
    settings: { [field]: nextList, accounts, [colorField]: colors },
    trades: renamedTrades
  };
}

/** Remove a saved label from its list, matching historical executions, defaults, and orphaned color. */
export function removeLabelEverywhere(
  settings: UserSettings,
  trades: readonly Trade[],
  field: RenamableLabelField,
  value: string
): { settings: Partial<UserSettings>; trades: Trade[] } {
  const target = value.trim();
  const current = (settings[field] ?? []) as string[];
  const source = current.find(item => item.toLowerCase() === target.toLowerCase());
  if (!source) return { settings: {}, trades: [] };

  const nextList = current.filter(item => item !== source);
  const isCategory = CATEGORY_FIELDS.includes(field);
  const isFoundation = FOUNDATION_FIELDS.includes(field);
  const valueKey: 'categories' | 'testers' | 'foundations' = isCategory ? 'categories' : isFoundation ? 'foundations' : 'testers';
  const accountById = new Map(settings.accounts.map(account => [account.id, account]));
  const affectedAccountIds = new Set(settings.accounts.filter(account => accountUsesLabelField(account, field)).map(account => account.id));
  const updatedTrades = trades
    .filter(trade => (affectedAccountIds.has(trade.accountId) || (!accountById.has(trade.accountId) && field.startsWith('custom')))
      && trade[valueKey]?.some(item => item.toLowerCase() === source.toLowerCase()))
    .map(trade => ({ ...trade, [valueKey]: (trade[valueKey] ?? []).filter(item => item.toLowerCase() !== source.toLowerCase()) }));

  const accounts = isCategory
    ? settings.accounts.map(account => accountUsesLabelField(account, field)
      ? { ...account, defaultCategories: (account.defaultCategories ?? []).filter(item => item.toLowerCase() !== source.toLowerCase()) }
      : account)
    : settings.accounts;

  const colorField: 'categoryColors' | 'testerColors' | 'foundationColors' = isCategory ? 'categoryColors' : isFoundation ? 'foundationColors' : 'testerColors';
  const colors = { ...(settings[colorField] ?? {}) };
  const siblingFields = isCategory ? CATEGORY_FIELDS : isFoundation ? FOUNDATION_FIELDS : TESTER_FIELDS;
  const sourceStillUsed = siblingFields.some(sibling => {
    const values = sibling === field ? nextList : ((settings[sibling] ?? []) as string[]);
    return values.some(item => item.toLowerCase() === source.toLowerCase());
  });
  if (!sourceStillUsed) delete colors[source];

  return {
    settings: { [field]: nextList, accounts, [colorField]: colors },
    trades: updatedTrades
  };
}

function snrAccountIds(settings: UserSettings): Set<string> {
  return new Set(settings.accounts.filter(account => xauStrategy(account) === 'SNR').map(account => account.id));
}

function findSection(sections: readonly TradeSection[], sectionId: string): TradeSection {
  const section = sections.find(item => item.id === sectionId);
  if (!section) throw new Error('This section no longer exists.');
  return section;
}

/** Rename one option while keeping the section id and all SNR execution history attached. */
export function renameCustomSectionOptionEverywhere(
  settings: UserSettings,
  trades: readonly Trade[],
  sectionId: string,
  fromValue: string,
  toValue: string
): { sections: TradeSection[]; trades: Trade[] } {
  const sections = settings.snrCustomSections ?? [];
  const section = findSection(sections, sectionId);
  const from = fromValue.trim();
  const to = toValue.trim();
  const source = section.options.find(option => option.toLowerCase() === from.toLowerCase());
  if (!source || !to) throw new Error('Option names cannot be empty.');
  if (section.options.some(option => option !== source && option.toLowerCase() === to.toLowerCase())) {
    throw new Error(`“${to}” already exists in this section.`);
  }
  const colors = { ...(section.colors ?? {}) };
  if (colors[source] && !colors[to]) colors[to] = colors[source];
  delete colors[source];
  const nextSections = sections.map(item => item.id === sectionId
    ? { ...item, options: item.options.map(option => option === source ? to : option), colors }
    : item);
  const accountIds = snrAccountIds(settings);
  const updatedTrades = trades
    .filter(trade => accountIds.has(trade.accountId) && trade.customSections?.[sectionId]?.some(option => option.toLowerCase() === source.toLowerCase()))
    .map(trade => ({
      ...trade,
      customSections: {
        ...(trade.customSections ?? {}),
        [sectionId]: replaceLabel(trade.customSections?.[sectionId], source, to)
      }
    }));
  return { sections: nextSections, trades: updatedTrades };
}

/** Delete one custom option from Settings and every SNR execution that used it. */
export function removeCustomSectionOptionEverywhere(
  settings: UserSettings,
  trades: readonly Trade[],
  sectionId: string,
  value: string
): { sections: TradeSection[]; trades: Trade[] } {
  const sections = settings.snrCustomSections ?? [];
  const section = findSection(sections, sectionId);
  const source = section.options.find(option => option.toLowerCase() === value.trim().toLowerCase());
  if (!source) return { sections: [...sections], trades: [] };
  const colors = { ...(section.colors ?? {}) };
  delete colors[source];
  const nextSections = sections.map(item => item.id === sectionId
    ? { ...item, options: item.options.filter(option => option !== source), colors }
    : item);
  const accountIds = snrAccountIds(settings);
  const updatedTrades = trades
    .filter(trade => accountIds.has(trade.accountId) && trade.customSections?.[sectionId]?.some(option => option.toLowerCase() === source.toLowerCase()))
    .map(trade => ({
      ...trade,
      customSections: {
        ...(trade.customSections ?? {}),
        [sectionId]: (trade.customSections?.[sectionId] ?? []).filter(option => option.toLowerCase() !== source.toLowerCase())
      }
    }));
  return { sections: nextSections, trades: updatedTrades };
}

/** Delete a whole custom section and clear its selections from matching historical executions. */
export function removeCustomSectionEverywhere(
  settings: UserSettings,
  trades: readonly Trade[],
  sectionId: string
): { sections: TradeSection[]; trades: Trade[] } {
  const sections = settings.snrCustomSections ?? [];
  findSection(sections, sectionId);
  const accountIds = snrAccountIds(settings);
  const updatedTrades = trades
    .filter(trade => accountIds.has(trade.accountId) && (trade.customSections?.[sectionId]?.length ?? 0) > 0)
    .map(trade => ({
      ...trade,
      customSections: { ...(trade.customSections ?? {}), [sectionId]: [] }
    }));
  return { sections: sections.filter(section => section.id !== sectionId), trades: updatedTrades };
}

/** Existing XAUUSD portfolios predate this field and are MACD by definition. */
export function xauStrategy(account: Account | undefined): XauStrategy | undefined {
  return account?.instrument === 'XAUUSD' ? (account.strategy ?? 'MACD') : undefined;
}

// Swing starts with empty lists on purpose: the user fills the Swing lists.
export function categoriesForAccount(settings: UserSettings | null | undefined, account: Account | undefined): string[] {
  if (xauStrategy(account) === 'SNR') return settings?.snrCategories ?? [];
  if (xauStrategy(account) === 'Swing') return settings?.swingCategories ?? [];
  if (account?.instrument === 'XAUUSD') return settings?.xauCategories ?? [];
  return settings?.customCategories ?? [];
}

export function testersForAccount(settings: UserSettings | null | undefined, account: Account | undefined): string[] {
  if (xauStrategy(account) === 'SNR') return settings?.snrTesters ?? [];
  if (xauStrategy(account) === 'Swing') return settings?.swingTesters ?? [];
  if (account?.instrument === 'XAUUSD') return settings?.xauTesters ?? [];
  return settings?.customTesters ?? [];
}

export function foundationsForAccount(settings: UserSettings | null | undefined, account: Account | undefined): string[] {
  if (xauStrategy(account) === 'Swing') return settings?.swingFoundations ?? [];
  return xauStrategy(account) === 'SNR' ? (settings?.snrFoundations ?? DEFAULT_SNR_FOUNDATIONS) : [];
}

export function timeframesForAccount(settings: UserSettings | null | undefined, account: Account | undefined): string[] {
  if (xauStrategy(account) === 'SNR') return settings?.snrTimeframes ?? DEFAULT_SNR_TIMEFRAMES;
  if (xauStrategy(account) === 'Swing') return settings?.swingTimeframes ?? [];
  return account?.instrument === 'XAUUSD' ? MACD_TIMEFRAMES : [];
}

export function timeframeLabel(trade: Pick<Trade, 'timeframe' | 'entryTimeframe'>): string {
  if (trade.timeframe && trade.entryTimeframe) return `${trade.timeframe} → ${trade.entryTimeframe}`;
  return trade.entryTimeframe || trade.timeframe || '—';
}

export function tradeUsesTimeframe(trade: Pick<Trade, 'timeframe' | 'entryTimeframe'>, timeframe: string): boolean {
  return trade.timeframe === timeframe || trade.entryTimeframe === timeframe;
}

/** Positive, unique RR values in display order. Saved settings may contain legacy values. */
export function normalizeRrTiers(values: readonly number[]): number[] {
  return [...new Set(values
    .map(Number)
    .filter(value => Number.isFinite(value) && value > 0)
    .map(value => Math.round(value * 100) / 100))]
    .sort((a, b) => a - b);
}

export function rrTiersForAccount(settings: UserSettings | null | undefined, account: Account | undefined): number[] {
  if (xauStrategy(account) === 'Swing') return []; // Swing RR is typed by hand, no choice list
  return xauStrategy(account) === 'SNR'
    ? normalizeRrTiers(settings?.snrRrTiers ?? DEFAULT_SNR_RR_TIERS)
    : MACD_RR_TIERS;
}

/** Inline-add / rename target for the Log Execution form: each strategy writes only its own list. */
export function labelFieldForAccount(account: Account | undefined, kind: 'category' | 'condition' | 'foundation'): RenamableLabelField {
  const strategy = xauStrategy(account);
  const prefix = strategy === 'SNR' ? 'snr' : strategy === 'Swing' ? 'swing' : strategy === 'MACD' ? 'xau' : 'custom';
  if (kind === 'foundation') return strategy === 'Swing' ? 'swingFoundations' : 'snrFoundations';
  return `${prefix}${kind === 'category' ? 'Categories' : 'Testers'}` as RenamableLabelField;
}

/** Existing SNR portfolios migrate to a 1R default. The field name is retained for compatibility. */
export function lockedRrForAccount(account: Account | undefined): number {
  if (xauStrategy(account) !== 'SNR') return 2;
  const value = account?.defaultWinRr;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 1;
}

/** MACD-only automatic outcome rule. SNR outcome must never be derived from Max RR. */
export function macdOutcomeForRr(rr: number | null | undefined, winRr = 2): 'Win' | 'Lose' | undefined {
  if (rr == null || !Number.isFinite(rr)) return undefined;
  return rr >= winRr ? 'Win' : 'Lose';
}

export function setPortfolioLockedRr(accounts: Account[], accountId: string, rr: number): Account[] {
  if (!Number.isFinite(rr) || rr <= 0) return accounts;
  const normalized = Math.round(rr * 100) / 100;
  return accounts.map(account => account.id === accountId
    ? { ...account, defaultWinRr: normalized }
    : account);
}

export function fixedRiskForAccount(account: Account | undefined, fallback = 50): number {
  const risk = account?.riskPerTrade;
  return typeof risk === 'number' && Number.isFinite(risk) && risk > 0 ? risk : fallback;
}

export function defaultTrendForTradeType(type: Trade['tradeType']): Trade['trend'] {
  return type === 'Long' ? 'Bull' : 'Bear';
}

/** Return this portfolio's saved categories using the current canonical category spelling. */
export function portfolioDefaultCategories(accounts: Account[], accountId: string | undefined, available: string[]): string[] {
  const saved = accounts.find(account => account.id === accountId)?.defaultCategories || [];
  const canonical = new Map(available.map(category => [category.toLowerCase(), category]));
  return [...new Set(saved.map(category => canonical.get(category.toLowerCase())).filter((category): category is string => !!category))];
}

export function setPortfolioDefaultCategories(accounts: Account[], accountId: string, categories: string[]): Account[] {
  return accounts.map(account => account.id === accountId
    ? { ...account, defaultCategories: [...categories] }
    : account);
}

export function portfolioDefaultTimeframe(accounts: Account[], accountId: string | undefined): { timeframe?: string; entryTimeframe?: string | null } {
  const acc = accounts.find(a => a.id === accountId);
  if (!acc || !acc.defaultTimeframe) return {};
  return { timeframe: acc.defaultTimeframe, entryTimeframe: acc.defaultEntryTimeframe ?? null };
}

export function setPortfolioDefaultTimeframe(accounts: Account[], accountId: string, timeframe?: string, entryTimeframe?: string | null): Account[] {
  return accounts.map(a => a.id === accountId ? { ...a, defaultTimeframe: timeframe, defaultEntryTimeframe: entryTimeframe ?? null } : a);
}
