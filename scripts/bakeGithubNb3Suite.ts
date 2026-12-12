/**
 * Nano Banana 3 GitHub Sprite Sheet Baker (60fps Smooth Cubic Beziers + Two-Tone Rim Lock)
 *
 * Bakes all 13 high-resolution (2720x1530, 4x4 = 16 keyframes each) Nano Banana 3 sprite sheets
 * from `src/assets/images/nb3_github/` into liquid-smooth 60fps BakedAnimationClip JSONs:
 *
 *   Updated Reaction Emotes (9):
 *     1. annoyed-grumpy.jpeg -> annoyed.json       (cat-annoyed, 60f @ 60fps)
 *     2. crying.jpeg         -> crying.json        (cat-crying, 60f @ 60fps)
 *     3. laugh.jpeg          -> laughing.json      (cat-laughing, 60f @ 60fps)
 *     4. confused.jpeg       -> confusedMeow.json  (cat-confused-meow, 60f @ 60fps)
 *     5. celebration.jpeg    -> celebrate.json     (cat-celebrate, 60f @ 60fps)
 *     6. dizzy.jpeg          -> dizzy.json         (cat-dizzy, 60f @ 60fps)
 *     7. yawn.jpeg           -> sleepyYawn.json    (cat-sleepy-yawn, 60f @ 60fps)
 *     8. peak-apo.jpeg       -> peekABoo.json      (cat-peek-a-boo, 60f @ 60fps)
 *     9. clap.jpeg           -> proudApplause.json (cat-proud-applause, 60f @ 60fps)
 *
 *   Page-Builder Loader 4-Variation Suite (4):
 *     10. hammer-load.jpeg   -> pageBuilder.json            (cat-page-builder, 60f @ 60fps)
 *     11. key-load.jpeg      -> pageBuilderWrench.json      (cat-page-builder-wrench, 60f @ 60fps)
 *     12. key2-load.jpeg     -> pageBuilderScrewdriver.json (cat-page-builder-screwdriver, 60f @ 60fps)
 *     13. load.jpeg          -> pageBuilderSaw.json         (cat-page-builder-saw, 60f @ 60fps)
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
import { smoothFrameToCubicBeziers } from '../src/engine/smoothCurveEngine';
import {
  buildSymmetricSdfWarp,
  computeSignedDistanceField,
  morphPropMasksSdf,
  morphSdfSymmetricToMask,
  type SdfGrid,
  type SymmetricSdfWarp,
} from '../src/engine/sdfMorphEngine';
import { parsePathToRings, ringsToSvgPath, type Vec2 } from './lib/silkyTailEngine';

const SETS_DIR = path.resolve(process.cwd(), 'src/data/mascotSets');
const IMG_DIR = path.resolve(process.cwd(), 'src/assets/images/nb3_github');
const HERO_MANIFEST_PATH = path.join(SETS_DIR, 'heroManifest.json');

type PropMode = 'none' | 'red' | 'cyan' | 'amber' | 'terracotta' | 'violet' | 'emerald';

interface SheetSpec {
  id: string;
  fileName: string;
  imageFile: string;
  name: string;
  subtitle: string;
  family: 'idle' | 'actions';
  slot: string;
  setId: string;
  propMode: PropMode;
  propColor?: string;
  targetFrames: number;
  fps: number;
  heroIdx: number;
  targetBodyH: number;
  anchorX: number;
  floorY: number;
  /** Keep real airborne vertical lift relative to each row's grounded baseline */
  preserveJumpLift?: boolean;
  /** Wall-aligned Peek-a-Boo mode (locks left vertical cut seam cleanly at wallTargetX) */
  wallAlignX?: number;
  /** Keep fixed cell horizontal origin (so floor props like nails/bolts/planks stay rock-solid) */
  lockCellHorizontal?: boolean;
  /** Preserve thin dark anatomical paw creases below forehead? */
  preservePawCreases?: boolean;
  /** Optional custom keyframe hold weights (length 16) to give peak poses expressive hang time */
  frameWeights?: number[];
}

function r1(v: number): number {
  const rounded = Math.round(v * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function lumOf(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isPropPixel(r: number, g: number, b: number, mode: PropMode): boolean {
  const lum = lumOf(r, g, b);
  if (lum > 240) return false;
  switch (mode) {
    case 'none':
      return false;
    case 'red':
      return r - b >= 40 && r - g >= 28 && r >= 140;
    case 'cyan':
      return b - r >= 34 && g >= 115 && b >= 165;
    case 'amber':
      return r - b >= 45 && r >= 150 && g >= 100;
    case 'terracotta':
      // Captures warm terracotta fill + warm brown tool shading/outlines cleanly while strictly excluding cool slate cat (b >= r)
      return r - b >= 22 && r >= 85 && lum <= 236;
    case 'violet':
      return b - g >= 18 && r >= 98 && b >= 148 && r - g >= 10;
    case 'emerald':
      return g - r >= 22 && g >= 120 && b <= 185;
  }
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

function morphDilate(mask: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  const out = new Uint8Array(w * h);
  const r2 = radius * radius;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (mask[idx]) {
        out[idx] = 1;
        continue;
      }
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      let hit = false;
      for (let yy = y0; yy <= y1 && !hit; yy++) {
        const dy = yy - y;
        const row = yy * w;
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx - x;
          if (dx * dx + dy * dy <= r2 && mask[row + xx]) {
            hit = true;
            break;
          }
        }
      }
      if (hit) out[idx] = 1;
    }
  }
  return out;
}

function morphErode(mask: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  const out = new Uint8Array(w * h);
  const r2 = radius * radius;
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      const idx = y * w + x;
      if (!mask[idx]) continue;
      let ok = true;
      for (let dy = -radius; dy <= radius && ok; dy++) {
        const row = (y + dy) * w;
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy <= r2 && !mask[row + x + dx]) {
            ok = false;
            break;
          }
        }
      }
      if (ok) out[idx] = 1;
    }
  }
  return out;
}

