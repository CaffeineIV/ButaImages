/**
 * 60fps Smooth Cubic-Bezier & Two-Tone Rim-Locked Animation Suite Baker
 *
 * Rebuilds/upgrades 13 Eyeless Cat animations at 60fps with corner-preserving C1 Cubic Beziers,
 * Two-Tone Rim Highlight Lock (zero flickering dark back discoloration), clean tail grafting,
 * and vertex-aligned 60fps sub-frame interpolation:
 *
 *   Fixed & Upgraded Reaction Emotes (6):
 *     1. Annoyed Grumpy Puff  (cat-annoyed)       — clean rebuild from annoyed_laughing_clean_sheet
 *     2. Laughing Hard        (cat-laughing)      — clean rebuild from annoyed_laughing_clean_sheet
 *     3. Crying Sad Sob       (cat-crying)        — rim-locked anti-blotch rebuild from crying_sad_30f_sheet
 *     4. Confused Meow        (cat-confused-meow) — rim-locked 60fps upgrade from confused_meow_v2_sheet
 *     5. Happy Happy Bounce   (cat-happy-happy)   — 60fps smooth cubic upgrade
 *     6. Nya Cat Dance        (cat-nya-dance)     — 60fps smooth cubic upgrade
 *
 *   Upgraded Locomotion (1):
 *     7. Floating Walk (Front) (cat-walk-front-small) — 60fps smooth cubic upgrade
 *
 *   6 New Nano Banana 3 Animations (6):
 *     8.  Page-Builder Hammering Loop (cat-page-builder)
 *     9.  Celebration / Quiz Streak Cheer (cat-celebrate)
 *     10. Dizzy / Overload Wobble (cat-dizzy)
 *     11. Sleepy Yawn & Stretch (cat-sleepy-yawn)
 *     12. Peek-a-Boo / Edge Curious (cat-peek-a-boo)
 *     13. Proud Head-Nod / Applause (cat-proud-applause)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  maskToSvgPath,
  type BakedAnimationClip,
  type BakedVectorFrame,
} from '../src/engine/animationSetBaker';
import {
  buildRimLockedCoatAndShadeMasks,
  smoothFrameToCubicBeziers,
  temporallyLockShadeMasks,
  upsampleFramesTo60fps,
} from '../src/engine/smoothCurveEngine';
import {
  attachSilkyTailOnly,
  buildTravelingWaveSpine,
  parsePathToRings,
  ringsToSvgPath,
  type TailWaveConfig,
  type Vec2,
} from './lib/silkyTailEngine';

const SETS_DIR = path.resolve(process.cwd(), 'src/data/mascotSets');
const IMG_DIR = path.resolve(process.cwd(), 'src/assets/images');
const HERO_MANIFEST_PATH = path.join(SETS_DIR, 'heroManifest.json');

function r1(v: number): number {
  const rounded = Math.round(v * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function evalSmoothWindow(t: number, riseStart: number, riseEnd: number, fallStart: number, fallEnd: number): number {
  return smoothstep(riseStart, riseEnd, t) * (1 - smoothstep(fallStart, fallEnd, t));
}

function pathBBox(d: string | undefined): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
} | null {
  const rings = parsePathToRings(d, 4);
  if (rings.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rings) {
    for (const p of r) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!isFinite(minX)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    w: maxX - minX,
    h: maxY - minY,
  };
}

function bandXStats(d: string | undefined, yMin: number, yMax: number): { minX: number; maxX: number; cx: number } | null {
  const rings = parsePathToRings(d, 5);
  let minX = Infinity;
  let maxX = -Infinity;
  for (const r of rings) {
    for (const p of r) {
      if (p.y >= yMin && p.y <= yMax) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
    }
  }
  if (!isFinite(minX)) return null;
  return { minX, maxX, cx: (minX + maxX) * 0.5 };
}

function shiftScalePath(
  d: string | undefined,
  pivotX: number,
  pivotY: number,
  sx: number,
  dx: number,
  dy: number,
  sy = sx,
  rotDeg = 0,
): string | undefined {
  if (!d) return undefined;
  const rings = parsePathToRings(d, 5);
  if (rings.length === 0) return d;
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const out = rings.map((r) =>
    r.map((p) => {
      const lx = (p.x - pivotX) * sx;
      const ly = (p.y - pivotY) * sy;
      return {
        x: pivotX + lx * cos - ly * sin + dx,
        y: pivotY + lx * sin + ly * cos + dy,
      };
    }),
  );
  return ringsToSvgPath(out, 0.22);
}

function shiftScaleFrame(
  frame: BakedVectorFrame,
  pivotX: number,
  pivotY: number,
  sx: number,
  dx: number,
  dy: number,
  sy = sx,
  rotDeg = 0,
): BakedVectorFrame {
  return {
    ...frame,
    ink: shiftScalePath(frame.ink, pivotX, pivotY, sx, dx, dy, sy, rotDeg) ?? frame.ink,
    coat: shiftScalePath(frame.coat, pivotX, pivotY, sx, dx, dy, sy, rotDeg) ?? frame.coat,
    shade: shiftScalePath(frame.shade, pivotX, pivotY, sx, dx, dy, sy, rotDeg),
    belly: shiftScalePath(frame.belly, pivotX, pivotY, sx, dx, dy, sy, rotDeg),
    ear: shiftScalePath(frame.ear, pivotX, pivotY, sx, dx, dy, sy, rotDeg),
    prop: shiftScalePath(frame.prop, pivotX, pivotY, sx, dx, dy, sy, rotDeg),
  };
}

// ---------------------------------------------------------------------------
// Raster Morphological & Connected-Component Utilities
// ---------------------------------------------------------------------------

function lumOf(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function keepLargestComponent(mask: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const visited = new Uint8Array(n);
  const q = new Int32Array(n);
  let best: number[] = [];

  for (let i = 0; i < n; i++) {
    if (!mask[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = i;
    visited[i] = 1;
    const comp: number[] = [];
    while (head < tail) {
      const idx = q[head++];
      comp.push(idx);
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && mask[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        q[tail++] = idx - 1;
      }
      if (x + 1 < w && mask[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        q[tail++] = idx + 1;
      }
      if (y > 0 && mask[idx - w] && !visited[idx - w]) {
        visited[idx - w] = 1;
        q[tail++] = idx - w;
      }
      if (y + 1 < h && mask[idx + w] && !visited[idx + w]) {
        visited[idx + w] = 1;
        q[tail++] = idx + w;
      }
    }
    if (comp.length > best.length) best = comp;
  }

  const out = new Uint8Array(n);
  for (const idx of best) out[idx] = 1;
  return out;
}

function removeSmallComponents(mask: Uint8Array, w: number, h: number, minPixels: number): Uint8Array {
  const n = w * h;
  const visited = new Uint8Array(n);
  const q = new Int32Array(n);
  const out = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    if (!mask[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = i;
    visited[i] = 1;
    const comp: number[] = [];
    while (head < tail) {
      const idx = q[head++];
      comp.push(idx);
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0 && mask[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        q[tail++] = idx - 1;
      }
      if (x + 1 < w && mask[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        q[tail++] = idx + 1;
      }
      if (y > 0 && mask[idx - w] && !visited[idx - w]) {
        visited[idx - w] = 1;
        q[tail++] = idx - w;
      }
      if (y + 1 < h && mask[idx + w] && !visited[idx + w]) {
        visited[idx + w] = 1;
        q[tail++] = idx + w;
      }
    }
    if (comp.length >= minPixels) {
      for (const idx of comp) out[idx] = 1;
    }
  }
  return out;
}

function sealMaskHoles(mask: Uint8Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const exterior = new Uint8Array(n);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const pushIfZero = (idx: number) => {
    if (!mask[idx] && !exterior[idx]) {
      exterior[idx] = 1;
      q[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfZero(x);
    pushIfZero((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    pushIfZero(y * w);
    pushIfZero(y * w + (w - 1));
  }

  while (head < tail) {
    const idx = q[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushIfZero(idx - 1);
    if (x + 1 < w) pushIfZero(idx + 1);
    if (y > 0) pushIfZero(idx - w);
    if (y + 1 < h) pushIfZero(idx + w);
  }

  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = exterior[i] ? 0 : 1;
  return out;
}

function morphDilateDisk(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const r = Math.max(1, Math.round(radius));
  const out = new Uint8Array(w * h);
  const offsets: Array<[number, number]> = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= radius * radius + 0.5) offsets.push([dx, dy]);
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) out[ny * w + nx] = 1;
      }
    }
  }
  return out;
}

function morphErodeDisk(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const r = Math.max(1, Math.round(radius));
  const out = new Uint8Array(w * h);
  const offsets: Array<[number, number]> = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= radius * radius + 0.5) offsets.push([dx, dy]);
    }
  }
  for (let y = r; y < h - r; y++) {
    const row = y * w;
    for (let x = r; x < w - r; x++) {
      if (!mask[row + x]) continue;
      let ok = true;
      for (const [dx, dy] of offsets) {
        if (!mask[(y + dy) * w + (x + dx)]) {
          ok = false;
          break;
        }
      }
      if (ok) out[row + x] = 1;
    }
  }
  return out;
}

function morphClose1px(mask: Uint8Array, w: number, h: number): Uint8Array {
  return morphErodeDisk(morphDilateDisk(mask, w, h, 1), w, h, 1);
}

function maskBBox(mask: Uint8Array, w: number, h: number): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  cx: number;
  cy: number;
  count: number;
} | null {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      sx += x;
      sy += y;
      count++;
    }
  }
  if (count === 0) return null;
  return { minX, minY, maxX, maxY, cx: sx / count, cy: sy / count, count };
}

/**
 * Cleanly removes raster tails in a specified tail zone using morphological opening
 * + largest-component retention so zero stubby back lumps survive before grafting our silky tail.
 */
