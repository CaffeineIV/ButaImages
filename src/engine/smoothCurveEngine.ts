/**
 * Smooth Cubic Bezier Curve Fitter, 60fps Vertex-Aligned Sub-Frame Interpolator,
 * Two-Tone Rim Highlight Lock, and Anticipation/Settling Micro-Bridge Engine.
 *
 * Pure TypeScript (zero DOM/Node dependencies) so it can be shared identically across
 * offline sprite-sheet baking scripts, runtime playback controllers, and node:test suites.
 */

import type { BakedVectorFrame } from './animationSetBaker';

export interface CurveVec2 {
  x: number;
  y: number;
}

export interface RingMetrics {
  signedArea: number;
  absArea: number;
  perimeter: number;
  cx: number;
  cy: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function fmt(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (Object.is(r, -0) || r === 0) return '0';
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

// ---------------------------------------------------------------------------
// 1. SVG Path <-> Ring Polygon Parser (supports M/L/H/V/C/Q/Z abs & rel)
// ---------------------------------------------------------------------------

export function dedupeCurveRing(pts: CurveVec2[], eps = 0.08): CurveVec2[] {
  if (pts.length <= 1) return pts.slice();
  const out: CurveVec2[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push({ x: p.x, y: p.y });
    }
  }
  while (
    out.length > 2 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= eps
  ) {
    out.pop();
  }
  return out;
}

export function parseSvgPathToRings(d: string | undefined, curveSamples = 6): CurveVec2[][] {
  if (!d || !d.trim()) return [];
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const rings: CurveVec2[][] = [];
  let cur: CurveVec2[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;

  const nextNum = (): number => parseFloat(tokens[i++] ?? '0');

  const flush = () => {
    const clean = dedupeCurveRing(cur, 0.06);
    if (clean.length >= 3) rings.push(clean);
    cur = [];
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        flush();
        x = sx;
        y = sy;
      }
      continue;
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        flush();
        const nx = nextNum();
        const ny = nextNum();
        x = cmd === 'm' ? x + nx : nx;
        y = cmd === 'm' ? y + ny : ny;
        sx = x;
        sy = y;
        cur.push({ x, y });
        cmd = cmd === 'm' ? 'l' : 'L';
        break;
      }
      case 'L':
      case 'l': {
        const nx = nextNum();
        const ny = nextNum();
        x = cmd === 'l' ? x + nx : nx;
        y = cmd === 'l' ? y + ny : ny;
        cur.push({ x, y });
        break;
      }
      case 'H':
      case 'h': {
        const nx = nextNum();
        x = cmd === 'h' ? x + nx : nx;
        cur.push({ x, y });
        break;
      }
      case 'V':
      case 'v': {
        const ny = nextNum();
        y = cmd === 'v' ? y + ny : ny;
        cur.push({ x, y });
        break;
      }
      case 'C':
      case 'c': {
        const rel = cmd === 'c';
        const x1 = nextNum() + (rel ? x : 0);
        const y1 = nextNum() + (rel ? y : 0);
        const x2 = nextNum() + (rel ? x : 0);
        const y2 = nextNum() + (rel ? y : 0);
        const x3 = nextNum() + (rel ? x : 0);
        const y3 = nextNum() + (rel ? y : 0);
        const x0 = x;
        const y0 = y;
        const steps = Math.max(2, curveSamples);
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const mt = 1 - t;
          cur.push({
            x: mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            y: mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          });
        }
        x = x3;
        y = y3;
        break;
      }
      case 'Q':
      case 'q': {
        const rel = cmd === 'q';
        const x1 = nextNum() + (rel ? x : 0);
        const y1 = nextNum() + (rel ? y : 0);
        const x2 = nextNum() + (rel ? x : 0);
        const y2 = nextNum() + (rel ? y : 0);
        const x0 = x;
        const y0 = y;
        const steps = Math.max(2, curveSamples);
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const mt = 1 - t;
          cur.push({
            x: mt * mt * x0 + 2 * mt * t * x1 + t * t * x2,
            y: mt * mt * y0 + 2 * mt * t * y1 + t * t * y2,
          });
        }
        x = x2;
        y = y2;
        break;
      }
      default:
        i++;
        break;
    }
  }
  flush();
  return rings;
}

