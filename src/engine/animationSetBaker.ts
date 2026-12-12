/**
 * Pure TypeScript 5×6 (30-Frame, 30 FPS) Cel-Vector Animation Set Baker
 *
 * Converts massive high-resolution / 8K flat-cel sprite sheets into ultra-compact,
 * infinitely scalable pure-SVG Cubic Bezier vector animation clips — allowing the
 * giant source raster images to be discarded after baking (95%+ size reduction).
 *
 * Ink-First 5-Layer Cel Architecture (zero broken outlines, zero pinholes):
 *  0. shadow — Clean parametric floor ellipse [cx, cy, rx, ry]
 *  1. ink    — Continuous solid dark silhouette (crisp outer outline + leg overlap creases)
 *  2. coat   — Primary fur interior fill (dynamically recolorable)
 *  3. belly  — Crisp white chest & belly patch enclosed inside the dark ink outline
 *  4. ear    — Subtle dusty inner-ear accent triangle
 */

export interface BakedVectorFrame {
  /** 1-based reference frame number (1..30) */
  n: number;
  /** Parametric ground shadow ellipse [cx, cy, rx, ry] */
  sh?: [number, number, number, number];
  /** Unified solid dark-ink silhouette path (outer outline + interior leg creases) */
  ink: string;
  /** Primary coat interior fill path (sits over ink) */
  coat: string;
  /** Optional temporally-locked two-tone cel-shade path (sits softly over coat, under belly) */
  shade?: string;
  /** White chest/belly interior patch path */
  belly?: string;
  /** Subtle inner-ear accent path */
  ear?: string;
  /** Optional warm prop interior fill path (e.g., terracotta yarn ball) */
  prop?: string;
  /** True when mirrored horizontally from raw sheet to maintain continuous flow facing */
  mirrored?: boolean;
}

export interface BakedClipPalette {
  ink: string;
  coat: string;
  /** Subtle locked two-tone cel-shading tone harmonized with coat */
  shade?: string;
  belly: string;
  ear: string;
  shadow: string;
  prop?: string;
}

export interface BakedClipSourceInfo {
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  gridRows: number;
  gridCols: number;
}

export type BakedClipRole = 'transition-in' | 'loop' | 'transition-out' | 'standalone';

export interface PoseHoldZone {
  /** Inclusive 0-based start frame index */
  startIndex: number;
  /** Inclusive 0-based end frame index */
  endIndex: number;
  /** Playback rate multiplier inside this hold zone (e.g., 0.24 = ~4× slower relieving linger) */
  rateMul: number;
  /** Optional human-readable label (e.g., "Front-Bow Relief", "High-Arch Stretch") */
  label?: string;
}

export interface BakedAnimationClip {
  id: string;
  setId: string;
  name: string;
  role: BakedClipRole;
  subtitle: string;
  fps: number;
  viewBox: string;
  viewWidth: number;
  viewHeight: number;
  canonicalFacing: 'right' | 'left';
  /** Inclusive 0-based [start, end] sub-range for seamless continuous looping inside the state machine */
  loopRange?: [number, number];
  /** Optional slow-motion pose-hold zones so relieving poses (e.g. deep cat stretches) linger naturally */
  poseHolds?: PoseHoldZone[];
  /** Horizontal floor locomotion speed in px/sec when moving across the webpage */
  moveSpeedPx: number;
  palette: BakedClipPalette;
  sourceInfo: BakedClipSourceInfo;
  frames: BakedVectorFrame[];
}

export interface BakedAnimationSet {
  id: string;
  name: string;
  description: string;
  fps: number;
  transitionIn?: BakedAnimationClip;
  loop: BakedAnimationClip;
  transitionOut?: BakedAnimationClip;
}

export interface DetectedSheetGrid {
  rows: number;
  cols: number;
  /** Horizontal grid line Y coordinates (length = rows + 1) */
  hLines: number[];
  /** Vertical grid line X coordinates (length = cols + 1) */
  vLines: number[];
}