function stripRasterTailClean(
  inkMask: Uint8Array,
  w: number,
  h: number,
  opts: {
    openRadiusPx: number;
    inTailZone: (x: number, y: number, b: { minX: number; minY: number; maxX: number; maxY: number }) => boolean;
  },
): Uint8Array {
  const b = maskBBox(inkMask, w, h);
  if (!b) return inkMask;

  // Morphological opening removes thin tails cleanly while preserving the thick plush torso
  const eroded = morphErodeDisk(inkMask, w, h, opts.openRadiusPx);
  const opened = morphDilateDisk(eroded, w, h, opts.openRadiusPx + 0.6);

  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!inkMask[i]) continue;
      if (opts.inTailZone(x, y, b)) {
        if (opened[i]) out[i] = 1;
      } else {
        out[i] = 1;
      }
    }
  }
  return keepLargestComponent(out, w, h);
}

/**
 * Strips subtle floor shadow puddles, pale blue ghost tails, warm sparks/marks, or
 * thin vertical door-edge lines from a cell RGBA buffer prior to silhouette extraction.
 */
function preCleanCellRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  opts?: {
    wipeWarmProps?: boolean;
    wipeBlueDrops?: boolean;
    wipeLeftEdgeLine?: boolean;
    wipeBellyMotionLines?: boolean;
  },
): void {
  // 1. Wipe floor shadow tint (lavender-gray lum 150..238) and optional warm/blue stray marks
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const lum = lumOf(r, g, b);
    const sat = Math.max(r, g, b) - Math.min(r, g, b);

    // Pale lavender floor shadow or ghost artifact
    if (lum >= 145 && lum <= 246 && b - r >= 6 && b >= 145) {
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      continue;
    }

    if (opts?.wipeWarmProps && r - b >= 24 && r >= 120 && lum >= 75) {
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      continue;
    }

    if (opts?.wipeBlueDrops && b - r >= 26 && b >= 140 && lum >= 95) {
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      continue;
    }

    // Stray near-white compression fuzz
    if (lum >= 235 && sat <= 18) {
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
    }
  }

  // 2. For Peek-a-Boo sheet: remove the thin vertical door/wall pole line on the left side
  if (opts?.wipeLeftEdgeLine) {
    for (let x = 0; x < Math.floor(w * 0.34); x++) {
      // Count how many dark pixels exist in this column in the top 30% (where only the pole sits!)
      let topDark = 0;
      const topLimit = Math.floor(h * 0.28);
      for (let y = 2; y < topLimit; y++) {
        const o = (y * w + x) * 4;
        if (lumOf(rgba[o], rgba[o + 1], rgba[o + 2]) < 150) topDark++;
      }
      if (topDark >= Math.floor(topLimit * 0.45)) {
        // Erase this thin pole column (and 1px AA neighbors) ONLY where it's a thin vertical line (<= 4px wide)
        for (let y = 0; y < h; y++) {
          let runW = 0;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            if (nx >= 0 && nx < w) {
              const o = (y * w + nx) * 4;
              if (lumOf(rgba[o], rgba[o + 1], rgba[o + 2]) < 160) runW++;
            }
          }
          if (runW <= 5) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx >= 0 && nx < w) {
                const o = (y * w + nx) * 4;
                rgba[o] = 255;
                rgba[o + 1] = 255;
                rgba[o + 2] = 255;
              }
            }
          }
        }
      }
    }
  }

  // 3. For Proud Applause sheet: wipe tiny dark horizontal clap-motion dashes sitting inside the white chest belly
  if (opts?.wipeBellyMotionLines) {
    const copy = new Uint8ClampedArray(rgba);
    for (let y = Math.floor(h * 0.35); y < Math.floor(h * 0.8); y++) {
      for (let x = Math.floor(w * 0.22); x < Math.floor(w * 0.65); x++) {
        const o = (y * w + x) * 4;
        const lum = lumOf(copy[o], copy[o + 1], copy[o + 2]);
        if (lum >= 165) continue;
        // If surrounded above & below (within +-4px) by pure white belly pixels, it's a tiny floating dash inside the belly!
        const upO = (Math.max(0, y - 4) * w + x) * 4;
        const dnO = (Math.min(h - 1, y + 4) * w + x) * 4;
        const upLum = lumOf(copy[upO], copy[upO + 1], copy[upO + 2]);
        const dnLum = lumOf(copy[dnO], copy[dnO + 1], copy[dnO + 2]);
        if (upLum >= 215 && dnLum >= 215) {
          rgba[o] = 244;
          rgba[o + 1] = 246;
          rgba[o + 2] = 250;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Core Rim-Locked Sheet Cell Baker (Global Sheet Luma + Temporal Shade Lock)
// ---------------------------------------------------------------------------

interface RimLockedBakeOptions {
  rows: number;
  cols: number;
  /** Target rendered body height in canonical 240x150 viewBox (default 106) */
  targetBodyH?: number;
  /** Horizontal anchor X in viewBox (default 114) */
  anchorX?: number;
  /** Floor Y in viewBox (default 136) */
  floorY?: number;
  /** Extract warm chromatic prop (e.g. mallet) into frame.prop */
  extractWarmProp?: boolean;
  /** Keep subtle temporally-locked two-tone shade layer? */
  extractShadeLayer?: boolean;
  /** Preserve narrow anatomical creases inside coat? */
  preserveNarrowCreases?: boolean;
  /** Outline thickness in source pixels (default 2) */
  outlinePx?: number;
  /** Pre-clean flags */
  preClean?: {
    wipeWarmProps?: boolean;
    wipeBlueDrops?: boolean;
    wipeLeftEdgeLine?: boolean;
    wipeBellyMotionLines?: boolean;
  };
  /** Optional raster tail stripper */
  stripTail?: {
    openRadiusPx: number;
    inTailZone: (x: number, y: number, b: { minX: number; minY: number; maxX: number; maxY: number }) => boolean;
  };
  /** Align left edge instead of center (for Peek-a-Boo) */
  alignLeftX?: number;
}

interface SheetBakeResult {
  frames: BakedVectorFrame[];
  width: number;
  height: number;
  bytes: number;
}

function decodeImageToRgba(imagePath: string): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  bytes: number;
} {
  const bytes = fs.statSync(imagePath).size;
  const dimOut = execFileSync('identify', ['-format', '%w %h', imagePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = dimOut.split(/\s+/);
  const width = Number(wStr);
  const height = Number(hStr);
  const raw = execFileSync('convert', [imagePath, '-alpha', 'on', '-depth', '8', 'rgba:-'], {
    maxBuffer: 48 * 1024 * 1024,
  });
  return {
    width,
    height,
    data: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
    bytes,
  };
}

function bakeSheetWithRimLock(
  sheetPath: string,
  cellOrder: number[],
  opts: RimLockedBakeOptions,
): SheetBakeResult {
  const decoded = decodeImageToRgba(sheetPath);
  const sheetW = decoded.width;
  const sheetH = decoded.height;
  const cellW = Math.floor(sheetW / opts.cols);
  const cellH = Math.floor(sheetH / opts.rows);

  const uniqueCells = Array.from(new Set(cellOrder));
  interface ExtractedCell {
    rgba: Uint8ClampedArray;
    w: number;
    h: number;
    inkMask: Uint8Array;
    bellyMask: Uint8Array;
    propMask: Uint8Array;
    excludedMask: Uint8Array;
    bbox: { minX: number; minY: number; maxX: number; maxY: number; cx: number; cy: number; count: number };
  }

  const cellCache = new Map<number, ExtractedCell>();
  const globalCoatLums: number[] = [];

  for (const idx of uniqueCells) {
    const r = Math.floor(idx / opts.cols);
    const c = idx % opts.cols;
    const x0 = Math.round((c * sheetW) / opts.cols);
    const y0 = Math.round((r * sheetH) / opts.rows);
    const x1 = Math.min(sheetW, Math.round(((c + 1) * sheetW) / opts.cols));
    const y1 = Math.min(sheetH, Math.round(((r + 1) * sheetH) / opts.rows));
    const cw = Math.max(1, x1 - x0);
    const ch = Math.max(1, y1 - y0);

    // Inset 2px margin to avoid neighboring cell edge bleed
    const pad = 2;
    const w = Math.max(1, cw - pad * 2);
    const h = Math.max(1, ch - pad * 2);
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const srcRow = ((y0 + pad + y) * sheetW + (x0 + pad)) * 4;
      const dstRow = y * w * 4;
      rgba.set(decoded.data.subarray(srcRow, srcRow + w * 4), dstRow);
    }

    preCleanCellRgba(rgba, w, h, opts.preClean);

    // Build initial foreground silhouette (dark cat + optional warm prop)
    const rawFg = new Uint8Array(w * h);
    const propRaw = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const cr = rgba[o];
      const cg = rgba[o + 1];
      const cb = rgba[o + 2];
      const lum = lumOf(cr, cg, cb);
      const isWarm = cr - cb >= 28 && cr >= 120 && lum >= 65 && lum <= 228;
      if (opts.extractWarmProp && isWarm) {
        propRaw[i] = 1;
        rawFg[i] = 1;
      } else if (lum < 158) {
        rawFg[i] = 1;
      }
    }

    // Keep main character component (eliminates stray floating motion ticks / dust!)
    let sealedInk = sealMaskHoles(keepLargestComponent(morphClose1px(rawFg, w, h), w, h), w, h);

    if (opts.stripTail) {
      sealedInk = stripRasterTailClean(sealedInk, w, h, opts.stripTail);
      sealedInk = sealMaskHoles(sealedInk, w, h);
    }

    // Extract clean interior belly + optional warm prop strictly inside sealed silhouette
    const bellyRaw = new Uint8Array(w * h);
    const propCleanRaw = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        if (!sealedInk[i]) continue;
        // Skip 1px outer AA crust
        if (!sealedInk[i - 1] || !sealedInk[i + 1] || !sealedInk[i - w] || !sealedInk[i + w]) continue;
        const o = i * 4;
        const cr = rgba[o];
        const cg = rgba[o + 1];
        const cb = rgba[o + 2];
        const lum = lumOf(cr, cg, cb);
        const sat = Math.max(cr, cg, cb) - Math.min(cr, cg, cb);

        if (opts.extractWarmProp && propRaw[i]) {
          propCleanRaw[i] = 1;
          continue;
        }
        if (lum >= 182 && sat <= 38) {
          bellyRaw[i] = 1;
          continue;
        }
        if (lum >= 48 && lum <= 112 && sat <= 38) {
          globalCoatLums.push(lum);
        }
      }
    }

    const bellyMask = sealMaskHoles(removeSmallComponents(morphClose1px(bellyRaw, w, h), w, h, 14), w, h);
    const propMask = opts.extractWarmProp
      ? sealMaskHoles(removeSmallComponents(morphClose1px(propCleanRaw, w, h), w, h, 14), w, h)
      : new Uint8Array(w * h);

    // Exclude belly and prop from coat/shade (dilated 1px for crisp dark outline around belly/prop)
    const excludedMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (bellyMask[i] || propMask[i]) excludedMask[i] = 1;
    }

    const bbox = maskBBox(sealedInk, w, h) ?? {
      minX: 0,
      minY: 0,
      maxX: w - 1,
      maxY: h - 1,
      cx: w * 0.5,
      cy: h * 0.5,
      count: 1,
    };

    cellCache.set(idx, {
      rgba,
      w,
      h,
      inkMask: sealedInk,
      bellyMask,
      propMask,
      excludedMask,
      bbox,
    });
  }

  // Compute SINGLE global sheet-wide median coat luminance (stops per-frame threshold drift!)
  globalCoatLums.sort((a, b) => a - b);
  const globalMedianCoatLum =
    globalCoatLums.length > 40 ? globalCoatLums[Math.floor(globalCoatLums.length * 0.5)] : 70;

  // Compute uniform scale from median body height so cat never shrinks/grows frame-to-frame!
  const heights = cellOrder
    .map((idx) => {
      const c = cellCache.get(idx)!;
      return c.bbox.maxY - c.bbox.minY + 1;
    })
    .sort((a, b) => a - b);
  const refBodyH = Math.max(20, heights[Math.floor(heights.length * 0.5)] ?? cellH * 0.72);
  const uniformScale = (opts.targetBodyH ?? 104) / refBodyH;
  const floorY = opts.floorY ?? 136;
  const anchorX = opts.anchorX ?? 114;

  // Pass 2: Build rim-locked coat & raw shade masks for every frame in sequence
  const seqCells = cellOrder.map((idx) => cellCache.get(idx)!);
  const coatMasks: Uint8Array[] = [];
  const rawShadeMasks: Uint8Array[] = [];
  const centroids: Array<{ x: number; y: number }> = [];

  // Normalize all frames to uniform cell canvas dimensions for temporal shade locking
  const normW = seqCells[0].w;
  const normH = seqCells[0].h;

  for (const cell of seqCells) {
    const { coatMask, shadeMask } = buildRimLockedCoatAndShadeMasks(
      cell.rgba,
      cell.w,
      cell.h,
      cell.inkMask,
      cell.excludedMask,
      globalMedianCoatLum,
      {
        outlinePx: opts.outlinePx ?? 2,
        preserveNarrowCreases: opts.preserveNarrowCreases ?? true,
        extractShadeLayer: opts.extractShadeLayer ?? false,
        shadeDeltaLum: 11,
      },
    );
    const minCoatSrcPx = Math.max(24, Math.ceil(13.5 / Math.max(0.04, uniformScale * uniformScale)));
    const cleanCoat = removeSmallComponents(morphClose1px(coatMask, cell.w, cell.h), cell.w, cell.h, minCoatSrcPx);
    const cleanShade = opts.extractShadeLayer
      ? removeSmallComponents(morphClose1px(shadeMask, cell.w, cell.h), cell.w, cell.h, 55)
      : new Uint8Array(cell.w * cell.h);

    coatMasks.push(cleanCoat);
    rawShadeMasks.push(cleanShade);
    centroids.push({ x: cell.bbox.cx, y: cell.bbox.cy });
  }

  // Pass 3: Temporally lock shade masks across [f-1, f, f+1] if enabled (zero shimmer!)
  const sameDims = seqCells.every((c) => c.w === normW && c.h === normH);
  const lockedShades =
    opts.extractShadeLayer && sameDims
      ? temporallyLockShadeMasks(rawShadeMasks, centroids, normW, normH, true)
      : rawShadeMasks;

  // Pass 4: Vectorize each frame into smooth Cubic Bezier SVG paths
  const minCoatTraceArea = Math.max(14, Math.ceil(13.5 / Math.max(0.04, uniformScale * uniformScale)));
  const frames: BakedVectorFrame[] = seqCells.map((cell, i) => {
    const offsetX =
      typeof opts.alignLeftX === 'number'
        ? opts.alignLeftX - cell.bbox.minX * uniformScale
        : anchorX - cell.bbox.cx * uniformScale;
    const offsetY = floorY - cell.bbox.maxY * uniformScale;

    const traceOpts = {
      smoothPasses: 3,
      epsilon: 0.72,
      scaleX: uniformScale,
      scaleY: uniformScale,
      offsetX,
      offsetY,
    };

    const ink = maskToSvgPath(cell.inkMask, cell.w, cell.h, { ...traceOpts, minArea: 10 });
    const coat = maskToSvgPath(coatMasks[i], cell.w, cell.h, {
      ...traceOpts,
      minArea: minCoatTraceArea,
      smoothPasses: 2,
    });
    const shade = opts.extractShadeLayer
      ? maskToSvgPath(lockedShades[i], cell.w, cell.h, { ...traceOpts, minArea: 24, smoothPasses: 3, epsilon: 0.9 })
      : '';
    const belly = maskToSvgPath(cell.bellyMask, cell.w, cell.h, { ...traceOpts, minArea: 8, smoothPasses: 2 });
    const prop = opts.extractWarmProp
      ? maskToSvgPath(cell.propMask, cell.w, cell.h, { ...traceOpts, minArea: 8, smoothPasses: 2 })
      : '';

    const frame: BakedVectorFrame = {
      n: i + 1,
      ink,
      coat,
      sh: [r1(anchorX), r1(floorY + 1.4), 39, 5.2],
    };
    if (shade) frame.shade = shade;
    if (belly) frame.belly = belly;
    if (prop) frame.prop = prop;
    return frame;
  });

  return { frames, width: sheetW, height: sheetH, bytes: decoded.bytes };
}

