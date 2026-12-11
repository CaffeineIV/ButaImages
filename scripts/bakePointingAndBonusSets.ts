/**
 * Bakes the 5 new/upgraded Nano Banana 3 Eyeless Cat sprite sheets into pure-SVG vector clips:
 *   1. idlePointing.json      (16f, loopRange [0,15]) — Seamless endless Seated Pointing loop
 *   2. floatingPointing.json  (16f, loopRange [0,15]) — Seamless endless Floating Pointing loop
 *   3. headTiltCurious.json   (10f, loopRange [0,9])  — Grounded Curious Head-Tilt loop
 *   4. happyPurr.json         (10f, loopRange [0,9])  — Grounded Happy Purr / Kneading loop
 *   5. cozyReading.json       (16f, loopRange [0,15]) — Cozy Tummy Reading + Terracotta Book prop loop
 *
 * Also writes relieving poseHolds onto stretching.json, floatingFrontStretch.json, and
 * floatingCStretch.json, and rebuilds src/data/mascotSets/heroManifest.json (53 clips).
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

interface BakeSpec {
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
  loopRange: [number, number];
  isFloating?: boolean;
  hasProp?: boolean;
  maxW?: number;
  maxH?: number;
  floorBaselineY?: number;
  scaleMultiplier?: number;
  anchorXMode?: 'ink' | 'belly';
}

function bakeSheet(spec: BakeSpec): BakedAnimationClip {
  const stat = fs.statSync(spec.inputPath);
  const fullDims = getImageDimensions(spec.inputPath);
  const cellW = fullDims.width / spec.gridCols;
  const cellH = fullDims.height / spec.gridRows;
  const padX = Math.round(cellW * 0.014);
  const padY = Math.round(cellH * 0.018);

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
  const targetFloorY = spec.floorBaselineY ?? 136;
  const maxW = spec.maxW ?? 172;
  const maxH = spec.maxH ?? 112;

  const frames: BakedVectorFrame[] = order.map((rawOneBased, idx) => {
    const cell = allCells[rawOneBased - 1];
    const decoded = decodeCroppedCellRgba(spec.inputPath, cell, 228);
    const rawFrame = bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber: idx + 1,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.85,
      floorBaselineY: targetFloorY,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: spec.scaleMultiplier ?? 0.96,
      anchorMode: 'cell-center',
      extractProp: Boolean(spec.hasProp),
    });

    const b = computePathBBox(rawFrame.ink);
    let s = 1;
    if (b.w > maxW) s = Math.min(s, maxW / b.w);
    if (b.h > maxH) s = Math.min(s, maxH / b.h);

    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    const scaledMinY = b.cy + (b.minY - b.cy) * s;

    let dy: number;
    if (spec.isFloating) {
      dy = 75 - b.cy;
      if (scaledMinY + dy < 11) dy += 11 - (scaledMinY + dy);
      if (scaledMaxY + dy > 136) dy -= scaledMaxY + dy - 136;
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
    frame.sh = [r1(nb.cx), 137.5, r1(Math.max(22, Math.min(60, nb.w * 0.42))), 4.8];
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
    loopRange: spec.loopRange,
    moveSpeedPx: spec.moveSpeedPx,
    palette: {
      ...DEFAULT_EYELESS_CAT_PALETTE,
      ...(spec.hasProp ? { prop: '#C8704B' } : {}),
    },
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
  const propFrames = frames.filter((f) => Boolean(f.prop && f.prop.length > 10)).length;
  console.log(
    `✓ Baked ${spec.outFile.padEnd(24)} (${clip.frames.length}f @ ${clip.fps}fps, propFrames=${propFrames}, ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB)`,
  );
  return clip;
}

function applyRelievingStretchHolds(): void {
  // 1. Grounded Big Stretch: linger deeply in BOTH High-Arch (idx 6..9) and Front-Bow Sphinx (idx 14..18)
  const stretchPath = path.join(SETS_DIR, 'stretching.json');
  const stretch = JSON.parse(fs.readFileSync(stretchPath, 'utf8')) as BakedAnimationClip;
  stretch.fps = 14;
  stretch.poseHolds = [
    { startIndex: 6, endIndex: 9, rateMul: 0.24, label: 'High-Arch Relief' },
    { startIndex: 14, endIndex: 18, rateMul: 0.21, label: 'Deep Front-Bow Relief' },
    { startIndex: 22, endIndex: 24, rateMul: 0.36, label: 'Elongated Exhale' },
  ];
  fs.writeFileSync(stretchPath, JSON.stringify(stretch), 'utf8');
  console.log('✓ Updated stretching.json with relieving High-Arch + Deep Front-Bow poseHolds');

  // 2. Floating Front Diagonal Stretch: linger deeply at peak overhead reach (idx 4..7)
  const floatFrontPath = path.join(SETS_DIR, 'floatingFrontStretch.json');
  const floatFront = JSON.parse(fs.readFileSync(floatFrontPath, 'utf8')) as BakedAnimationClip;
  floatFront.poseHolds = [
    { startIndex: 4, endIndex: 7, rateMul: 0.26, label: 'Overhead Front-Belly Relief' },
  ];
  fs.writeFileSync(floatFrontPath, JSON.stringify(floatFront), 'utf8');
  console.log('✓ Updated floatingFrontStretch.json with peak overhead poseHold');

  // 3. Floating C-Stretch: linger at peak skyward C-arch (idx 5..9)
  const floatCPath = path.join(SETS_DIR, 'floatingCStretch.json');
  const floatC = JSON.parse(fs.readFileSync(floatCPath, 'utf8')) as BakedAnimationClip;
  floatC.poseHolds = [
    { startIndex: 5, endIndex: 9, rateMul: 0.28, label: 'Skyward C-Arch Relief' },
  ];
  fs.writeFileSync(floatCPath, JSON.stringify(floatC), 'utf8');
  console.log('✓ Updated floatingCStretch.json with skyward C-arch poseHold');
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

  const ensureEntry = (id: string, file: string, group: string, slot: string, insertAfterId: string) => {
    if (existing.some((e) => e.id === id)) return;
    const afterIdx = existing.findIndex((e) => e.id === insertAfterId);
    const entry = { id, file, group, slot };
    if (afterIdx >= 0) {
      existing.splice(afterIdx + 1, 0, entry);
    } else {
      existing.push(entry);
    }
  };

  ensureEntry('cat-head-tilt-curious', 'headTiltCurious.json', 'idle', 'curious', 'cat-idle-pointing');
  ensureEntry('cat-happy-purr', 'happyPurr.json', 'idle', 'purr', 'cat-head-tilt-curious');
  ensureEntry('cat-cozy-reading', 'cozyReading.json', 'actions', 'reading', 'cat-playing-yarn-ball');

  const updated = existing.map((entry) => {
    const fileName = entry.file.endsWith('.json') ? entry.file : `${entry.file}.json`;
    const clipPath = path.join(SETS_DIR, fileName);
    const clip = JSON.parse(fs.readFileSync(clipPath, 'utf8')) as BakedAnimationClip;
    const heroIdx =
      clip.id === 'cat-playing-yarn-ball'
        ? 14
        : clip.id === 'cat-cozy-reading'
          ? 10
          : clip.id === 'cat-head-tilt-curious'
            ? 3
            : clip.id === 'cat-happy-purr'
              ? 4
              : clip.id === 'cat-idle-pointing' || clip.id === 'cat-floating-pointing'
                ? 2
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
                            ? Math.min(7, clip.frames.length - 1)
                            : clip.id === 'cat-floating-front-stretch'
                              ? 5
                              : clip.id === 'cat-floating-front-play'
                                ? 4
                                : clip.id === 'cat-floating'
                                  ? Math.min(12, clip.frames.length - 1)
                                  : clip.id === 'cat-floating-loop'
                                    ? Math.min(4, clip.frames.length - 1)
                                    : clip.id === 'cat-idle-belly-rub'
                                      ? 12
                                      : clip.id === 'cat-stretching'
                                        ? 15
                                        : clip.id === 'cat-hopping'
                                          ? 11
                                          : clip.id === 'cat-stealth'
                                            ? 6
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

function main(): void {
  // 1. Seamless endless Seated Pointing Loop (16f)
  bakeSheet({
    inputPath: 'src/assets/images/cat_idle_point_loop_1796975780807.jpg',
    outFile: 'idlePointing.json',
    id: 'cat-idle-pointing',
    setId: 'idle',
    name: 'Idle Pointing Loop',
    role: 'loop',
    subtitle: '16-frame seamless endless seated paw-pointing explanation loop',
    fps: 10,
    moveSpeedPx: 0,
    gridRows: 4,
    gridCols: 4,
    loopRange: [0, 15],
    maxW: 146,
    maxH: 108,
    floorBaselineY: 136,
    anchorXMode: 'belly',
  });

  // 2. Seamless endless Floating Pointing Loop (16f)
  bakeSheet({
    inputPath: 'src/assets/images/cat_float_point_loop_1796975785129.jpg',
    outFile: 'floatingPointing.json',
    id: 'cat-floating-pointing',
    setId: 'floating',
    name: 'Float Pointing Loop',
    role: 'loop',
    subtitle: '16-frame seamless endless hovering diagram-pointing loop',
    fps: 10,
    moveSpeedPx: 0,
    gridRows: 4,
    gridCols: 4,
    loopRange: [0, 15],
    isFloating: true,
    maxW: 142,
    maxH: 112,
    anchorXMode: 'belly',
  });

  // 3. Grounded Curious Head-Tilt & Thinking Loop (10 spotless grounded frames)
  bakeSheet({
    inputPath: 'src/assets/images/cat_head_tilt_curious_1796975785429.jpg',
    outFile: 'headTiltCurious.json',
    id: 'cat-head-tilt-curious',
    setId: 'idle',
    name: 'Curious Head Tilt',
    role: 'loop',
    subtitle: '10-frame inquisitive head-tilt thinking & question loop',
    fps: 9,
    moveSpeedPx: 0,
    gridRows: 3,
    gridCols: 4,
    frameOrder: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12],
    loopRange: [0, 9],
    maxW: 122,
    maxH: 108,
    floorBaselineY: 136,
    anchorXMode: 'belly',
  });

  // 4. Grounded Happy Purr / Kneading Bread Loop (10 silky ping-ponged grounded frames)
  bakeSheet({
    inputPath: 'src/assets/images/cat_happy_purr_1796975787508.jpg',
    outFile: 'happyPurr.json',
    id: 'cat-happy-purr',
    setId: 'idle',
    name: 'Happy Purr & Knead',
    role: 'loop',
    subtitle: '10-frame cozy paw-kneading purr celebration loop',
    fps: 10,
    moveSpeedPx: 0,
    gridRows: 3,
    gridCols: 4,
    frameOrder: [1, 2, 3, 5, 7, 9, 7, 5, 3, 2],
    loopRange: [0, 9],
    maxW: 128,
    maxH: 108,
    floorBaselineY: 136,
    anchorXMode: 'belly',
  });

  // 5. Cozy Reading & Studying Loop (16f with terracotta open book prop!)
  bakeSheet({
    inputPath: 'src/assets/images/cat_cozy_reading_1796975786769.jpg',
    outFile: 'cozyReading.json',
    id: 'cat-cozy-reading',
    setId: 'actions',
    name: 'Cozy Studying',
    role: 'loop',
    subtitle: '16-frame tummy reading & page-turning study loop with open book',
    fps: 9,
    moveSpeedPx: 0,
    gridRows: 4,
    gridCols: 4,
    loopRange: [0, 15],
    hasProp: true,
    maxW: 168,
    maxH: 96,
    floorBaselineY: 136,
  });

  applyRelievingStretchHolds();
  rebuildHeroManifest();
}

main();