export interface GridCellBox {
  index: number;
  row: number;
  col: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BakeCellOptions {
  /** Frame 1-based index (1..30) */
  frameNumber: number;
  /** Mirror frame horizontally to unify facing direction */
  mirrorX?: boolean;
  /** Target normalized SVG viewBox width (default 240) */
  viewWidth?: number;
  /** Target normalized SVG viewBox height (default 150) */
  viewHeight?: number;
  /** Path simplification epsilon (default 0.72) */
  smoothness?: number;
  /** Target floor baseline Y inside the viewBox (default 136) */
  floorBaselineY?: number;
  /** Optional cell-relative baseline Y reference (0..1 of cell height) to preserve airborne jump height */
  referenceBaselineRatio?: number;
  /** Optional scale multiplier (default 1.0) to match silhouette proportions across different sheet grids */
  scaleMultiplier?: number;
  /** Horizontal alignment anchor: 'shadow' (default) centers on shadow.cx; 'cell-center' locks body/head position across frames */
  anchorMode?: 'shadow' | 'cell-center';
  /** Extract warm chromatic props (e.g., terracotta yarn ball) into a dedicated `prop` layer */
  extractProp?: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

export const DEFAULT_EYELESS_CAT_PALETTE: BakedClipPalette = {
  ink: '#212736',
  coat: '#3B4254',
  shade: '#2F3647',
  belly: '#F1F4F8',
  ear: '#7D7586',
  shadow: '#C8CEDE',
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
}

function formatCoord(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function deriveInkFromCoatHex(coatHex: string): string {
  const clean = coatHex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return DEFAULT_EYELESS_CAT_PALETTE.ink;
  const num = parseInt(clean, 16);
  const r = Math.round(((num >> 16) & 255) * 0.56);
  const g = Math.round(((num >> 8) & 255) * 0.58);
  const b = Math.round((num & 255) * 0.62);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function deriveShadeFromCoatHex(coatHex: string): string {
  const clean = coatHex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return DEFAULT_EYELESS_CAT_PALETTE.shade ?? '#2F3647';
  const num = parseInt(clean, 16);
  const r = Math.round(((num >> 16) & 255) * 0.8);
  const g = Math.round(((num >> 8) & 255) * 0.82);
  const b = Math.round((num & 255) * 0.85);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Detects a regular bordered animation-sheet grid (e.g., 5 rows × 6 cols = 30 frames)
 * directly from a full-sheet RGBA buffer. Falls back cleanly to uniform subdivision if
 * borders are faint or borderless.
 */
export function detectBorderedSheetGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  expectedRows = 5,
  expectedCols = 6,
): DetectedSheetGrid {
  const groupContiguous = (arr: number[], maxGap = 6): number[] => {
    const groups: Array<[number, number]> = [];
    for (const v of arr) {
      const prev = groups[groups.length - 1];
      if (!prev || v > prev[1] + maxGap) {
        groups.push([v, v]);
      } else {
        prev[1] = v;
      }
    }
    return groups.map(([a, b]) => Math.round((a + b) / 2));
  };

  // Scan horizontal full-width border lines (>82% pixels darker than pure white)
  const marginX = Math.floor(width * 0.04);
  const scanW = Math.max(1, width - marginX * 2);
  const rawHLines: number[] = [];
  for (let y = 0; y < height; y++) {
    let nonWhite = 0;
    const rowOff = y * width;
    for (let x = marginX; x < width - marginX; x++) {
      const off = (rowOff + x) * 4;
      const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
      if (lum < 235) nonWhite++;
    }
    if (nonWhite / scanW >= 0.82) {
      rawHLines.push(y);
    }
  }

  let hLines = groupContiguous(rawHLines, Math.max(4, Math.round(height * 0.005)));

  // Keep evenly spaced horizontal lines matching expectedRows + 1 if extra lines appeared
  if (hLines.length >= expectedRows + 1) {
    const top = hLines[0];
    const bottom = hLines[hLines.length - 1];
    const step = (bottom - top) / expectedRows;
    const snapped: number[] = [];
    for (let r = 0; r <= expectedRows; r++) {
      const target = top + r * step;
      let best = hLines[0];
      let bestDist = Infinity;
      for (const y of hLines) {
        const d = Math.abs(y - target);
        if (d < bestDist) {
          bestDist = d;
          best = y;
        }
      }
      snapped.push(bestDist < step * 0.12 ? best : Math.round(target));
    }
    hLines = snapped;
  } else if (hLines.length === expectedRows) {
    // Edge-to-edge sheet with top header rule + (expectedRows - 1) internal horizontal dividers, missing bottom outer edge
    const step = (hLines[hLines.length - 1] - hLines[0]) / Math.max(1, expectedRows - 1);
    const inferredBottom = Math.min(height - 1, Math.round(hLines[hLines.length - 1] + step));
    hLines = [...hLines, inferredBottom];
  } else if (hLines.length === expectedRows - 1) {
    // Internal horizontal dividers only (missing both top and bottom outer edges)
    const step = (hLines[hLines.length - 1] - hLines[0]) / Math.max(1, expectedRows - 2);
    const inferredTop = Math.max(0, Math.round(hLines[0] - step));
    const inferredBottom = Math.min(height - 1, Math.round(hLines[hLines.length - 1] + step));
    hLines = [inferredTop, ...hLines, inferredBottom];
  } else {
    // Borderless sheet fallback: locate header end by scanning blank gap after top title text
    let headerEnd = Math.round(height * 0.11);
    const rowDark = new Float32Array(height);
    for (let y = 0; y < height; y++) {
      let nw = 0;
      const rowOff = y * width;
      for (let x = marginX; x < width - marginX; x++) {
        const off = (rowOff + x) * 4;
        if (luminance(rgba[off], rgba[off + 1], rgba[off + 2]) < 225) nw++;
      }
      rowDark[y] = nw / scanW;
    }
    // Find first clear white band after title block (between 5% and 20% height)
    let sawTitle = false;
    for (let y = Math.round(height * 0.02); y < Math.round(height * 0.2); y++) {
      if (rowDark[y] > 0.015) sawTitle = true;
      else if (sawTitle && rowDark[y] < 0.002) {
        headerEnd = y;
        // Skip forward until content of row 0 starts or cap at +3%
        const maxScan = Math.min(height - 1, y + Math.round(height * 0.035));
        while (headerEnd < maxScan && rowDark[headerEnd] < 0.002) headerEnd++;
        headerEnd = Math.max(y, headerEnd - Math.round(height * 0.008));
        break;
      }
    }
    let contentBottom = Math.round(height * 0.985);
    for (let y = height - 1; y > headerEnd; y--) {
      if (rowDark[y] > 0.008) {
        contentBottom = Math.min(height - 1, y + Math.round(height * 0.012));
        break;
      }
    }
    const top = headerEnd;
    const bottom = contentBottom;
    hLines = Array.from({ length: expectedRows + 1 }, (_, r) =>
      Math.round(top + (r * (bottom - top)) / expectedRows),
    );
  }

  // Scan vertical grid lines strictly inside [hLines[0] .. hLines[last]]
  const y0 = hLines[0];
  const y1 = hLines[hLines.length - 1];
  const padY = Math.max(6, Math.round((y1 - y0) * 0.02));
  const scanH = Math.max(1, y1 - y0 - padY * 2);
  const colCoverage = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    let nonWhite = 0;
    for (let y = y0 + padY; y < y1 - padY; y++) {
      const off = (y * width + x) * 4;
      const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
      if (lum < 235) nonWhite++;
    }
    colCoverage[x] = nonWhite / scanH;
  }

  const groupThinLines = (threshold: number, maxThicknessPx: number, maxGap: number): number[] => {
    const groups: Array<[number, number]> = [];
    for (let x = 0; x < width; x++) {
      if (colCoverage[x] < threshold) continue;
      const prev = groups[groups.length - 1];
      if (!prev || x > prev[1] + maxGap) {
        groups.push([x, x]);
      } else {
        prev[1] = x;
      }
    }
    return groups
      .filter(([a, b]) => b - a <= maxThicknessPx)
      .map(([a, b]) => Math.round((a + b) / 2));
  };

  const vGap = Math.max(4, Math.round(width * 0.004));
  const maxVThickness = Math.max(8, Math.round(width * 0.012));
  let vLines = groupThinLines(0.9, maxVThickness, vGap);
  if (vLines.length < expectedCols - 1) {
    vLines = groupThinLines(0.82, maxVThickness, vGap);
  }
  if (vLines.length < expectedCols - 1) {
    vLines = groupThinLines(0.78, maxVThickness * 2, vGap);
  }

  if (vLines.length >= expectedCols + 1) {
    const left = vLines[0];
    const right = vLines[vLines.length - 1];
    const step = (right - left) / expectedCols;
    const snapped: number[] = [];
    for (let c = 0; c <= expectedCols; c++) {
      const target = left + c * step;
      let best = vLines[0];
      let bestDist = Infinity;
      for (const x of vLines) {
        const d = Math.abs(x - target);
        if (d < bestDist) {
          bestDist = d;
          best = x;
        }
      }
      snapped.push(bestDist < step * 0.12 ? best : Math.round(target));
    }
    vLines = snapped;
  } else if (vLines.length === expectedCols - 1) {
    // Edge-to-edge sheet with (expectedCols - 1) internal vertical dividers and no outer left/right borders
    const step = (vLines[vLines.length - 1] - vLines[0]) / Math.max(1, expectedCols - 2);
    const inferredLeft = Math.max(0, Math.round(vLines[0] - step));
    const inferredRight = Math.min(width - 1, Math.round(vLines[vLines.length - 1] + step));
    vLines = [inferredLeft, ...vLines, inferredRight];
  } else if (vLines.length === expectedCols) {
    const step = (vLines[vLines.length - 1] - vLines[0]) / Math.max(1, expectedCols - 1);
    if (vLines[0] > step * 0.5) {
      vLines = [Math.max(0, Math.round(vLines[0] - step)), ...vLines];
    } else {
      vLines = [...vLines, Math.min(width - 1, Math.round(vLines[vLines.length - 1] + step))];
    }
  } else {
    const left = Math.round(width * 0.015);
    const right = Math.round(width * 0.985);
    vLines = Array.from({ length: expectedCols + 1 }, (_, c) =>
      Math.round(left + (c * (right - left)) / expectedCols),
    );
  }

  return {
    rows: hLines.length - 1,
    cols: vLines.length - 1,
    hLines,
    vLines,
  };
}

/**
 * Detects a separated-card sprite sheet grid (e.g., 3 rows × 10 individual bordered boxes
 * with white gutters between boxes and frame numbers placed outside below each box).
 * Returns exact inset `GridCellBox[]` for every card in row-major order.
 */
export function detectSeparatedCardGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  expectedRows = 3,
  expectedCols = 10,
  insetPx = 6,
): GridCellBox[] {
  const groupContiguous = (arr: number[], maxGap: number): number[] => {
    const groups: Array<[number, number]> = [];
    for (const v of arr) {
      const prev = groups[groups.length - 1];
      if (!prev || v > prev[1] + maxGap) groups.push([v, v]);
      else prev[1] = v;
    }
    return groups.map(([a, b]) => Math.round((a + b) / 2));
  };

  // Horizontal card borders span ~80-90% of width (each card ~8.5% wide × 10 = ~85%)
  const rawH: number[] = [];
  for (let y = Math.round(height * 0.14); y < Math.round(height * 0.96); y++) {
    let nw = 0;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const off = (rowOff + x) * 4;
      if (luminance(rgba[off], rgba[off + 1], rgba[off + 2]) < 236) nw++;
    }
    if (nw / width >= 0.65) rawH.push(y);
  }
  const hEdges = groupContiguous(rawH, Math.max(3, Math.round(height * 0.006)));

  // Pair up [top, bottom] edges for each row of cards
  const rowBands: Array<[number, number]> = [];
  if (hEdges.length >= expectedRows * 2) {
    // Filter out any stray label/noise edges by keeping pairs with realistic card height (~15%..32% of image height)
    const minCardH = height * 0.12;
    const maxCardH = height * 0.34;
    let i = 0;
    while (i + 1 < hEdges.length && rowBands.length < expectedRows) {
      const top = hEdges[i];
      let matched = -1;
      for (let j = i + 1; j < hEdges.length; j++) {
        const span = hEdges[j] - top;
        if (span >= minCardH && span <= maxCardH) {
          matched = j;
          break;
        }
      }
      if (matched !== -1) {
        rowBands.push([top, hEdges[matched]]);
        i = matched + 1;
      } else {
        i++;
      }
    }
  }
  if (rowBands.length !== expectedRows) {
    // Clean geometric fallback for standard 3x10 card layout
    rowBands.length = 0;
    const topStart = Math.round(height * 0.205);
    const rowPitch = Math.round(height * 0.255);
    const cardH = Math.round(height * 0.195);
    for (let r = 0; r < expectedRows; r++) {
      rowBands.push([topStart + r * rowPitch, topStart + r * rowPitch + cardH]);
    }
  }

  // Scan vertical card edges across ONLY the detected row bands (ignoring white gaps & numbers between rows!)
  const totalBandH = rowBands.reduce((acc, [a, b]) => acc + Math.max(1, b - a - 8), 0);
  const rawV: number[] = [];
  for (let x = 0; x < width; x++) {
    let nw = 0;
    for (const [y0, y1] of rowBands) {
      for (let y = y0 + 4; y < y1 - 4; y++) {
        const off = (y * width + x) * 4;
        if (luminance(rgba[off], rgba[off + 1], rgba[off + 2]) < 236) nw++;
      }
    }
    if (nw / Math.max(1, totalBandH) >= 0.72) rawV.push(x);
  }
  const vEdges = groupContiguous(rawV, Math.max(2, Math.round(width * 0.003)));

  const colBands: Array<[number, number]> = [];
  if (vEdges.length >= expectedCols * 2) {
    const minCardW = width * 0.06;
    const maxCardW = width * 0.13;
    let i = 0;
    while (i + 1 < vEdges.length && colBands.length < expectedCols) {
      const left = vEdges[i];
      let matched = -1;
      for (let j = i + 1; j < vEdges.length; j++) {
        const span = vEdges[j] - left;
        if (span >= minCardW && span <= maxCardW) {
          matched = j;
          break;
        }
      }
      if (matched !== -1) {
        colBands.push([left, vEdges[matched]]);
        i = matched + 1;
      } else {
        i++;
      }
    }
  }
  if (colBands.length !== expectedCols) {
    colBands.length = 0;
    const leftStart = Math.round(width * 0.018);
    const usableW = Math.round(width * 0.964);
    const pitch = usableW / expectedCols;
    const cardW = pitch * 0.88;
    for (let c = 0; c < expectedCols; c++) {
      const x0 = Math.round(leftStart + c * pitch);
      colBands.push([x0, Math.round(x0 + cardW)]);
    }
  }

  const cells: GridCellBox[] = [];
  let idx = 0;
  for (let r = 0; r < rowBands.length; r++) {
    const y0 = rowBands[r][0] + insetPx;
    const y1 = rowBands[r][1] - insetPx;
    for (let c = 0; c < colBands.length; c++) {
      const x0 = colBands[c][0] + insetPx;
      const x1 = colBands[c][1] - insetPx;
      cells.push({
        index: idx++,
        row: r,
        col: c,
        x: x0,
        y: y0,
        width: Math.max(16, x1 - x0),
        height: Math.max(16, y1 - y0),
      });
    }
  }
  return cells;
}

/**
 * Returns inset cell crop boxes for every frame in row-major order (01..30).
 */
export function buildGridCellBoxes(grid: DetectedSheetGrid, insetPx = 8): GridCellBox[] {
  const cells: GridCellBox[] = [];
  let idx = 0;
  for (let r = 0; r < grid.rows; r++) {
    const y0 = grid.hLines[r] + insetPx;
    const y1 = grid.hLines[r + 1] - insetPx;
    for (let c = 0; c < grid.cols; c++) {
      const x0 = grid.vLines[c] + insetPx;
      const x1 = grid.vLines[c + 1] - insetPx;
      cells.push({
        index: idx++,
        row: r,
        col: c,
        x: x0,
        y: y0,
        width: Math.max(16, x1 - x0),
        height: Math.max(16, y1 - y0),
      });
    }
  }
  return cells;
}

/**
 * Horizontally flips an RGBA buffer in-place or into a new buffer.
 */
export function mirrorRgbaHorizontal(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const src = (rowOff + (width - 1 - x)) * 4;
      const dst = (rowOff + x) * 4;
      out[dst] = rgba[src];
      out[dst + 1] = rgba[src + 1];
      out[dst + 2] = rgba[src + 2];
      out[dst + 3] = rgba[src + 3];
    }
  }
  return out;
}

