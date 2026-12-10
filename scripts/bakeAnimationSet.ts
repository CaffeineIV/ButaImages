/**
 * Offline 8K Animation Sheet -> Compact Pure-SVG Vector Baker CLI
 *
 * Usage:
 *   npx tsx scripts/bakeAnimationSet.ts --running
 *   npx tsx scripts/bakeAnimationSet.ts --input path/to/8k-sheet.jpeg --id jump-loop --name "Jumping" --out src/data/mascotSets/jump.json
 *
 * Reads massive 8K 5×6 (30-frame, 30 FPS) reference sheets, detects exact grid
 * boundaries, strips frame number labels, downscales each cell to crisp vector-tracing
 * resolution (~240px wide), traces Ink-First 5-layer Cubic Bezier paths, normalizes
 * floor baseline + continuous facing direction, and writes a tiny pure-vector JSON pack
 * (~95% smaller than the source JPEG!) so the giant raster image can be deleted cleanly.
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
import { bakeFourBeatWalkClip } from '../src/engine/catWalkCycleBaker';

interface BakeSheetSpec {
  inputPath: string;
  id: string;
  setId: string;
  name: string;
  role: BakedClipRole;
  subtitle: string;
  fps: number;
  moveSpeedPx: number;
  canonicalFacing: 'right' | 'left';
  loopRange?: [number, number];
  /** 1-based frame numbers that should be mirrored horizontally so the entire clip flows in one direction */
  mirrorFrames?: number[];
  /** Target cell width in pixels before tracing (default 240 — crisp detail, compact paths) */
  cellTraceWidth?: number;
  /** Path simplification epsilon (default 0.78) */
  smoothness?: number;
  /** Expected sprite-sheet grid rows (default 5) */
  gridRows?: number;
  /** Expected sprite-sheet grid columns (default 6) */
  gridCols?: number;
  /** Optional scale multiplier to harmonize silhouette height across sheet layouts */
  scaleMultiplier?: number;
  /** Optional floor baseline Y inside 240x150 viewBox (default 136) */
  floorBaselineY?: number;
  /** Optional horizontal anchor mode ('shadow' | 'cell-center') */
  anchorMode?: 'shadow' | 'cell-center';
  /** Optional explicit 1-based cell order to sequence/deduplicate sprite sheet frames into a clean kinematic loop */
  frameOrder?: number[];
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

export function bakeSheetToClip(spec: BakeSheetSpec): BakedAnimationClip {
  const stat = fs.statSync(spec.inputPath);
  const fullDims = getImageDimensions(spec.inputPath);

  // Detect grid on a fast 1360px-wide preview so even massive 8K sheets parse in <0.5s
  const detectScale = Math.min(1, 1360 / Math.max(fullDims.width, fullDims.height));
  const detectW = Math.round(fullDims.width * detectScale);
  const detectH = Math.round(fullDims.height * detectScale);
  const preview = decodeRgbaImage(spec.inputPath, { w: detectW, h: detectH });
  const previewGrid = detectBorderedSheetGrid(
    preview.rgba,
    detectW,
    detectH,
    spec.gridRows ?? 5,
    spec.gridCols ?? 6,
  );

  // Map detected grid lines back to exact full-resolution pixel coordinates
  const scaleBackX = fullDims.width / detectW;
  const scaleBackY = fullDims.height / detectH;
  const fullGrid = {
    rows: previewGrid.rows,
    cols: previewGrid.cols,
    hLines: previewGrid.hLines.map((y) => Math.round(y * scaleBackY)),
    vLines: previewGrid.vLines.map((x) => Math.round(x * scaleBackX)),
  };

  const insetPx = Math.max(6, Math.round(Math.min(fullDims.width, fullDims.height) * 0.006));
  const allCells = buildGridCellBoxes(fullGrid, insetPx);
  const selectedCells = spec.frameOrder
    ? spec.frameOrder.map((oneBased) => {
        const cell = allCells[oneBased - 1];
        if (!cell) throw new Error(`frameOrder index ${oneBased} out of range (1..${allCells.length})`);
        return { cell, rawFrameNumber: oneBased };
      })
    : allCells.map((cell, idx) => ({ cell, rawFrameNumber: idx + 1 }));

  const mirrorSet = new Set(spec.mirrorFrames ?? []);
  const cellTraceWidth = spec.cellTraceWidth ?? 240;
  const smoothness = spec.smoothness ?? 0.82;

  const frames: BakedVectorFrame[] = selectedCells.map(({ cell, rawFrameNumber }, idx) => {
    const frameNumber = idx + 1;
    const decoded = decodeCroppedCellRgba(spec.inputPath, cell, cellTraceWidth);
    return bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber,
      mirrorX: mirrorSet.has(rawFrameNumber),
      viewWidth: 240,
      viewHeight: 150,
      smoothness,
      floorBaselineY: spec.floorBaselineY ?? 136,
      referenceBaselineRatio: 0.84,
      scaleMultiplier: spec.scaleMultiplier ?? 1,
      anchorMode: spec.anchorMode ?? 'shadow',
    });
  });

  return {
    id: spec.id,
    setId: spec.setId,
    name: spec.name,
    role: spec.role,
    subtitle: spec.subtitle,
    fps: spec.fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: spec.canonicalFacing,
    loopRange: spec.loopRange,
    moveSpeedPx: spec.moveSpeedPx,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: fullDims.width,
      originalHeight: fullDims.height,
      originalBytes: stat.size,
      gridRows: fullGrid.rows,
      gridCols: fullGrid.cols,
    },
    frames,
  };
}

