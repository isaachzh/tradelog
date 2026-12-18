export interface PositionToolPixels {
  direction: 'Long' | 'Short';
  x0: number;
  x1: number;
  redY0: number;
  redY1: number;
  blueY0: number;
  blueY1: number;
}

/** Find the rightmost TradingView position tool from its substantial paired red/blue rectangles.
 * Row coverage rejects thin replay markers, candles and indicator lines that share those colors.
 * Pass a shared ImageData to skip a redundant full-frame read (perf). */
export function positionToolFromPixels(ctx: CanvasRenderingContext2D, w: number, h: number, shared?: Uint8ClampedArray): PositionToolPixels | undefined {
  const img = shared ?? ctx.getImageData(0, 0, w, h).data;
  const step = 2;
  const y0 = Math.floor(h * 0.06), y1 = Math.floor(h * 0.82), x1 = Math.floor(w * 0.92);
  const pairedColumns: number[] = [];
  // Dual: TradingView and FXReplay share same red/blue but FXReplay has black bold outline, keep thresholds lenient
  const isBlue = (r: number, g: number, b: number) => b > r + 10 && b > g + 5 && b > 80;
  const isRed = (r: number, g: number, b: number) => r > b + 10 && r > g + 5 && r > 80;

  for (let x = 0; x < x1; x += step) {
    let red = 0, blue = 0;
    for (let y = y0; y < y1; y += step) {
      const i = (y * w + x) * 4, r = img[i], g = img[i + 1], b = img[i + 2];
      if (isBlue(r, g, b)) blue++;
      else if (isRed(r, g, b)) red++;
    }
    if (red >= 6 && blue >= 6) pairedColumns.push(x);
  }

  const runs: Array<{ x0: number; x1: number }> = [];
  for (const x of pairedColumns) {
    const last = runs[runs.length - 1];
    if (!last || x - last.x1 > step * 2) runs.push({ x0: x, x1: x });
    else last.x1 = x;
  }
  const run = runs.filter(candidate => candidate.x1 - candidate.x0 >= 16).pop();
  if (!run) return undefined;

  const columnCount = Math.floor((run.x1 - run.x0) / step) + 1;
  const largestBand = (matches: (r: number, g: number, b: number) => boolean): { y0: number; y1: number } | undefined => {
    const rows: number[] = [];
    const minimumCoverage = Math.max(4, Math.floor(columnCount * 0.18));
    for (let y = y0; y < y1; y += step) {
      let count = 0;
      for (let x = run.x0; x <= run.x1; x += step) {
        const i = (y * w + x) * 4;
        if (matches(img[i], img[i + 1], img[i + 2])) count++;
      }
      if (count >= minimumCoverage) rows.push(y);
    }
    const bands: Array<{ y0: number; y1: number }> = [];
    for (const y of rows) {
      const last = bands[bands.length - 1];
      if (!last || y - last.y1 > step * 2) bands.push({ y0: y, y1: y });
      else last.y1 = y;
    }
    return bands
      .filter(band => band.y1 - band.y0 >= 6)
      .sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0))[0];
  };

  const red = largestBand(isRed);
  const blue = largestBand(isBlue);
  if (!red || !blue) return undefined;
  const direction = (blue.y0 + blue.y1) < (red.y0 + red.y1) ? 'Long' : 'Short';
  return { direction, x0: run.x0, x1: run.x1, redY0: red.y0, redY1: red.y1, blueY0: blue.y0, blueY1: blue.y1 };
}

/** Fallback when Target/Stop labels weren't OCR-readable. */
export function directionFromPixels(ctx: CanvasRenderingContext2D, w: number, h: number, shared?: Uint8ClampedArray, cachedTool?: PositionToolPixels): 'Long' | 'Short' | undefined {
  return (cachedTool ?? positionToolFromPixels(ctx, w, h, shared))?.direction;
}

export interface PillRect { x0: number; y0: number; x1: number; y1: number }

export interface PillSearchOpts {
  /** Restrict the search to these rows (axis band — keeps chart-area red blocks out). */
  yLo?: number;
  yHi?: number;
  /** Reject blocks taller than this (position-tool boxes, not axis pills). */
  maxH?: number;
}

/** FXReplay top bar: interval buttons sit on ~26-grey pills, the ACTIVE one on a lighter ~58-grey pill
 *  (bar itself ~10). Returns that one pill's box from the top 6% of the frame, or undefined when zero
 *  or several qualify (TradingView layouts, odd themes) so the caller keeps its text-based fallback. */