/**
 * Erases disconnected small corner label components (like "01".."30" in top-left of a cell)
 * without ever touching the cat if a tail or ear happens to enter the corner zone.
 */
function clearCornerFrameNumberComponents(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  bgColor: RGB,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const labelZoneMaxX = Math.ceil(width * 0.24);
  const rightZoneMinX = Math.floor(width * 0.76);
  const labelZoneMaxY = Math.ceil(height * 0.30);

  const nonBg = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const off = i * 4;
    if (
      out[off + 3] >= 64 &&
      colorDistSq(out[off], out[off + 1], out[off + 2], bgColor.r, bgColor.g, bgColor.b) > 22 * 22
    ) {
      nonBg[i] = 1;
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);

  const scanCorner = (xStart: number, xEnd: number, isInsideZone: (minX: number, maxX: number, maxY: number) => boolean) => {
    for (let y = 0; y < labelZoneMaxY; y++) {
      for (let x = xStart; x < xEnd; x++) {
        const start = y * width + x;
        if (!nonBg[start] || visited[start]) continue;

        let head = 0;
        let tail = 0;
        visited[start] = 1;
        queue[tail++] = start;

        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % width;
          const cy = (cur - cx) / width;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          // 8-connected search so anti-aliased digit strokes stay grouped
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < 0 || ny >= height) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              if (nx < 0 || nx >= width) continue;
              const ni = ny * width + nx;
              if (nonBg[ni] && !visited[ni]) {
                visited[ni] = 1;
                queue[tail++] = ni;
              }
            }
          }
        }

        // If this entire component sits strictly inside the top corner label box (and isn't the cat!), erase it cleanly
        if (isInsideZone(minX, maxX, maxY) && tail < width * height * 0.04) {
          for (let k = 0; k < tail; k++) {
            const off = queue[k] * 4;
            out[off] = bgColor.r;
            out[off + 1] = bgColor.g;
            out[off + 2] = bgColor.b;
            out[off + 3] = 255;
          }
        }
      }
    }
  };

  // Strip both top-left ("01".."30") AND top-right frame number labels
  scanCorner(0, labelZoneMaxX, (_minX, maxX, maxY) => maxX <= labelZoneMaxX && maxY <= labelZoneMaxY);
  scanCorner(rightZoneMinX, width, (minX, _maxX, maxY) => minX >= rightZoneMinX && maxY <= labelZoneMaxY);

  return out;
}

function buildBackgroundMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance = 24,
): { bgMask: Uint8Array; bgColor: RGB } {
  const total = width * height;
  const bgMask = new Uint8Array(total);
  if (total === 0) return { bgMask, bgColor: { r: 255, g: 255, b: 255 } };

  // Sample border median/average white paper color
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let cnt = 0;
  const sample = (x: number, y: number) => {
    const off = (y * width + x) * 4;
    if (rgba[off + 3] < 40) return;
    const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
    if (lum > 200) {
      rSum += rgba[off];
      gSum += rgba[off + 1];
      bSum += rgba[off + 2];
      cnt++;
    }
  };
  for (let x = 0; x < width; x++) {
    sample(x, 0);
    sample(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    sample(0, y);
    sample(width - 1, y);
  }

  const bgColor: RGB =
    cnt > 0
      ? { r: Math.round(rSum / cnt), g: Math.round(gSum / cnt), b: Math.round(bSum / cnt) }
      : { r: 255, g: 255, b: 255 };

  const tolSq = tolerance * tolerance;
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (bgMask[idx]) return;
    const off = idx * 4;
    if (
      rgba[off + 3] < 64 ||
      colorDistSq(rgba[off], rgba[off + 1], rgba[off + 2], bgColor.r, bgColor.g, bgColor.b) <= tolSq
    ) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) trySeed(x - 1, y);
    if (x + 1 < width) trySeed(x + 1, y);
    if (y > 0) trySeed(x, y - 1);
    if (y + 1 < height) trySeed(x, y + 1);
  }

  return { bgMask, bgColor };
}

function peelLightHalo(
  rgba: Uint8ClampedArray,
  bgMask: Uint8Array,
  bgColor: RGB,
  width: number,
  height: number,
): void {
  const bgLum = luminance(bgColor.r, bgColor.g, bgColor.b);
  const toPeel: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (bgMask[idx]) continue;
      if (bgMask[idx - 1] || bgMask[idx + 1] || bgMask[idx - width] || bgMask[idx + width]) {
        const off = idx * 4;
        const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
        if (bgLum - lum < 102) {
          toPeel.push(idx);
        }
      }
    }
  }
  for (let i = 0; i < toPeel.length; i++) {
    bgMask[toPeel[i]] = 1;
  }
}

interface ShadowFit {
  mask: Uint8Array;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

function extractFloorShadow(
  rgba: Uint8ClampedArray,
  bgMask: Uint8Array,
  width: number,
  height: number,
): ShadowFit | null {
  const total = width * height;
  let fgMinY = height;
  let fgMaxY = -1;
  let darkMaxY = -1;
  let darkMinX = width;
  let darkMaxX = -1;
  let darkCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bgMask[idx]) continue;
      const off = idx * 4;
      const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
      if (y < fgMinY) fgMinY = y;
      if (y > fgMaxY) fgMaxY = y;
      if (lum < 115) {
        darkCount++;
        if (y > darkMaxY) darkMaxY = y;
        if (x < darkMinX) darkMinX = x;
        if (x > darkMaxX) darkMaxX = x;
      }
    }
  }

  if (darkCount < 30 || fgMaxY - fgMinY < 16) return null;

  const spanY = fgMaxY - fgMinY + 1;
  const spanX = Math.max(1, darkMaxX - darkMinX + 1);
  const shadowTopY = Math.max(
    fgMinY + Math.floor(spanY * 0.72),
    darkMaxY - Math.ceil(spanY * 0.14),
  );

  const isShadowPixel = (idx: number): boolean => {
    const off = idx * 4;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const lum = luminance(r, g, b);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    return lum >= 132 && lum <= 246 && sat <= 46;
  };

  const mask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  for (let y = shadowTopY; y <= fgMaxY; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bgMask[idx] || mask[idx]) continue;
      if (!isShadowPixel(idx)) continue;
      const touchesBg =
        x === 0 ||
        x === width - 1 ||
        y === 0 ||
        y === height - 1 ||
        bgMask[idx - 1] === 1 ||
        bgMask[idx + 1] === 1 ||
        bgMask[idx - width] === 1 ||
        bgMask[idx + width] === 1;
      if (touchesBg) {
        mask[idx] = 1;
        queue[tail++] = idx;
      }
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    const tryPush = (nx: number, ny: number) => {
      if (nx < 0 || nx >= width || ny < shadowTopY || ny >= height) return;
      const ni = ny * width + nx;
      if (bgMask[ni] || mask[ni]) return;
      if (isShadowPixel(ni)) {
        mask[ni] = 1;
        queue[tail++] = ni;
      }
    };
    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }

  if (tail < 18) return null;

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < tail; i++) {
    const idx = queue[i];
    xs.push(idx % width);
    ys.push(Math.floor(idx / width));
  }
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  const xLow = xs[Math.floor(xs.length * 0.03)];
  const xHigh = xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.97))];
  const yLow = ys[Math.floor(ys.length * 0.05)];
  const yHigh = ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.95))];

  const shW = xHigh - xLow + 1;
  const shH = yHigh - yLow + 1;
  if (shW < Math.max(12, spanX * 0.25) || shW < shH * 1.8) return null;

  return {
    mask,
    cx: (xLow + xHigh) * 0.5 + 0.5,
    cy: (yLow + yHigh) * 0.5 + 0.5,
    rx: clamp(shW * 0.51, 8, width * 0.48),
    ry: clamp(shH * 0.48, 2.5, Math.max(5.5, spanY * 0.08)),
  };
}