function bakeRunningSet(): void {
  const outDir = path.resolve('src/data/mascotSets');
  fs.mkdirSync(outDir, { recursive: true });

  const specs: Array<{ spec: BakeSheetSpec; outFile: string }> = [
    {
      spec: {
        inputPath: 'public/assets/aistudio/idle-to-running_029c9698.jpeg',
        id: 'cat-idle-to-running',
        setId: 'running',
        name: 'Idle to Running',
        role: 'transition-in',
        subtitle: '30-frame sit-to-sprint launch transition',
        fps: 30,
        moveSpeedPx: 140,
        canonicalFacing: 'right',
        // Frames 01-11 in reference face left while frames 12-30 launch & gallop right ->
        // mirroring 01-11 creates a 100% continuous single-direction crouch-and-launch!
        mirrorFrames: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'idleToRunning.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/running_a644c706.jpeg',
        id: 'cat-running-30fps',
        setId: 'running',
        name: 'Running',
        role: 'loop',
        subtitle: '30fps seamless loop',
        fps: 30,
        moveSpeedPx: 235,
        canonicalFacing: 'right',
        // All 30 frames natively face right and loop seamlessly 01 -> 30 -> 01
        mirrorFrames: [],
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'running.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/running-to-idle_f841a097.jpeg',
        id: 'cat-running-to-idle',
        setId: 'running',
        name: 'Running to Idle',
        role: 'transition-out',
        subtitle: '30fps transition out',
        fps: 30,
        moveSpeedPx: 85,
        canonicalFacing: 'right',
        // Frames 01-08 decelerate right while frames 09-30 brake & sit left ->
        // mirroring 09-30 creates a 100% continuous right-facing skid-and-sit into Loader Cat!
        mirrorFrames: Array.from({ length: 22 }, (_, i) => i + 9),
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'runningToIdle.json'),
    },
  ];

  const onlyRunning = process.argv.includes('--running-only');
  const activeSpecs = onlyRunning
    ? specs.filter((entry) => entry.spec.id === 'cat-running-30fps')
    : specs;

  let totalRawBytes = 0;
  let totalBakedBytes = 0;

  for (const { spec, outFile } of activeSpecs) {
    const t0 = Date.now();
    const clip = bakeSheetToClip(spec);
    const json = JSON.stringify(clip);
    fs.writeFileSync(outFile, json, 'utf8');
    const bakedBytes = Buffer.byteLength(json, 'utf8');
    totalRawBytes += clip.sourceInfo.originalBytes;
    totalBakedBytes += bakedBytes;
    const pctSaved = ((1 - bakedBytes / clip.sourceInfo.originalBytes) * 100).toFixed(1);
    console.log(
      `Baked ${clip.id}: ${clip.frames.length} frames | raw ${(clip.sourceInfo.originalBytes / 1024).toFixed(0)} KB -> baked ${(bakedBytes / 1024).toFixed(1)} KB (${pctSaved}% smaller) in ${Date.now() - t0}ms`,
    );
  }

  console.log(
    `\nTOTAL: ${(totalRawBytes / 1024 / 1024).toFixed(2)} MB raw JPEGs -> ${(totalBakedBytes / 1024).toFixed(1)} KB pure vector JSON (${((1 - totalBakedBytes / totalRawBytes) * 100).toFixed(1)}% reduction!)`,
  );
}