function morphClose(mask: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  return morphErode(morphDilate(mask, w, h, radius), w, h, radius);
}

function morphOpen(mask: Uint8Array, w: number, h: number, radius = 1): Uint8Array {
  return morphDilate(morphErode(mask, w, h, radius), w, h, radius);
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
  for (let i = 0; i < n; i++) {
    out[i] = exterior[i] ? 0 : 1;
  }
  return out;
}

function maskBBox(mask: Uint8Array, w: number, h: number): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  count: number;
} {
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  let count = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      count++;
    }
  }
  if (count === 0) {
    return { minX: 0, maxX: w - 1, minY: 0, maxY: h - 1, cx: w / 2, cy: h / 2, count: 0 };
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, count };
}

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

function medianOf(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const MORPH_GRID_W = 480;
const MORPH_GRID_H = 300;
const MORPH_GRID_SCALE = 2; // 2x of 240x150 viewBox (0.5px precision)

interface NormalizedGridKeyframe {
  inkGrid: Uint8Array;
  bellyGrid: Uint8Array;
  creaseGrid: Uint8Array;
  propGrid: Uint8Array;
  inkSdf: SdfGrid;
  bellySdf: SdfGrid;
  creaseSdf: SdfGrid;
  hasBelly: boolean;
  hasCrease: boolean;
  hasProp: boolean;
}

/**
 * Projects a binary mask from source cell space `(srcW x srcH)` onto the shared
 * `480 x 300` (2x viewBox) normalized grid using bilinear-filtered resampling.
 */
function projectMaskToMorphGrid(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  uniformScale: number,
  offsetX: number,
  offsetY: number,
): Uint8Array {
  const dst = new Uint8Array(MORPH_GRID_W * MORPH_GRID_H);
  const invScale = 1 / Math.max(1e-6, uniformScale);
  const invGrid = 1 / MORPH_GRID_SCALE;

  for (let gy = 0; gy < MORPH_GRID_H; gy++) {
    const vy = (gy + 0.5) * invGrid;
    const sy = (vy - offsetY) * invScale - 0.5;
    if (sy < -0.5 || sy > srcH - 0.5) continue;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));
    const r0 = y0 * srcW;
    const r1 = y1 * srcW;
    const dRow = gy * MORPH_GRID_W;

    for (let gx = 0; gx < MORPH_GRID_W; gx++) {
      const vx = (gx + 0.5) * invGrid;
      const sx = (vx - offsetX) * invScale - 0.5;
      if (sx < -0.5 || sx > srcW - 0.5) continue;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const top = src[r0 + x0] * (1 - fx) + src[r0 + x1] * fx;
      const bot = src[r1 + x0] * (1 - fx) + src[r1 + x1] * fx;
      if (top * (1 - fy) + bot * fy >= 0.5) {
        dst[dRow + gx] = 1;
      }
    }
  }
  return dst;
}

function maskHasAnyPixels(mask: Uint8Array): boolean {
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) return true;
  }
  return false;
}

/**
 * Converts clean `480 x 300` morphed binary masks into a smooth Cubic Bezier `BakedVectorFrame`,
 * deriving `coat` directly from `erode(ink, 2) - dilate(belly, 1) - crease` so `coat` is ALWAYS
 * concentric inside `ink` with zero self-intersections, zero ear wiggles, and crisp 1px rims.
 */
