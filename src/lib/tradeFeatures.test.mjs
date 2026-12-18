import assert from 'node:assert/strict';
import { localScreenshot } from './screenshotPreview.ts';

const inlinePreview = 'data:image/jpeg;base64,/9j/AA==';
assert.equal(localScreenshot(inlinePreview), inlinePreview);
assert.equal(localScreenshot('https://example.invalid/private-chart.png'), '');
assert.equal(localScreenshot('data:image/svg+xml;base64,PHN2Zz4='), '');

import { averageTradeDuration, overnightHolds, overnightLabel, swingNetR, tradeDurationMs, xauPnl } from './tradeMath.ts';
import { categoriesForAccount, DEFAULT_SNR_CONFIRMATIONS, DEFAULT_SNR_FOUNDATIONS, defaultTrendForTradeType, fixedRiskForAccount, foundationsForAccount, labelFieldForAccount, lockedRrForAccount, macdOutcomeForRr, migrateSnrConfirmations, moveArrayItem, normalizeRrTiers, normalizeSnrFormLayout, portfolioDefaultCategories, removeCustomSectionEverywhere, removeCustomSectionOptionEverywhere, removeLabelEverywhere, renameCustomSectionOptionEverywhere, renameLabelEverywhere, rrTiersForAccount, setPortfolioDefaultCategories, setPortfolioLockedRr, testersForAccount, timeframeLabel, timeframesForAccount, tradeUsesTimeframe, xauStrategy } from './tradeDefaults.ts';
import { activeToolbarPill, findRedPillRect, outcomeFromPixels, positionToolFromPixels, rrForDetectedOutcome, votePillPolarity } from './ocrPixels.ts';
import { normalizeToolbarTf, parseFields } from './ocrExtract.ts';
import { parseAxisDateText, redReplayMarkerXs, rightmostRedReplayMarkerX } from './ocrMarker.ts';

const sixHours = { entryTimestamp: '2026-01-01T00:00:00Z', timestamp: '2026-01-01T06:00:00Z' };
const manualDayAndHalf = { ...sixHours, durationOverride: 1.5 };
assert.equal(tradeDurationMs(sixHours), 6 * 60 * 60 * 1000);
assert.equal(tradeDurationMs(manualDayAndHalf), 1.5 * 24 * 60 * 60 * 1000);
assert.deepEqual(averageTradeDuration([sixHours, manualDayAndHalf, { timestamp: '2026-01-01T00:00:00Z' }]), {
  ms: 21 * 60 * 60 * 1000,
  count: 2,
  label: '21h'
});
assert.deepEqual(averageTradeDuration([]), { ms: null, count: 0, label: 'N/A' });
assert.equal(tradeDurationMs({ entryTimestamp: '2026-01-02T00:00:00Z', timestamp: '2026-01-01T00:00:00Z' }), null);

assert.equal(defaultTrendForTradeType('Long'), 'Bull');
assert.equal(defaultTrendForTradeType('Short'), 'Bear');
const accounts = [
  { id: 'xau-2026', name: 'XAUUSD 2026', type: 'Demo', instrument: 'XAUUSD', createdAt: '', defaultCategories: ['macd rebounce'] },
  { id: 'other', name: 'Other', type: 'Demo', instrument: 'XAUUSD', createdAt: '', defaultCategories: ['Divergence'] }
];
assert.deepEqual(portfolioDefaultCategories(accounts, 'xau-2026', ['Macd Rebounce', 'Divergence']), ['Macd Rebounce']);
assert.deepEqual(portfolioDefaultCategories(accounts, 'other', ['Macd Rebounce', 'Divergence']), ['Divergence']);
assert.deepEqual(portfolioDefaultCategories(accounts, 'missing', ['Macd Rebounce']), []);
assert.deepEqual(portfolioDefaultCategories(accounts, 'xau-2026', ['Divergence']), []);
const updatedAccounts = setPortfolioDefaultCategories(accounts, 'xau-2026', ['Normal Cross']);
assert.deepEqual(updatedAccounts.find(account => account.id === 'xau-2026').defaultCategories, ['Normal Cross']);
assert.deepEqual(updatedAccounts.find(account => account.id === 'other').defaultCategories, ['Divergence']);
assert.deepEqual(setPortfolioDefaultCategories(updatedAccounts, 'xau-2026', []).find(account => account.id === 'xau-2026').defaultCategories, []);