function bakeWalkingSet(): void {
  const outDir = path.resolve('src/data/mascotSets');
  fs.mkdirSync(outDir, { recursive: true });

  const all30Frames = Array.from({ length: 30 }, (_, i) => i + 1);
  const specs: Array<{ spec: BakeSheetSpec; outFile: string }> = [
    {
      spec: {
        inputPath: 'public/assets/aistudio/idle-to-walking_1326da5d.jpeg',
        id: 'cat-idle-to-walking',
        setId: 'walking',
        name: 'Idle to Walking',
        role: 'transition-in',
        subtitle: '30fps sit-to-walk transition',
        fps: 30,
        moveSpeedPx: 55,
        canonicalFacing: 'right',
        // All 30 frames face left in reference -> mirror all 30 for right-facing canonical flow
        mirrorFrames: all30Frames,
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'idleToWalking.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/walking-to-idle_ffe6ffcc.jpeg',
        id: 'cat-walking-to-idle',
        setId: 'walking',
        name: 'Walking to Idle',
        role: 'transition-out',
        subtitle: '30fps walk-to-sit transition',
        fps: 30,
        moveSpeedPx: 45,
        canonicalFacing: 'right',
        mirrorFrames: all30Frames,
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'walkingToIdle.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/walking-to-running_ad0254d2.jpeg',
        id: 'cat-walking-to-running',
        setId: 'walking',
        name: 'Walking to Running',
        role: 'transition-in',
        subtitle: '30fps walk-to-run transition',
        fps: 30,
        moveSpeedPx: 165,
        canonicalFacing: 'right',
        mirrorFrames: all30Frames,
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'walkingToRunning.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/walk_cbd5cf81.jpeg',
        id: 'cat-walking-30fps',
        setId: 'walking',
        name: 'Walking',
        role: 'loop',
        subtitle: '30fps seamless walk loop',
        fps: 30,
        moveSpeedPx: 88,
        canonicalFacing: 'right',
        mirrorFrames: all30Frames,
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'walking.json'),
    },
    {
      spec: {
        inputPath: 'public/assets/aistudio/running-to-walking_f0240340.jpeg',
        id: 'cat-running-to-walking',
        setId: 'walking',
        name: 'Running to Walking',
        role: 'transition-out',
        subtitle: '30fps run-to-walk transition',
        fps: 30,
        moveSpeedPx: 145,
        canonicalFacing: 'right',
        mirrorFrames: all30Frames,
        cellTraceWidth: 220,
        smoothness: 1.05,
      },
      outFile: path.join(outDir, 'runningToWalking.json'),
    },
  ];

  const onlyWalking = process.argv.includes('--walking-only');
  const activeSpecs = onlyWalking
    ? specs.filter((entry) => entry.spec.id === 'cat-walking-30fps')
    : specs;

  let totalRawBytes = 0;
  let totalBakedBytes = 0;

  for (const { spec, outFile } of activeSpecs) {
    const t0 = Date.now();
    const clip = bakeSheetToClip(spec);
    const json = JSON.stringify(clip);
    fs.writeFileSync(outFile, json, 'utf8');
    const bakedBytes = Buffer.byteLength(json, 'utf8');
    totalRawBytes += clip.sourceInfo.originalBytes;
    totalBakedBytes += bakedBytes;
    const pctSaved = ((1 - bakedBytes / clip.sourceInfo.originalBytes) * 100).toFixed(1);
    console.log(
      `Baked ${clip.id}: ${clip.frames.length} frames | raw ${(clip.sourceInfo.originalBytes / 1024).toFixed(0)} KB -> baked ${(bakedBytes / 1024).toFixed(1)} KB (${pctSaved}% smaller) in ${Date.now() - t0}ms`,
    );
  }

  console.log(
    `\nTOTAL WALKING: ${(totalRawBytes / 1024 / 1024).toFixed(2)} MB raw JPEGs -> ${(totalBakedBytes / 1024).toFixed(1)} KB pure vector JSON (${((1 - totalBakedBytes / totalRawBytes) * 100).toFixed(1)}% reduction!)`,
  );
}

