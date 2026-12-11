/**
 * Upgrades Eyeless Cat mascot clips from Nano Banana sprite sheets + fixes orientation
 * & floor-outline defects across all clips, then rebuilds heroManifest.json.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bakeCelCellToVectorFrame,
  buildGridCellBoxes,
  DEFAULT_EYELESS_CAT_PALETTE,
  detectBorderedSheetGrid,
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
  if (nums.length < 2) return { minX: 120, maxX: 120, minY: 75, maxY: 75, w: 0, h: 0, cx: 120, cy: 75 };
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

function mirrorFrameX(frame: BakedVectorFrame, centerX = 120): BakedVectorFrame {
  const fn = (x: number, y: number): [number, number] => [2 * centerX - x, y];
  const next: BakedVectorFrame = {
    ...frame,
    ink: transformPath(frame.ink, fn) ?? frame.ink,
    coat: transformPath(frame.coat, fn) ?? frame.coat,
    mirrored: !frame.mirrored,
  };
  if (frame.belly) next.belly = transformPath(frame.belly, fn);
  if (frame.ear) next.ear = transformPath(frame.ear, fn);
  if (frame.prop) next.prop = transformPath(frame.prop, fn);
  if (frame.sh) {
    const [cx, cy, rx, ry] = frame.sh;
    next.sh = [r1(2 * centerX - cx), cy, rx, ry];
  }
  return next;
}

function getImageDimensions(imagePath: string): { width: number; height: number } {
  const out = execFileSync('identify', ['-format', '%w %h', imagePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = out.split(/\s+/);
  return { width: Number(wStr), height: Number(hStr) };
}

function decodeRgbaImage(imagePath: string, resizeTo?: { w: number; h: number }): {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const dims = getImageDimensions(imagePath);
  const targetW = resizeTo ? resizeTo.w : dims.width;
  const targetH = resizeTo ? resizeTo.h : dims.height;
  const args: string[] = [imagePath];
  if (resizeTo) {
    args.push('-filter', 'Lanczos', '-resize', `${targetW}x${targetH}!`);
  }
  args.push('-alpha', 'on', '-depth', '8', 'rgba:-');
  const raw = execFileSync('convert', args, { maxBuffer: 64 * 1024 * 1024 });
  return {
    width: targetW,
    height: targetH,
    rgba: new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.byteLength),
  };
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

interface NanoBakeSpec {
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
  mirrorFrames?: number[];
  frameOrder?: number[];
  floorBaselineY?: number;
  scaleMultiplier?: number;
  anchorMode?: 'shadow' | 'cell-center';
  smoothness?: number;
  insetRatio?: number;
}

function bakeNanoSheet(spec: NanoBakeSpec): BakedAnimationClip {
  const stat = fs.statSync(spec.inputPath);
  const fullDims = getImageDimensions(spec.inputPath);

  // Nano Banana sheets are clean uniform grids — divide evenly and inset slightly to strip 1px box borders
  const cellW = fullDims.width / spec.gridCols;
  const cellH = fullDims.height / spec.gridRows;
  const padX = Math.round(cellW * (spec.insetRatio ?? 0.032));
  const padY = Math.round(cellH * (spec.insetRatio ?? 0.036));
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

  const selected = (spec.frameOrder ?? allCells.map((_, i) => i + 1)).map((oneBased) => ({
    cell: allCells[oneBased - 1],
    rawFrameNumber: oneBased,
  }));
  const mirrorSet = new Set(spec.mirrorFrames ?? []);
  const targetFloorY = spec.floorBaselineY ?? 140;

  const frames: BakedVectorFrame[] = selected.map(({ cell, rawFrameNumber }, idx) => {
    const decoded = decodeCroppedCellRgba(spec.inputPath, cell, 224);
    const rawFrame = bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber: idx + 1,
      mirrorX: mirrorSet.has(rawFrameNumber),
      viewWidth: 240,
      viewHeight: 150,
      smoothness: spec.smoothness ?? 0.9,
      floorBaselineY: targetFloorY,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: spec.scaleMultiplier ?? 0.84,
      anchorMode: spec.anchorMode ?? 'cell-center',
    });

    // Normalize every baked frame cleanly inside 240x150 viewBox (x in [14..226], y bottom <= targetFloorY)
    const b = computePathBBox(rawFrame.ink);
    let s = 1;
    if (b.w > 196) s = Math.min(s, 196 / b.w);
    if (b.h > 116) s = Math.min(s, 116 / b.h);
    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    const scaledMinY = b.cy + (b.minY - b.cy) * s;
    const dy =
      spec.setId === 'floating'
        ? 78 - b.cy
        : targetFloorY - scaledMaxY - Math.max(0, 12 - (scaledMinY + (targetFloorY - scaledMaxY)));
    const dx = 120 - b.cx;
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
      r1(Math.max(24, Math.min(60, nb.w * 0.42))),
      5.2,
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

  fs.writeFileSync(path.join(SETS_DIR, spec.outFile), JSON.stringify(clip), 'utf8');
  console.log(
    `✓ Baked ${spec.outFile} (${clip.frames.length}f @ ${clip.fps}fps, ${(Buffer.byteLength(JSON.stringify(clip)) / 1024).toFixed(1)} KB)`,
  );
  return clip;
}

/**
 * Prevents clipped flat-white floor edges on seated clips by clamping belly y slightly above
 * the bottom of the dark ink contour so a crisp 2.6px dark ink base always seals the bottom.
 */