const legacyMacd = { id: 'legacy', instrument: 'XAUUSD' };
const snr = { id: 'snr', instrument: 'XAUUSD', strategy: 'SNR', riskPerTrade: 25 };
const customSnr = { ...snr, defaultWinRr: 1.25 };
const strategySettings = {
  customCategories: ['US100'], customTesters: ['US100 condition'],
  xauCategories: ['Macd Rebounce'], xauTesters: ['MACD condition'],
  snrCategories: ['SNR category'], snrTesters: ['SNR condition'], snrFoundations: ['HTF SNR'], snrTimeframes: ['1m', '3m', '5m', '15m'], snrRrTiers: [1, 1.5, 2, 3]
};
assert.equal(xauStrategy(legacyMacd), 'MACD');
assert.equal(xauStrategy(snr), 'SNR');
assert.deepEqual(categoriesForAccount(strategySettings, legacyMacd), ['Macd Rebounce']);
assert.deepEqual(categoriesForAccount(strategySettings, snr), ['SNR category']);
assert.deepEqual(testersForAccount(strategySettings, snr), ['SNR condition']);
assert.deepEqual(foundationsForAccount(strategySettings, snr), ['HTF SNR']);
assert.deepEqual(foundationsForAccount(strategySettings, legacyMacd), []);
assert.deepEqual(foundationsForAccount({ ...strategySettings, snrFoundations: undefined }, snr), DEFAULT_SNR_FOUNDATIONS);
assert.deepEqual(timeframesForAccount(strategySettings, snr), ['1m', '3m', '5m', '15m']);
assert.equal(timeframeLabel({ timeframe: '3m' }), '3m');
assert.equal(timeframeLabel({ timeframe: '3m', entryTimeframe: '1m' }), '3m → 1m');
assert.equal(timeframeLabel({ entryTimeframe: '1m' }), '1m');
assert.equal(tradeUsesTimeframe({ timeframe: '3m', entryTimeframe: '1m' }, '3m'), true);
assert.equal(tradeUsesTimeframe({ timeframe: '3m', entryTimeframe: '1m' }, '1m'), true);
assert.equal(tradeUsesTimeframe({ timeframe: '3m', entryTimeframe: '1m' }, '5m'), false);
assert.deepEqual(rrTiersForAccount(strategySettings, snr), [1, 1.5, 2, 3]);
assert.deepEqual(rrTiersForAccount({ ...strategySettings, snrRrTiers: [] }, snr), []);
assert.deepEqual(normalizeRrTiers([3, 1, 1.5, 1, -2, Number.NaN, 1.256]), [1, 1.26, 1.5, 3]);
assert.equal(lockedRrForAccount(snr), 1);
assert.equal(lockedRrForAccount(customSnr), 1.25);
assert.equal(lockedRrForAccount(legacyMacd), 2);
assert.equal(setPortfolioLockedRr([snr, legacyMacd], 'snr', 1.5)[0].defaultWinRr, 1.5);
assert.equal(setPortfolioLockedRr([snr], 'snr', 0)[0].defaultWinRr, undefined);
assert.deepEqual(moveArrayItem(['S&R', 'SBR', 'Trend line', 'Trend line LTF'], 3, 0), ['Trend line LTF', 'S&R', 'SBR', 'Trend line']);
assert.deepEqual(moveArrayItem(['S&R', 'SBR'], 0, -1), ['S&R', 'SBR']);
const defaultLayout = normalizeSnrFormLayout(undefined, [{ id: 'location', title: 'Location', options: [] }]);
assert.deepEqual(defaultLayout.slice(0, 5).map(item => item.id), ['foundations', 'categories', 'confirmation', 'conditions', 'custom:location']);
assert.deepEqual(defaultLayout.slice(-4).map(item => item.id), ['timeframe', 'pnl', 'be', 'regret']);
const savedLayout = normalizeSnrFormLayout([
  { id: 'conditions', width: 12, height: 'tall' },
  { id: 'foundations', width: 4, height: 'compact' },
  { id: 'custom:deleted', width: 6, height: 'compact' },
  { id: 'conditions', width: 6, height: 'regular' }
], [{ id: 'location', title: 'Location', options: [] }]);
assert.equal(savedLayout[0].id, 'conditions'); // the user's saved order wins
assert.equal(savedLayout.find(item => item.id === 'conditions').width, 12);
assert.equal(savedLayout.find(item => item.id === 'conditions').height, 'tall');
assert.equal(savedLayout.some(item => item.id === 'custom:deleted'), false);
assert.equal(savedLayout.some(item => item.id === 'custom:location'), true);
const renameSettings = {
  ...strategySettings,
  accounts: [
    { ...snr, defaultCategories: ['SBR'] },
    { ...legacyMacd, defaultCategories: ['SBR'] }
  ],
  savedViews: [],
  categoryColors: { SBR: '#123456' }, testerColors: {},
  riskPerTrade: 50, activeAccountId: 'snr', customGrades: [], customMistakes: []
};
const confirmationMigration = migrateSnrConfirmations({
  ...renameSettings,
  snrTesters: ['instant v', 'breakout pull back', 'SBR'],
  testerColors: { SBR: '#ff0000' },
  snrConfirmations: undefined,
  snrConfirmationMigrationVersion: undefined
}, [
  { id: 'snr-one', accountId: 'snr', categories: [], testers: ['instant v', 'SBR'] },
  { id: 'snr-both', accountId: 'snr', categories: [], testers: ['breakout pullback', 'SBR'] },
  { id: 'macd-untouched', accountId: 'legacy', categories: [], testers: ['SBR'] }
]);
assert.deepEqual(confirmationMigration.settings.snrConfirmations, DEFAULT_SNR_CONFIRMATIONS);
assert.deepEqual(confirmationMigration.settings.snrTesters, ['instant v']);
assert.equal(confirmationMigration.settings.confirmationColors.SBR, '#ff0000');
assert.deepEqual(confirmationMigration.trades.map(trade => trade.id), ['snr-one', 'snr-both']);
assert.deepEqual(confirmationMigration.trades[0].confirmations, ['SBR']);
assert.deepEqual(confirmationMigration.trades[0].testers, ['instant v']);
assert.deepEqual(confirmationMigration.trades[1].confirmations, ['Breakout Pullback', 'SBR']);
assert.equal(confirmationMigration.trades.some(trade => trade.id === 'macd-untouched'), false);
const renamed = renameLabelEverywhere(renameSettings, [
  { id: 'snr-trade', accountId: 'snr', categories: ['SBR'], testers: [] },
  { id: 'macd-trade', accountId: 'legacy', categories: ['SBR'], testers: [] }
], 'snrCategories', 'SNR category', 'Support reversal');
assert.deepEqual(renamed.settings.snrCategories, ['Support reversal']);
assert.deepEqual(renamed.trades, []);
const renamedUsed = renameLabelEverywhere({ ...renameSettings, snrCategories: ['SBR'] }, [
  { id: 'snr-trade', accountId: 'snr', categories: ['SBR'], testers: [] },
  { id: 'macd-trade', accountId: 'legacy', categories: ['SBR'], testers: [] }
], 'snrCategories', 'SBR', 'Support becomes resistance');
assert.deepEqual(renamedUsed.settings.snrCategories, ['Support becomes resistance']);
assert.deepEqual(renamedUsed.settings.accounts.find(account => account.id === 'snr').defaultCategories, ['Support becomes resistance']);
assert.deepEqual(renamedUsed.settings.accounts.find(account => account.id === 'legacy').defaultCategories, ['SBR']);
assert.deepEqual(renamedUsed.trades.map(trade => trade.id), ['snr-trade']);
assert.deepEqual(renamedUsed.trades[0].categories, ['Support becomes resistance']);
assert.equal(renamedUsed.settings.categoryColors['Support becomes resistance'], '#123456');
const renamedFoundation = renameLabelEverywhere({
  ...renameSettings,
  snrFoundations: ['HTF SNR'],
  foundationColors: { 'HTF SNR': '#abcdef' }
}, [
  { id: 'snr-trade', accountId: 'snr', categories: ['SBR'], testers: [], foundations: ['HTF SNR'] },
  { id: 'macd-trade', accountId: 'legacy', categories: ['SBR'], testers: [], foundations: ['HTF SNR'] }
], 'snrFoundations', 'HTF SNR', 'Daily SNR');
assert.deepEqual(renamedFoundation.settings.snrFoundations, ['Daily SNR']);
assert.deepEqual(renamedFoundation.trades.map(trade => trade.id), ['snr-trade']);
assert.deepEqual(renamedFoundation.trades[0].foundations, ['Daily SNR']);
assert.equal(renamedFoundation.settings.foundationColors['Daily SNR'], '#abcdef');
assert.equal(renamedFoundation.settings.accounts.find(account => account.id === 'snr').defaultCategories[0], 'SBR');
const deletedCategory = removeLabelEverywhere({
  ...renameSettings,
  snrCategories: ['SBR'],
  xauCategories: ['SBR'],
  categoryColors: { SBR: '#123456' }
}, [
  { id: 'snr-trade', accountId: 'snr', categories: ['SBR', 'Other'], testers: [] },
  { id: 'macd-trade', accountId: 'legacy', categories: ['SBR'], testers: [] }
], 'snrCategories', 'SBR');
assert.deepEqual(deletedCategory.settings.snrCategories, []);
assert.deepEqual(deletedCategory.trades.map(trade => trade.id), ['snr-trade']);
assert.deepEqual(deletedCategory.trades[0].categories, ['Other']);
assert.deepEqual(deletedCategory.settings.accounts.find(account => account.id === 'snr').defaultCategories, []);
assert.equal(deletedCategory.settings.categoryColors.SBR, '#123456'); // MACD still uses the shared label/color.

