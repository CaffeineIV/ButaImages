/**
 * Vector Body-to-Haunch Connection Repair Helpers
 *
 * Repairs underside gaps/disconnections where a cat's torso/belly separates from its
 * hindquarters ("ass") or front chest arch without altering head/ears/props/silky tails:
 *   1. `cozyReading` (Study Book): smoothly bridges the grounded loaf belly across the
 *      bottom cliff (`x ~ 88..150`) into the front arm/chest, strips the stray underside
 *      white slit (`b3`) while keeping open book pages intact, and seals any coat seams.
 *   2. `happyPurr` (Happy Purr & Knead): filters `belly` to keep only the clean upper
 *      chest oval (removing stray lower hip-crease specks & fixing 6px frame-alignment
 *      jitter on F01/F03/F17), bridges the left-haunch-to-front-leg floor notch, and
 *      seals the underbelly chest arch above the kneading paws.
 */

import type { BakedVectorFrame } from '../../src/engine/animationSetBaker';
import {
  clipSelfIntersections,
  normalizeWinding,
  parsePathToRings,
  ringsToSvgPath,
  unionBackPatchIntoFrame,
  type Vec2,
} from './silkyTailEngine';

export interface RingBBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  area: number;
}

export function ringSignedArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function getRingBBox(ring: Vec2[]): RingBBox {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) * 0.5,
    cy: (minY + maxY) * 0.5,
    w: maxX - minX,
    h: maxY - minY,
    area: Math.abs(ringSignedArea(ring)),
  };
}

export function pointInRing(pt: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInRings(pt: Vec2, rings: Vec2[][]): boolean {
  let parity = false;
  for (const r of rings) {
    if (pointInRing(pt, r)) parity = !parity;
  }
  return parity;
}

function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const m = 1 - t;
  return {
    x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
    y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y,
  };
}

/**
 * Builds a closed horizontal bottom-bridge patch (`inkPatch` + inset `coatPatch`)
 * along a cubic Bezier bottom contour `p0 -> p1 -> p2 -> p3`, closing upward to
 * `innerY` buried safely inside the torso coat (`innerY < p0.y, p3.y`).
 */
export function buildBottomBridgePatch(params: {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  innerY: number;
  inkBorder?: number;
  leftInsetX?: number;
  rightInsetX?: number;
  steps?: number;
}): { inkPatch: Vec2[]; coatPatch: Vec2[] } {
  const {
    p0,
    p1,
    p2,
    p3,
    innerY,
    inkBorder = 2.2,
    leftInsetX = 0,
    rightInsetX = 0,
    steps = 28,
  } = params;

  const curvePts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    curvePts.push(evalCubic(p0, p1, p2, p3, i / steps));
  }

  const coatCurvePts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const prev = curvePts[Math.max(0, i - 1)];
    const next = curvePts[Math.min(steps, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.max(1e-5, Math.hypot(tx, ty));
    // Pick unit normal pointing UPWARD (toward `innerY`)
    let nx = -ty / len;
    let ny = tx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const endInsetX = i === 0 ? leftInsetX : i === steps ? -rightInsetX : 0;
    coatCurvePts.push({
      x: curvePts[i].x + nx * inkBorder + endInsetX,
      y: curvePts[i].y + ny * inkBorder,
    });
  }

  const inkPatch = normalizeWinding(
    clipSelfIntersections([
      ...curvePts,
      { x: p3.x, y: innerY },
      { x: p0.x, y: innerY },
    ]),
    true,
  );

  const coatPatch = normalizeWinding(
    clipSelfIntersections([
      ...coatCurvePts,
      { x: p3.x - rightInsetX, y: innerY + 0.8 },
      { x: p0.x + leftInsetX, y: innerY + 0.8 },
    ]),
    true,
  );

  return { inkPatch, coatPatch };
}

/**
 * Computes the lower-envelope Y of `frame.ink` at coordinate `x` (maximum Y where `ink` is filled),
 * or `null` if `ink` does not cover `x` in `[yMin, yMax]`.
 */
export function sampleInkBottomY(
  inkRings: Vec2[][],
  x: number,
  yMin = 60,
  yMax = 140,
  step = 0.5,
): number | null {
  for (let y = yMax; y >= yMin; y -= step) {
    if (pointInRings({ x, y }, inkRings)) {
      return y;
    }
  }
  return null;
}

/**
 * Repairs a single `cozyReading` (Study Book) frame so the hindquarters ("ass"), lower
 * belly, chest, and front arm form one continuous grounded curve with no bottom notch or
 * stray underside white slit, while preserving the open book pages and terracotta cover.
 */