function traceNormalizedMasksToFrame(
  frameNumber: number,
  inkMaskRaw: Uint8Array,
  bellyMaskRaw: Uint8Array,
  creaseMaskRaw: Uint8Array,
  propMaskRaw: Uint8Array,
  spec: SheetSpec,
): BakedVectorFrame {
  const w = MORPH_GRID_W;
  const h = MORPH_GRID_H;

  // Enforce clean silhouette topology on every single frame (exact keyframes & morphed mid-frames)
  const inkMask =
    typeof spec.wallAlignX === 'number'
      ? sealMaskHoles(removeSmallComponents(inkMaskRaw, w, h, 48), w, h)
      : sealMaskHoles(keepLargestComponent(inkMaskRaw, w, h), w, h);

  // Uniform 2px erosion in 480x300 space == exact 1.0px crisp ink rim in 240x150 viewBox
  const interior = morphErode(inkMask, w, h, 2);

  // Clamp white tuxedo chest bib strictly inside interior
  const bellyClamped = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (bellyMaskRaw[i] && interior[i]) bellyClamped[i] = 1;
  }
  const bellyMask = removeSmallComponents(morphClose(bellyClamped, w, h, 1), w, h, 14);
  const bellyHole = morphDilate(bellyMask, w, h, 1);

  // Clamp narrow anatomical paw creases inside interior and outside bellyHole
  const creaseClamped = new Uint8Array(w * h);
  if (spec.preservePawCreases !== false) {
    for (let i = 0; i < w * h; i++) {
      if (creaseMaskRaw[i] && interior[i] && !bellyHole[i]) creaseClamped[i] = 1;
    }
  }
  const creaseMask = removeSmallComponents(creaseClamped, w, h, 6);

  // Derive solid rim-locked coat directly from the clean morphed silhouette
  const coatRaw = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (interior[i] && !bellyHole[i] && !creaseMask[i]) coatRaw[i] = 1;
  }
  const coatMask = removeSmallComponents(morphClose(coatRaw, w, h, 1), w, h, 58);

  const traceOpts = {
    smoothPasses: 3,
    epsilon: 0.68,
    scaleX: 1 / MORPH_GRID_SCALE,
    scaleY: 1 / MORPH_GRID_SCALE,
    offsetX: 0,
    offsetY: 0,
  };

  const ink = maskToSvgPath(inkMask, w, h, { ...traceOpts, minArea: 14 });
  const rawCoat = maskToSvgPath(coatMask, w, h, {
    ...traceOpts,
    minArea: 58,
    smoothPasses: 2,
  });
  const coat = stripMicroCoatSpecks(rawCoat, 13.5);
  const belly = maskToSvgPath(bellyMask, w, h, { ...traceOpts, minArea: 12, smoothPasses: 2 });
  const prop =
    spec.propMode !== 'none'
      ? maskToSvgPath(propMaskRaw, w, h, {
          ...traceOpts,
          minArea: 6,
          smoothPasses: 2,
          epsilon: 0.55,
        })
      : '';

  const baseFrame: BakedVectorFrame = {
    n: frameNumber,
    ink,
    coat,
    sh: [r1(spec.anchorX), r1(spec.floorY + 1.4), 38, 5.0],
  };
  if (belly) baseFrame.belly = belly;
  if (prop) baseFrame.prop = prop;

  const smoothed = smoothFrameToCubicBeziers(baseFrame, 0.24);
  smoothed.coat = stripMicroCoatSpecks(smoothed.coat, 13.5);
  return smoothed;
}

/**
 * Resamples 16 normalized SDF keyframes into `targetCount` liquid-smooth 60fps frames using
 * bidirectional Diffeomorphic Demons SDF Morphing (zero polygon twists, zero ear wiggles).
 */
function morphKeyframesSdfTo60fps(
  keyframes: NormalizedGridKeyframe[],
  spec: SheetSpec,
): BakedVectorFrame[] {
  const n = keyframes.length;
  const w = spec.frameWeights && spec.frameWeights.length === n ? spec.frameWeights : new Array(n).fill(1);
  const cum: number[] = [0];
  let totalW = 0;
  for (let i = 0; i < n; i++) {
    totalW += w[i];
    cum.push(totalW);
  }

  // Precompute bidirectional diffeomorphic Demons warp fields for all 16 adjacent keyframe pairs
  const pairWarps: SymmetricSdfWarp[] = new Array(n);
  for (let k = 0; k < n; k++) {
    const a = keyframes[k];
    const b = keyframes[(k + 1) % n];
    pairWarps[k] = buildSymmetricSdfWarp(a.inkSdf, b.inkSdf, {
      halfRes: true,
      iterations: 14,
      maxStepPx: 3.0,
    });
  }

  // Cache exact traced keyframes so snaps at boundaries are instant & bit-consistent
  const exactTraced: Array<BakedVectorFrame | null> = new Array(n).fill(null);
  const getExactFrame = (k: number, frameNumber: number): BakedVectorFrame => {
    let cached = exactTraced[k];
    if (!cached) {
      const kf = keyframes[k];
      cached = traceNormalizedMasksToFrame(
        frameNumber,
        kf.inkGrid,
        kf.bellyGrid,
        kf.creaseGrid,
        kf.propGrid,
        spec,
      );
      exactTraced[k] = cached;
    }
    return { ...cached, n: frameNumber };
  };

  const emptyMask = new Uint8Array(MORPH_GRID_W * MORPH_GRID_H);
  const out: BakedVectorFrame[] = [];

  for (let outIdx = 0; outIdx < spec.targetFrames; outIdx++) {
    const u = (outIdx / spec.targetFrames) * totalW;
    let k = 0;
    while (k < n - 1 && cum[k + 1] <= u) k++;
    const segLen = Math.max(1e-6, cum[k + 1] - cum[k]);
    const localT = Math.min(1, Math.max(0, (u - cum[k]) / segLen));
    const nextK = (k + 1) % n;

    if (localT <= 0.04) {
      out.push(getExactFrame(k, outIdx + 1));
      continue;
    }
    if (localT >= 0.96) {
      out.push(getExactFrame(nextK, outIdx + 1));
      continue;
    }

    const a = keyframes[k];
    const b = keyframes[nextK];
    const warp = pairWarps[k];

    // 1. Diffeomorphic SDF morph of the main silhouette (ears stay locked, paws/tail glide smoothly)
    const inkMorphed = morphSdfSymmetricToMask(
      a.inkSdf,
      b.inkSdf,
      warp.pullAtoB,
      warp.pullBtoA,
      localT,
    );

    // 2. Warp tuxedo chest bib using the EXACT SAME diffeomorphic body warp field
    let bellyMorphed: Uint8Array;
    if (a.hasBelly && b.hasBelly) {
      bellyMorphed = morphSdfSymmetricToMask(
        a.bellySdf,
        b.bellySdf,
        warp.pullAtoB,
        warp.pullBtoA,
        localT,
      );
    } else if (a.hasBelly && localT < 0.5) {
      bellyMorphed = a.bellyGrid;
    } else if (b.hasBelly && localT >= 0.5) {
      bellyMorphed = b.bellyGrid;
    } else {
      bellyMorphed = emptyMask;
    }

    // 3. Warp narrow paw creases using the same body warp field
    let creaseMorphed: Uint8Array;
    if (a.hasCrease && b.hasCrease) {
      creaseMorphed = morphSdfSymmetricToMask(
        a.creaseSdf,
        b.creaseSdf,
        warp.pullAtoB,
        warp.pullBtoA,
        localT,
      );
    } else if (a.hasCrease && localT < 0.45) {
      creaseMorphed = a.creaseGrid;
    } else if (b.hasCrease && localT > 0.55) {
      creaseMorphed = b.creaseGrid;
    } else {
      creaseMorphed = emptyMask;
    }

    // 4. Component-matched local SDF morph for tools, sparkles, stars, teardrops, anger puff
    const propMorphed =
      spec.propMode !== 'none' && (a.hasProp || b.hasProp)
        ? morphPropMasksSdf(a.propGrid, b.propGrid, MORPH_GRID_W, MORPH_GRID_H, localT, 120)
        : emptyMask;

    out.push(
      traceNormalizedMasksToFrame(
        outIdx + 1,
        inkMorphed,
        bellyMorphed,
        creaseMorphed,
        propMorphed,
        spec,
      ),
    );
  }
  return out;
}

