/**
 * Deterministic SVG Vector Frame Repair Pipeline for Eyeless Cat Mascot Clips
 *
 * Repairs all 11 defective baked vector clips identified in the 45-clip audit:
 *  1. grooming.json            — Upscale shrunk rows 2 & 3 (F11..F30) to match row 1
 *  2. idleBatSway.json         — Upscale shrunk rows 2 & 3 (F11..F30) to match row 1
 *  3. idleSneezeShake.json     — Upscale shrunk rows 2 & 3 (F11..F30) to match row 1
 *  4. stretching.json          — Upscale shrunk rows 2 & 3 (F11..F30) to match row 1
 *  5. pouncing.json            — Mirror left-facing F04..F10, upscale shrunk F11..F20, recenter shifted F23
 *  6. rollingOver.json         — Strip stray baked top-edge numbers (F17..F20), replace chopped slivers, upscale rows 2 & 3
 *  7. stealth.json             — Upscale shrunk rows 2 & 3, bridge flat slivers F11..F12, set clean stalking loopRange [13, 27]
 *  8. floating.json            — Drop edge-sliced cols 1 & 6, keep 20 intact front-hover frames, center & pad top margin
 *  9. idleToStartledJump.json  — Mirror left-facing F04..F30 around x=120 to align seamlessly with F01..F03
 * 10. idleBellyRub.json        — Recenter horizontally shifted frames F04, F24, F27
 * 11. idleToStealth.json       — Shift border-touching F30 right by +6px
 *
 * Also rebuilds src/data/mascotSets/heroManifest.json so all library thumbnails & metadata stay in sync.
 * Idempotent: tracks `repairedVersion` on each clip so repeated runs never double-transform.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { BakedAnimationClip, BakedVectorFrame } from '../src/engine/animationSetBaker';

const SETS_DIR = path.resolve('src/data/mascotSets');
const REPAIR_VERSION = 1;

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

/**
 * Splits a multi-subpath SVG path string (each starting with `M`) and strips
 * disconnected tiny artifact subpaths sitting near the top edge (e.g., baked
 * sprite-sheet numbers "0", "80", "90").
 */
