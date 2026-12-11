/**
 * Rebuilds all 9 Eyeless Cat clips with ZERO cropped backs + silky traveling-wave vector tails
 * + brand-new dreamy weightless `Float Walk (Front)`:
 *
 *   A. Fresh from un-cropped Nano Banana 3 JPGs via Euclidean morphological-opening tail stripping:
 *      1. happyPurr.json         (18f @ 13fps) — True Loader Cat kneading body + plush un-cropped back + silky tail
 *      2. floatWalkToFront.json  (12f @ 18fps) — Smooth aerial turn + plush un-cropped rump/thighs + morphing tail
 *      3. walkFrontSmall.json    (16f @ 14fps) — Brand-new dreamy weightless Float Walk (Front) (NO stiff walking legs!)
 *
 *   B. Vector-only clips with organic cubic-Bezier plush back/haunch restoration (outer `ink` + inset `coat`)
 *      before silky tail union (eliminating every flat vertical edge and back notch!):
 *      4. floating.json          (20f @ 12fps) — Idle Floating (Front) with plush curved left flank + silky tail
 *      5. floatingPointing.json  (16f @ 11fps) — Float Pointing Loop with plush curved left flank + silky tail
 *      6. headTiltCurious.json   (16f @ 10fps) — Curious Head Tilt with teardrop seated haunch + silky tail
 *      7. idlePointing.json      (16f @ 11fps) — Idle Pointing Loop with teardrop seated haunch + silky tail
 *      8. cozyReading.json       (16f @ 10fps) — Study Book with continuous plush cat-loaf back dome + silky tail
 *      9. idleBellyRub.json      (26f @ 13fps) — Belly Rub with plush seated back (F0..4, F21..25) & rounded belly hip (F5..20)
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
import {
  attachSilkyTailOnly,
  blendSpines,
  buildCurvedBackPatch,
  buildTravelingWaveSpine,
  clipRingHalfPlane,
  makeHalfPlane,
  parsePathToRings,
  ringsToSvgPath,
  stripRasterTailOpening,
  unionBackPatchIntoFrame,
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
    .replace(/([MLQCZ])\s+/g, '$1')
    .replace(/\s+Z/g, 'Z')
    .replace(/\s+M/g, ' M');
}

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

function shiftScaleFrame(
  frame: BakedVectorFrame,
  cx: number,
  cy: number,
  scaleX: number,
  dx: number,
  dy: number,
  scaleY = scaleX,
  rotateDeg = 0,
): BakedVectorFrame {
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const fn = (x: number, y: number): [number, number] => {
    const lx = (x - cx) * scaleX;
    const ly = (y - cy) * scaleY;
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

function stripTailByHalfPlane(
  frame: BakedVectorFrame,
  keepBodyHalfPlane: (p: Vec2) => number,
): BakedVectorFrame {
  const inkRings = parsePathToRings(frame.ink, 5)
    .map((r) => clipRingHalfPlane(r, keepBodyHalfPlane))
    .filter((r) => r.length >= 3);
  const coatRings = parsePathToRings(frame.coat, 5)
    .map((r) => clipRingHalfPlane(r, keepBodyHalfPlane))
    .filter((r) => r.length >= 3);
  return {
    ...frame,
    ink: ringsToSvgPath(inkRings, 0.2),
    coat: ringsToSvgPath(coatRings, 0.2),
  };
}

function getImageDimensions(imagePath: string): { width: number; height: number } {
  const out = execFileSync('identify', ['-format', '%w %h', imagePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = out.split(/\s+/);
  return { width: Number(wStr), height: Number(hStr) };
}

function decodeCroppedCellRgba(
  imagePath: string,
  crop: { x: number; y: number; width: number; height: number },
  targetWidth: number,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const targetHeight = Math.max(24, Math.round((crop.height / crop.width) * targetWidth));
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
      `${targetWidth}x${targetHeight}!`,
      '-alpha',
      'on',
      '-depth',
      '8',
      'rgba:-',
    ],
    { maxBuffer: 12 * 1024 * 1024 },
  );
  return {
    width: targetWidth,
    height: targetHeight,
    rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
  };
}

function findAutoCellsInSheet(
  imagePath: string,
  expectedRows = 4,
  expectedCols = 4,
): Array<{ x: number; y: number; width: number; height: number }> {
  const { width: W, height: H } = getImageDimensions(imagePath);
  const raw = execFileSync(
    'convert',
    [imagePath, '-alpha', 'on', '-depth', '8', 'rgba:-'],
    { maxBuffer: 28 * 1024 * 1024 },
  );
  const rgba = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength);
  const rowH = H / expectedRows;
  const cells: Array<{ x: number; y: number; width: number; height: number }> = [];

  for (let r = 0; r < expectedRows; r++) {
    const y0 = Math.max(0, Math.round(r * rowH));
    const y1 = Math.min(H, Math.round((r + 1) * rowH));
    const colActive = new Uint8Array(W);
    for (let x = 0; x < W; x++) {
      for (let y = y0; y < y1; y++) {
        const i = (y * W + x) * 4;
        if (rgba[i] < 232 || rgba[i + 1] < 232 || rgba[i + 2] < 232) {
          colActive[x] = 1;
          break;
        }
      }
    }

    // First look for clean empty white gutters separating expectedCols columns
    const gaps: number[] = [];
    let gs = -1;
    for (let x = 0; x < W; x++) {
      if (!colActive[x] && gs < 0) gs = x;
      else if (colActive[x] && gs >= 0) {
        if (x - gs >= 6) gaps.push(Math.round((gs + x) / 2));
        gs = -1;
      }
    }
    if (gs >= 0 && W - gs >= 6) gaps.push(Math.round((gs + W) / 2));

    if (gaps.length === expectedCols + 1) {
      for (let c = 0; c < expectedCols; c++) {
        const cx = gaps[c];
        const cw = Math.max(24, gaps[c + 1] - gaps[c]);
        cells.push({ x: cx, y: y0, width: cw, height: y1 - y0 });
      }
      continue;
    }

    const segs: Array<[number, number]> = [];
    let start = -1;
    for (let x = 0; x < W; x++) {
      if (colActive[x] && start < 0) start = x;
      else if (!colActive[x] && start >= 0) {
        if (x - start > 24) segs.push([start, x]);
        start = -1;
      }
    }
    if (start >= 0 && W - start > 24) segs.push([start, W]);

    const merged: Array<[number, number]> = [];
    for (const seg of segs) {
      const prev = merged[merged.length - 1];
      if (prev && seg[0] - prev[1] <= 18) prev[1] = seg[1];
      else merged.push([seg[0], seg[1]]);
    }

    if (merged.length === expectedCols) {
      for (const [ax, bx] of merged) {
        const pad = Math.round((bx - ax) * 0.08);
        const cx = Math.max(0, ax - pad);
        const cw = Math.min(W - cx, bx - ax + pad * 2);
        cells.push({ x: cx, y: y0, width: cw, height: y1 - y0 });
      }
    } else {
      const colW = W / expectedCols;
      for (let c = 0; c < expectedCols; c++) {
        cells.push({
          x: Math.round(c * colW),
          y: y0,
          width: Math.round(colW),
          height: y1 - y0,
        });
      }
    }
  }
  return cells;
}

function decodeAutoCellCanvasRgba(
  imagePath: string,
  crop: { x: number; y: number; width: number; height: number },
  canvasW = 240,
  canvasH = 180,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const fit = Math.min((canvasW * 0.84) / crop.width, (canvasH * 0.88) / crop.height);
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
 * Erases small enclosed facial eye/nose ink marks inside the head region so Eyeless Cat
 * frames keep pure smooth coat fur without touching ear rims, belly, or paw creases.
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
    if (lum < 64 && sat < 34) isDarkInk[i] = 1;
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

    if (tail > 115 || tail < 2) continue;
    const relX = ((minX + maxX) * 0.5 - fgMinX) / spanX;
    const relY = ((minY + maxY) * 0.5 - fgMinY) / spanY;
    if (!inHeadZone(relX, relY)) continue;

    // Confirm surrounding ring is charcoal coat fur (never touching white paper/belly)
    const coatR: number[] = [];
    const coatG: number[] = [];
    const coatB: number[] = [];
    let touchesWhite = false;
    const xL = Math.max(0, minX - 2);
    const xR = Math.min(width - 1, maxX + 2);
    const yT = Math.max(0, minY - 2);
    const yB = Math.min(height - 1, maxY + 2);
    for (let y = yT; y <= yB; y++) {
      for (let x = xL; x <= xR; x++) {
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

    if (touchesWhite || coatR.length < 6) continue;
    coatR.sort((a, b) => a - b);
    coatG.sort((a, b) => a - b);
    coatB.sort((a, b) => a - b);
    const mid = Math.floor(coatR.length / 2);
    const fillR = coatR[mid];
    const fillG = coatG[mid];
    const fillB = coatB[mid];

    for (let y = Math.max(0, minY - 1); y <= Math.min(height - 1, maxY + 1); y++) {
      for (let x = Math.max(0, minX - 1); x <= Math.min(width - 1, maxX + 1); x++) {
        const idx = y * width + x;
        const off = idx * 4;
        const lum = 0.299 * out[off] + 0.587 * out[off + 1] + 0.114 * out[off + 2];
        if (lum < 68) {
          out[off] = fillR;
          out[off + 1] = fillG;
          out[off + 2] = fillB;
        }
      }
    }
  }
  return out;
}

function sealSeatedChestFloorBridge(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  let minX = width;
  let maxX = 0;
  let maxInkY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
      if (lum < 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y > maxInkY) maxInkY = y;
      }
    }
  }
  if (maxX <= minX || maxInkY < 20) return out;
  const span = maxX - minX;
  const searchL = Math.round(minX + span * 0.48);
  const searchR = Math.round(maxX - span * 0.04);
  let pawL = width;
  let pawR = 0;
  let floorY = maxInkY;
  for (let y = Math.max(0, maxInkY - 5); y <= maxInkY; y++) {
    for (let x = searchL; x <= searchR; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
      if (lum < 115) {
        if (x < pawL) pawL = x;
        if (x > pawR) pawR = x;
        floorY = Math.max(floorY, y);
      }
    }
  }
  if (pawR > pawL + 8) {
    for (let y = Math.max(0, floorY - 2); y <= Math.min(height - 1, floorY); y++) {
      for (let x = pawL + 2; x <= pawR - 2; x++) {
        const i = (y * width + x) * 4;
        const lum = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
        if (lum > 180) {
          out[i] = 33;
          out[i + 1] = 39;
          out[i + 2] = 54;
          out[i + 3] = 255;
        }
      }
    }
  }
  return out;
}

function keepPrimaryChestBellyOnly(
  bellyPath: string | undefined,
  inkPath: string,
): string | undefined {
  const rings = parsePathToRings(bellyPath, 5);
  if (rings.length === 0) return undefined;
  const ib = pathBBox(inkPath);
  const minChestX = ib ? ib.minX + ib.w * 0.42 : 112;
  const candidates = rings
    .map((r) => ({ ring: r, bb: getRingBBox(r) }))
    .filter(({ bb }) => bb.cx >= minChestX && bb.w >= 9.0 && bb.h >= 12.0 && bb.area >= 90);

  if (candidates.length === 0) {
    const fallback = rings
      .map((r) => ({ ring: r, bb: getRingBBox(r) }))
      .filter(({ bb }) => bb.cx >= minChestX && bb.area >= 45);
    if (fallback.length === 0) return undefined;
    fallback.sort((a, b) => b.bb.area - a.bb.area);
    return ringsToSvgPath([fallback[0].ring], 0.22);
  }

  candidates.sort((a, b) => b.bb.area - a.bb.area);
  const main = candidates[0];
  // Keep main chest oval + optional sub-paw continuation directly aligned beneath it
  const kept = candidates
    .filter(({ bb }) => Math.abs(bb.cx - main.bb.cx) <= 14 && bb.maxY <= 135.2)
    .map(({ ring }) => ring.map((p) => (p.y > 134.0 ? { x: p.x, y: 134.0 } : p)));
  return kept.length > 0 ? ringsToSvgPath(kept, 0.22) : ringsToSvgPath([main.ring], 0.22);
}

function bakeGridCellsZeroCrop(
  imagePath: string,
  cellIndicesZeroBased: number[],
  opts: {
    gridRows?: number;
    gridCols?: number;
    isFloating: boolean;
    maxW?: number;
    maxH?: number;
    scaleMultiplier?: number;
    inset?: number;
    floatingCenterY?: number;
    extractProp?: boolean;
    autoSegment?: boolean;
    sealChestFloor?: boolean;
    faceDotHeadZone?: (relX: number, relY: number) => boolean;
    stripTail?: (frameIdx: number, cellIdx: number) => StripRasterTailOptions | null;
  },
) {
  const stat = fs.statSync(imagePath);
  const fullDims = getImageDimensions(imagePath);
  const rows = opts.gridRows ?? 4;
  const cols = opts.gridCols ?? 4;
  const cellW = fullDims.width / cols;
  const cellH = fullDims.height / rows;
  const padX = Math.round(cellW * (opts.inset ?? 0.02));
  const padY = Math.round(cellH * (opts.inset ?? 0.02));
  const maxW = opts.maxW ?? 164;
  const maxH = opts.maxH ?? 108;
  const autoCells = opts.autoSegment ? findAutoCellsInSheet(imagePath, rows, cols) : null;

  const frames: BakedVectorFrame[] = cellIndicesZeroBased.map((cellIdx, i) => {
    const r = Math.floor(cellIdx / cols);
    const c = cellIdx % cols;
    const decoded = autoCells && autoCells[cellIdx]
      ? decodeAutoCellCanvasRgba(imagePath, autoCells[cellIdx], 240, 180)
      : decodeCroppedCellRgba(
          imagePath,
          {
            x: Math.round(c * cellW + padX),
            y: Math.round(r * cellH + padY),
            width: Math.max(24, Math.round(cellW - padX * 2)),
            height: Math.max(24, Math.round(cellH - padY * 2)),
          },
          240,
        );
    const noFaceDots = opts.faceDotHeadZone
      ? eraseEnclosedFaceMarks(decoded.rgba, decoded.width, decoded.height, opts.faceDotHeadZone)
      : decoded.rgba;
    const floorSealed = opts.sealChestFloor
      ? sealSeatedChestFloorBridge(noFaceDots, decoded.width, decoded.height)
      : noFaceDots;
    const stripCfg = opts.stripTail ? opts.stripTail(i, cellIdx) : null;
    const cleanRgba = stripCfg
      ? stripRasterTailOpening(floorSealed, decoded.width, decoded.height, stripCfg)
      : floorSealed;

    const rawFrame = bakeCelCellToVectorFrame(cleanRgba, decoded.width, decoded.height, {
      frameNumber: i + 1,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.85,
      floorBaselineY: 136,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: opts.scaleMultiplier ?? 0.96,
      anchorMode: 'cell-center',
      extractProp: Boolean(opts.extractProp),
    });
    const b = pathBBox(rawFrame.ink);
    if (!b) return rawFrame;
    let s = 1;
    if (b.w > maxW) s = Math.min(s, maxW / b.w);
    if (b.h > maxH) s = Math.min(s, maxH / b.h);
    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    const scaledMinY = b.cy + (b.minY - b.cy) * s;

    let dy: number;
    if (opts.isFloating) {
      dy = (opts.floatingCenterY ?? 75) - b.cy;
      if (scaledMinY + dy < 12) dy += 12 - (scaledMinY + dy);
      if (scaledMaxY + dy > 130) dy -= scaledMaxY + dy - 130;
    } else {
      dy = 136 - scaledMaxY;
    }
    const dx = 120 - b.cx;
    return shiftScaleFrame(rawFrame, b.cx, b.cy, s, dx, dy);
  });

  return { frames, width: fullDims.width, height: fullDims.height, bytes: stat.size };
}

function loadClip(file: string): BakedAnimationClip {
  return JSON.parse(fs.readFileSync(path.join(SETS_DIR, file), 'utf8')) as BakedAnimationClip;
}

function saveClip(file: string, clip: BakedAnimationClip): void {
  const json = JSON.stringify(clip);
  fs.writeFileSync(path.join(SETS_DIR, file), json, 'utf8');
  console.log(
    `✓ Saved ${file.padEnd(24)} (${clip.frames.length}f @ ${clip.fps}fps, ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`,
  );
}

function makeFloatingFrontTailConfig(root: Vec2): TailWaveConfig {
  return {
    root,
    side: -1,
    length: 58,
    inkRadiusBase: 5.5,
    inkRadiusTip: 4.6,
    inkBorder: 1.9,
    baseAngleDeg: -20,
    midCurlDeg: 58,
    tipCurlDeg: 46,
    waveAmpBaseDeg: 9,
    waveAmpMidDeg: 22,
    waveAmpTipDeg: 34,
    phaseLagRad: 2.55,
    maxY: 133,
    minY: 16,
  };
}

// 1. Idle Floating (Front) — floating.json
function rebuildFloatingFront(): BakedAnimationClip {
  const clip = loadClip('floating.json');
  const n = clip.frames.length;

  const frames = clip.frames.map((raw, i) => {
    const bb = pathBBox(raw.belly);
    const dx = bb ? 120 - bb.cx : 0;
    const f = dx !== 0 ? shiftScaleFrame(raw, 120, 75, 1, dx, 0) : raw;

    const belly = pathBBox(f.belly);
    const hipEdgeX = belly ? belly.minX - 15.0 : 92.5;
    const hipY = belly ? belly.maxY - 3 : 103;
    const topY = belly ? belly.minY - 8 : 42;
    const botY = belly ? belly.maxY + 12 : 116;

    const keepBody = makeHalfPlane(
      { x: hipEdgeX - 0.5, y: 38 },
      { x: hipEdgeX + 2.2, y: 128 },
      { x: 125, y: 80 },
    );
    const stripped = stripTailByHalfPlane(f, keepBody);

    const flankPatch = buildCurvedBackPatch({
      p0: { x: hipEdgeX + 5.0, y: topY + 2 },
      p1: { x: hipEdgeX - 2.2, y: topY + (botY - topY) * 0.36 },
      p2: { x: hipEdgeX - 5.5, y: topY + (botY - topY) * 0.74 },
      p3: { x: hipEdgeX + 4.5, y: botY },
      innerX: hipEdgeX + 12.0,
      inkBorder: 2.1,
      outwardSide: -1,
    });
    const rounded = unionBackPatchIntoFrame(stripped, flankPatch);

    const phase = (i / n) * Math.PI * 2;
    const cfg = makeFloatingFrontTailConfig({ x: hipEdgeX + 1.5, y: hipY });
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    return {
      ...rebuilt,
      n: i + 1,
      sh: [120, 141.5, 34, 4.6] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    ...clip,
    fps: 12,
    loopRange: [0, frames.length - 1],
    frames,
  };
  saveClip('floating.json', next);
  return next;
}

// 2. Float Walk (Front) — walkFrontSmall.json (DREAMY WEIGHTLESS GLIDE!)
function rebuildFloatWalkFront(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'float_walk_front_glide_1796991106054.jpg');
  const order = Array.from({ length: 16 }, (_, i) => i);

  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 4,
    isFloating: true,
    maxW: 120,
    maxH: 108,
    scaleMultiplier: 1.04,
    inset: 0.02,
    floatingCenterY: 75,
    stripTail: () => ({
      openRadiusPx: 9.0,
      inkRimPx: 2.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x < b.minX + w * 0.56 && y > b.minY + h * 0.28;
      },
    }),
  });

  const n = baked.frames.length;
  const frames = baked.frames.map((raw, i) => {
    const phase = (i / n) * Math.PI * 2;
    const bb = pathBBox(raw.belly);
    const ib = pathBBox(raw.ink);

    const baseScale = bb && bb.h > 10 ? Math.min(1.12, Math.max(0.9, 51 / bb.h)) : 1.0;

    // Dreamy zero-gravity buoyant glide (NO stiff walking steps!)
    const bobY = -4.2 * Math.sin(phase);
    const swayX = 1.6 * Math.cos(phase);
    const tiltDeg = 8.5 + 3.2 * Math.sin(phase - 0.55);
    const breathY = 1 + 0.02 * Math.cos(phase);
    const breathX = 1 - 0.014 * Math.cos(phase);

    const dx = (bb ? 120 - bb.cx : ib ? 120 - ib.cx : 0) + swayX;
    const dy = (bb ? 79 - bb.cy : ib ? 74 - ib.cy : 0) + bobY;

    const floated = shiftScaleFrame(
      raw,
      bb?.cx ?? ib?.cx ?? 120,
      bb?.cy ?? ib?.cy ?? 75,
      baseScale * breathX,
      dx,
      dy,
      baseScale * breathY,
      tiltDeg,
    );

    const fBelly = pathBBox(floated.belly);
    const fInk = pathBBox(floated.ink);
    const hipX = fInk ? fInk.minX + 6.5 : fBelly ? fBelly.minX - 11 : 98;
    const hipY = fBelly ? fBelly.maxY - 2 : 102;

    const cfg: TailWaveConfig = {
      root: { x: hipX, y: hipY },
      side: -1,
      length: 62,
      inkRadiusBase: 5.5,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: -12,
      midCurlDeg: 44,
      tipCurlDeg: 48,
      waveAmpBaseDeg: 10,
      waveAmpMidDeg: 24,
      waveAmpTipDeg: 36,
      phaseLagRad: 2.6,
      maxY: 132,
      minY: 18,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const withTail = attachSilkyTailOnly(floated, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    return {
      ...withTail,
      n: i + 1,
      sh: [r1(120 + swayX * 0.5), 141.5, r1(34 - Math.sin(phase) * 2.4), 4.6] as [
        number,
        number,
        number,
        number,
      ],
    };
  });

  const next: BakedAnimationClip = {
    id: 'cat-walk-front-small',
    setId: 'floating',
    name: 'Float Walk (Front)',
    role: 'loop',
    subtitle: '16f dreamy weightless front-facing floating glide with tucked paws & silky breeze tail',
    fps: 14,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 62,
    loopRange: [0, frames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames,
  };
  saveClip('walkFrontSmall.json', next);
  return next;
}

// 3. Float Walk to Front Idle — floatWalkToFront.json
function rebuildFloatWalkToFront(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'float_walk_to_front_1796979433090.jpg');
  const cellOrder = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11];

  const baked = bakeGridCellsZeroCrop(sheetPath, cellOrder, {
    gridRows: 4,
    gridCols: 4,
    isFloating: true,
    maxW: 162,
    maxH: 108,
    scaleMultiplier: 1.02,
    inset: 0.02,
    floatingCenterY: 75,
    stripTail: (frameIdx) => ({
      openRadiusPx: frameIdx <= 4 ? 8.2 : 8.8,
      inkRimPx: 2.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        if (frameIdx <= 2) {
          return x < b.minX + w * 0.36 && y < b.minY + h * 0.54;
        }
        if (frameIdx <= 4) {
          return x < b.minX + w * 0.42 && y < b.minY + h * 0.62;
        }
        return x < b.minX + w * 0.5 && y > b.minY + h * 0.28;
      },
    }),
  });

  const floatingFront = loadClip('floating.json');
  const targetFrontF0 = floatingFront.frames[0];
  const targetBelly = pathBBox(targetFrontF0.belly);
  const targetTailCfg = makeFloatingFrontTailConfig({
    x: (targetBelly ? targetBelly.minX - 15.0 : 92.5) + 1.5,
    y: targetBelly ? targetBelly.maxY - 3 : 103,
  });
  const endSpine = buildTravelingWaveSpine(targetTailCfg, 0, 30);

  const total = baked.frames.length;
  const processed: BakedVectorFrame[] = baked.frames.map((raw, i) => {
    const t = i / total;
    const ease = t * t * (3 - 2 * t);

    const ib = pathBBox(raw.ink);
    const bb = pathBBox(raw.belly);
    const rawDx = bb && i >= 5 ? 120 - bb.cx : ib ? 120 - ib.cx : 0;
    const uprightScale =
      i >= 6 && bb && bb.h > 10 ? Math.min(1.06, Math.max(0.92, 54 / bb.h)) : 1.0;
    const desiredCy = i >= 6 && bb ? 78 : 75;
    const rawDy = i >= 6 && bb ? desiredCy - bb.cy : ib ? 75 - ib.cy : 0;

    const f = shiftScaleFrame(
      raw,
      bb?.cx ?? ib?.cx ?? 120,
      bb?.cy ?? ib?.cy ?? 75,
      uprightScale,
      rawDx,
      rawDy,
    );

    const fInk = pathBBox(f.ink);
    const fBelly = pathBBox(f.belly);

    let hipRoot: Vec2;
    if (i <= 2) {
      const rumpBand = bandXStats(f.ink, (fInk?.minY ?? 45) + 8, (fInk?.minY ?? 45) + 36);
      hipRoot = {
        x: (rumpBand?.minX ?? (fInk?.minX ?? 60) + 14) + 8,
        y: (fInk?.minY ?? 48) + (fInk?.h ?? 54) * 0.34,
      };
    } else if (i <= 4) {
      const rumpBand = bandXStats(f.ink, (fInk?.minY ?? 40) + 20, (fInk?.maxY ?? 110) - 18);
      hipRoot = {
        x: (rumpBand?.minX ?? (fInk?.minX ?? 68) + 10) + 9,
        y: (fInk?.minY ?? 40) + (fInk?.h ?? 75) * 0.56,
      };
    } else {
      hipRoot = {
        x: (fInk?.minX ?? 90) + 7.5,
        y: fBelly ? fBelly.maxY - 3 : 103,
      };
    }

    const horizCfg: TailWaveConfig = {
      root: hipRoot,
      side: -1,
      length: 58,
      inkRadiusBase: 5.4,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: 18,
      midCurlDeg: -34,
      tipCurlDeg: 42,
      waveAmpBaseDeg: 6,
      waveAmpMidDeg: 14,
      waveAmpTipDeg: 22,
      phaseLagRad: 2.2,
      maxY: 132,
      minY: 16,
    };
    const uprightCfg = makeFloatingFrontTailConfig(hipRoot);
    const sHoriz = buildTravelingWaveSpine(horizCfg, ease * 1.1, 30);
    const sUpright = buildTravelingWaveSpine(uprightCfg, (ease - 1) * 0.65, 30);
    const spine =
      i >= 9 ? blendSpines(sUpright, endSpine, (i - 8) / 3) : blendSpines(sHoriz, sUpright, ease);

    const rebuilt = attachSilkyTailOnly(f, {
      spine,
      inkRadiusBase: 5.5,
      inkRadiusTip: 4.6,
      inkBorder: 1.9,
    });

    return {
      ...rebuilt,
      n: i + 1,
      sh: [120, 141.5, r1(46 - ease * 12), 4.6] as [number, number, number, number],
    };
  });

  processed.push({
    ...targetFrontF0,
    n: processed.length + 1,
    sh: [120, 141.5, 34, 4.6],
  });

  const clip: BakedAnimationClip = {
    id: 'cat-float-walk-to-front',
    setId: 'floating',
    name: 'Float Walk to Front Idle',
    role: 'transition-out',
    subtitle:
      '12f fluid aerial turn from horizontal Float Walk into Idle Floating (Front) with plush un-cropped body',
    fps: 18,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 26,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: processed,
  };
  saveClip('floatWalkToFront.json', clip);
  return clip;
}

/** Builds smooth crisp vector terracotta purr-waves + mini heart floating above the kneading cat. */
function makePurrWavesAndHeartProp(headCx: number, headTopY: number, phase: number): string {
  const floatY = Math.sin(phase * 2) * 1.6;
  const pulse = 1 + Math.sin(phase * 2 + 0.5) * 0.06;
  const arcX = headCx - 22;
  const arcY = Math.max(14, headTopY - 8 + floatY);
  const heartX = headCx + 21;
  const heartY = Math.max(14, headTopY - 10 + floatY * 0.8);

  // Two smooth curved purr vibration wave capsules (upper-left of head)
  const w1 = `M${r1(arcX - 1.5)} ${r1(arcY + 7)} C${r1(arcX - 4.2)} ${r1(arcY + 3.2)} ${r1(arcX - 2.6)} ${r1(arcY - 1.4)} ${r1(arcX + 2.2)} ${r1(arcY - 4.0)} C${r1(arcX + 3.6)} ${r1(arcY - 4.6)} ${r1(arcX + 4.8)} ${r1(arcY - 3.0)} ${r1(arcX + 3.4)} ${r1(arcY - 2.0)} C${r1(arcX - 0.3)} ${r1(arcY + 0.1)} ${r1(arcX - 1.5)} ${r1(arcY + 3.2)} ${r1(arcX + 0.4)} ${r1(arcY + 5.8)} C${r1(arcX + 1.2)} ${r1(arcY + 7.1)} ${r1(arcX - 0.6)} ${r1(arcY + 8.1)} ${r1(arcX - 1.5)} ${r1(arcY + 7)}Z`;
  const w2 = `M${r1(arcX + 4.4)} ${r1(arcY + 9.2)} C${r1(arcX + 2.4)} ${r1(arcY + 6.4)} ${r1(arcX + 3.6)} ${r1(arcY + 3.2)} ${r1(arcX + 7.2)} ${r1(arcY + 1.2)} C${r1(arcX + 8.4)} ${r1(arcY + 0.6)} ${r1(arcX + 9.4)} ${r1(arcY + 2.0)} ${r1(arcX + 8.2)} ${r1(arcY + 2.9)} C${r1(arcX + 5.6)} ${r1(arcY + 4.4)} ${r1(arcX + 4.7)} ${r1(arcY + 6.5)} ${r1(arcX + 6.1)} ${r1(arcY + 8.3)} C${r1(arcX + 6.8)} ${r1(arcY + 9.4)} ${r1(arcX + 5.2)} ${r1(arcY + 10.2)} ${r1(arcX + 4.4)} ${r1(arcY + 9.2)}Z`;

  // Crisp smooth floating mini heart (upper-right of head)
  const hs = 5.4 * pulse;
  const heart = `M${r1(heartX)} ${r1(heartY + hs * 0.95)} C${r1(heartX - hs * 1.15)} ${r1(heartY + hs * 0.18)} ${r1(heartX - hs * 1.2)} ${r1(heartY - hs * 0.72)} ${r1(heartX - hs * 0.45)} ${r1(heartY - hs * 0.85)} C${r1(heartX - hs * 0.1)} ${r1(heartY - hs * 0.9)} ${r1(heartX)} ${r1(heartY - hs * 0.45)} ${r1(heartX)} ${r1(heartY - hs * 0.45)} C${r1(heartX)} ${r1(heartY - hs * 0.45)} ${r1(heartX + hs * 0.1)} ${r1(heartY - hs * 0.9)} ${r1(heartX + hs * 0.45)} ${r1(heartY - hs * 0.85)} C${r1(heartX + hs * 1.2)} ${r1(heartY - hs * 0.72)} ${r1(heartX + hs * 1.15)} ${r1(heartY + hs * 0.18)} ${r1(heartX)} ${r1(heartY + hs * 0.95)}Z`;

  return `${w1} ${w2} ${heart}`;
}