const customSectionSettings = {
  ...renameSettings,
  snrCustomSections: [{ id: 'location', title: 'Location', options: ['Discount', 'Premium'], colors: { Discount: '#00ff00' } }]
};
const customSectionTrades = [
  { id: 'snr-custom', accountId: 'snr', categories: [], testers: [], customSections: { location: ['Discount'] } },
  { id: 'macd-custom', accountId: 'legacy', categories: [], testers: [], customSections: { location: ['Discount'] } }
];
const renamedOption = renameCustomSectionOptionEverywhere(customSectionSettings, customSectionTrades, 'location', 'Discount', 'Value Zone');
assert.deepEqual(renamedOption.sections[0].options, ['Value Zone', 'Premium']);
assert.equal(renamedOption.sections[0].colors['Value Zone'], '#00ff00');
assert.deepEqual(renamedOption.trades.map(trade => trade.id), ['snr-custom']);
assert.deepEqual(renamedOption.trades[0].customSections.location, ['Value Zone']);
const removedOption = removeCustomSectionOptionEverywhere(customSectionSettings, customSectionTrades, 'location', 'Discount');
assert.deepEqual(removedOption.sections[0].options, ['Premium']);
assert.deepEqual(removedOption.trades[0].customSections.location, []);
const removedSection = removeCustomSectionEverywhere(customSectionSettings, customSectionTrades, 'location');
assert.deepEqual(removedSection.sections, []);
assert.deepEqual(removedSection.trades.map(trade => trade.id), ['snr-custom']);
assert.deepEqual(removedSection.trades[0].customSections.location, []);
assert.deepEqual(parseAxisDateText('Fri 03 Jan 25 17:13'), { dateStr: '030125', timeStr: '17:13' });
assert.equal(parseAxisDateText('unrelated chart text'), null);
// New FXReplay red-box label with apostrophe year; tesseract often mangles the colon.
assert.deepEqual(parseAxisDateText("Mon 22 Sep '25 04:24"), { dateStr: '220925', timeStr: '04:24' });
assert.deepEqual(parseAxisDateText("Mon 22 Sep '25 04;24"), { dateStr: '220925', timeStr: '04:24' });
assert.deepEqual(parseAxisDateText("Mon 22 Sep '25 04 24"), { dateStr: '220925', timeStr: '04:24' });
assert.deepEqual(parseAxisDateText("Mon 22 Sep '25 0424"), { dateStr: '220925', timeStr: '04:24' });
assert.deepEqual(parseAxisDateText("Mon 22 Sep '25"), { dateStr: '220925', timeStr: '' });
// Tesseract month confusions on tiny axis text: O→0, S→5, o→0 (Oct lab "Wed 1 Oct '25 22:38").
assert.deepEqual(parseAxisDateText("Wed 1 Oct '25 22:38"), { dateStr: '011025', timeStr: '22:38' });
assert.deepEqual(parseAxisDateText("Wed 1 0ct '25 22:38"), { dateStr: '011025', timeStr: '22:38' });
assert.deepEqual(parseAxisDateText("Mon 22 5ep '25 04:24"), { dateStr: '220925', timeStr: '04:24' });
assert.deepEqual(parseAxisDateText("Thu 11 n0v '25 09:05"), { dateStr: '111125', timeStr: '09:05' });
for (const [tok, mm] of [['Jan','01'],['Feb','02'],['Mar','03'],['Apr','04'],['May','05'],['Jun','06'],['Jul','07'],['Aug','08'],['Sep','09'],['Oct','10'],['Nov','11'],['Dec','12']]) {
  assert.deepEqual(parseAxisDateText(`Wed 12 ${tok} '25 10:00`), { dateStr: `12${mm}25`, timeStr: '10:00' });
}
const markerWidth = 120, markerHeight = 100;
const markerPixels = new Uint8ClampedArray(markerWidth * markerHeight * 4);
const paintMarkerPixel = (x, y, [r, g, b]) => {
  const offset = (y * markerWidth + x) * 4;
  markerPixels[offset] = r; markerPixels[offset + 1] = g; markerPixels[offset + 2] = b; markerPixels[offset + 3] = 255;
};
for (let y = 0; y < markerHeight; y++) for (let x = 0; x < markerWidth; x++) paintMarkerPixel(x, y, [24, 24, 24]);
assert.deepEqual(parseAxisDateText("Tue 1 Sep '26 20:28"), { dateStr: '010926', timeStr: '20:28' });
for (const x of [20, 90]) for (let y = 7; y < 84; y += 4) { paintMarkerPixel(x, y, [230, 65, 65]); paintMarkerPixel(x, y + 1, [230, 65, 65]); }
for (let y = 45; y < 60; y++) for (let x = 100; x < 111; x++) paintMarkerPixel(x, y, [230, 65, 65]); // short red tool edge must be rejected
assert.equal(rightmostRedReplayMarkerX(markerPixels, markerWidth, markerHeight), 90);
assert.deepEqual(redReplayMarkerXs(markerPixels, markerWidth, markerHeight), [20, 90]); // Swing: first = start, last = end
// Pill isolation + polarity vote: black glyphs on red read 'dark', white glyphs
// on red read 'light', a thin replay line alone is never a pill.
const pillW = 360, pillH = 60;
const pillPx = new Uint8ClampedArray(pillW * pillH * 4);
const paintPill = (x, y, rgb) => {
  const o = (y * pillW + x) * 4;
  pillPx[o] = rgb[0]; pillPx[o + 1] = rgb[1]; pillPx[o + 2] = rgb[2]; pillPx[o + 3] = 255;
};
for (let y = 0; y < pillH; y++) for (let x = 0; x < pillW; x++) paintPill(x, y, [150, 150, 150]);
for (let y = 20; y < 40; y++) for (let x = 100; x < 290; x++) paintPill(x, y, [242, 54, 69]);
for (let y = 0; y < pillH; y++) paintPill(330, y, [242, 54, 69]);
for (let y = 26; y < 33; y++) for (let x = 120; x < 180; x++) paintPill(x, y, [0, 0, 0]);
const pill = findRedPillRect(pillPx, pillW, pillH, 200);
assert(pill && pill.x0 <= 102 && pill.x1 >= 288 && pill.y0 <= 22 && pill.y1 >= 38);
assert.equal(votePillPolarity(pillPx, pillW, pill), 'dark');
assert.equal(findRedPillRect(pillPx, pillW, pillH, 330), undefined);
assert.equal(findRedPillRect(pillPx, pillW, pillH, 50), undefined);
assert.equal(findRedPillRect(pillPx, pillW, pillH, 200, { yLo: 0, yHi: 10 }), undefined);
assert.equal(findRedPillRect(pillPx, pillW, pillH, 200, { maxH: 5 }), undefined);
for (let y = 26; y < 33; y++) for (let x = 120; x < 180; x++) paintPill(x, y, [255, 255, 255]);
const pillWhite = findRedPillRect(pillPx, pillW, pillH, 200);
assert(pillWhite && votePillPolarity(pillPx, pillW, pillWhite) === 'light');
assert.equal(votePillPolarity(pillPx, pillW, { x0: 100, y0: 44, x1: 200, y1: 56 }), 'none');