function sealFloorBellyContour(file: string): void {
  const fullPath = path.join(SETS_DIR, file);
  const clip = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BakedAnimationClip;
  let fixedCount = 0;

  clip.frames = clip.frames.map((frame) => {
    if (!frame.belly) return frame;
    const inkBox = computePathBBox(frame.ink);
    const bellyBox = computePathBBox(frame.belly);
    const floorLimitY = inkBox.maxY - 3.2;
    if (bellyBox.maxY <= floorLimitY) return frame;

    fixedCount++;
    // Gently tuck belly points near the bottom up inside the dark ink outline
    const newBelly = transformPath(frame.belly, (x, y) => {
      if (y > floorLimitY - 4) {
        const t = Math.min(1, (y - (floorLimitY - 4)) / Math.max(1, bellyBox.maxY - (floorLimitY - 4)));
        return [x, floorLimitY - 4 + t * 4];
      }
      return [x, y];
    });
    return {
      ...frame,
      belly: newBelly ?? frame.belly,
    };
  });

  if (fixedCount > 0) {
    fs.writeFileSync(fullPath, JSON.stringify(clip), 'utf8');
    console.log(`✓ Sealed floor belly contour on ${file} (${fixedCount} frames)`);
  }
}

function computeClipBellyAvgRelX(clip: BakedAnimationClip, fromIdx = 0, toIdx = clip.frames.length - 1): number {
  let sum = 0;
  let count = 0;
  for (let i = fromIdx; i <= toIdx; i++) {
    const f = clip.frames[i];
    if (!f?.belly) continue;
    const ib = computePathBBox(f.ink);
    const bb = computePathBBox(f.belly);
    sum += bb.cx - ib.cx;
    count++;
  }
  return count > 0 ? sum / count : 0;
}

