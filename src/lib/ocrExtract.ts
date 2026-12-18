// Free in-browser screenshot reader for TradingView replay screenshots.
// Engine: tesseract.js (WASM OCR) — runs fully client-side, no API, no cost.
// Pure parsers are exported separately so they can be tested in Node without a browser.
import { shiftDDMMYY, timeframeMinutes } from './tradeMath.ts';
import type { XauStrategy } from '../types';
import { activeToolbarPill, directionFromPixels, findRedPillRect, outcomeFromPixels, positionToolFromPixels, rrForDetectedOutcome, votePillPolarity } from './ocrPixels.ts';
import { isMonthToken, parseAxisDateText, parseAxisDateTime, redReplayMarkerXs, rightmostRedReplayMarkerX } from './ocrMarker.ts';

export interface ExtractResult {
  instrument?: 'XAUUSD' | 'US100';
  timeframe?: string;
  tradeType?: 'Long' | 'Short';
  rrRaw?: number;
  rrTier?: number; // snapped to the selector grid; 0 = never reached 2R
  outcome?: 'Win' | 'Lose';
  dateStr?: string; // exit/close date, DDMMYY digits (dark crosshair box)
  timeStr?: string; // exit/close time HH:MM
  entryDateStr?: string; // entry date, DDMMYY digits (red vertical-line box)
  entryTimeStr?: string; // entry time HH:MM
  warnings: string[];
}

export interface OcrWord {
  text: string;
  x0: number; y0: number; x1: number; y1: number; // original-image px
}

