/**
 * Pure TypeScript Algorithmic Multi-Color Vector Tracer (v2)
 *
 * Converts flat-editorial raster artwork (single images or cropped sprite frames)
 * into clean, scalable, corner-preserving Cubic Bezier SVG paths with zero LLM
 * hallucination and zero native binary dependencies.
 *
 * v2 Fidelity Upgrades:
 *  1. Spatial floor-shadow separation BEFORE color quantization — isolates pale
 *     bottom-band ground shadows reachable from exterior paper without cutting into
 *     dark paws or enclosed white bellies, and fits a clean smooth vector ellipse
 *     instead of jagged low-res shadow pixels.
 *  2. Interior pinhole sealing + outer anti-aliasing fringe removal — eliminates
 *     stray whitish dots on dark coats, backs, tails, and armpits.
 *  3. Dedicated interior dark depth-crease extraction — preserves subtle 1.5–2px
 *     anatomical overlap lines (e.g., hind thigh separation crease, shoulder fold,
 *     far ear, and eye dots) that standard palette clustering wipes out.
 *  4. True ear-preserving curve rounding (72° acute corner threshold + 3-pass
 *     staircase smoothing) — rounds tail tips, snouts, and paws smoothly while
 *     keeping pointed cat ears sharp.
 */

export interface TraceOptions {
  /** Number of flat foreground colors (2..6). Default 3. */
  colorCount?: number;
  /** RGB Euclidean tolerance for exterior background flood-fill (8..55). Default 26. */
  bgTolerance?: number;
  /** Path simplification smoothness (0.4 = ultra-tight, 1.8 = smoother). Default 0.85. */
  smoothness?: number;
  /** Minimum connected pixel area to keep a shape (filters dust speckles). Default 6. */
  minSpeckleArea?: number;
  /** Remove pale detached ground-shadow ovals near the bottom baseline. Default false. */
  stripGroundShadow?: boolean;
  /** Optional target viewBox padding in pixels. Default 4. */
  padding?: number;
  /** Optional custom normalization target box (used by sprite-sheet alignment). */
  targetBox?: {
    offsetX: number;
    offsetY: number;
    viewWidth: number;
    viewHeight: number;
  };
  /** Optional coat/primary dark color override hex (e.g. "#2E3446"). */
  recolorPrimary?: string | null;
}

export interface TracedLayer {
  id: string;
  fill: string;
  d: string;
  pixelArea: number;
  isShadow: boolean;
  isPrimaryBody: boolean;
  opacity?: number;
}