function bakeSingleNb3Sheet(spec: SheetSpec): BakedAnimationClip {
  const imagePath = path.join(IMG_DIR, spec.imageFile);
  const decoded = decodeImageToRgba(imagePath);
  const sheetW = decoded.width;
  const sheetH = decoded.height;
  const rows = 4;
  const cols = 4;

  interface ExtractedCell {
    row: number;
    col: number;
    w: number;
    h: number;
    inkMask: Uint8Array;
    bellyMask: Uint8Array;
    creaseMask: Uint8Array;
    propMask: Uint8Array;
    bbox: ReturnType<typeof maskBBox>;
    combinedMaxX: number;
    combinedMinX: number;
  }

  const cells: ExtractedCell[] = [];

  for (let idx = 0; idx < 16; idx++) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x0 = Math.round((c * sheetW) / cols);
    const y0 = Math.round((r * sheetH) / rows);
    const x1 = Math.min(sheetW, Math.round(((c + 1) * sheetW) / cols));
    const y1 = Math.min(sheetH, Math.round(((r + 1) * sheetH) / rows));
    const pad = 4;
    const w = Math.max(1, x1 - x0 - pad * 2);
    const h = Math.max(1, y1 - y0 - pad * 2);

    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const srcRow = ((y0 + pad + y) * sheetW + (x0 + pad)) * 4;
      rgba.set(decoded.data.subarray(srcRow, srcRow + w * 4), y * w * 4);
    }

    const catRaw = new Uint8Array(w * h);
    const propRaw = new Uint8Array(w * h);

    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const cr = rgba[o];
      const cg = rgba[o + 1];
      const cb = rgba[o + 2];
      const lum = lumOf(cr, cg, cb);

      if (isPropPixel(cr, cg, cb, spec.propMode)) {
        propRaw[i] = 1;
      } else if (lum < 160) {
        catRaw[i] = 1;
      }
    }

    // Seal cat silhouette cleanly:
    // - For Peek-a-Boo, allow a second tail-tip component peeking at the left seam (>= 140px)
    // - For all other clips, keep strictly the single largest connected cat contour (eliminates stray speed ticks!)
    const closedCat = morphClose(catRaw, w, h, 1);
    let inkMask: Uint8Array;
    if (typeof spec.wallAlignX === 'number') {
      inkMask = sealMaskHoles(removeSmallComponents(closedCat, w, h, 140), w, h);
    } else {
      inkMask = sealMaskHoles(keepLargestComponent(closedCat, w, h), w, h);
    }

    const bbox = maskBBox(inkMask, w, h);
    const bodyH = Math.max(1, bbox.maxY - bbox.minY);

    // Extract clean white tuxedo chest bib strictly inside sealedInk (avoiding 1px outer AA crust)
    const bellyRaw = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        if (!inkMask[i]) continue;
        if (!inkMask[i - 1] || !inkMask[i + 1] || !inkMask[i - w] || !inkMask[i + w]) continue;
        if (propRaw[i]) continue;
        const o = i * 4;
        const cr = rgba[o];
        const cg = rgba[o + 1];
        const cb = rgba[o + 2];
        const lum = lumOf(cr, cg, cb);
        const sat = Math.max(cr, cg, cb) - Math.min(cr, cg, cb);
        if (lum >= 186 && sat <= 36) {
          bellyRaw[i] = 1;
        }
      }
    }
    const bellyMask = removeSmallComponents(morphClose(bellyRaw, w, h, 1), w, h, 35);

    // Clean prop mask (remove tiny 1-8px JPEG dust specks while keeping all stars, sparkles, teardrops, tools)
    const minPropPx = spec.propMode === 'terracotta' ? 14 : 10;
    const propMask =
      spec.propMode === 'none'
        ? new Uint8Array(w * h)
        : removeSmallComponents(morphClose(propRaw, w, h, 1), w, h, minPropPx);

    // Extract narrow anatomical paw-separation creases (strictly absorbing broad back shadows into flat coat)
    const interior = morphErode(inkMask, w, h, 3);
    const bellyHole = morphDilate(bellyMask, w, h, 1);

    let creaseMask: Uint8Array = new Uint8Array(w * h);
    if (spec.preservePawCreases !== false) {
      const darkPixels = new Uint8Array(w * h);
      const minCreaseY = Math.round(bbox.minY + bodyH * 0.28);
      for (let y = minCreaseY; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          if (!interior[i] || bellyHole[i] || propMask[i]) continue;
          const o = i * 4;
          const lum = lumOf(rgba[o], rgba[o + 1], rgba[o + 2]);
          if (lum < 45) darkPixels[i] = 1;
        }
      }
      // Morphological top-hat: keep ONLY narrow dark strokes (width <= 5px), NEVER broad shadow patches!
      const broadDark = morphOpen(darkPixels, w, h, 3);
      for (let i = 0; i < w * h; i++) {
        if (darkPixels[i] && !broadDark[i]) creaseMask[i] = 1;
      }
      creaseMask = removeSmallComponents(creaseMask, w, h, 14);
    }

    const propBox = maskBBox(propMask, w, h);
    const combinedMinX = propBox.count > 0 ? Math.min(bbox.minX, propBox.minX) : bbox.minX;
    const combinedMaxX = propBox.count > 0 ? Math.max(bbox.maxX, propBox.maxX) : bbox.maxX;

    cells.push({
      row: r,
      col: c,
      w,
      h,
      inkMask,
      bellyMask,
      creaseMask,
      propMask,
      bbox,
      combinedMinX,
      combinedMaxX,
    });
  }

  // Uniform scale across all 16 cells based on median grounded body height
  const bodyHeights = cells.map((c) => c.bbox.maxY - c.bbox.minY).filter((h) => h > 80);
  const refBodyH =
    typeof spec.wallAlignX === 'number'
      ? Math.max(...bodyHeights)
      : medianOf(bodyHeights);
  let uniformScale = spec.targetBodyH / Math.max(1, refBodyH);

  // Guard horizontal fit inside 240px viewBox (especially for wide props like saw/wrench/mallet)
  const maxSpanX = Math.max(...cells.map((c) => c.combinedMaxX - c.combinedMinX));
  if (maxSpanX * uniformScale > 208) {
    uniformScale = 208 / maxSpanX;
  }

  // Per-row floor baseline (fixes subtle ~15px vertical row centering differences in 4x4 sheets
  // while preserving genuine airborne jump lift inside a row!)
  const rowFloorYs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const rowCells = cells.filter((c) => c.row === r);
    const maxYs = rowCells.map((c) => c.bbox.maxY).sort((a, b) => a - b);
    rowFloorYs[r] = maxYs[maxYs.length - 1];
  }

  // For Peek-a-Boo: find the razor-consistent invisible left wall coordinate across wall-touching frames
  const wallTouchMinXs = cells
    .filter((c) => c.bbox.minX >= 158 && c.bbox.minX <= 185)
    .map((c) => c.bbox.minX);
  const wallSrcX =
    wallTouchMinXs.length > 0 ? medianOf(wallTouchMinXs) : medianOf(cells.map((c) => c.bbox.minX));

  // For locked horizontal mode (Page-Builder tools with stationary nail/bolt/screw/plank),
  // compute a uniform per-row horizontal anchor using median combined center so floor props NEVER slide!
  const rowCenterXs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const rowCells = cells.filter((c) => c.row === r);
    rowCenterXs[r] = medianOf(rowCells.map((c) => (c.combinedMinX + c.combinedMaxX) / 2));
  }

  // Project all 16 keyframes onto the shared 480x300 normalized grid and build exact Euclidean SDFs
  const gridKeyframes: NormalizedGridKeyframe[] = cells.map((cell) => {
    let offsetX: number;
    if (typeof spec.wallAlignX === 'number') {
      offsetX = spec.wallAlignX - wallSrcX * uniformScale;
    } else if (spec.lockCellHorizontal) {
      offsetX = spec.anchorX - rowCenterXs[cell.row] * uniformScale;
    } else {
      offsetX = spec.anchorX - cell.bbox.cx * uniformScale;
    }

    let offsetY: number;
    if (typeof spec.wallAlignX === 'number') {
      const globalFloorY = Math.max(...rowFloorYs);
      offsetY = spec.floorY - globalFloorY * uniformScale;
    } else if (spec.preserveJumpLift) {
      offsetY = spec.floorY - rowFloorYs[cell.row] * uniformScale;
    } else {
      offsetY = spec.floorY - cell.bbox.maxY * uniformScale;
    }

    const inkProj = projectMaskToMorphGrid(cell.inkMask, cell.w, cell.h, uniformScale, offsetX, offsetY);
    const inkGrid =
      typeof spec.wallAlignX === 'number'
        ? sealMaskHoles(removeSmallComponents(inkProj, MORPH_GRID_W, MORPH_GRID_H, 48), MORPH_GRID_W, MORPH_GRID_H)
        : sealMaskHoles(keepLargestComponent(inkProj, MORPH_GRID_W, MORPH_GRID_H), MORPH_GRID_W, MORPH_GRID_H);

    const bellyProj = projectMaskToMorphGrid(cell.bellyMask, cell.w, cell.h, uniformScale, offsetX, offsetY);
    const bellyGrid = removeSmallComponents(bellyProj, MORPH_GRID_W, MORPH_GRID_H, 14);

    const creaseProj = projectMaskToMorphGrid(cell.creaseMask, cell.w, cell.h, uniformScale, offsetX, offsetY);
    const creaseGrid = removeSmallComponents(creaseProj, MORPH_GRID_W, MORPH_GRID_H, 6);

    const propGrid =
      spec.propMode !== 'none'
        ? projectMaskToMorphGrid(cell.propMask, cell.w, cell.h, uniformScale, offsetX, offsetY)
        : new Uint8Array(MORPH_GRID_W * MORPH_GRID_H);

    const hasBelly = maskHasAnyPixels(bellyGrid);
    const hasCrease = maskHasAnyPixels(creaseGrid);
    const hasProp = maskHasAnyPixels(propGrid);

    return {
      inkGrid,
      bellyGrid,
      creaseGrid,
      propGrid,
      inkSdf: computeSignedDistanceField(inkGrid, MORPH_GRID_W, MORPH_GRID_H),
      bellySdf: hasBelly
        ? computeSignedDistanceField(bellyGrid, MORPH_GRID_W, MORPH_GRID_H)
        : { width: MORPH_GRID_W, height: MORPH_GRID_H, data: new Float32Array(MORPH_GRID_W * MORPH_GRID_H).fill(999) },
      creaseSdf: hasCrease
        ? computeSignedDistanceField(creaseGrid, MORPH_GRID_W, MORPH_GRID_H)
        : { width: MORPH_GRID_W, height: MORPH_GRID_H, data: new Float32Array(MORPH_GRID_W * MORPH_GRID_H).fill(999) },
      hasBelly,
      hasCrease,
      hasProp,
    };
  });

  const frames60 = morphKeyframesSdfTo60fps(gridKeyframes, spec);

  const clip: BakedAnimationClip = {
    id: spec.id,
    setId: spec.setId,
    name: spec.name,
    role: 'loop',
    subtitle: spec.subtitle,
    fps: spec.fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, frames60.length - 1],
    palette: spec.propColor
      ? { ...DEFAULT_EYELESS_CAT_PALETTE, prop: spec.propColor }
      : { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: sheetW,
      originalHeight: sheetH,
      originalBytes: decoded.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: frames60,
  };

  fs.writeFileSync(path.join(SETS_DIR, spec.fileName), JSON.stringify(clip), 'utf8');
  console.log(`✓ Baked ${spec.fileName} (${clip.id}: ${clip.frames.length}f @ ${clip.fps}fps, scale=${uniformScale.toFixed(3)})`);
  return clip;
}