export function activeToolbarPill(data: Uint8ClampedArray, w: number, h: number): PillRect | undefined {
  const maxY = Math.min(h, Math.max(24, Math.round(h * 0.06)));
  const boxes: PillRect[] = [];
  for (let y = 0; y < maxY; y++) {
    let x = 0;
    while (x < w) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (!(Math.max(r, g, b) - Math.min(r, g, b) <= 8 && r >= 44 && r <= 90)) { x++; continue; }
      const x0 = x;
      while (x < w) {
        const j = (y * w + x) * 4;
        const rr = data[j], gg = data[j + 1], bb = data[j + 2];
        if (!(Math.max(rr, gg, bb) - Math.min(rr, gg, bb) <= 8 && rr >= 44 && rr <= 90)) break;
        x++;
      }
      const x1 = x - 1;
      if (x1 - x0 < 2) continue;
      // Text rows split the pill into pieces; any piece touching a box from the row above joins it.
      const box = boxes.find(bx => bx.y1 >= y - 1 && x0 <= bx.x1 + 2 && x1 >= bx.x0 - 2);
      if (box) { box.x0 = Math.min(box.x0, x0); box.x1 = Math.max(box.x1, x1); box.y1 = y; }
      else boxes.push({ x0, y0: y, x1, y1: y });
    }
  }
  const pills = boxes.filter(bx => {
    const bw = bx.x1 - bx.x0 + 1, bh = bx.y1 - bx.y0 + 1;
    return bh >= 10 && bh <= 60 && bw >= 16 && bw <= 160;
  });
  return pills.length === 1 ? pills[0] : undefined;
}

/** Largest solid red block containing lineX inside a marker crop: the axis label
 *  pill. Rows qualify by red-pixel COVERAGE (a text row keeps most of its red;
 *  only the thin dashed replay line falls below the floor), so glyph-heavy rows
 *  can never split the block. Coordinates are in the passed pixel space. */
export function findRedPillRect(data: Uint8ClampedArray, w: number, h: number,
                                lineX: number, opts: PillSearchOpts = {}): PillRect | undefined {
  const isRed = (i: number): boolean => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return r >= 120 && r - g >= 20 && r - b >= 20;
  };
  const yLo = Math.max(0, opts.yLo ?? 0);
  const yHi = Math.min(h, opts.yHi ?? h);
  const maxH = opts.maxH ?? h;
  // Windowed on the line: a red trendline crossing the whole row must neither
  // qualify the row nor stretch the box. The pill always surrounds the line.
  const halfSpan = Math.max(20, Math.floor(w * 0.3));
  const wx0 = Math.max(0, lineX - halfSpan);
  const wx1 = Math.min(w - 1, lineX + halfSpan);
  const minCover = Math.max(8, Math.floor((wx1 - wx0 + 1) * 0.25));
  // A real axis pill is ~20-30px tall at 1080p. Do not scale this floor with the
  // search band: TradingView's axis sits near 0.94H, so the band is tall and a
  // 25%-of-band floor rejected every valid pill there.
  const minH = Math.max(6, Math.floor((yHi - yLo) * 0.02));
  // The line must pass through red MASS, not merely past a block edge: red on
  // both flanks within 30px. A nearby-but-separate block (or the line itself)
  // leaves one flank empty.
  const SIDE_R = 30, SIDE_MIN = 10;
  const flank = (y: number, from: number, to: number): number => {
    let n = 0;
    for (let x = Math.max(wx0, from); x <= Math.min(wx1, to); x++)
      if (isRed((y * w + x) * 4)) n++;
    return n;
  };
  interface Group { y0: number; y1: number; x0: number; x1: number }
  const groups: Group[] = [];
  let cur: Group | undefined;
  for (let y = yLo; y < yHi; y++) {
    let count = 0, x0 = w, x1 = -1;
    for (let x = wx0; x <= wx1; x++) {
      if (isRed((y * w + x) * 4)) { count++; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    }
    if (count >= minCover && x0 <= lineX && lineX <= x1
        && flank(y, lineX - SIDE_R, lineX - 1) >= SIDE_MIN
        && flank(y, lineX + 1, lineX + SIDE_R) >= SIDE_MIN) {
      if (cur && y === cur.y1 + 1) {
        cur.y1 = y;
        if (x0 < cur.x0) cur.x0 = x0;
        if (x1 > cur.x1) cur.x1 = x1;
      } else {
        if (cur) groups.push(cur);
        cur = { y0: y, y1: y, x0, x1 };
      }
    } else if (cur) {
      groups.push(cur);
      cur = undefined;
    }
  }
  if (cur) groups.push(cur);
  let best: Group | undefined;
  for (const g of groups) {
    if (g.y1 - g.y0 + 1 > maxH) continue;
    if (!best || (g.y1 - g.y0) > (best.y1 - best.y0)) best = g;
  }
  if (!best || best.y1 - best.y0 + 1 < minH) return undefined;
  return { x0: best.x0, y0: best.y0, x1: best.x1, y1: best.y1 };
}

