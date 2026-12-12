/**
 * Bakes all 6 new 30fps seamless loopable reaction & dance animations for Eyeless Cat:
 *
 *   From Nano Banana 3 sprite sheets (5-row grids, stabilized & re-rigged with silky tails):
 *     1. crying.json        (`cat-crying`,        30f @ 30fps, palette.prop = #5CA9E6 tears)
 *     2. annoyed.json       (`cat-annoyed`,       30f @ 30fps, palette.prop = #E05245 anger spark)
 *     3. laughing.json      (`cat-laughing`,      30f @ 30fps, palette.prop = #F59E0B laugh ticks)
 *     4. confusedMeow.json  (`cat-confused-meow`, 30f @ 30fps, palette.prop = #C8704B floating ?)
 *
 *   Pure-vector 30fps harmonic rigs matching exact Loader Cat reference proportions (zero jitter!):
 *     5. happyHappy.json    (`cat-happy-happy`,   30f @ 30fps, bouncy elastic Happy Happy hops)
 *     6. nyaDance.json      (`cat-nya-dance`,     30f @ 30fps, cute alternating Nya paw-bop dance)
 *
 * Updates `src/data/mascotSets/heroManifest.json` preserving all existing baked clips.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bakeCelCellToVectorFrame,
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedVectorFrame,
} from '../src/engine/animationSetBaker';
import { EXACT_IDLE_LOADER_FRAME0 } from '../src/engine/loaderCatFrame0';
import {
  attachSilkyTailOnly,
  buildTravelingWaveSpine,
  expandSpineToRing,
  normalizeWinding,
  parsePathToRings,
  ringsToSvgPath,
  stripRasterTailOpening,
  unionTwoSimplePolygons,
  type StripRasterTailOptions,
  type TailWaveConfig,
  type Vec2,
} from './lib/silkyTailEngine';
import { getRingBBox } from './lib/bodyConnectionRepair';

const ROOT = process.cwd();
const SETS_DIR = path.join(ROOT, 'src', 'data', 'mascotSets');
const IMG_DIR = path.join(ROOT, 'src', 'assets', 'images');
const HERO_MANIFEST_PATH = path.join(SETS_DIR, 'heroManifest.json');

const r1 = (n: number): number => Math.round(n * 10) / 10;

function pathBBox(d: string | undefined) {
  if (!d) return null;
  const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!isFinite(minX)) return null;
  return {
    minX,
    maxX,
    minY,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function bandXStats(d: string | undefined, yMin: number, yMax: number, xMinFilter = -Infinity) {
  if (!d) return null;
  const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    if (y >= yMin && y <= yMax && x >= xMinFilter) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!isFinite(minX)) return null;
  return { minX, maxX, cx: (minX + maxX) / 2, maxY };
}

function transformSvgPath(
  d: string | undefined,
  fn: (x: number, y: number) => [number, number],
): string | undefined {
  if (!d) return d;
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  let cmd = '';
  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[A-Za-z]$/.test(tok)) {
      cmd = tok;
      out.push(cmd);
      i++;
      continue;
    }
    if (cmd === 'A' || cmd === 'a') {
      // SVG arc: rx ry xAxisRotation largeArcFlag sweepFlag x y
      if (i + 6 < tokens.length) {
        const rx = Number(tokens[i++]);
        const ry = Number(tokens[i++]);
        const rot = Number(tokens[i++]);
        const largeArc = Number(tokens[i++]);
        const sweep = Number(tokens[i++]);
        const x = Number(tokens[i++]);
        const y = Number(tokens[i++]);
        const [nx, ny] = fn(x, y);
        out.push(`${r1(rx)} ${r1(ry)} ${rot} ${largeArc} ${sweep} ${r1(nx)} ${r1(ny)}`);
        continue;
      }
    }
    if (cmd === 'H') {
      const [nx] = fn(Number(tok), 0);
      out.push(String(r1(nx)));
      i++;
    } else if (cmd === 'V') {
      const [, ny] = fn(0, Number(tok));
      out.push(String(r1(ny)));
      i++;
    } else if (i + 1 < tokens.length && !/^[A-Za-z]$/.test(tokens[i + 1])) {
      const [nx, ny] = fn(Number(tok), Number(tokens[i + 1]));
      out.push(`${r1(nx)} ${r1(ny)}`);
      i += 2;
    } else {
      out.push(tok);
      i++;
    }
  }
  return out
    .join(' ')
    .replace(/([MLQCAZ])\s+/g, '$1')
    .replace(/\s+Z/g, 'Z')
    .replace(/\s+M/g, ' M');
}

function shiftScaleFrame(
  frame: BakedVectorFrame,
  cx: number,
  cy: number,
  scaleX: number,
  dx: number,
  dy: number,
  scaleY = scaleX,
  rotateDeg = 0,
  skewXDeg = 0,
): BakedVectorFrame {
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const skewTan = Math.tan((skewXDeg * Math.PI) / 180);
  const fn = (x: number, y: number): [number, number] => {
    const lx0 = (x - cx) * scaleX;
    const ly = (y - cy) * scaleY;
    // Pivot skew at bottom anchor (cy) so paws stay planted while upper torso sways
    const lx = lx0 + ly * skewTan;
    const rx = lx * cos - ly * sin;
    const ry = lx * sin + ly * cos;
    return [cx + rx + dx, cy + ry + dy];
  };
  return {
    ...frame,
    ink: transformSvgPath(frame.ink, fn) ?? frame.ink,
    coat: transformSvgPath(frame.coat, fn) ?? frame.coat,
    belly: transformSvgPath(frame.belly, fn),
    ear: transformSvgPath(frame.ear, fn),
    prop: transformSvgPath(frame.prop, fn),
    sh: frame.sh
      ? [
          r1(cx + (frame.sh[0] - cx) * scaleX + dx),
          r1(cy + (frame.sh[1] - cy) * scaleY + dy),
          r1(frame.sh[2] * scaleX),
          r1(frame.sh[3] * scaleY),
        ]
      : undefined,
  };
}

function mirrorFrameHorizontal(frame: BakedVectorFrame, centerX = 120): BakedVectorFrame {
  const mirror = (x: number, y: number): [number, number] => [2 * centerX - x, y];
  return {
    ...frame,
    ink: transformSvgPath(frame.ink, mirror) ?? frame.ink,
    coat: transformSvgPath(frame.coat, mirror) ?? frame.coat,
    belly: transformSvgPath(frame.belly, mirror),
    ear: transformSvgPath(frame.ear, mirror),
    prop: transformSvgPath(frame.prop, mirror),
    sh: frame.sh ? [r1(2 * centerX - frame.sh[0]), frame.sh[1], frame.sh[2], frame.sh[3]] : undefined,
  };
}

function getImageDimensions(imagePath: string): { width: number; height: number } {
  const out = execFileSync('identify', ['-format', '%w %h', imagePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = out.split(/\s+/);
  return { width: Number(wStr), height: Number(hStr) };
}

function detectSheetRowBands(
  imagePath: string,
  expectedRows: number,
): Array<{ y0: number; y1: number }> {
  const { width: W, height: H } = getImageDimensions(imagePath);
  const raw = execFileSync('convert', [imagePath, '-alpha', 'on', '-depth', '8', 'rgba:-'], {
    maxBuffer: 28 * 1024 * 1024,
  });
  const rgba = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength);
  const rowActive = new Uint8Array(H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (rgba[i] < 230 || rgba[i + 1] < 230 || rgba[i + 2] < 230) {
        rowActive[y] = 1;
        break;
      }
    }
  }
  const bands: Array<{ y0: number; y1: number }> = [];
  let rs = -1;
  for (let y = 0; y < H; y++) {
    if (rowActive[y] && rs < 0) rs = y;
    else if (!rowActive[y] && rs >= 0) {
      if (y - rs > 25) bands.push({ y0: Math.max(0, rs - 4), y1: Math.min(H, y + 4) });
      rs = -1;
    }
  }
  if (rs >= 0 && H - rs > 25) {
    bands.push({ y0: Math.max(0, rs - 4), y1: H });
  }
  if (bands.length === expectedRows) return bands;

  const rowH = H / expectedRows;
  return Array.from({ length: expectedRows }, (_, r) => ({
    y0: Math.round(r * rowH),
    y1: Math.round((r + 1) * rowH),
  }));
}

function decodeCellTo240Canvas(
  imagePath: string,
  crop: { x: number; y: number; width: number; height: number },
  canvasW = 240,
  canvasH = 180,
  overrideFitScale?: number,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const fit =
    overrideFitScale ?? Math.min((canvasW * 0.84) / crop.width, (canvasH * 0.86) / crop.height);
  const rw = Math.max(24, Math.round(crop.width * fit));
  const rh = Math.max(24, Math.round(crop.height * fit));
  const raw = execFileSync(
    'convert',
    [
      imagePath,
      '-crop',
      `${crop.width}x${crop.height}+${crop.x}+${crop.y}`,
      '+repage',
      '-filter',
      'Catrom',
      '-resize',
      `${rw}x${rh}`,
      '-background',
      'white',
      '-gravity',
      'center',
      '-extent',
      `${canvasW}x${canvasH}`,
      '-alpha',
      'on',
      '-depth',
      '8',
      'rgba:-',
    ],
    { maxBuffer: 12 * 1024 * 1024 },
  );
  return {
    width: canvasW,
    height: canvasH,
    rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
  };
}

/**
 * Strips any small eye marks or tiny dark facial ink speckles inside a normalized head region
 * so baked vector frames match our crisp Eyeless Cat aesthetic seamlessly.
 */