// ---------------------------------------------------------------------------
// Crisp Procedural Vector Props (60fps Native!)
// ---------------------------------------------------------------------------

function makeSparkleProp(cx: number, cy: number, radius: number): string {
  const inner = radius * 0.28;
  return (
    `M${r1(cx)} ${r1(cy - radius)} ` +
    `Q${r1(cx + inner)} ${r1(cy - inner)} ${r1(cx + radius)} ${r1(cy)} ` +
    `Q${r1(cx + inner)} ${r1(cy + inner)} ${r1(cx)} ${r1(cy + radius)} ` +
    `Q${r1(cx - inner)} ${r1(cy + inner)} ${r1(cx - radius)} ${r1(cy)} ` +
    `Q${r1(cx - inner)} ${r1(cy - inner)} ${r1(cx)} ${r1(cy - radius)}Z`
  );
}

function makeTeardropProp(cx: number, cy: number, rx: number, ry: number): string {
  return (
    `M${r1(cx)} ${r1(cy - ry)} ` +
    `C${r1(cx + rx * 0.9)} ${r1(cy - ry * 0.15)} ${r1(cx + rx)} ${r1(cy + ry * 0.45)} ${r1(cx)} ${r1(cy + ry)} ` +
    `C${r1(cx - rx)} ${r1(cy + ry * 0.45)} ${r1(cx - rx * 0.9)} ${r1(cy - ry * 0.15)} ${r1(cx)} ${r1(cy - ry)}Z`
  );
}