function drainTrappedLegPaper(
  rgba: Uint8ClampedArray,
  charBgMask: Uint8Array,
  shadowMask: Uint8Array,
  bgColor: RGB,
  width: number,
  height: number,
): void {
  const total = width * height;
  const tolSq = 34 * 34;
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryDrain = (idx: number) => {
    if (charBgMask[idx]) return;
    const off = idx * 4;
    if (
      colorDistSq(rgba[off], rgba[off + 1], rgba[off + 2], bgColor.r, bgColor.g, bgColor.b) <= tolSq
    ) {
      charBgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let i = 0; i < total; i++) {
    if (!shadowMask[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) tryDrain(i - 1);
    if (x + 1 < width) tryDrain(i + 1);
    if (y > 0) tryDrain(i - width);
    if (y + 1 < height) tryDrain(i + width);
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) tryDrain(cur - 1);
    if (x + 1 < width) tryDrain(cur + 1);
    if (y > 0) tryDrain(cur - width);
    if (y + 1 < height) tryDrain(cur + width);
  }
}

function removeSmallComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minArea: number,
): Uint8Array {
  if (minArea <= 1) return mask;
  const out = new Uint8Array(mask);
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);

  for (let i = 0; i < out.length; i++) {
    if (!out[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    while (head < tail) {
      const cur = queue[head++];
      const x = cur % width;
      const y = (cur - x) / width;
      if (x > 0 && out[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (x + 1 < width && out[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && out[cur - width] && !visited[cur - width]) {
        visited[cur - width] = 1;
        queue[tail++] = cur - width;
      }
      if (y + 1 < height && out[cur + width] && !visited[cur + width]) {
        visited[cur + width] = 1;
        queue[tail++] = cur + width;
      }
    }
    if (tail < minArea) {
      for (let k = 0; k < tail; k++) out[queue[k]] = 0;
    }
  }
  return out;
}

function keepMainCharacterComponents(
  mask: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const components: Int32Array[] = [];

  for (let i = 0; i < total; i++) {
    if (!mask[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    while (head < tail) {
      const cur = queue[head++];
      const x = cur % width;
      const y = (cur - x) / width;
      if (x > 0 && mask[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (x + 1 < width && mask[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && mask[cur - width] && !visited[cur - width]) {
        visited[cur - width] = 1;
        queue[tail++] = cur - width;
      }
      if (y + 1 < height && mask[cur + width] && !visited[cur + width]) {
        visited[cur + width] = 1;
        queue[tail++] = cur + width;
      }
    }
    components.push(queue.slice(0, tail));
  }

  if (components.length === 0) return new Uint8Array(total);
  components.sort((a, b) => b.length - a.length);
  const largest = components[0].length;
  const out = new Uint8Array(total);
  // Keep largest component + any secondary component >= 8% of largest (just in case)
  for (const comp of components) {
    if (comp.length >= Math.max(24, largest * 0.08)) {
      for (let k = 0; k < comp.length; k++) out[comp[k]] = 1;
    }
  }
  return out;
}

function sealInteriorPinholes(
  mask: Uint8Array,
  width: number,
  height: number,
  maxHoleArea = 28,
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(mask);
  const exterior = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (idx: number) => {
    if (!out[idx] && !exterior[idx]) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x);
    trySeed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    trySeed(y * width);
    trySeed(y * width + (width - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) trySeed(cur - 1);
    if (x + 1 < width) trySeed(cur + 1);
    if (y > 0) trySeed(cur - width);
    if (y + 1 < height) trySeed(cur + width);
  }

  const visited = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (out[i] || exterior[i] || visited[i]) continue;
    let h = 0;
    let t = 0;
    visited[i] = 1;
    queue[t++] = i;
    while (h < t) {
      const cur = queue[h++];
      const x = cur % width;
      const y = (cur - x) / width;
      const nbs = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (let n = 0; n < 4; n++) {
        const ni = nbs[n];
        if (ni >= 0 && !out[ni] && !exterior[ni] && !visited[ni]) {
          visited[ni] = 1;
          queue[t++] = ni;
        }
      }
    }
    if (t <= maxHoleArea) {
      for (let k = 0; k < t; k++) out[queue[k]] = 1;
    }
  }
  return out;
}

/**
 * 1-pixel morphological closing (dilate then erode) to heal 1px JPEG ringing notches inside flat fills.
 */
function morphClose1px(mask: Uint8Array, width: number, height: number): Uint8Array {
  const dilated = new Uint8Array(mask);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      if (!mask[i]) {
        const n = (mask[i - 1] ? 1 : 0) + (mask[i + 1] ? 1 : 0) + (mask[i - width] ? 1 : 0) + (mask[i + width] ? 1 : 0);
        if (n >= 3) dilated[i] = 1;
      }
    }
  }
  return dilated;
}

function extractContours(mask: Uint8Array, width: number, height: number): Point[][] {
  const stride = width + 1;
  const outgoing = new Map<number, number[]>();

  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const k0 = y0 * stride + x0;
    const k1 = y1 * stride + x1;
    let arr = outgoing.get(k0);
    if (!arr) {
      arr = [];
      outgoing.set(k0, arr);
    }
    arr.push(k1);
  };

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (!mask[rowOff + x]) continue;
      if (y === 0 || !mask[rowOff - width + x]) addEdge(x, y, x + 1, y);
      if (x + 1 === width || !mask[rowOff + x + 1]) addEdge(x + 1, y, x + 1, y + 1);
      if (y + 1 === height || !mask[rowOff + width + x]) addEdge(x + 1, y + 1, x, y + 1);
      if (x === 0 || !mask[rowOff + x - 1]) addEdge(x, y + 1, x, y);
    }
  }

  const loops: Point[][] = [];
  for (const [startKey, startTargets] of outgoing.entries()) {
    while (startTargets.length > 0) {
      const loopKeys: number[] = [startKey];
      let prevKey = startKey;
      let curKey = startTargets.pop()!;
      let guard = 0;
      const maxSteps = (width + height) * 12 + 64;

      while (curKey !== startKey && guard++ < maxSteps) {
        loopKeys.push(curKey);
        const nexts = outgoing.get(curKey);
        if (!nexts || nexts.length === 0) break;

        let chosenIdx = nexts.length - 1;
        if (nexts.length > 1) {
          const px = prevKey % stride;
          const py = (prevKey - px) / stride;
          const cx = curKey % stride;
          const cy = (curKey - cx) / stride;
          const dxIn = cx - px;
          const dyIn = cy - py;

          let bestScore = -99;
          for (let i = 0; i < nexts.length; i++) {
            const nk = nexts[i];
            const nx = nk % stride;
            const ny = (nk - nx) / stride;
            const dxOut = nx - cx;
            const dyOut = ny - cy;
            const cross = dxIn * dyOut - dyIn * dxOut;
            const dot = dxIn * dxOut + dyIn * dyOut;
            const score = cross > 0 ? 2 : dot > 0 ? 1 : 0;
            if (score > bestScore) {
              bestScore = score;
              chosenIdx = i;
            }
          }
        }
        prevKey = curKey;
        curKey = nexts.splice(chosenIdx, 1)[0];
      }

      if (loopKeys.length >= 4) {
        const pts: Point[] = [];
        const n = loopKeys.length;
        for (let i = 0; i < n; i++) {
          const prev = loopKeys[(i - 1 + n) % n];
          const cur = loopKeys[i];
          const next = loopKeys[(i + 1) % n];
          const x0 = prev % stride;
          const y0 = (prev - x0) / stride;
          const x1 = cur % stride;
          const y1 = (cur - x1) / stride;
          const x2 = next % stride;
          const y2 = (next - x2) / stride;
          if ((x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1) !== 0) {
            pts.push({ x: x1, y: y1 });
          }
        }
        if (pts.length >= 3) loops.push(pts);
      }
    }
  }
  return loops;
}

function polygonArea(pts: Point[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function smoothPolygon(pts: Point[], passes = 3): Point[] {
  if (pts.length < 4) return pts;
  let current = pts;
  const sharpCos = Math.cos((70 * Math.PI) / 180);

  for (let pass = 0; pass < passes; pass++) {
    const n = current.length;
    const next: Point[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = current[(i - 1 + n) % n];
      const cur = current[i];
      const nxt = current[(i + 1) % n];
      const v1x = prev.x - cur.x;
      const v1y = prev.y - cur.y;
      const v2x = nxt.x - cur.x;
      const v2y = nxt.y - cur.y;
      const d1 = Math.hypot(v1x, v1y);
      const d2 = Math.hypot(v2x, v2y);

      if (d1 >= 3.2 && d2 >= 3.2) {
        const cosA = clamp((v1x * v2x + v1y * v2y) / (d1 * d2), -1, 1);
        if (cosA > sharpCos) {
          next[i] = cur;
          continue;
        }
      }

      if (d1 <= 7.5 || d2 <= 7.5) {
        next[i] = {
          x: prev.x * 0.25 + cur.x * 0.5 + nxt.x * 0.25,
          y: prev.y * 0.25 + cur.y * 0.5 + nxt.y * 0.25,
        };
      } else {
        next[i] = cur;
      }
    }
    current = next;
  }
  return current;
}

function perpDistSq(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return (p.x - (a.x + t * dx)) ** 2 + (p.y - (a.y + t * dy)) ** 2;
}

function simplifyClosedPolygon(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 4) return pts;
  const epsSq = epsilon * epsilon;

  let idxA = 0;
  let idxB = Math.floor(pts.length / 2);
  let maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
    if (d > maxD) {
      maxD = d;
      idxB = i;
    }
  }
  maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i].x - pts[idxB].x) ** 2 + (pts[i].y - pts[idxB].y) ** 2;
    if (d > maxD) {
      maxD = d;
      idxA = i;
    }
  }
  if (idxA === idxB) return pts;

  const rdpOpen = (chain: Point[]): Point[] => {
    if (chain.length <= 2) return chain;
    let best = -1;
    let split = 0;
    const first = chain[0];
    const last = chain[chain.length - 1];
    for (let i = 1; i < chain.length - 1; i++) {
      const d = perpDistSq(chain[i], first, last);
      if (d > best) {
        best = d;
        split = i;
      }
    }
    if (best > epsSq) {
      const l = rdpOpen(chain.slice(0, split + 1));
      const r = rdpOpen(chain.slice(split));
      return [...l.slice(0, -1), ...r];
    }
    return [first, last];
  };

  const arc1: Point[] = [];
  for (let i = idxA; ; i = (i + 1) % pts.length) {
    arc1.push(pts[i]);
    if (i === idxB) break;
  }
  const arc2: Point[] = [];
  for (let i = idxB; ; i = (i + 1) % pts.length) {
    arc2.push(pts[i]);
    if (i === idxA) break;
  }

  const s1 = rdpOpen(arc1);
  const s2 = rdpOpen(arc2);
  const merged = [...s1.slice(0, -1), ...s2.slice(0, -1)];
  return merged.length >= 3 ? merged : pts.slice(0, 3);
}