export interface TracedVectorFrame {
  width: number;
  height: number;
  viewBox: string;
  palette: string[];
  layers: TracedLayer[];
  pathCount: number;
  svgMarkup: string;
  byteSize: number;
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

interface GroundShadowResult {
  shadowMask: Uint8Array;
  pixelCount: number;
  fillHex: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function rgbToHex(r: number, g: number, b: number): string {
  const rr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
  const gg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
  const bb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`.toUpperCase();
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function darkenHex(hex: string, factor = 0.36): string {
  const { r, g, b } = hexToRgb(hex);
  const keep = 1 - clamp(factor, 0, 0.85);
  return rgbToHex(r * keep, g * keep, b * keep);
}

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Perceptually weighted RGB distance
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function formatNum(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  if (Object.is(rounded, -0)) return '0';
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Generates a clean 4-segment Cubic Bezier SVG path for an axis-aligned ellipse.
 */
function buildEllipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const k = 0.5522847498;
  const ox = rx * k;
  const oy = ry * k;
  const x0 = cx - rx;
  const x1 = cx + rx;
  const y0 = cy - ry;
  const y1 = cy + ry;
  return (
    `M${formatNum(cx)} ${formatNum(y0)}` +
    `C${formatNum(cx + ox)} ${formatNum(y0)} ${formatNum(x1)} ${formatNum(cy - oy)} ${formatNum(x1)} ${formatNum(cy)}` +
    `C${formatNum(x1)} ${formatNum(cy + oy)} ${formatNum(cx + ox)} ${formatNum(y1)} ${formatNum(cx)} ${formatNum(y1)}` +
    `C${formatNum(cx - ox)} ${formatNum(y1)} ${formatNum(x0)} ${formatNum(cy + oy)} ${formatNum(x0)} ${formatNum(cy)}` +
    `C${formatNum(x0)} ${formatNum(cy - oy)} ${formatNum(cx - ox)} ${formatNum(y0)} ${formatNum(cx)} ${formatNum(y0)}Z`
  );
}

/**
 * Detects the exterior background color from the image perimeter, then runs an
 * iterative BFS flood-fill from all border pixels so enclosed interior white/light
 * areas (like a cat's white chest bib or sclera) remain foreground.
 */
export function buildExteriorBackgroundMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  bgTolerance = 26,
): { bgMask: Uint8Array; bgColor: RGB } {
  const total = width * height;
  const bgMask = new Uint8Array(total);
  if (total === 0) return { bgMask, bgColor: { r: 255, g: 255, b: 255 } };

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let opaqueBorderCount = 0;
  let transparentBorderCount = 0;

  const sampleBorder = (x: number, y: number) => {
    const off = (y * width + x) * 4;
    if (rgba[off + 3] < 40) {
      transparentBorderCount++;
      return;
    }
    rSum += rgba[off];
    gSum += rgba[off + 1];
    bSum += rgba[off + 2];
    opaqueBorderCount++;
  };

  for (let x = 0; x < width; x++) {
    sampleBorder(x, 0);
    if (height > 1) sampleBorder(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    sampleBorder(0, y);
    if (width > 1) sampleBorder(width - 1, y);
  }

  const mostlyTransparent = transparentBorderCount > opaqueBorderCount;
  const bgColor: RGB =
    opaqueBorderCount > 0
      ? {
          r: Math.round(rSum / opaqueBorderCount),
          g: Math.round(gSum / opaqueBorderCount),
          b: Math.round(bSum / opaqueBorderCount),
        }
      : { r: 255, g: 255, b: 255 };

  if (mostlyTransparent) {
    for (let i = 0; i < total; i++) {
      if (rgba[i * 4 + 3] < 96) {
        bgMask[i] = 1;
      }
    }
    return { bgMask, bgColor };
  }

  const tolSq = bgTolerance * bgTolerance;
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * width + x;
    if (bgMask[idx]) return;
    const off = idx * 4;
    const a = rgba[off + 3];
    if (
      a < 64 ||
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

  // Peel 1px outer anti-aliasing halo close to the paper background (never touches dark coat)
  const bgLum = luminance(bgColor.r, bgColor.g, bgColor.b);
  const haloTolSq = (bgTolerance * 1.65) * (bgTolerance * 1.65);
  const toPeel: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (bgMask[idx]) continue;
      if (
        bgMask[idx - 1] ||
        bgMask[idx + 1] ||
        bgMask[idx - width] ||
        bgMask[idx + width]
      ) {
        const off = idx * 4;
        const pixLum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
        if (
          Math.abs(bgLum - pixLum) < 88 &&
          colorDistSq(rgba[off], rgba[off + 1], rgba[off + 2], bgColor.r, bgColor.g, bgColor.b) <=
            haloTolSq
        ) {
          toPeel.push(idx);
        }
      }
    }
  }
  for (let i = 0; i < toPeel.length; i++) {
    bgMask[toPeel[i]] = 1;
  }

  return { bgMask, bgColor };
}

/**
 * Spatially isolates soft pale floor shadows BEFORE color quantization.
 *
 * Key guarantees:
 *  - Scoped strictly to the bottom 25% of the foreground vertical span.
 *  - Seeded ONLY from pixels touching exterior background (`bgMask`), so enclosed
 *    white bellies/chests inside the character (e.g. Belly Rub / Rolling Over) are
 *    never touched.
 *  - Stops cleanly at dark coat/paw pixels (`lum < 134`), keeping paw bottoms
 *    plump and rounded instead of notched or melted into the floor!
 *  - Fits a smooth axis-aligned ellipse to the detected floor shadow.
 */
function separateGroundShadow(
  rgba: Uint8ClampedArray,
  bgMask: Uint8Array,
  bgColor: RGB,
  width: number,
  height: number,
): GroundShadowResult | null {
  const total = width * height;
  if (total === 0) return null;

  // Locate foreground vertical & horizontal bounds (prioritizing dark character ink)
  let fgMinY = height;
  let fgMaxY = -1;
  let fgMinX = width;
  let fgMaxX = -1;
  let darkMaxY = -1;
  let darkMinX = width;
  let darkMaxX = -1;
  let darkCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bgMask[idx]) continue;
      const off = idx * 4;
      if (rgba[off + 3] < 64) continue;
      if (y < fgMinY) fgMinY = y;
      if (y > fgMaxY) fgMaxY = y;
      if (x < fgMinX) fgMinX = x;
      if (x > fgMaxX) fgMaxX = x;
      const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
      if (lum < 120) {
        darkCount++;
        if (y > darkMaxY) darkMaxY = y;
        if (x < darkMinX) darkMinX = x;
        if (x > darkMaxX) darkMaxX = x;
      }
    }
  }

  // Only attempt ground-shadow extraction if there's an actual dark character above the floor
  if (darkCount < 40 || fgMaxY - fgMinY < 16) return null;

  const spanY = fgMaxY - fgMinY + 1;
  const spanX = Math.max(1, darkMaxX - darkMinX + 1);
  // Floor shadow lives strictly in the bottom ~24% band of the sprite
  const shadowTopY = Math.max(fgMinY + Math.floor(spanY * 0.74), darkMaxY - Math.ceil(spanY * 0.14));
  const bgLum = luminance(bgColor.r, bgColor.g, bgColor.b);

  // Only light-background sprites have pale gray/lavender cast floor shadows
  if (bgLum < 190) return null;

  const isShadowLikePixel = (idx: number): boolean => {
    const off = idx * 4;
    if (rgba[off + 3] < 64) return false;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const lum = luminance(r, g, b);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    // Pale cool/neutral shadow band: clearly brighter than dark coat/paws (<132),
    // clearly darker than pure white paper (>246), low saturation (<=52)
    return lum >= 134 && lum <= 246 && sat <= 52;
  };

  const shadowMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  // Seed BFS strictly from exterior-adjacent shadow-like pixels in the floor band
  for (let y = shadowTopY; y <= fgMaxY; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (bgMask[idx] || shadowMask[idx]) continue;
      if (!isShadowLikePixel(idx)) continue;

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
        shadowMask[idx] = 1;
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
      if (bgMask[ni] || shadowMask[ni]) return;
      if (isShadowLikePixel(ni)) {
        shadowMask[ni] = 1;
        queue[tail++] = ni;
      }
    };

    tryPush(x - 1, y);
    tryPush(x + 1, y);
    tryPush(x, y - 1);
    tryPush(x, y + 1);
  }

  if (tail < 14) return null;

  // Gather coordinates and average color of detected shadow pixels
  const xs: number[] = [];
  const ys: number[] = [];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let colorSamples = 0;

  for (let i = 0; i < tail; i++) {
    const idx = queue[i];
    const x = idx % width;
    const y = (idx - x) / width;
    xs.push(x);
    ys.push(y);
    const off = idx * 4;
    const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
    // Sample core shadow tone (avoid washed-out 240+ edge AA pixels)
    if (lum >= 145 && lum <= 222) {
      rSum += rgba[off];
      gSum += rgba[off + 1];
      bSum += rgba[off + 2];
      colorSamples++;
    }
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);

  // Robust 3rd..97th percentile bounds ignore single stray AA tendrils
  const xLow = xs[Math.floor(xs.length * 0.03)];
  const xHigh = xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.97))];
  const yLow = ys[Math.floor(ys.length * 0.04)];
  const yHigh = ys[Math.min(ys.length - 1, Math.floor(ys.length * 0.96))];

  const shW = xHigh - xLow + 1;
  const shH = yHigh - yLow + 1;

  // Validate that this is actually a wide flat ground shadow (not a small vertical pale detail)
  if (shW < Math.max(12, spanX * 0.28) || shW < shH * 1.8) {
    return null;
  }

  // Fit a smooth balanced ellipse directly on the detected shadow footprint
  const cx = (xLow + xHigh) * 0.5 + 0.5;
  const cy = (yLow + yHigh) * 0.5 + 0.5;
  const rx = clamp(shW * 0.51, 8, width * 0.48);
  const ry = clamp(shH * 0.48, 2.2, Math.max(4.5, spanY * 0.082));

  const fillHex =
    colorSamples >= 6
      ? rgbToHex(rSum / colorSamples, gSum / colorSamples, bSum / colorSamples)
      : '#B7BACF';

  return {
    shadowMask,
    pixelCount: tail,
    fillHex,
    cx,
    cy,
    rx,
    ry,
  };
}

/**
 * Deterministic K-Means++ flat palette quantization over foreground pixels.
 * Ignores background + pre-separated ground shadow pixels.
 */
function quantizeForegroundColors(
  rgba: Uint8ClampedArray,
  bgMask: Uint8Array,
  width: number,
  height: number,
  colorCount: number,
): { labels: Int16Array; palette: RGB[]; counts: number[] } {
  const total = width * height;
  const labels = new Int16Array(total);
  labels.fill(-1);

  const fgIndices: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!bgMask[i] && rgba[i * 4 + 3] >= 64) {
      fgIndices.push(i);
    }
  }

  if (fgIndices.length === 0) {
    return { labels, palette: [], counts: [] };
  }

  const k = clamp(Math.round(colorCount), 1, Math.min(8, fgIndices.length));

  const sampleStep = Math.max(1, Math.floor(fgIndices.length / 4000));
  const samples: number[] = [];
  for (let i = 0; i < fgIndices.length; i += sampleStep) {
    samples.push(fgIndices[i]);
  }

  // Seed 0: darkest frequent foreground pixel
  let darkestIdx = samples[0];
  let darkestLum = 999;
  for (let i = 0; i < samples.length; i++) {
    const off = samples[i] * 4;
    const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
    if (lum < darkestLum) {
      darkestLum = lum;
      darkestIdx = samples[i];
    }
  }

  const centroids: RGB[] = [
    {
      r: rgba[darkestIdx * 4],
      g: rgba[darkestIdx * 4 + 1],
      b: rgba[darkestIdx * 4 + 2],
    },
  ];

  while (centroids.length < k) {
    let bestSample = samples[0];
    let bestDist = -1;
    for (let i = 0; i < samples.length; i++) {
      const off = samples[i] * 4;
      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      let minD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = colorDistSq(r, g, b, centroids[c].r, centroids[c].g, centroids[c].b);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestSample = samples[i];
      }
    }
    if (bestDist < 90) break;
    centroids.push({
      r: rgba[bestSample * 4],
      g: rgba[bestSample * 4 + 1],
      b: rgba[bestSample * 4 + 2],
    });
  }

  const activeK = centroids.length;
  const sampleAssign = new Int16Array(samples.length);

  for (let iter = 0; iter < 10; iter++) {
    const rAcc = new Float64Array(activeK);
    const gAcc = new Float64Array(activeK);
    const bAcc = new Float64Array(activeK);
    const cCount = new Int32Array(activeK);

    for (let i = 0; i < samples.length; i++) {
      const off = samples[i] * 4;
      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < activeK; c++) {
        const d = colorDistSq(r, g, b, centroids[c].r, centroids[c].g, centroids[c].b);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      sampleAssign[i] = bestC;
      rAcc[bestC] += r;
      gAcc[bestC] += g;
      bAcc[bestC] += b;
      cCount[bestC]++;
    }

    for (let c = 0; c < activeK; c++) {
      if (cCount[c] > 0) {
        centroids[c].r = rAcc[c] / cCount[c];
        centroids[c].g = gAcc[c] / cCount[c];
        centroids[c].b = bAcc[c] / cCount[c];
      }
    }
  }

  const mergedCentroids: RGB[] = [];
  for (const c of centroids) {
    const near = mergedCentroids.find(
      (m) => colorDistSq(m.r, m.g, m.b, c.r, c.g, c.b) < 14 * 14,
    );
    if (!near) {
      mergedCentroids.push({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) });
    }
  }

  const finalK = mergedCentroids.length;
  const counts = new Array<number>(finalK).fill(0);
  const rFinal = new Float64Array(finalK);
  const gFinal = new Float64Array(finalK);
  const bFinal = new Float64Array(finalK);

  for (let i = 0; i < fgIndices.length; i++) {
    const idx = fgIndices[i];
    const off = idx * 4;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < finalK; c++) {
      const d = colorDistSq(r, g, b, mergedCentroids[c].r, mergedCentroids[c].g, mergedCentroids[c].b);
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    labels[idx] = bestC;
    counts[bestC]++;
    rFinal[bestC] += r;
    gFinal[bestC] += g;
    bFinal[bestC] += b;
  }

  for (let c = 0; c < finalK; c++) {
    if (counts[c] > 0) {
      mergedCentroids[c] = {
        r: Math.round(rFinal[c] / counts[c]),
        g: Math.round(gFinal[c] / counts[c]),
        b: Math.round(bFinal[c] / counts[c]),
      };
    }
  }

  // 1-pass 3x3 majority-vote despeckle on foreground labels
  const smoothed = new Int16Array(labels);
  const vote = new Int32Array(finalK);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const cur = labels[idx];
      if (cur < 0) continue;
      const curCol = mergedCentroids[cur];
      const curLum = luminance(curCol.r, curCol.g, curCol.b);
      vote.fill(0);
      let sameNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const n = labels[(y + dy) * width + (x + dx)];
          if (n >= 0) {
            vote[n]++;
            if (n === cur) sameNeighbors++;
          }
        }
      }
      if (curLum < 48 && sameNeighbors >= 1) continue;
      if (sameNeighbors <= 1) {
        let bestL = cur;
        let bestV = 0;
        for (let c = 0; c < finalK; c++) {
          if (vote[c] > bestV) {
            bestV = vote[c];
            bestL = c;
          }
        }
        if (bestV >= 4) {
          smoothed[idx] = bestL;
        }
      }
    }
  }

  counts.fill(0);
  for (let i = 0; i < total; i++) {
    if (smoothed[i] >= 0) counts[smoothed[i]]++;
  }

  return { labels: smoothed, palette: mergedCentroids, counts };
}

/**
 * Filters out tiny isolated speckles from a binary mask using 4-connected flood fill.
 */
function removeTinyComponents(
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

      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (let n = 0; n < 4; n++) {
        const ni = neighbors[n];
        if (ni >= 0 && out[ni] && !visited[ni]) {
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      }
    }

    if (tail < minArea) {
      for (let k = 0; k < tail; k++) {
        out[queue[k]] = 0;
      }
    }
  }

  return out;
}

/**
 * Closes tiny interior pinholes (<= maxHoleArea pixels) inside a solid silhouette mask,
 * eliminating stray white dots on dark coats while keeping genuine open gaps (like leg
 * arches connected to the exterior) 100% open.
 */
function fillTinyInteriorHoles(
  mask: Uint8Array,
  width: number,
  height: number,
  maxHoleArea = 22,
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(mask);
  const exterior = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeedZero = (idx: number) => {
    if (!out[idx] && !exterior[idx]) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeedZero(x);
    trySeedZero((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    trySeedZero(y * width);
    trySeedZero(y * width + (width - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) trySeedZero(cur - 1);
    if (x + 1 < width) trySeedZero(cur + 1);
    if (y > 0) trySeedZero(cur - width);
    if (y + 1 < height) trySeedZero(cur + width);
  }

  // Any remaining 0-pixel is enclosed inside the silhouette; fill small pinholes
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
      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (let n = 0; n < 4; n++) {
        const ni = neighbors[n];
        if (ni >= 0 && !out[ni] && !exterior[ni] && !visited[ni]) {
          visited[ni] = 1;
          queue[t++] = ni;
        }
      }
    }
    if (t <= maxHoleArea) {
      for (let k = 0; k < t; k++) {
        out[queue[k]] = 1;
      }
    }
  }

  return out;
}

/**
 * Strips pale anti-aliasing fringe blobs sitting along the outer perimeter of a dark
 * character silhouette (prevents whitish specks along armpits, groin, back, and tail)
 * while keeping genuine enclosed white chest bibs, bellies, and large detached particles.
 */
function stripOuterFringeSpecks(
  detailMask: Uint8Array,
  charMask: Uint8Array,
  width: number,
  height: number,
  maxFringeArea = 26,
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(detailMask);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  for (let i = 0; i < total; i++) {
    if (!out[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    let borderContact = 0;
    visited[i] = 1;
    queue[tail++] = i;

    while (head < tail) {
      const cur = queue[head++];
      const x = cur % width;
      const y = (cur - x) / width;

      // Check if this pixel is on the outer edge of the character silhouette
      const isOuterEdge =
        x === 0 ||
        x === width - 1 ||
        y === 0 ||
        y === height - 1 ||
        !charMask[cur - 1] ||
        !charMask[cur + 1] ||
        !charMask[cur - width] ||
        !charMask[cur + width];
      if (isOuterEdge) borderContact++;

      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (let n = 0; n < 4; n++) {
        const ni = neighbors[n];
        if (ni >= 0 && out[ni] && !visited[ni]) {
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      }
    }

    // If a small pale blob is mostly touching the exterior silhouette edge (classic AA crust), drop it
    if (tail <= maxFringeArea && borderContact / tail >= 0.32) {
      for (let k = 0; k < tail; k++) {
        out[queue[k]] = 0;
      }
    }
  }

  return out;
}

/**
 * Extracts subtle dark interior anatomical crease lines & depth accents directly
 * from the source RGBA inside the character silhouette (e.g., curved hind-thigh
 * leg overlap line, front shoulder crease, dark far ear, far legs, eye dots).
 */
function extractInteriorDarkCreases(
  rgba: Uint8ClampedArray,
  charMask: Uint8Array,
  primaryRgb: RGB,
  width: number,
  height: number,
): { mask: Uint8Array; area: number; avgRgb: RGB } {
  const total = width * height;
  const mask = new Uint8Array(total);
  const primaryLum = luminance(primaryRgb.r, primaryRgb.g, primaryRgb.b);

  // Only extract darker depth strokes on dark/mid-tone characters
  if (primaryLum > 135 || primaryLum < 22) {
    return { mask, area: 0, avgRgb: primaryRgb };
  }

  const thresholdLum = primaryLum - 11.5;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let rawCount = 0;

  for (let i = 0; i < total; i++) {
    if (!charMask[i]) continue;
    const off = i * 4;
    if (rgba[off + 3] < 120) continue;
    const r = rgba[off];
    const g = rgba[off + 1];
    const b = rgba[off + 2];
    const lum = luminance(r, g, b);
    if (lum <= thresholdLum) {
      mask[i] = 1;
      rSum += r;
      gSum += g;
      bSum += b;
      rawCount++;
    }
  }

  if (rawCount < 3) {
    return { mask, area: 0, avgRgb: primaryRgb };
  }

  // Keep curved thigh/shoulder creases, far ear, and eye dots while dropping tiny 1-4px specks
  const clean = removeTinyComponents(mask, width, height, 5);
  let area = 0;
  for (let i = 0; i < total; i++) {
    if (clean[i]) area++;
  }

  const avgRgb: RGB = {
    r: Math.round(rSum / rawCount),
    g: Math.round(gSum / rawCount),
    b: Math.round(bSum / rawCount),
  };

  return { mask: clean, area, avgRgb };
}

/**
 * After separating the floor shadow, re-floods background pixels reachable from the
 * shadow footprint. This drains any white paper pockets trapped between the cat's
 * legs and the ground shadow (which previously acted as a dam during border BFS),
 * while leaving enclosed white bellies/chests inside the dark torso untouched.
 */
function drainShadowAdjacentBackground(
  rgba: Uint8ClampedArray,
  quantBgMask: Uint8Array,
  shadowMask: Uint8Array,
  bgColor: RGB,
  width: number,
  height: number,
  bgTolerance: number,
): void {
  const total = width * height;
  const tolSq = (bgTolerance * 1.4) * (bgTolerance * 1.4);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryDrain = (idx: number) => {
    if (quantBgMask[idx]) return;
    const off = idx * 4;
    if (
      rgba[off + 3] < 64 ||
      colorDistSq(rgba[off], rgba[off + 1], rgba[off + 2], bgColor.r, bgColor.g, bgColor.b) <= tolSq
    ) {
      quantBgMask[idx] = 1;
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

  // Peel 1px bright AA halo bordering newly drained leg-gap pockets
  const bgLum = luminance(bgColor.r, bgColor.g, bgColor.b);
  const haloTolSq = (bgTolerance * 1.85) * (bgTolerance * 1.85);
  const toPeel: number[] = [];
  for (let i = 0; i < tail; i++) {
    const cur = queue[i];
    const x = cur % width;
    const y = (cur - x) / width;
    const neighbors = [
      x > 0 ? cur - 1 : -1,
      x + 1 < width ? cur + 1 : -1,
      y > 0 ? cur - width : -1,
      y + 1 < height ? cur + width : -1,
    ];
    for (let n = 0; n < 4; n++) {
      const ni = neighbors[n];
      if (ni < 0 || quantBgMask[ni]) continue;
      const off = ni * 4;
      const lum = luminance(rgba[off], rgba[off + 1], rgba[off + 2]);
      if (
        Math.abs(bgLum - lum) < 96 &&
        colorDistSq(rgba[off], rgba[off + 1], rgba[off + 2], bgColor.r, bgColor.g, bgColor.b) <=
          haloTolSq
      ) {
        toPeel.push(ni);
      }
    }
  }
  for (let i = 0; i < toPeel.length; i++) {
    quantBgMask[toPeel[i]] = 1;
  }
}

/**
 * Exact boundary edge-loop extractor on a binary pixel grid (Potrace-style).
 */
function extractBinaryContours(
  mask: Uint8Array,
  width: number,
  height: number,
): Point[][] {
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
        if (pts.length >= 3) {
          loops.push(pts);
        }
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

/**
 * Rounds pixel staircases & blunt 4-6px pixel end-caps (tail tips, snouts, paw pads)
 * while preserving genuine sharp acute tips (like pointed cat ears < 72°).
 */
function smoothStaircasePolygon(pts: Point[], passes = 3): Point[] {
  if (pts.length < 4) return pts;
  let current = pts;
  const sharpCos = Math.cos((72 * Math.PI) / 180);

  for (let pass = 0; pass < passes; pass++) {
    const next: Point[] = new Array(current.length);
    const n = current.length;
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

      // Protect genuine acute tips (cat ear tips) formed by non-trivial flanks
      if (d1 >= 3.2 && d2 >= 3.2) {
        const cosA = clamp((v1x * v2x + v1y * v2y) / (d1 * d2), -1, 1);
        if (cosA > sharpCos) {
          next[i] = cur;
          continue;
        }
      }

      // Smooth pixel staircases AND short 4-6.5px end-caps (tail tips, paws, snouts)
      if (d1 <= 6.5 || d2 <= 6.5) {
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
  if (lenSq < 1e-9) {
    return (p.x - a.x) * (p.x - a.x) + (p.y - a.y) * (p.y - a.y);
  }
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
}

function simplifyClosedPolygon(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 4) return pts;
  const epsSq = epsilon * epsilon;

  let idxA = 0;
  let idxB = Math.floor(pts.length / 2);
  let maxDistSq = -1;
  for (let i = 0; i < pts.length; i++) {
    const d =
      (pts[i].x - pts[0].x) * (pts[i].x - pts[0].x) +
      (pts[i].y - pts[0].y) * (pts[i].y - pts[0].y);
    if (d > maxDistSq) {
      maxDistSq = d;
      idxB = i;
    }
  }
  maxDistSq = -1;
  for (let i = 0; i < pts.length; i++) {
    const d =
      (pts[i].x - pts[idxB].x) * (pts[i].x - pts[idxB].x) +
      (pts[i].y - pts[idxB].y) * (pts[i].y - pts[idxB].y);
    if (d > maxDistSq) {
      maxDistSq = d;
      idxA = i;
    }
  }
  if (idxA === idxB) return pts;

  const rdpOpen = (chain: Point[]): Point[] => {
    if (chain.length <= 2) return chain;
    let maxD = -1;
    let split = 0;
    const first = chain[0];
    const last = chain[chain.length - 1];
    for (let i = 1; i < chain.length - 1; i++) {
      const d = perpDistSq(chain[i], first, last);
      if (d > maxD) {
        maxD = d;
        split = i;
      }
    }
    if (maxD > epsSq) {
      const left = rdpOpen(chain.slice(0, split + 1));
      const right = rdpOpen(chain.slice(split));
      return [...left.slice(0, -1), ...right];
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

  const simp1 = rdpOpen(arc1);
  const simp2 = rdpOpen(arc2);
  const merged = [...simp1.slice(0, -1), ...simp2.slice(0, -1)];
  return merged.length >= 3 ? merged : pts.slice(0, 3);
}

/**
 * Converts a simplified closed polygon into an SVG path string with:
 *  - Crisp corners ONLY at genuinely acute tips (< 72°, e.g., pointed cat ears)
 *  - Silky C1-continuous Cubic Bezier ('C') splines along tail tips, snouts, and paws
 */
function polygonToSmoothSvgSubpath(
  pts: Point[],
  offsetX: number,
  offsetY: number,
  cornerAngleDeg = 72,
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

    const cosAngle = clamp((v1x * v2x + v1y * v2y) / (l1 * l2), -1, 1);
    if (cosAngle > cosThreshold) {
      isCorner[i] = 1;
    }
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

  const p0 = pts[0];
  let d = `M${formatNum(p0.x + offsetX)} ${formatNum(p0.y + offsetY)}`;

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = pts[i];
    const b = pts[j];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);

    if ((isCorner[i] && isCorner[j]) || segLen < 0.8) {
      d += `L${formatNum(b.x + offsetX)} ${formatNum(b.y + offsetY)}`;
      continue;
    }

    const handleScale = Math.min(segLen * 0.35, 16);

    const c1x = isCorner[i]
      ? a.x + (b.x - a.x) * 0.24
      : a.x + tx[i] * handleScale;
    const c1y = isCorner[i]
      ? a.y + (b.y - a.y) * 0.24
      : a.y + ty[i] * handleScale;

    const c2x = isCorner[j]
      ? b.x - (b.x - a.x) * 0.24
      : b.x - tx[j] * handleScale;
    const c2y = isCorner[j]
      ? b.y - (b.y - a.y) * 0.24
      : b.y - ty[j] * handleScale;

    d += `C${formatNum(c1x + offsetX)} ${formatNum(c1y + offsetY)} ${formatNum(c2x + offsetX)} ${formatNum(c2y + offsetY)} ${formatNum(b.x + offsetX)} ${formatNum(b.y + offsetY)}`;
  }

  return `${d}Z`;
}

/**
 * Traces a flat-art RGBA buffer into clean multi-layer Cubic Bezier SVG paths.
 */
export function traceRgbaToVector(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: TraceOptions = {},
): TracedVectorFrame {
  const colorCount = clamp(Math.round(options.colorCount ?? 3), 2, 6);
  const bgTolerance = clamp(options.bgTolerance ?? 26, 6, 65);
  const smoothness = clamp(options.smoothness ?? 0.85, 0.35, 2.2);
  const minSpeckleArea = Math.max(2, Math.round(options.minSpeckleArea ?? 6));
  const stripGroundShadow = Boolean(options.stripGroundShadow);
  const padding = Math.max(0, Math.round(options.padding ?? 4));

  const { bgMask, bgColor } = buildExteriorBackgroundMask(rgba, width, height, bgTolerance);

  // 1. Spatially separate pale ground shadow BEFORE color quantization, then drain
  //    any white paper pockets trapped between the cat's legs and the ground shadow!
  const shadow = separateGroundShadow(rgba, bgMask, bgColor, width, height);
  const quantBgMask = new Uint8Array(bgMask);
  if (shadow) {
    for (let i = 0; i < quantBgMask.length; i++) {
      if (shadow.shadowMask[i]) quantBgMask[i] = 1;
    }
    drainShadowAdjacentBackground(
      rgba,
      quantBgMask,
      shadow.shadowMask,
      bgColor,
      width,
      height,
      bgTolerance,
    );
  }

  // 2. Quantize character-only pixels (clean palette with zero shadow contamination)
  const { labels, palette, counts } = quantizeForegroundColors(
    rgba,
    quantBgMask,
    width,
    height,
    colorCount,
  );

  // Identify dominant body color
  let primaryBodyIdx = -1;
  let maxBodyCount = -1;
  for (let c = 0; c < palette.length; c++) {
    if (counts[c] > maxBodyCount) {
      maxBodyCount = counts[c];
      primaryBodyIdx = c;
    }
  }

  const viewWidth = options.targetBox ? options.targetBox.viewWidth : width + padding * 2;
  const viewHeight = options.targetBox ? options.targetBox.viewHeight : height + padding * 2;
  const offsetX = options.targetBox ? options.targetBox.offsetX : padding;
  const offsetY = options.targetBox ? options.targetBox.offsetY : padding;

  const layers: TracedLayer[] = [];
  let totalPaths = 0;

  const isHexColor = (v: string | null | undefined): v is string =>
    typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());

  // Layer 1: Smooth elliptical ground shadow (never jagged, never cuts into feet!)
  if (shadow && !stripGroundShadow) {
    const ellipseD = buildEllipsePath(
      shadow.cx + offsetX,
      shadow.cy + offsetY,
      shadow.rx,
      shadow.ry,
    );
    layers.push({
      id: 'ground-shadow',
      fill: shadow.fillHex,
      d: ellipseD,
      pixelArea: shadow.pixelCount,
      isShadow: true,
      isPrimaryBody: false,
      opacity: 0.55,
    });
    totalPaths += 1;
  }

  const primaryRgb = primaryBodyIdx >= 0 ? palette[primaryBodyIdx] : null;
  const primaryIsDark =
    primaryRgb !== null && luminance(primaryRgb.r, primaryRgb.g, primaryRgb.b) < 130;

  // Build unified solid character mask (with tiny interior pinholes sealed)
  const charMask = new Uint8Array(width * height);
  let charArea = 0;
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] >= 0) {
      charMask[i] = 1;
      charArea++;
    }
  }
  const sealedCharMask = fillTinyInteriorHoles(
    removeTinyComponents(charMask, width, height, minSpeckleArea),
    width,
    height,
    22,
  );

  // Layer 2: Primary body silhouette
  let resolvedPrimaryHex = '#363D52';
  if (primaryBodyIdx >= 0 && primaryRgb) {
    const bodyMask = primaryIsDark
      ? sealedCharMask
      : fillTinyInteriorHoles(
          removeTinyComponents(
            Uint8Array.from(labels, (l) => (l === primaryBodyIdx ? 1 : 0)),
            width,
            height,
            minSpeckleArea,
          ),
          width,
          height,
          16,
        );

    const contours = extractBinaryContours(bodyMask, width, height);
    const subpaths: string[] = [];
    for (const rawLoop of contours) {
      if (Math.abs(polygonArea(rawLoop)) < minSpeckleArea * 0.4) continue;
      const smoothed = smoothStaircasePolygon(rawLoop, smoothness >= 0.65 ? 3 : 2);
      const simplified = simplifyClosedPolygon(smoothed, smoothness);
      if (simplified.length < 3) continue;
      const sp = polygonToSmoothSvgSubpath(simplified, offsetX, offsetY, 72);
      if (sp) subpaths.push(sp);
    }

    if (subpaths.length > 0) {
      const rawHex = rgbToHex(primaryRgb.r, primaryRgb.g, primaryRgb.b);
      resolvedPrimaryHex = isHexColor(options.recolorPrimary)
        ? options.recolorPrimary.trim().toUpperCase()
        : rawHex;

      layers.push({
        id: 'primary-body',
        fill: resolvedPrimaryHex,
        d: subpaths.join(' '),
        pixelArea: charArea,
        isShadow: false,
        isPrimaryBody: true,
        opacity: 1,
      });
      totalPaths += subpaths.length;
    }
  }

  // Layer 3: Non-primary quantized detail layers (e.g. white chest bib, belly, highlights)
  // Skip dark-tone clusters here when primary is dark because our dedicated high-res
  // interior dark crease extractor handles them with crisp 1.5px fidelity!
  const detailIndices = palette
    .map((_, idx) => idx)
    .filter((idx) => idx !== primaryBodyIdx && counts[idx] >= minSpeckleArea)
    .sort((a, b) => counts[b] - counts[a]);

  for (let dPos = 0; dPos < detailIndices.length; dPos++) {
    const colorIdx = detailIndices[dPos];
    const rgb = palette[colorIdx];
    const lum = luminance(rgb.r, rgb.g, rgb.b);

    // If primary is dark and this cluster is merely a slightly darker coat shade,
    // defer to extractInteriorDarkCreases so we don't duplicate noisy dark blobs
    if (primaryIsDark && primaryRgb && lum < luminance(primaryRgb.r, primaryRgb.g, primaryRgb.b) + 8) {
      continue;
    }

    // If a ground shadow was already separated as a clean ellipse, skip residual
    // shadow-tinted wedges (e.g. shadow trapped inside a curled tail on Belly Rub)
    // that match the shadow color and sit low in the bottom half of the sprite.
    if (shadow && primaryIsDark) {
      const shRgb = hexToRgb(shadow.fillHex);
      if (colorDistSq(rgb.r, rgb.g, rgb.b, shRgb.r, shRgb.g, shRgb.b) < 28 * 28) {
        let sumY = 0;
        let cnt = 0;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (labels[y * width + x] === colorIdx) {
              sumY += y;
              cnt++;
            }
          }
        }
        if (cnt > 0 && sumY / cnt >= height * 0.58) {
          continue;
        }
      }
    }

    const rawDetailMask = new Uint8Array(width * height);
    let area = 0;
    for (let i = 0; i < labels.length; i++) {
      if (labels[i] === colorIdx) {
        rawDetailMask[i] = 1;
        area++;
      }
    }
    if (area < minSpeckleArea) continue;

    // Strip pale outer anti-aliasing fringe specks along the coat silhouette
    const isLightDetail = primaryIsDark && lum > 112;
    let cleanMask = removeTinyComponents(rawDetailMask, width, height, minSpeckleArea);
    if (isLightDetail) {
      cleanMask = stripOuterFringeSpecks(cleanMask, sealedCharMask, width, height, 55);
    }

    const contours = extractBinaryContours(cleanMask, width, height);
    if (contours.length === 0) continue;

    const subpaths: string[] = [];
    for (const rawLoop of contours) {
      if (Math.abs(polygonArea(rawLoop)) < minSpeckleArea * 0.45) continue;
      const smoothed = smoothStaircasePolygon(rawLoop, smoothness >= 0.7 ? 2 : 1);
      const simplified = simplifyClosedPolygon(smoothed, smoothness);
      if (simplified.length < 3) continue;
      const sp = polygonToSmoothSvgSubpath(simplified, offsetX, offsetY, 72);
      if (sp) subpaths.push(sp);
    }

    if (subpaths.length === 0) continue;

    layers.push({
      id: `detail-layer-${dPos + 1}`,
      fill: rgbToHex(rgb.r, rgb.g, rgb.b),
      d: subpaths.join(' '),
      pixelArea: area,
      isShadow: false,
      isPrimaryBody: false,
      opacity: 1,
    });
    totalPaths += subpaths.length;
  }

  // Layer 4: Dedicated interior dark depth creases (back-thigh overlap line, shoulder
  // fold, far ear, far-leg shading, eye dots)
  if (primaryIsDark && primaryRgb) {
    const creases = extractInteriorDarkCreases(rgba, sealedCharMask, primaryRgb, width, height);
    if (creases.area >= 3) {
      const contours = extractBinaryContours(creases.mask, width, height);
      const subpaths: string[] = [];
      for (const rawLoop of contours) {
        if (Math.abs(polygonArea(rawLoop)) < 1.2) continue;
        const smoothed = smoothStaircasePolygon(rawLoop, 2);
        const simplified = simplifyClosedPolygon(smoothed, Math.min(smoothness * 0.65, 0.55));
        if (simplified.length < 3) continue;
        const sp = polygonToSmoothSvgSubpath(simplified, offsetX, offsetY, 72);
        if (sp) subpaths.push(sp);
      }

      if (subpaths.length > 0) {
        const creaseFill = isHexColor(options.recolorPrimary)
          ? darkenHex(resolvedPrimaryHex, 0.36)
          : rgbToHex(creases.avgRgb.r, creases.avgRgb.g, creases.avgRgb.b);

        layers.push({
          id: 'interior-depth-creases',
          fill: creaseFill,
          d: subpaths.join(' '),
          pixelArea: creases.area,
          isShadow: false,
          isPrimaryBody: false,
          opacity: 0.92,
        });
        totalPaths += subpaths.length;
      }
    }
  }

  const viewBox = `0 0 ${formatNum(viewWidth)} ${formatNum(viewHeight)}`;
  const layerMarkup = layers
    .map((layer) => {
      const op = layer.opacity ?? (layer.isShadow ? 0.55 : 1);
      const opAttr = op < 0.999 ? ` opacity="${formatNum(op)}"` : '';
      return `  <path id="${layer.id}" d="${layer.d}" fill="${layer.fill}" fill-rule="evenodd"${opAttr}/>`;
    })
    .join('\n');

  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none">\n${layerMarkup}\n</svg>`;

  return {
    width: viewWidth,
    height: viewHeight,
    viewBox,
    palette: layers.map((l) => l.fill),
    layers,
    pathCount: totalPaths,
    svgMarkup,
    byteSize: svgMarkup.length,
  };
}