const RR_TIERS = [2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
const RR_BUFFER = 0.1; // within 0.1 rounds UP: 5.9 -> 6 eligible, 5.89 -> not (falls to 5.5).

/** Snap a raw max-RR reading onto the tier grid with a 0.1 buffer.
 *  Returns the highest tier T where raw >= T - 0.1, or 0 if it never reached ~2R. */
export function snapRR(raw: number): number {
  let best = 0;
  for (const t of RR_TIERS) {
    if (raw + 1e-9 >= t - RR_BUFFER) best = t;
  }
  return best;
}

/** Map a TradingView title interval token ('15', '1h', 'D', '2D', 'W'...) to the app's timeframe ids. */
export function mapTimeframe(tok: string): string | undefined {
  const t = tok.trim().toLowerCase();
  const mins: Record<string, string> = { '15': '15m', '30': '30m', '45': '45m', '60': '1h', '120': '2h', '180': '3h', '240': '4h', '360': '6h', '720': '12h' };
  if (mins[t]) return mins[t];
  if (/^\d{1,3}$/.test(t)) return `${Number(t)}m`;
  let m = t.match(/^(\d{1,2})m$/); if (m) return mins[m[1]] || `${m[1]}m`;
  m = t.match(/^(\d{1,2})h$/); if (m) return `${m[1]}h`;
  m = t.match(/^(\d?)d$/); if (m) return `${m[1] || '1'}d`;
  m = t.match(/^\d?w$/); if (m) return '1w';
  return undefined;
}

/** One FXReplay top-bar interval token ("1m", "15m", "4h") with tesseract's tiny-text slips fixed:
 *  1 -> i/l ("Im", "l5m"), m -> rn/n. 1D/1W are left out (they collide with the bottom range selector). */
export function normalizeToolbarTf(raw: string): string | undefined {
  const t = raw.trim().toLowerCase().replace(/\s+/g, '');
  const m = t.match(/^([0-9il]{1,2})(m|rn|n|h)$/);
  if (!m) return undefined;
  const num = m[1].replace(/[il]/g, '1');
  const id = `${num}${m[2] === 'h' ? 'h' : 'm'}`;
  return /^(1m|3m|5m|15m|30m|1h|2h|3h|4h|6h|12h)$/.test(id) ? id : undefined;
}

/**
 * Turn raw OCR output into trade fields.
 * sampleBg returns the median background color behind a word (or null when unavailable,
 * e.g. in Node tests) — used to tell the dark crosshair date label from the red replay marker.
 */
export function parseFields(
  text: string,
  words: OcrWord[],
  sampleBg: (w: OcrWord) => [number, number, number] | null,
  dateWords: OcrWord[] = words, // axis-strip words when a targeted pass ran (cleaner read)
  strategy: XauStrategy = 'MACD',
  // Glyph-peak lightness (p95) for the top-bar highlight check. Median mixes the
  // word's own glyphs into the reading: a tight white-text box ("3h") can outshine
  // the active pill ("1m"). Peak isolates glyph brightness: active ~246 vs dim ~136.
  samplePeak?: (w: OcrWord) => number | null
): ExtractResult {
  const warnings: string[] = [];
  const res: ExtractResult = { warnings };
  const flat = text.replace(/\s+/g, ' ');

  // Instrument - handles both TradingView (Gold Spot) and FXReplay (XAUUSD)
  if (/gold spot|xauusd|\bxau\b/i.test(flat)) res.instrument = 'XAUUSD';
  else if (/us ?100|nas ?100|nasdaq ?100|\bndx\b/i.test(flat)) res.instrument = 'US100';

  // Timeframe - dual: TradingView (Pepperstone/Capital.com) and FXReplay (FXReplay)
  // Keep TradingView anchors intact, add FXReplay as explicit fallback
  // XAU may be read as "XAU USD" with space/slash, so allow any non-alphanum between
  const tfm = flat.match(/[·\-.,|]\s*(\d{1,3}\s*[mhdw]?|[dw])\s*[·\-.,|]{0,3}\s*pepperstone/i)
    || flat.match(/[·\-.,|]\s*(\d{1,3}\s*[mhdw]?|[dw])\s*[·\-.,|]{0,3}\s*fxreplay/i)
    || flat.match(/[·\-.,|]\s*(\d{1,3}\s*[mhdw]?|[dw])\s*[·\-.,|]{0,3}\s*capital\.com/i)
    || flat.match(/(?:xau[^a-z0-9]*usd|gold)[^a-z0-9]{0,10}(\d{1,3}\s*[mhdw]?|[dw])\b/i)
    || flat.match(/dollar\s*[·\-.,|]{0,4}\s*(\d{1,3}\s*[mhdw]?|[dw])\b/i)
    || flat.match(/\b(\d{1,3})\s*[·\-.,|]\s*OANDA\b/i);
  if (tfm) res.timeframe = mapTimeframe(tfm[1].replace(/\s+/g, ''));
  if (!res.timeframe) {
    // New FXReplay provider: no "XAU/USD · 1 · FXReplay" title. Top bar is a row of
    // timeframe buttons (1m 3m 5m ... 1D 1W); the ACTIVE one has a bright highlight
    // while the rest are dim. Pick the brightest timeframe word in the top strip.
    // Keep the active toolbar fallback when the title is absent.
    // NOTE: 1D/1W are deliberately excluded — the SNR flow never uses daily/weekly
    // and "1D" also collides with the bottom range selector (DlCg9Dn.png read "1 day").
    // Tiny top-bar text also confuses tesseract: 1→i/l, m→rn/n ("Im" really means 1m).
    const isNewFx = /analytics|whisper|utc-4|object tree|watchlist/i.test(flat);
    if (isNewFx) {
      const normalizeTopTf = normalizeToolbarTf;
      const maxY = Math.max(1, ...words.map(w => w.y1));
      const tfWords = words
        .map(w => ({ w, id: normalizeTopTf(w.text) }))
        .filter(item => item.id !== undefined && item.w.y0 < maxY * 0.12);
      // Prefer glyph-peak over median: the active token's text is bright white,
      // inactive tokens are dim gray — median is polluted by whichever fills the box.
      const brightness = (w: OcrWord): number => {
        if (samplePeak) {
          const p = samplePeak(w);
          if (p != null) return p;
        }
        const bg = sampleBg(w);
        return bg ? (bg[0] + bg[1] + bg[2]) / 3 : -1;
      };
      let best: { w: OcrWord; id: string } | undefined;
      let bestLight = -1;
      for (const item of tfWords) {
        const light = brightness(item.w);
        if (light > bestLight) { bestLight = light; best = item as { w: OcrWord; id: string }; }
      }
      if (best && bestLight > 0) {
        res.timeframe = mapTimeframe(best.id);
      } else if (tfWords.length) {
        // bg unavailable (Node tests) — fall back to leftmost (new FXReplay defaults to 1m first)
        res.timeframe = mapTimeframe(tfWords.sort((a, b) => a.w.x0 - b.w.x0)[0].id as string);
      }
    }
  }
  if (!res.timeframe) warnings.push('timeframe not read');

  // RR — TradingView prints "Risk/reward ratio: 2.01" on the position tool.
  // OCR often mangles the "Risk/" prefix, so anchor on "reward ratio(s)" instead.
  if (strategy === 'MACD') {
  const rrm = flat.match(/(?:r[il1]?s?k?\s*\/?\s*)?reward\s*rat[il1]os?[:;]?\s*(\d+(?:[.,]\d{1,2})?)/i);
  if (rrm) {
    let v = parseFloat(rrm[1].replace(',', '.'));
    // Dot sometimes drops ("2.01" -> "201"); shift it back if the value is implausible.
    if (v > 10 && v < 1000) v = v / 100;
    if (v <= 10) {
      res.rrRaw = v;
      res.rrTier = snapRR(v);
    } else {
      warnings.push('RR looked wrong — set it manually');
    }
  } else {
    warnings.push('RR not read');
  }
  }

  // Direction: the "Target:" label sits above the entry for longs, below for shorts.
  // The RR tooltip ("...reward ratio...") sits at the entry and is essentially always
  // readable (we just read RR from it), so compare Target to it. Fall back to Target-vs-Stop.
  const yMid = (w: OcrWord) => (w.y0 + w.y1) / 2;
  const tw = words.find(w => /^targ[e3]t/i.test(w.text));
  const tipW = words.find(w => /reward|ratio|closed|pnl|pol/i.test(w.text));
  const sw = words.find(w => /^st[o0]p/i.test(w.text));
  if (tw && tipW && Math.abs(yMid(tw) - yMid(tipW)) > 5) {
    res.tradeType = yMid(tw) < yMid(tipW) ? 'Long' : 'Short';
  } else if (tw && sw && Math.abs(yMid(tw) - yMid(sw)) > 5) {
    res.tradeType = yMid(tw) < yMid(sw) ? 'Long' : 'Short';
  }

  // Outcome: the RR/PnL tooltip sits on a RED box for a loss, a BLUE/teal box for a win. That
  // box color is the most reliable signal — the tiny "Closed PnL: -x" text is often unreadable.
  // An explicit minus sign, when read, is definitive.
  if (strategy === 'MACD') {
  let lost: boolean | undefined;
  const tipWord = words.find(w => /reward|ratio/i.test(w.text)) || words.find(w => /closed/i.test(w.text));
  if (tipWord) { const bg = sampleBg(tipWord); if (bg && Math.max(bg[0], bg[1], bg[2]) > 60) lost = bg[0] > bg[2] + 25 && bg[0] > 120; }
  if (/c[li]osed\s*p[o0][nli]l?\s*[:;]?\s*[-–—~]\s*\d/i.test(flat)) lost = true;
  if (lost != null) res.outcome = lost ? 'Lose' : 'Win';
  else if (res.rrTier != null) res.outcome = res.rrTier >= 2 ? 'Win' : 'Lose';
  // A loss hit the stop before the drawn target, so the drawn RR is NOT the max reached.
  // Default the max-RR tier to <2 (reads as a loss); the user bumps it if price ran past 2R.
  if (lost) { res.rrTier = 0; if (res.rrRaw != null) warnings.push('loss detected — set Max RR if price ran past 2R'); }
  }

  // Date/time: find day-name words, rebuild each axis label line, prefer the DARK
  // crosshair box over the RED replay-start marker. OCR may glue the parts ("Thu10Nov22"),
  // so separators are optional everywhere except before the time.
  // Anchor date detection on the MONTH word: OCR frequently drops the day-name ("Thu") but
  // keeps the month. Reconstruct a TIGHT line around the month (one box, not its neighbour),
  // then require day+month+year. Time is optional; (?!:) stops an hour being read as the year.
  // Month check is typo-tolerant (isMonthToken: "0ct"→Oct, "5ep"→Sep, "n0v"→Nov).
  type Cand = { dateStr: string; timeStr: string; dark: boolean; red: boolean; x: number };
  const cands: Cand[] = [];
  for (const mw of dateWords) {
    if (!isMonthToken(mw.text)) continue;
    const cy = (mw.y0 + mw.y1) / 2;
    const line = dateWords
      .filter(w => Math.abs((w.y0 + w.y1) / 2 - cy) < 12 && w.x0 >= mw.x0 - 50 && w.x0 < mw.x0 + 220)
      .sort((a, b) => a.x0 - b.x0)
      .map(w => w.text).join(' ');
    const parsed = parseAxisDateTime(line);
    if (!parsed) continue;
    const bg = sampleBg(mw);
    const red = !!bg && bg[0] > 140 && bg[0] > bg[2] + 40;
    const dark = !!bg && Math.max(bg[0], bg[1], bg[2]) < 95;
    cands.push({ ...parsed, dark, red, x: mw.x0 });
  }
  // Chart-marker convention: ENTRY is marked with a red vertical line (red axis box),
  // EXIT with the crosshair (dark axis box). Duration = exit - entry.
  const toParts = (c: Cand) => ({ dateStr: c.dateStr, timeStr: c.timeStr });
  const byX = (a: Cand, b: Cand) => a.x - b.x;
  const darks = cands.filter(c => c.dark).sort(byX);
  const reds = cands.filter(c => c.red).sort(byX);
  const neutrals = cands.filter(c => !c.dark && !c.red).sort(byX);

  // Strict color keying: RED axis box = ENTRY, DARK/black axis box = EXIT. Never swap them, so
  // a missing box leaves its field blank+flagged instead of borrowing the other box's date.
  // Swing marks BOTH ends with red lines (left = start, right = end); its dark crosshair box is
  // only where the mouse sat, so it is never read as the end.
  const exitC = strategy === 'Swing'
    ? (reds.length >= 2 ? reds[reds.length - 1] : undefined)
    : darks[darks.length - 1] ?? neutrals[neutrals.length - 1];
  const entryC = strategy === 'Swing' ? reds[0] : reds[reds.length - 1];
  // MACD and Swing both log entry + exit (Swing: start + end). SNR is entry-only.
  if (strategy !== 'SNR') {
    if (exitC) {
      const p = toParts(exitC);
      res.dateStr = p.dateStr; res.timeStr = p.timeStr;
      if (!p.timeStr) warnings.push('exit time unreadable — set it manually');
    } else {
      warnings.push(strategy === 'Swing' ? 'end not read (need a 2nd red marker line)' : 'exit not read (no dark marker found)');
    }
  }
  if (entryC) {
    const p = toParts(entryC);
    res.entryDateStr = p.dateStr; res.entryTimeStr = p.timeStr;
    if (!p.timeStr) warnings.push('entry time unreadable — set it manually');
  } else {
    warnings.push('entry not read (no red marker found)');
  }

  return res;
}

// ---------- Browser orchestration ----------

// ponytail: 2x verified against a real 1080p screenshot (1.5x lost the RR digits and tooltips).
const OCR_SCALE = 2;
// Date-box strip. TradingView red at 0.94-0.96, FXReplay similar, use 0.80-0.98 to capture both + full-screen overlay
const BAND_Y0 = 0.80, BAND_Y1 = 0.98, BAND_SCALE = 4;

function otsuThreshold(d: Uint8ClampedArray): number {
  const hist = new Array(256).fill(0); let total = 0;
  for (let i = 0; i < d.length; i += 4) { hist[d[i]]++; total++; }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, max = 0, thr = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF); if (v > max) { max = v; thr = i; }
  }
  return thr;
}

