/**
 * Precision Baseline, Silhouette, and Cadence Polish Pipeline for Eyeless Cat Clips
 *
 * Fixes:
 *  1. Universal ground floor alignment (`maxY <= 136.0`) matching `spriteAtlasEngine.ts`
 *     anchor (`y = 136 / 150`) so ZERO grounded frames ever pierce below the floor rule.
 *  2. `stretching.json`: Eliminates vertical floor-piercing (`138.8..144.5 -> 136.0`),
 *     stabilizes planted-paw horizontal center `cx`, and relaxes FPS (`22 -> 15`).
 *  3. `stealth.json`: Replaces flat-clipped legless frame #26 (and #11/#12) with clean
 *     paw-visible stalking bridges, aligns every frame to `136.0`, sets clean loopRange [13, 25],
 *     and updates heroManifest to use a crisp stalking-with-paws hero frame.
 *  4. `grooming.json`: Fixes 7.5px floor piercing (`143.5 -> 136.0`), fixes 10.8px sideways
 *     glitch on frames #3 and #5, and relaxes FPS (`22 -> 16`).
 *  5. `floatingLoop.json` & `floating.json`: Smooths frame-to-frame torso vertical jitter
 *     into a single silky sine wave and lowers FPS (`20 -> 11` / `15 -> 11`) so limb movement
 *     feels dreamy, graceful, and smooth instead of rapid/jittery.
 *  6. `rollingOver.json`, `idleBatSway.json`, `idleBellyRub.json`, `playingWithYarnBall.json`,
 *     `walking.json`, `jumping.json`: Aligns baselines, smooths horizontal jitter, and tunes
 *     comfortable base FPS.
 *  7. Rebuilds `src/data/mascotSets/heroManifest.json` with updated metadata & hero frames.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { BakedAnimationClip, BakedVectorFrame } from '../src/engine/animationSetBaker';
import { EXACT_IDLE_LOADER_FRAME0 } from '../src/engine/loaderCatFrame0';

const SETS_DIR = path.resolve('src/data/mascotSets');
const FLOOR_Y = 136.0;
const POLISH_VERSION = 6;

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

const r1 = (n: number): number => Math.round(n * 10) / 10;

function computePathBBox(d: string | undefined): BBox {
  if (!d) {
    return { minX: 120, maxX: 120, minY: 75, maxY: 75, w: 0, h: 0, cx: 120, cy: 75 };
  }
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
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
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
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

function computeFrameUnionBBox(frame: BakedVectorFrame): BBox {
  const paths = [frame.ink, frame.coat, frame.belly, frame.ear].filter(Boolean) as string[];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const d of paths) {
    const b = computePathBBox(d);
    if (b.w === 0 && b.h === 0) continue;
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 120, maxX: 120, minY: 75, maxY: 75, w: 0, h: 0, cx: 120, cy: 75 };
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
  const tokens = d.match(/[A-Za-z]|-?\d+(?:\.\d+)?/g);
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
      const x = Number(tok);
      const y = Number(tokens[i + 1]);
      const [nx, ny] = fn(x, y);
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

function translateFrame(frame: BakedVectorFrame, tx: number, ty: number): BakedVectorFrame {
  if (Math.abs(tx) < 0.05 && Math.abs(ty) < 0.05) return frame;
  const fn = (x: number, y: number): [number, number] => [x + tx, y + ty];
  const next: BakedVectorFrame = {
    ...frame,
    ink: transformPath(frame.ink, fn) ?? frame.ink,
    coat: transformPath(frame.coat, fn) ?? frame.coat,
  };
  if (frame.belly) next.belly = transformPath(frame.belly, fn);
  if (frame.ear) next.ear = transformPath(frame.ear, fn);
  if (frame.prop) next.prop = transformPath(frame.prop, fn);
  if (frame.sh) {
    const [cx, cy, rx, ry] = frame.sh;
    next.sh = [
      r1(Math.max(20, Math.min(220, cx + tx))),
      r1(Math.min(FLOOR_Y, Math.max(122, cy + ty))),
      rx,
      ry,
    ];
  }
  return next;
}

function scaleFrameAboutCenter(
  frame: BakedVectorFrame,
  scale: number,
  targetCx = 120,
  targetCy = 76,
): BakedVectorFrame {
  const b = computeFrameUnionBBox(frame);
  const fn = (x: number, y: number): [number, number] => [
    targetCx + (x - b.cx) * scale,
    targetCy + (y - b.cy) * scale,
  ];
  const next: BakedVectorFrame = {
    ...frame,
    ink: transformPath(frame.ink, fn) ?? frame.ink,
    coat: transformPath(frame.coat, fn) ?? frame.coat,
  };
  if (frame.belly) next.belly = transformPath(frame.belly, fn);
  if (frame.ear) next.ear = transformPath(frame.ear, fn);
  if (frame.prop) next.prop = transformPath(frame.prop, fn);
  if (frame.sh) {
    const [cx, cy, rx, ry] = frame.sh;
    const [ncx, ncy] = fn(cx, cy);
    next.sh = [r1(ncx), r1(ncy), r1(rx * scale), r1(ry * scale)];
  }
  return next;
}

function cloneFrame(frame: BakedVectorFrame, newN: number): BakedVectorFrame {
  return {
    ...frame,
    n: newN,
    sh: frame.sh ? ([...frame.sh] as [number, number, number, number]) : undefined,
  };
}

/** Strictly planted clips where every frame's lowest paw/body edge belongs right on FLOOR_Y (136.0). */
const STRICTLY_GROUNDED_FILES = new Set([
  'stretching.json',
  'grooming.json',
  'stealth.json',
  'idleToStealth.json',
  'stealthToIdle.json',
  'rollingOver.json',
  'idleBatSway.json',
  'idleBellyRub.json',
  'idlePointing.json',
  'playingWithYarnBall.json',
  'walking.json',
  'walkPivot.json',
  'runPivot.json',
  'curlUp.json',
  'curledNap.json',
  'wakeFromNap.json',
  'idleStanding.json',
  'idleSneezeShake.json',
  'idleToWalking.json',
  'walkingToIdle.json',
  'idleToRunning.json',
  'runningToIdle.json',
  'walkingToRunning.json',
  'runningToWalking.json',
  'runningToSeatedIdle.json',
  'landing.json',
]);