function makeAngerPuffProp(cx: number, cy: number, scale = 1): string {
  const s = 4.2 * scale;
  const g = 1.6 * scale;
  const t = 1.2 * scale;
  // 4-corner classic cute comic vein-puff cross (smooth rounded corner arcs)
  return [
    `M${r1(cx - g - s)} ${r1(cy - g)} Q${r1(cx - g)} ${r1(cy - g)} ${r1(cx - g)} ${r1(cy - g - s)} L${r1(cx - g - t)} ${r1(cy - g - s)} Q${r1(cx - g - t)} ${r1(cy - g - t)} ${r1(cx - g - s)} ${r1(cy - g - t)}Z`,
    `M${r1(cx + g + s)} ${r1(cy - g)} Q${r1(cx + g)} ${r1(cy - g)} ${r1(cx + g)} ${r1(cy - g - s)} L${r1(cx + g + t)} ${r1(cy - g - s)} Q${r1(cx + g + t)} ${r1(cy - g - t)} ${r1(cx + g + s)} ${r1(cy - g - t)}Z`,
    `M${r1(cx - g - s)} ${r1(cy + g)} Q${r1(cx - g)} ${r1(cy + g)} ${r1(cx - g)} ${r1(cy + g + s)} L${r1(cx - g - t)} ${r1(cy + g + s)} Q${r1(cx - g - t)} ${r1(cy + g + t)} ${r1(cx - g - s)} ${r1(cy + g + t)}Z`,
    `M${r1(cx + g + s)} ${r1(cy + g)} Q${r1(cx + g)} ${r1(cy + g)} ${r1(cx + g)} ${r1(cy + g + s)} L${r1(cx + g + t)} ${r1(cy + g + s)} Q${r1(cx + g + t)} ${r1(cy + g + t)} ${r1(cx + g + s)} ${r1(cy + g + t)}Z`,
  ].join(' ');
}

function makeQuestionMarkProp(cx: number, cy: number, scale = 1): string {
  const s = scale;
  // Clean bold rounded '?' curve + circular dot
  const top = `M${r1(cx - 4.2 * s)} ${r1(cy - 4.6 * s)} C${r1(cx - 4.2 * s)} ${r1(cy - 9.2 * s)} ${r1(cx + 4.8 * s)} ${r1(cy - 9.2 * s)} ${r1(cx + 4.8 * s)} ${r1(cy - 4.4 * s)} C${r1(cx + 4.8 * s)} ${r1(cy - 1.1 * s)} ${r1(cx + 1.4 * s)} ${r1(cy - 0.2 * s)} ${r1(cx + 1.4 * s)} ${r1(cy + 2.4 * s)} L${r1(cx - 1.3 * s)} ${r1(cy + 2.4 * s)} C${r1(cx - 1.3 * s)} ${r1(cy - 1.1 * s)} ${r1(cx + 2.0 * s)} ${r1(cy - 2.0 * s)} ${r1(cx + 2.0 * s)} ${r1(cy - 4.2 * s)} C${r1(cx + 2.0 * s)} ${r1(cy - 6.2 * s)} ${r1(cx - 1.6 * s)} ${r1(cy - 6.2 * s)} ${r1(cx - 1.6 * s)} ${r1(cy - 4.2 * s)}Z`;
  const dr = 1.6 * s;
  const dy = cy + 5.8 * s;
  const dot = `M${r1(cx - dr)} ${r1(dy)} C${r1(cx - dr)} ${r1(dy - dr)} ${r1(cx + dr)} ${r1(dy - dr)} ${r1(cx + dr)} ${r1(dy)} C${r1(cx + dr)} ${r1(dy + dr)} ${r1(cx - dr)} ${r1(dy + dr)} ${r1(cx - dr)} ${r1(dy)}Z`;
  return `${top} ${dot}`;
}

function makeSleepZProp(cx: number, cy: number, scale = 1): string {
  const w = 4.6 * scale;
  const h = 5.4 * scale;
  const t = 1.55 * scale;
  return (
    `M${r1(cx - w)} ${r1(cy - h)} L${r1(cx + w)} ${r1(cy - h)} L${r1(cx + w)} ${r1(cy - h + t)} ` +
    `L${r1(cx - w + t * 1.4)} ${r1(cy + h - t)} L${r1(cx + w)} ${r1(cy + h - t)} L${r1(cx + w)} ${r1(cy + h)} ` +
    `L${r1(cx - w)} ${r1(cy + h)} L${r1(cx - w)} ${r1(cy + h - t)} L${r1(cx + w - t * 1.4)} ${r1(cy - h + t)} ` +
    `L${r1(cx - w)} ${r1(cy - h + t)}Z`
  );
}

// ---------------------------------------------------------------------------
// Unified 60fps Finalizer: Upsample to 60fps -> Graft Native 60fps Tail + Props
// ---------------------------------------------------------------------------

function ringAbsArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function stripMicroCoatSpecks(coatPath: string, minAreaPx2 = 12.5): string {
  const rings = parsePathToRings(coatPath, 4);
  if (rings.length <= 1) return coatPath;
  const kept = rings.filter((r) => ringAbsArea(r) >= minAreaPx2);
  if (kept.length === rings.length || kept.length === 0) return coatPath;
  return ringsToSvgPath(kept);
}