// 4. Happy Purr & Knead — happyPurr.json
function rebuildHappyPurr(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'happy_purr_knead_v2_1797013740556.jpg');
  // 24f full 4x6 biscuit-kneading & purring cycle on squishy terracotta cushion
  const order = Array.from({ length: 24 }, (_, i) => i);

  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 6,
    isFloating: false,
    maxW: 164,
    maxH: 108,
    scaleMultiplier: 1.0,
    autoSegment: true,
    extractProp: true,
    faceDotHeadZone: (rx, ry) => rx >= 0.46 && rx <= 0.86 && ry >= 0.14 && ry <= 0.56,
    stripTail: () => ({
      openRadiusPx: 9.2,
      inkRimPx: 2.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x < b.minX + w * 0.27 && y > b.minY + h * 0.12;
      },
    }),
  });

  const aligned = baked.frames.map((raw) => {
    const cleanCoatRings = parsePathToRings(raw.coat, 4).filter((r) => getRingBBox(r).area >= 18);
    const cleanBellyRings = parsePathToRings(raw.belly, 4).filter((r) => getRingBBox(r).area >= 30);
    const sanitized: BakedVectorFrame = {
      ...raw,
      coat: cleanCoatRings.length > 0 ? ringsToSvgPath(cleanCoatRings, 0.22) : raw.coat,
      belly: cleanBellyRings.length > 0 ? ringsToSvgPath(cleanBellyRings, 0.22) : raw.belly,
    };
    const ib = pathBBox(sanitized.ink);
    const pb = pathBBox(sanitized.prop);
    const anchorX = pb ? pb.maxX - 38 : ib ? ib.cx : 124;
    const dx = 128 - anchorX;
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(sanitized, ib?.cx ?? 120, ib?.cy ?? 92, 1, dx, dy);
  });

  const n = aligned.length;
  const frames = aligned.map((f, i) => {
    const fInk = pathBBox(f.ink);
    const hipBand = bandXStats(f.ink, 110, 132, (fInk?.minX ?? 68) - 2);
    const hipX = hipBand ? hipBand.minX + 7.5 : fInk ? fInk.minX + 8.5 : 80;

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: hipX, y: 122 },
      side: -1,
      length: 58,
      inkRadiusBase: 5.5,
      inkRadiusTip: 4.6,
      inkBorder: 1.9,
      baseAngleDeg: -16,
      midCurlDeg: 58,
      tipCurlDeg: 56,
      waveAmpBaseDeg: 9,
      waveAmpMidDeg: 22,
      waveAmpTipDeg: 34,
      phaseLagRad: 2.5,
      maxY: 134.5,
      minY: 22,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(f, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    const lockDy = rebuilt ? (() => {
      const rb = pathBBox(rebuilt.ink);
      return rb ? 136 - rb.maxY : 0;
    })() : 0;
    const locked =
      Math.abs(lockDy) > 0.05 ? shiftScaleFrame(rebuilt, 120, 95, 1, 0, lockDy) : rebuilt;

    const headBand = bandXStats(locked.ink, 46, 86, 98);
    const lb = pathBBox(locked.ink);
    const headCx = headBand ? headBand.cx : 138;
    const headTopY = lb ? lb.minY : 52;
    const floatingPurr = makePurrWavesAndHeartProp(headCx, headTopY, phase);

    return {
      ...locked,
      prop: locked.prop ? `${locked.prop} ${floatingPurr}` : floatingPurr,
      n: i + 1,
      sh: [126, 137.4, 54, 5.4] as [number, number, number, number],
    };
  });

  const clip: BakedAnimationClip = {
    id: 'cat-happy-purr',
    setId: 'eyeless-cat-happy-purr',
    name: 'Happy Purr & Knead',
    role: 'loop',
    subtitle:
      '24f cozy biscuit-kneading purr loop on warm terracotta cushion with floating purr waves & silky tail',
    fps: 14,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, frames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#C8704B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 6,
    },
    frames,
  };
  saveClip('happyPurr.json', clip);
  return clip;
}