const ALL_SPECS: SheetSpec[] = [
  {
    id: 'cat-annoyed',
    fileName: 'annoyed.json',
    imageFile: 'annoyed-grumpy.jpeg',
    name: 'Annoyed Grumpy Puff',
    subtitle: '108f @ 60fps (1.8s) Nano Banana 3 grumpy airplane ears & pulsing coral anger puff with Two-Tone Rim Lock',
    family: 'idle',
    slot: 'annoyed',
    setId: 'eyeless-cat-reactions',
    propMode: 'red',
    propColor: '#EF4444',
    targetFrames: 108,
    fps: 60,
    heroIdx: 42,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.85, 0.9, 1.0, 1.25, 1.25, 1.25, 1.25, 1.2, 1.2, 1.2, 1.15, 0.95, 0.9, 0.85, 0.85],
  },
  {
    id: 'cat-crying',
    fileName: 'crying.json',
    imageFile: 'crying.jpeg',
    name: 'Crying Sad Sob',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 paws-on-face sobbing with sky-blue teardrops & Two-Tone Rim Lock',
    family: 'idle',
    slot: 'crying',
    setId: 'eyeless-cat-reactions',
    propMode: 'cyan',
    propColor: '#38BDF8',
    targetFrames: 114,
    fps: 60,
    heroIdx: 50,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.9, 0.95, 1.05, 1.25, 1.3, 1.3, 1.3, 1.25, 1.25, 1.2, 1.15, 0.95, 0.9, 0.85, 0.85],
  },
  {
    id: 'cat-laughing',
    fileName: 'laughing.json',
    imageFile: 'laugh.jpeg',
    name: 'Laughing Hard',
    subtitle: '108f @ 60fps (1.8s) Nano Banana 3 clasped-paw belly laugh with golden sparkles & Two-Tone Rim Lock',
    family: 'idle',
    slot: 'laughing',
    setId: 'eyeless-cat-reactions',
    propMode: 'amber',
    propColor: '#F59E0B',
    targetFrames: 108,
    fps: 60,
    heroIdx: 42,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.85, 0.95, 1.0, 1.2, 1.2, 1.25, 1.25, 1.2, 1.2, 1.15, 1.05, 0.95, 0.9, 0.85, 0.85],
  },
  {
    id: 'cat-confused-meow',
    fileName: 'confusedMeow.json',
    imageFile: 'confused.jpeg',
    name: 'Confused Meow',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 head tilt with chin paw & floating terracotta question mark',
    family: 'idle',
    slot: 'confused-meow',
    setId: 'eyeless-cat-reactions',
    propMode: 'terracotta',
    propColor: '#C8704B',
    targetFrames: 114,
    fps: 60,
    heroIdx: 48,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.85, 0.9, 1.05, 1.25, 1.3, 1.3, 1.3, 1.25, 1.25, 1.15, 1.0, 0.9, 0.85, 0.85, 0.85],
  },
  {
    id: 'cat-celebrate',
    fileName: 'celebrate.json',
    imageFile: 'celebration.jpeg',
    name: 'Celebration Cheer',
    subtitle: '108f @ 60fps (1.8s) Nano Banana 3 joyful airborne double fist-pump cheer with golden confetti stars',
    family: 'idle',
    slot: 'celebrate',
    setId: 'eyeless-cat-reactions',
    propMode: 'amber',
    propColor: '#F59E0B',
    targetFrames: 108,
    fps: 60,
    heroIdx: 38,
    targetBodyH: 100,
    anchorX: 118,
    floorY: 135.2,
    preserveJumpLift: true,
    preservePawCreases: true,
    frameWeights: [0.8, 0.9, 0.9, 1.1, 1.25, 1.3, 1.25, 1.15, 1.15, 1.15, 1.15, 1.05, 0.95, 0.9, 0.85, 0.85],
  },
  {
    id: 'cat-dizzy',
    fileName: 'dizzy.json',
    imageFile: 'dizzy.jpeg',
    name: 'Dizzy Overload Wobble',
    subtitle: '120f @ 60fps (2.0s) Nano Banana 3 swaying overload wobble with violet orbiting star halo',
    family: 'idle',
    slot: 'dizzy',
    setId: 'eyeless-cat-reactions',
    propMode: 'violet',
    propColor: '#8B5CF6',
    targetFrames: 120,
    fps: 60,
    heroIdx: 48,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.8, 0.9, 1.1, 1.2, 1.15, 1.2, 1.25, 1.2, 1.2, 1.25, 1.2, 1.15, 1.05, 0.9, 0.85, 0.8],
  },
  {
    id: 'cat-sleepy-yawn',
    fileName: 'sleepyYawn.json',
    imageFile: 'yawn.jpeg',
    name: 'Sleepy Yawn & Stretch',
    subtitle: '132f @ 60fps (2.2s) Nano Banana 3 deep front-paw stretch with drooping airplane ears & tall S-tail',
    family: 'idle',
    slot: 'sleepy-yawn',
    setId: 'eyeless-cat-reactions',
    propMode: 'none',
    targetFrames: 132,
    fps: 60,
    heroIdx: 60,
    targetBodyH: 98,
    anchorX: 120,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.95, 1.0, 1.1, 1.2, 1.35, 1.45, 1.45, 1.4, 1.3, 1.15, 1.0, 0.95, 0.9, 0.85, 0.85],
  },
  {
    id: 'cat-peek-a-boo',
    fileName: 'peekABoo.json',
    imageFile: 'peak-apo.jpeg',
    name: 'Peek-a-Boo Edge Curious',
    subtitle: '132f @ 60fps (2.2s) Nano Banana 3 flush edge peek-a-boo lean with twitching ear & sky-blue sparkle',
    family: 'idle',
    slot: 'peek-a-boo',
    setId: 'eyeless-cat-reactions',
    propMode: 'cyan',
    propColor: '#38BDF8',
    targetFrames: 132,
    fps: 60,
    heroIdx: 54,
    targetBodyH: 100,
    anchorX: 118,
    floorY: 135.2,
    wallAlignX: 74,
    preservePawCreases: true,
    frameWeights: [0.8, 0.9, 1.0, 1.1, 1.25, 1.35, 1.35, 1.4, 1.35, 1.35, 1.35, 1.25, 1.15, 0.95, 0.85, 0.8],
  },
  {
    id: 'cat-proud-applause',
    fileName: 'proudApplause.json',
    imageFile: 'clap.jpeg',
    name: 'Proud Head-Nod & Applause',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 rhythmic paw claps & satisfied head nod with emerald glints',
    family: 'idle',
    slot: 'proud-applause',
    setId: 'eyeless-cat-reactions',
    propMode: 'emerald',
    propColor: '#10B981',
    targetFrames: 114,
    fps: 60,
    heroIdx: 40,
    targetBodyH: 102,
    anchorX: 118,
    floorY: 135.2,
    preservePawCreases: true,
    frameWeights: [0.85, 0.9, 0.95, 1.1, 1.15, 1.2, 1.15, 1.2, 1.15, 1.25, 1.15, 1.2, 1.2, 1.0, 0.9, 0.85],
  },
  // 4 Varied Page-Builder Loader Animations (Hammer, Wrench, Screwdriver, Saw)
  {
    id: 'cat-page-builder',
    fileName: 'pageBuilder.json',
    imageFile: 'hammer-load.jpeg',
    name: 'Page-Builder: Hammering',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 builder cat hammering a UI peg into place with terracotta mallet',
    family: 'actions',
    slot: 'page-builder',
    setId: 'eyeless-cat-actions',
    propMode: 'terracotta',
    propColor: '#D96B38',
    targetFrames: 114,
    fps: 60,
    heroIdx: 54,
    targetBodyH: 96,
    anchorX: 120,
    floorY: 135.2,
    preserveJumpLift: true,
    lockCellHorizontal: true,
    preservePawCreases: true,
    frameWeights: [0.9, 0.9, 1.0, 1.0, 1.05, 1.25, 1.05, 1.3, 1.05, 1.05, 1.3, 1.2, 1.05, 1.0, 0.95, 0.9],
  },
  {
    id: 'cat-page-builder-wrench',
    fileName: 'pageBuilderWrench.json',
    imageFile: 'key-load.jpeg',
    name: 'Page-Builder: Wrench Tighten',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 builder cat cranking a terracotta wrench onto a UI bolt',
    family: 'actions',
    slot: 'page-builder-wrench',
    setId: 'eyeless-cat-actions',
    propMode: 'terracotta',
    propColor: '#D96B38',
    targetFrames: 114,
    fps: 60,
    heroIdx: 44,
    targetBodyH: 96,
    anchorX: 120,
    floorY: 135.2,
    preserveJumpLift: true,
    lockCellHorizontal: true,
    preservePawCreases: true,
    frameWeights: [0.9, 0.95, 1.0, 1.05, 1.1, 1.25, 1.25, 1.1, 1.0, 1.1, 1.25, 1.2, 1.05, 1.15, 0.95, 0.9],
  },
  {
    id: 'cat-page-builder-screwdriver',
    fileName: 'pageBuilderScrewdriver.json',
    imageFile: 'key2-load.jpeg',
    name: 'Page-Builder: Screwdriver',
    subtitle: '114f @ 60fps (1.9s) Nano Banana 3 builder cat driving a UI screw flush with terracotta screwdriver',
    family: 'actions',
    slot: 'page-builder-screwdriver',
    setId: 'eyeless-cat-actions',
    propMode: 'terracotta',
    propColor: '#D96B38',
    targetFrames: 114,
    fps: 60,
    heroIdx: 74,
    targetBodyH: 96,
    anchorX: 120,
    floorY: 135.2,
    preserveJumpLift: true,
    lockCellHorizontal: true,
    preservePawCreases: true,
    frameWeights: [0.9, 0.95, 1.0, 1.05, 1.1, 1.1, 1.1, 1.1, 1.1, 1.15, 1.3, 1.15, 1.0, 1.2, 1.15, 0.9],
  },
  {
    id: 'cat-page-builder-saw',
    fileName: 'pageBuilderSaw.json',
    imageFile: 'load.jpeg',
    name: 'Page-Builder: Sawing Plank',
    subtitle: '120f @ 60fps (2.0s) Nano Banana 3 builder cat sawing a wooden UI block cleanly in half',
    family: 'actions',
    slot: 'page-builder-saw',
    setId: 'eyeless-cat-actions',
    propMode: 'terracotta',
    propColor: '#D96B38',
    targetFrames: 120,
    fps: 60,
    heroIdx: 48,
    targetBodyH: 96,
    anchorX: 120,
    floorY: 135.2,
    preserveJumpLift: true,
    lockCellHorizontal: true,
    preservePawCreases: true,
    frameWeights: [0.9, 0.95, 1.0, 1.05, 1.1, 1.1, 1.1, 1.1, 1.1, 1.15, 1.3, 1.2, 1.0, 1.25, 1.05, 0.9],
  },
];

function upsertHeroManifest(bakedEntries: Array<{ spec: SheetSpec; clip: BakedAnimationClip }>): void {
  const manifest = JSON.parse(fs.readFileSync(HERO_MANIFEST_PATH, 'utf8')) as Array<Record<string, unknown>>;
  const map = new Map(manifest.map((entry) => [String(entry.id), entry]));

  for (const { spec, clip } of bakedEntries) {
    const heroFrame = clip.frames[Math.min(spec.heroIdx, clip.frames.length - 1)] ?? clip.frames[0];
    map.set(clip.id, {
      id: clip.id,
      group: spec.family,
      slot: spec.slot,
      file: spec.fileName,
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
  console.log('Baking all 13 GitHub Nano Banana 3 sprite sheets at 60fps with Two-Tone Rim Lock...');
  const bakedEntries = ALL_SPECS.map((spec) => ({
    spec,
    clip: bakeSingleNb3Sheet(spec),
  }));
  upsertHeroManifest(bakedEntries);
  console.log('✓ All 13 GitHub Nano Banana 3 clips baked & registered!');
}

main();
