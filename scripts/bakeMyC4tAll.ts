/**
 * Batch Vector Baker for ALL 34 new Eyeless Cat sprite sheets from CaffeineIV/myC4t
 * + Unified Hero Manifest Builder for all 45 baked clips.
 *
 * Usage:
 *   npx tsx scripts/bakeMyC4tAll.ts --source .tmp-myC4t
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  bakeCelCellToVectorFrame,
  buildGridCellBoxes,
  DEFAULT_EYELESS_CAT_PALETTE,
  detectBorderedSheetGrid,
  detectSeparatedCardGrid,
  type BakedAnimationClip,
  type BakedClipRole,
  type BakedVectorFrame,
  type GridCellBox,
} from '../src/engine/animationSetBaker';

export type ClipGroupId =
  | 'idle'
  | 'walking'
  | 'running'
  | 'gait'
  | 'jumping'
  | 'floating'
  | 'sleeping'
  | 'stealth'
  | 'actions';

interface NewSheetJob {
  sourceRelPath: string;
  outFile: string;
  id: string;
  setId: string;
  group: ClipGroupId;
  name: string;
  role: BakedClipRole;
  subtitle: string;
  fps: number;
  moveSpeedPx: number;
  layout: '5x6' | '3x10-cards';
  mirrorFrames: number[];
  scaleMultiplier?: number;
  floorBaselineY?: number;
  anchorMode?: 'shadow' | 'cell-center';
  extractProp?: boolean;
  propColor?: string;
}

const ALL_30 = Array.from({ length: 30 }, (_, i) => i + 1);

const NEW_SHEET_JOBS: NewSheetJob[] = [
  // ── IDLE FAMILY (9 new) ──
  {
    sourceRelPath: 'Idle/idle-standing.jpeg',
    outFile: 'idleStanding.json',
    id: 'cat-idle-standing',
    setId: 'idle',
    group: 'idle',
    name: 'Idle Standing',
    role: 'loop',
    subtitle: '30-frame attentive seated & standing idle loop',
    fps: 24,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Idle/idle-bat-sway.jpeg',
    outFile: 'idleBatSway.json',
    id: 'cat-idle-bat-sway',
    setId: 'idle',
    group: 'idle',
    name: 'Bat Swat',
    role: 'standalone',
    subtitle: '30-frame playful paw swatting gesture',
    fps: 24,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Idle/idle-belly-rub.jpeg',
    outFile: 'idleBellyRub.json',
    id: 'cat-idle-belly-rub',
    setId: 'idle',
    group: 'idle',
    name: 'Belly Rub',
    role: 'standalone',
    subtitle: '30-frame happy flop onto back for belly rubs',
    fps: 24,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Idle/idle-sneeze and shake.jpeg',
    outFile: 'idleSneezeShake.json',
    id: 'cat-idle-sneeze-shake',
    setId: 'idle',
    group: 'idle',
    name: 'Sneeze & Shake',
    role: 'standalone',
    subtitle: '30-frame cute sneeze and full-body fur shake',
    fps: 26,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Idle/idle-to-startled-jump.jpeg',
    outFile: 'idleToStartledJump.json',
    id: 'cat-idle-to-startled-jump',
    setId: 'idle',
    group: 'idle',
    name: 'Startled Jump',
    role: 'standalone',
    subtitle: '30-frame spooked vertical leap & recovery reaction',
    fps: 30,
    moveSpeedPx: 30,
    layout: '5x6',
    mirrorFrames: [1, 2, 3],
  },
  {
    sourceRelPath: 'Idle/idle-to-floating.jpeg',
    outFile: 'idleToFloating.json',
    id: 'cat-idle-to-floating',
    setId: 'floating',
    group: 'floating',
    name: 'Idle to Floating',
    role: 'transition-in',
    subtitle: '30-frame gentle hover lift-off from seated idle',
    fps: 28,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Idle/idle-to-floating-ascent.jpeg',
    outFile: 'idleToFloatingAscent.json',
    id: 'cat-idle-to-floating-ascent',
    setId: 'floating',
    group: 'floating',
    name: 'Idle to Floating Ascent',
    role: 'transition-in',
    subtitle: '30-frame buoyant upward levitation transition',
    fps: 28,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Idle/idle-to-floating-stretch.jpeg',
    outFile: 'idleToFloatingStretch.json',
    id: 'cat-idle-to-floating-stretch',
    setId: 'floating',
    group: 'floating',
    name: 'Idle to Float C-Stretch',
    role: 'transition-in',
    subtitle: '30-frame sit to deep floating C-curve orbit stretch',
    fps: 26,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Idle/idle-to-stealth.jpeg',
    outFile: 'idleToStealth.json',
    id: 'cat-idle-to-stealth',
    setId: 'stealth',
    group: 'stealth',
    name: 'Idle to Stealth',
    role: 'transition-in',
    subtitle: '30-frame sit into low stalking crouch',
    fps: 28,
    moveSpeedPx: 35,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },

  // ── WALKING FAMILY (1 new) ──
  {
    sourceRelPath: 'Walking/walk pivot.jpeg',
    outFile: 'walkPivot.json',
    id: 'cat-walk-pivot',
    setId: 'walking',
    group: 'walking',
    name: 'Walk Pivot',
    role: 'standalone',
    subtitle: '30-frame smooth 180-degree walk turnaround pivot',
    fps: 26,
    moveSpeedPx: 35,
    layout: '5x6',
    mirrorFrames: [],
  },

  // ── RUNNING FAMILY (2 new) ──
  {
    sourceRelPath: 'Running/running-to-jumping.jpeg',
    outFile: 'runningToJumping.json',
    id: 'cat-running-to-jumping',
    setId: 'running',
    group: 'running',
    name: 'Running to Jumping',
    role: 'transition-in',
    subtitle: '30-frame mid-sprint leap launch into airborne jump',
    fps: 30,
    moveSpeedPx: 260,
    layout: '5x6',
    mirrorFrames: [1, 2, 3, 4, 5],
  },
  {
    sourceRelPath: 'Running/running-to-seated-idle.jpeg',
    outFile: 'runningToSeatedIdle.json',
    id: 'cat-running-to-seated-idle',
    setId: 'running',
    group: 'running',
    name: 'Running to Seated Idle',
    role: 'transition-out',
    subtitle: '30-frame right run braking smoothly into front sit',
    fps: 28,
    moveSpeedPx: 95,
    layout: '5x6',
    mirrorFrames: [],
  },

  // ── JUMPING & LANDING FAMILY (3 new) ──
  {
    sourceRelPath: 'Jumping and Landing/jumping-to-floating.jpeg',
    outFile: 'jumpingToFloating.json',
    id: 'cat-jumping-to-floating',
    setId: 'jumping',
    group: 'jumping',
    name: 'Jumping to Floating',
    role: 'transition-out',
    subtitle: '30-frame mid-air leap catching into weightless hover',
    fps: 28,
    moveSpeedPx: 120,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Jumping and Landing/landing-to-walking.jpeg',
    outFile: 'landingToWalking.json',
    id: 'cat-landing-to-walking',
    setId: 'jumping',
    group: 'jumping',
    name: 'Landing to Walking',
    role: 'transition-out',
    subtitle: '30-frame cushioned touchdown directly into walk stride',
    fps: 28,
    moveSpeedPx: 96,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Jumping and Landing/landing-to-runing.jpeg',
    outFile: 'landingToRunning.json',
    id: 'cat-landing-to-running',
    setId: 'jumping',
    group: 'jumping',
    name: 'Landing to Running',
    role: 'transition-out',
    subtitle: '30-frame dynamic touchdown bounding right into gallop',
    fps: 30,
    moveSpeedPx: 215,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },

  // ── FLOATING FAMILY (7 new) ──
  {
    sourceRelPath: 'Floating/floating.jpeg',
    outFile: 'floating.json',
    id: 'cat-floating',
    setId: 'floating',
    group: 'floating',
    name: 'Floating (Front)',
    role: 'loop',
    subtitle: '30-frame weightless front-facing hover cycle',
    fps: 24,
    moveSpeedPx: 55,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Floating/floating loop.jpeg',
    outFile: 'floatingLoop.json',
    id: 'cat-floating-loop',
    setId: 'floating',
    group: 'floating',
    name: 'Floating Loop',
    role: 'loop',
    subtitle: '30-frame seamless floating loop with fluid tail swing',
    fps: 24,
    moveSpeedPx: 68,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Floating/floating and curve.jpeg',
    outFile: 'floatingAndCurve.json',
    id: 'cat-floating-and-curve',
    setId: 'floating',
    group: 'floating',
    name: 'Floating & Curving',
    role: 'loop',
    subtitle: '30-frame graceful zero-gravity somersault & curve',
    fps: 26,
    moveSpeedPx: 82,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Floating/floating-c-stretch.jpeg',
    outFile: 'floatingCStretch.json',
    id: 'cat-floating-c-stretch',
    setId: 'floating',
    group: 'floating',
    name: 'Floating C-Stretch',
    role: 'loop',
    subtitle: '30-frame rotating zero-gravity C-curve stretch loop',
    fps: 24,
    moveSpeedPx: 58,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Floating/floating-to-idle.jpeg',
    outFile: 'floatingToIdle.json',
    id: 'cat-floating-to-idle',
    setId: 'floating',
    group: 'floating',
    name: 'Floating to Idle',
    role: 'transition-out',
    subtitle: '30-frame gentle touch-down from hover back to sit',
    fps: 28,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Floating/floating-to-idle (descent).jpeg',
    outFile: 'floatingToIdleDescent.json',
    id: 'cat-floating-to-idle-descent',
    setId: 'floating',
    group: 'floating',
    name: 'Floating Descent',
    role: 'transition-out',
    subtitle: '30-frame soft vertical float descent to seated idle',
    fps: 28,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Floating/floating-to-running.jpeg',
    outFile: 'floatingToRunning.json',
    id: 'cat-floating-to-running',
    setId: 'floating',
    group: 'floating',
    name: 'Floating to Running',
    role: 'transition-out',
    subtitle: '30-frame swooping dive from float straight into sprint',
    fps: 30,
    moveSpeedPx: 190,
    layout: '5x6',
    mirrorFrames: [1, 2, 3, 4, 5],
  },

  // ── SLEEPING FAMILY (3 new) ──
  {
    sourceRelPath: 'Sleeping/curl-up.jpeg',
    outFile: 'curlUp.json',
    id: 'cat-curl-up',
    setId: 'sleeping',
    group: 'sleeping',
    name: 'Curl Up',
    role: 'transition-in',
    subtitle: '30-frame cozy sit-to-sleep curl-up transition',
    fps: 24,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Sleeping/curled-nap.jpeg',
    outFile: 'curledNap.json',
    id: 'cat-curled-nap',
    setId: 'sleeping',
    group: 'sleeping',
    name: 'Curled Nap',
    role: 'loop',
    subtitle: '30-frame calm rhythmic sleeping breath loop (12fps)',
    fps: 12,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: [],
  },
  {
    sourceRelPath: 'Sleeping/wake-from-nap.jpeg',
    outFile: 'wakeFromNap.json',
    id: 'cat-wake-from-nap',
    setId: 'sleeping',
    group: 'sleeping',
    name: 'Wake From Nap',
    role: 'transition-out',
    subtitle: '30-frame sleepy stretch and rise back to idle sit',
    fps: 24,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: [],
  },

  // ── STEALTH FAMILY (3 new) ──
  {
    sourceRelPath: 'Stealth/stealth.jpeg',
    outFile: 'stealth.json',
    id: 'cat-stealth',
    setId: 'stealth',
    group: 'stealth',
    name: 'Stealth Prowl',
    role: 'loop',
    subtitle: '30-frame low-slung silent stalking prowl loop',
    fps: 22,
    moveSpeedPx: 58,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.05,
  },
  {
    sourceRelPath: 'Stealth/stealth-to-idle.jpeg',
    outFile: 'stealthToIdle.json',
    id: 'cat-stealth-to-idle',
    setId: 'stealth',
    group: 'stealth',
    name: 'Stealth to Idle',
    role: 'transition-out',
    subtitle: '30-frame rising gracefully out of prowl to seated idle',
    fps: 26,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: ALL_30,
  },
  {
    sourceRelPath: 'Stealth/stealth-to-bouncing.jpeg',
    outFile: 'stealthToPouncing.json',
    id: 'cat-stealth-to-pouncing',
    setId: 'stealth',
    group: 'stealth',
    name: 'Stealth to Pounce',
    role: 'transition-out',
    subtitle: '30-frame coiled stealth wiggle launching into full pounce',
    fps: 28,
    moveSpeedPx: 145,
    layout: '5x6',
    mirrorFrames: [],
  },

  // ── ACTIONS FAMILY (6 new) ──
  {
    sourceRelPath: 'Actions/grooming.jpeg',
    outFile: 'grooming.json',
    id: 'cat-grooming',
    setId: 'actions',
    group: 'actions',
    name: 'Grooming',
    role: 'standalone',
    subtitle: '30-frame seated paw lick & ear-wash grooming cycle',
    fps: 22,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Actions/hobbing.jpeg',
    outFile: 'hopping.json',
    id: 'cat-hopping',
    setId: 'actions',
    group: 'actions',
    name: 'Playful Hopping',
    role: 'standalone',
    subtitle: '30-frame bouncy double-hop celebration cycle',
    fps: 26,
    moveSpeedPx: 95,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Actions/playing-with-a-yarn-ball.jpeg',
    outFile: 'playingWithYarnBall.json',
    id: 'cat-playing-yarn-ball',
    setId: 'actions',
    group: 'actions',
    name: 'Playing with Yarn Ball',
    role: 'standalone',
    subtitle: '30-frame batting and rolling a warm terracotta yarn ball',
    fps: 24,
    moveSpeedPx: 0,
    layout: '5x6',
    mirrorFrames: [],
    extractProp: true,
    propColor: '#C8704B',
  },
  {
    sourceRelPath: 'Actions/pouncing.jpeg',
    outFile: 'pouncing.json',
    id: 'cat-pouncing',
    setId: 'actions',
    group: 'actions',
    name: 'Pouncing',
    role: 'standalone',
    subtitle: '30-frame crouch, spring leap, and playful pounce catch',
    fps: 28,
    moveSpeedPx: 110,
    layout: '3x10-cards',
    mirrorFrames: [1, 2, 3],
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Actions/rolling-over.jpeg',
    outFile: 'rollingOver.json',
    id: 'cat-rolling-over',
    setId: 'actions',
    group: 'actions',
    name: 'Rolling Over',
    role: 'standalone',
    subtitle: '30-frame playful tumble onto back and roll back up',
    fps: 24,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: ALL_30,
    scaleMultiplier: 1.04,
  },
  {
    sourceRelPath: 'Actions/stretch.jpeg',
    outFile: 'stretching.json',
    id: 'cat-stretching',
    setId: 'actions',
    group: 'actions',
    name: 'Big Stretch',
    role: 'standalone',
    subtitle: '30-frame arched-back feline bow stretch',
    fps: 22,
    moveSpeedPx: 0,
    layout: '3x10-cards',
    mirrorFrames: [],
    scaleMultiplier: 1.04,
  },
];

function getImageDimensions(imagePath: string): { width: number; height: number } {
  const out = execFileSync('identify', ['-format', '%w %h', imagePath], {
    encoding: 'utf8',
  }).trim();
  const [wStr, hStr] = out.split(/\s+/);
  return { width: Number(wStr), height: Number(hStr) };
}

function decodeRgbaImage(imagePath: string, resizeTo: { w: number; h: number }): {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
} {
  const raw = execFileSync(
    'convert',
    [
      imagePath,
      '-filter',
      'Lanczos',
      '-resize',
      `${resizeTo.w}x${resizeTo.h}!`,
      '-alpha',
      'on',
      '-depth',
      '8',
      'rgba:-',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return {
    width: resizeTo.w,
    height: resizeTo.h,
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

function bakeJob(sourceRoot: string, job: NewSheetJob): BakedAnimationClip {
  const inputPath = path.join(sourceRoot, job.sourceRelPath);
  const stat = fs.statSync(inputPath);
  const fullDims = getImageDimensions(inputPath);

  const detectScale = Math.min(1, 1280 / Math.max(fullDims.width, fullDims.height));
  const detectW = Math.round(fullDims.width * detectScale);
  const detectH = Math.round(fullDims.height * detectScale);
  const preview = decodeRgbaImage(inputPath, { w: detectW, h: detectH });
  const scaleBackX = fullDims.width / detectW;
  const scaleBackY = fullDims.height / detectH;

  let fullCells: GridCellBox[];
  let gridRows = 5;
  let gridCols = 6;

  if (job.layout === '3x10-cards') {
    gridRows = 3;
    gridCols = 10;
    const previewCells = detectSeparatedCardGrid(preview.rgba, detectW, detectH, 3, 10, 4);
    fullCells = previewCells.map((c) => ({
      ...c,
      x: Math.round(c.x * scaleBackX),
      y: Math.round(c.y * scaleBackY),
      width: Math.max(16, Math.round(c.width * scaleBackX)),
      height: Math.max(16, Math.round(c.height * scaleBackY)),
    }));
  } else {
    const previewGrid = detectBorderedSheetGrid(preview.rgba, detectW, detectH, 5, 6);
    const fullGrid = {
      rows: previewGrid.rows,
      cols: previewGrid.cols,
      hLines: previewGrid.hLines.map((y) => Math.round(y * scaleBackY)),
      vLines: previewGrid.vLines.map((x) => Math.round(x * scaleBackX)),
    };
    const insetPx = Math.max(6, Math.round(Math.min(fullDims.width, fullDims.height) * 0.006));
    fullCells = buildGridCellBoxes(fullGrid, insetPx);
  }

  const mirrorSet = new Set(job.mirrorFrames);
  const cellTraceWidth = 200;
  const smoothness = 1.08;

  const frames: BakedVectorFrame[] = fullCells.map((cell, idx) => {
    const frameNumber = idx + 1;
    const decoded = decodeCroppedCellRgba(inputPath, cell, cellTraceWidth);
    return bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber,
      mirrorX: mirrorSet.has(frameNumber),
      viewWidth: 240,
      viewHeight: 150,
      smoothness,
      floorBaselineY: job.floorBaselineY ?? 136,
      referenceBaselineRatio: 0.84,
      scaleMultiplier: job.scaleMultiplier ?? 1,
      anchorMode: job.anchorMode ?? 'shadow',
      extractProp: job.extractProp,
    });
  });

  const palette = {
    ...DEFAULT_EYELESS_CAT_PALETTE,
    ...(job.propColor ? { prop: job.propColor } : {}),
  };

  return {
    id: job.id,
    setId: job.setId,
    name: job.name,
    role: job.role,
    subtitle: job.subtitle,
    fps: job.fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: job.moveSpeedPx,
    palette,
    sourceInfo: {
      originalWidth: fullDims.width,
      originalHeight: fullDims.height,
      originalBytes: stat.size,
      gridRows,
      gridCols,
    },
    frames,
  };
}

function computeClipByteSize(clip: BakedAnimationClip): number {
  let bytes = 0;
  for (const f of clip.frames) {
    bytes +=
      f.ink.length +
      f.coat.length +
      (f.belly?.length ?? 0) +
      (f.ear?.length ?? 0) +
      (f.prop?.length ?? 0) +
      28;
  }
  return bytes;
}

function main() {
  const srcArgIdx = process.argv.indexOf('--source');
  const sourceRoot = srcArgIdx >= 0 ? process.argv[srcArgIdx + 1] : '.tmp-myC4t';
  const outDir = path.resolve('src/data/mascotSets');
  fs.mkdirSync(outDir, { recursive: true });

  let totalRaw = 0;
  let totalBaked = 0;
  let emptyFrameWarnings = 0;

  for (const job of NEW_SHEET_JOBS) {
    const t0 = Date.now();
    const clip = bakeJob(sourceRoot, job);
    const outPath = path.join(outDir, job.outFile);
    const json = JSON.stringify(clip);
    fs.writeFileSync(outPath, json, 'utf8');
    const bakedBytes = Buffer.byteLength(json, 'utf8');
    totalRaw += clip.sourceInfo.originalBytes;
    totalBaked += bakedBytes;

    const emptyFrames = clip.frames.filter((f) => f.ink.length < 20 || f.coat.length < 10).length;
    if (emptyFrames > 0) emptyFrameWarnings += emptyFrames;

    console.log(
      `✓ ${clip.id.padEnd(30)} | ${clip.frames.length}f (${job.layout}) | ${(bakedBytes / 1024).toFixed(1).padStart(5)} KB | ${Date.now() - t0}ms${emptyFrames > 0 ? ` ⚠ ${emptyFrames} thin` : ''}`,
    );
  }

  console.log(
    `\nBAKED ${NEW_SHEET_JOBS.length} NEW SHEETS: ${(totalRaw / 1024 / 1024).toFixed(1)} MB raw -> ${(totalBaked / 1024 / 1024).toFixed(2)} MB pure vector JSON (${((1 - totalBaked / totalRaw) * 100).toFixed(1)}% smaller!) | thin frames: ${emptyFrameWarnings}`,
  );

  // Now rebuild unified heroManifest.json across ALL 45 clips (11 existing + 34 new)
  const EXISTING_ORDER: Array<{ file: string; group: ClipGroupId; slot: string }> = [
    { file: 'idleToWalking.json', group: 'walking', slot: 'idleToWalking' },
    { file: 'walking.json', group: 'walking', slot: 'walkingLoop' },
    { file: 'walkingToIdle.json', group: 'walking', slot: 'walkingToIdle' },
    { file: 'idleToRunning.json', group: 'running', slot: 'transitionIn' },
    { file: 'running.json', group: 'running', slot: 'loop' },
    { file: 'runningToIdle.json', group: 'running', slot: 'transitionOut' },
    { file: 'walkingToRunning.json', group: 'gait', slot: 'walkingToRunning' },
    { file: 'runningToWalking.json', group: 'gait', slot: 'runningToWalking' },
    { file: 'idleToJumping.json', group: 'jumping', slot: 'idleToJumping' },
    { file: 'jumping.json', group: 'jumping', slot: 'jumpingLoop' },
    { file: 'landing.json', group: 'jumping', slot: 'landing' },
  ];

  const allEntries: Array<{ file: string; group: ClipGroupId; slot: string }> = [
    ...EXISTING_ORDER,
    ...NEW_SHEET_JOBS.map((j) => ({
      file: j.outFile,
      group: j.group,
      slot: j.id,
    })),
  ];

  const manifest = allEntries.map((entry) => {
    const fullPath = path.join(outDir, entry.file);
    const clip = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BakedAnimationClip;
    const heroIdx =
      clip.id === 'cat-playing-yarn-ball'
        ? 14
        : clip.id === 'cat-pouncing' || clip.id === 'cat-stealth-to-pouncing'
          ? 20
          : clip.id === 'cat-idle-to-startled-jump'
            ? 10
            : clip.id === 'cat-rolling-over' || clip.id === 'cat-idle-belly-rub'
              ? 12
              : clip.id === 'cat-stretching'
                ? 14
                : clip.id === 'cat-hopping'
                  ? 11
                  : clip.role === 'loop'
                    ? 0
                    : clip.role === 'transition-in'
                      ? Math.min(16, clip.frames.length - 1)
                      : Math.min(11, clip.frames.length - 1);
    return {
      id: clip.id,
      file: entry.file.replace(/\.json$/, ''),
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
      byteSize: computeClipByteSize(clip),
      heroFrame: clip.frames[heroIdx] ?? clip.frames[0],
    };
  });

  const manifestPath = path.join(outDir, 'heroManifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest), 'utf8');
  console.log(
    `✓ Rebuilt heroManifest.json: ${manifest.length} total clips (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`,
  );
}

main();