function polygonToBezierPath(
  pts: Point[],
  scaleX: number,
  scaleY: number,
  offsetX: number,
  offsetY: number,
  cornerAngleDeg = 70,
): string {
  const n = pts.length;
  if (n < 3) return '';

  const cosThreshold = Math.cos((cornerAngleDeg * Math.PI) / 180);
  const isCorner = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) {
      isCorner[i] = 1;
      continue;
    }
    const cosA = clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
    if (cosA > cosThreshold) isCorner[i] = 1;
  }

  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (isCorner[i]) continue;
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      tx[i] = dx / len;
      ty[i] = dy / len;
    }
  }

  const mapX = (x: number) => formatCoord(x * scaleX + offsetX);
  const mapY = (y: number) => formatCoord(y * scaleY + offsetY);

  let d = `M${mapX(pts[0].x)} ${mapY(pts[0].y)}`;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = pts[i];
    const b = pts[j];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);

    if ((isCorner[i] && isCorner[j]) || segLen < 0.75) {
      d += `L${mapX(b.x)} ${mapY(b.y)}`;
      continue;
    }

    const h = Math.min(segLen * 0.34, 15);
    const c1x = isCorner[i] ? a.x + (b.x - a.x) * 0.24 : a.x + tx[i] * h;
    const c1y = isCorner[i] ? a.y + (b.y - a.y) * 0.24 : a.y + ty[i] * h;
    const c2x = isCorner[j] ? b.x - (b.x - a.x) * 0.24 : b.x - tx[j] * h;
    const c2y = isCorner[j] ? b.y - (b.y - a.y) * 0.24 : b.y - ty[j] * h;

    d += `C${mapX(c1x)} ${mapY(c1y)} ${mapX(c2x)} ${mapY(c2y)} ${mapX(b.x)} ${mapY(b.y)}`;
  }
  return `${d}Z`;
}

export function maskToSvgPath(
  mask: Uint8Array,
  width: number,
  height: number,
  options: {
    minArea: number;
    smoothPasses: number;
    epsilon: number;
    scaleX: number;
    scaleY: number;
    offsetX: number;
    offsetY: number;
  },
): string {
  const contours = extractContours(mask, width, height);
  const subpaths: string[] = [];
  for (const rawLoop of contours) {
    if (Math.abs(polygonArea(rawLoop)) < options.minArea) continue;
    const smoothed = smoothPolygon(rawLoop, options.smoothPasses);
    const simplified = simplifyClosedPolygon(smoothed, options.epsilon);
    if (simplified.length < 3) continue;
    const sp = polygonToBezierPath(
      simplified,
      options.scaleX,
      options.scaleY,
      options.offsetX,
      options.offsetY,
      70,
    );
    if (sp) subpaths.push(sp);
  }
  return subpaths.join(' ');
}

/**
 * Traces a single cropped animation cell (pre-scaled to ~220-260px wide) into a compact
 * 5-layer Ink-First Cel `BakedVectorFrame`.
 */
export function bakeCelCellToVectorFrame(
  rawRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: BakeCellOptions,
): BakedVectorFrame {
  const viewWidth = options.viewWidth ?? 240;
  const viewHeight = options.viewHeight ?? 150;
  const smoothness = options.smoothness ?? 0.78;
  const floorBaselineY = options.floorBaselineY ?? 136;

  // 1. Sample background & strip top-left corner frame number ("01".."30") BEFORE mirroring!
  const initialBg = buildBackgroundMask(rawRgba, width, height, 24);
  const cleaned = clearCornerFrameNumberComponents(rawRgba, width, height, initialBg.bgColor);

  // 2. Apply optional horizontal mirror (for continuous unified facing flow)
  const rgba = options.mirrorX ? mirrorRgbaHorizontal(cleaned, width, height) : cleaned;

  // 3. Recompute clean exterior background mask & peel 1px light paper halo
  const { bgMask, bgColor } = buildBackgroundMask(rgba, width, height, 24);
  peelLightHalo(rgba, bgMask, bgColor, width, height);

  // 4. Separate parametric elliptical floor shadow BEFORE extracting the character silhouette
  const shadow = extractFloorShadow(rgba, bgMask, width, height);
  const charBgMask = new Uint8Array(bgMask);
  if (shadow) {
    for (let i = 0; i < charBgMask.length; i++) {
      if (shadow.mask[i]) charBgMask[i] = 1;
    }
    drainTrappedLegPaper(rgba, charBgMask, shadow.mask, bgColor, width, height);
    peelLightHalo(rgba, charBgMask, bgColor, width, height);
  }

  // 5. Build unified character mask (all non-bg character pixels: ink + coat + belly + ears)
  const rawCharMask = new Uint8Array(width * height);
  for (let i = 0; i < rawCharMask.length; i++) {
    if (!charBgMask[i] && rgba[i * 4 + 3] >= 64) {
      rawCharMask[i] = 1;
    }
  }
  const mainCharMask = keepMainCharacterComponents(rawCharMask, width, height);
  const sealedInkMask = sealInteriorPinholes(mainCharMask, width, height, 32);

  // Compute character bounds for consistent normalized placement inside viewBox
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let fgCount = 0;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (sealedInkMask[rowOff + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        fgCount++;
      }
    }
  }

  if (fgCount < 16) {
    return {
      n: options.frameNumber,
      ink: '',
      coat: '',
      mirrored: options.mirrorX || undefined,
    };
  }

  // Compute uniform scale preserving exact relative proportions across the entire 30-frame sheet!
  // Using uniform scale derived from cell dimensions guarantees the cat NEVER shrinks/grows
  // artificially between seated frames (narrow) and extended gallop frames (wide)!
  const uniformScale =
    Math.min((viewWidth * 0.92) / width, (viewHeight * 0.92) / height) *
    (options.scaleMultiplier ?? 1);

  // Vertical alignment: lock the cell's reference floor shadow baseline to `floorBaselineY`
  // so grounded frames stay rock-steady while airborne leaps rise organically above the shadow!
  const refBaselineSrcY =
    shadow !== null
      ? shadow.cy
      : typeof options.referenceBaselineRatio === 'number'
        ? height * options.referenceBaselineRatio
        : maxY;

  const offsetY = floorBaselineY - refBaselineSrcY * uniformScale;

  // Horizontal alignment: 'cell-center' locks head & torso rock-steady across walk cycles
  // where shadow width shifts with leg swing; 'shadow' centers seated/galloping silhouettes cleanly.
  const anchorSrcX =
    options.anchorMode === 'cell-center'
      ? width * 0.5
      : shadow !== null
        ? shadow.cx
        : (minX + maxX) * 0.5;
  const offsetX = viewWidth * 0.5 - anchorSrcX * uniformScale;

  // 6. Classify interior pixels inside `sealedInkMask` into:
  //    - belly (enclosed bright white chest/belly patch)
  //    - ear   (mid-tone mauve-gray inner ear triangle in upper region)
  //    - coat  (slate-navy interior fur fill — leaving dark ink outlines & leg creases exposed!)
  const charSpanY = Math.max(1, maxY - minY + 1);
  const earBottomY = minY + Math.ceil(charSpanY * 0.56);

  // Measure adaptive coat luminance (median of medium-dark interior pixels 52..100)
  const coatLums: number[] = [];
  for (let i = 0; i < sealedInkMask.length; i++) {
    if (!sealedInkMask[i]) continue;
    const off = i * 4;
    const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
    if (lum >= 52 && lum <= 102) coatLums.push(lum);
  }
  coatLums.sort((a, b) => a - b);
  const medianCoatLum = coatLums.length > 20 ? coatLums[Math.floor(coatLums.length * 0.5)] : 70;
  // Crisp adaptive split between dark ink outline/creases (~35..49) and coat interior (~64..78)
  const inkUpperLum = clamp(medianCoatLum - 14.5, 46, 59);

  const bellyMask = new Uint8Array(width * height);
  const earMask = new Uint8Array(width * height);
  const coatMask = new Uint8Array(width * height);
  const propMask = options.extractProp ? new Uint8Array(width * height) : null;

  const isExteriorAdjacent = (x: number, y: number): boolean => {
    if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) return true;
    const i = y * width + x;
    return !sealedInkMask[i - 1] || !sealedInkMask[i + 1] || !sealedInkMask[i - width] || !sealedInkMask[i + width];
  };

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const i = rowOff + x;
      if (!sealedInkMask[i]) continue;
      const off = i * 4;
      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      const lum = luminance(r, g, b);
      const sat = Math.max(r, g, b) - Math.min(r, g, b);

      // Warm chromatic prop (e.g., terracotta yarn ball)
      if (propMask && r - b >= 28 && r >= 115 && lum >= 78 && lum < 228 && !isExteriorAdjacent(x, y)) {
        propMask[i] = 1;
        continue;
      }

      // Belly: bright neutral off-white strictly inside the silhouette (never outer AA crust)
      if (lum >= 186 && sat <= 36 && !isExteriorAdjacent(x, y)) {
        bellyMask[i] = 1;
        continue;
      }

      // Inner ear: subtle warm mauve-lavender triangle (r > g) in upper 56% of silhouette
      if (
        y <= earBottomY &&
        lum >= 78 &&
        lum < 182 &&
        r - g >= 2 &&
        sat <= 36 &&
        !isExteriorAdjacent(x, y)
      ) {
        earMask[i] = 1;
        continue;
      }

      // Coat fill: strictly brighter than dark outline/crease ink!
      if (lum >= inkUpperLum && lum < 126) {
        coatMask[i] = 1;
      }
    }
  }

  // Clean each interior layer cleanly
  const cleanBelly = sealInteriorPinholes(
    removeSmallComponents(morphClose1px(bellyMask, width, height), width, height, 10),
    width,
    height,
    14,
  );
  const cleanEar = removeSmallComponents(earMask, width, height, 3);
  const cleanCoat = sealInteriorPinholes(
    removeSmallComponents(morphClose1px(coatMask, width, height), width, height, 8),
    width,
    height,
    10,
  );
  const cleanProp = propMask
    ? sealInteriorPinholes(
        removeSmallComponents(morphClose1px(propMask, width, height), width, height, 8),
        width,
        height,
        12,
      )
    : null;

  // 7. Trace all vector layers into ultra-compact 1-decimal Cubic Bezier SVG paths
  const inkPath = maskToSvgPath(sealedInkMask, width, height, {
    minArea: 10,
    smoothPasses: 3,
    epsilon: smoothness,
    scaleX: uniformScale,
    scaleY: uniformScale,
    offsetX,
    offsetY,
  });

  const coatPath = maskToSvgPath(cleanCoat, width, height, {
    minArea: 6,
    smoothPasses: 2,
    epsilon: smoothness * 0.96,
    scaleX: uniformScale,
    scaleY: uniformScale,
    offsetX,
    offsetY,
  });

  const bellyPath = maskToSvgPath(cleanBelly, width, height, {
    minArea: 6,
    smoothPasses: 2,
    epsilon: smoothness * 0.88,
    scaleX: uniformScale,
    scaleY: uniformScale,
    offsetX,
    offsetY,
  });

  const earPath = maskToSvgPath(cleanEar, width, height, {
    minArea: 2.5,
    smoothPasses: 1,
    epsilon: smoothness * 0.72,
    scaleX: uniformScale,
    scaleY: uniformScale,
    offsetX,
    offsetY,
  });

  const propPath = cleanProp
    ? maskToSvgPath(cleanProp, width, height, {
        minArea: 6,
        smoothPasses: 2,
        epsilon: smoothness * 0.88,
        scaleX: uniformScale,
        scaleY: uniformScale,
        offsetX,
        offsetY,
      })
    : '';

  const sh: [number, number, number, number] | undefined = shadow
    ? [
        Math.round((shadow.cx * uniformScale + offsetX) * 10) / 10,
        Math.round((shadow.cy * uniformScale + offsetY) * 10) / 10,
        Math.round(shadow.rx * uniformScale * 10) / 10,
        Math.round(shadow.ry * uniformScale * 10) / 10,
      ]
    : undefined;

  const frame: BakedVectorFrame = {
    n: options.frameNumber,
    ink: inkPath,
    coat: coatPath,
  };
  if (sh) frame.sh = sh;
  if (bellyPath) frame.belly = bellyPath;
  if (earPath) frame.ear = earPath;
  if (propPath) frame.prop = propPath;
  if (options.mirrorX) frame.mirrored = true;
  return frame;
}