function eraseEnclosedFaceMarks(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  inHeadZone: (relX: number, relY: number) => boolean,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const total = width * height;
  let fgMinX = width;
  let fgMaxX = 0;
  let fgMinY = height;
  let fgMaxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
      if (lum < 215) {
        if (x < fgMinX) fgMinX = x;
        if (x > fgMaxX) fgMaxX = x;
        if (y < fgMinY) fgMinY = y;
        if (y > fgMaxY) fgMaxY = y;
      }
    }
  }
  const spanX = Math.max(1, fgMaxX - fgMinX);
  const spanY = Math.max(1, fgMaxY - fgMinY);

  const isDarkInk = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const off = i * 4;
    const r = out[off];
    const g = out[off + 1];
    const b = out[off + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (lum < 56 && sat < 34) isDarkInk[i] = 1;
  }

  const vis = new Uint8Array(total);
  const q = new Int32Array(total);
  for (let i = 0; i < total; i++) {
    if (!isDarkInk[i] || vis[i]) continue;
    let head = 0;
    let tail = 0;
    vis[i] = 1;
    q[tail++] = i;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    while (head < tail) {
      const c = q[head++];
      const x = c % width;
      const y = (c - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && isDarkInk[c - 1] && !vis[c - 1]) {
        vis[c - 1] = 1;
        q[tail++] = c - 1;
      }
      if (x + 1 < width && isDarkInk[c + 1] && !vis[c + 1]) {
        vis[c + 1] = 1;
        q[tail++] = c + 1;
      }
      if (y > 0 && isDarkInk[c - width] && !vis[c - width]) {
        vis[c - width] = 1;
        q[tail++] = c - width;
      }
      if (y + 1 < height && isDarkInk[c + width] && !vis[c + width]) {
        vis[c + width] = 1;
        q[tail++] = c + width;
      }
    }

    if (tail > 110 || tail < 2) continue;
    const relX = ((minX + maxX) * 0.5 - fgMinX) / spanX;
    const relY = ((minY + maxY) * 0.5 - fgMinY) / spanY;
    if (!inHeadZone(relX, relY)) continue;

    const coatR: number[] = [];
    const coatG: number[] = [];
    const coatB: number[] = [];
    let touchesWhite = false;
    for (let y = Math.max(0, minY - 2); y <= Math.min(height - 1, maxY + 2); y++) {
      for (let x = Math.max(0, minX - 2); x <= Math.min(width - 1, maxX + 2); x++) {
        const idx = y * width + x;
        if (isDarkInk[idx]) continue;
        const off = idx * 4;
        const r = out[off];
        const g = out[off + 1];
        const b = out[off + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 155) {
          touchesWhite = true;
          break;
        }
        if (lum >= 58 && lum <= 118) {
          coatR.push(r);
          coatG.push(g);
          coatB.push(b);
        }
      }
      if (touchesWhite) break;
    }
    if (touchesWhite || coatR.length < 5) continue;
    coatR.sort((a, b) => a - b);
    coatG.sort((a, b) => a - b);
    coatB.sort((a, b) => a - b);
    const mid = Math.floor(coatR.length / 2);
    const fillR = coatR[mid];
    const fillG = coatG[mid];
    const fillB = coatB[mid];
    for (let y = Math.max(0, minY - 1); y <= Math.min(height - 1, maxY + 1); y++) {
      for (let x = Math.max(0, minX - 1); x <= Math.min(width - 1, maxX + 1); x++) {
        const off = (y * width + x) * 4;
        const lum = 0.299 * out[off] + 0.587 * out[off + 1] + 0.114 * out[off + 2];
        if (lum < 64) {
          out[off] = fillR;
          out[off + 1] = fillG;
          out[off + 2] = fillB;
        }
      }
    }
  }
  return out;
}

/** Smooths a cyclic array of offsets via circular [0.2, 0.6, 0.2] Gaussian kernel (zero loop jitter). */
function smoothCyclicValues(vals: number[], passes = 2): number[] {
  let cur = vals.slice();
  const n = cur.length;
  if (n < 3) return cur;
  for (let p = 0; p < passes; p++) {
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const a = cur[(i - 1 + n) % n];
      const b = cur[i];
      const c = cur[(i + 1) % n];
      next[i] = a * 0.22 + b * 0.56 + c * 0.22;
    }
    cur = next;
  }
  return cur;
}

function bakeSheetGridCells(
  imagePath: string,
  cellIndices: number[],
  opts: {
    rows: number;
    cols: number;
    colWindows?: Array<[number, number]>;
    topTrimRatio?: number;
    bottomTrimRatio?: number;
    targetScaleH?: number;
    scaleMultiplier?: number;
    eraseFaceMarks?: boolean;
    omitEar?: boolean;
    extractProp?: boolean;
    uniformScale?: boolean;
    preCleanRgba?: (rgba: Uint8ClampedArray, width: number, height: number) => void;
    stripTail?: (frameIdx: number) => StripRasterTailOptions | null;
  },
): { frames: BakedVectorFrame[]; width: number; height: number; bytes: number } {
  const stat = fs.statSync(imagePath);
  const fullDims = getImageDimensions(imagePath);
  const rowBands = detectSheetRowBands(imagePath, opts.rows);
  const colW = fullDims.width / opts.cols;
  const maxH = opts.targetScaleH ?? 98;
  const maxBandH = Math.max(
    ...rowBands.map((b) =>
      Math.max(
        24,
        Math.round((b.y1 - b.y0) * (1 - (opts.topTrimRatio ?? 0) - (opts.bottomTrimRatio ?? 0))),
      ),
    ),
  );
  const maxWinW = opts.colWindows
    ? Math.max(...opts.colWindows.map(([a, b]) => b - a))
    : Math.round(colW * 0.94);
  const uniformFit = opts.uniformScale
    ? Math.min((240 * 0.84) / maxWinW, (180 * 0.86) / maxBandH)
    : undefined;

  const frames: BakedVectorFrame[] = cellIndices.map((cellIdx, i) => {
    const r = Math.floor(cellIdx / opts.cols);
    const c = cellIdx % opts.cols;
    const band = rowBands[r] ?? {
      y0: Math.round(r * (fullDims.height / opts.rows)),
      y1: Math.round((r + 1) * (fullDims.height / opts.rows)),
    };
    const [wx0, wx1] = opts.colWindows
      ? opts.colWindows[c]
      : [Math.round(c * colW + colW * 0.03), Math.round((c + 1) * colW - colW * 0.03)];
    const bandH = band.y1 - band.y0;
    const cropY = Math.round(band.y0 + bandH * (opts.topTrimRatio ?? 0));
    const cropH = Math.max(
      24,
      Math.round(bandH * (1 - (opts.topTrimRatio ?? 0) - (opts.bottomTrimRatio ?? 0))),
    );

    const decoded = decodeCellTo240Canvas(
      imagePath,
      {
        x: Math.max(0, wx0),
        y: Math.max(0, cropY),
        width: Math.max(24, Math.min(fullDims.width - wx0, wx1 - wx0)),
        height: Math.min(fullDims.height - cropY, cropH),
      },
      240,
      180,
      uniformFit,
    );

    if (opts.preCleanRgba) {
      opts.preCleanRgba(decoded.rgba, decoded.width, decoded.height);
    }

    const cleanFace = opts.eraseFaceMarks
      ? eraseEnclosedFaceMarks(
          decoded.rgba,
          decoded.width,
          decoded.height,
          (rx, ry) => rx >= 0.14 && rx <= 0.86 && ry >= 0.12 && ry <= 0.56,
        )
      : decoded.rgba;

    const stripCfg = opts.stripTail ? opts.stripTail(i) : null;
    const cleanRgba = stripCfg
      ? stripRasterTailOpening(cleanFace, decoded.width, decoded.height, stripCfg)
      : cleanFace;

    const raw = bakeCelCellToVectorFrame(cleanRgba, decoded.width, decoded.height, {
      frameNumber: i + 1,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.88,
      floorBaselineY: 136,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: opts.scaleMultiplier ?? 0.96,
      anchorMode: 'cell-center',
      extractProp: Boolean(opts.extractProp),
    });

    // Keep only main silhouette ink contour (area >= 400 drops all detached comic ticks/sparks/motion strokes)
    // and clean coat/belly shapes (area >= 18 drops all micro-specks).
    const cleanInk = parsePathToRings(raw.ink, 4)
      .filter((ring) => getRingBBox(ring).area >= 400)
      .sort((a, b) => getRingBBox(b).area - getRingBBox(a).area)
      .slice(0, 1);
    const cleanCoat = parsePathToRings(raw.coat, 4).filter((ring) => getRingBBox(ring).area >= 18);
    const cleanBelly = parsePathToRings(raw.belly, 4).filter((ring) => getRingBBox(ring).area >= 18);
    const sanitized: BakedVectorFrame = {
      ...raw,
      ink: cleanInk.length > 0 ? ringsToSvgPath(cleanInk, 0.22) : raw.ink,
      coat: cleanCoat.length > 0 ? ringsToSvgPath(cleanCoat, 0.22) : raw.coat,
      belly: cleanBelly.length > 0 ? ringsToSvgPath(cleanBelly, 0.22) : raw.belly,
      ear: opts.omitEar ? undefined : raw.ear,
    };

    const ib = pathBBox(sanitized.ink);
    if (!ib) return sanitized;
    let s = 1;
    if (ib.w > 142) s = Math.min(s, 142 / ib.w);
    if (ib.h > maxH) s = Math.min(s, maxH / ib.h);
    const scaledMaxY = ib.cy + (ib.maxY - ib.cy) * s;
    return shiftScaleFrame(sanitized, ib.cx, ib.cy, s, 114 - ib.cx, 136 - scaledMaxY);
  });

  return { frames, width: fullDims.width, height: fullDims.height, bytes: stat.size };
}