function normalizeClipOrientation(file: string, range?: [number, number], expectDirection: 'right' | 'left' = 'right'): void {
  const fullPath = path.join(SETS_DIR, file);
  const clip = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BakedAnimationClip;
  const start = range ? range[0] : 0;
  const end = range ? range[1] : clip.frames.length - 1;
  const avgRel = computeClipBellyAvgRelX(clip, start, end);
  const needsFlip = expectDirection === 'right' ? avgRel < -1.5 : avgRel > 1.5;

  if (!needsFlip) {
    console.log(`• Orientation OK for ${file} [${start}..${end}] (bellyRelX=${avgRel.toFixed(1)})`);
    return;
  }

  clip.frames = clip.frames.map((frame, idx) =>
    idx >= start && idx <= end ? mirrorFrameX(frame, 120) : frame,
  );
  clip.canonicalFacing = 'right';
  fs.writeFileSync(fullPath, JSON.stringify(clip), 'utf8');
  const afterRel = computeClipBellyAvgRelX(clip, start, end);
  console.log(
    `✓ Mirrored ${file} [${start}..${end}]: bellyRelX ${avgRel.toFixed(1)} -> ${afterRel.toFixed(1)}`,
  );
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

  // Ensure cat-run-pivot exists in manifest right after cat-walk-pivot or in running group
  if (!existing.some((e) => e.id === 'cat-run-pivot')) {
    const runIdx = existing.findIndex((e) => e.id === 'cat-running-to-seated-idle');
    const insertAt = runIdx >= 0 ? runIdx + 1 : existing.length;
    existing.splice(insertAt, 0, {
      id: 'cat-run-pivot',
      file: 'runPivot',
      group: 'running',
      slot: 'runPivot',
    });
  }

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
            : clip.id === 'cat-rolling-over'
              ? Math.min(6, clip.frames.length - 1)
              : clip.id === 'cat-idle-bat-sway'
                ? Math.min(6, clip.frames.length - 1)
                : clip.id === 'cat-run-pivot'
                  ? Math.min(5, clip.frames.length - 1)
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

function main(): void {
  // 1. Bake the 4 upgraded Nano Banana sprite sheets
  bakeNanoSheet({
    inputPath: 'src/assets/images/cat_rollover_sheet_1796937410346.jpg',
    outFile: 'rollingOver.json',
    id: 'cat-rolling-over',
    setId: 'actions',
    name: 'Rolling Over',
    role: 'standalone',
    subtitle: '12-frame smooth playful floor roll-over',
    fps: 12,
    moveSpeedPx: 0,
    gridRows: 3,
    gridCols: 4,
    floorBaselineY: 138,
    scaleMultiplier: 1.0,
    anchorMode: 'cell-center',
    insetRatio: 0.024,
  });

  bakeNanoSheet({
    inputPath: 'src/assets/images/cat_batswat_sheet_1796937411922.jpg',
    outFile: 'idleBatSway.json',
    id: 'cat-idle-bat-sway',
    setId: 'idle',
    name: 'Bat Swat',
    role: 'standalone',
    subtitle: '15-frame seated playful paw bat-swat',
    fps: 14,
    moveSpeedPx: 0,
    gridRows: 3,
    gridCols: 5,
    floorBaselineY: 138,
    scaleMultiplier: 0.96,
    anchorMode: 'cell-center',
    insetRatio: 0.022,
  });

  bakeNanoSheet({
    inputPath: 'src/assets/images/cat_runpivot_sheet_1796937412574.jpg',
    outFile: 'runPivot.json',
    id: 'cat-run-pivot',
    setId: 'running',
    name: 'Run Skid Pivot',
    role: 'standalone',
    subtitle: '12-frame dynamic 180° running turnaround skid-pivot',
    fps: 22,
    moveSpeedPx: 85,
    gridRows: 3,
    gridCols: 4,
    // Frames 1..8 smoothly brake & turn 180° from Right to Left; mirror 9..12 so exit sprints Left!
    mirrorFrames: [9, 10, 11, 12],
    floorBaselineY: 138,
    scaleMultiplier: 1.0,
    anchorMode: 'cell-center',
    insetRatio: 0.024,
  });

  bakeNanoSheet({
    inputPath: 'src/assets/images/cat_magicalfloat_sheet_1796937415024.jpg',
    outFile: 'floatingLoop.json',
    id: 'cat-floating-loop',
    setId: 'floating',
    name: 'Magical Floating Loop',
    role: 'loop',
    subtitle: '16-frame serene zero-gravity levitation glide',
    fps: 16,
    moveSpeedPx: 95,
    gridRows: 4,
    gridCols: 4,
    floorBaselineY: 122,
    scaleMultiplier: 0.98,
    anchorMode: 'cell-center',
    insetRatio: 0.024,
  });

  // 2. Fix canonical facing orientation across ALL remaining backwards floating/turn clips
  normalizeClipOrientation('floating.json', undefined, 'right');
  normalizeClipOrientation('floatingCStretch.json', undefined, 'right');
  normalizeClipOrientation('idleToFloating.json', undefined, 'right');
  normalizeClipOrientation('idleToFloatingAscent.json', undefined, 'right');
  normalizeClipOrientation('idleToFloatingStretch.json', undefined, 'right');
  normalizeClipOrientation('floatingAndCurve.json', [0, 14], 'right');
  normalizeClipOrientation('floatingAndCurve.json', [15, 29], 'right');
  normalizeClipOrientation('jumpingToFloating.json', [0, 11], 'right');
  normalizeClipOrientation('jumpingToFloating.json', [12, 29], 'right');
  normalizeClipOrientation('runningToSeatedIdle.json', undefined, 'right');

  // Ensure walkPivot.json starts facing RIGHT (F0..F14) and finishes facing LEFT (F16..F29)
  {
    const wpPath = path.join(SETS_DIR, 'walkPivot.json');
    const wp = JSON.parse(fs.readFileSync(wpPath, 'utf8')) as BakedAnimationClip;
    const startAvg = computeClipBellyAvgRelX(wp, 0, 10);
    if (startAvg < -2) {
      wp.frames = wp.frames.map((f) => mirrorFrameX(f, 120));
      wp.canonicalFacing = 'right';
      fs.writeFileSync(wpPath, JSON.stringify(wp), 'utf8');
      console.log(
        `✓ Mirrored walkPivot.json so it starts RIGHT (${computeClipBellyAvgRelX(wp, 0, 10).toFixed(1)}) -> ends LEFT (${computeClipBellyAvgRelX(wp, 18, 29).toFixed(1)})`,
      );
    } else {
      console.log(`• walkPivot.json already starts RIGHT (${startAvg.toFixed(1)})`);
    }
  }

  // 3. Seal clipped floor white-belly edges on any seated clips (grooming, idleSneezeShake, pouncing)
  sealFloorBellyContour('grooming.json');
  sealFloorBellyContour('idleSneezeShake.json');
  sealFloorBellyContour('pouncing.json');
  sealFloorBellyContour('idleBatSway.json');

  // 4. Rebuild heroManifest.json
  rebuildHeroManifest();
}

main();
