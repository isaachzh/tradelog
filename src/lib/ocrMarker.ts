const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

const MONTH_ALT = 'jan|feb|mar|apr|may|jun|jul|aug|sep|5ep|oct|0ct|qct|nov|n0v|dec';
// Tesseract on tiny axis text confuses round/dashed glyphs: O→0 ("0ct" for Oct),
// S→5 ("5ep" for Sep), o→0 ("n0v" for Nov), and thin day digits l/I/|→1.
const DATE_PART_RE = new RegExp(`([0-9lI|]{1,2})\\s*(${MONTH_ALT})[^\\d]{0,8}?(\\d{2})(?!:)`, 'i');

export function isMonthToken(text: string): boolean {
  return new RegExp(`^(${MONTH_ALT})$`, 'i').test(text.trim());
}

function monthKey(mon: string): string {
  const k = mon.toLowerCase().slice(0, 3);
  if (k === '5ep') return 'sep';
  if (k === '0ct' || k === 'qct') return 'oct';
  if (k === 'n0v') return 'nov';
  return k;
}

function dayNum(raw: string): number | null {
  const digits = raw.replace(/[^0-9lI|]/g, '').replace(/[lI|]/g, '1');
  if (!/^\d{1,2}$/.test(digits)) return null;
  const n = +digits;
  return n >= 1 && n <= 31 ? n : null;
}

function findTimePart(rest: string): string {
  // 1. HH with a separator tesseract may mangle (: ; . , | l I ! - – —)
  let m = rest.match(/(\d{1,2})\s*[:.;,|lI!\-–—]\s*(\d{2})(?!\d)/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${m[1].padStart(2, '0')}:${m[2]}`;
  // 2. space-separated "04 24" (colon dropped entirely)
  m = rest.match(/(?:^|\D)(\d{1,2})\s+(\d{2})(?!\d)/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${m[1].padStart(2, '0')}:${m[2]}`;
  // 3. glued "0424"
  m = rest.match(/(?:^|\D)(\d{2})(\d{2})(?!\d)/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${m[1]}:${m[2]}`;
  return '';
}

/** Parse one axis label such as "Fri 03 Jan 25 17:13" or "Mon 22 Sep '25 04:24".
 *  Time parsing is deliberately tolerant: tesseract on small red-box text often
 *  mangles the colon ("04;24", "04 24", "0424"). Date is required; time is ''. */
export function parseAxisDateTime(text: string): { dateStr: string; timeStr: string } | null {
  const clean = text.replace(/[|]/g, ' ').replace(/\s+/g, ' ');
  const d = clean.match(DATE_PART_RE);
  if (!d) return null;
  const day = dayNum(d[1]);
  const mon = MONTHS[monthKey(d[2])];
  if (day == null || !mon) return null;
  const rest = clean.slice((d.index ?? 0) + d[0].length);
  return {
    dateStr: `${String(day).padStart(2, '0')}${mon}${d[3]}`,
    timeStr: findTimePart(rest)
  };
}

/** Parse one TradingView axis label such as "Fri 03 Jan 25 17:13". */
export function parseAxisDateText(text: string): { dateStr: string; timeStr: string } | null {
  return parseAxisDateTime(text);
}

/** Find the rightmost tall, dashed red replay marker while rejecting short red tool edges and right price scale. */
export function rightmostRedReplayMarkerX(data: Uint8ClampedArray, width: number, height: number): number | undefined {
  const xs = redReplayMarkerXs(data, width, height);
  return xs.length ? xs[xs.length - 1] : undefined;
}

/** Every tall dashed red marker line, left to right (Swing: first = start, last = end). */
export function redReplayMarkerXs(data: Uint8ClampedArray, width: number, height: number): number[] {
  const fromY = Math.max(0, Math.floor(height * 0.12));
  const toY = Math.min(height - 1, Math.floor(height * 0.82));
  const minSpan = height * 0.28;
  const minPixels = 3;
  const hits: number[] = [];

  for (let x = Math.floor(width * 0.025); x <= Math.floor(width * 0.90); x++) {
    let count = 0;
    let firstY = height;
    let lastY = -1;
    let segments = 0;
    const segSize = Math.floor((toY - fromY) / 8);
    const segHits = new Array(8).fill(0);
    for (let y = fromY; y <= toY; y++) {
      let isRed = false;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= width) continue;
        const offset = (y * width + xx) * 4;
        const red = data[offset], green = data[offset + 1], blue = data[offset + 2];
        if (red >= 120 && red - green >= 20 && red - blue >= 20) { isRed = true; break; }
      }
      if (isRed) {
        count++;
        if (firstY === height) firstY = y;
        lastY = y;
        const seg = Math.floor((y - fromY) / segSize);
        if (seg >= 0 && seg < 8) segHits[seg] = 1;
      }
    }
    segments = segHits.reduce((a, b) => a + b, 0);
    if (count >= minPixels && lastY - firstY >= minSpan && segments >= 4) hits.push(x);
  }

  if (!hits.length) return [];
  let runStart = hits[0];
  let runEnd = hits[0];
  const runs: Array<[number, number]> = [];
  for (const x of hits.slice(1)) {
    if (x <= runEnd + 2) runEnd = x;
    else { runs.push([runStart, runEnd]); runStart = runEnd = x; }
  }
  runs.push([runStart, runEnd]);
  return runs.map(([left, right]) => Math.round((left + right) / 2));
}