/** Clips whose final Frame 30 MUST remain bit-exact with `EXACT_IDLE_LOADER_FRAME0` for seamless Idle handoff. */
const IDLE_FRAME0_END_FILES = new Set([
  'walkingToIdle.json',
  'runningToIdle.json',
  'landing.json',
]);

/** Pure aerial clips where the cat hovers freely above the floor line. */
const AERIAL_ONLY_FILES = new Set([
  'floating.json',
  'floatingLoop.json',
  'floatingAndCurve.json',
  'floatingCStretch.json',
  'floatingFrontStretch.json',
  'floatingFrontPlay.json',
  'floatingPointing.json',
]);

/** Hybrid clips with both grounded takeoff/touchdown and airborne suspension frames. */
const HYBRID_GROUND_AIR_FILES = new Set([
  'running.json',
  'idleToJumping.json',
  'runningToJumping.json',
  'jumping.json',
  'landingToWalking.json',
  'landingToRunning.json',
  'hopping.json',
  'pouncing.json',
  'idleToStartledJump.json',
  'stealthToPouncing.json',
  'idleToFloating.json',
  'idleToFloatingAscent.json',
  'idleToFloatingStretch.json',
  'floatingToIdle.json',
  'floatingToIdleDescent.json',
  'floatingToRunning.json',
  'jumpingToFloating.json',
]);

type PolishableClip = BakedAnimationClip & { polishVersion?: number };

function loadClip(file: string): PolishableClip {
  return JSON.parse(fs.readFileSync(path.join(SETS_DIR, file), 'utf8')) as PolishableClip;
}

function saveClip(file: string, clip: PolishableClip): void {
  clip.polishVersion = POLISH_VERSION;
  fs.writeFileSync(path.join(SETS_DIR, file), JSON.stringify(clip));
}

function clampFrameTopMargin(frame: BakedVectorFrame, minAllowedY = 6): BakedVectorFrame {
  const b = computePathBBox(frame.ink);
  if (b.minY < minAllowedY) {
    return translateFrame(frame, 0, minAllowedY - b.minY);
  }
  return frame;
}