// TradingView puts the axis pill near the bottom of the bottom-20% crop (0.94H),
// unlike FXReplay (~0.88H). A tall search band must not raise the minimum pill
// height past a real ~21px label.
const tallW = 360, tallH = 200;
const tallPx = new Uint8ClampedArray(tallW * tallH * 4);
const paintTall = (x, y, rgb) => {
  const o = (y * tallW + x) * 4;
  tallPx[o] = rgb[0]; tallPx[o + 1] = rgb[1]; tallPx[o + 2] = rgb[2]; tallPx[o + 3] = 255;
};
for (let y = 0; y < tallH; y++) for (let x = 0; x < tallW; x++) paintTall(x, y, [184, 184, 184]);
for (let y = 150; y < 171; y++) for (let x = 100; x < 290; x++) paintTall(x, y, [242, 54, 69]);
const tallPill = findRedPillRect(tallPx, tallW, tallH, 200, { maxH: 54 });
assert(tallPill && tallPill.y0 <= 152 && tallPill.y1 >= 169);

// Titles as OCR actually reads them. TradingView light theme puts dark text on a
// light bar, so its text is not inverted and comes through mangled but matchable.
const noBg = () => null;
const tvTitle = parseFields('Gold Spot / U.S. Dollar - 1 - Capital.com 4,022.71 -1.26 (-0.03%)', [], noBg, [], 'SNR');
assert.equal(tvTitle.instrument, 'XAUUSD');
assert.equal(tvTitle.timeframe, '1m');
const tvMangled = parseFields('Gold Spot / Up B- Dollar - 1 opel com = fl C4,022.71', [], noBg, [], 'SNR');
assert.equal(tvMangled.timeframe, '1m');
const fxTitle = parseFields('XAU/USD - 1 - Pepperstone on FXReplay 4,267.88 +1.77 (+0.04%)', [], noBg, [], 'SNR');
assert.equal(fxTitle.instrument, 'XAUUSD');
assert.equal(fxTitle.timeframe, '1m');
assert.equal(macdOutcomeForRr(1), 'Lose');
assert.equal(macdOutcomeForRr(2), 'Win');
assert.equal(macdOutcomeForRr(undefined), undefined);
assert.equal(fixedRiskForAccount(snr), 25);
assert.equal(xauPnl('Win', 1, 25), 25); // A 1R SNR win stays a win even when the portfolio lock is 1.5R.
assert.equal(xauPnl('Lose', 1, 25), -25); // Max RR and final SNR outcome are independent.
assert.equal(xauPnl('Win', 2, 25), 50);
assert.equal(xauPnl('Lose', 0, 25), -25);
assert.equal(xauPnl('Win', 3), 300); // Existing MACD default remains $100 per R.

