import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bakeCelCellToVectorFrame,
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedVectorFrame,
} from '../src/engine/animationSetBaker';

const ROOT = process.cwd();
const SETS_DIR = path.join(ROOT, 'src', 'data', 'mascotSets');
const HERO_MANIFEST_PATH = path.join(SETS_DIR, 'heroManifest.json');
const r1 = (n: number): number => Math.round(n * 10) / 10;

function transformSvgPath(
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

function computePathStats(d: string | undefined) {
  if (!d) return null;
  const nums = (d.match(/-?\d*\.?\d+/g) || []).map(Number);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let footMinX = Infinity;
  let footMaxX = -Infinity;

  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (y >= 118) {
      if (x < footMinX) footMinX = x;
      if (x > footMaxX) footMaxX = x;
    }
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
    footCx: isFinite(footMinX) ? (footMinX + footMaxX) / 2 : (minX + maxX) / 2,
    footRightX: isFinite(footMaxX) ? footMaxX : maxX,
  };
}

function shiftAndScaleFrame(
  frame: BakedVectorFrame,
  cx: number,
  cy: number,
  scale: number,
  dx: number,
  dy: number,
): BakedVectorFrame {
  const mapPt = (x: number, y: number): [number, number] => [
    cx + (x - cx) * scale + dx,
    cy + (y - cy) * scale + dy,
  ];
  const sh = frame.sh
    ? ([
        r1(cx + (frame.sh[0] - cx) * scale + dx),
        r1(cy + (frame.sh[1] - cy) * scale + dy),
        r1(frame.sh[2] * scale),
        r1(frame.sh[3] * scale),
      ] as [number, number, number, number])
    : undefined;
  return {
    ...frame,
    ink: transformSvgPath(frame.ink, mapPt) ?? frame.ink,
    coat: transformSvgPath(frame.coat, mapPt) ?? frame.coat,
    belly: transformSvgPath(frame.belly, mapPt),
    ear: transformSvgPath(frame.ear, mapPt),
    prop: transformSvgPath(frame.prop, mapPt),
    sh,
  };
}