/** Median luminance of the top bar (0-5% height, left 60%), where the instrument /
 *  timeframe title lives. TradingView's light theme puts dark text on a light bar;
 *  FXReplay (and TradingView dark) put white text on a dark bar. This is the one
 *  region whose polarity decides whether the full-image OCR pass should invert. */
function topBarIsLight(bmp: ImageBitmap): boolean {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * 0.6));
  c.height = Math.max(1, Math.round(bmp.height * 0.05));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const hist = new Array(256).fill(0);
  let n = 0;
  for (let i = 0; i < d.length; i += 16) {
    hist[Math.round((d[i] + d[i + 1] + d[i + 2]) / 3)]++;
    n++;
  }
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= n / 2) return i >= 110;
  }
  return false;
}

/** Tight OCR crop for the instrument/timeframe title strip. Tesseract drops the
 *  strip on a full chart frame (too much line noise), so read it on its own at 3x.
 *  Polarity follows the bar: dark-on-light for TradingView light theme, inverted
 *  for FXReplay / TradingView dark. */
export function makeTitleCanvas(bmp: ImageBitmap, invert: boolean): { canvas: HTMLCanvasElement; scale: number } {
  const scale = 3;
  const sw = Math.max(1, Math.round(bmp.width * 0.6));
  const sh = Math.max(1, Math.round(bmp.height * 0.045));
  const c = document.createElement('canvas');
  c.width = sw * scale; c.height = sh * scale;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.filter = invert ? 'invert(1) grayscale(1)' : 'grayscale(1)';
  ctx.drawImage(bmp, 0, 0, sw, sh, 0, 0, c.width, c.height);
  return { canvas: c, scale };
}

