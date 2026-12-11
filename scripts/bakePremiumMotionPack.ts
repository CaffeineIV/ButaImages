import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  bakeCelCellToVectorFrame,
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedVectorFrame,
} from '../src/engine/animationSetBaker';

const ROOT = process.cwd();
const SETS_DIR = path.join(ROOT, 'src', 'data', 'mascotSets');
const IMG_DIR = path.join(ROOT, 'src', 'assets', 'images');

const r1 = (n: number) => Math.round(n * 10) / 10;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-5) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

function getImageDimensions(imagePath: string): { width: number; height: number } {
  const out = execFileSync('identify', ['-format', '%w %h', imagePath], { encoding: 'utf8' }).trim();
  const [w, h] = out.split(/\s+/).map(Number);
  return { width: w, height: h };
}

function decodeCroppedCellRgba(
  imagePath: string,
  crop: { x: number; y: number; width: number; height: number },
  targetWidth = 232,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const targetHeight = Math.max(16, Math.round((crop.height / crop.width) * targetWidth));
  const buf = execFileSync(
    'convert',
    [
      imagePath,
      '-crop',
      `${crop.width}x${crop.height}+${crop.x}+${crop.y}`,
      '+repage',
      '-resize',
      `${targetWidth}x${targetHeight}!`,
      '-depth',
      '8',
      'rgba:-',
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return {
    rgba: new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.byteLength),
    width: targetWidth,
    height: targetHeight,
  };
}

function transformSvgPath(
  d: string | undefined,
  fn: (x: number, y: number) => [number, number],
): string | undefined {
  if (!d) return d;
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tk = tokens[i];
    if (/^[A-Za-z]$/.test(tk)) {
      out.push(tk);
      i++;
      continue;
    }
    if (i + 1 < tokens.length && !/^[A-Za-z]$/.test(tokens[i + 1])) {
      const [nx, ny] = fn(Number(tk), Number(tokens[i + 1]));
      out.push(`${r1(nx)} ${r1(ny)}`);
      i += 2;
    } else {
      out.push(tk);
      i++;
    }
  }
  return out
    .join(' ')
    .replace(/([MLQCZ])\s+/g, '$1')
    .replace(/\s+Z/g, 'Z')
    .replace(/\s+M/g, ' M');
}

function mapFrameGeometry(
  frame: BakedVectorFrame,
  fn: (x: number, y: number) => [number, number],
  shOverride?: [number, number, number, number],
): BakedVectorFrame {
  return {
    ...frame,
    sh: shOverride ?? frame.sh,
    ink: transformSvgPath(frame.ink, fn) ?? frame.ink,
    coat: transformSvgPath(frame.coat, fn) ?? frame.coat,
    belly: transformSvgPath(frame.belly, fn),
    ear: transformSvgPath(frame.ear, fn),
    prop: transformSvgPath(frame.prop, fn),
  };
}

interface PathStats {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  pawBottomY: number;
  pawRightX: number;
  pawCx: number;
}

function computePathStats(d: string | undefined, pawLeftFrac = 0.48): PathStats | null {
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
  if (!Number.isFinite(minX)) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  const pawCutX = minX + w * pawLeftFrac;

  let pawBottomY = -Infinity;
  let pawMinX = Infinity;
  let pawMaxX = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    if (x >= pawCutX && y > pawBottomY) {
      pawBottomY = y;
    }
  }
  const bottomBandTop = (Number.isFinite(pawBottomY) ? pawBottomY : maxY) - Math.max(12, h * 0.16);
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i];
    const y = nums[i + 1];
    if (x >= pawCutX && y >= bottomBandTop) {
      if (x < pawMinX) pawMinX = x;
      if (x > pawMaxX) pawMaxX = x;
    }
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    w,
    h,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    pawBottomY: Number.isFinite(pawBottomY) ? pawBottomY : maxY,
    pawRightX: Number.isFinite(pawMaxX) ? pawMaxX : maxX,
    pawCx: Number.isFinite(pawMinX) ? (pawMinX + pawMaxX) / 2 : (minX + maxX) / 2,
  };
}