// 5. Curious Head Tilt — headTiltCurious.json
function rebuildHeadTiltCurious(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'head_tilt_curious_sheet_1797008753742.jpg');
  // 16f seamless loop omitting 13/14/15 (where paw/torso shifts relative to chest bib)
  const order = [4, 3, 1, 0, 1, 3, 5, 7, 9, 11, 10, 8, 7, 12, 5, 6];

  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 4,
    isFloating: false,
    maxW: 162,
    maxH: 108,
    scaleMultiplier: 1.0,
    autoSegment: true,
    sealChestFloor: true,
    stripTail: () => ({
      openRadiusPx: 9.0,
      inkRimPx: 2.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x < b.minX + w * 0.44 && y > b.minY + h * 0.14;
      },
    }),
  });

  const aligned = baked.frames.map((raw) => {
    const cleanBelly = keepPrimaryChestBellyOnly(raw.belly, raw.ink);
    const sanitized = { ...raw, belly: cleanBelly };
    const bb = pathBBox(cleanBelly);
    const ib = pathBBox(sanitized.ink);
    const dx = bb ? 129 - bb.cx : ib ? 120 - ib.cx : 0;
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(sanitized, ib?.cx ?? 120, ib?.cy ?? 90, 1, dx, dy);
  });

  const n = aligned.length;
  const frames = aligned.map((f, i) => {
    const fInk = pathBBox(f.ink);
    const hipBand = bandXStats(f.ink, 112, 134, (fInk?.minX ?? 88) - 2);
    const hipX = hipBand ? hipBand.minX + 7.5 : fInk ? fInk.minX + 8.5 : 98;

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: hipX, y: 124 },
      side: -1,
      length: 58,
      inkRadiusBase: 5.4,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: -16,
      midCurlDeg: 54,
      tipCurlDeg: 54,
      waveAmpBaseDeg: 8,
      waveAmpMidDeg: 20,
      waveAmpTipDeg: 32,
      phaseLagRad: 2.5,
      maxY: 134.5,
      minY: 24,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(f, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    const pawNums = (rebuilt.ink.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    let pawMaxY = -Infinity;
    for (let k = 0; k + 1 < pawNums.length; k += 2) {
      if (pawNums[k] >= 104 && pawNums[k] <= 156 && pawNums[k + 1] > pawMaxY) {
        pawMaxY = pawNums[k + 1];
      }
    }
    const snapDy = Number.isFinite(pawMaxY) ? 136 - pawMaxY : 0;
    const locked =
      Math.abs(snapDy) > 0.05 ? shiftScaleFrame(rebuilt, 120, 95, 1, 0, snapDy) : rebuilt;

    return {
      ...locked,
      n: i + 1,
      sh: [122, 137.4, 40, 5.2] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    id: 'cat-head-tilt-curious',
    setId: 'eyeless-cat-curious',
    name: 'Curious Head Tilt',
    role: 'loop',
    subtitle: '16f floor-locked seated curious head-tilt loop with plump un-notched back & silky tail',
    fps: 10,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, frames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames,
  };
  saveClip('headTiltCurious.json', next);
  return next;
}

// 6. Belly Rub — idleBellyRub.json (26f: 5f flop + fresh 16f uncut belly_rub_v2 loop + 5f upright roll)
function rebuildBellyRub(): BakedAnimationClip {
  const existing = loadClip('idleBellyRub.json');
  const entryFrames = existing.frames.slice(0, 5).map((raw, i) => {
    const ib = pathBBox(raw.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    const locked = Math.abs(dy) > 0.05 ? shiftScaleFrame(raw, 120, 95, 1, 0, dy) : raw;
    return { ...locked, n: i + 1 };
  });
  const exitFrames = existing.frames.slice(21, 26).map((raw, idx) => {
    const ib = pathBBox(raw.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    const locked = Math.abs(dy) > 0.05 ? shiftScaleFrame(raw, 120, 95, 1, 0, dy) : raw;
    return { ...locked, n: 22 + idx };
  });

  const sheetPath = path.join(IMG_DIR, 'belly_rub_v2_1797013740814.jpg');
  const order = Array.from({ length: 16 }, (_, i) => i);
  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 4,
    isFloating: false,
    maxW: 160,
    maxH: 102,
    scaleMultiplier: 0.96,
    autoSegment: true,
    faceDotHeadZone: (rx, ry) => rx >= 0.14 && rx <= 0.44 && ry >= 0.16 && ry <= 0.56,
    stripTail: () => ({
      openRadiusPx: 8.6,
      inkRimPx: 2.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return (
          (x > b.minX + w * 0.79 && y > b.minY + h * 0.36) ||
          (x > b.minX + w * 0.72 && y > b.minY + h * 0.74)
        );
      },
    }),
  });

  const loopLen = baked.frames.length;
  const loopFrames: BakedVectorFrame[] = baked.frames.map((raw, li) => {
    const cleanBellyRings = parsePathToRings(raw.belly, 4).filter((r) => getRingBBox(r).area >= 120);
    const cleanCoatRings = parsePathToRings(raw.coat, 4).filter((r) => getRingBBox(r).area >= 14);
    const sanitized: BakedVectorFrame = {
      ...raw,
      belly: cleanBellyRings.length > 0 ? ringsToSvgPath(cleanBellyRings, 0.22) : raw.belly,
      coat: cleanCoatRings.length > 0 ? ringsToSvgPath(cleanCoatRings, 0.22) : raw.coat,
    };

    const ib = pathBBox(sanitized.ink);
    const bb = pathBBox(sanitized.belly);
    const dx = bb ? 114 - bb.cx : ib ? 110 - ib.cx : 0;
    const dy = ib ? 136 - ib.maxY : 0;
    const aligned = shiftScaleFrame(sanitized, ib?.cx ?? 120, ib?.cy ?? 95, 1, dx, dy);

    const aInk = pathBBox(aligned.ink);
    const hipRightBand = bandXStats(aligned.ink, 114, 131);
    const hipRightX = hipRightBand ? hipRightBand.maxX - 5.5 : aInk ? aInk.maxX - 8 : 148;

    const phase = (li / loopLen) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: hipRightX, y: 121 },
      side: 1,
      length: 55,
      inkRadiusBase: 5.4,
      inkRadiusTip: 4.5,
      inkBorder: 1.9,
      baseAngleDeg: -14,
      midCurlDeg: 56,
      tipCurlDeg: 52,
      waveAmpBaseDeg: 10,
      waveAmpMidDeg: 24,
      waveAmpTipDeg: 35,
      phaseLagRad: 2.55,
      maxY: 134.5,
      minY: 40,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);
    const rebuilt = attachSilkyTailOnly(aligned, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    const rb = pathBBox(rebuilt.ink);
    const lockDy = rb ? 136 - rb.maxY : 0;
    const locked =
      Math.abs(lockDy) > 0.05 ? shiftScaleFrame(rebuilt, 120, 95, 1, 0, lockDy) : rebuilt;

    return {
      ...locked,
      n: 6 + li,
      sh: [115, 137.4, 48, 5.2] as [number, number, number, number],
    };
  });

  const frames: BakedVectorFrame[] = [...entryFrames, ...loopFrames, ...exitFrames];

  const next: BakedAnimationClip = {
    ...existing,
    fps: 13,
    subtitle:
      '26f smooth flop, 16f seamless un-cut belly-up paw-kicking bliss loop with rounded hind legs & silky tail, and single roll upright',
    poseHolds: [
      { startIndex: 8, endIndex: 12, rateMul: 0.72, label: 'Happy Belly Bliss' },
      { startIndex: 14, endIndex: 18, rateMul: 0.72, label: 'Playful Paw Kicks' },
    ],
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames,
  };
  saveClip('idleBellyRub.json', next);
  return next;
}