/** Full-image OCR canvas. Light-theme screenshots (TradingView) already read as
 *  dark-on-light and must stay as-is; dark chrome (FXReplay, TradingView dark) is
 *  inverted so white-on-black text becomes black-on-white for tesseract. */
export function makeFullCanvas(bmp: ImageBitmap, invert = true): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * OCR_SCALE); c.height = Math.round(bmp.height * OCR_SCALE);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.filter = invert ? 'invert(1) grayscale(1)' : 'grayscale(1)';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

/** Tight date-strip canvas via the BLUE channel: white box text is bright in blue while BOTH the
 *  red entry box and the dark exit box are dark, so inverting blue + Otsu gives crisp black text on
 *  white for both — the grayscale-invert path lost the red box to low contrast. */
export function makeBandCanvas(bmp: ImageBitmap): { canvas: HTMLCanvasElement; sy: number; scale: number } {
  const sy = Math.round(bmp.height * BAND_Y0);
  const sh = Math.round(bmp.height * (BAND_Y1 - BAND_Y0));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * BAND_SCALE); c.height = Math.round(sh * BAND_SCALE);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, sy, bmp.width, sh, 0, 0, c.width, c.height);
  const im = ctx.getImageData(0, 0, c.width, c.height); const d = im.data;
  for (let i = 0; i < d.length; i += 4) { const v = 255 - d[i + 2]; d[i] = d[i + 1] = d[i + 2] = v; }
  const t = otsuThreshold(d);
  for (let i = 0; i < d.length; i += 4) { const v = d[i] > t ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; }
  ctx.putImageData(im, 0, 0);
  return { canvas: c, sy, scale: BAND_SCALE };
}