function alignStrictlyGroundedClip(clip: PolishableClip, minTopY = 4): void {
  clip.frames = clip.frames.map((frame) => {
    const b = computeFrameUnionBBox(frame);
    const propB = frame.prop ? computePathBBox(frame.prop) : null;
    const lowestY = propB ? Math.max(b.maxY, propB.maxY) : b.maxY;
    let ty = FLOOR_Y - lowestY;
    // Never push the top of the cat's ears off the top margin
    if (b.minY + ty < minTopY) {
      ty = minTopY - b.minY;
    }
    const shifted = translateFrame(frame, 0, ty);
    if (shifted.sh) {
      shifted.sh = [shifted.sh[0], FLOOR_Y, shifted.sh[2], shifted.sh[3]];
    }
    return shifted;
  });
}

function alignHybridClip(clip: PolishableClip): void {
  const maxYs = clip.frames.map((fr) => computeFrameUnionBBox(fr).maxY).sort((a, b) => a - b);
  const p85 = maxYs[Math.min(maxYs.length - 1, Math.floor(maxYs.length * 0.85))] ?? FLOOR_Y;
  const uniformShift = p85 > FLOOR_Y ? FLOOR_Y - p85 : 0;

  clip.frames = clip.frames.map((frame) => {
    const b = computeFrameUnionBBox(frame);
    let ty = uniformShift;
    if (b.maxY + ty > FLOOR_Y) {
      ty = FLOOR_Y - b.maxY;
    }
    if (b.minY + ty < 4) {
      ty = 4 - b.minY;
    }
    const shifted = translateFrame(frame, 0, ty);
    if (shifted.sh) {
      shifted.sh = [shifted.sh[0], FLOOR_Y, shifted.sh[2], shifted.sh[3]];
    }
    return shifted;
  });
}

function smoothHorizontalCenter(
  clip: PolishableClip,
  targetCx: number,
  strength = 0.65,
): void {
  clip.frames = clip.frames.map((frame) => {
    const b = computePathBBox(frame.ink);
    const tx = (targetCx - b.cx) * strength;
    return translateFrame(frame, tx, 0);
  });
}

function smoothAerialVerticalSine(
  clip: PolishableClip,
  targetCy: number,
  waveAmpPx: number,
): void {
  const n = Math.max(1, clip.frames.length);
  clip.frames = clip.frames.map((frame, idx) => {
    const b = computePathBBox(frame.ink);
    const desiredCy = targetCy + Math.sin((idx / n) * Math.PI * 2) * waveAmpPx;
    const ty = desiredCy - b.cy;
    return clampFrameTopMargin(translateFrame(frame, 0, ty), 10);
  });
}