function finalizeAt60fpsWithTail(
  baseFrames30: BakedVectorFrame[],
  opts: {
    anchorX: number;
    shRx?: number;
    loop?: boolean;
    keepBakedProp?: boolean;
    tailSide?: 1 | -1;
    tailConfig: (hipAnchorX: number, i: number, total: number, frame: BakedVectorFrame) => TailWaveConfig;
    extraProp?: (frame: BakedVectorFrame, i: number, total: number) => string | undefined;
    postTransform?: (frame: BakedVectorFrame, i: number, total: number) => BakedVectorFrame;
  },
): BakedVectorFrame[] {
  const frames60 = upsampleFramesTo60fps(baseFrames30, {
    loop: opts.loop ?? true,
    simplifyTol: 0.24,
    interpolateProp: Boolean(opts.keepBakedProp),
  });
  const total = frames60.length;

  return frames60.map((raw, i) => {
    const f = opts.postTransform ? opts.postTransform(raw, i, total) : raw;
    const phase = (i / total) * Math.PI * 2;
    const ib = pathBBox(f.ink);
    const hipBand = bandXStats(f.ink, Math.max(85, (ib?.maxY ?? 136) - 28), (ib?.maxY ?? 136) - 2);
    const side = opts.tailSide ?? 1;
    const hipAnchorX =
      side === 1
        ? hipBand
          ? hipBand.maxX - 5.2
          : (ib?.maxX ?? 142) - 5.2
        : hipBand
          ? hipBand.minX + 5.2
          : (ib?.minX ?? 88) + 5.2;

    const tailCfg = opts.tailConfig(hipAnchorX, i, total, f);
    const spine = buildTravelingWaveSpine(tailCfg, phase, 30);
    const withTail = attachSilkyTailOnly(f, {
      spine,
      inkRadiusBase: tailCfg.inkRadiusBase,
      inkRadiusTip: tailCfg.inkRadiusTip,
      inkBorder: tailCfg.inkBorder,
    });

    const extra = opts.extraProp ? opts.extraProp(withTail, i, total) : undefined;
    const prop =
      opts.keepBakedProp && withTail.prop && extra
        ? `${withTail.prop} ${extra}`
        : opts.keepBakedProp && withTail.prop
          ? withTail.prop
          : extra;

    const out: BakedVectorFrame = {
      ...withTail,
      coat: stripMicroCoatSpecks(withTail.coat, 12.5),
      n: i + 1,
      sh: f.sh ?? [r1(opts.anchorX), 137.4, opts.shRx ?? 40, 5.2],
    };
    if (prop) out.prop = prop;
    else delete out.prop;
    return out;
  });
}