// 7. Idle Pointing Loop — idlePointing.json
function rebuildIdlePointing(): BakedAnimationClip {
  const clip = loadClip('idlePointing.json');
  const n = clip.frames.length;

  const frames = clip.frames.map((raw, i) => {
    const ib = pathBBox(raw.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    const f = dy !== 0 ? shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 90, 1, 0, dy) : raw;

    const keepBody = makeHalfPlane({ x: 96, y: 38 }, { x: 92, y: 136 }, { x: 134, y: 90 });
    const stripped = stripTailByHalfPlane(f, keepBody);

    const shoulderBand = bandXStats(stripped.ink, 56, 74, 88);
    const shoulderX = shoulderBand ? Math.max(94, Math.min(106, shoulderBand.minX)) : 98;
    const floorLeftBand = bandXStats(stripped.ink, 124, 136, 88);
    const cutFloorX = floorLeftBand ? Math.max(90, Math.min(100, floorLeftBand.minX)) : 92;

    const haunchPatch = buildCurvedBackPatch({
      p0: { x: shoulderX + 4.5, y: 58 },
      p1: { x: shoulderX - 11.0, y: 78 },
      p2: { x: cutFloorX - 14.5, y: 112 },
      p3: { x: cutFloorX - 3.5, y: 135.8 },
      innerX: Math.max(shoulderX, cutFloorX) + 14.0,
      inkBorder: 2.1,
      outwardSide: -1,
    });
    const rounded = unionBackPatchIntoFrame(stripped, haunchPatch);

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: cutFloorX - 1.5, y: 124 },
      side: -1,
      length: 60,
      inkRadiusBase: 5.5,
      inkRadiusTip: 4.6,
      inkBorder: 1.9,
      baseAngleDeg: -16,
      midCurlDeg: 56,
      tipCurlDeg: 54,
      waveAmpBaseDeg: 9,
      waveAmpMidDeg: 22,
      waveAmpTipDeg: 35,
      phaseLagRad: 2.55,
      maxY: 134.5,
      minY: 24,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    return {
      ...rebuilt,
      n: i + 1,
      sh: [120, 137.4, 41, 5.0] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    ...clip,
    fps: 11,
    loopRange: [0, frames.length - 1],
    frames,
  };
  saveClip('idlePointing.json', next);
  return next;
}

// 8. Float Pointing Loop — floatingPointing.json
function rebuildFloatingPointing(): BakedAnimationClip {
  const clip = loadClip('floatingPointing.json');
  const n = clip.frames.length;

  const frames = clip.frames.map((raw, i) => {
    const bb = pathBBox(raw.belly);
    const bMinX = bb ? bb.minX : 106.5;
    const hipY = bb ? bb.maxY - 3 : 102;

    // Slanted half-plane from just outside left cheek (below ear) to left foot tip:
    // cleanly removes any legacy square shoulder shelf or flat vertical edge while keeping ear & feet intact.
    const keepBody = makeHalfPlane(
      { x: bMinX - 8.2, y: 44 },
      { x: bMinX - 13.8, y: 124 },
      { x: 128, y: 80 },
    );
    const stripped = stripTailByHalfPlane(raw, keepBody);

    // Smooth symmetric plush left flank sweeping organically from left cheek -> shoulder -> rounded hip -> ankle
    const flankPatch = buildCurvedBackPatch({
      p0: { x: bMinX - 5.5, y: 40 },
      p1: { x: bMinX - 18.0, y: 58 },
      p2: { x: bMinX - 21.5, y: 92 },
      p3: { x: bMinX - 10.5, y: 118 },
      innerX: bMinX + 4.0,
      inkBorder: 2.1,
      outwardSide: -1,
    });
    const rounded = unionBackPatchIntoFrame(stripped, flankPatch);

    const phase = (i / n) * Math.PI * 2;
    const cfg = makeFloatingFrontTailConfig({ x: bMinX - 13.5, y: hipY });
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    return {
      ...rebuilt,
      n: i + 1,
      sh: [120, 141.5, 34, 4.6] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    ...clip,
    fps: 11,
    loopRange: [0, frames.length - 1],
    frames,
  };
  saveClip('floatingPointing.json', next);
  return next;
}

// 9. Cozy Studying (Study Book) — cozyReading.json
function rebuildCozyReading(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'cozy_reading_sheet_1797008727953.jpg');
  const order = Array.from({ length: 16 }, (_, i) => i);

  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 4,
    isFloating: false,
    maxW: 162,
    maxH: 102,
    scaleMultiplier: 0.96,
    autoSegment: true,
    extractProp: true,
    stripTail: () => ({
      openRadiusPx: 9.8,
      inkRimPx: 2.6,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x < b.minX + w * 0.42 && y > b.minY + h * 0.12;
      },
    }),
  });

  const aligned = baked.frames.map((raw) => {
    const ib = pathBBox(raw.ink);
    const pb = pathBBox(raw.prop);
    // Keep body+book centered cleanly inside 0..240 (`x ~ 58..198`) so silky tail fits inside x >= 14
    const bodyCenterX = pb ? pb.maxX - 66 : ib ? ib.cx : 120;
    const dx = 132 - bodyCenterX;
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 100, 1, dx, dy);
  });

  const n = aligned.length;
  const frames = aligned.map((f, i) => {
    const fInk = pathBBox(f.ink);
    const rumpBand = bandXStats(f.ink, 108, 134, (fInk?.minX ?? 50) - 2);
    const rootX = rumpBand ? rumpBand.minX + 7.5 : fInk ? fInk.minX + 8.5 : 70;

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: rootX, y: 124 },
      side: -1,
      length: 52,
      inkRadiusBase: 5.3,
      inkRadiusTip: 4.4,
      inkBorder: 1.9,
      baseAngleDeg: -14,
      midCurlDeg: 54,
      tipCurlDeg: 52,
      waveAmpBaseDeg: 6,
      waveAmpMidDeg: 18,
      waveAmpTipDeg: 30,
      phaseLagRad: 2.5,
      maxY: 134.5,
      minY: 44,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 28);

    const rebuilt = attachSilkyTailOnly(f, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    // Keep white book pages + chest accent intact while stripping any spurious low underside sliver
    const cleanBellyRings = parsePathToRings(rebuilt.belly, 5).filter((r) => {
      const bb = getRingBBox(r);
      return !(bb.maxX < 135 && bb.minY >= 122);
    });

    return {
      ...rebuilt,
      belly: cleanBellyRings.length > 0 ? ringsToSvgPath(cleanBellyRings, 0.2) : undefined,
      n: i + 1,
      sh: [130, 137.4, 58, 5.2] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    id: 'cat-cozy-reading',
    setId: 'eyeless-cat-study',
    name: 'Cozy Studying',
    role: 'loop',
    subtitle: '16f cozy lying book-study loop with smooth cat-loaf back & silky tail wag',
    fps: 10,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, frames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#C8704B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames,
  };
  saveClip('cozyReading.json', next);
  return next;
}