function stabilizeGroundedSeatedFrames(
  frames: BakedVectorFrame[],
  anchorMode: 'footRight' | 'bellyCx' | 'cx',
  targetX = 120,
  targetBottomY = 136,
): BakedVectorFrame[] {
  const stats = frames.map((f) => ({
    ink: computePathStats(f.ink),
    belly: computePathStats(f.belly),
  }));

  const anchors = stats.map(({ ink, belly }) => {
    if (!ink) return { ax: targetX, maxY: targetBottomY };
    if (anchorMode === 'bellyCx' && belly && belly.w > 8) {
      return { ax: belly.cx, maxY: ink.maxY };
    }
    if (anchorMode === 'footRight') {
      return { ax: ink.footRightX, maxY: ink.maxY };
    }
    return { ax: ink.cx, maxY: ink.maxY };
  });

  const sortedAx = [...anchors.map((a) => a.ax)].sort((a, b) => a - b);
  const medianAx = sortedAx[Math.floor(sortedAx.length / 2)] ?? targetX;
  const inkCxs = stats.map((s) => s.ink?.cx ?? targetX);
  const medianCx = [...inkCxs].sort((a, b) => a - b)[Math.floor(inkCxs.length / 2)] ?? targetX;
  const desiredAnchor = anchorMode === 'footRight' ? targetX + (medianAx - medianCx) : targetX;

  return frames.map((f, idx) => {
    const { ax, maxY } = anchors[idx];
    const ink = stats[idx].ink;
    if (!ink) return f;
    const dx = desiredAnchor - ax;
    const dy = targetBottomY - maxY;
    return shiftAndScaleFrame(f, ink.cx, ink.cy, 1, dx, dy);
  });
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

function bakeCellsFromGrid(
  imagePath: string,
  cellIndicesZeroBased: number[],
  opts: {
    isFloating: boolean;
    maxW?: number;
    maxH?: number;
    scaleMultiplier?: number;
  },
): { frames: BakedVectorFrame[]; width: number; height: number; bytes: number } {
  const stat = fs.statSync(imagePath);
  const fullDims = getImageDimensions(imagePath);
  const cellW = fullDims.width / 4;
  const cellH = fullDims.height / 4;
  const padX = Math.round(cellW * 0.02);
  const padY = Math.round(cellH * 0.02);

  const maxW = opts.maxW ?? 164;
  const maxH = opts.maxH ?? 108;

  const frames: BakedVectorFrame[] = cellIndicesZeroBased.map((cellIdx, i) => {
    const r = Math.floor(cellIdx / 4);
    const c = cellIdx % 4;
    const crop = {
      x: Math.round(c * cellW + padX),
      y: Math.round(r * cellH + padY),
      width: Math.max(24, Math.round(cellW - padX * 2)),
      height: Math.max(24, Math.round(cellH - padY * 2)),
    };
    const decoded = decodeCroppedCellRgba(imagePath, crop, 228);
    const rawFrame = bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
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

    const b = computePathStats(rawFrame.ink);
    if (!b) return rawFrame;
    let s = 1;
    if (b.w > maxW) s = Math.min(s, maxW / b.w);
    if (b.h > maxH) s = Math.min(s, maxH / b.h);
    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    const scaledMinY = b.cy + (b.minY - b.cy) * s;

    let dy: number;
    if (opts.isFloating) {
      dy = 75 - b.cy;
      if (scaledMinY + dy < 12) dy += 12 - (scaledMinY + dy);
      if (scaledMaxY + dy > 136) dy -= scaledMaxY + dy - 136;
    } else {
      dy = 136 - scaledMaxY;
    }
    const dx = 120 - b.cx;
    return shiftAndScaleFrame(rawFrame, b.cx, b.cy, s, dx, dy);
  });

  return { frames, width: fullDims.width, height: fullDims.height, bytes: stat.size };
}

function main() {
  const imgDir = path.join(ROOT, 'src', 'assets', 'images');

  // 1. Bake rock-solid 16-frame Curious Head Tilt (front paws locked to sub-pixel stability!)
  const curiousPath = path.join(imgDir, 'curious_tilt_clean_1796977785459.jpg');
  const curiousRaw = bakeCellsFromGrid(
    curiousPath,
    Array.from({ length: 16 }, (_, i) => i),
    { isFloating: false, maxH: 108, maxW: 156 },
  );
  const curiousFrames = stabilizeGroundedSeatedFrames(curiousRaw.frames, 'footRight', 120, 136).map(
    (f, i) => ({ ...f, n: i + 1 }),
  );
  const curiousClip: BakedAnimationClip = {
    id: 'cat-head-tilt-curious',
    setId: 'eyeless-cat-idle-curious',
    name: 'Curious Head Tilt',
    role: 'loop',
    subtitle: '16f seamless seated curious head-tilt loop anchored cleanly in place',
    fps: 10,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    loopRange: [0, curiousFrames.length - 1],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: curiousRaw.width,
      originalHeight: curiousRaw.height,
      originalBytes: curiousRaw.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: curiousFrames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'headTiltCurious.json'), JSON.stringify(curiousClip));
  console.log('Wrote headTiltCurious.json:', curiousFrames.length, 'frames');

  // 2. Stabilize Happy Purr & Knead (eliminate 17px left/right stagger + remove single-frame ear strobe!)
  const purrPath = path.join(SETS_DIR, 'happyPurr.json');
  const existingPurr = JSON.parse(fs.readFileSync(purrPath, 'utf8')) as BakedAnimationClip;
  const cleanedPurrRaw = existingPurr.frames.map((f) => ({
    ...f,
    ear: undefined,
  }));
  const stabilizedPurrFrames = stabilizeGroundedSeatedFrames(
    cleanedPurrRaw,
    'footRight',
    120,
    136,
  ).map((f, i) => ({ ...f, n: i + 1 }));
  const fixedPurrClip: BakedAnimationClip = {
    ...existingPurr,
    fps: 9,
    subtitle: '10f grounded seated happy purr & paw-kneading loop anchored cleanly in place',
    frames: stabilizedPurrFrames,
  };
  fs.writeFileSync(purrPath, JSON.stringify(fixedPurrClip));
  console.log('Stabilized happyPurr.json:', stabilizedPurrFrames.length, 'frames');

  // 3. Bake Upgraded 29-Frame Belly Rub (Flop -> Joyful Belly-Up Paw-Kick Wiggle -> Smooth Roll Upright)
  const flopPath = path.join(imgDir, 'belly_rub_flop_1796977787528.jpg');
  const wigglePath = path.join(imgDir, 'belly_rub_wiggle_1796977789198.jpg');
  const flopRaw = bakeCellsFromGrid(
    flopPath,
    [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15],
    { isFloating: false, maxH: 108, maxW: 162 },
  );
  const wiggleRaw = bakeCellsFromGrid(
    wigglePath,
    [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 13, 14, 15],
    { isFloating: false, maxH: 108, maxW: 162 },
  );
  const combinedBelly = [...flopRaw.frames, ...wiggleRaw.frames].map((f, idx) => ({
    ...f,
    n: idx + 1,
  }));
  const bellyClip: BakedAnimationClip = {
    id: 'cat-idle-belly-rub',
    setId: 'eyeless-cat-belly-rub',
    name: 'Belly Rub',
    role: 'standalone',
    subtitle: '29f flop onto back, joyful white-belly paw-kicking wiggle, and smooth roll upright',
    fps: 13,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    poseHolds: [
      { startIndex: 10, endIndex: 14, rateMul: 0.56, label: 'Happy Belly Bliss' },
      { startIndex: 17, endIndex: 21, rateMul: 0.52, label: 'Playful Paw Kicks' },
    ],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: flopRaw.width,
      originalHeight: flopRaw.height,
      originalBytes: flopRaw.bytes + wiggleRaw.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: combinedBelly,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'idleBellyRub.json'), JSON.stringify(bellyClip));
  console.log('Wrote upgraded idleBellyRub.json:', combinedBelly.length, 'frames');

  // 4. Bake New 16-Frame Floating Zero-Gravity Twirl Reaction
  const twirlPath = path.join(imgDir, 'float_twirl_reaction_1796977789616.jpg');
  const twirlRaw = bakeCellsFromGrid(
    twirlPath,
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 2, 1],
    { isFloating: true, maxH: 104, maxW: 148 },
  );
  const twirlFrames = twirlRaw.frames.map((f, idx) => ({ ...f, n: idx + 1 }));
  const twirlClip: BakedAnimationClip = {
    id: 'cat-floating-twirl',
    setId: 'eyeless-cat-floating-twirl',
    name: 'Float Twirl (Joy)',
    role: 'standalone',
    subtitle: '16f joyful zero-gravity mid-air somersault & barrel twirl reaction',
    fps: 13,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: twirlRaw.width,
      originalHeight: twirlRaw.height,
      originalBytes: twirlRaw.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: twirlFrames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'floatingTwirl.json'), JSON.stringify(twirlClip));
  console.log('Wrote floatingTwirl.json:', twirlFrames.length, 'frames');

  // 5. Rebuild heroManifest.json cleanly
  const manifest = JSON.parse(fs.readFileSync(HERO_MANIFEST_PATH, 'utf8')) as Array<
    Record<string, unknown>
  >;
  const makeSummary = (clip: BakedAnimationClip, family: string, fileName: string) => ({
    id: clip.id,
    setId: clip.setId,
    family,
    fileName,
    name: clip.name,
    role: clip.role,
    subtitle: clip.subtitle,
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
    heroFrame:
      clip.frames[Math.min(Math.floor(clip.frames.length * 0.42), clip.frames.length - 1)] ??
      clip.frames[0],
    byteSize: JSON.stringify(clip).length,
  });

  const updates: Record<string, Record<string, unknown>> = {
    'cat-head-tilt-curious': makeSummary(curiousClip, 'idle', 'headTiltCurious.json'),
    'cat-happy-purr': makeSummary(fixedPurrClip, 'idle', 'happyPurr.json'),
    'cat-idle-belly-rub': makeSummary(bellyClip, 'idle', 'idleBellyRub.json'),
  };

  const nextManifest = manifest.map((entry) => {
    const id = String(entry.id);
    return updates[id] ?? entry;
  });

  if (!nextManifest.some((e) => e.id === 'cat-floating-twirl')) {
    const twirlSummary = makeSummary(twirlClip, 'floating', 'floatingTwirl.json');
    const insertIdx = nextManifest.findIndex((e) => e.id === 'cat-floating-front-play');
    if (insertIdx >= 0) {
      nextManifest.splice(insertIdx + 1, 0, twirlSummary);
    } else {
      nextManifest.push(twirlSummary);
    }
  } else {
    const idx = nextManifest.findIndex((e) => e.id === 'cat-floating-twirl');
    nextManifest[idx] = makeSummary(twirlClip, 'floating', 'floatingTwirl.json');
  }

  fs.writeFileSync(HERO_MANIFEST_PATH, JSON.stringify(nextManifest, null, 2));
  console.log('Updated heroManifest.json ->', nextManifest.length, 'baked clips');

  // Verify positional stability quantitatively!
  for (const [label, frames] of [
    ['Curious (16f)', curiousFrames],
    ['Happy Purr (10f)', stabilizedPurrFrames],
    ['Belly Rub (29f)', combinedBelly],
    ['Float Twirl (16f)', twirlFrames],
  ] as const) {
    const cxs = frames.map((f) => computePathStats(f.ink)?.cx ?? 0);
    const frs = frames.map((f) => computePathStats(f.ink)?.footRightX ?? 0);
    const minCx = Math.min(...cxs);
    const maxCx = Math.max(...cxs);
    const minFr = Math.min(...frs);
    const maxFr = Math.max(...frs);
    console.log(
      `  ${label}: cx range=${(maxCx - minCx).toFixed(1)}px [${minCx.toFixed(1)}..${maxCx.toFixed(1)}], footRightX range=${(maxFr - minFr).toFixed(1)}px`,
    );
  }
}

main();