export function repairCozyReadingFrame(frame: BakedVectorFrame): BakedVectorFrame {
  // 1. Keep white open book pages (`x >= 132` or `y < 116`) and remove the stray
  //    horizontal underside white belly slit (`maxX < 132 && minY >= 115`).
  const bellyRings = parsePathToRings(frame.belly, 5).filter((r) => {
    const bb = getRingBBox(r);
    const isStrayBellySlit = bb.maxX < 132 && bb.minY >= 115;
    return !isStrayBellySlit;
  });

  const cleaned: BakedVectorFrame = {
    ...frame,
    belly: bellyRings.length > 0 ? ringsToSvgPath(bellyRings, 0.2) : undefined,
  };

  // 2. Determine where the front arm bottom rests right where it meets the book cover (`x = 151.5`)
  const inkRings = parsePathToRings(cleaned.ink, 5);
  const armJoinY = sampleInkBottomY(inkRings, 151.5, 110, 136) ?? 131.0;
  const clampedArmY = Math.max(129.8, Math.min(132.2, armJoinY + 0.3));

  // 3. Bridge continuously from grounded rear haunch (`x=86, y=135.8`) along the floor
  //    smoothly & monotonically up into the front arm/chest (`x=151.5, y=clampedArmY`).
  const underbodyPatch = buildBottomBridgePatch({
    p0: { x: 86, y: 135.8 },
    p1: { x: 114, y: 135.8 },
    p2: { x: 134, y: 135.0 },
    p3: { x: 151.5, y: clampedArmY },
    innerY: 106,
    inkBorder: 2.2,
    leftInsetX: 0,
    rightInsetX: 1.0,
    steps: 30,
  });

  return unionBackPatchIntoFrame(cleaned, underbodyPatch);
}

/**
 * Filters raw or baked `happyPurr` `belly` rings so ONLY the true upper chest oval
 * survives (removing any stray white paper specks trapped in the lower hip crease).
 */
export function filterHappyPurrBellyPath(bellyPath: string | undefined): string | undefined {
  const rings = parsePathToRings(bellyPath, 5);
  if (rings.length === 0) return undefined;

  const upper = rings.filter((r) => {
    const bb = getRingBBox(r);
    return bb.minY < 90 && bb.maxY <= 114;
  });
  const chosen = upper.length > 0 ? upper : [rings.reduce((a, b) => (getRingBBox(a).area >= getRingBBox(b).area ? a : b))];

  // Gently tuck any vertex dipping below y = 107.2 so a thick chest bridge always sits below the white oval
  const tucked = chosen.map((r) =>
    r.map((p) => (p.y > 107.2 ? { x: p.x, y: 107.2 } : p)),
  );
  return ringsToSvgPath(tucked, 0.22);
}

/**
 * Repairs a single `happyPurr` (Happy Purr & Knead) frame so:
 *   1. Stray lower hip-crease white blobs are removed & chest oval sits cleanly above `y <= 107.2`.
 *   2. The left haunch ("ass") connects solidly along the floor into the left-front leg
 *      (`x = 98..123`) with zero inverted-U cutout.
 *   3. A plush underbelly/chest arch (`x = 121..143`, peaking cleanly around `y = 120.5`)
 *      bridges the left torso and right shoulder/arm above the alternating kneading paws.
 */
export function repairHappyPurrFrame(frame: BakedVectorFrame): BakedVectorFrame {
  const cleanedBelly = filterHappyPurrBellyPath(frame.belly);
  let cur: BakedVectorFrame = {
    ...frame,
    belly: cleanedBelly,
  };

  // Seal the left-haunch-to-left-front-leg bottom notch (`x = 98..123`)
  const haunchToLegPatch = buildBottomBridgePatch({
    p0: { x: 98, y: 134.8 },
    p1: { x: 106, y: 135.8 },
    p2: { x: 115, y: 135.8 },
    p3: { x: 123, y: 135.4 },
    innerY: 112,
    inkBorder: 2.1,
    leftInsetX: 0,
    rightInsetX: 0,
    steps: 24,
  });
  cur = unionBackPatchIntoFrame(cur, haunchToLegPatch);

  // Seal the chest/underbelly arch between the two kneading front legs (`x = 121..143`)
  const chestArchPatch = buildBottomBridgePatch({
    p0: { x: 121, y: 124.5 },
    p1: { x: 126.5, y: 120.2 },
    p2: { x: 137.5, y: 120.2 },
    p3: { x: 143, y: 124.5 },
    innerY: 98,
    inkBorder: 2.1,
    leftInsetX: 0,
    rightInsetX: 0,
    steps: 24,
  });
  cur = unionBackPatchIntoFrame(cur, chestArchPatch);

  return cur;
}