export function computeRingMetrics(ring: CurveVec2[]): RingMetrics {
  const n = ring.length;
  if (n === 0) {
    return { signedArea: 0, absArea: 0, perimeter: 0, cx: 0, cy: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  let signed2 = 0;
  let cxAcc = 0;
  let cyAcc = 0;
  let perimeter = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    signed2 += cross;
    cxAcc += (a.x + b.x) * cross;
    cyAcc += (a.y + b.y) * cross;
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
  }

  const signedArea = signed2 * 0.5;
  const absArea = Math.abs(signedArea);
  const cx = Math.abs(signed2) > 1e-6 ? cxAcc / (3 * signed2) : (minX + maxX) * 0.5;
  const cy = Math.abs(signed2) > 1e-6 ? cyAcc / (3 * signed2) : (minY + maxY) * 0.5;
  return { signedArea, absArea, perimeter, cx, cy, minX, minY, maxX, maxY };
}

// ---------------------------------------------------------------------------
// 2. Corner-Preserving C1 Cubic Bezier Fitter (M... C... Z)
// ---------------------------------------------------------------------------

function simplifyClosedRing(ring: CurveVec2[], tol = 0.24): CurveVec2[] {
  const clean = dedupeCurveRing(ring, 0.08);
  if (clean.length <= 6 || tol <= 0) return clean;

  const distToSeg = (p: CurveVec2, a: CurveVec2, b: CurveVec2): number => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };

  const rdp = (pts: CurveVec2[]): CurveVec2[] => {
    if (pts.length <= 2) return pts;
    let maxD = 0;
    let idx = 0;
    const a = pts[0];
    const b = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = distToSeg(pts[i], a, b);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol) {
      const left = rdp(pts.slice(0, idx + 1));
      const right = rdp(pts.slice(idx));
      return [...left.slice(0, -1), ...right];
    }
    return [a, b];
  };

  const mid = Math.floor(clean.length / 2);
  const p1 = rdp(clean.slice(0, mid + 1));
  const p2 = rdp([...clean.slice(mid), clean[0]]);
  return dedupeCurveRing([...p1.slice(0, -1), ...p2.slice(0, -1)], 0.08);
}

/**
 * Fits a closed polygon ring into a compact, liquid-smooth Cubic Bezier SVG path (`M...C...Z`)
 * while preserving sharp anatomical corners (ear tips, paw clefts) above `cornerAngleDeg`.
 */
