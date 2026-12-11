/**
 * Bakes the 6 Nano Banana 3 high-frame-count Eyeless Cat sprite sheets into ultra-clean,
 * infinitely scalable pure-SVG Cubic Bezier clips:
 *   1. floating.json         (20f) — Idle Floating (Inner Body Facing Us)
 *   2. floatingLoop.json     (20f) — Floating Walk (Air-Paddle Drift with Expressive Limbs)
 *   3. floatingAndCurve.json (18f) — Floating Leap (Elastic Recoily Magical Curve)
 *   4. floatingCStretch.json (19f) — Floating Stretch (Mid-Air C-Stretch Reaction)
 *   5. walkPivot.json        (20f) — Stretchy C-Curve Walk Pivot (RIGHT -> C-Curve -> LEFT)
 *   6. runPivot.json         (20f) — Stretchy C-Curve Run Skid-Pivot (RIGHT -> C-Curve -> LEFT)
 *
 * Normalizes scale/baseline smoothly across frames, verifies orientation & geometry integrity,
 * and rebuilds src/data/mascotSets/heroManifest.json.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bakeCelCellToVectorFrame,
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedClipRole,
  type BakedVectorFrame,
} from '../src/engine/animationSetBaker';

const SETS_DIR = path.resolve('src/data/mascotSets');
const r1 = (n: number): number => Math.round(n * 10) / 10;

interface BBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

function computePathBBox(d: string | undefined): BBox {
  if (!d) return { minX: 120, maxX: 120, minY: 75, maxY: 75, w: 0, h: 0, cx: 120, cy: 75 };
  const nums = d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
  if (nums.length < 2) {
    return { minX: 120, maxX: 120, minY: 75, maxY: 75, w: 0, h: 0, cx: 120, cy: 75 };
  }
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

function transformPath(
  d: string | undefined,
  fn: (x: number, y: number) => [number, number],
): string | undefined {
  if (!d) return d;
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g);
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

interface Nano3BakeSpec {
  inputPath: string;
  outFile: string;
  id: string;
  setId: string;
  name: string;
  role: BakedClipRole;
  subtitle: string;
  fps: number;
  moveSpeedPx: number;
  gridRows: number;
  gridCols: number;
  frameOrder?: number[];
  mirrorFrames?: number[];
  loopRange?: [number, number];
  floorBaselineY?: number;
  scaleMultiplier?: number;
  smoothness?: number;
  insetRatio?: number;
  maxW?: number;
  maxH?: number;
  floatingCenterY?: number;
  anchorXMode?: 'ink' | 'belly';
}

function bakeNano3Sheet(spec: Nano3BakeSpec): BakedAnimationClip {
  const stat = fs.statSync(spec.inputPath);
  const fullDims = getImageDimensions(spec.inputPath);

  const cellW = fullDims.width / spec.gridCols;
  const cellH = fullDims.height / spec.gridRows;
  const padX = Math.round(cellW * (spec.insetRatio ?? 0.014));
  const padY = Math.round(cellH * (spec.insetRatio ?? 0.018));

  const allCells: Array<{ x: number; y: number; width: number; height: number }> = [];
  for (let r = 0; r < spec.gridRows; r++) {
    for (let c = 0; c < spec.gridCols; c++) {
      allCells.push({
        x: Math.round(c * cellW + padX),
        y: Math.round(r * cellH + padY),
        width: Math.max(24, Math.round(cellW - padX * 2)),
        height: Math.max(24, Math.round(cellH - padY * 2)),
      });
    }
  }

  const order = spec.frameOrder ?? allCells.map((_, i) => i + 1);
  const mirrorSet = new Set(spec.mirrorFrames ?? []);
  const targetFloorY = spec.floorBaselineY ?? 140;
  const maxW = spec.maxW ?? 192;
  const maxH = spec.maxH ?? 116;

  const frames: BakedVectorFrame[] = order.map((rawOneBased, idx) => {
    const cell = allCells[rawOneBased - 1];
    const decoded = decodeCroppedCellRgba(spec.inputPath, cell, 224);
    const rawFrame = bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber: idx + 1,
      mirrorX: mirrorSet.has(rawOneBased),
      viewWidth: 240,
      viewHeight: 150,
      smoothness: spec.smoothness ?? 0.85,
      floorBaselineY: targetFloorY,
      referenceBaselineRatio: 0.84,
      scaleMultiplier: spec.scaleMultiplier ?? 0.94,
      anchorMode: 'cell-center',
    });

    const b = computePathBBox(rawFrame.ink);
    let s = 1;
    if (b.w > maxW) s = Math.min(s, maxW / b.w);
    if (b.h > maxH) s = Math.min(s, maxH / b.h);

    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    const scaledMinY = b.cy + (b.minY - b.cy) * s;

    let dy: number;
    if (spec.setId === 'floating') {
      const targetCy = spec.floatingCenterY ?? 76;
      dy = targetCy - b.cy;
      // Ensure top ears never clip above y=11 and bottom paws stay above y=138
      if (scaledMinY + dy < 11) dy += 11 - (scaledMinY + dy);
      if (scaledMaxY + dy > 138) dy -= scaledMaxY + dy - 138;
    } else {
      dy = targetFloorY - scaledMaxY;
      if (scaledMinY + dy < 10) dy += 10 - (scaledMinY + dy);
    }

    let dx = 120 - b.cx;
    if (spec.anchorXMode === 'belly' && rawFrame.belly) {
      const bb = computePathBBox(rawFrame.belly);
      const scaledBellyCx = b.cx + (bb.cx - b.cx) * s;
      dx = 120 - scaledBellyCx;
      const scaledMinX = b.cx + (b.minX - b.cx) * s;
      const scaledMaxX = b.cx + (b.maxX - b.cx) * s;
      if (scaledMinX + dx < 8) dx += 8 - (scaledMinX + dx);
      if (scaledMaxX + dx > 232) dx -= scaledMaxX + dx - 232;
    }
    const fn = (x: number, y: number): [number, number] => [
      b.cx + (x - b.cx) * s + dx,
      b.cy + (y - b.cy) * s + dy,
    ];

    const frame: BakedVectorFrame = {
      ...rawFrame,
      ink: transformPath(rawFrame.ink, fn) ?? rawFrame.ink,
      coat: transformPath(rawFrame.coat, fn) ?? rawFrame.coat,
      belly: rawFrame.belly ? transformPath(rawFrame.belly, fn) : undefined,
      ear: rawFrame.ear ? transformPath(rawFrame.ear, fn) : undefined,
      prop: rawFrame.prop ? transformPath(rawFrame.prop, fn) : undefined,
    };

    const nb = computePathBBox(frame.ink);
    frame.sh = [
      r1(nb.cx),
      141.5,
      r1(Math.max(22, Math.min(62, nb.w * 0.42))),
      5.0,
    ];
    return frame;
  });

  const clip: BakedAnimationClip = {
    id: spec.id,
    setId: spec.setId,
    name: spec.name,
    role: spec.role,
    subtitle: spec.subtitle,
    fps: spec.fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    ...(spec.loopRange ? { loopRange: spec.loopRange } : {}),
    moveSpeedPx: spec.moveSpeedPx,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: fullDims.width,
      originalHeight: fullDims.height,
      originalBytes: stat.size,
      gridRows: spec.gridRows,
      gridCols: spec.gridCols,
    },
    frames,
  };

  const json = JSON.stringify(clip);
  fs.writeFileSync(path.join(SETS_DIR, spec.outFile), json, 'utf8');
  console.log(
    `✓ Baked ${spec.outFile.padEnd(24)} (${clip.frames.length}f @ ${clip.fps}fps, ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`,
  );
  return clip;
}

function rebuildHeroManifest(): void {
  const manifestPath = path.join(SETS_DIR, 'heroManifest.json');
  const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<{
    id: string;
    file: string;
    group: string;
    slot: string;
    [k: string]: unknown;
  }>;

  const updated = existing.map((entry) => {
    const clipPath = path.join(SETS_DIR, `${entry.file}.json`);
    const clip = JSON.parse(fs.readFileSync(clipPath, 'utf8')) as BakedAnimationClip;
    const heroIdx =
      clip.id === 'cat-playing-yarn-ball'
        ? 14
        : clip.id === 'cat-pouncing' || clip.id === 'cat-stealth-to-pouncing'
          ? 20
          : clip.id === 'cat-idle-to-startled-jump'
            ? 10
            : clip.id === 'cat-rolling-over' || clip.id === 'cat-idle-bat-sway'
              ? Math.min(6, clip.frames.length - 1)
              : clip.id === 'cat-walk-pivot' || clip.id === 'cat-run-pivot'
                ? Math.min(7, clip.frames.length - 1)
                : clip.id === 'cat-floating-and-curve'
                  ? Math.min(7, clip.frames.length - 1)
                  : clip.id === 'cat-floating-c-stretch'
                    ? Math.min(10, clip.frames.length - 1)
                    : clip.id === 'cat-floating'
                      ? Math.min(12, clip.frames.length - 1)
                      : clip.id === 'cat-floating-loop'
                        ? Math.min(4, clip.frames.length - 1)
                        : clip.id === 'cat-idle-belly-rub'
                          ? 12
                          : clip.id === 'cat-stretching'
                            ? 14
                            : clip.id === 'cat-hopping'
                              ? 11
                              : clip.id === 'cat-stealth'
                                ? 14
                                : clip.role === 'loop'
                                  ? 0
                                  : clip.role === 'transition-in'
                                    ? Math.min(16, clip.frames.length - 1)
                                    : Math.min(11, clip.frames.length - 1);

    return {
      id: clip.id,
      file: entry.file,
      group: entry.group,
      slot: entry.slot,
      setId: clip.setId,
      name: clip.name,
      role: clip.role,
      fps: clip.fps,
      frameCount: clip.frames.length,
      frameNumbers: clip.frames.map((f) => f.n),
      viewBox: clip.viewBox,
      palette: clip.palette,
      byteSize: Buffer.byteLength(JSON.stringify(clip), 'utf8'),
      heroFrame: clip.frames[heroIdx] ?? clip.frames[0],
    };
  });

  fs.writeFileSync(manifestPath, JSON.stringify(updated), 'utf8');
  console.log(
    `✓ Rebuilt heroManifest.json: ${updated.length} clips (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`,
  );
}

function auditClipGeometry(file: string): void {
  const clip = JSON.parse(fs.readFileSync(path.join(SETS_DIR, file), 'utf8')) as BakedAnimationClip;
  const boxes = clip.frames.map((f) => computePathBBox(f.ink));
  const bellyRels = clip.frames.map((f, idx) =>
    f.belly ? computePathBBox(f.belly).cx - boxes[idx].cx : 0,
  );
  const minW = Math.min(...boxes.map((b) => b.w));
  const maxW = Math.max(...boxes.map((b) => b.w));
  const minH = Math.min(...boxes.map((b) => b.h));
  const maxH = Math.max(...boxes.map((b) => b.h));
  const minY = Math.min(...boxes.map((b) => b.minY));
  const maxY = Math.max(...boxes.map((b) => b.maxY));
  console.log(
    `  [Audit] ${file.padEnd(24)} n=${clip.frames.length} w=[${minW.toFixed(0)}..${maxW.toFixed(0)}] h=[${minH.toFixed(0)}..${maxH.toFixed(0)}] y=[${minY.toFixed(0)}..${maxY.toFixed(0)}] bellyRel[0]=${bellyRels[0].toFixed(1)} bellyRel[last]=${bellyRels[bellyRels.length - 1].toFixed(1)}`,
  );
}

function main(): void {
  // 1. Idle Floating (Inner Body Facing Us) — 20 smooth frames sequenced by continuous tail & paw wave
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_float_idle_sheet_1796963699069.jpg',
    outFile: 'floating.json',
    id: 'cat-floating',
    setId: 'floating',
    name: 'Idle Floating (Front)',
    role: 'loop',
    subtitle: '20-frame front-facing inner-belly zero-gravity hover loop',
    fps: 15,
    moveSpeedPx: 0,
    gridRows: 4,
    gridCols: 5,
    frameOrder: [1, 2, 4, 15, 12, 9, 5, 17, 18, 19, 14, 7, 3, 10, 11, 13, 8, 6, 16, 20],
    loopRange: [0, 19],
    scaleMultiplier: 1.0,
    maxW: 118,
    maxH: 116,
    floatingCenterY: 76,
    anchorXMode: 'belly',
    insetRatio: 0.015,
  });

  // 2. Floating Walk / Air-Paddle Drift — 20 frames with rich expressive limb cycling
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_float_walk_sheet_1796963698031.jpg',
    outFile: 'floatingLoop.json',
    id: 'cat-floating-loop',
    setId: 'floating',
    name: 'Floating Walk',
    role: 'loop',
    subtitle: '20-frame side-to-side floating drift with expressive limb paddling',
    fps: 20,
    moveSpeedPx: 92,
    gridRows: 4,
    gridCols: 5,
    loopRange: [0, 19],
    scaleMultiplier: 1.02,
    maxW: 186,
    maxH: 112,
    floatingCenterY: 78,
    insetRatio: 0.015,
  });

  // 3. Floating Elastic Leap & Recoil Curve — 18 snappy frames (coil -> stretchy launch -> C-arc -> elastic recoil)
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_float_leap_sheet_1796963700586.jpg',
    outFile: 'floatingAndCurve.json',
    id: 'cat-floating-and-curve',
    setId: 'floating',
    name: 'Floating Leap',
    role: 'standalone',
    subtitle: '18-frame elastic recoily magical aerial leap & curve',
    fps: 24,
    moveSpeedPx: 185,
    gridRows: 4,
    gridCols: 5,
    frameOrder: [1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    scaleMultiplier: 1.02,
    maxW: 196,
    maxH: 112,
    floatingCenterY: 78,
    insetRatio: 0.015,
  });

  // 4. Floating C-Stretch Reaction — 19 spotless frames (skipping F13's stray face markings)
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_float_stretch_sheet_1796963703401.jpg',
    outFile: 'floatingCStretch.json',
    id: 'cat-floating-c-stretch',
    setId: 'floating',
    name: 'Floating Stretch',
    role: 'standalone',
    subtitle: '19-frame expressive mid-air elastic C-stretch reaction',
    fps: 20,
    moveSpeedPx: 0,
    gridRows: 4,
    gridCols: 5,
    frameOrder: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20],
    scaleMultiplier: 1.02,
    maxW: 194,
    maxH: 114,
    floatingCenterY: 78,
    insetRatio: 0.015,
  });

  // 5. Stretchy C-Curve Walk Pivot — 20 fluid frames (RIGHT -> deep liquid C-curve -> LEFT)
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_walk_pivot_sheet_1796963705598.jpg',
    outFile: 'walkPivot.json',
    id: 'cat-walk-pivot',
    setId: 'walking',
    name: 'Walk C-Pivot',
    role: 'standalone',
    subtitle: '20-frame stretchy C-curve 180° walking turnaround',
    fps: 24,
    moveSpeedPx: 42,
    gridRows: 4,
    gridCols: 5,
    // F1..F10 turn RIGHT -> deep stretchy C-curve -> head LEFT; mirror F11..F20 so exit walks smoothly LEFT!
    frameOrder: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 14, 13, 12, 11, 16, 17, 18, 19, 20],
    mirrorFrames: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    floorBaselineY: 140,
    scaleMultiplier: 1.0,
    maxW: 190,
    maxH: 114,
    insetRatio: 0.015,
  });

  // 6. Stretchy C-Curve Run Skid-Pivot — 20 high-energy frames (RIGHT -> whipping C-curve -> sprint LEFT)
  bakeNano3Sheet({
    inputPath: 'src/assets/images/cat_run_pivot_sheet_1796963705912.jpg',
    outFile: 'runPivot.json',
    id: 'cat-run-pivot',
    setId: 'running',
    name: 'Run C-Pivot',
    role: 'standalone',
    subtitle: '20-frame dynamic stretchy C-curve 180° sprint turnaround',
    fps: 26,
    moveSpeedPx: 108,
    gridRows: 4,
    gridCols: 5,
    // F1..F10 brake RIGHT -> elastic whipping C-curve -> head LEFT; mirror F11..F20 for explosive sprint LEFT!
    mirrorFrames: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    floorBaselineY: 140,
    scaleMultiplier: 1.0,
    maxW: 194,
    maxH: 114,
    insetRatio: 0.015,
  });

  console.log('\n--- Quantitative Geometry Audit ---');
  for (const f of [
    'floating.json',
    'floatingLoop.json',
    'floatingAndCurve.json',
    'floatingCStretch.json',
    'walkPivot.json',
    'runPivot.json',
  ]) {
    auditClipGeometry(f);
  }

  rebuildHeroManifest();
}

main();