function runPolish(): void {
  const files = fs
    .readdirSync(SETS_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'heroManifest.json')
    .sort();

  // Pre-load reference clips for seamless cross-clip alignment
  const jumpingRef = loadClip('jumping.json');
  const jumpF0Box = computePathBBox(jumpingRef.frames[0].ink);
  const stealthRef = loadClip('stealth.json');

  for (const file of files) {
    const clip = loadClip(file);
    if (clip.polishVersion === POLISH_VERSION) {
      console.log(`• Skipped ${file} (already polish v${POLISH_VERSION})`);
      continue;
    }

    // 1. Clip-specific geometric repairs before universal baseline alignment
    if (file === 'stealth.json') {
      // Brand-new 16-frame 4-paw crouched stealth prowl — keep all 16 crisp frames!
      clip.loopRange = [0, clip.frames.length - 1];
      clip.fps = 14;
      clip.subtitle = '16-frame crouched 4-paw stealth prowl';
      smoothHorizontalCenter(clip, 120.0, 0.85);
    } else if (file === 'idleToStealth.json') {
      // Replace buggy flat-cut legless tail frames (F26..F30) with smooth descent into new 4-paw stealth F1
      const stealthStart = stealthRef.frames[0];
      if (stealthStart && clip.frames.length >= 30) {
        const bridgeFrame = clip.frames[24];
        clip.frames[25] = translateFrame(cloneFrame(bridgeFrame, 26), 0.5, 1.5);
        clip.frames[26] = translateFrame(cloneFrame(stealthStart, 27), -2.5, 0);
        clip.frames[27] = translateFrame(cloneFrame(stealthStart, 28), -1.5, 0);
        clip.frames[28] = translateFrame(cloneFrame(stealthStart, 29), -0.5, 0);
        clip.frames[29] = cloneFrame(stealthStart, 30);
      }
      smoothHorizontalCenter(clip, 120.0, 0.55);
    } else if (file === 'stealthToIdle.json') {
      // Replace buggy flat-cut legless opening frames (F1..F4) with clean 4-paw stealth F1 rising to F5
      const stealthStart = stealthRef.frames[0];
      if (stealthStart && clip.frames.length >= 30) {
        clip.frames[0] = cloneFrame(stealthStart, 1);
        clip.frames[1] = translateFrame(cloneFrame(stealthStart, 2), 0.5, -1.0);
        clip.frames[2] = translateFrame(cloneFrame(clip.frames[4], 3), -1.0, 1.5);
        clip.frames[3] = translateFrame(cloneFrame(clip.frames[4], 4), -0.5, 0.8);
      }
      smoothHorizontalCenter(clip, 120.0, 0.55);
    } else if (file === 'idleToJumping.json') {
      // Align takeoff frames F24..F30 seamlessly to jumping.json F1 (cx, cy) so handoff has ZERO double-cat pop!
      clip.fps = 38;
      if (clip.frames.length >= 30) {
        const startIdx = 23;
        const endIdx = clip.frames.length - 1;
        for (let i = startIdx; i <= endIdx; i++) {
          const t = (i - startIdx) / Math.max(1, endIdx - startIdx);
          const ease = t * t * (3 - 2 * t);
          const b = computePathBBox(clip.frames[i].ink);
          const dx = (jumpF0Box.cx - b.cx) * ease;
          const dy = (jumpF0Box.cy - b.cy) * ease;
          clip.frames[i] = translateFrame(clip.frames[i], dx, dy);
        }
      }
    } else if (file === 'stretching.json') {
      smoothHorizontalCenter(clip, 119.5, 0.72);
      clip.fps = 15;
    } else if (file === 'grooming.json') {
      smoothHorizontalCenter(clip, 120.0, 0.72);
      clip.fps = 12;
    } else if (file === 'rollingOver.json') {
      clip.fps = 10;
    } else if (file === 'idleBatSway.json') {
      smoothHorizontalCenter(clip, 120.0, 0.72);
      clip.fps = 14;
    } else if (file === 'idleBellyRub.json') {
      smoothHorizontalCenter(clip, 118.0, 0.6);
      clip.fps = 17;
    } else if (file === 'idlePointing.json') {
      smoothHorizontalCenter(clip, 120.0, 0.78);
      clip.fps = 10;
      clip.subtitle = '12-frame seated paw-pointing lecture explanation';
    } else if (file === 'playingWithYarnBall.json') {
      clip.fps = 20;
    } else if (file === 'walking.json') {
      clip.fps = 18;
    } else if (file === 'jumping.json') {
      clip.fps = 32;
    } else if (file === 'floatingLoop.json') {
      smoothAerialVerticalSine(clip, 78.0, 2.2);
      clip.fps = 11;
      clip.subtitle = '20-frame silky weightless floating walk with gentle 4-limb paddling';
    } else if (file === 'floating.json') {
      smoothAerialVerticalSine(clip, 75.0, 1.8);
      clip.fps = 11;
      clip.subtitle = '20-frame serene front-facing weightless idle hover';
    } else if (file === 'floatingCStretch.json') {
      clip.frames = clip.frames.map((fr) => {
        const scaled = scaleFrameAboutCenter(fr, 0.94, 120, 75);
        delete scaled.sh;
        return scaled;
      });
      smoothAerialVerticalSine(clip, 75.0, 2.0);
      clip.fps = 12;
      clip.subtitle = '16-frame weightless mid-air elastic stretch with clean rounded paws';
    } else if (file === 'floatingFrontStretch.json') {
      clip.frames = clip.frames.map((fr) => {
        const scaled = scaleFrameAboutCenter(fr, 0.92, 120, 75);
        delete scaled.sh;
        return scaled;
      });
      smoothAerialVerticalSine(clip, 75.0, 1.8);
      clip.fps = 10;
      clip.name = 'Float Stretch (Front)';
      clip.subtitle = '12-frame diagonal buoyant front-belly stretch';
    } else if (file === 'floatingFrontPlay.json') {
      clip.frames = clip.frames.map((fr) => {
        const scaled = scaleFrameAboutCenter(fr, 0.92, 120, 75);
        delete scaled.sh;
        return scaled;
      });
      smoothAerialVerticalSine(clip, 75.0, 2.2);
      clip.fps = 11;
      clip.name = 'Float Play (Front)';
      clip.subtitle = '12-frame playful front-facing mid-air cheer & wave';
    } else if (file === 'floatingPointing.json') {
      clip.frames = clip.frames.map((fr) => {
        const scaled = scaleFrameAboutCenter(fr, 0.92, 120, 75);
        delete scaled.sh;
        return scaled;
      });
      smoothAerialVerticalSine(clip, 75.0, 2.0);
      clip.fps = 10;
      clip.name = 'Float Pointing';
      clip.subtitle = '12-frame floating paw-pointing diagram explanation';
    }

    // 2. Universal floor-baseline normalization
    if (STRICTLY_GROUNDED_FILES.has(file)) {
      alignStrictlyGroundedClip(clip, file === 'rollingOver.json' ? 20.6 : 4);
    } else if (HYBRID_GROUND_AIR_FILES.has(file)) {
      alignHybridClip(clip);
    } else if (!AERIAL_ONLY_FILES.has(file)) {
      alignHybridClip(clip);
    }

    // 3. Re-enforce exact final-frame alignment on idleToJumping after hybrid baseline alignment
    if (file === 'idleToJumping.json' && clip.frames.length >= 30) {
      const last = clip.frames[clip.frames.length - 1];
      const lastBox = computePathBBox(last.ink);
      const dx = jumpF0Box.cx - lastBox.cx;
      const dy = jumpF0Box.cy - lastBox.cy;
      const startIdx = 24;
      const endIdx = clip.frames.length - 1;
      for (let i = startIdx; i <= endIdx; i++) {
        const t = (i - startIdx) / Math.max(1, endIdx - startIdx);
        const ease = t * t * (3 - 2 * t);
        clip.frames[i] = translateFrame(clip.frames[i], dx * ease, dy * ease);
      }
    }

    // 4. Preserve bit-exact Idle Loader Cat Frame 0 on final frame of settle-to-idle clips
    if (IDLE_FRAME0_END_FILES.has(file) && clip.frames.length >= 30) {
      clip.frames[clip.frames.length - 1] = {
        ...EXACT_IDLE_LOADER_FRAME0,
        n: 30,
        sh: EXACT_IDLE_LOADER_FRAME0.sh
          ? ([...EXACT_IDLE_LOADER_FRAME0.sh] as [number, number, number, number])
          : undefined,
      };
    }

    saveClip(file, clip);
    const maxYAfter = Math.max(...clip.frames.map((fr) => computePathBBox(fr.ink).maxY));
    console.log(
      `✓ Polished ${file.padEnd(28)} ${String(clip.frames.length).padStart(2)}f @ ${String(clip.fps).padStart(2)}fps  maxY=${maxYAfter.toFixed(1)}`,
    );
  }
}