// Synthetic light-theme TradingView tools: short = red above blue. A candle crossing the first
// outer edge decides the result; a later full-height crosshair must not overwrite that decision.
const syntheticTool = (result) => {
  const width = 200, height = 120;
  const data = new Uint8ClampedArray(width * height * 4);
  const paint = (x, y, rgb) => {
    const i = (y * width + x) * 4;
    data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2]; data[i + 3] = 255;
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) paint(x, y, [180, 180, 180]);
  for (let y = 20; y <= 50; y++) for (let x = 40; x <= 140; x++) paint(x, y, [185, 115, 130]);
  for (let y = 52; y <= 90; y++) for (let x = 40; x <= 140; x++) paint(x, y, [110, 130, 190]);
  const candleYs = result === 'Win' ? [86, 102] : [10, 25];
  for (let y = candleYs[0]; y <= candleYs[1]; y++) paint(100, y, [20, 20, 20]);
  for (let y = 5; y <= 110; y++) paint(130, y, [20, 20, 20]); // later crosshair: both edges
  return { width, height, getImageData: () => ({ data }) };
};
const winPixels = syntheticTool('Win');
const lossPixels = syntheticTool('Lose');
assert.equal(positionToolFromPixels(winPixels, winPixels.width, winPixels.height)?.direction, 'Short');
assert.equal(outcomeFromPixels(winPixels, winPixels.width, winPixels.height), 'Win');
assert.equal(outcomeFromPixels(lossPixels, lossPixels.width, lossPixels.height), 'Lose');
assert.equal(rrForDetectedOutcome('Win', 1), 1);
assert.equal(rrForDetectedOutcome('Win', 1.5), 1.5);
assert.equal(rrForDetectedOutcome('Lose', 1.5), 0);