/** Targeted OCR crop for the axis label sitting on the red replay line.
 *  The label text changed color across TradingView versions (white, now black),
 *  so polarity is detected, never assumed: isolate the solid pill rect by its
 *  red fill, vote the text polarity from interior brightness masses, then
 *  binarize so glyphs are always dark-on-light. Falls back to the legacy
 *  blue-invert full crop when no red block is found (yesterday's behavior). */
export function makeMarkerDateCanvas(bmp: ImageBitmap, markerX: number): { canvas: HTMLCanvasElement; tight: boolean } {
  const scale = 5;
  const sx = Math.max(0, Math.round(markerX - Math.min(180, bmp.width * 0.1)));
  const right = Math.min(bmp.width, Math.round(markerX + Math.min(180, bmp.width * 0.1)));
  // The axis row sits at ~0.88H on FXReplay but at ~0.94-0.96H on TradingView
  // (less space below the axis). Cover the whole bottom fifth so both layouts
  // put the pill inside the crop.
  const top = Math.round(bmp.height * 0.80);
  const bottom = Math.min(bmp.height, Math.round(bmp.height * 0.995));
  const sw = Math.max(1, right - sx);
  const sh = Math.max(1, bottom - top);
  const probe = document.createElement('canvas');
  probe.width = sw; probe.height = sh;
  const pctx = probe.getContext('2d', { willReadFrequently: true })!;
  pctx.drawImage(bmp, sx, top, sw, sh, 0, 0, sw, sh);
  const raw = pctx.getImageData(0, 0, sw, sh);
  const localX = Math.max(0, Math.min(sw - 1, Math.round(markerX - sx)));
  // Axis rows only: labels live here; chart-area red blocks must not qualify.
  // Height cap rejects the position-tool boxes; the pill itself is ~20-30px.
  const pill = findRedPillRect(raw.data, sw, sh, localX,
                               { maxH: Math.max(30, Math.round(bmp.height * 0.05)) });
  const polarity = pill ? votePillPolarity(raw.data, sw, pill) : 'none';
  // Black glyphs read straight off luminance; anything else keeps the legacy
  // blue-invert path bit-for-bit (white text keeps yesterday's rendering).
  const luminance = !!pill && polarity === 'dark';
  // Legacy fallback when no red pill is found: keep yesterday's axis band crop.
  const fallbackY0 = Math.max(0, Math.round(bmp.height * 0.885) - top);
  const fallbackY1 = Math.min(sh, Math.round(bmp.height * 0.935) - top);
  const box = pill ?? { x0: 0, y0: fallbackY0, x1: sw - 1, y1: Math.max(fallbackY0 + 1, fallbackY1) };
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((box.x1 - box.x0 + 1) * scale));
  canvas.height = Math.max(1, Math.round((box.y1 - box.y0 + 1) * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx + box.x0, top + box.y0, box.x1 - box.x0 + 1, box.y1 - box.y0 + 1,
                0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = luminance
      ? Math.round((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3)
      : 255 - pixels[i + 2];
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  const threshold = otsuThreshold(pixels);
  for (let i = 0; i < pixels.length; i += 4) {
    const value = pixels[i] > threshold ? 255 : 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, tight: !!pill };
}

/** The active top-bar interval pill alone, 6x, glyphs dark on white (light text on a mid-grey pill). */
export function makeToolbarPillCanvas(bmp: ImageBitmap, pill: { x0: number; y0: number; x1: number; y1: number }): HTMLCanvasElement {
  const scale = 6;
  const sw = pill.x1 - pill.x0 + 1, sh = pill.y1 - pill.y0 + 1;
  const canvas = document.createElement('canvas');
  canvas.width = sw * scale; canvas.height = sh * scale;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, pill.x0, pill.y0, sw, sh, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = Math.round((px[i] + px[i + 1] + px[i + 2]) / 3);
  const threshold = otsuThreshold(px);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = px[i] > threshold ? 0 : 255;
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Yesterday's marker crop verbatim: wide blue-invert. Second chance when the
 *  tight pill crop parses to nothing (misdetected block, odd layout). */
export function makeMarkerDateFallbackCanvas(bmp: ImageBitmap, markerX: number): HTMLCanvasElement {
  const scale = 5;
  const sx = Math.max(0, Math.round(markerX - Math.min(180, bmp.width * 0.1)));
  const right = Math.min(bmp.width, Math.round(markerX + Math.min(180, bmp.width * 0.1)));
  const sy = Math.round(bmp.height * 0.80);
  const bottom = Math.min(bmp.height, Math.round(bmp.height * 0.995));
  const sw = Math.max(1, right - sx);
  const sh = Math.max(1, bottom - sy);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = 255 - pixels[i + 2];
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  const threshold = otsuThreshold(pixels);
  for (let i = 0; i < pixels.length; i += 4) {
    const value = pixels[i] > threshold ? 255 : 0;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface ScanOptions {
  signal?: AbortSignal;
  /** Polled after each OCR pass — return true to abandon the scan (stale link). Cheap. */
  isCancelled?: () => boolean;
}

function throwIfCancelled(opts?: ScanOptions): void {
  if (opts?.signal?.aborted || opts?.isCancelled?.()) {
    throw new DOMException('scan superseded', 'AbortError');
  }
}

// Shared tesseract worker: booting + parsing eng data costs seconds per scan, so the
// worker lives across scans within the session. Scans are sequenced (a new scan kills
// the old one via abortOcr), so one worker is enough and accuracy is untouched.
let sharedWorkerP: Promise<any> | null = null;
let scansInFlight = 0;
let activeLogger: ((m: any) => void) | null = null;

async function getWorker(): Promise<any> {
  if (!sharedWorkerP) {
    const { createWorker } = await import('tesseract.js');
    sharedWorkerP = createWorker('eng', 1, {
      workerPath: '/ocr/worker.min.js',
      workerBlobURL: false,
      corePath: '/ocr/tesseract-core-lstm.wasm.js',
      langPath: '/ocr',
      cacheMethod: 'none',
      logger: (m: any) => activeLogger?.(m)
    }).catch((err: unknown) => {
      sharedWorkerP = null;
      throw err;
    });
  }
  return sharedWorkerP;
}

/** Kill the shared worker if a scan is using it — the only way to actually stop a
 * mid-recognize CPU burn (tesseract has no cancel). No-op when idle, so warm reuse
 * across sequential scans is preserved. */
export function abortOcr(): void {
  if (scansInFlight === 0) return;
  const p = sharedWorkerP;
  sharedWorkerP = null;
  if (p) p.then(w => { try { w.terminate(); } catch { /* already dead */ } }).catch(() => {});
}

export async function extractTradeFromImage(
  src: Blob,
  onProgress?: (msg: string) => void,
  strategy: XauStrategy = 'MACD',
  lockedRr = 1,
  opts?: ScanOptions
): Promise<ExtractResult> {
  scansInFlight += 1;
  const myLogger = (m: any) => { if (m.status === 'recognizing text') onProgress?.(`Reading screenshot… ${Math.round(m.progress * 100)}%`); };
  activeLogger = myLogger;
  try {
  onProgress?.('Loading image…');
  throwIfCancelled(opts);
  const bmp = await createImageBitmap(src);
  throwIfCancelled(opts);

  // Original-color canvas for pixel checks (direction fallback + label bg sampling)
  const color = document.createElement('canvas');
  color.width = bmp.width; color.height = bmp.height;
  const cctx = color.getContext('2d', { willReadFrequently: true })!;
  cctx.drawImage(bmp, 0, 0);

  const invertFull = !topBarIsLight(bmp);
  const ocrCanvas = makeFullCanvas(bmp, invertFull);

  onProgress?.(sharedWorkerP ? 'Loading OCR engine…' : 'Loading local OCR engine…');
  const worker = await getWorker();
  throwIfCancelled(opts);
  const sampleBg = (w: OcrWord): [number, number, number] | null => {
    const x0 = Math.max(0, Math.floor(w.x0)), y0 = Math.max(0, Math.floor(w.y0));
    const ww = Math.max(1, Math.min(color.width - x0, Math.ceil(w.x1 - w.x0)));
    const hh = Math.max(1, Math.min(color.height - y0, Math.ceil(w.y1 - w.y0)));
    const px = cctx.getImageData(x0, y0, ww, hh).data;
    const rs: number[] = [], gs: number[] = [], bs: number[] = [];
    const step = Math.max(1, Math.floor((ww * hh) / 40));
    for (let i = 0; i < ww * hh; i += step) {
      rs.push(px[i * 4]); gs.push(px[i * 4 + 1]); bs.push(px[i * 4 + 2]);
    }
    const med = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    return [med(rs), med(gs), med(bs)];
  };
  // Glyph-peak lightness (p95) over the word box: isolates how bright the TEXT is,
  // ignoring background fill. Active top-bar token ~246 (white) vs inactive ~136.
  const samplePeak = (w: OcrWord): number | null => {
    const x0 = Math.max(0, Math.floor(w.x0)), y0 = Math.max(0, Math.floor(w.y0));
    const ww = Math.max(1, Math.min(color.width - x0, Math.ceil(w.x1 - w.x0)));
    const hh = Math.max(1, Math.min(color.height - y0, Math.ceil(w.y1 - w.y0)));
    const px = cctx.getImageData(x0, y0, ww, hh).data;
    const lights: number[] = [];
    const step = Math.max(1, Math.floor((ww * hh) / 80));
    for (let i = 0; i < ww * hh; i += step) {
      lights.push((px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3);
    }
    if (!lights.length) return null;
    lights.sort((a, b) => a - b);
    return lights[Math.min(lights.length - 1, Math.floor(lights.length * 0.95))];
  };

    onProgress?.('Reading screenshot…');
    const { data } = await worker.recognize(ocrCanvas);
    throwIfCancelled(opts);
    const fullWords: OcrWord[] = (data.words || []).map((w: any) => ({
      text: w.text,
      x0: w.bbox.x0 / OCR_SCALE, y0: w.bbox.y0 / OCR_SCALE,
      x1: w.bbox.x1 / OCR_SCALE, y1: w.bbox.y1 / OCR_SCALE
    }));

    // Dedicated title-strip read (Gold Spot / XAUUSD + timeframe). The full-frame
    // pass routinely drops this one line among the chart's line noise.
    const title = makeTitleCanvas(bmp, invertFull);
    const titleData = (await worker.recognize(title.canvas)).data;
    throwIfCancelled(opts);
    const titleWords: OcrWord[] = (titleData.words || []).map((w: any) => ({
      text: w.text,
      x0: w.bbox.x0 / title.scale, y0: w.bbox.y0 / title.scale,
      x1: w.bbox.x1 / title.scale, y1: w.bbox.y1 / title.scale
    }));

    // Read just the axis date strip via the blue-channel tight crop — the reliable date path.
    onProgress?.('Reading the time axis…');
    const { canvas: band, sy: bandSy, scale: bandScale } = makeBandCanvas(bmp);
    const bandData = (await worker.recognize(band)).data;
    throwIfCancelled(opts);
    const bandWords: OcrWord[] = (bandData.words || []).map((w: any) => ({
      text: w.text,
      x0: w.bbox.x0 / bandScale, y0: w.bbox.y0 / bandScale + bandSy,
      x1: w.bbox.x1 / bandScale, y1: w.bbox.y1 / bandScale + bandSy
    }));
    const dateWords = bandWords.length ? bandWords : fullWords;

    const res = parseFields(
      `${data.text}\n${titleData.text || ''}`,
      [...fullWords, ...titleWords],
      sampleBg, dateWords, strategy, samplePeak
    );

    // Ground truth for entry is the rightmost tall red replay line. OCRing the whole time-axis
    // strip alone is fragile: labels near its lower edge can be clipped or split into words.
    // Skip this extra ~0.9M-px pass when the band already gave a full date+time.
    const originalPixels = cctx.getImageData(0, 0, color.width, color.height).data;

    // Timeframe ground truth on FXReplay: the one lighter (active) pill in the top bar. Read only that
    // pill, so a dropped/misread "1m" can no longer fall through to the next pill (5m/15m).
    const pill = activeToolbarPill(originalPixels, color.width, color.height);
    if (pill) {
      const pillText = (await worker.recognize(makeToolbarPillCanvas(bmp, pill))).data.text;
      throwIfCancelled(opts);
      const tok = pillText.trim().toLowerCase().replace(/\s+/g, '');
      const id = normalizeToolbarTf(tok) ?? (/^1[dw]$/.test(tok) ? tok : undefined);
      if (id) {
        res.timeframe = mapTimeframe(id);
        res.warnings = res.warnings.filter(w => w !== 'timeframe not read');
      }
    }

    if (strategy === 'Swing') {
      // Both ends are red marker lines: leftmost label = start, rightmost = end. The tight crop keeps
      // only the RED pill, so the dark mouse-crosshair box can't leak in; no wide fallback, a hidden
      // label stays blank + flagged instead of borrowing the crosshair's time.
      const xs = redReplayMarkerXs(originalPixels, color.width, color.height);
      const readLabel = async (x: number) => {
        const m = makeMarkerDateCanvas(bmp, x);
        if (!m.tight) return null;
        const text = (await worker.recognize(m.canvas)).data.text;
        throwIfCancelled(opts);
        return parseAxisDateText(text);
      };
      if (xs.length) {
        onProgress?.('Reading the start/end markers…');
        const start = await readLabel(xs[0]);
        const end = xs.length >= 2 ? await readLabel(xs[xs.length - 1]) : null;
        if (start) { res.entryDateStr = start.dateStr; res.entryTimeStr = start.timeStr; }
        if (end) { res.dateStr = end.dateStr; res.timeStr = end.timeStr; }
        else if (xs.length >= 2) { res.dateStr = undefined; res.timeStr = undefined; }
        res.warnings = res.warnings.filter(w => !/^(entry|end|exit) (not read|time unreadable)/i.test(w));
        if (!res.entryDateStr) res.warnings.push('start not read — type it');
        else if (!res.entryTimeStr) res.warnings.push('start time unreadable — type it');
        if (xs.length < 2) res.warnings.push('end not read (need a 2nd red marker line)');
        else if (!res.dateStr || !res.timeStr) res.warnings.push('end label unreadable (mouse crosshair over it?) — type the end');
      }
    }

    const markerX = rightmostRedReplayMarkerX(originalPixels, color.width, color.height);
    if (strategy !== 'Swing' && markerX != null && (!res.entryDateStr || !res.entryTimeStr)) {
      onProgress?.('Reading the entry marker…');
      const marker = makeMarkerDateCanvas(bmp, markerX);
      const markerText = (await worker.recognize(marker.canvas)).data.text;
      throwIfCancelled(opts);
      let markerDate = parseAxisDateText(markerText);
      if (!markerDate && marker.tight) {
        const fallbackText = (await worker.recognize(makeMarkerDateFallbackCanvas(bmp, markerX))).data.text;
        throwIfCancelled(opts);
        markerDate = parseAxisDateText(fallbackText);
      }
      if (markerDate) {
        res.entryDateStr = markerDate.dateStr;
        res.entryTimeStr = markerDate.timeStr;
        res.warnings = res.warnings.filter(warning => !/^entry (?:not read|time unreadable)/i.test(warning));
        if (!markerDate.timeStr) res.warnings.push('entry time unreadable — set it manually');
      }
    }
    // One shared frame read + one tool scan for both checks (was: three full-frame
    // reads and two tool sweeps). Same pixels in, same result out.
    const sharedTool = positionToolFromPixels(cctx, color.width, color.height, originalPixels);
    if (!res.tradeType) {
      const dir = directionFromPixels(cctx, color.width, color.height, originalPixels, sharedTool);
      if (dir) res.tradeType = dir;
      else res.warnings.push('direction not read — set Long/Short manually');
    }

    // SNR: Win/Lose from which position-tool edge price hit first. (Swing's result comes from its TP1/TP2 scenario.)
    if (strategy === 'SNR') {
      const outcome = outcomeFromPixels(cctx, color.width, color.height, originalPixels, sharedTool);
      if (outcome) {
        res.outcome = outcome;
        res.rrTier = rrForDetectedOutcome(outcome, lockedRr);
      } else {
        res.warnings.push('outcome not read — select Max RR manually');
      }
    }

    // RR often fails because the tiny "Risk/reward ratio: X" line (2nd line of the tooltip) is
    // unreadable at the full-image 2x scale. If "Closed"/"Qty"/etc. was read, we know where the
    // tooltip is — crop it and re-OCR at 5x, which reads that line reliably.
    if (strategy === 'MACD' && res.rrTier == null) {
      const anchor = fullWords.find(w => /^closed$/i.test(w.text))
        || fullWords.find(w => /closed|reward|^rat[il1]o|^qty|p[on]l/i.test(w.text));
      if (anchor) {
        onProgress?.('Reading the RR…');
        const rx = Math.max(0, Math.floor(anchor.x0 - 12));
        const ry = Math.max(0, Math.floor(anchor.y0 - 26));
        const rw = Math.min(bmp.width - rx, 340);
        const rh = Math.min(bmp.height - ry, 74);
        const tc = document.createElement('canvas');
        tc.width = Math.round(rw * 5); tc.height = Math.round(rh * 5);
        const tctx = tc.getContext('2d')!;
        tctx.imageSmoothingEnabled = true; tctx.imageSmoothingQuality = 'high';
        tctx.filter = 'invert(1) grayscale(1)';
        tctx.drawImage(bmp, rx, ry, rw, rh, 0, 0, tc.width, tc.height);
        const ttext = (await worker.recognize(tc)).data.text;
        throwIfCancelled(opts);
        const rrm = ttext.match(/reward\s*rat[il1o]*s?[:;]?\s*(\d+(?:[.,]\d{1,2})?)/i)
          || ttext.match(/rat[il1o]+s?[:;]?\s*(\d+(?:[.,]\d{1,2})?)/i);
        if (rrm) {
          let v = parseFloat(rrm[1].replace(',', '.'));
          if (v > 10 && v < 1000) v = v / 100;
          if (v > 0 && v <= 10) {
            res.rrRaw = v;
            res.rrTier = res.outcome === 'Lose' ? 0 : snapRR(v);
            res.warnings = res.warnings.filter(w => w !== 'RR not read');
          }
        }
      }
    }

    // Axis boxes show candle-OPEN time; trades enter/exit on candle CLOSE, so add the timeframe
    // to both (shifting both equally keeps the duration correct). Only when the timeframe is known.
    const tfMin = timeframeMinutes(res.timeframe);
    if (strategy === 'MACD' && tfMin) {
      if (res.entryDateStr && res.entryTimeStr) {
        const s = shiftDDMMYY(res.entryDateStr, res.entryTimeStr, tfMin);
        res.entryDateStr = s.dateStr; res.entryTimeStr = s.timeStr;
      }
      if (res.dateStr && res.timeStr) {
        const s = shiftDDMMYY(res.dateStr, res.timeStr, tfMin);
        res.dateStr = s.dateStr; res.timeStr = s.timeStr;
      }
    }
    try { bmp.close?.(); } catch { /* GC handles it */ }
    return res;
  } finally {
    scansInFlight = Math.max(0, scansInFlight - 1);
    if (activeLogger === myLogger) activeLogger = null;
  }
}