function bakeCatAnimationsFolder(): void {
  const outDir = path.resolve('src/data/mascotSets');
  fs.mkdirSync(outDir, { recursive: true });

  const all30 = Array.from({ length: 30 }, (_, i) => i + 1);
  const first22 = Array.from({ length: 22 }, (_, i) => i + 1);
  // Skip frames 2 & 3 of jumping cycle (which drop back toward floor after frame 1 launch)
  const cleanJumpOrder = [1, ...Array.from({ length: 27 }, (_, i) => i + 4)];

  // 1. Bake true 16-frame 4-beat quadruped walk cycle (all 4 limbs swing cleanly with zero foot-skate)
  const walkT0 = Date.now();
  const walkOrigBytes = fs.existsSync('cat animations/walk.jpeg')
    ? fs.statSync('cat animations/walk.jpeg').size
    : 1473262;
  const walkClip = bakeFourBeatWalkClip({
    frameCount: 16,
    fps: 18,
    moveSpeedPx: 96,
    sourceBytes: walkOrigBytes,
  });
  const walkJson = JSON.stringify(walkClip);
  fs.writeFileSync(path.join(outDir, 'walking.json'), walkJson, 'utf8');
  console.log(
    `Baked ${walkClip.id}: ${walkClip.frames.length} frames (4-beat quadruped) -> ${(Buffer.byteLength(walkJson, 'utf8') / 1024).toFixed(1)} KB in ${Date.now() - walkT0}ms`,
  );

  const specs: Array<{ spec: BakeSheetSpec; outFile: string }> = [
    {
      spec: {
        inputPath: 'cat animations/idle-to-jumping.jpeg',
        id: 'cat-idle-to-jumping',
        setId: 'jumping',
        name: 'Idle to Jumping',
        role: 'transition-in',
        subtitle: '30-frame coiled crouch & smooth takeoff (30fps)',
        fps: 30,
        moveSpeedPx: 435,
        canonicalFacing: 'right',
        gridRows: 5,
        gridCols: 6,
        // Frames 01-22 face left (sitting/crouching) while 23-30 launch right -> mirror 01-22
        mirrorFrames: first22,
        cellTraceWidth: 220,
        smoothness: 1.02,
      },
      outFile: path.join(outDir, 'idleToJumping.json'),
    },
    {
      spec: {
        inputPath: 'cat animations/jumping cycle.jpeg',
        id: 'cat-jumping-cycle',
        setId: 'jumping',
        name: 'Jumping',
        role: 'loop',
        subtitle: '28-frame high parabolic airborne leap (32fps)',
        fps: 32,
        moveSpeedPx: 435,
        canonicalFacing: 'right',
        gridRows: 5,
        gridCols: 6,
        frameOrder: cleanJumpOrder,
        // All frames natively face right
        mirrorFrames: [],
        cellTraceWidth: 220,
        smoothness: 1.02,
        floorBaselineY: 138,
      },
      outFile: path.join(outDir, 'jumping.json'),
    },
    {
      spec: {
        inputPath: 'cat animations/landing.jpeg',
        id: 'cat-landing',
        setId: 'jumping',
        name: 'Landing',
        role: 'transition-out',
        subtitle: '30-frame cushioned landing to idle (30fps)',
        fps: 30,
        moveSpeedPx: 435,
        canonicalFacing: 'right',
        gridRows: 5,
        gridCols: 6,
        // All 30 frames face left in landing.jpeg -> mirror all 30 for canonical right facing
        mirrorFrames: all30,
        cellTraceWidth: 220,
        smoothness: 1.02,
      },
      outFile: path.join(outDir, 'landing.json'),
    },
  ];

  let totalRawBytes = 0;
  let totalBakedBytes = 0;

  for (const { spec, outFile } of specs) {
    const t0 = Date.now();
    const clip = bakeSheetToClip(spec);
    const json = JSON.stringify(clip);
    fs.writeFileSync(outFile, json, 'utf8');
    const bakedBytes = Buffer.byteLength(json, 'utf8');
    totalRawBytes += clip.sourceInfo.originalBytes;
    totalBakedBytes += bakedBytes;
    const pctSaved = ((1 - bakedBytes / clip.sourceInfo.originalBytes) * 100).toFixed(1);
    console.log(
      `Baked ${clip.id}: ${clip.frames.length} frames (${clip.sourceInfo.gridRows}x${clip.sourceInfo.gridCols}) | raw ${(clip.sourceInfo.originalBytes / 1024).toFixed(0)} KB -> baked ${(bakedBytes / 1024).toFixed(1)} KB (${pctSaved}% smaller) in ${Date.now() - t0}ms`,
    );
  }

  console.log(
    `\nTOTAL NEW SET: ${(totalRawBytes / 1024 / 1024).toFixed(2)} MB raw JPEGs -> ${(totalBakedBytes / 1024).toFixed(1)} KB pure vector JSON (${((1 - totalBakedBytes / totalRawBytes) * 100).toFixed(1)}% reduction!)`,
  );
}

if (process.argv.includes('--running') || process.argv.includes('--running-only')) {
  bakeRunningSet();
}
if (process.argv.includes('--walking') || process.argv.includes('--walking-only')) {
  bakeWalkingSet();
}
if (process.argv.includes('--new-set')) {
  bakeCatAnimationsFolder();
}