// Swing: third XAU strategy with its own lists, all empty until the user fills them. MACD/SNR lists untouched.
const swing = { id: 'swing', instrument: 'XAUUSD', strategy: 'Swing', riskPerTrade: 40 };
assert.equal(xauStrategy(swing), 'Swing');
for (const read of [categoriesForAccount, testersForAccount, foundationsForAccount, timeframesForAccount, rrTiersForAccount]) {
  assert.deepEqual(read(strategySettings, swing), [], `${read.name} must start empty for Swing`);
}
const swingSettings = { ...strategySettings, swingCategories: ['Weekly breakout'], swingTesters: ['Held overnight'], swingFoundations: ['Daily SNR'], swingTimeframes: ['4h', '1d'] };
assert.deepEqual(categoriesForAccount(swingSettings, swing), ['Weekly breakout']);
assert.deepEqual(testersForAccount(swingSettings, swing), ['Held overnight']);
assert.deepEqual(foundationsForAccount(swingSettings, swing), ['Daily SNR']);
assert.deepEqual(timeframesForAccount(swingSettings, swing), ['4h', '1d']);
assert.deepEqual(rrTiersForAccount(swingSettings, swing), []); // Swing RR is typed, never a choice list
// Adding Swing lists must not leak into MACD or SNR.
assert.deepEqual(categoriesForAccount(swingSettings, snr), ['SNR category']);
assert.deepEqual(categoriesForAccount(swingSettings, legacyMacd), ['Macd Rebounce']);
assert.deepEqual(foundationsForAccount(swingSettings, snr), ['HTF SNR']);
assert.deepEqual(rrTiersForAccount(swingSettings, snr), [1, 1.5, 2, 3]);
assert.equal(fixedRiskForAccount(swing), 40);
assert.deepEqual(['category', 'condition', 'foundation'].map(kind => labelFieldForAccount(swing, kind)), ['swingCategories', 'swingTesters', 'swingFoundations']);
assert.deepEqual(['category', 'condition', 'foundation'].map(kind => labelFieldForAccount(snr, kind)), ['snrCategories', 'snrTesters', 'snrFoundations']);
assert.deepEqual(['category', 'condition'].map(kind => labelFieldForAccount(legacyMacd, kind)), ['xauCategories', 'xauTesters']);
assert.deepEqual(['category', 'condition'].map(kind => labelFieldForAccount({ id: 'us', instrument: 'US100' }, kind)), ['customCategories', 'customTesters']);
// Renaming a Swing label rewrites Swing trades only, even when an SNR trade uses the same word.
const sharedWord = { ...swingSettings, accounts: [swing, snr], swingCategories: ['Breakout'], snrCategories: ['Breakout'] };
const swingRename = renameLabelEverywhere(sharedWord, [
  { id: 't-swing', accountId: 'swing', categories: ['Breakout'] },
  { id: 't-snr', accountId: 'snr', categories: ['Breakout'] }
], 'swingCategories', 'Breakout', 'Weekly breakout');
assert.deepEqual(swingRename.settings.swingCategories, ['Weekly breakout']);
assert.deepEqual(swingRename.trades.map(trade => trade.id), ['t-swing']);
assert.equal(swingRename.settings.snrCategories, undefined, 'SNR list must not be part of a Swing rename');