/** Helper to attach smoothed silky tail + cyclic X stabilization across all 30 frames. */
function finalizeSheetFramesWithTail(
  rawFrames: BakedVectorFrame[],
  opts: {
    baseCenters?: number[];
    anchorX?: number;
    shRx?: number;
    tailConfig: (hipRightX: number, i: number) => TailWaveConfig;
    extraProp?: (frame: BakedVectorFrame, i: number, phase: number) => string | undefined;
    keepOrigProp?: boolean;
  },
): BakedVectorFrame[] {
  const anchorX = opts.anchorX ?? 116;
  const rawCenters = rawFrames.map((f, i) => {
    if (opts.baseCenters?.[i] !== undefined) return opts.baseCenters[i];
    const lowerBand = bandXStats(f.ink, 108, 136);
    const ib = pathBBox(f.ink);
    return lowerBand ? lowerBand.cx : ib ? ib.cx : anchorX;
  });
  const smoothedHipTargets = smoothCyclicValues(rawCenters, 3);
  const n = rawFrames.length;

  // Pre-compute anchored frames + smoothed hip attachment X so tail root never jitters!
  const centeredFrames = rawFrames.map((f, i) => {
    const curCx = rawCenters[i];
    const smoothOffset = (smoothedHipTargets[i] - curCx) * 0.25;
    const dx = anchorX - curCx + smoothOffset;
    const ib = pathBBox(f.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(f, ib?.cx ?? 120, ib?.cy ?? 95, 1, dx, dy);
  });

  const rawHipXs = centeredFrames.map((centered) => {
    const hipBand = bandXStats(centered.ink, 110, 134);
    const cb = pathBBox(centered.ink);
    return hipBand ? hipBand.maxX - 6.0 : cb ? cb.maxX - 8 : 142;
  });
  const smoothHipXs = smoothCyclicValues(rawHipXs, 3);

  return centeredFrames.map((centered, i) => {
    const hipRightX = smoothHipXs[i];
    const phase = (i / n) * Math.PI * 2;
    const cfg = opts.tailConfig(hipRightX, i);
    const spine = buildTravelingWaveSpine(cfg, phase, 30);
    const tailed = attachSilkyTailOnly(centered, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    const rb = pathBBox(tailed.ink);
    const lockDy = rb ? 136 - rb.maxY : 0;
    const locked =
      Math.abs(lockDy) > 0.05 ? shiftScaleFrame(tailed, 120, 95, 1, 0, lockDy) : tailed;

    const genProp = opts.extraProp ? opts.extraProp(locked, i, phase) : undefined;
    const mergedProp =
      opts.keepOrigProp && locked.prop && genProp
        ? `${locked.prop} ${genProp}`
        : genProp ?? (opts.keepOrigProp ? locked.prop : undefined);

    return {
      ...locked,
      prop: mergedProp,
      n: i + 1,
      sh: [r1(anchorX + 2), 137.4, opts.shRx ?? 42, 5.2] as [number, number, number, number],
    };
  });
}

function makeTeardropProp(cx: number, topY: number, scale: number): string {
  const s = 4.2 * scale;
  return `M${r1(cx)} ${r1(topY)} C${r1(cx + s * 0.9)} ${r1(topY + s * 1.1)} ${r1(cx + s)} ${r1(topY + s * 1.9)} ${r1(cx)} ${r1(topY + s * 2.15)} C${r1(cx - s)} ${r1(topY + s * 1.9)} ${r1(cx - s * 0.9)} ${r1(topY + s * 1.1)} ${r1(cx)} ${r1(topY)}Z`;
}

function makeEighthNoteProp(x: number, y: number, scale = 1): string {
  const rx = 3.3 * scale;
  const ry = 2.4 * scale;
  const stemH = 9.5 * scale;
  const head = `M${r1(x - rx)} ${r1(y)} A${r1(rx)} ${r1(ry)} -18 1 0 ${r1(x + rx)} ${r1(y)} A${r1(rx)} ${r1(ry)} -18 1 0 ${r1(x - rx)} ${r1(y)}Z`;
  const stem = `M${r1(x + rx - 1.2 * scale)} ${r1(y)} L${r1(x + rx - 1.2 * scale)} ${r1(y - stemH)} L${r1(x + rx + 3.6 * scale)} ${r1(y - stemH + 2.4 * scale)} L${r1(x + rx + 3.6 * scale)} ${r1(y - stemH + 4.4 * scale)} L${r1(x + rx + 0.4 * scale)} ${r1(y - stemH + 2.4 * scale)} L${r1(x + rx + 0.4 * scale)} ${r1(y)}Z`;
  return `${head} ${stem}`;
}

function makeSparkleProp(x: number, y: number, size: number): string {
  const r = size;
  const m = size * 0.28;
  return `M${r1(x)} ${r1(y - r)} Q${r1(x + m)} ${r1(y - m)} ${r1(x + r)} ${r1(y)} Q${r1(x + m)} ${r1(y + m)} ${r1(x)} ${r1(y + r)} Q${r1(x - m)} ${r1(y + m)} ${r1(x - r)} ${r1(y)} Q${r1(x - m)} ${r1(y - m)} ${r1(x)} ${r1(y - r)}Z`;
}

// ---------------------------------------------------------------------------
// 1. Crying (crying.json — 30f @ 30fps, pale sky-blue falling teardrops)
// ---------------------------------------------------------------------------
function rebuildCrying(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'crying_sad_30f_sheet_1797015214049.jpg');
  // 5x8 = 40 cells; smooth sob cycle starting upright -> paws covering face -> gentle sob tremble -> return
  const order = [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    22, 23, 24, 25, 26, 27, 12, 7, 5, 3,
  ];

  const baked = bakeSheetGridCells(sheetPath, order, {
    rows: 5,
    cols: 8,
    colWindows: [
      [12, 178],
      [184, 350],
      [356, 522],
      [528, 694],
      [700, 866],
      [872, 1038],
      [1044, 1210],
      [1216, 1375],
    ],
    eraseFaceMarks: true,
    extractProp: true,
    targetScaleH: 98,
    stripTail: () => ({
      openRadiusPx: 8.6,
      inkRimPx: 2.4,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.72 && y > b.minY + h * 0.15;
      },
    }),
  });

  const frames = finalizeSheetFramesWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    keepOrigProp: false,
    tailConfig: (hipRightX, i) => {
      // Gentle shuddering drooped tail wave
      const tremor = Math.sin((i / 30) * Math.PI * 6) * 2.5;
      return {
        root: { x: hipRightX, y: 125 },
        side: 1,
        length: 52,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.4,
        inkBorder: 1.9,
        baseAngleDeg: -20 + tremor * 0.4,
        midCurlDeg: 38,
        tipCurlDeg: 34,
        waveAmpBaseDeg: 5,
        waveAmpMidDeg: 10,
        waveAmpTipDeg: 16,
        phaseLagRad: 2.3,
        maxY: 134.5,
        minY: 50,
      };
    },
    extraProp: (f, i, phase) => {
      const ib = pathBBox(f.ink);
      const topY = (ib?.minY ?? 42) + 22;
      const cx = (ib?.minX ?? 78) + 34;
      // Dual cyclic teardrops sliding smoothly down from cheeks to floor
      const dropA = (i / 30) % 1;
      const dropB = ((i + 15) / 30) % 1;
      const yA = topY + dropA * 46;
      const yB = topY + dropB * 46;
      const sA = Math.sin(dropA * Math.PI) * 1.15 + 0.35;
      const sB = Math.sin(dropB * Math.PI) * 1.15 + 0.35;
      const sway = Math.sin(phase) * 1.2;
      return `${makeTeardropProp(cx - 12 + sway, yA, sA)} ${makeTeardropProp(cx + 10 - sway, yB, sB)}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-crying',
    setId: 'eyeless-cat-reactions',
    name: 'Crying Sad Sob',
    role: 'loop',
    subtitle: '30f @ 30fps smooth trembling sob cycle with drooped ears & falling comic teardrops',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 29],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#5CA9E6' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 5,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'crying.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved crying.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// Articulated Pure-Vector Eyeless Loader Cat Rig Helpers
// (Guarantees 0 raster holes, 1 seamless outer ink contour, floor lock at y=136)
// ---------------------------------------------------------------------------
const LOADER_FLOOR_Y = 136;
const LOADER_BODY_CX = 123;
const LOADER_Y_SHIFT = -6.9; // aligns EXACT_IDLE_LOADER_FRAME0 paws from 142.9 -> 136.0

function shiftRingY(ring: Vec2[], dy: number): Vec2[] {
  return ring.map((p) => ({ x: p.x, y: p.y + dy }));
}

const LOADER_INK_PARTS = parsePathToRings(EXACT_IDLE_LOADER_FRAME0.ink, 8).map((r) =>
  shiftRingY(r, LOADER_Y_SHIFT),
);
const LOADER_COAT_PARTS = parsePathToRings(EXACT_IDLE_LOADER_FRAME0.coat, 8).map((r) =>
  shiftRingY(r, LOADER_Y_SHIFT),
);
const LOADER_BELLY_PARTS = parsePathToRings(EXACT_IDLE_LOADER_FRAME0.belly, 8).map((r) =>
  shiftRingY(r, LOADER_Y_SHIFT),
);

const RIG_BACK_EAR = LOADER_INK_PARTS[0] ?? [];
const RIG_FRONT_EAR = LOADER_INK_PARTS[1] ?? [];
const RIG_HAUNCH = LOADER_INK_PARTS[2] ?? [];
const RIG_CORPS = LOADER_INK_PARTS[3] ?? [];
const RIG_SNOUT = LOADER_COAT_PARTS[1] ?? [];
const RIG_FRONT_PAW = LOADER_COAT_PARTS[2] ?? [];
const RIG_CHEST_BIB = LOADER_BELLY_PARTS[0] ?? [];
const RIG_BELLY_FOLD = LOADER_BELLY_PARTS[1] ?? [];

function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep01(t: number): number {
  const u = clampNum(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function rotateAround(p: Vec2, pivot: Vec2, deg: number): Vec2 {
  if (Math.abs(deg) < 1e-4) return p;
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

function unionPolygonList(polys: Vec2[][]): Vec2[] {
  const valid = polys.map((p) => normalizeWinding(p, true)).filter((p) => p.length >= 3);
  if (valid.length === 0) return [];
  let merged: Vec2[][] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const nextMerged: Vec2[][] = [];
    let cur = valid[i];
    let didMerge = false;
    for (const m of merged) {
      const res = unionTwoSimplePolygons(m, cur);
      if (res.length === 1) {
        cur = res[0];
        didMerge = true;
      } else {
        nextMerged.push(m);
      }
    }
    nextMerged.push(cur);
    merged = nextMerged;
    if (didMerge && merged.length > 1) {
      let acc = merged[0];
      const rem: Vec2[][] = [];
      for (let j = 1; j < merged.length; j++) {
        const res = unionTwoSimplePolygons(acc, merged[j]);
        if (res.length === 1) acc = res[0];
        else rem.push(merged[j]);
      }
      merged = [acc, ...rem];
    }
  }
  merged.sort((a, b) => getRingBBox(b).area - getRingBBox(a).area);
  return merged[0] ?? [];
}

function expandRingOutward(ring: Vec2[], deltaPx: number): Vec2[] {
  const ccw = normalizeWinding(ring, true);
  const n = ccw.length;
  if (n < 3 || Math.abs(deltaPx) < 1e-3) return ccw;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ccw[(i - 1 + n) % n];
    const cur = ccw[i];
    const next = ccw[(i + 1) % n];
    const dx1 = cur.x - prev.x;
    const dy1 = cur.y - prev.y;
    const l1 = Math.max(1e-5, Math.hypot(dx1, dy1));
    const dx2 = next.x - cur.x;
    const dy2 = next.y - cur.y;
    const l2 = Math.max(1e-5, Math.hypot(dx2, dy2));
    // In SVG y-down CCW (+signedArea), right-hand edge normal points outward
    const nx1 = dy1 / l1;
    const ny1 = -dx1 / l1;
    const nx2 = dy2 / l2;
    const ny2 = -dx2 / l2;
    let nx = nx1 + nx2;
    let ny = ny1 + ny2;
    const nLen = Math.hypot(nx, ny);
    if (nLen < 1e-4) {
      nx = nx1;
      ny = ny1;
    } else {
      nx /= nLen;
      ny /= nLen;
    }
    const miter = Math.min(1.45, 1 / Math.max(0.65, nx * nx1 + ny * ny1));
    out.push({ x: cur.x + nx * deltaPx * miter, y: cur.y + ny * deltaPx * miter });
  }
  return out;
}

function makeCapsuleRing(a: Vec2, b: Vec2, rStart: number, rEnd: number, steps = 8): Vec2[] {
  return expandSpineToRing(
    [
      a,
      { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 },
      b,
    ],
    rStart,
    rEnd,
    steps,
  );
}

function makeEarTriangle(tip: Vec2, leftBase: Vec2, rightBase: Vec2): Vec2[] {
  return normalizeWinding([tip, rightBase, leftBase], true);
}

interface ArticulatedRigParams {
  sx?: number;
  sy?: number;
  shiftX?: number;
  liftY?: number;
  spineLeanDeg?: number;
  headTiltDeg?: number;
  backEarDeg?: number;
  frontEarDeg?: number;
  snoutDy?: number;
  snoutDx?: number;
  bellyLiftY?: number;
  liftedPaw?: {
    shoulder: Vec2;
    tip: Vec2;
    rStart: number;
    rEnd: number;
  };
  tailConfig: TailWaveConfig;
  tailPhaseRad: number;
  prop?: string;
  showInnerEars?: boolean;
}

function buildArticulatedLoaderRigFrame(
  frameNumber: number,
  params: ArticulatedRigParams,
): BakedVectorFrame {
  const sx = params.sx ?? 1;
  const sy = params.sy ?? 1;
  const shiftX = params.shiftX ?? 0;
  const liftY = params.liftY ?? 0;
  const spineLeanDeg = params.spineLeanDeg ?? 0;
  const headTiltDeg = params.headTiltDeg ?? 0;
  const backEarDeg = params.backEarDeg ?? 0;
  const frontEarDeg = params.frontEarDeg ?? 0;

  const transformPoint = (p: Vec2, applyHeadBend = true): Vec2 => {
    let q: Vec2 = {
      x: LOADER_BODY_CX + (p.x - LOADER_BODY_CX) * sx,
      y: LOADER_FLOOR_Y + (p.y - LOADER_FLOOR_Y) * sy,
    };
    if (applyHeadBend) {
      const spineW = smoothstep01((LOADER_FLOOR_Y - 12 - p.y) / 86);
      q = rotateAround(q, { x: LOADER_BODY_CX, y: 122 }, spineLeanDeg * spineW);
      const neckW = smoothstep01((96 - p.y) / 52);
      q = rotateAround(q, { x: 125, y: 84 }, headTiltDeg * neckW);
    }
    return { x: q.x + shiftX, y: q.y - liftY };
  };

  const transformRing = (ring: Vec2[], applyHeadBend = true): Vec2[] =>
    ring.map((pt) => transformPoint(pt, applyHeadBend));

  // Rotate ears first in unbent body space around their base pivots inside head, then deform with spine!
  const backEarPivot: Vec2 = { x: 112.5, y: 50.5 };
  const frontEarPivot: Vec2 = { x: 132.5, y: 45.5 };
  const backEarLocal = RIG_BACK_EAR.map((p) => rotateAround(p, backEarPivot, backEarDeg));
  const frontEarLocal = RIG_FRONT_EAR.map((p) => rotateAround(p, frontEarPivot, frontEarDeg));

  const backEarRing = transformRing(backEarLocal);
  const frontEarRing = transformRing(frontEarLocal);
  const haunchRing = transformRing(RIG_HAUNCH);
  const corpsCoatRing = transformRing(RIG_CORPS);
  const corpsInkRing = expandRingOutward(corpsCoatRing, 1.45);
  const frontPawCoatRing = transformRing(RIG_FRONT_PAW, false);
  const frontPawInkRing = expandRingOutward(frontPawCoatRing, 1.35);

  const snoutRing = transformRing(
    RIG_SNOUT.map((p) => ({
      x: p.x + (params.snoutDx ?? 0),
      y: p.y + (params.snoutDy ?? 0),
    })),
  );

  // Subtle inner ear triangles rotated smoothly with ears
  const innerEarBack = makeEarTriangle(
    { x: 109.2, y: 39.2 },
    { x: 106.5, y: 48.0 },
    { x: 113.2, y: 46.5 },
  ).map((p) => transformPoint(rotateAround(p, backEarPivot, backEarDeg)));
  const innerEarFront = makeEarTriangle(
    { x: 134.8, y: 38.4 },
    { x: 130.6, y: 46.2 },
    { x: 137.0, y: 45.8 },
  ).map((p) => transformPoint(rotateAround(p, frontEarPivot, frontEarDeg)));

  // Optional lifted paw (shoulder + tip deformed cleanly with torso)
  let pawCoatRing: Vec2[] | null = null;
  let pawInkRing: Vec2[] | null = null;
  if (params.liftedPaw) {
    const shPt = transformPoint(params.liftedPaw.shoulder);
    const tipPt = transformPoint(params.liftedPaw.tip);
    pawCoatRing = makeCapsuleRing(shPt, tipPt, params.liftedPaw.rStart, params.liftedPaw.rEnd, 8);
    pawInkRing = makeCapsuleRing(
      shPt,
      tipPt,
      params.liftedPaw.rStart + 1.45,
      params.liftedPaw.rEnd + 1.45,
      8,
    );
  }

  // Transform white chest & gently displace front contour away from any lifted paw so belly never covers paw
  let chestRing = transformRing(
    RIG_CHEST_BIB.map((p) => ({ x: p.x, y: p.y + (params.bellyLiftY ?? 0) })),
  );
  if (params.liftedPaw) {
    const tipPt = transformPoint(params.liftedPaw.tip);
    const shPt = transformPoint(params.liftedPaw.shoulder);
    const guardR = params.liftedPaw.rEnd + 2.4;
    chestRing = chestRing.map((p) => {
      const abx = tipPt.x - shPt.x;
      const aby = tipPt.y - shPt.y;
      const lenSq = Math.max(1e-4, abx * abx + aby * aby);
      const t = clampNum(((p.x - shPt.x) * abx + (p.y - shPt.y) * aby) / lenSq, 0, 1);
      const cx = shPt.x + t * abx;
      const cy = shPt.y + t * aby;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < guardR && p.x >= cx - 6) {
        return { x: cx - Math.sqrt(Math.max(0, guardR * guardR - dy * dy)) - 0.8, y: p.y };
      }
      return p;
    });
  }
  const bellyFoldRing = transformRing(RIG_BELLY_FOLD, false);

  // Silky traveling-wave tail rooted cleanly inside left back haunch
  const haunchBox = getRingBBox(haunchRing);
  const tailCfg: TailWaveConfig = {
    ...params.tailConfig,
    root: {
      x: haunchBox.minX + 6.5,
      y: clampNum(haunchBox.maxY - 14 - liftY * 0.4, 92, 125),
    },
  };
  const tailSpine = buildTravelingWaveSpine(tailCfg, params.tailPhaseRad, 30);
  const tailInkRing = expandSpineToRing(tailSpine, tailCfg.inkRadiusBase, tailCfg.inkRadiusTip, 8);
  const tailCoatRing = expandSpineToRing(
    tailSpine,
    Math.max(1.5, tailCfg.inkRadiusBase - tailCfg.inkBorder),
    Math.max(1.4, tailCfg.inkRadiusTip - tailCfg.inkBorder),
    8,
  );

  // Union all ink silhouette shapes into ONE single non-intersecting closed polygon!
  const inkPoly = unionPolygonList([
    haunchRing,
    corpsInkRing,
    backEarRing,
    frontEarRing,
    frontPawInkRing,
    ...(pawInkRing ? [pawInkRing] : []),
    tailInkRing,
  ]);

  // Union slate coat shapes cleanly (corps + paws + tail), keeping upturned dark nose cutout
  const coatPoly = unionPolygonList([
    corpsCoatRing,
    frontPawCoatRing,
    ...(pawCoatRing ? [pawCoatRing] : []),
    tailCoatRing,
  ]);

  // Floor-lock frame strictly at LOADER_FLOOR_Y - liftY so paws never sink below floor or jitter
  const inkBox = getRingBBox(inkPoly);
  const lockDy = LOADER_FLOOR_Y - liftY - inkBox.maxY;
  const applyDy = (r: Vec2[]) => (Math.abs(lockDy) > 0.05 ? shiftRingY(r, lockDy) : r);

  const finalInk = applyDy(inkPoly);
  const finalCoat = applyDy(coatPoly);
  const finalSnout = applyDy(snoutRing);
  const finalBelly = [applyDy(chestRing), applyDy(bellyFoldRing)];
  const finalProp =
    params.prop && Math.abs(lockDy) > 0.05
      ? transformSvgPath(params.prop, (x, y) => [x, y + lockDy])
      : params.prop;

  const finalBox = getRingBBox(finalInk);
  const elev = clampNum(liftY / 60, 0, 1);
  const shCx = r1(LOADER_BODY_CX + shiftX);
  const shRx = r1(clampNum(39 + (sx - 1) * 26 - elev * 10, 26, 48));

  return {
    n: frameNumber,
    sh: [shCx, 137.4, shRx, r1(5.2 * (1 - elev * 0.28))],
    ink: ringsToSvgPath([finalInk], 0.25),
    coat: `${ringsToSvgPath([finalCoat], 0.25)} ${ringsToSvgPath([finalSnout], 0.15)}`,
    belly: ringsToSvgPath(finalBelly, 0.25),
    ear: params.showInnerEars
      ? ringsToSvgPath([applyDy(innerEarBack), applyDy(innerEarFront)], 0.2)
      : undefined,
    prop: finalProp,
  };
}

function evalSmoothWindow(t: number, t0: number, t1: number, t2: number, t3: number): number {
  if (t <= t0 || t >= t3) return 0;
  if (t < t1) return smoothstep01((t - t0) / (t1 - t0));
  if (t <= t2) return 1;
  return 1 - smoothstep01((t - t2) / (t3 - t2));
}

function wipeWarmAndGhostTailPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { wipeGhostTailRight?: boolean },
): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const off = (y * width + x) * 4;
      const r = rgba[off];
      const g = rgba[off + 1];
      const b = rgba[off + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Remove warm chromatic raster props (?, gold sparkles, coral anger sparks) before potrace
      const isWarmProp = r - b >= 20 && r >= 115 && lum >= 75;
      // Remove periwinkle/lavender duplicate tail shadows behind right-side tail (from reference sheet)
      const isGhostTail =
        Boolean(options?.wipeGhostTailRight) &&
        x > width * 0.54 &&
        lum > 105 &&
        lum < 226 &&
        b - r >= 12;

      if (isWarmProp || isGhostTail) {
        rgba[off] = 255;
        rgba[off + 1] = 255;
        rgba[off + 2] = 255;
      }
    }
  }
}

function makeAngerSparkProp(ax: number, ay: number, scale: number): string {
  const d = 5.6 * scale;
  const inner = 2.0 * scale;
  const arm = 0.95 * scale;
  const q1 = `M${r1(ax - d)} ${r1(ay - arm)} Q${r1(ax - arm)} ${r1(ay - arm)} ${r1(ax - arm)} ${r1(ay - d)} L${r1(ax - inner)} ${r1(ay - d)} Q${r1(ax - inner)} ${r1(ay - inner)} ${r1(ax - d)} ${r1(ay - inner)}Z`;
  const q2 = `M${r1(ax + d)} ${r1(ay - arm)} Q${r1(ax + arm)} ${r1(ay - arm)} ${r1(ax + arm)} ${r1(ay - d)} L${r1(ax + inner)} ${r1(ay - d)} Q${r1(ax + inner)} ${r1(ay - inner)} ${r1(ax + d)} ${r1(ay - inner)}Z`;
  const q3 = `M${r1(ax - d)} ${r1(ay + arm)} Q${r1(ax - arm)} ${r1(ay + arm)} ${r1(ax - arm)} ${r1(ay + d)} L${r1(ax - inner)} ${r1(ay + d)} Q${r1(ax - inner)} ${r1(ay + inner)} ${r1(ax - d)} ${r1(ay + inner)}Z`;
  const q4 = `M${r1(ax + d)} ${r1(ay + arm)} Q${r1(ax + arm)} ${r1(ay + arm)} ${r1(ax + arm)} ${r1(ay + d)} L${r1(ax + inner)} ${r1(ay + d)} Q${r1(ax + inner)} ${r1(ay + inner)} ${r1(ax + d)} ${r1(ay + inner)}Z`;
  return `${q1} ${q2} ${q3} ${q4}`;
}

function makeQuestionMarkProp(qx: number, qy: number, scale: number): string {
  const s = scale;
  const hook = `M${r1(qx - 3.6 * s)} ${r1(qy - 1.5 * s)} C${r1(qx - 3.6 * s)} ${r1(qy - 5.6 * s)} ${r1(qx + 4.4 * s)} ${r1(qy - 5.8 * s)} ${r1(qx + 4.4 * s)} ${r1(qy - 1.4 * s)} C${r1(qx + 4.4 * s)} ${r1(qy + 1.4 * s)} ${r1(qx + 1.2 * s)} ${r1(qy + 2.2 * s)} ${r1(qx + 1.2 * s)} ${r1(qy + 4.6 * s)} L${r1(qx - 1.1 * s)} ${r1(qy + 4.6 * s)} C${r1(qx - 1.1 * s)} ${r1(qy + 1.2 * s)} ${r1(qx + 1.8 * s)} ${r1(qy + 0.3 * s)} ${r1(qx + 1.8 * s)} ${r1(qy - 1.4 * s)} C${r1(qx + 1.8 * s)} ${r1(qy - 3.3 * s)} ${r1(qx - 1.2 * s)} ${r1(qy - 3.2 * s)} ${r1(qx - 1.2 * s)} ${r1(qy - 1.3 * s)}Z`;
  const dr = 1.65 * s;
  const cyDot = qy + 8.3 * s;
  const k = dr * 0.552;
  const dot = `M${r1(qx)} ${r1(cyDot - dr)} C${r1(qx + k)} ${r1(cyDot - dr)} ${r1(qx + dr)} ${r1(cyDot - k)} ${r1(qx + dr)} ${r1(cyDot)} C${r1(qx + dr)} ${r1(cyDot + k)} ${r1(qx + k)} ${r1(cyDot + dr)} ${r1(qx)} ${r1(cyDot + dr)} C${r1(qx - k)} ${r1(cyDot + dr)} ${r1(qx - dr)} ${r1(cyDot + k)} ${r1(qx - dr)} ${r1(cyDot)} C${r1(qx - dr)} ${r1(cyDot - k)} ${r1(qx - k)} ${r1(cyDot - dr)} ${r1(qx)} ${r1(cyDot - dr)}Z`;
  return `${hook} ${dot}`;
}

// ---------------------------------------------------------------------------
// 2. Annoyed (annoyed.json — 48f @ 30fps, Nanobanana 3 airplane-ear puff + tap)
// ---------------------------------------------------------------------------
function rebuildAnnoyed(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'annoyed_grumpy_v2_sheet_1797019389178.jpg');
  // 5x8 = 40 cells: neutral sit -> smooth ramp down (31..28) -> airplane-ear grumpy loaf (14..6) -> grumpy paw taps (15..27) -> smooth stand-up (28..39 -> 0)
  // Skip cell 21 (faint chest smudge) and abrupt cells 2..5 for buttery continuous motion.
  const order = [
    0, 31, 30, 29, 28, 27, 14, 13, 12, 11, 10, 9,
    8, 7, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    16, 17, 18, 19, 20, 22, 23, 22, 20, 22, 23, 24,
    25, 26, 27, 28, 29, 30, 31, 33, 35, 37, 39, 0,
  ];

  const baked = bakeSheetGridCells(sheetPath, order, {
    rows: 5,
    cols: 8,
    colWindows: [
      [21, 175],
      [193, 347],
      [365, 519],
      [536, 691],
      [707, 862],
      [879, 1034],
      [1052, 1207],
      [1225, 1375],
    ],
    eraseFaceMarks: false,
    omitEar: true,
    extractProp: false,
    uniformScale: true,
    scaleMultiplier: 1.0,
    targetScaleH: 112,
    preCleanRgba: (rgba, w, h) => wipeWarmAndGhostTailPixels(rgba, w, h),
    stripTail: () => ({
      openRadiusPx: 8.6,
      inkRimPx: 2.3,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.72 && y > b.minY + h * 0.12;
      },
    }),
  });

  const N = order.length;
  const frames = finalizeSheetFramesWithTail(baked.frames, {
    anchorX: 114,
    shRx: 42,
    keepOrigProp: false,
    tailConfig: (hipRightX, i) => {
      const t = i / N;
      const angryEnv = evalSmoothWindow(t, 0.04, 0.16, 0.78, 0.94);
      const flick = Math.sin(t * Math.PI * 6) * angryEnv;
      return {
        root: { x: hipRightX, y: 124 },
        side: 1,
        length: 56,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.4,
        inkBorder: 1.9,
        baseAngleDeg: -16 - 8 * angryEnv + flick * 4,
        midCurlDeg: 58,
        tipCurlDeg: 52,
        waveAmpBaseDeg: 7 + 4 * angryEnv,
        waveAmpMidDeg: 15 + 7 * angryEnv,
        waveAmpTipDeg: 24 + 8 * angryEnv,
        phaseLagRad: 2.2,
        maxY: 134.5,
        minY: 36,
      };
    },
    extraProp: (f, i) => {
      const t = i / N;
      const sparkEnv = evalSmoothWindow(t, 0.22, 0.34, 0.70, 0.84);
      if (sparkEnv <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const ax = (ib?.cx ?? 120) + 28;
      const ay = Math.max(16, (ib?.minY ?? 48) - 8);
      const pulse = 0.78 + 0.38 * sparkEnv + 0.18 * Math.sin(t * Math.PI * 8) * sparkEnv;
      return makeAngerSparkProp(ax, ay, pulse);
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-annoyed',
    setId: 'eyeless-cat-reactions',
    name: 'Annoyed Grumpy Puff',
    role: 'loop',
    subtitle: '48f @ 30fps Nanobanana 3 airplane-ear grumpy loaf crouch, rounded paw thumps & anger spark',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 47],
    poseHolds: [
      { startIndex: 3, endIndex: 13, rateMul: 0.68, label: 'Grumpy Loaf Hold' },
      { startIndex: 18, endIndex: 32, rateMul: 0.72, label: 'Impatient Paw Taps' },
    ],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#E05245' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 5,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'annoyed.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved annoyed.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 3. Laughing Hard (laughing.json — 48f @ 30fps, Nanobanana 3 belly chuckles!)
// ---------------------------------------------------------------------------
function rebuildLaughing(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'laughing_hard_v2_sheet_1797019390228.jpg');
  // 4x7 = 28 cells: anticipation lean -> plush paws tucked over chest -> double joyful belly-laugh rock -> return upright
  const order = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    12, 13, 14, 15, 16, 17, 18, 19, 20, 19, 18, 17,
    16, 15, 14, 13, 12, 11, 12, 13, 14, 15, 16, 17,
    18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 27, 0,
  ];

  const baked = bakeSheetGridCells(sheetPath, order, {
    rows: 4,
    cols: 7,
    colWindows: [
      [15, 194],
      [213, 391],
      [408, 589],
      [605, 785],
      [802, 981],
      [999, 1178],
      [1194, 1372],
    ],
    eraseFaceMarks: false,
    omitEar: true,
    extractProp: false,
    uniformScale: true,
    scaleMultiplier: 0.96,
    targetScaleH: 112,
    preCleanRgba: (rgba, w, h) =>
      wipeWarmAndGhostTailPixels(rgba, w, h, { wipeGhostTailRight: true }),
    stripTail: () => ({
      openRadiusPx: 8.8,
      inkRimPx: 2.3,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.69 && y > b.minY + h * 0.14;
      },
    }),
  });

  const N = order.length;
  const frames = finalizeSheetFramesWithTail(baked.frames, {
    anchorX: 114,
    shRx: 41,
    keepOrigProp: false,
    tailConfig: (hipRightX, i) => {
      const t = i / N;
      const laughEnv = evalSmoothWindow(t, 0.08, 0.22, 0.78, 0.94);
      return {
        root: { x: hipRightX - 2.0, y: 123 },
        side: 1,
        length: 56,
        inkRadiusBase: 5.4,
        inkRadiusTip: 4.5,
        inkBorder: 1.9,
        baseAngleDeg: -16 + 6 * laughEnv,
        midCurlDeg: 52,
        tipCurlDeg: 54,
        waveAmpBaseDeg: 7 + 3 * laughEnv,
        waveAmpMidDeg: 15 + 5 * laughEnv,
        waveAmpTipDeg: 24 + 5 * laughEnv,
        phaseLagRad: 2.25,
        maxY: 134.5,
        minY: 26,
      };
    },
    extraProp: (f, i) => {
      const t = i / N;
      const joyEnv = evalSmoothWindow(t, 0.14, 0.26, 0.76, 0.90);
      if (joyEnv <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const minY = Math.max(18, (ib?.minY ?? 40) - 6);
      const cx = ib?.cx ?? 120;
      const pulseA = 4.0 * joyEnv + 1.8 * (0.5 + 0.5 * Math.sin(t * Math.PI * 6)) * joyEnv;
      const pulseB = 3.2 * joyEnv + 1.6 * (0.5 - 0.5 * Math.sin(t * Math.PI * 6)) * joyEnv;
      return `${makeSparkleProp(cx - 28, minY + 4, pulseA)} ${makeSparkleProp(cx + 28, minY, pulseB)}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-laughing',
    setId: 'eyeless-cat-reactions',
    name: 'Laughing Hard',
    role: 'loop',
    subtitle: '48f @ 30fps Nanobanana 3 plush chest-paw belly laugh & rocking chuckles with joy sparks',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 47],
    poseHolds: [
      { startIndex: 10, endIndex: 28, rateMul: 0.68, label: 'Belly Laugh Chuckles' },
      { startIndex: 31, endIndex: 39, rateMul: 0.75, label: 'Encore Chuckle' },
    ],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#F59E0B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 7,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'laughing.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved laughing.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 4. Confused Meow (confusedMeow.json — 48f @ 30fps, Nanobanana 3 L/R tilts)
// ---------------------------------------------------------------------------
function rebuildConfusedMeow(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'confused_meow_v2_sheet_1797019385753.jpg');
  // 4x8 = 32 cells: neutral sit -> curious left head tilt + plush rounded cheek paw -> upright -> right tilt -> neutral
  const order = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    12, 13, 14, 15, 14, 13, 12, 11, 10, 11, 12, 13,
    14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
    26, 27, 26, 25, 26, 27, 28, 29, 30, 31, 31, 0,
  ];

  const baked = bakeSheetGridCells(sheetPath, order, {
    rows: 4,
    cols: 8,
    colWindows: [
      [21, 186],
      [189, 354],
      [360, 524],
      [531, 694],
      [701, 865],
      [871, 1035],
      [1041, 1204],
      [1209, 1373],
    ],
    eraseFaceMarks: false,
    omitEar: true,
    extractProp: false,
    uniformScale: true,
    scaleMultiplier: 0.96,
    targetScaleH: 112,
    preCleanRgba: (rgba, w, h) => wipeWarmAndGhostTailPixels(rgba, w, h),
    stripTail: () => ({
      openRadiusPx: 10.6,
      inkRimPx: 2.3,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.64 && y > b.minY + h * 0.24;
      },
    }),
  });

  const N = order.length;
  const frames = finalizeSheetFramesWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    keepOrigProp: false,
    tailConfig: (hipRightX, i) => {
      const t = i / N;
      return {
        root: { x: hipRightX - 2.0, y: 123 },
        side: 1,
        length: 56,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.4,
        inkBorder: 1.9,
        baseAngleDeg: -16,
        midCurlDeg: 54,
        tipCurlDeg: 56,
        waveAmpBaseDeg: 5,
        waveAmpMidDeg: 13,
        waveAmpTipDeg: 21,
        phaseLagRad: 2.3,
        maxY: 134.5,
        minY: 30,
      };
    },
    extraProp: (f, i) => {
      const t = i / N;
      // Smoothly bloom ? on left curious tilt (0.04..0.54) and softer curious ? on right tilt (0.60..0.90)
      const qLeft = evalSmoothWindow(t, 0.04, 0.14, 0.44, 0.55);
      const qRight = evalSmoothWindow(t, 0.60, 0.70, 0.82, 0.91) * 0.88;
      const qVis = Math.max(qLeft, qRight);
      if (qVis <= 0.14) return undefined;
      const ib = pathBBox(f.ink);
      const qx = (ib?.cx ?? 120) + (qLeft >= qRight ? 26 : 30);
      const qy = Math.max(16, (ib?.minY ?? 40) - 6 + Math.sin(t * Math.PI * 4) * 1.5);
      return makeQuestionMarkProp(qx, qy, 0.76 + 0.28 * qVis);
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-confused-meow',
    setId: 'eyeless-cat-reactions',
    name: 'Confused Meow',
    role: 'loop',
    subtitle: '48f @ 30fps Nanobanana 3 full-body curious left-right head tilts, soft rounded cheek paw & ?',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 47],
    poseHolds: [
      { startIndex: 7, endIndex: 23, rateMul: 0.65, label: 'Curious Left Tilt' },
      { startIndex: 31, endIndex: 42, rateMul: 0.68, label: 'Curious Right Tilt' },
    ],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#C8704B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'confusedMeow.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved confusedMeow.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