/**
 * Compiles any `BakedAnimationClip` into a 100% standalone pure-SVG + CSS `@keyframes`
 * file that plays at exact 30fps (or custom speed) with ZERO JavaScript runtime!
 */
export function buildStandaloneBakedClipSvg(
  clip: BakedAnimationClip,
  options?: {
    coatColor?: string | null;
    hideShadow?: boolean;
    flipX?: boolean;
    speedMultiplier?: number;
    useLoopRangeOnly?: boolean;
    disabledFrames?: readonly number[];
  },
): string {
  const baseFrames =
    options?.useLoopRangeOnly && clip.loopRange
      ? clip.frames.slice(clip.loopRange[0], clip.loopRange[1] + 1)
      : clip.frames;

  const disabledSet =
    options?.disabledFrames && options.disabledFrames.length > 0
      ? new Set(options.disabledFrames)
      : null;
  const filtered = disabledSet ? baseFrames.filter((f) => !disabledSet.has(f.n)) : baseFrames;
  const frames = filtered.length > 0 ? filtered : baseFrames.slice(0, 1);

  if (frames.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${clip.viewBox}"></svg>`;
  }

  const speed = clamp(options?.speedMultiplier ?? 1, 0.25, 4);
  const n = frames.length;
  const durSec = Math.max(0.1, n / (Math.max(1, clip.fps) * speed));
  const safeId = clip.id.replace(/[^a-z0-9_-]/gi, '').slice(0, 28) || 'cat';

  const coatHex = options?.coatColor || clip.palette.coat;
  const inkHex = options?.coatColor ? deriveInkFromCoatHex(options.coatColor) : clip.palette.ink;
  const shadeHex = options?.coatColor
    ? deriveShadeFromCoatHex(options.coatColor)
    : (clip.palette.shade ?? deriveShadeFromCoatHex(coatHex));

  const framePct = 100 / n;
  const keyframeRules = frames
    .map((_, idx) => {
      const start = (idx * framePct).toFixed(3);
      const end = ((idx + 1) * framePct).toFixed(3);
      if (idx === 0) {
        return `@keyframes ${safeId}-f${idx}{0%,${end}%{opacity:1}${Math.min(100, Number(end) + 0.005).toFixed(3)}%,100%{opacity:0}}`;
      }
      const prev = Math.max(0, Number(start) - 0.005).toFixed(3);
      return `@keyframes ${safeId}-f${idx}{0%,${prev}%{opacity:0}${start}%,${end}%{opacity:1}${Math.min(100, Number(end) + 0.005).toFixed(3)}%,100%{opacity:0}}`;
    })
    .join('\n    ');

  const classRules = frames
    .map(
      (_, idx) =>
        `.${safeId}-f${idx}{opacity:${idx === 0 ? 1 : 0};animation:${safeId}-f${idx} ${durSec.toFixed(3)}s steps(1,end) infinite;}`,
    )
    .join('\n    ');

  const groups = frames
    .map((f, idx) => {
      const parts: string[] = [];
      if (f.sh && !options?.hideShadow) {
        parts.push(
          `      <ellipse cx="${f.sh[0]}" cy="${f.sh[1]}" rx="${f.sh[2]}" ry="${f.sh[3]}" fill="${clip.palette.shadow}" opacity="0.62"/>`,
        );
      }
      if (f.ink) parts.push(`      <path d="${f.ink}" fill="${inkHex}" fill-rule="evenodd"/>`);
      if (f.coat) parts.push(`      <path d="${f.coat}" fill="${coatHex}" fill-rule="evenodd"/>`);
      if (f.shade) parts.push(`      <path d="${f.shade}" fill="${shadeHex}" fill-rule="evenodd"/>`);
      if (f.belly) parts.push(`      <path d="${f.belly}" fill="${clip.palette.belly}" fill-rule="evenodd"/>`);
      if (f.ear) parts.push(`      <path d="${f.ear}" fill="${clip.palette.ear}" fill-rule="evenodd"/>`);
      if (f.prop) parts.push(`      <path d="${f.prop}" fill="${clip.palette.prop || '#C8704B'}" fill-rule="evenodd"/>`);
      return `    <g class="${safeId}-f${idx}">\n${parts.join('\n')}\n    </g>`;
    })
    .join('\n');

  const flipOpen = options?.flipX
    ? `  <g transform="translate(${clip.viewWidth} 0) scale(-1 1)">\n`
    : '';
  const flipClose = options?.flipX ? `  </g>\n` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${clip.viewBox}" fill="none" role="img" aria-label="${clip.name} (${clip.fps}fps pure SVG animation)">
  <style>
    ${keyframeRules}
    ${classRules}
    @media (prefers-reduced-motion: reduce) {
      g[class^="${safeId}-f"] { animation: none !important; opacity: 0; }
      .${safeId}-f0 { opacity: 1 !important; }
    }
  </style>
${flipOpen}${groups}
${flipClose}</svg>`;
}

/**
 * Renders a single baked frame to a standalone static SVG string (for visual QA or Studio import).
 */
export function renderBakedFrameToSvgString(
  clip: BakedAnimationClip,
  frameIndex: number,
  options?: { coatColor?: string | null; hideShadow?: boolean; flipX?: boolean },
): string {
  const f = clip.frames[clamp(frameIndex, 0, clip.frames.length - 1)];
  if (!f) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${clip.viewBox}"></svg>`;
  const coatHex = options?.coatColor || clip.palette.coat;
  const inkHex = options?.coatColor ? deriveInkFromCoatHex(options.coatColor) : clip.palette.ink;
  const shadeHex = options?.coatColor
    ? deriveShadeFromCoatHex(options.coatColor)
    : (clip.palette.shade ?? deriveShadeFromCoatHex(coatHex));

  const parts: string[] = [];
  if (f.sh && !options?.hideShadow) {
    parts.push(
      `  <ellipse id="ground-shadow" cx="${f.sh[0]}" cy="${f.sh[1]}" rx="${f.sh[2]}" ry="${f.sh[3]}" fill="${clip.palette.shadow}" opacity="0.62"/>`,
    );
  }
  if (f.ink) parts.push(`  <path id="ink-outline" d="${f.ink}" fill="${inkHex}" fill-rule="evenodd"/>`);
  if (f.coat) parts.push(`  <path id="primary-body" d="${f.coat}" fill="${coatHex}" fill-rule="evenodd"/>`);
  if (f.shade) parts.push(`  <path id="rim-shade" d="${f.shade}" fill="${shadeHex}" fill-rule="evenodd"/>`);
  if (f.belly) parts.push(`  <path id="chest-belly" d="${f.belly}" fill="${clip.palette.belly}" fill-rule="evenodd"/>`);
  if (f.ear) parts.push(`  <path id="inner-ear" d="${f.ear}" fill="${clip.palette.ear}" fill-rule="evenodd"/>`);
  if (f.prop) parts.push(`  <path id="accent-prop" d="${f.prop}" fill="${clip.palette.prop || '#C8704B'}" fill-rule="evenodd"/>`);

  const inner = parts.join('\n');
  const wrapped = options?.flipX
    ? `  <g transform="translate(${clip.viewWidth} 0) scale(-1 1)">\n${inner}\n  </g>`
    : inner;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${clip.viewBox}" fill="none">\n${wrapped}\n</svg>`;
}