function stripTopEdgeArtifacts(d: string | undefined, maxYCutoff = 48): string | undefined {
  if (!d) return d;
  const subpaths = d
    .trim()
    .split(/(?=[M])/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (subpaths.length <= 1) return d;

  const stats = subpaths.map((sp) => {
    const b = computePathBBox(sp);
    return { sp, b, area: Math.max(1, b.w * b.h) };
  });
  const maxArea = Math.max(...stats.map((s) => s.area));
  const kept = stats.filter((s) => {
    const isTopStray = s.b.maxY < maxYCutoff && s.area < maxArea * 0.35;
    return !isTopStray;
  });
  if (kept.length === 0) return d;
  return kept.map((k) => k.sp).join(' ');
}

/**
 * Applies an affine coordinate transform to every (x, y) pair in an absolute
 * M/L/Q/C/Z SVG path string.
 */
function transformPath(
  d: string | undefined,
  fn: (x: number, y: number) => [number, number],
): string | undefined {
  if (!d) return d;
  // Tokenize commands and numbers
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
    // All baked paths use M, L, Q, C, Z (even number of coordinate pairs).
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
  // Format compactly matching baker style (no space after command letters)
  return out
    .join(' ')
    .replace(/([MLQCZ])\s+/g, '$1')
    .replace(/\s+Z/g, 'Z')
    .replace(/\s+M/g, ' M');
}

function transformFrame(
  frame: BakedVectorFrame,
  fn: (x: number, y: number) => [number, number],
  scaleX = 1,
  scaleY = 1,
): BakedVectorFrame {
  const next: BakedVectorFrame = {
    ...frame,
    ink: transformPath(frame.ink, fn) ?? frame.ink,
    coat: transformPath(frame.coat, fn) ?? frame.coat,
  };
  if (frame.belly) next.belly = transformPath(frame.belly, fn);
  if (frame.ear) next.ear = transformPath(frame.ear, fn);
  if (frame.sh) {
    const [cx, cy, rx, ry] = frame.sh;
    const [ncx, ncy] = fn(cx, cy);
    next.sh = [
      r1(Math.max(20, Math.min(220, ncx))),
      r1(Math.max(118, Math.min(146, ncy))),
      r1(Math.min(95, Math.abs(rx * scaleX))),
      r1(Math.min(12, Math.abs(ry * scaleY))),
    ];
  }
  return next;
}

function scaleFrameAround(
  frame: BakedVectorFrame,
  scale: number,
  pivotX: number,
  pivotY: number,
  tx = 0,
  ty = 0,
): BakedVectorFrame {
  const b = computePathBBox(frame.ink);
  // Clamp scale so frame stays comfortably inside 240x150 viewBox (x in [6..234], y in [8..146])
  let s = scale;
  const projMinX = pivotX + (b.minX - pivotX) * s + tx;
  const projMaxX = pivotX + (b.maxX - pivotX) * s + tx;
  const projMinY = pivotY + (b.minY - pivotY) * s + ty;
  const projMaxY = pivotY + (b.maxY - pivotY) * s + ty;

  let adjTx = tx;
  let adjTy = ty;
  const projW = projMaxX - projMinX;
  const projH = projMaxY - projMinY;
  if (projW > 218) {
    s *= 218 / projW;
  }
  if (projH > 132) {
    s *= 132 / projH;
  }
  const fMinX = pivotX + (b.minX - pivotX) * s + adjTx;
  const fMaxX = pivotX + (b.maxX - pivotX) * s + adjTx;
  const fMinY = pivotY + (b.minY - pivotY) * s + adjTy;
  const fMaxY = pivotY + (b.maxY - pivotY) * s + adjTy;

  if (fMinX < 6) adjTx += 6 - fMinX;
  if (fMaxX > 234) adjTx -= fMaxX - 234;
  if (fMinY < 8) adjTy += 8 - fMinY;
  if (fMaxY > 145) adjTy -= fMaxY - 145;

  return transformFrame(
    frame,
    (x, y) => [pivotX + (x - pivotX) * s + adjTx, pivotY + (y - pivotY) * s + adjTy],
    s,
    s,
  );
}

function mirrorFrameX(frame: BakedVectorFrame, centerX = 120): BakedVectorFrame {
  const mirrored = transformFrame(frame, (x, y) => [2 * centerX - x, y], 1, 1);
  return {
    ...mirrored,
    mirrored: !frame.mirrored,
  };
}

function translateFrame(frame: BakedVectorFrame, tx: number, ty = 0): BakedVectorFrame {
  return transformFrame(frame, (x, y) => [x + tx, y + ty], 1, 1);
}

function cloneFrame(frame: BakedVectorFrame, newN: number): BakedVectorFrame {
  return {
    ...frame,
    n: newN,
    sh: frame.sh ? [...frame.sh] : undefined,
  };
}

function computeClipByteSize(clip: BakedAnimationClip): number {
  return Buffer.byteLength(JSON.stringify(clip), 'utf8');
}

function upscaleShrunkRows(
  clip: BakedAnimationClip,
  row2Scale: number,
  row3Scale: number,
  floorY = 142.5,
): void {
  clip.frames = clip.frames.map((frame, idx) => {
    if (idx < 10) return frame;
    const b = computePathBBox(frame.ink);
    const scale = idx < 20 ? row2Scale : row3Scale;
    const pivotY = Math.max(b.maxY, floorY);
    return scaleFrameAround(frame, scale, b.cx, pivotY);
  });
}

type ClipWithMeta = BakedAnimationClip & { repairedVersion?: number };

function loadClip(file: string): ClipWithMeta {
  return JSON.parse(fs.readFileSync(path.join(SETS_DIR, file), 'utf8')) as ClipWithMeta;
}

function saveClip(file: string, clip: ClipWithMeta): void {
  clip.repairedVersion = REPAIR_VERSION;
  fs.writeFileSync(path.join(SETS_DIR, file), JSON.stringify(clip), 'utf8');
}

function repairAll(): void {
  // 1. grooming.json — upscale rows 2 & 3 to match row 1
  {
    const file = 'grooming.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      const r1H =
        clip.frames.slice(0, 10).reduce((s, f) => s + computePathBBox(f.ink).h, 0) / 10;
      const r2H =
        clip.frames.slice(10, 20).reduce((s, f) => s + computePathBBox(f.ink).h, 0) / 10;
      const r3H =
        clip.frames.slice(20, 30).reduce((s, f) => s + computePathBBox(f.ink).h, 0) / 10;
      const s2 = Math.min(1.48, Math.max(1.25, r1H / r2H));
      const s3 = Math.min(1.48, Math.max(1.25, r1H / r3H));
      upscaleShrunkRows(clip, s2, s3, 142.5);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: upscaled R2 by ${s2.toFixed(2)}x, R3 by ${s3.toFixed(2)}x`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 2. idleBatSway.json — upscale rows 2 & 3 to match row 1
  {
    const file = 'idleBatSway.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      upscaleShrunkRows(clip, 1.38, 1.38, 142.5);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: upscaled R2 & R3 by 1.38x`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 3. idleSneezeShake.json — upscale rows 2 & 3 to match row 1
  {
    const file = 'idleSneezeShake.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      upscaleShrunkRows(clip, 1.35, 1.35, 143.0);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: upscaled R2 & R3 by 1.35x`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 4. stretching.json — upscale rows 2 & 3 to match row 1
  {
    const file = 'stretching.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      upscaleShrunkRows(clip, 1.33, 1.40, 142.0);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: upscaled R2 by 1.33x, R3 by 1.40x`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 5. pouncing.json — mirror F04..F10, upscale F11..F20, recenter F23
  {
    const file = 'pouncing.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      clip.frames = clip.frames.map((frame, idx) => {
        // F04..F10 (indices 3..9) faced left in source sheet
        if (idx >= 3 && idx <= 9) {
          return mirrorFrameX(frame, 120);
        }
        // F11..F20 (indices 10..19) shrunk to ~65% scale
        if (idx >= 10 && idx <= 19) {
          const b = computePathBBox(frame.ink);
          if (idx <= 14) {
            // Crouched takeoff — anchor to floor line
            return scaleFrameAround(frame, 1.48, b.cx, b.maxY, 0, 2);
          }
          // Airborne leap F16..F20 — anchor around leap center so F20 seamlessly meets F21 (y=[56..126])
          return scaleFrameAround(frame, 1.50, b.cx, 114, 0, 6);
        }
        // F23 (index 22) shifted left (cx=83.5 vs neighbors 120.6)
        if (idx === 22) {
          return translateFrame(frame, 36, 0);
        }
        return frame;
      });
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: mirrored F04..F10, upscaled F11..F20, recentered F23`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 6. rollingOver.json — strip stray top numbers (F17..F20), replace chopped slivers, upscale R2 & R3
  {
    const file = 'rollingOver.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      // Pass 1: Strip top-edge stray numbers from F17..F20 (indices 16..19)
      for (let idx = 16; idx <= 19; idx++) {
        const f = clip.frames[idx];
        f.ink = stripTopEdgeArtifacts(f.ink, 52) ?? f.ink;
        f.coat = stripTopEdgeArtifacts(f.coat, 52) ?? f.coat;
        if (f.belly) f.belly = stripTopEdgeArtifacts(f.belly, 52);
        if (f.ear) f.ear = stripTopEdgeArtifacts(f.ear, 52);
      }

      // Pass 2: Upscale shrunk R2 (F11..F18) and R3 (F21..F30) around floor line
      clip.frames = clip.frames.map((frame, idx) => {
        if (idx >= 10 && idx <= 17) {
          const b = computePathBBox(frame.ink);
          // F11, F12, F16 are wider (~115px), F13..F15, F17, F18 narrower (~80..95px)
          const s = b.w > 105 ? 1.32 : 1.50;
          return scaleFrameAround(frame, s, 120, Math.max(b.maxY, 141.5));
        }
        if (idx >= 20 && idx <= 29) {
          const b = computePathBBox(frame.ink);
          return scaleFrameAround(frame, 1.68, 120, Math.max(b.maxY, 141.0));
        }
        return frame;
      });

      // Pass 3: Check F19 & F20 (indices 18..19) — if chopped sliver (< 32px tall), bridge cleanly from F18 & F21
      const b19 = computePathBBox(clip.frames[18].ink);
      const b20 = computePathBBox(clip.frames[19].ink);
      if (b19.h < 35) {
        clip.frames[18] = translateFrame(cloneFrame(clip.frames[17], 19), -3, 1);
      } else {
        clip.frames[18] = scaleFrameAround(clip.frames[18], 1.55, 120, Math.max(b19.maxY, 141.5));
      }
      if (b20.h < 35) {
        clip.frames[19] = translateFrame(cloneFrame(clip.frames[20], 20), 3, 1);
      } else {
        clip.frames[19] = scaleFrameAround(clip.frames[19], 1.55, 120, Math.max(b20.maxY, 141.5));
      }

      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: stripped top numbers, bridged slivers, upscaled R2 & R3`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 7. stealth.json — upscale R2 & R3, bridge flat slivers F11..F12, set clean stalking loopRange [13, 27]
  {
    const file = 'stealth.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      clip.frames = clip.frames.map((frame, idx) => {
        if (idx >= 12 && idx <= 19) {
          const b = computePathBBox(frame.ink);
          return scaleFrameAround(frame, 1.38, 120, Math.max(b.maxY, 140.0));
        }
        if (idx >= 20 && idx <= 27) {
          const b = computePathBBox(frame.ink);
          return scaleFrameAround(frame, 1.38, 120, Math.max(b.maxY, 142.0));
        }
        if (idx >= 28 && idx <= 29) {
          const b = computePathBBox(frame.ink);
          return scaleFrameAround(frame, 1.58, 120, Math.max(b.maxY, 139.0));
        }
        return frame;
      });
      // Replace ultra-flat slivers F11 & F12 (indices 10 & 11) with clean bridges
      clip.frames[10] = translateFrame(cloneFrame(clip.frames[9], 11), 2, 0);
      clip.frames[11] = translateFrame(cloneFrame(clip.frames[12], 12), -2, 0);
      // Loop cleanly over the rhythmic crouched stalking stride (F14..F28, 0-based 13..27)
      clip.loopRange = [13, 27];
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: bridged F11..F12, upscaled R2 & R3, set loopRange=[13,27]`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 8. floating.json — drop edge-sliced columns 1 & 6, keep 20 intact frames, center & pad top
  {
    const file = 'floating.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      const intact = clip.frames.filter((_, idx) => idx % 6 !== 0 && idx % 6 !== 5);
      clip.frames = intact.map((frame, newIdx) => {
        const b = computePathBBox(frame.ink);
        const tx = 120 - b.cx;
        const ty = b.minY < 13 ? 13 - b.minY : 0;
        const centered = translateFrame({ ...frame, n: newIdx + 1 }, tx, ty);
        return centered;
      });
      clip.subtitle = `${clip.frames.length}-frame weightless front-facing hover cycle`;
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: kept ${clip.frames.length} intact centered frames (removed edge-sliced cols 1 & 6)`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 9. idleToStartledJump.json — mirror left-facing F04..F30 around x=120
  {
    const file = 'idleToStartledJump.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      clip.frames = clip.frames.map((frame, idx) => {
        if (idx >= 3) {
          return mirrorFrameX(frame, 120);
        }
        return frame;
      });
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: mirrored F04..F30 horizontally to face right consistently`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 10. idleBellyRub.json — recenter shifted F04, F24, F27
  {
    const file = 'idleBellyRub.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      clip.frames[3] = translateFrame(clip.frames[3], -26, 0);
      clip.frames[23] = translateFrame(clip.frames[23], -26, 0);
      clip.frames[26] = translateFrame(clip.frames[26], -32, 0);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: recentered F04 (-26px), F24 (-26px), F27 (-32px)`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }

  // 11. idleToStealth.json — shift border-touching F30 right by +6px
  {
    const file = 'idleToStealth.json';
    const clip = loadClip(file);
    if (clip.repairedVersion !== REPAIR_VERSION) {
      clip.frames[29] = translateFrame(clip.frames[29], 6, 0);
      saveClip(file, clip);
      console.log(`✓ Repaired ${file}: shifted F30 right by +6px`);
    } else {
      console.log(`• Skipped ${file} (already v${REPAIR_VERSION})`);
    }
  }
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
            : clip.id === 'cat-rolling-over' || clip.id === 'cat-idle-belly-rub'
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
      byteSize: computeClipByteSize(clip),
      heroFrame: clip.frames[heroIdx] ?? clip.frames[0],
    };
  });

  fs.writeFileSync(manifestPath, JSON.stringify(updated), 'utf8');
  console.log(
    `✓ Rebuilt heroManifest.json: ${updated.length} clips (${(fs.statSync(manifestPath).size / 1024).toFixed(1)} KB)`,
  );
}