// ---------------------------------------------------------------------------
// 1. Annoyed Grumpy Puff (60f @ 60fps — Clean Rebuild, ZERO Back Lump!)
// ---------------------------------------------------------------------------
function buildAnnoyed60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'annoyed_laughing_clean_sheet_1797064341655.jpg');
  // Top 2 rows (cells 0..15): upright -> airplane ears -> chest puff -> hold -> relax to upright
  const order30 = [
    0, 1, 2, 3, 4, 5, 6, 7, 6, 7,
    8, 9, 10, 11, 10, 11, 10, 9, 8, 7,
    6, 5, 4, 3, 2, 12, 13, 14, 15, 0,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 104,
    anchorX: 114,
    extractShadeLayer: false,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 9.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.66 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    tailConfig: (hipRightX, i, total) => {
      const t = i / total;
      const puffEnv = evalSmoothWindow(t, 0.08, 0.22, 0.74, 0.88);
      return {
        root: { x: hipRightX - 1.5, y: 123 },
        side: 1,
        length: 55,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.4,
        inkBorder: 1.9,
        baseAngleDeg: -14 - 8 * puffEnv,
        midCurlDeg: 52 - 10 * puffEnv,
        tipCurlDeg: 46 + 12 * puffEnv,
        waveAmpBaseDeg: 6 + 6 * puffEnv,
        waveAmpMidDeg: 14 + 10 * puffEnv,
        waveAmpTipDeg: 22 + 12 * puffEnv,
        phaseLagRad: 2.0,
        maxY: 134.5,
        minY: 28,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const puffEnv = evalSmoothWindow(t, 0.16, 0.26, 0.72, 0.84);
      if (puffEnv <= 0.1) return undefined;
      const ib = pathBBox(f.ink);
      const pulse = (0.72 + 0.34 * puffEnv) * (1 + 0.1 * Math.sin(t * Math.PI * 10));
      return makeAngerPuffProp((ib?.maxX ?? 144) - 6, Math.max(20, (ib?.minY ?? 34) + 2), pulse);
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-annoyed',
    setId: 'eyeless-cat-reactions',
    name: 'Annoyed Grumpy Puff',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier grumpy airplane-ears puff with clean back & impatient tail swish',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    poseHolds: [{ startIndex: 14, endIndex: 42, rateMul: 0.78, label: 'Grumpy Puff Hold' }],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#E05A47' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'annoyed.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved annoyed.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 2. Laughing Hard (60f @ 60fps — Clean Rebuild, ZERO Back Blotches or Detached Arm!)
// ---------------------------------------------------------------------------
function buildLaughing60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'annoyed_laughing_clean_sheet_1797064341655.jpg');
  // Bottom 2 rows (cells 16..31): upright -> clasps both rounded paws over white chest -> rocking belly chuckles -> relax
  const order30 = [
    16, 17, 18, 19, 20, 21, 22, 23, 22, 21,
    20, 24, 25, 26, 27, 28, 29, 30, 31, 30,
    29, 28, 27, 26, 25, 21, 20, 19, 18, 16,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 105,
    anchorX: 114,
    extractShadeLayer: false,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 9.5,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.66 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    tailConfig: (hipRightX, i, total) => {
      const t = i / total;
      const joy = evalSmoothWindow(t, 0.08, 0.22, 0.78, 0.92);
      return {
        root: { x: hipRightX - 1.5, y: 123 },
        side: 1,
        length: 56,
        inkRadiusBase: 5.4,
        inkRadiusTip: 4.5,
        inkBorder: 1.9,
        baseAngleDeg: -16 + 7 * joy,
        midCurlDeg: 52,
        tipCurlDeg: 54,
        waveAmpBaseDeg: 7 + 4 * joy,
        waveAmpMidDeg: 15 + 6 * joy,
        waveAmpTipDeg: 24 + 6 * joy,
        phaseLagRad: 2.25,
        maxY: 134.5,
        minY: 24,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const joy = evalSmoothWindow(t, 0.14, 0.26, 0.76, 0.9);
      if (joy <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const minY = Math.max(16, (ib?.minY ?? 36) - 4);
      const cx = ib?.cx ?? 114;
      const pA = (3.8 + 1.8 * (0.5 + 0.5 * Math.sin(t * Math.PI * 8))) * joy;
      const pB = (3.1 + 1.5 * (0.5 - 0.5 * Math.sin(t * Math.PI * 8))) * joy;
      return `${makeSparkleProp(cx - 28, minY + 4, pA)} ${makeSparkleProp(cx + 28, minY, pB)}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-laughing',
    setId: 'eyeless-cat-reactions',
    name: 'Laughing Hard',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier plush belly-laugh chuckles with locked coat & joy sparks',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    poseHolds: [{ startIndex: 12, endIndex: 44, rateMul: 0.8, label: 'Belly Laugh Chuckles' }],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#F59E0B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'laughing.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved laughing.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 3. Crying Sad Sob (60f @ 60fps — Two-Tone Rim Lock, ZERO Dark Back Discoloration!)
// ---------------------------------------------------------------------------
function buildCrying60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'crying_sad_30f_sheet_1797015214049.jpg');
  // 5 rows x 8 cols = 40 cells: sit -> paws to face -> sobbing shudder -> teardrops -> settle back
  const order30 = [
    0, 2, 4, 5, 6, 7, 8, 9, 10, 11,
    12, 13, 14, 15, 16, 18, 20, 22, 24, 26,
    28, 30, 32, 33, 34, 35, 36, 37, 38, 39,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 5,
    cols: 8,
    targetBodyH: 105,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    preClean: { wipeBlueDrops: true },
    stripTail: {
      openRadiusPx: 9.8,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.65 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    tailConfig: (hipRightX, i, total) => {
      const t = i / total;
      const sob = evalSmoothWindow(t, 0.14, 0.28, 0.78, 0.92);
      return {
        root: { x: hipRightX - 1.8, y: 124 },
        side: 1,
        length: 54,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.3,
        inkBorder: 1.9,
        baseAngleDeg: -8 - 10 * sob,
        midCurlDeg: 36 - 14 * sob,
        tipCurlDeg: 34 - 12 * sob,
        waveAmpBaseDeg: 3,
        waveAmpMidDeg: 7,
        waveAmpTipDeg: 11,
        phaseLagRad: 2.35,
        maxY: 135,
        minY: 36,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const tearEnv = evalSmoothWindow(t, 0.2, 0.3, 0.82, 0.92);
      if (tearEnv <= 0.08) return undefined;
      const ib = pathBBox(f.ink);
      const cx = (ib?.cx ?? 114) - 6;
      const topY = (ib?.minY ?? 32) + 34;
      const fall1 = ((t * 3.0) % 1);
      const fall2 = ((t * 3.0 + 0.5) % 1);
      const y1 = topY + fall1 * 48;
      const y2 = topY + fall2 * 48;
      const s1 = Math.sin(fall1 * Math.PI) * tearEnv;
      const s2 = Math.sin(fall2 * Math.PI) * tearEnv;
      const drops: string[] = [];
      if (s1 > 0.15) drops.push(makeTeardropProp(cx - 8, y1, 2.5 * s1, 4.1 * s1));
      if (s2 > 0.15) drops.push(makeTeardropProp(cx + 10, y2, 2.3 * s2, 3.8 * s2));
      return drops.length ? drops.join(' ') : undefined;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-crying',
    setId: 'eyeless-cat-reactions',
    name: 'Crying Sad Sob',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier plush sobbing with locked two-tone shading & cascading tears',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    poseHolds: [{ startIndex: 14, endIndex: 44, rateMul: 0.75, label: 'Soft Sobbing' }],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#60A5FA' },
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
// 4. Confused Meow (60f @ 60fps — Rim-Locked & Smooth Cubic Curves)
// ---------------------------------------------------------------------------
function buildConfused60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'confused_meow_v2_sheet_1797019385753.jpg');
  const order30 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    20, 21, 22, 23, 24, 25, 26, 27, 29, 31,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 105,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    preClean: { wipeWarmProps: true },
    stripTail: {
      openRadiusPx: 9.8,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.65 && y > b.minY + h * 0.24;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    tailConfig: (hipRightX) => ({
      root: { x: hipRightX - 1.8, y: 123 },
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
    }),
    extraProp: (f, i, total) => {
      const t = i / total;
      const qLeft = evalSmoothWindow(t, 0.06, 0.16, 0.48, 0.58);
      const qRight = evalSmoothWindow(t, 0.62, 0.72, 0.84, 0.92) * 0.9;
      const qVis = Math.max(qLeft, qRight);
      if (qVis <= 0.14) return undefined;
      const ib = pathBBox(f.ink);
      const qx = (ib?.cx ?? 114) + (qLeft >= qRight ? 26 : 30);
      const qy = Math.max(18, (ib?.minY ?? 36) - 2 + Math.sin(t * Math.PI * 4) * 1.5);
      return makeQuestionMarkProp(qx, qy, 0.72 + 0.3 * qVis);
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-confused-meow',
    setId: 'eyeless-cat-reactions',
    name: 'Confused Meow',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier curious L/R head tilts with locked shading & floating ?',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    poseHolds: [
      { startIndex: 8, endIndex: 28, rateMul: 0.76, label: 'Curious Left Tilt' },
      { startIndex: 36, endIndex: 52, rateMul: 0.78, label: 'Curious Right Tilt' },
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

// ---------------------------------------------------------------------------
// 5 & 6 & 7. Upgrade Happy Happy, Nya Dance & Floating Walk (Front) to 60fps Cubic
// ---------------------------------------------------------------------------
function upgradeExistingClipTo60fps(
  fileName: string,
  subtitleNote: string,
): BakedAnimationClip {
  const fullPath = path.join(SETS_DIR, fileName);
  const src = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BakedAnimationClip;
  // If already 60fps (from an earlier run), just smooth cubic paths without double-upsampling!
  const baseFrames =
    fileName === 'walkFrontSmall.json' && src.frames.length === 64
      ? src.frames.filter((_, i) => i % 2 === 0)
      : src.frames;
  const isAlready60 = src.fps >= 55 && baseFrames.length >= 24;
  const nextFrames = isAlready60
    ? baseFrames.map((f, idx) => ({ ...smoothFrameToCubicBeziers(f, 0.24), n: idx + 1 }))
    : upsampleFramesTo60fps(baseFrames, {
        loop: true,
        simplifyTol: 0.24,
        interpolateProp: true,
      });

  const clip: BakedAnimationClip = {
    ...src,
    fps: 60,
    subtitle: `${nextFrames.length}f @ 60fps ${subtitleNote}`,
    loopRange: [0, nextFrames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, ...src.palette },
    frames: nextFrames,
  };
  fs.writeFileSync(fullPath, JSON.stringify(clip), 'utf8');
  console.log(`✓ Upgraded ${fileName} (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 8. NEW #1: Page-Builder Hammering Loop (48f @ 60fps)
// ---------------------------------------------------------------------------
function buildPageBuilder60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'page_builder_mallet_sheet_1797064310519.jpg');
  // Rows 0..1 (cells 0..12): cheerful trot holding mallet -> overhead wind-up -> hammer tap down -> bounce forward!
  const order24 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    12, 11, 2, 3, 4, 5, 6, 7, 8, 10, 11, 0,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order24, {
    rows: 4,
    cols: 8,
    targetBodyH: 94,
    anchorX: 120,
    extractWarmProp: true,
    extractShadeLayer: false,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 8.6,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        // Side-view cat facing right -> raster tail sits on the LEFT side
        return x < b.minX + w * 0.24 && y < b.minY + h * 0.72;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 120,
    shRx: 44,
    keepBakedProp: true,
    tailSide: -1,
    tailConfig: (hipLeftX, i, total) => {
      const t = i / total;
      const tapPulse = Math.max(
        evalSmoothWindow(t, 0.24, 0.32, 0.38, 0.46),
        evalSmoothWindow(t, 0.74, 0.82, 0.88, 0.96),
      );
      return {
        root: { x: hipLeftX + 2.2, y: 108 },
        side: -1,
        length: 48,
        inkRadiusBase: 5.0,
        inkRadiusTip: 4.1,
        inkBorder: 1.8,
        baseAngleDeg: 18 + 10 * tapPulse,
        midCurlDeg: 46,
        tipCurlDeg: 42,
        waveAmpBaseDeg: 7,
        waveAmpMidDeg: 14,
        waveAmpTipDeg: 22,
        phaseLagRad: 2.1,
        maxY: 132,
        minY: 22,
      };
    },
    extraProp: (f, i, total) => {
      // Crisp micro-spark burst right on mallet tap down-stroke beats!
      const t = i / total;
      const tap1 = evalSmoothWindow(t, 0.26, 0.30, 0.34, 0.40);
      const tap2 = evalSmoothWindow(t, 0.76, 0.80, 0.84, 0.90);
      const spark = Math.max(tap1, tap2);
      if (spark <= 0.15) return undefined;
      const pb = pathBBox(f.prop) ?? pathBBox(f.ink);
      const sx = Math.min(226, (pb?.maxX ?? 168) + 5);
      const sy = clamp((pb?.maxY ?? 124) - 6, 36, 132);
      return `${makeSparkleProp(sx, sy - 6, 4.4 * spark)} ${makeSparkleProp(sx + 7, sy + 2, 3.0 * spark)}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-page-builder',
    setId: 'eyeless-cat-actions',
    name: 'Page-Builder Hammering',
    role: 'loop',
    subtitle: '48f @ 60fps smooth Cubic Bezier trotting cat carrying rounded mallet & tapping UI blocks',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 88,
    loopRange: [0, 47],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#EA580C' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'pageBuilder.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved pageBuilder.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 9. NEW #2: Celebration / Quiz Streak Cheer (60f @ 60fps)
// ---------------------------------------------------------------------------
function buildCelebrate60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'celebration_cheer_sheet_1797064364873.jpg');
  // 4x8 = 32 cells: sit -> raise both rounded paws -> high double fist-pumps -> joyful hops -> settle
  const order30 = [
    0, 2, 4, 5, 6, 7, 9, 11, 13, 15,
    16, 17, 18, 19, 20, 19, 18, 17, 18, 19,
    20, 19, 17, 15, 23, 25, 27, 29, 30, 31,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 108,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 9.8,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.65 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    postTransform: (f, i, total) => {
      // Subtle celebratory micro-hop buoyancy on fist-pump peaks!
      const t = i / total;
      const cheer = evalSmoothWindow(t, 0.26, 0.36, 0.72, 0.84);
      if (cheer <= 0.02) return f;
      const hop = Math.abs(Math.sin(t * Math.PI * 6)) * 7.5 * cheer;
      return shiftScaleFrame(f, 114, 136, 1 - 0.02 * cheer, 0, -hop, 1 + 0.03 * cheer);
    },
    tailConfig: (hipRightX, i, total) => {
      const t = i / total;
      const cheer = evalSmoothWindow(t, 0.2, 0.35, 0.72, 0.86);
      return {
        root: { x: hipRightX - 1.6, y: 122 },
        side: 1,
        length: 58,
        inkRadiusBase: 5.4,
        inkRadiusTip: 4.5,
        inkBorder: 1.9,
        baseAngleDeg: -10 + 18 * cheer,
        midCurlDeg: 58,
        tipCurlDeg: 50,
        waveAmpBaseDeg: 8 + 5 * cheer,
        waveAmpMidDeg: 18 + 6 * cheer,
        waveAmpTipDeg: 28 + 6 * cheer,
        phaseLagRad: 2.0,
        maxY: 134,
        minY: 18,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.16, 0.28, 0.78, 0.92);
      if (env <= 0.1) return undefined;
      const ib = pathBBox(f.ink);
      const cx = ib?.cx ?? 114;
      const topY = Math.max(14, (ib?.minY ?? 28) - 4);
      const drift = (t - 0.2) * 18;
      const s1 = makeSparkleProp(cx - 38 + Math.sin(t * Math.PI * 4) * 4, Math.max(12, topY + 12 - drift * 0.4), 5.0 * env);
      const s2 = makeSparkleProp(cx + 38 + Math.cos(t * Math.PI * 4) * 4, Math.max(12, topY + 6 - drift * 0.3), 4.6 * env);
      const s3 = makeSparkleProp(cx - 12, Math.max(10, topY - 2 + Math.sin(t * Math.PI * 6) * 3), 3.8 * env);
      const s4 = makeSparkleProp(cx + 18, Math.max(10, topY + 2 + Math.cos(t * Math.PI * 6) * 3), 3.4 * env);
      return `${s1} ${s2} ${s3} ${s4}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-celebrate',
    setId: 'eyeless-cat-reactions',
    name: 'Celebration Cheer',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier two-paw fist-pump streak cheer with floating confetti stars',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#F59E0B' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'celebrate.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved celebrate.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 10. NEW #3: Dizzy / Overload Wobble (60f @ 60fps)
// ---------------------------------------------------------------------------
function buildDizzy60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'dizzy_wobble_sheet_1797064315057.jpg');
  const order30 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    10, 11, 12, 13, 15, 16, 17, 18, 19, 20,
    21, 22, 23, 24, 25, 26, 27, 28, 30, 31,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 105,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 9.8,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.65 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    postTransform: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.06, 0.16, 0.84, 0.95);
      if (env <= 0.01) return f;
      const swayX = Math.sin(t * Math.PI * 4) * 5.2 * env;
      const rot = Math.sin(t * Math.PI * 4 - 0.35) * 4.5 * env;
      return shiftScaleFrame(f, 114, 136, 1, swayX, 0, 1, rot);
    },
    tailConfig: (hipRightX) => ({
      root: { x: hipRightX - 1.8, y: 123 },
      side: 1,
      length: 55,
      inkRadiusBase: 5.3,
      inkRadiusTip: 4.3,
      inkBorder: 1.9,
      baseAngleDeg: -16,
      midCurlDeg: 46,
      tipCurlDeg: 52,
      waveAmpBaseDeg: 7,
      waveAmpMidDeg: 16,
      waveAmpTipDeg: 24,
      phaseLagRad: 2.4,
      maxY: 134.5,
      minY: 28,
    }),
    extraProp: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.06, 0.16, 0.84, 0.95);
      if (env <= 0.08) return undefined;
      const ib = pathBBox(f.ink);
      const cx = ib?.cx ?? 114;
      const haloY = Math.max(16, (ib?.minY ?? 32) - 4);
      // 3 orbiting tiny stars along a smooth 3D elliptical halo above the ears
      const stars: string[] = [];
      for (let s = 0; s < 3; s++) {
        const ang = t * Math.PI * 4 + (s * Math.PI * 2) / 3;
        const ox = cx + Math.cos(ang) * 26;
        const oy = haloY + Math.sin(ang) * 6.5;
        const depthScale = 0.72 + 0.38 * (0.5 + 0.5 * Math.sin(ang));
        stars.push(makeSparkleProp(ox, oy, 4.4 * depthScale * env));
      }
      return stars.join(' ');
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-dizzy',
    setId: 'eyeless-cat-reactions',
    name: 'Dizzy Overload Wobble',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier swaying torso wobble with 3 orbiting halo stars',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#8B5CF6' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'dizzy.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved dizzy.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 11. NEW #4: Sleepy Yawn & Stretch (60f @ 60fps)
// ---------------------------------------------------------------------------
function buildSleepyYawn60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'sleepy_yawn_stretch_sheet_1797064316094.jpg');
  // 4x8 = 32 cells: calm sit -> airplane ears -> deep mouthless chest-puff stretch -> slow settle back
  const order30 = [
    0, 1, 2, 4, 5, 6, 7, 8, 9, 10,
    11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    21, 22, 23, 24, 25, 26, 27, 29, 30, 31,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 102,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    stripTail: {
      openRadiusPx: 9.2,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.7 && y > b.minY + h * 0.1;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 44,
    tailConfig: (hipRightX, i, total, f) => {
      const t = i / total;
      const stretchEnv = evalSmoothWindow(t, 0.28, 0.42, 0.68, 0.8);
      const ib = pathBBox(f.ink);
      const rootY = clamp((ib?.maxY ?? 136) - 16 - 24 * stretchEnv, 72, 124);
      return {
        root: { x: hipRightX - 2.0, y: rootY },
        side: 1,
        length: 54,
        inkRadiusBase: 5.2,
        inkRadiusTip: 4.3,
        inkBorder: 1.9,
        baseAngleDeg: -10 + 36 * stretchEnv,
        midCurlDeg: 52 - 14 * stretchEnv,
        tipCurlDeg: 48,
        waveAmpBaseDeg: 4,
        waveAmpMidDeg: 9,
        waveAmpTipDeg: 14,
        phaseLagRad: 2.3,
        maxY: 134,
        minY: 18,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.24, 0.36, 0.72, 0.86);
      if (env <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const topY = Math.max(20, (ib?.minY ?? 44) - 6);
      const cx = (ib?.minX ?? 76) + 18;
      const rise = ((t * 2.2) % 1);
      const s1 = Math.sin(rise * Math.PI) * env;
      if (s1 <= 0.15) return undefined;
      const z1 = makeSleepZProp(cx - 8 + rise * 6, topY - rise * 14, 0.78 * s1);
      const z2 = makeSleepZProp(cx + 4 + rise * 8, topY - 9 - rise * 14, 0.56 * s1);
      return `${z1} ${z2}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-sleepy-yawn',
    setId: 'eyeless-cat-reactions',
    name: 'Sleepy Yawn & Stretch',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier mouthless chest-puff stretch with airplane ears & cozy settle',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    poseHolds: [{ startIndex: 20, endIndex: 42, rateMul: 0.62, label: 'Cozy Deep Stretch' }],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#94A3B8' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'sleepyYawn.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved sleepyYawn.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 12. NEW #5: Peek-a-Boo / Edge Curious (60f @ 60fps)
// ---------------------------------------------------------------------------
function buildPeekABoo60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'peekaboo_proud_sheet_1797064365273.jpg');
  // Top 2 rows (cells 0..15): gripping left edge -> curious lean out -> playful ear twitch -> lean further -> tuck back
  const order30 = [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    10, 11, 12, 13, 14, 15, 14, 13, 12, 11,
    10, 9, 8, 7, 6, 5, 4, 3, 2, 0,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 106,
    anchorX: 112,
    alignLeftX: 74,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    preClean: { wipeLeftEdgeLine: true },
    stripTail: {
      openRadiusPx: 9.6,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.66 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 112,
    shRx: 36,
    postTransform: (f, i, total) => {
      // Smooth edge-lean slide out & back with subtle curious tilt!
      const t = i / total;
      const lean = evalSmoothWindow(t, 0.06, 0.22, 0.78, 0.94);
      const dx = lean * 10;
      const rot = Math.sin(t * Math.PI * 2) * 2.5 * lean;
      return shiftScaleFrame(f, 76, 110, 1, dx, 0, 1, rot);
    },
    tailConfig: (hipRightX, i, total) => {
      const t = i / total;
      const twitch = Math.sin(t * Math.PI * 8) * 6;
      return {
        root: { x: hipRightX - 1.8, y: 122 },
        side: 1,
        length: 54,
        inkRadiusBase: 5.2,
        inkRadiusTip: 4.3,
        inkBorder: 1.9,
        baseAngleDeg: -14,
        midCurlDeg: 52,
        tipCurlDeg: 54 + twitch,
        waveAmpBaseDeg: 5,
        waveAmpMidDeg: 13,
        waveAmpTipDeg: 22,
        phaseLagRad: 2.2,
        maxY: 134,
        minY: 26,
      };
    },
    extraProp: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.14, 0.26, 0.76, 0.88);
      if (env <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const pulse = (3.6 + 1.8 * Math.abs(Math.sin(t * Math.PI * 6))) * env;
      return makeSparkleProp((ib?.maxX ?? 144) + 6, Math.max(18, (ib?.minY ?? 34) + 4), pulse);
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-peek-a-boo',
    setId: 'eyeless-cat-reactions',
    name: 'Peek-a-Boo Edge Curious',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier edge-peeking cat with twitching ears & hint cue',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#2563EB' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'peekABoo.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved peekABoo.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// 13. NEW #6: Proud Head-Nod / Applause (60f @ 60fps)
// ---------------------------------------------------------------------------
function buildProudApplause60fps(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'peekaboo_proud_sheet_1797064365273.jpg');
  // Bottom 2 rows (cells 16..31): upright proud sit -> rhythmic soft rounded paw claps + slow satisfied nod -> upright
  const order30 = [
    16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
    26, 27, 28, 29, 30, 29, 28, 27, 26, 25,
    24, 25, 26, 27, 28, 30, 31, 18, 17, 16,
  ];
  const baked = bakeSheetWithRimLock(sheetPath, order30, {
    rows: 4,
    cols: 8,
    targetBodyH: 106,
    anchorX: 114,
    extractShadeLayer: true,
    preserveNarrowCreases: true,
    outlinePx: 2,
    preClean: { wipeBellyMotionLines: true },
    stripTail: {
      openRadiusPx: 9.8,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x > b.minX + w * 0.65 && y > b.minY + h * 0.25;
      },
    },
  });

  const frames = finalizeAt60fpsWithTail(baked.frames, {
    anchorX: 114,
    shRx: 40,
    postTransform: (f, i, total) => {
      // Gentle slow satisfied proud head-nod compression envelope
      const t = i / total;
      const nodEnv = evalSmoothWindow(t, 0.14, 0.26, 0.78, 0.9);
      if (nodEnv <= 0.02) return f;
      const nod = Math.sin(t * Math.PI * 4) * nodEnv;
      return shiftScaleFrame(f, 114, 136, 1 + 0.015 * nod, 0, 0, 1 - 0.028 * Math.max(0, nod));
    },
    tailConfig: (hipRightX) => ({
      root: { x: hipRightX - 1.8, y: 123 },
      side: 1,
      length: 56,
      inkRadiusBase: 5.3,
      inkRadiusTip: 4.4,
      inkBorder: 1.9,
      baseAngleDeg: -14,
      midCurlDeg: 52,
      tipCurlDeg: 48,
      waveAmpBaseDeg: 5,
      waveAmpMidDeg: 12,
      waveAmpTipDeg: 18,
      phaseLagRad: 2.25,
      maxY: 134.5,
      minY: 26,
    }),
    extraProp: (f, i, total) => {
      const t = i / total;
      const env = evalSmoothWindow(t, 0.18, 0.28, 0.78, 0.88);
      if (env <= 0.12) return undefined;
      const ib = pathBBox(f.ink);
      const cx = ib?.cx ?? 114;
      const topY = Math.max(16, (ib?.minY ?? 34) - 2);
      const clapBeat = 0.65 + 0.45 * Math.abs(Math.sin(t * Math.PI * 6));
      return `${makeSparkleProp(cx - 26, topY + 6, 4.0 * clapBeat * env)} ${makeSparkleProp(cx + 26, topY + 2, 3.4 * clapBeat * env)}`;
    },
  });

  const clip: BakedAnimationClip = {
    id: 'cat-proud-applause',
    setId: 'eyeless-cat-reactions',
    name: 'Proud Head-Nod & Applause',
    role: 'loop',
    subtitle: '60f @ 60fps smooth Cubic Bezier rhythmic paw claps & satisfied head nod with emerald glints',
    fps: 60,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, 59],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE, prop: '#10B981' },
    sourceInfo: {
      originalWidth: baked.width,
      originalHeight: baked.height,
      originalBytes: baked.bytes,
      gridRows: 4,
      gridCols: 8,
    },
    frames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'proudApplause.json'), JSON.stringify(clip), 'utf8');
  console.log(`✓ Saved proudApplause.json (${clip.frames.length}f @ ${clip.fps}fps)`);
  return clip;
}

// ---------------------------------------------------------------------------
// Upsert Hero Manifest Cleanly
// ---------------------------------------------------------------------------
function upsertHeroManifest(
  entries: Array<{
    clip: BakedAnimationClip;
    family: 'idle' | 'actions' | 'floating';
    slot: string;
    fileName: string;
    heroIdx: number;
  }>,
): void {
  const manifest = JSON.parse(fs.readFileSync(HERO_MANIFEST_PATH, 'utf8')) as Array<Record<string, unknown>>;
  const map = new Map(manifest.map((entry) => [String(entry.id), entry]));

  for (const { clip, family, slot, fileName, heroIdx } of entries) {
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
  console.log('Baking 13 smooth Cubic Bezier 60fps animations with Two-Tone Rim Highlight Lock...');
  const annoyed = buildAnnoyed60fps();
  const laughing = buildLaughing60fps();
  const crying = buildCrying60fps();
  const confused = buildConfused60fps();
  const happyHappy = upgradeExistingClipTo60fps(
    'happyHappy.json',
    'smooth Cubic Bezier joyful squash-stretch bounce hops with music notes',
  );
  const nyaDance = upgradeExistingClipTo60fps(
    'nyaDance.json',
    'smooth Cubic Bezier rhythmic alternating paw-bop dance groove',
  );
  const floatWalkFront = upgradeExistingClipTo60fps(
    'walkFrontSmall.json',
    'smooth Cubic Bezier front-facing weightless aerial paddle walk',
  );

  const pageBuilder = buildPageBuilder60fps();
  const celebrate = buildCelebrate60fps();
  const dizzy = buildDizzy60fps();
  const sleepyYawn = buildSleepyYawn60fps();
  const peekABoo = buildPeekABoo60fps();
  const proudApplause = buildProudApplause60fps();

  upsertHeroManifest([
    { clip: annoyed, family: 'idle', slot: 'annoyed', fileName: 'annoyed.json', heroIdx: 16 },
    { clip: laughing, family: 'idle', slot: 'laughing', fileName: 'laughing.json', heroIdx: 16 },
    { clip: crying, family: 'idle', slot: 'crying', fileName: 'crying.json', heroIdx: 24 },
    { clip: confused, family: 'idle', slot: 'confused-meow', fileName: 'confusedMeow.json', heroIdx: 14 },
    { clip: happyHappy, family: 'actions', slot: 'happy-happy', fileName: 'happyHappy.json', heroIdx: 14 },
    { clip: nyaDance, family: 'actions', slot: 'nya-dance', fileName: 'nyaDance.json', heroIdx: 10 },
    { clip: floatWalkFront, family: 'floating', slot: 'float-walk-front', fileName: 'walkFrontSmall.json', heroIdx: 6 },
    { clip: pageBuilder, family: 'actions', slot: 'page-builder', fileName: 'pageBuilder.json', heroIdx: 10 },
    { clip: celebrate, family: 'idle', slot: 'celebrate', fileName: 'celebrate.json', heroIdx: 26 },
    { clip: dizzy, family: 'idle', slot: 'dizzy', fileName: 'dizzy.json', heroIdx: 18 },
    { clip: sleepyYawn, family: 'idle', slot: 'sleepy-yawn', fileName: 'sleepyYawn.json', heroIdx: 26 },
    { clip: peekABoo, family: 'idle', slot: 'peek-a-boo', fileName: 'peekABoo.json', heroIdx: 18 },
    { clip: proudApplause, family: 'idle', slot: 'proud-applause', fileName: 'proudApplause.json', heroIdx: 22 },
  ]);
  console.log('✓ All 13 60fps clips baked & registered in heroManifest.json!');
}

main();