/**
 * Exports all (or enabled) frames of a BakedAnimationClip as a resolution-independent
 * 4K (3840×2160) or 8K (7680×4320) vector sprite sheet SVG laid out on an even grid.
 */
export function exportClipAsVectorSpriteSheetSvg(
  clip: BakedAnimationClip,
  options?: {
    resolution?: '4k' | '8k';
    cols?: number;
    coatColor?: string | null;
    hideShadow?: boolean;
    flipX?: boolean;
    disabledFrames?: readonly number[];
  },
): string {
  const resolution = options?.resolution ?? '4k';
  const sheetW = resolution === '8k' ? 7680 : 3840;
  const sheetH = resolution === '8k' ? 4320 : 2160;

  const disabledSet =
    options?.disabledFrames && options.disabledFrames.length > 0
      ? new Set(options.disabledFrames)
      : null;
  const filtered = disabledSet
    ? clip.frames.filter((f) => !disabledSet.has(f.n))
    : clip.frames;
  const frames = filtered.length > 0 ? filtered : clip.frames.slice(0, 1);

  if (frames.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}" viewBox="0 0 ${sheetW} ${sheetH}" fill="none"></svg>`;
  }

  const cols =
    options?.cols && options.cols > 0
      ? options.cols
      : frames.length <= 16
        ? 4
        : 6;
  const rows = Math.max(1, Math.ceil(frames.length / cols));

  const cellW = sheetW / cols;
  const cellH = sheetH / rows;
  const pad = Math.min(cellW, cellH) * 0.04;
  const availW = Math.max(1, cellW - pad * 2);
  const availH = Math.max(1, cellH - pad * 2);

  const vw = Math.max(1, clip.viewWidth || 240);
  const vh = Math.max(1, clip.viewHeight || 150);
  const scale = Math.min(availW / vw, availH / vh);
  const drawnW = vw * scale;
  const drawnH = vh * scale;

  const coatHex = options?.coatColor || clip.palette.coat;
  const inkHex = options?.coatColor ? deriveInkFromCoatHex(options.coatColor) : clip.palette.ink;
  const shadeHex = options?.coatColor
    ? deriveShadeFromCoatHex(options.coatColor)
    : (clip.palette.shade ?? deriveShadeFromCoatHex(coatHex));

  const cellsSvg = frames
    .map((f, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = col * cellW + (cellW - drawnW) / 2;
      const ty = row * cellH + (cellH - drawnH) / 2;

      const parts: string[] = [];
      if (f.sh && !options?.hideShadow) {
        parts.push(
          `      <ellipse cx="${f.sh[0]}" cy="${f.sh[1]}" rx="${f.sh[2]}" ry="${f.sh[3]}" fill="${clip.palette.shadow}" opacity="0.62"/>`,
        );
      }
      if (f.ink) parts.push(`      <path d="${f.ink}" fill="${inkHex}" fill-rule="evenodd"/>`);
      if (f.coat) parts.push(`      <path d="${f.coat}" fill="${coatHex}" fill-rule="evenodd"/>`);
      if (f.shade) parts.push(`      <path d="${f.shade}" fill="${shadeHex}" fill-rule="evenodd"/>`);
      if (f.belly) parts.push(`      <path d="${f.belly}" fill="${clip.palette.belly}" fill-rule="evenodd"/>`);
      if (f.ear) parts.push(`      <path d="${f.ear}" fill="${clip.palette.ear}" fill-rule="evenodd"/>`);
      if (f.prop) parts.push(`      <path d="${f.prop}" fill="${clip.palette.prop || '#C8704B'}" fill-rule="evenodd"/>`);

      const inner = parts.join('\n');
      const oriented = options?.flipX
        ? `    <g transform="translate(${vw} 0) scale(-1 1)">\n${inner}\n    </g>`
        : inner;

      return `  <g data-frame="${f.n}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(5)})">\n${oriented}\n  </g>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}" viewBox="0 0 ${sheetW} ${sheetH}" fill="none" role="img" aria-label="${clip.name} ${resolution.toUpperCase()} vector sprite sheet (${frames.length}f @ ${clip.fps}fps)">\n${cellsSvg}\n</svg>`;
}