function runPostRepairAudit(): void {
  console.log('\n--- Post-Repair Quantitative Integrity Audit (All 45 Clips) ---');
  const files = fs
    .readdirSync(SETS_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'heroManifest.json')
    .sort();

  let warnings = 0;
  for (const file of files) {
    const clip = loadClip(file);
    const bboxes = clip.frames.map((f) => computePathBBox(f.ink));
    const widths = bboxes.map((b) => b.w);
    const heights = bboxes.map((b) => b.h);
    const maxW = Math.max(...widths);
    const minH = Math.min(...heights);
    const minX = Math.min(...bboxes.map((b) => b.minX));
    const maxX = Math.max(...bboxes.map((b) => b.maxX));
    const minY = Math.min(...bboxes.map((b) => b.minY));

    const issues: string[] = [];
    if (maxW > 225) issues.push(`wrapped(maxW=${maxW.toFixed(1)})`);
    if (minH < 24) issues.push(`thin(minH=${minH.toFixed(1)})`);
    if (minX < 2 || maxX > 238) issues.push(`edgeX([${minX.toFixed(1)},${maxX.toFixed(1)}])`);
    if (minY < 4) issues.push(`topArtifact(minY=${minY.toFixed(1)})`);

    if (issues.length > 0) {
      warnings++;
      console.log(`  ⚠ ${file.padEnd(32)}: ${issues.join(', ')}`);
    }
  }
  console.log(
    warnings === 0
      ? `✓ ALL ${files.length} CLIPS PASSED WITH ZERO GEOMETRY ANOMALIES!`
      : `Finished audit with ${warnings} minor warnings across ${files.length} clips.`,
  );
}

repairAll();
rebuildHeroManifest();
runPostRepairAudit();