export function ringToSmoothCubicSvgPath(
  ring: CurveVec2[],
  options?: {
    simplifyTol?: number;
    cornerAngleDeg?: number;
    tension?: number;
  },
): string {
  const simplifyTol = options?.simplifyTol ?? 0.24;
  const cornerAngleDeg = options?.cornerAngleDeg ?? 38;
  const tension = options?.tension ?? 0.26;

  const pts = simplifyClosedRing(ring, simplifyTol);
  const n = pts.length;
  if (n < 3) return '';

  const cosCorner = Math.cos(((180 - cornerAngleDeg) * Math.PI) / 180);
  const isCorner: boolean[] = new Array(n).fill(false);

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    // Turning angle > cornerAngleDeg => interior angle < (180 - cornerAngleDeg) => dot > cos(180 - cornerAngleDeg)
    if (dot > cosCorner) {
      isCorner[i] = true;
    }
  }

  // Precompute tangent vectors for smooth (non-corner) vertices
  const tangents: CurveVec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-5) {
      tangents[i] = { x: 0, y: 0 };
    } else {
      tangents[i] = { x: dx / len, y: dy / len };
    }
  }

  const parts: string[] = [`M${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1e-4) continue;

    // Handle lengths clamped strictly <= 0.38 * segLen so curves never bulge or self-intersect
    const hLen = Math.min(segLen * tension, segLen * 0.38);

    let c1x: number;
    let c1y: number;
    if (isCorner[i]) {
      // Pull handle straight along segment from sharp corner to preserve crisp tip
      c1x = p0.x + dx * 0.22;
      c1y = p0.y + dy * 0.22;
    } else {
      const t0 = tangents[i];
      c1x = p0.x + t0.x * hLen;
      c1y = p0.y + t0.y * hLen;
    }

    let c2x: number;
    let c2y: number;
    const nextIdx = (i + 1) % n;
    if (isCorner[nextIdx]) {
      c2x = p1.x - dx * 0.22;
      c2y = p1.y - dy * 0.22;
    } else {
      const t1 = tangents[nextIdx];
      c2x = p1.x - t1.x * hLen;
      c2y = p1.y - t1.y * hLen;
    }

    parts.push(
      `C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p1.x)} ${fmt(p1.y)}`,
    );
  }
  return parts.join(' ') + 'Z';
}

export function ringsToSmoothCubicSvgPath(
  rings: CurveVec2[][],
  options?: {
    simplifyTol?: number;
    cornerAngleDeg?: number;
    tension?: number;
  },
): string {
  return rings
    .map((ring) => ringToSmoothCubicSvgPath(ring, options))
    .filter(Boolean)
    .join(' ');
}

// ---------------------------------------------------------------------------
// 3. Vertex-Aligned Arc-Length 60fps Sub-Frame Interpolator
// ---------------------------------------------------------------------------

/** Resamples a closed ring to exactly `count` vertices spaced uniformly by arc length. */
export function resampleClosedRingUniform(ring: CurveVec2[], count: number): CurveVec2[] {
  const clean = dedupeCurveRing(ring, 0.04);
  const n = clean.length;
  if (n === 0 || count <= 0) return [];
  if (n === 1) return Array.from({ length: count }, () => ({ ...clean[0] }));

  const cum: number[] = new Array(n + 1);
  cum[0] = 0;
  for (let i = 0; i < n; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const totalLen = cum[n];
  if (totalLen < 1e-6) {
    return Array.from({ length: count }, () => ({ ...clean[0] }));
  }

  const out: CurveVec2[] = new Array(count);
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * totalLen;
    while (seg < n - 1 && cum[seg + 1] < target) seg++;
    const segLen = Math.max(1e-8, cum[seg + 1] - cum[seg]);
    const t = clamp((target - cum[seg]) / segLen, 0, 1);
    const a = clean[seg];
    const b = clean[(seg + 1) % n];
    out[k] = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    };
  }
  return out;
}

/** Ensures clockwise winding in SVG coordinates (`signedArea >= 0`) and aligns `b` cyclically to `a`. */
export function alignRingPair(aRaw: CurveVec2[], bRaw: CurveVec2[], sampleCount?: number): [CurveVec2[], CurveVec2[]] {
  const mA = computeRingMetrics(aRaw);
  const mB = computeRingMetrics(bRaw);
  const aOrdered = mA.signedArea < 0 ? [...aRaw].reverse() : aRaw;
  const bOrdered = mB.signedArea < 0 ? [...bRaw].reverse() : bRaw;

  const avgPerim = (mA.perimeter + mB.perimeter) * 0.5;
  const K = sampleCount ?? clamp(Math.round(avgPerim / 4.2), 28, 72);

  const a = resampleClosedRingUniform(aOrdered, K);
  const b = resampleClosedRingUniform(bOrdered, K);

  // Find cyclic shift minimizing sum of squared Euclidean vertex distances (prevents contour twist!)
  let bestShift = 0;
  let bestDistSq = Infinity;
  for (let shift = 0; shift < K; shift++) {
    let acc = 0;
    for (let i = 0; i < K; i++) {
      const pa = a[i];
      const pb = b[(i + shift) % K];
      const dx = pa.x - pb.x;
      const dy = pa.y - pb.y;
      acc += dx * dx + dy * dy;
      if (acc >= bestDistSq) break;
    }
    if (acc < bestDistSq) {
      bestDistSq = acc;
      bestShift = shift;
    }
  }

  const bAligned: CurveVec2[] = new Array(K);
  for (let i = 0; i < K; i++) {
    bAligned[i] = b[(i + bestShift) % K];
  }
  return [a, bAligned];
}

function bboxIoU(a: RingMetrics, b: RingMetrics): number {
  const ix0 = Math.max(a.minX, b.minX);
  const iy0 = Math.max(a.minY, b.minY);
  const ix1 = Math.min(a.maxX, b.maxX);
  const iy1 = Math.min(a.maxY, b.maxY);
  const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
  const areaA = Math.max(1e-4, (a.maxX - a.minX) * (a.maxY - a.minY));
  const areaB = Math.max(1e-4, (b.maxX - b.minX) * (b.maxY - b.minY));
  return inter / Math.max(1e-4, areaA + areaB - inter);
}

/**
 * Interpolates a single SVG layer string between `pathA` and `pathB` at blend factor `t` (0..1)
 * using greedy area/IoU ring correspondence + vertex-aligned arc-length morphing + C1 Cubic Bezier output.
 */
export function interpolateSvgLayerPath(
  pathA: string | undefined,
  pathB: string | undefined,
  t = 0.5,
  options?: { simplifyTol?: number; maxCentroidJump?: number },
): string | undefined {
  if (!pathA && !pathB) return undefined;
  if (!pathA) return t >= 0.5 ? pathB : undefined;
  if (!pathB) return t < 0.5 ? pathA : undefined;
  if (pathA === pathB) return pathA;

  const ringsA = parseSvgPathToRings(pathA, 5);
  const ringsB = parseSvgPathToRings(pathB, 5);
  if (ringsA.length === 0) return pathB;
  if (ringsB.length === 0) return pathA;

  const metA = ringsA.map(computeRingMetrics);
  const metB = ringsB.map(computeRingMetrics);
  const maxJump = options?.maxCentroidJump ?? 44;

  // Score all valid (i, j) pairs by IoU + proximity + area similarity
  const pairs: Array<{ i: number; j: number; score: number }> = [];
  for (let i = 0; i < ringsA.length; i++) {
    for (let j = 0; j < ringsB.length; j++) {
      const dist = Math.hypot(metA[i].cx - metB[j].cx, metA[i].cy - metB[j].cy);
      const iou = bboxIoU(metA[i], metB[j]);
      if (dist > maxJump && iou < 0.12) continue;
      const areaRatio =
        Math.min(metA[i].absArea, metB[j].absArea) /
        Math.max(1, Math.max(metA[i].absArea, metB[j].absArea));
      if (areaRatio < 0.18 && iou < 0.2) continue;
      const score = iou * 2.2 + areaRatio * 1.1 - dist / 65;
      pairs.push({ i, j, score });
    }
  }
  pairs.sort((p1, p2) => p2.score - p1.score);

  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const outRings: CurveVec2[][] = [];

  for (const { i, j } of pairs) {
    if (usedA.has(i) || usedB.has(j)) continue;
    usedA.add(i);
    usedB.add(j);
    const [aPts, bPts] = alignRingPair(ringsA[i], ringsB[j]);
    const morphed: CurveVec2[] = new Array(aPts.length);
    for (let k = 0; k < aPts.length; k++) {
      morphed[k] = {
        x: aPts[k].x + (bPts[k].x - aPts[k].x) * t,
        y: aPts[k].y + (bPts[k].y - aPts[k].y) * t,
      };
    }
    outRings.push(morphed);
  }

  // Carry over unmatched significant rings from whichever side is closer to `t`
  if (t <= 0.5) {
    for (let i = 0; i < ringsA.length; i++) {
      if (!usedA.has(i) && metA[i].absArea >= 14) outRings.push(ringsA[i]);
    }
  } else {
    for (let j = 0; j < ringsB.length; j++) {
      if (!usedB.has(j) && metB[j].absArea >= 14) outRings.push(ringsB[j]);
    }
  }

  // Topology-conservation guard: if a ring split/merge causes >8% deviation from the expected
  // linearly interpolated area, snap cleanly to the intact nearest keyframe rather than flickering!
  const totalAreaA = metA.reduce((s, m) => s + m.absArea, 0);
  const totalAreaB = metB.reduce((s, m) => s + m.absArea, 0);
  const expectedArea = totalAreaA * (1 - t) + totalAreaB * t;
  const outArea = outRings.reduce((s, r) => s + computeRingMetrics(r).absArea, 0);
  if (
    expectedArea > 80 &&
    Math.abs(outArea - expectedArea) > expectedArea * 0.08
  ) {
    return t <= 0.5 ? pathA : pathB;
  }

  const out = ringsToSmoothCubicSvgPath(outRings, {
    simplifyTol: options?.simplifyTol ?? 0.24,
  });
  return out || (t < 0.5 ? pathA : pathB);
}

/**
 * Refits all vector layers of a frame to smooth Corner-Preserving C1 Cubic Bezier paths.
 */
export function smoothFrameToCubicBeziers(
  frame: BakedVectorFrame,
  simplifyTol = 0.24,
): BakedVectorFrame {
  const convert = (d: string | undefined, tol = simplifyTol): string | undefined => {
    if (!d) return undefined;
    const rings = parseSvgPathToRings(d, 5);
    if (rings.length === 0) return d;
    return ringsToSmoothCubicSvgPath(rings, { simplifyTol: tol }) || d;
  };
  return {
    ...frame,
    ink: convert(frame.ink, simplifyTol) ?? frame.ink,
    coat: convert(frame.coat, simplifyTol) ?? frame.coat,
    shade: convert(frame.shade, simplifyTol * 1.15),
    belly: convert(frame.belly, simplifyTol * 0.9),
    ear: convert(frame.ear, simplifyTol * 0.75),
    // Keep crisp procedural props as-is if already smooth or convert gently
    prop: frame.prop,
  };
}

/**
 * Doubles a 30fps `BakedVectorFrame[]` clip to liquid 60fps by refitting keyframes to
 * smooth Cubic Beziers and inserting vertex-aligned midpoint frames between every pair.
 */
export function upsampleFramesTo60fps(
  frames30: BakedVectorFrame[],
  options?: {
    loop?: boolean;
    simplifyTol?: number;
    interpolateProp?: boolean;
  },
): BakedVectorFrame[] {
  if (frames30.length <= 1) return frames30.map((f, idx) => ({ ...smoothFrameToCubicBeziers(f, options?.simplifyTol), n: idx + 1 }));

  const loop = options?.loop ?? true;
  const tol = options?.simplifyTol ?? 0.24;
  const smoothed = frames30.map((f) => smoothFrameToCubicBeziers(f, tol));
  const out: BakedVectorFrame[] = [];
  const pairCount = loop ? smoothed.length : smoothed.length - 1;

  for (let i = 0; i < smoothed.length; i++) {
    const a = smoothed[i];
    out.push({ ...a, n: out.length + 1 });

    if (i < pairCount) {
      const b = smoothed[(i + 1) % smoothed.length];
      const shMid: [number, number, number, number] | undefined =
        a.sh && b.sh
          ? [
              Math.round(((a.sh[0] + b.sh[0]) * 0.5) * 10) / 10,
              Math.round(((a.sh[1] + b.sh[1]) * 0.5) * 10) / 10,
              Math.round(((a.sh[2] + b.sh[2]) * 0.5) * 10) / 10,
              Math.round(((a.sh[3] + b.sh[3]) * 0.5) * 10) / 10,
            ]
          : (a.sh ?? b.sh);

      const midFrame: BakedVectorFrame = {
        n: out.length + 1,
        ink: interpolateSvgLayerPath(a.ink, b.ink, 0.5, { simplifyTol: tol }) ?? a.ink,
        coat: interpolateSvgLayerPath(a.coat, b.coat, 0.5, { simplifyTol: tol }) ?? a.coat,
      };
      if (shMid) midFrame.sh = shMid;
      const shadeMid = interpolateSvgLayerPath(a.shade, b.shade, 0.5, { simplifyTol: tol * 1.15 });
      if (shadeMid) midFrame.shade = shadeMid;
      const bellyMid = interpolateSvgLayerPath(a.belly, b.belly, 0.5, { simplifyTol: tol * 0.9 });
      if (bellyMid) midFrame.belly = bellyMid;
      const earMid = interpolateSvgLayerPath(a.ear, b.ear, 0.5, { simplifyTol: tol * 0.75 });
      if (earMid) midFrame.ear = earMid;
      if (options?.interpolateProp) {
        const propMid = interpolateSvgLayerPath(a.prop, b.prop, 0.5, { simplifyTol: tol * 0.9 });
        if (propMid) midFrame.prop = propMid;
      } else if (a.prop) {
        midFrame.prop = a.prop;
      }
      out.push(midFrame);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 4. Two-Tone Rim Highlight Lock (Eliminates Flickering Back Discoloration)
// ---------------------------------------------------------------------------

/**
 * Given a binary silhouette mask and RGBA cell buffer, constructs a solid interior coat mask
 * that NEVER drops broad back cel-shading into the dark ink layer (preserving only genuine
 * narrow high-contrast anatomical crease lines) AND extracts a clean, optionally locked
 * two-tone `shadeMask` anchored to a clip-wide global luminance reference.
 */
export function buildRimLockedCoatAndShadeMasks(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sealedInkMask: Uint8Array,
  excludedMask: Uint8Array,
  globalMedianCoatLum: number,
  options?: {
    outlinePx?: number;
    preserveNarrowCreases?: boolean;
    extractShadeLayer?: boolean;
    shadeDeltaLum?: number;
  },
): { coatMask: Uint8Array; shadeMask: Uint8Array } {
  const n = width * height;
  const coatMask = new Uint8Array(n);
  const shadeMask = new Uint8Array(n);
  const outlinePx = Math.max(1, Math.round(options?.outlinePx ?? 2));
  const preserveCreases = options?.preserveNarrowCreases ?? true;
  const extractShade = options?.extractShadeLayer ?? false;
  const shadeDelta = options?.shadeDeltaLum ?? 10;

  // Step 1: Compute distance-from-exterior (simple Manhattan/box erosion by outlinePx)
  // so the outer crisp dark ink rim is uniform around the entire silhouette.
  const isInterior = new Uint8Array(n);
  for (let y = outlinePx; y < height - outlinePx; y++) {
    const row = y * width;
    for (let x = outlinePx; x < width - outlinePx; x++) {
      const idx = row + x;
      if (!sealedInkMask[idx] || excludedMask[idx]) continue;
      let ok = true;
      for (let dy = -outlinePx; dy <= outlinePx && ok; dy++) {
        const rOff = (y + dy) * width;
        for (let dx = -outlinePx; dx <= outlinePx; dx++) {
          if (dx * dx + dy * dy <= outlinePx * outlinePx + 1) {
            if (!sealedInkMask[rOff + x + dx]) {
              ok = false;
              break;
            }
          }
        }
      }
      if (ok) isInterior[idx] = 1;
    }
  }

  // Step 2: Precompute pixel luminance for sealed pixels
  const lumBuf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!sealedInkMask[i]) continue;
    const o = i * 4;
    lumBuf[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  }

  // Step 3: Fill coat solidly; carve ONLY genuine narrow high-contrast creases
  // (a crease pixel is dark AND bounded on opposite sides within +-4px by significantly brighter coat/belly!)
  // Broad back shadows are dark across a wide patch, so opposite-side neighborhood is ALSO dark => NEVER carved!
  const creaseUpperLum = clamp(globalMedianCoatLum - 19, 34, 52);
  const shadeUpperLum = clamp(globalMedianCoatLum - shadeDelta, 44, 62);

  for (let y = outlinePx; y < height - outlinePx; y++) {
    const row = y * width;
    for (let x = outlinePx; x < width - outlinePx; x++) {
      const i = row + x;
      if (!isInterior[i]) continue;
      const lum = lumBuf[i];

      let isNarrowCrease = false;
      if (preserveCreases && lum < creaseUpperLum) {
        const span = 3;
        const leftLum = x >= span && sealedInkMask[i - span] ? lumBuf[i - span] : lum;
        const rightLum = x + span < width && sealedInkMask[i + span] ? lumBuf[i + span] : lum;
        const topLum = y >= span && sealedInkMask[i - span * width] ? lumBuf[i - span * width] : lum;
        const botLum = y + span < height && sealedInkMask[i + span * width] ? lumBuf[i + span * width] : lum;
        const horizValley = leftLum - lum >= 13 && rightLum - lum >= 13;
        const vertValley = topLum - lum >= 13 && botLum - lum >= 13;
        if (horizValley || vertValley) {
          isNarrowCrease = true;
        }
      }

      if (!isNarrowCrease) {
        coatMask[i] = 1;
        if (extractShade && lum < shadeUpperLum) {
          shadeMask[i] = 1;
        }
      }
    }
  }

  return { coatMask, shadeMask };
}

/**
 * Temporally locks a sequence of per-frame shade masks across `[f-1, f, f+1]` using
 * 3-frame centroid-aligned majority voting so two-tone shading glides steadily with zero flicker.
 */
export function temporallyLockShadeMasks(
  masks: Uint8Array[],
  centroids: Array<{ x: number; y: number }>,
  width: number,
  height: number,
  loop = true,
): Uint8Array[] {
  const count = masks.length;
  if (count < 3) return masks.map((m) => new Uint8Array(m));

  const out: Uint8Array[] = [];
  for (let f = 0; f < count; f++) {
    const prevIdx = loop ? (f - 1 + count) % count : Math.max(0, f - 1);
    const nextIdx = loop ? (f + 1) % count : Math.min(count - 1, f + 1);
    const cur = masks[f];
    const prev = masks[prevIdx];
    const next = masks[nextIdx];
    const cCur = centroids[f] ?? { x: 0, y: 0 };
    const cPrev = centroids[prevIdx] ?? cCur;
    const cNext = centroids[nextIdx] ?? cCur;
    const dPrevX = Math.round(cPrev.x - cCur.x);
    const dPrevY = Math.round(cPrev.y - cCur.y);
    const dNextX = Math.round(cNext.x - cCur.x);
    const dNextY = Math.round(cNext.y - cCur.y);

    const locked = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let votes = cur[row + x] ? 1 : 0;
        const px = x + dPrevX;
        const py = y + dPrevY;
        if (px >= 0 && px < width && py >= 0 && py < height && prev[py * width + px]) {
          votes++;
        }
        const nx = x + dNextX;
        const ny = y + dNextY;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && next[ny * width + nx]) {
          votes++;
        }
        if (votes >= 2) locked[row + x] = 1;
      }
    }
    out.push(locked);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. Anticipation & Settling Micro-Bridge Envelope (Weighted Elastic Feel)
// ---------------------------------------------------------------------------

export type MicroBridgePhase = 'none' | 'windup' | 'settle';

export interface MicroBridgeTransform {
  scaleX: number;
  scaleY: number;
  skewDeg: number;
}

/**
 * Pure deterministic Anticipation (4–6f wind-up coil) and Settling (6–8f damped spring settle)
 * transform evaluator so entering, interrupting, or exiting any emote feels weighted and elastic.
 */
export function evaluateMicroBridgeTransform(
  phase: MicroBridgePhase,
  progress01: number,
  facing: 'left' | 'right' = 'right',
): MicroBridgeTransform {
  const t = clamp(progress01, 0, 1);
  if (phase === 'none' || t <= 0 || t >= 1) {
    return { scaleX: 1, scaleY: 1, skewDeg: 0 };
  }
  const dir = facing === 'right' ? 1 : -1;

  if (phase === 'windup') {
    // Smooth anticipation coil: dips down & widens softly then rebounds cleanly into pose
    const bell = Math.sin(t * Math.PI);
    const coil = bell * bell;
    return {
      scaleX: 1 + 0.068 * coil,
      scaleY: 1 - 0.072 * coil,
      skewDeg: -dir * 2.4 * bell * (1 - t * 0.4),
    };
  }

  // Elastic damped settling follow-through back into neutral idle (exact 1.0 at t=1)
  const damp = Math.exp(-3.8 * t) * (1 - t);
  const osc = Math.sin(t * Math.PI * 1.85);
  return {
    scaleX: 1 + 0.055 * damp * osc,
    scaleY: 1 - 0.062 * damp * osc,
    skewDeg: dir * 2.0 * damp * osc,
  };
}