/**
 * Surgically removes the baked left-side tail from a `floatingFrontPlay.json` frame
 * (both its separate coat ring and its protrusion on the main `ink` silhouette)
 * along `coatMain`'s exact left contour so zero double-tail or flat cut occurs.
 */
function stripLeftTailFromPlayFrame(raw: BakedVectorFrame): BakedVectorFrame {
  const coatRings = parsePathToRings(raw.coat, 4);
  const scoredCoat = coatRings
    .map((r) => ({ r, b: getRingBBox(r) }))
    .sort((a, b) => b.b.area - a.b.area);

  const mainCoat = scoredCoat[0];
  const tailRings = scoredCoat.filter(
    (item, idx) =>
      idx > 0 &&
      item.b.minX <= 92 &&
      item.b.maxX <= 115 &&
      item.b.minY >= 48 &&
      item.b.area <= 260,
  );
  const cleanCoatRings = scoredCoat
    .filter((item) => item.b.area >= 20 && !tailRings.includes(item))
    .map((item) => item.r);
  const cleanBellyRings = parsePathToRings(raw.belly, 4).filter((ring) => getRingBBox(ring).area >= 20);

  let inkRings = parsePathToRings(raw.ink, 4);
  if (mainCoat && tailRings.length > 0) {
    let tMinY = Infinity;
    let tMaxY = -Infinity;
    let tMaxX = -Infinity;
    for (const t of tailRings) {
      if (t.b.minY < tMinY) tMinY = t.b.minY;
      if (t.b.maxY > tMaxY) tMaxY = t.b.maxY;
      if (t.b.maxX > tMaxX) tMaxX = t.b.maxX;
    }
    const bandTop = tMinY - 6;
    const bandBottom = tMaxY + 8;

    const minXAtY = (y: number): number => {
      let bestX = Infinity;
      for (const p of mainCoat.r) {
        if (p.x < mainCoat.b.cx + 4 && Math.abs(p.y - y) <= 5.5) {
          if (p.x < bestX) bestX = p.x;
        }
      }
      if (!isFinite(bestX)) {
        for (const p of mainCoat.r) {
          if (p.x < mainCoat.b.cx && p.y >= bandTop && p.y <= bandBottom) {
            if (p.x < bestX) bestX = p.x;
          }
        }
      }
      return isFinite(bestX) ? bestX : tMaxX + 2;
    };

    inkRings = inkRings.map((ring) => {
      const clamped: Array<{ x: number; y: number }> = [];
      for (const p of ring) {
        if (p.y >= bandTop && p.y <= bandBottom && p.x < mainCoat.b.cx) {
          const boundaryX = minXAtY(p.y) - 2.3;
          clamped.push({
            x: p.x < boundaryX ? boundaryX : p.x,
            y: p.y,
          });
        } else {
          clamped.push(p);
        }
      }
      return clamped;
    });
  }

  return {
    ...raw,
    ink: inkRings.length ? ringsToSvgPath(inkRings, 0.22) : raw.ink,
    coat: cleanCoatRings.length ? ringsToSvgPath(cleanCoatRings, 0.22) : raw.coat,
    belly: cleanBellyRings.length ? ringsToSvgPath(cleanBellyRings, 0.22) : raw.belly,
  };
}