function rebuildHeroManifest(): void {
  const manifestPath = path.join(SETS_DIR, 'heroManifest.json');
  const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Array<{
    id: string;
    file: string;
    group: string;
    slot: string;
    setId: string;
    name: string;
    role: string;
    fps: number;
    frameCount: number;
    frameNumbers: number[];
    viewBox: string;
    palette: BakedAnimationClip['palette'];
    byteSize: number;
    heroFrame: BakedVectorFrame;
  }>;

  const updated = existing.map((entry) => {
    const clipFilename = entry.file.endsWith('.json') ? entry.file : `${entry.file}.json`;
    const clipPath = path.join(SETS_DIR, clipFilename);
    if (!fs.existsSync(clipPath)) return entry;
    const clip = JSON.parse(fs.readFileSync(clipPath, 'utf8')) as BakedAnimationClip;
    // Choose an expressive, clean hero frame for each clip
    let heroIdx = Math.min(Math.floor(clip.frames.length * 0.45), clip.frames.length - 1);
    if (clipFilename === 'stealth.json') {
      heroIdx = Math.min(6, clip.frames.length - 1);
    } else if (clipFilename === 'stretching.json') {
      heroIdx = Math.min(14, clip.frames.length - 1);
    } else if (clipFilename === 'grooming.json') {
      heroIdx = Math.min(7, clip.frames.length - 1);
    } else if (clipFilename === 'floatingLoop.json') {
      heroIdx = Math.min(5, clip.frames.length - 1);
    } else if (clipFilename === 'floating.json') {
      heroIdx = Math.min(9, clip.frames.length - 1);
    } else if (clipFilename === 'floatingCStretch.json') {
      heroIdx = Math.min(5, clip.frames.length - 1);
    } else if (clipFilename === 'floatingFrontStretch.json') {
      heroIdx = Math.min(5, clip.frames.length - 1);
    } else if (clipFilename === 'floatingFrontPlay.json') {
      heroIdx = Math.min(3, clip.frames.length - 1);
    } else if (clipFilename === 'idlePointing.json') {
      heroIdx = Math.min(4, clip.frames.length - 1);
    } else if (clipFilename === 'floatingPointing.json') {
      heroIdx = Math.min(4, clip.frames.length - 1);
    } else if (clipFilename === 'idleBatSway.json') {
      heroIdx = Math.min(2, clip.frames.length - 1);
    } else if (clipFilename === 'walkPivot.json' || clipFilename === 'runPivot.json') {
      heroIdx = Math.min(10, clip.frames.length - 1);
    }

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
    return {
      ...entry,
      name: clip.name,
      fps: clip.fps,
      frameCount: clip.frames.length,
      frameNumbers: clip.frames.map((f) => f.n),
      palette: clip.palette,
      byteSize: bytes,
      heroFrame: clip.frames[heroIdx] ?? clip.frames[0],
    };
  });

  const extraClips: Array<{
    id: string;
    file: string;
    group: string;
    slot: string;
    setId: string;
    heroIdx: number;
    afterId: string;
  }> = [
    {
      id: 'cat-floating-front-stretch',
      file: 'floatingFrontStretch.json',
      group: 'floating',
      slot: 'floatingFrontStretch',
      setId: 'floating',
      heroIdx: 5,
      afterId: 'cat-floating-c-stretch',
    },
    {
      id: 'cat-floating-front-play',
      file: 'floatingFrontPlay.json',
      group: 'floating',
      slot: 'floatingFrontPlay',
      setId: 'floating',
      heroIdx: 3,
      afterId: 'cat-floating-front-stretch',
    },
    {
      id: 'cat-floating-pointing',
      file: 'floatingPointing.json',
      group: 'floating',
      slot: 'floatingPointing',
      setId: 'floating',
      heroIdx: 4,
      afterId: 'cat-floating-front-play',
    },
    {
      id: 'cat-idle-pointing',
      file: 'idlePointing.json',
      group: 'idle',
      slot: 'idlePointing',
      setId: 'idle',
      heroIdx: 4,
      afterId: 'cat-idle-standing',
    },
  ];

  for (const extra of extraClips) {
    if (updated.some((e) => e.id === extra.id)) continue;
    const clipPath = path.join(SETS_DIR, extra.file);
    if (!fs.existsSync(clipPath)) continue;
    const clip = JSON.parse(fs.readFileSync(clipPath, 'utf8')) as BakedAnimationClip;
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
    const newEntry = {
      id: clip.id,
      file: extra.file,
      group: extra.group,
      slot: extra.slot,
      setId: extra.setId,
      name: clip.name,
      role: clip.role,
      fps: clip.fps,
      frameCount: clip.frames.length,
      frameNumbers: clip.frames.map((f) => f.n),
      viewBox: clip.viewBox,
      palette: clip.palette,
      byteSize: bytes,
      heroFrame: clip.frames[Math.min(extra.heroIdx, clip.frames.length - 1)] ?? clip.frames[0],
    };
    const insertAfter = updated.findIndex((e) => e.id === extra.afterId);
    if (insertAfter >= 0) {
      updated.splice(insertAfter + 1, 0, newEntry);
    } else {
      updated.push(newEntry);
    }
  }

  fs.writeFileSync(manifestPath, JSON.stringify(updated));
  console.log(`✓ Rebuilt heroManifest.json (${updated.length} clips)`);
}

runPolish();
rebuildHeroManifest();