/** Which way the pill text leans, sampled from the rect interior (margins can't
 *  vote). Text is the minority deviant on real pills: black glyphs read well
 *  below the median, white glyphs well above it. Anything else is 'none'. */
export function votePillPolarity(data: Uint8ClampedArray, w: number,
                                 rect: PillRect): 'dark' | 'light' | 'none' {
  const inset = 3;
  const x0 = Math.min(rect.x0 + inset, rect.x1), x1 = Math.max(x0, rect.x1 - inset);
  const y0 = Math.min(rect.y0 + inset, rect.y1), y1 = Math.max(y0, rect.y1 - inset);
  const vals: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = (y * w + x) * 4;
      vals.push((data[i] + data[i + 1] + data[i + 2]) / 3);
    }
  if (!vals.length) return 'none';
  const srt = [...vals].sort((a, b) => a - b);
  const bg = srt[Math.floor(srt.length / 2)];
  let dark = 0, light = 0;
  for (const v of vals) {
    if (v < bg - 40) dark++;
    else if (v > bg + 40) light++;
  }
  if (dark / vals.length > light / vals.length && dark / vals.length > 0.01) return 'dark';
  if (light / vals.length > 0.01) return 'light';
  return 'none';
}

/** A no-hover SNR image reveals direction and outcome, but not exact RR. Use the saved RR lock as the initial estimate for a win. */
export function rrForDetectedOutcome(outcome: 'Win' | 'Lose', lockedRr: number): number {
  if (outcome === 'Lose') return 0;
  return Number.isFinite(lockedRr) && lockedRr > 0 ? Math.round(lockedRr * 100) / 100 : 1;
}

/** No-hover SNR outcome: scan candles from entry to the right edge and return whichever outer
 * boundary is crossed first. Requiring neutral high-contrast pixels on both sides of an edge
 * ignores the colored rectangle border; requiring an exclusive first hit ignores black crosshairs. */
export function outcomeFromPixels(ctx: CanvasRenderingContext2D, w: number, h: number, shared?: Uint8ClampedArray, cachedTool?: PositionToolPixels): 'Win' | 'Lose' | undefined {
  const tool = cachedTool ?? positionToolFromPixels(ctx, w, h, shared);
  if (!tool) return undefined;
  const img = shared ?? ctx.getImageData(0, 0, w, h).data;
  const isPriceStroke = (r: number, g: number, b: number) => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (r + g + b) / 3;
    // Relaxed 2026-09-12 for new FXReplay navy candles (e.g. 12,30,61 border):
    // old max-min<38 rejected them, so wick-vs-edge crossing never fired.
    // Still rejects gray bg 176, blue fill ~166, red fill ~158 (all mid-light).
    return max - min < 70 && (light < 120 || light > 185);
  };
  const crosses = (x: number, edge: number, outerDirection: -1 | 1) => {
    let inside = 0, outside = 0;
    for (let distance = 1; distance <= 13; distance++) {
      const insideY = edge - outerDirection * distance;
      const outsideY = edge + outerDirection * distance;
      if (insideY >= 0 && insideY < h) {
        const i = (insideY * w + x) * 4;
        if (isPriceStroke(img[i], img[i + 1], img[i + 2])) inside++;
      }
      if (outsideY >= 0 && outsideY < h) {
        const i = (outsideY * w + x) * 4;
        if (isPriceStroke(img[i], img[i + 1], img[i + 2])) outside++;
      }
    }
    return inside >= 2 && outside >= 2;
  };

  const profit: [number, -1 | 1] = tool.direction === 'Long' ? [tool.blueY0, -1] : [tool.blueY1, 1];
  const stop: [number, -1 | 1] = tool.direction === 'Long' ? [tool.redY1, 1] : [tool.redY0, -1];
  const scanEnd = Math.min(Math.floor(w * 0.92), tool.x1 + Math.max(16, Math.floor((tool.x1 - tool.x0) / 8)));
  for (let x = tool.x0 + 4; x <= scanEnd; x++) {
    const hitProfit = crosses(x, profit[0], profit[1]);
    const hitStop = crosses(x, stop[0], stop[1]);
    if (hitProfit && !hitStop) return 'Win';
    if (hitStop && !hitProfit) return 'Lose';
  }
  return undefined;
}