// OCR: Swing marks BOTH ends with red lines (left = start, right = end); the dark crosshair box is only
// the mouse and is never the end when the crosshair label overlaps the end label.
const axisWord = (text, x) => ({ text, x0: x, y0: 900, x1: x + 18, y1: 912 });
const labelAt = (parts, x) => parts.map((t, i) => axisWord(t, x + i * 25));
const startLabel = labelAt(['Mon', '22', 'Sep', "'25", '07:15'], 60);
const endLabel = labelAt(['Wed', '24', 'Sep', "'25", '11:45'], 340);
const crosshairLabel = labelAt(['Thu', '25', 'Sep', "'25", '12:00'], 640);
const axisBg = word => word.x0 < 600 ? [220, 40, 40] : [30, 30, 30];
const swingAxis = [...startLabel, ...endLabel, ...crosshairLabel];
const swingRead = parseFields('', swingAxis, axisBg, swingAxis, 'Swing');
assert.deepEqual([swingRead.entryDateStr, swingRead.entryTimeStr, swingRead.dateStr, swingRead.timeStr], ['220925', '07:15', '240925', '11:45']);
const oneRed = [...startLabel, ...crosshairLabel];
const swingOneRed = parseFields('', oneRed, axisBg, oneRed, 'Swing');
assert.deepEqual([swingOneRed.entryDateStr, swingOneRed.dateStr], ['220925', undefined], 'one red line: end stays blank, never the crosshair');
assert.ok(swingOneRed.warnings.includes('end not read (need a 2nd red marker line)'));
// MACD/SNR keep their rule: entry = rightmost red, MACD exit = dark crosshair.
const macdRead = parseFields('', swingAxis, axisBg, swingAxis, 'MACD');
assert.deepEqual([macdRead.entryDateStr, macdRead.dateStr], ['240925', '250925']);
const snrRead = parseFields('', oneRed, axisBg, oneRed, 'SNR');
assert.deepEqual([snrRead.entryDateStr, snrRead.entryTimeStr, snrRead.dateStr], ['220925', '07:15', undefined]);