function updateHeroManifest(
  updatedClips: Array<{ clip: BakedAnimationClip; family: string; fileName: string; heroIdx?: number }>,
) {
  const manifest = JSON.parse(fs.readFileSync(HERO_MANIFEST_PATH, 'utf8')) as Array<
    Record<string, unknown>
  >;

  const byId = new Map(updatedClips.map((u) => [u.clip.id, u]));

  const nextManifest = manifest.map((entry) => {
    const id = String(entry.id);
    const upd = byId.get(id);
    if (!upd) return entry;
    const { clip, family, fileName, heroIdx } = upd;
    const idx =
      heroIdx ?? Math.min(Math.floor(clip.frames.length * 0.35), clip.frames.length - 1);
    return {
      ...entry,
      id: clip.id,
      group: family,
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
      heroFrame: clip.frames[idx] ?? clip.frames[0],
      byteSize: Buffer.byteLength(JSON.stringify(clip), 'utf8'),
    };
  });

  fs.writeFileSync(HERO_MANIFEST_PATH, JSON.stringify(nextManifest, null, 2), 'utf8');
  console.log(`✓ Updated heroManifest.json (${nextManifest.length} baked clips)`);
}

function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg
    ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim()))
    : null;
  const shouldRun = (key: string) => !onlySet || onlySet.has(key);

  const updates: Array<{
    clip: BakedAnimationClip;
    family: string;
    fileName: string;
    heroIdx?: number;
  }> = [];

  if (shouldRun('floating'))
    updates.push({ clip: rebuildFloatingFront(), family: 'floating', fileName: 'floating.json', heroIdx: 4 });
  if (shouldRun('walkFrontSmall'))
    updates.push({
      clip: rebuildFloatWalkFront(),
      family: 'floating',
      fileName: 'walkFrontSmall.json',
      heroIdx: 4,
    });
  if (shouldRun('floatWalkToFront'))
    updates.push({
      clip: rebuildFloatWalkToFront(),
      family: 'floating',
      fileName: 'floatWalkToFront.json',
      heroIdx: 5,
    });
  if (shouldRun('happyPurr'))
    updates.push({ clip: rebuildHappyPurr(), family: 'idle', fileName: 'happyPurr.json', heroIdx: 5 });
  if (shouldRun('headTiltCurious'))
    updates.push({
      clip: rebuildHeadTiltCurious(),
      family: 'idle',
      fileName: 'headTiltCurious.json',
      heroIdx: 6,
    });
  if (shouldRun('idleBellyRub'))
    updates.push({
      clip: rebuildBellyRub(),
      family: 'idle',
      fileName: 'idleBellyRub.json',
      heroIdx: 11,
    });
  if (shouldRun('idlePointing'))
    updates.push({
      clip: rebuildIdlePointing(),
      family: 'idle',
      fileName: 'idlePointing.json',
      heroIdx: 4,
    });
  if (shouldRun('floatingPointing'))
    updates.push({
      clip: rebuildFloatingPointing(),
      family: 'floating',
      fileName: 'floatingPointing.json',
      heroIdx: 4,
    });
  if (shouldRun('cozyReading'))
    updates.push({
      clip: rebuildCozyReading(),
      family: 'actions',
      fileName: 'cozyReading.json',
      heroIdx: 4,
    });

  updateHeroManifest(updates);
}

main();