// ---------------------------------------------------------------------------
// 5. Happy Happy Bounce (happyHappy.json — 30f @ 30fps, zero-jitter harmonic rig!)
//    Based on exact upright Loader Cat + floatingFrontPlay joy paws!
// ---------------------------------------------------------------------------
function rebuildHappyHappy(): BakedAnimationClip {
  const playSource = JSON.parse(
    fs.readFileSync(path.join(SETS_DIR, 'floatingFrontPlay.json'), 'utf8'),
  ) as BakedAnimationClip;

  // Strip existing left-side tail from floatingFrontPlay base poses cleanly and lock torso belly center!
  const joyPoseIndices = [0, 1, 2, 3, 4];
  const cleanedBases = joyPoseIndices.map((idx) => {
    const stripped = stripLeftTailFromPlayFrame(playSource.frames[idx] ?? playSource.frames[0]);
    const ib = pathBBox(stripped.ink);
    const belB = stripped.belly ? pathBBox(stripped.belly) : null;
    const anchorCx = belB?.cx ?? ib?.cx ?? 120;
    const dx = 116 - anchorCx;
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(
      stripped,
      anchorCx,
      ib?.cy ?? 75,
      1.04,
      dx,
      dy,
    );
  });

  const N = 30;
  const frames: BakedVectorFrame[] = Array.from({ length: N }, (_, i) => {
    const t = i / N;
    const phase = t * Math.PI * 2;
    const hopPhase = (t * 2) % 1; // 2 brisk cheerful hops per 1.00s cycle at 30fps!
    const bounceEnv = Math.sin(hopPhase * Math.PI); // 0 on ground -> 1 at peak -> 0 on ground
    const impactCoil = Math.pow(1 - bounceEnv, 3); // strong floor cushion squash right at touchdown

    const liftY = bounceEnv * 19.5;
    const sx = 1 + impactCoil * 0.11 - bounceEnv * 0.06;
    const sy = 1 - impactCoil * 0.11 + bounceEnv * 0.08;
    const rotDeg = Math.sin(phase) * 5.2;
    const swayX = Math.sin(phase) * 4.2;

    // Paws progressively open wide as bounceEnv reaches 1.0 peak, and tuck cleanly on touchdown!
    const baseIdx = Math.min(cleanedBases.length - 1, Math.round(bounceEnv * (cleanedBases.length - 1)));
    const base = cleanedBases[baseIdx];
    const bb = pathBBox(base.ink);

    const bounced = shiftScaleFrame(
      base,
      116,
      136,
      sx,
      swayX,
      -liftY,
      sy,
      rotDeg,
      Math.sin(phase) * 2.5,
    );

    const rb = pathBBox(bounced.ink);
    const hipBand = bandXStats(bounced.ink, (rb?.maxY ?? 136) - 24, rb?.maxY ?? 136);
    const hipRightX = hipBand ? hipBand.maxX - 8.5 : (rb?.maxX ?? 144) - 8.5;

    const tailCfg: TailWaveConfig = {
      root: { x: hipRightX, y: Math.min(130, (rb?.maxY ?? 136) - 13) },
      side: 1,
      length: 56,
      inkRadiusBase: 5.4,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: -14 + bounceEnv * 12,
      midCurlDeg: 54,
      tipCurlDeg: 48,
      waveAmpBaseDeg: 8,
      waveAmpMidDeg: 18,
      waveAmpTipDeg: 26,
      phaseLagRad: 2.2,
      maxY: 134.8,
      minY: 20,
    };
    const spine = buildTravelingWaveSpine(tailCfg, phase, 30);
    const withTail = attachSilkyTailOnly(bounced, {
      spine,
      inkRadiusBase: tailCfg.inkRadiusBase,
      inkRadiusTip: tailCfg.inkRadiusTip,
      inkBorder: tailCfg.inkBorder,
    });

    const fb = pathBBox(withTail.ink);
    const noteY1 = Math.max(16, (fb?.minY ?? 40) - 4 + Math.sin(phase * 2) * 3.5);
    const noteY2 = Math.max(16, (fb?.minY ?? 40) + 2 + Math.cos(phase * 2) * 3.5);
    const prop = `${makeEighthNoteProp((bb?.cx ?? 116) - 34 + swayX * 0.5, noteY1, 0.9)} ${makeSparkleProp((bb?.cx ?? 116) + 34 + swayX * 0.5, noteY2, 4.6 + bounceEnv * 1.4)}`;

    const shScale = 1 - bounceEnv * 0.28 + impactCoil * 0.08;
    return {
      ...withTail,
      prop,
      n: i + 1,
      sh: [r1(116 + swayX), 137.4, r1(40 * shScale), r1(5.2 * shScale)] as [
        number,
        number,
        number,
        number,
      ],
    };
  });

  const clip: BakedAnimationClip = {
    id: 'cat-happy-happy',
    setId: 'eyeless-cat-reactions',
    name: 'Happy Happy Bounce',
    role: 'loop',
    subtitle: '30f @ 30fps energetic bouncy squash-stretch joy hops with clapping front paws & music notes',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 29],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#F59E0B' },
    sourceInfo: {
      originalWidth: 240,
      originalHeight: 150,
      originalBytes: 112000,
      gridRows: 5,
      gridCols: 6,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'happyHappy.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved happyHappy.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 6. Nya Cat Dance (nyaDance.json — 30f @ 30fps, cute alternating paw-bop!)
// ---------------------------------------------------------------------------
function rebuildNyaDance(): BakedAnimationClip {
  const playSource = JSON.parse(
    fs.readFileSync(path.join(SETS_DIR, 'floatingFrontPlay.json'), 'utf8'),
  ) as BakedAnimationClip;

  // Build progressive symmetric paws-up sequence keeping outer torso centered at x=116 so L/R mirror has zero hip jump!
  const normalizePlayPose = (frameIdx: number) => {
    const stripped = stripLeftTailFromPlayFrame(playSource.frames[frameIdx] ?? playSource.frames[0]);
    const ib = pathBBox(stripped.ink);
    const anchorCx = ib?.cx ?? 120;
    return shiftScaleFrame(
      stripped,
      anchorCx,
      ib?.cy ?? 75,
      1.05,
      116 - anchorCx,
      136 - (ib?.maxY ?? 116),
    );
  };
  const rightPoses = [0, 1, 2, 3].map(normalizePlayPose);
  const leftPoses = rightPoses.map((p) => mirrorFrameHorizontal(p, 116));

  const N = 30;
  const frames: BakedVectorFrame[] = Array.from({ length: N }, (_, i) => {
    const t = i / N;
    const phase = t * Math.PI * 2;
    const useRightHalf = i < 15;
    const subT = (i % 15) / 15; // 0..1 per half-bar beat
    const beatArc = Math.sin(subT * Math.PI); // 0 -> 1 -> 0 so poses smoothly tuck at beat transitions!
    const poseIdx = Math.min(3, Math.round(beatArc * 3));
    const src = useRightHalf ? rightPoses[poseIdx] : leftPoses[poseIdx];

    const sy = Math.max(0.89, 1 - Math.pow(1 - beatArc, 2) * 0.085);
    const sx = 1 + (1 - sy) * 0.72;
    const swayX = Math.sin(phase) * 7.2;
    const skewDeg = Math.sin(phase) * 6.5;
    const tiltDeg = Math.sin(phase) * 4.8;

    const danced = shiftScaleFrame(src, 116, 136, sx, swayX, -beatArc * 3.2, sy, tiltDeg, skewDeg);
    const db = pathBBox(danced.ink);
    const lockDy = db ? 136 - db.maxY : 0;
    const grounded = Math.abs(lockDy) > 0.05 ? shiftScaleFrame(danced, 116, 136, 1, 0, lockDy) : danced;

    const gb = pathBBox(grounded.ink);
    const hipBand = bandXStats(grounded.ink, 110, 135);
    const hipRightX = hipBand ? hipBand.maxX - 8.5 : (gb?.maxX ?? 144) - 8.5;

    const tailCfg: TailWaveConfig = {
      root: { x: hipRightX, y: 122 },
      side: 1,
      length: 56,
      inkRadiusBase: 5.4,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: -20 + Math.sin(phase) * 6,
      midCurlDeg: 48,
      tipCurlDeg: 42,
      waveAmpBaseDeg: 9,
      waveAmpMidDeg: 18,
      waveAmpTipDeg: 26,
      phaseLagRad: 2.25,
      maxY: 134.5,
      minY: 26,
    };
    const spine = buildTravelingWaveSpine(tailCfg, phase, 30);
    const withTail = attachSilkyTailOnly(grounded, {
      spine,
      inkRadiusBase: tailCfg.inkRadiusBase,
      inkRadiusTip: tailCfg.inkRadiusTip,
      inkBorder: tailCfg.inkBorder,
    });

    const fb = pathBBox(withTail.ink);
    const topY = Math.max(16, (fb?.minY ?? 40) - 4);
    const noteL = makeEighthNoteProp(82 + Math.sin(phase) * 3, topY + Math.sin(phase * 2) * 3, 0.88);
    const noteR = makeEighthNoteProp(148 + Math.cos(phase) * 3, topY + 3 + Math.cos(phase * 2) * 3, 0.88);

    return {
      ...withTail,
      prop: `${noteL} ${noteR}`,
      n: i + 1,
      sh: [r1(116 + swayX), 137.4, r1(42), 5.2] as [number, number, number, number],
    };
  });

  const clip: BakedAnimationClip = {
    id: 'cat-nya-dance',
    setId: 'eyeless-cat-reactions',
    name: 'Nya Cat Dance',
    role: 'loop',
    subtitle: '30f @ 30fps rhythmic alternating paw-bop dance groove with swaying hips, silky tail & pink notes',
    fps: 30,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 29],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#EC4899' },
    sourceInfo: {
      originalWidth: 240,
      originalHeight: 150,
      originalBytes: 112000,
      gridRows: 5,
      gridCols: 6,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'nyaDance.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved nyaDance.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

function upsertHeroManifest(
  newEntries: Array<{
    clip: BakedAnimationClip;
    family: 'idle' | 'actions';
    slot: string;
    fileName: string;
    heroIdx: number;
  }>,
) {
  const manifest = JSON.parse(fs.readFileSync(HERO_MANIFEST_PATH, 'utf8')) as Array<
    Record<string, unknown>
  >;
  const map = new Map(manifest.map((entry) => [String(entry.id), entry]));

  for (const { clip, family, slot, fileName, heroIdx } of newEntries) {
    const heroFrame = clip.frames[Math.min(heroIdx, clip.frames.length - 1)] ?? clip.frames[0];
    map.set(clip.id, {
      id: clip.id,
      group: family,
      slot,
      file: fileName,
      setId: clip.setId,
      name: clip.name,
      role: clip.role,
      fps: clip.fps,
      viewBox: clip.viewBox,
      viewWidth: clip.viewWidth,
      viewHeight: clip.viewHeight,
      canonicalFacing: clip.canonicalFacing,
      moveSpeedPx: clip.moveSpeedPx,
      frameCount: clip.frames.length,
      frameNumbers: clip.frames.map((f) => f.n),
      loopRange: clip.loopRange,
      palette: clip.palette,
      sourceInfo: clip.sourceInfo,
      heroFrame,
      byteSize: Buffer.byteLength(JSON.stringify(clip), 'utf8'),
    });
  }

  const nextManifest = Array.from(map.values());
  fs.writeFileSync(HERO_MANIFEST_PATH, JSON.stringify(nextManifest, null, 2), 'utf8');
  console.log(`✓ Updated heroManifest.json (${nextManifest.length} total baked clips)`);
}

function main() {
  const crying = JSON.parse(
    fs.readFileSync(path.join(SETS_DIR, 'crying.json'), 'utf8'),
  ) as BakedAnimationClip;
  const annoyed = rebuildAnnoyed();
  const laughing = rebuildLaughing();
  const confused = rebuildConfusedMeow();
  const happyHappy = JSON.parse(
    fs.readFileSync(path.join(SETS_DIR, 'happyHappy.json'), 'utf8'),
  ) as BakedAnimationClip;
  const nyaDance = JSON.parse(
    fs.readFileSync(path.join(SETS_DIR, 'nyaDance.json'), 'utf8'),
  ) as BakedAnimationClip;

  upsertHeroManifest([
    { clip: crying, family: 'idle', slot: 'crying', fileName: 'crying.json', heroIdx: 12 },
    { clip: annoyed, family: 'idle', slot: 'annoyed', fileName: 'annoyed.json', heroIdx: 7 },
    { clip: laughing, family: 'idle', slot: 'laughing', fileName: 'laughing.json', heroIdx: 8 },
    { clip: confused, family: 'idle', slot: 'confused-meow', fileName: 'confusedMeow.json', heroIdx: 6 },
    { clip: happyHappy, family: 'actions', slot: 'happy-happy', fileName: 'happyHappy.json', heroIdx: 7 },
    { clip: nyaDance, family: 'actions', slot: 'nya-dance', fileName: 'nyaDance.json', heroIdx: 4 },
  ]);
}

main();
