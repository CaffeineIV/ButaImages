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

  const frames: BakedVectorFrame[] = cellIndicesZeroBased.map((cellIdx, i) => {
    const r = Math.floor(cellIdx / cols);
    const c = cellIdx % cols;
    const crop = {
      x: Math.round(c * cellW + padX),
      y: Math.round(r * cellH + padY),
      width: Math.max(24, Math.round(cellW - padX * 2)),
      height: Math.max(24, Math.round(cellH - padY * 2)),
    };
    const decoded = decodeCroppedCellRgba(imagePath, crop, 240);
    const stripCfg = opts.stripTail ? opts.stripTail(i, cellIdx) : null;
    const cleanRgba = stripCfg
      ? stripRasterTailOpening(decoded.rgba, decoded.width, decoded.height, stripCfg)
      : decoded.rgba;

    const rawFrame = bakeCelCellToVectorFrame(cleanRgba, decoded.width, decoded.height, {
      frameNumber: i + 1,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.85,
      floorBaselineY: 136,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: opts.scaleMultiplier ?? 0.96,
      anchorMode: 'cell-center',
      extractProp: false,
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

// 4. Happy Purr & Knead — happyPurr.json
function rebuildHappyPurr(): BakedAnimationClip {
  const sheetPath = path.join(IMG_DIR, 'happy_purr_tail_1796979438248.jpg');
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 10, 8, 6, 4, 2, 1];

  const baked = bakeGridCellsZeroCrop(sheetPath, order, {
    gridRows: 4,
    gridCols: 4,
    isFloating: false,
    maxW: 162,
    maxH: 108,
    scaleMultiplier: 1.0,
    inset: 0.02,
    stripTail: () => ({
      openRadiusPx: 9.5,
      inkRimPx: 2.6,
      inTailZone: (x, y, b) => {
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        return x < b.minX + w * 0.56 && y > b.minY + h * 0.28;
      },
    }),
  });

  const aligned = baked.frames.map((raw) => {
    const bb = pathBBox(raw.belly);
    const ib = pathBBox(raw.ink);
    const dx = bb ? 132 - bb.cx : ib ? 120 - ib.cx : 0;
    const dy = ib ? 136 - ib.maxY : 0;
    return shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 85, 1, dx, dy);
  });

  const n = aligned.length;
  const frames = aligned.map((f, i) => {
    const fInk = pathBBox(f.ink);
    const hipX = fInk ? fInk.minX + 9.0 : 94;

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: hipX, y: 124 },
      side: -1,
      length: 62,
      inkRadiusBase: 5.5,
      inkRadiusTip: 4.6,
      inkBorder: 1.9,
      baseAngleDeg: -16,
      midCurlDeg: 58,
      tipCurlDeg: 58,
      waveAmpBaseDeg: 9,
      waveAmpMidDeg: 24,
      waveAmpTipDeg: 38,
      phaseLagRad: 2.55,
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

    const pawNums = (rebuilt.ink.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    let pawMaxY = -Infinity;
    for (let k = 0; k + 1 < pawNums.length; k += 2) {
      if (pawNums[k] >= 104 && pawNums[k] <= 152 && pawNums[k + 1] > pawMaxY) {
        pawMaxY = pawNums[k + 1];
      }
    }
    const snapDy = Number.isFinite(pawMaxY) ? 136 - pawMaxY : 0;
    const locked =
      Math.abs(snapDy) > 0.05 ? shiftScaleFrame(rebuilt, 120, 95, 1, 0, snapDy) : rebuilt;

    return {
      ...locked,
      n: i + 1,
      ear: undefined,
      sh: [122, 137.4, 39, 5.2] as [number, number, number, number],
    };
  });

  const clip: BakedAnimationClip = {
    id: 'cat-happy-purr',
    setId: 'eyeless-cat-happy-purr',
    name: 'Happy Purr & Knead',
    role: 'loop',
    subtitle:
      '18f grounded Loader-Cat happy purr & paw-kneading loop with plush un-cropped back & silky tail',
    fps: 13,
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
  saveClip('happyPurr.json', clip);
  return clip;
}

// 5. Curious Head Tilt — headTiltCurious.json
function rebuildHeadTiltCurious(): BakedAnimationClip {
  const clip = loadClip('headTiltCurious.json');
  const n = clip.frames.length;

  const frames = clip.frames.map((raw, i) => {
    const pawBand = bandXStats(raw.ink, 118, 137, 92);
    const ib = pathBBox(raw.ink);
    const dx = pawBand ? 151 - pawBand.maxX : 0;
    const dy = ib ? 136 - ib.maxY : 0;
    const f = shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 90, 1, dx, dy);

    const bellyBox = pathBBox(f.belly);
    const cleanBelly = bellyBox && bellyBox.maxX < 98 ? undefined : f.belly;

    const keepBody = makeHalfPlane({ x: 96, y: 40 }, { x: 90, y: 136 }, { x: 130, y: 95 });
    const stripped = stripTailByHalfPlane({ ...f, belly: cleanBelly }, keepBody);

    const shoulderBand = bandXStats(stripped.ink, 52, 72, 85);
    const shoulderX = shoulderBand ? Math.max(94, Math.min(108, shoulderBand.minX)) : 98;
    const floorLeftBand = bandXStats(stripped.ink, 124, 136, 85);
    const cutFloorX = floorLeftBand ? Math.max(89, Math.min(100, floorLeftBand.minX)) : 91;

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
      root: { x: cutFloorX - 1.5, y: 125 },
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
      minY: 26,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 30);

    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    const pawNums = (rebuilt.ink.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    let pawMaxY = -Infinity;
    for (let k = 0; k + 1 < pawNums.length; k += 2) {
      if (pawNums[k] >= 104 && pawNums[k] <= 152 && pawNums[k + 1] > pawMaxY) {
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
    ...clip,
    fps: 10,
    subtitle: '16f floor-locked seated curious head-tilt loop with plush rounded haunch & silky tail',
    loopRange: [0, frames.length - 1],
    frames,
  };
  saveClip('headTiltCurious.json', next);
  return next;
}

// 6. Belly Rub — idleBellyRub.json
function rebuildBellyRub(): BakedAnimationClip {
  const clip = loadClip('idleBellyRub.json');
  const selected = clip.frames.length === 30 ? clip.frames.slice(2, 28) : clip.frames;
  const loopStart = 5;
  const loopLen = 16;

  const frames = selected.map((raw, i) => {
    const ib = pathBBox(raw.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    const f = dy !== 0 ? shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 95, 1, 0, dy) : raw;
    const fb = pathBBox(f.belly);

    if (i < loopStart) {
      const t = i / (loopStart - 1);
      const hipX = fb ? fb.minX - 13.5 : 100;
      const keepBody = makeHalfPlane(
        { x: hipX + 1, y: 48 },
        { x: hipX - 2, y: 136 },
        { x: 132, y: 95 },
      );
      const stripped = stripTailByHalfPlane(f, keepBody);

      const topY = fb ? Math.max(58, fb.minY - 8) : 64;
      const haunchPatch = buildCurvedBackPatch({
        p0: { x: hipX + 4.5, y: topY },
        p1: { x: hipX - 9.0, y: topY + (135.8 - topY) * 0.34 },
        p2: { x: hipX - 13.5, y: topY + (135.8 - topY) * 0.72 },
        p3: { x: hipX - 3.5, y: 135.8 },
        innerX: hipX + 14.0,
        inkBorder: 2.1,
        outwardSide: -1,
      });
      const rounded = unionBackPatchIntoFrame(stripped, haunchPatch);

      const cfg: TailWaveConfig = {
        root: { x: hipX - 1.5, y: 123 + t * 2 },
        side: -1,
        length: 52 - t * 6,
        inkRadiusBase: 5.3,
        inkRadiusTip: 4.4,
        inkBorder: 1.9,
        baseAngleDeg: -16 + t * 6,
        midCurlDeg: 50 - t * 14,
        tipCurlDeg: 44 - t * 10,
        waveAmpBaseDeg: 5,
        waveAmpMidDeg: 12,
        waveAmpTipDeg: 18,
        phaseLagRad: 2.2,
        maxY: 134.5,
      };
      const spine = buildTravelingWaveSpine(cfg, t * 1.4, 28);
      const rebuilt = attachSilkyTailOnly(rounded, {
        spine,
        inkRadiusBase: cfg.inkRadiusBase,
        inkRadiusTip: cfg.inkRadiusTip,
        inkBorder: cfg.inkBorder,
      });
      return {
        ...rebuilt,
        n: i + 1,
        sh: [120, 137.4, r1(38 + t * 8), 5.2] as [number, number, number, number],
      };
    }

    if (i < loopStart + loopLen) {
      const li = i - loopStart;
      const phase = (li / loopLen) * Math.PI * 2;
      const hipRightX = fb ? Math.max(143, fb.maxX + 9) : 149;

      const keepBody = makeHalfPlane(
        { x: hipRightX + 4, y: 65 },
        { x: hipRightX - 1, y: 138 },
        { x: 96, y: 108 },
      );
      const stripped = stripTailByHalfPlane(f, keepBody);

      const hipPatch = buildCurvedBackPatch({
        p0: { x: hipRightX - 4.0, y: 82 },
        p1: { x: hipRightX + 7.5, y: 96 },
        p2: { x: hipRightX + 7.5, y: 120 },
        p3: { x: hipRightX - 5.0, y: 135.5 },
        innerX: hipRightX - 16.0,
        inkBorder: 2.1,
        outwardSide: 1,
      });
      const rounded = unionBackPatchIntoFrame(stripped, hipPatch);

      const cfg: TailWaveConfig = {
        root: { x: hipRightX - 1.0, y: 121 },
        side: 1,
        length: 56,
        inkRadiusBase: 5.4,
        inkRadiusTip: 4.5,
        inkBorder: 1.9,
        baseAngleDeg: -14,
        midCurlDeg: 56,
        tipCurlDeg: 52,
        waveAmpBaseDeg: 10,
        waveAmpMidDeg: 24,
        waveAmpTipDeg: 36,
        phaseLagRad: 2.55,
        maxY: 134.5,
        minY: 40,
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
        sh: [116, 137.4, 48, 5.2] as [number, number, number, number],
      };
    }

    const t = (i - (loopStart + loopLen)) / (selected.length - 1 - (loopStart + loopLen));
    const hipX = fb ? fb.minX - 13.5 : 100;
    const keepBody = makeHalfPlane(
      { x: hipX + 1, y: 48 },
      { x: hipX - 2, y: 136 },
      { x: 132, y: 95 },
    );
    const stripped = stripTailByHalfPlane(f, keepBody);

    const topY = fb ? Math.max(58, fb.minY - 8) : 64;
    const haunchPatch = buildCurvedBackPatch({
      p0: { x: hipX + 4.5, y: topY },
      p1: { x: hipX - 9.0, y: topY + (135.8 - topY) * 0.34 },
      p2: { x: hipX - 13.5, y: topY + (135.8 - topY) * 0.72 },
      p3: { x: hipX - 3.5, y: 135.8 },
      innerX: hipX + 14.0,
      inkBorder: 2.1,
      outwardSide: -1,
    });
    const rounded = unionBackPatchIntoFrame(stripped, haunchPatch);

    const cfg: TailWaveConfig = {
      root: { x: hipX - 1.5, y: 125 - t * 2 },
      side: -1,
      length: 46 + t * 10,
      inkRadiusBase: 5.3,
      inkRadiusTip: 4.4,
      inkBorder: 1.9,
      baseAngleDeg: -10 - t * 6,
      midCurlDeg: 36 + t * 18,
      tipCurlDeg: 34 + t * 16,
      waveAmpBaseDeg: 5,
      waveAmpMidDeg: 12,
      waveAmpTipDeg: 18,
      phaseLagRad: 2.2,
      maxY: 134.5,
    };
    const spine = buildTravelingWaveSpine(cfg, (1 - t) * 1.4, 28);
    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });
    return {
      ...rebuilt,
      n: i + 1,
      sh: [120, 137.4, r1(46 - t * 8), 5.2] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    ...clip,
    fps: 13,
    subtitle:
      '26f smooth flop, 16f seamless belly-up paw-kicking bliss loop with plush haunch & silky tail, and single roll upright',
    poseHolds: [
      { startIndex: 8, endIndex: 12, rateMul: 0.72, label: 'Happy Belly Bliss' },
      { startIndex: 14, endIndex: 18, rateMul: 0.72, label: 'Playful Paw Kicks' },
    ],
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
  const clip = loadClip('cozyReading.json');
  const n = clip.frames.length;

  const frames = clip.frames.map((raw, i) => {
    const ib = pathBBox(raw.ink);
    const dy = ib ? 136 - ib.maxY : 0;
    const f = dy !== 0 ? shiftScaleFrame(raw, ib?.cx ?? 120, ib?.cy ?? 100, 1, 0, dy) : raw;

    const keepBody = makeHalfPlane({ x: 78, y: 65 }, { x: 75, y: 136 }, { x: 135, y: 110 });
    const stripped = stripTailByHalfPlane(f, keepBody);

    const loafBackPatch = buildCurvedBackPatch({
      p0: { x: 116, y: 74.5 },
      p1: { x: 70, y: 73.5 },
      p2: { x: 58, y: 115.0 },
      p3: { x: 80, y: 135.8 },
      innerX: 116,
      inkBorder: 2.2,
      outwardSide: -1,
      steps: 28,
    });
    const rounded = unionBackPatchIntoFrame(stripped, loafBackPatch);

    const phase = (i / n) * Math.PI * 2;
    const cfg: TailWaveConfig = {
      root: { x: 74, y: 124 },
      side: -1,
      length: 54,
      inkRadiusBase: 5.3,
      inkRadiusTip: 4.4,
      inkBorder: 1.9,
      baseAngleDeg: -14,
      midCurlDeg: 52,
      tipCurlDeg: 54,
      waveAmpBaseDeg: 6,
      waveAmpMidDeg: 18,
      waveAmpTipDeg: 30,
      phaseLagRad: 2.5,
      maxY: 134.5,
      minY: 50,
    };
    const spine = buildTravelingWaveSpine(cfg, phase, 28);

    const rebuilt = attachSilkyTailOnly(rounded, {
      spine,
      inkRadiusBase: cfg.inkRadiusBase,
      inkRadiusTip: cfg.inkRadiusTip,
      inkBorder: cfg.inkBorder,
    });

    return {
      ...rebuilt,
      n: i + 1,
      sh: [128, 137.4, 60, 5.2] as [number, number, number, number],
    };
  });

  const next: BakedAnimationClip = {
    ...clip,
    fps: 10,
    subtitle: '16f cozy lying book-study loop with plush rounded cat-loaf back & silky tail wag',
    loopRange: [0, frames.length - 1],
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
  const floating = rebuildFloatingFront();
  const floatWalkFront = rebuildFloatWalkFront();
  const floatWalkToFront = rebuildFloatWalkToFront();
  const happyPurr = rebuildHappyPurr();
  const curious = rebuildHeadTiltCurious();
  const bellyRub = rebuildBellyRub();
  const idlePointing = rebuildIdlePointing();
  const floatingPointing = rebuildFloatingPointing();
  const cozyReading = rebuildCozyReading();

  updateHeroManifest([
    { clip: floating, family: 'floating', fileName: 'floating.json', heroIdx: 4 },
    { clip: floatWalkFront, family: 'floating', fileName: 'walkFrontSmall.json', heroIdx: 4 },
    { clip: floatWalkToFront, family: 'floating', fileName: 'floatWalkToFront.json', heroIdx: 5 },
    { clip: happyPurr, family: 'idle', fileName: 'happyPurr.json', heroIdx: 5 },
    { clip: curious, family: 'idle', fileName: 'headTiltCurious.json', heroIdx: 6 },
    { clip: bellyRub, family: 'idle', fileName: 'idleBellyRub.json', heroIdx: 11 },
    { clip: idlePointing, family: 'idle', fileName: 'idlePointing.json', heroIdx: 4 },
    { clip: floatingPointing, family: 'floating', fileName: 'floatingPointing.json', heroIdx: 4 },
    { clip: cozyReading, family: 'actions', fileName: 'cozyReading.json', heroIdx: 4 },
  ]);
}

main();