// Timeframe: the ONE lighter pill in the FXReplay top bar is the active interval .
const tbW = 600, tbH = 600;
const tb = new Uint8ClampedArray(tbW * tbH * 4);
const paintTb = (x0, y0, x1, y1, v) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = (y * tbW + x) * 4; tb[o] = tb[o + 1] = tb[o + 2] = v; tb[o + 3] = 255; } };
paintTb(0, 0, tbW - 1, tbH - 1, 10);
for (const x of [100, 150, 250, 300]) paintTb(x, 6, x + 40, 29, 26); // inactive pills
paintTb(200, 6, 240, 29, 58); // active pill
paintTb(210, 12, 230, 22, 230); // its bright text splits the middle rows
assert.deepEqual(activeToolbarPill(tb, tbW, tbH), { x0: 200, y0: 6, x1: 240, y1: 29 });
paintTb(400, 6, 440, 29, 58);
assert.equal(activeToolbarPill(tb, tbW, tbH), undefined, 'two lit pills = ambiguous, keep the text fallback');
paintTb(0, 0, tbW - 1, tbH - 1, 10);
assert.equal(activeToolbarPill(tb, tbW, tbH), undefined, 'no pill row (TradingView) = no override');
assert.equal(normalizeToolbarTf('Im'), '1m');
assert.equal(normalizeToolbarTf('l5m'), '15m');
assert.equal(normalizeToolbarTf('15rn'), '15m');
assert.equal(normalizeToolbarTf('5m'), '5m');
assert.equal(normalizeToolbarTf('4h'), '4h');
assert.equal(normalizeToolbarTf('1D'), undefined);

// Swing overnight count: each Mon-Fri 17:00 New York close held through; Friday's also counts as a weekend.
assert.deepEqual(overnightHolds('2026-12-09T02:00:00Z', '2026-12-09T08:00:00Z'), { overnight: 0, weekend: 0 }); // same day
assert.deepEqual(overnightHolds('2026-12-11T15:00:00Z', '2026-12-14T15:00:00Z'), { overnight: 1, weekend: 1 }); // Fri -> Mon
assert.deepEqual(overnightHolds('2026-12-10T02:00:00Z', '2026-12-15T01:00:00Z'), { overnight: 3, weekend: 1 }); // Thu -> Tue
assert.deepEqual(overnightHolds('2026-07-06T20:30:00Z', '2026-07-06T21:30:00Z'), { overnight: 1, weekend: 0 }); // US summer: close 21:00Z = 05:00 MYT
assert.deepEqual(overnightHolds('2026-12-07T21:30:00Z', '2026-12-07T21:45:00Z'), { overnight: 0, weekend: 0 }); // US winter: close 22:00Z = 06:00 MYT
assert.equal(overnightHolds('2026-12-15T01:00:00Z', '2026-12-10T02:00:00Z'), null);
assert.equal(overnightHolds(null, '2026-12-10T02:00:00Z'), null);
assert.equal(overnightLabel({ overnight: 3, weekend: 1 }), '3 overnight · 1 weekend');
assert.equal(overnightLabel({ overnight: 2, weekend: 0 }), '2 overnight');
assert.equal(overnightLabel({ overnight: 0, weekend: 0 }), '');

// Swing management: 50% at TP1, rest to TP2 / trailed at TP1 / entry / SL; both BE rules.
assert.deepEqual(swingNetR('sl', 2, 4), { toEntry: -1, holdSl: -1 });
assert.deepEqual(swingNetR('tp2', 2, 4), { toEntry: 3, holdSl: 3 });
// Fictional example: the price reaches the first target, touches entry, then reaches the second target.
assert.deepEqual(swingNetR('entry-tp2', 2, 4), { toEntry: 1, holdSl: 3 });
assert.deepEqual(swingNetR('tp1', 2, 4), { toEntry: 2, holdSl: 2 });
assert.deepEqual(swingNetR('entry', 2, 4), { toEntry: 1, holdSl: 1 });
assert.deepEqual(swingNetR('entry', 2, 4, true), { toEntry: 1, holdSl: 0.5 });
// Convert hypothetical R multiples to amounts using a fixed $50 risk.
assert.equal(Math.round(swingNetR('entry-tp2', 2, 4).toEntry * 50), 50);
assert.equal(Math.round(swingNetR('entry-tp2', 2, 4).holdSl * 50), 150);

console.log('Trade Log feature checks passed: holding time, strategy isolation, category defaults, saved label ordering, editable SNR RR, no-hover outcomes, trend defaults, fixed-risk P&L, and Swing isolation + two-red-marker start/end + overnight/weekend count, and the active-pill timeframe, and Swing TP1/TP2 scenario math.');