function bakeCellsFromGrid(
  imagePath: string,
  cellIndicesZeroBased: number[],
  opts: { isFloating: boolean; maxH?: number; maxW?: number; padFrac?: number },
): { frames: BakedVectorFrame[]; width: number; height: number; bytes: number } {
  const dims = getImageDimensions(imagePath);
  const stat = fs.statSync(imagePath);
  const cellW = dims.width / 4;
  const cellH = dims.height / 4;
  const padX = Math.round(cellW * (opts.padFrac ?? 0.03));
  const padY = Math.round(cellH * (opts.padFrac ?? 0.03));
  const maxW = opts.maxW ?? 162;
  const maxH = opts.maxH ?? 108;

  const frames = cellIndicesZeroBased.map((cellIdx, i) => {
    const r = Math.floor(cellIdx / 4);
    const c = cellIdx % 4;
    const crop = {
      x: Math.round(c * cellW + padX),
      y: Math.round(r * cellH + padY),
      width: Math.max(24, Math.round(cellW - padX * 2)),
      height: Math.max(24, Math.round(cellH - padY * 2)),
    };
    const decoded = decodeCroppedCellRgba(imagePath, crop, 232);
    const rawFrame = bakeCelCellToVectorFrame(decoded.rgba, decoded.width, decoded.height, {
      frameNumber: i + 1,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.85,
      floorBaselineY: 136,
      referenceBaselineRatio: 0.85,
      scaleMultiplier: 0.96,
      anchorMode: 'cell-center',
      extractProp: false,
    });

    const b = computePathStats(rawFrame.ink, 0.35);
    if (!b) return rawFrame;
    let s = 1;
    if (b.w > maxW) s = Math.min(s, maxW / b.w);
    if (b.h > maxH) s = Math.min(s, maxH / b.h);
    const scaledMinY = b.cy + (b.minY - b.cy) * s;
    const scaledMaxY = b.cy + (b.maxY - b.cy) * s;
    let dy: number;
    if (opts.isFloating) {
      dy = 75 - b.cy;
      if (scaledMinY + dy < 12) dy += 12 - (scaledMinY + dy);
      if (scaledMaxY + dy > 136) dy -= scaledMaxY + dy - 136;
    } else {
      dy = 136 - scaledMaxY;
    }
    const dx = 120 - b.cx;
    return mapFrameGeometry(rawFrame, (x, y) => [b.cx + (x - b.cx) * s + dx, b.cy + (y - b.cy) * s + dy]);
  });

  return { frames, width: dims.width, height: dims.height, bytes: stat.size };
}

/**
 * STRICT PAW-BAND SEATED STABILIZER (eliminates Curious & Happy Purr vertical & shadow bobbing!)
 * Anchors every frame's SEATED PAW BOTTOM (excluding left curled tail!) to exact y = 136.0,
 * locks front-paw horizontal center & seated height across every frame,
 * keeps any low tail resting gently on floor y <= 136.4, and locks the shadow beneath the paws.
 */
function stabilizeSeatedPawsStrict(
  frames: BakedVectorFrame[],
  opts: { targetPawY?: number; targetPawCx?: number; pawLeftFrac?: number; shadowRx?: number } = {},
): BakedVectorFrame[] {
  const targetPawY = opts.targetPawY ?? 136.0;
  const targetPawCx = opts.targetPawCx ?? 130.0;
  const pawLeftFrac = opts.pawLeftFrac ?? 0.48;

  const stats = frames.map((f) => computePathStats(f.ink, pawLeftFrac));
  const validHeights = stats
    .filter((s): s is PathStats => Boolean(s))
    .map((s) => s.pawBottomY - s.minY)
    .sort((a, b) => a - b);
  const medianH = validHeights[Math.floor(validHeights.length / 2)] || 100;

  return frames.map((f, idx) => {
    const s = stats[idx];
    if (!s) return f;
    const curH = Math.max(40, s.pawBottomY - s.minY);
    const scale = Math.max(0.92, Math.min(1.08, medianH / curH));

    const placed = mapFrameGeometry(
      f,
      (x, y) => {
        const nx = targetPawCx + (x - s.pawCx) * scale;
        let ny = targetPawY + (y - s.pawBottomY) * scale;
        if (ny > targetPawY + 0.4) {
          ny = targetPawY + 0.4;
        }
        return [nx, ny];
      },
      [r1(targetPawCx - 4), r1(targetPawY + 1.2), opts.shadowRx ?? 40, 6.2],
    );
    return { ...placed, n: idx + 1 };
  });
}

function main() {
  // =========================================================================
  // 1. RE-STABILIZE CURIOUS HEAD TILT (16f @ 10fps) — EXACT PAW & FLOOR LOCK
  // =========================================================================
  const curiousPath = path.join(SETS_DIR, 'headTiltCurious.json');
  const rawCurious = JSON.parse(fs.readFileSync(curiousPath, 'utf8')) as BakedAnimationClip;
  const fixedCuriousFrames = stabilizeSeatedPawsStrict(rawCurious.frames, {
    targetPawY: 136.0,
    targetPawCx: 130.0,
    pawLeftFrac: 0.48,
    shadowRx: 40,
  });
  const fixedCurious: BakedAnimationClip = {
    ...rawCurious,
    subtitle: '16f seamless seated curious head-tilt loop with rock-solid floor & paw lock',
    frames: fixedCuriousFrames,
  };
  fs.writeFileSync(curiousPath, JSON.stringify(fixedCurious));

  const cPaws = fixedCuriousFrames.map((f) => computePathStats(f.ink, 0.48)!);
  const cYRange = Math.max(...cPaws.map((p) => p.pawBottomY)) - Math.min(...cPaws.map((p) => p.pawBottomY));
  const cXRange = Math.max(...cPaws.map((p) => p.pawCx)) - Math.min(...cPaws.map((p) => p.pawCx));
  console.log(`1. Curious stabilized (16f): pawBottomY range=${r1(cYRange)}px, pawCx range=${r1(cXRange)}px`);

  // =========================================================================
  // 2. UPGRADE HAPPY PURR (18f @ 12fps) — SILKY IDLE-LOADER TAIL + PAW LOCK
  // =========================================================================
  const purrPath = path.join(SETS_DIR, 'happyPurr.json');
  const rawPurr = JSON.parse(fs.readFileSync(purrPath, 'utf8')) as BakedAnimationClip;
  // If previously expanded to 18f, recover the 10 lossless un-squashed poses [0,17,16,15,14,13,12,11,10,9]
  const losslessPurr10 =
    rawPurr.frames.length === 18
      ? [0, 17, 16, 15, 14, 13, 12, 11, 10, 9].map((idx) => rawPurr.frames[idx])
      : rawPurr.frames;
  // Stabilize all 10 clean seated purr frames strictly on the paw band first
  const basePurrLocked = stabilizeSeatedPawsStrict(losslessPurr10, {
    targetPawY: 136.0,
    targetPawCx: 130.0,
    pawLeftFrac: 0.48,
    shadowRx: 40,
  });
  // Expand smoothly to 18 frames @ 12fps (seamless palindromic kneading + full 360° silky Idle-Loader tail wave!)
  const purrSeq = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  const upgradedPurrFrames = purrSeq.map((srcIdx, i) => {
    const src = basePurrLocked[srcIdx % basePurrLocked.length];
    const phase = (i / purrSeq.length) * Math.PI * 2;
    const headPurrY = -Math.sin(phase * 2) * 1.1; // subtle gentle purring breath
    const transformed = mapFrameGeometry(
      src,
      (x, y) => {
        // Silky Idle-Loader traveling S-curve wave STRICTLY on the left tail (x < 98)
        const tailW = smoothstep(98, 72, x);
        if (tailW > 0.001) {
          const distNorm = Math.min(1, Math.max(0, (98 - x) / 48));
          const waveY = Math.sin(phase - distNorm * 2.9) * 11.5 * tailW;
          const waveX = Math.cos(phase - distNorm * 2.2) * 4.0 * tailW;
          return [x + waveX, Math.min(135.4, y + waveY)];
        }
        // Subtle content purring chest/head breathing (paws at y > 118 stay 100% locked at y=136.0!)
        const upperW = smoothstep(118, 56, y);
        return [x, Math.min(136.0, y + headPurrY * upperW)];
      },
      [126, 137.2, 40, 6.2],
    );
    return { ...transformed, n: i + 1 };
  });

  const happyPurrClip: BakedAnimationClip = {
    ...rawPurr,
    fps: 12,
    subtitle: '18f seated happy purr & paw-kneading loop with silky Idle-Loader tail wave',
    loopRange: [0, upgradedPurrFrames.length - 1],
    frames: upgradedPurrFrames,
  };
  fs.writeFileSync(purrPath, JSON.stringify(happyPurrClip));

  const pPaws = upgradedPurrFrames.map((f) => computePathStats(f.ink, 0.48)!);
  const pYRange = Math.max(...pPaws.map((p) => p.pawBottomY)) - Math.min(...pPaws.map((p) => p.pawBottomY));
  console.log(`2. Happy Purr upgraded (${upgradedPurrFrames.length}f @ 12fps): pawBottomY range=${r1(pYRange)}px`);

  // =========================================================================
  // 3. UPGRADE BELLY RUB (30f @ 13fps) — CLEAN UN-FLIPPED + SILKY TAIL WAVE
  // =========================================================================
  const bellyPath = path.join(SETS_DIR, 'idleBellyRub.json');
  const prevBelly = JSON.parse(fs.readFileSync(bellyPath, 'utf8')) as BakedAnimationClip;
  let upgradedBelly: BakedAnimationClip = prevBelly;
  if (prevBelly.frames.length !== 30) {
    // Clean flop intro (#0..#6), cleanest un-flipped white-belly-up bliss poses (#7..#16, head ALWAYS left!)
    const flopIntro = prevBelly.frames.slice(0, 7);
    const bellyPool = prevBelly.frames.slice(7, 17);
    const bellyLoopIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 5, 4, 2, 1];
    const bellyWiggle16: BakedVectorFrame[] = bellyLoopIndices.map((poolIdx, i) => {
      const src = bellyPool[poolIdx];
      const phase = (i / 16) * Math.PI * 2;
      const stats = computePathStats(src.ink, 0.25);
      const dx = stats ? 116 - stats.cx : 0;
      const dy = stats ? 136.0 - stats.maxY : 0;
      const centeredMaxX = stats ? stats.maxX + dx : 185;
      const tailStartX = centeredMaxX - 38;

      return mapFrameGeometry(
        src,
        (x, y) => {
          const cx = x + dx;
          const cy = y + dy;
          const tailW = smoothstep(tailStartX, tailStartX + 20, cx);
          if (tailW <= 0.001) return [cx, Math.min(136.0, cy)];
          const distNorm = Math.min(1, Math.max(0, (cx - tailStartX) / 38));
          const waveY = Math.sin(phase - distNorm * 2.7) * 9.0 * tailW;
          const waveX = Math.cos(phase - distNorm * 2.1) * 3.0 * tailW;
          return [cx + waveX, Math.min(135.4, cy + waveY)];
        },
        [118, 137.2, 46, 6.2],
      );
    });

    const rollUpOutro = flopIntro.slice().reverse();

    const upgradedBellyFrames = [...flopIntro, ...bellyWiggle16, ...rollUpOutro].map((f, idx) => {
      const s = computePathStats(f.ink, 0.35);
      const dy = s ? 136.0 - s.maxY : 0;
      const dx = idx < 7 || idx >= 23 ? (s ? 118 - s.cx : 0) : 0;
      return {
        ...mapFrameGeometry(
          f,
          (x, y) => [x + dx, Math.min(136.0, y + dy)],
          [118, 137.2, idx >= 7 && idx < 23 ? 46 : 41, 6.2],
        ),
        n: idx + 1,
      };
    });

    upgradedBelly = {
      ...prevBelly,
      fps: 13,
      subtitle: '30f flop onto back, 16f joyful white-belly wiggle with silky Idle-Loader tail wave, and smooth un-flipped roll upright',
      poseHolds: [
        { startIndex: 10, endIndex: 14, rateMul: 0.65, label: 'Happy Belly Bliss' },
        { startIndex: 17, endIndex: 21, rateMul: 0.65, label: 'Playful Paw Kicks' },
      ],
      frames: upgradedBellyFrames,
    };
    fs.writeFileSync(bellyPath, JSON.stringify(upgradedBelly));
  }
  console.log(`3. Belly Rub ready (${upgradedBelly.frames.length}f @ 13fps, silky tail loop idx 7..22)`);

  // =========================================================================
  // 4. BAKE FLOAT WALK -> FLOAT IDLE (FRONT) TRANSITION (13f @ 18fps)
  // =========================================================================
  const floatTransImg = path.join(IMG_DIR, 'float_walk_to_front_1796981911960.jpg');
  // Strict monotone sequence from Pose 3 (Side Float Walk) -> 3/4 turn -> Pose 2 (Front Float Idle)!
  const floatTransIndices = [0, 1, 5, 2, 6, 3, 7, 10, 11, 12, 13, 14, 15];
  const floatTransRaw = bakeCellsFromGrid(floatTransImg, floatTransIndices, {
    isFloating: true,
    maxH: 106,
    maxW: 158,
  });
  // Align frame centroids smoothly along a gentle mid-air hover arc
  const floatTransFrames = floatTransRaw.frames.map((f, idx, arr) => {
    const t = idx / Math.max(1, arr.length - 1);
    const s = computePathStats(f.ink, 0.25);
    const dx = s ? 120 - s.cx : 0;
    const dy = s ? 74 - Math.sin(t * Math.PI) * 3.5 - s.cy : 0;
    return {
      ...mapFrameGeometry(f, (x, y) => [x + dx, y + dy], [120, 138, 34, 4.8]),
      n: idx + 1,
    };
  });

  const floatWalkToFrontClip: BakedAnimationClip = {
    id: 'cat-float-walk-to-front',
    setId: 'eyeless-cat-floating',
    name: 'Float Walk to Front Idle',
    role: 'transition-in',
    subtitle: '13f silky mid-air pivot transitioning from side Floating Walk into Front Floating Idle',
    fps: 18,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 26,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: floatTransRaw.width,
      originalHeight: floatTransRaw.height,
      originalBytes: floatTransRaw.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: floatTransFrames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'floatWalkToFront.json'), JSON.stringify(floatWalkToFrontClip));
  console.log(`4. Float Walk -> Front Idle baked (${floatTransFrames.length}f @ 18fps)`);

  // =========================================================================
  // 5. BUILD SMALL FRONT WALK (16f @ 14fps) FROM OUR EXACT FRONT-IDLE CAT
  // =========================================================================
  // Start from the ultra-clean Nano Banana 3 front-idle cell #12 (same TRUE Eyeless Cat with big white oval belly!)
  // Grounded solidly on y = 136.0 with plump articulated alternating front-facing footsteps,
  // cute side-to-side waddle lean, subtle ear/arm swing, and silky Idle-Loader S-curve tail!
  const frontBaseRaw = bakeCellsFromGrid(floatTransImg, [12], {
    isFloating: false,
    maxH: 104,
    maxW: 150,
  }).frames[0];
  const fBaseStats = computePathStats(frontBaseRaw.ink, 0.42)!;
  const baseScale = 102 / Math.max(60, fBaseStats.h);
  const normalizedFront = mapFrameGeometry(frontBaseRaw, (x, y) => [
    128 + (x - fBaseStats.pawCx) * baseScale,
    136.0 + (y - fBaseStats.pawBottomY) * baseScale,
  ]);
  const nStats = computePathStats(normalizedFront.ink, 0.42)!;
  const legSplitX = nStats.pawCx;
  const hipY = 114;
  const tailRootX = legSplitX - 24;

  const smallWalkFrames: BakedVectorFrame[] = Array.from({ length: 16 }, (_, i) => {
    const phase = (i / 16) * Math.PI * 2;
    // Crisp 2-beat walking bounce per 16-frame cycle
    const bobY = -Math.abs(Math.sin(phase)) * 3.4;
    // Gentle cozy front-walk waddle tilt toward planted foot
    const leanRad = Math.sin(phase) * 0.052;
    const cosL = Math.cos(leanRad);
    const sinL = Math.sin(leanRad);
    const pivotX = legSplitX;
    const pivotY = 124;

    // Articulated plump paw steps (shift whole lower paw gently without pinching tips!)
    const leftLift = Math.pow(Math.max(0, Math.sin(phase)), 1.25) * 9.5;
    const leftStrideX = Math.cos(phase) * 4.8;
    const rightLift = Math.pow(Math.max(0, Math.sin(phase + Math.PI)), 1.25) * 9.5;
    const rightStrideX = Math.cos(phase + Math.PI) * 4.8;

    const headBobY = -Math.abs(Math.sin(phase - 0.35)) * 1.6;

    const stepped = mapFrameGeometry(normalizedFront, (x, y) => {
      // 1. Left tail (x < tailRootX): silky continuous Idle-Loader S-curve wave!
      const tailW = smoothstep(tailRootX + 3, tailRootX - 18, x);
      if (tailW > 0.001) {
        const distNorm = Math.min(1, Math.max(0, (tailRootX + 3 - x) / 48));
        const waveY = Math.sin(phase - distNorm * 2.8) * 10.0 * tailW;
        const waveX = Math.cos(phase - distNorm * 2.2) * 3.4 * tailW;
        return [x + waveX, Math.min(134.8, y + bobY * 0.45 + waveY)];
      }

      // 2. Lower walking feet (y > hipY): smooth rigid-like paw lift so feet stay plump & rounded!
      const legW = smoothstep(hipY - 4, hipY + 9, y);
      if (legW > 0.01) {
        // Smooth left/right leg blend across legSplitX so the crotch never creases or pinches
        const rightLegWeight = smoothstep(legSplitX - 5, legSplitX + 5, x);
        const leftLegWeight = 1 - rightLegWeight;
        const dxLeg = (leftLegWeight * leftStrideX + rightLegWeight * rightStrideX) * legW;
        const dyLeg = -(leftLegWeight * leftLift + rightLegWeight * rightLift) * legW;
        const ny = Math.min(136.0, y + bobY * (1 - legW * 0.85) + dyLeg);
        return [x + dxLeg, ny];
      }

      // 3. Upper body & head: joyful front-idle waddle lean + gentle step bounce
      const headW = smoothstep(76, 40, y);
      const rx = pivotX + (x - pivotX) * cosL - (y - pivotY) * sinL;
      const ry = pivotY + (x - pivotX) * sinL + (y - pivotY) * cosL + bobY + headBobY * headW;
      return [rx, ry];
    });

    // Guarantee planted foot contacts floor y = 136.0 cleanly on every frame
    const st = computePathStats(stepped.ink, 0.42);
    const fixY = st ? 136.0 - st.pawBottomY : 0;
    const grounded = mapFrameGeometry(
      stepped,
      (x, y) => [x, Math.min(136.0, y + fixY)],
      [r1(legSplitX - 2), 137.4, 38, 5.8],
    );
    return { ...grounded, n: i + 1 };
  });

  const walkFrontSmallClip: BakedAnimationClip = {
    id: 'cat-walk-front-small',
    setId: 'eyeless-cat-walking',
    name: 'Small Front Walk',
    role: 'loop',
    subtitle: '16f cute front-facing small walk matching Front Idle with big white belly & silky Idle-Loader tail wave',
    fps: 14,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 74,
    loopRange: [0, 15],
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: floatTransRaw.width,
      originalHeight: floatTransRaw.height,
      originalBytes: floatTransRaw.bytes,
      gridRows: 4,
      gridCols: 4,
    },
    frames: smallWalkFrames,
  };
  fs.writeFileSync(path.join(SETS_DIR, 'walkFrontSmall.json'), JSON.stringify(walkFrontSmallClip));
  console.log(`5. Small Front Walk generated (${smallWalkFrames.length}f @ 14fps)`);

  // =========================================================================
  // 6. UPDATE heroManifest.json CLEANLY (56 BAKED CLIPS)
  // =========================================================================
  const manifestPath = path.join(SETS_DIR, 'heroManifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<Record<string, unknown>>;

  const upsertManifest = (
    clip: BakedAnimationClip,
    file: string,
    group: string,
    slot: string,
    heroIdx: number,
  ) => {
    const fileSize = fs.statSync(path.join(SETS_DIR, file)).size;
    const entry = {
      id: clip.id,
      file,
      group,
      slot,
      setId: clip.setId,
      name: clip.name,
      role: clip.role,
      subtitle: clip.subtitle,
      fps: clip.fps,
      frameCount: clip.frames.length,
      frameNumbers: clip.frames.map((f) => f.n),
      viewBox: clip.viewBox,
      palette: clip.palette,
      byteSize: fileSize,
      heroFrame: clip.frames[Math.min(heroIdx, clip.frames.length - 1)],
    };
    const existingIdx = manifest.findIndex((m) => m.id === clip.id);
    if (existingIdx >= 0) {
      manifest[existingIdx] = entry;
    } else {
      const lastFamilyIdx = manifest.map((m) => m.group).lastIndexOf(group);
      if (lastFamilyIdx >= 0) {
        manifest.splice(lastFamilyIdx + 1, 0, entry);
      } else {
        manifest.push(entry);
      }
    }
  };

  upsertManifest(fixedCurious, 'headTiltCurious.json', 'idle', 'curious', 6);
  upsertManifest(happyPurrClip, 'happyPurr.json', 'idle', 'happyPurr', 4);
  upsertManifest(upgradedBelly, 'idleBellyRub.json', 'idle', 'bellyRub', 11);
  upsertManifest(floatWalkToFrontClip, 'floatWalkToFront.json', 'floating', 'floatWalkToFront', 5);
  upsertManifest(walkFrontSmallClip, 'walkFrontSmall.json', 'walking', 'walkFrontSmall', 4);

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`Updated heroManifest.json -> ${manifest.length} baked clips total!`);
}

main();
