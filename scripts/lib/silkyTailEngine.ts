/**
 * Silky Vector Tail Engine — Pure SVG Cubic-Bezier Tail Synthesis & Exact Polygon Union
 *
 * Replaces jittery/kinky frame-by-frame raster-traced AI tails with liquid-smooth,
 * constant-thickness, traveling-wave vector tails modeled on Idle (Loader Cat)'s
 * professional Lottie `Queue` kinematics:
 *   1. Exact SVG path flattener (M/L/H/V/Q/C/Z -> high-res simple closed rings)
 *   2. Sutherland–Hodgman half-plane clipping to surgically remove old messy tails
 *      along the exact haunch contour without touching the body, belly, ears, or paws
 *   3. Exact outer-envelope 2D polygon union (`unionTwoSimplePolygons`) so the new
 *      tail joins the body in ONE single simple closed contour — 100% immune to
 *      `fillRule="evenodd"` overlap pinholes and hairline seams
 *   4. Silky traveling-wave cubic-Bezier tail generator (both ink border & coat fill)
 *      with smooth base-to-tip taper, rounded cap, and exact periodic loop continuity
 */

import type { BakedVectorFrame } from '../../src/engine/animationSetBaker';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TailWaveConfig {
  /** Attachment point slightly INSIDE the cat's hip contour (3-6px inside) */
  root: Vec2;
  /** Direction side the tail extends toward: -1 = left (behind upright cat), +1 = right (belly-up hip) */
  side: -1 | 1;
  /** Total arc length of tail spine in viewBox px (typically 52..68) */
  length: number;
  /** Half-width of outer ink silhouette at base (typically 5.3..5.9) */
  inkRadiusBase: number;
  /** Half-width of outer ink silhouette at tip (typically 4.2..4.8) */
  inkRadiusTip: number;
  /** Dark ink border thickness on each side (typically 1.8..2.2) */
  inkBorder: number;
  /** Base departure angle in degrees relative to horizontal (0 = straight out along `side`, + = upward, - = downward) */
  baseAngleDeg: number;
  /** Mid-tail curve lift/curl in degrees */
  midCurlDeg: number;
  /** Tip curl bias in degrees (positive = curls up/inward like a question mark) */
  tipCurlDeg: number;
  /** Wave amplitude (degrees) at base, mid, and tip */
  waveAmpBaseDeg: number;
  waveAmpMidDeg: number;
  waveAmpTipDeg: number;
  /** Traveling wave phase lag from base to tip in radians (typically 1.6..2.4 for silky whip) */
  phaseLagRad: number;
  /** Floor ceiling Y (tail outer ink stays <= maxY if specified, e.g. 135 for grounded cats) */
  maxY?: number;
  /** Optional ceiling Y (tail stays >= minY) */
  minY?: number;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

function fmt(n: number): string {
  const v = r1(n);
  return Object.is(v, -0) ? '0' : String(v);
}

// ---------------------------------------------------------------------------
// 1. SVG Path Flattener & Polygon Geometry Helpers
// ---------------------------------------------------------------------------

function signedArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

/** Ensures polygon is CCW in screen coordinates (positive signed area in standard math, wait: in SVG y-down, signedArea > 0 is CW visually, < 0 is CCW visually; we just enforce consistent positive signedArea everywhere!). */
export function normalizeWinding(ring: Vec2[], positive = true): Vec2[] {
  const clean = dedupeRing(ring);
  if (clean.length < 3) return clean;
  const a = signedArea(clean);
  if ((positive && a < 0) || (!positive && a > 0)) {
    return clean.slice().reverse();
  }
  return clean;
}

function dedupeRing(ring: Vec2[], eps = 0.05): Vec2[] {
  const out: Vec2[] = [];
  for (const p of ring) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > eps) {
      out.push(p);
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

/** Parses an SVG path string (absolute M/L/H/V/Q/C/Z) into closed polyline rings. */
export function parsePathToRings(d: string | undefined, curveSteps = 6): Vec2[][] {
  if (!d) return [];
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!tokens) return [];

  const rings: Vec2[][] = [];
  let cur: Vec2[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;

  const isCmd = (t: string | undefined) => !!t && /^[A-Za-z]$/.test(t);
  const nextNum = () => Number(tokens[i++]);

  const pushPt = (x: number, y: number) => {
    cur.push({ x, y });
    cx = x;
    cy = y;
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === 'Z' || cmd === 'z') {
        if (cur.length >= 3) rings.push(dedupeRing(cur));
        cur = [];
        cx = sx;
        cy = sy;
        continue;
      }
    }

    switch (cmd) {
      case 'M': {
        if (cur.length >= 3) rings.push(dedupeRing(cur));
        cur = [];
        const x = nextNum();
        const y = nextNum();
        sx = x;
        sy = y;
        pushPt(x, y);
        cmd = 'L';
        break;
      }
      case 'm': {
        if (cur.length >= 3) rings.push(dedupeRing(cur));
        cur = [];
        const x = cx + nextNum();
        const y = cy + nextNum();
        sx = x;
        sy = y;
        pushPt(x, y);
        cmd = 'l';
        break;
      }
      case 'L': {
        pushPt(nextNum(), nextNum());
        break;
      }
      case 'l': {
        pushPt(cx + nextNum(), cy + nextNum());
        break;
      }
      case 'H': {
        pushPt(nextNum(), cy);
        break;
      }
      case 'h': {
        pushPt(cx + nextNum(), cy);
        break;
      }
      case 'V': {
        pushPt(cx, nextNum());
        break;
      }
      case 'v': {
        pushPt(cx, cy + nextNum());
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let k = 1; k <= curveSteps; k++) {
          const t = k / curveSteps;
          const mt = 1 - t;
          pushPt(
            mt * mt * x0 + 2 * mt * t * x1 + t * t * x2,
            mt * mt * y0 + 2 * mt * t * y1 + t * t * y2,
          );
        }
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x3 = nextNum();
        const y3 = nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let k = 1; k <= curveSteps; k++) {
          const t = k / curveSteps;
          const mt = 1 - t;
          pushPt(
            mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          );
        }
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x3 = cx + nextNum();
        const y3 = cy + nextNum();
        const x0 = cx;
        const y0 = cy;
        for (let k = 1; k <= curveSteps; k++) {
          const t = k / curveSteps;
          const mt = 1 - t;
          pushPt(
            mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          );
        }
        break;
      }
      default: {
        // Skip unsupported command token safely
        i++;
        break;
      }
    }
  }
  if (cur.length >= 3) rings.push(dedupeRing(cur));
  return rings;
}

/** Ramer-Douglas-Peucker simplification for compact, silky SVG paths. */
function simplifyRing(ring: Vec2[], tol = 0.22): Vec2[] {
  if (ring.length <= 6) return ring;
  const distToSeg = (p: Vec2, a: Vec2, b: Vec2) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const rdp = (pts: Vec2[]): Vec2[] => {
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
  // Split at farthest vertex pair so closed ring simplifies cleanly without corner bias
  const mid = Math.floor(ring.length / 2);
  const p1 = rdp(ring.slice(0, mid + 1));
  const p2 = rdp([...ring.slice(mid), ring[0]]);
  return dedupeRing([...p1.slice(0, -1), ...p2.slice(0, -1)]);
}

export function ringsToSvgPath(rings: Vec2[][], simplifyTol = 0.2): string {
  return rings
    .map((ring) => {
      const s = simplifyTol > 0 ? simplifyRing(ring, simplifyTol) : dedupeRing(ring);
      if (s.length < 3) return '';
      return s.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`).join(' ') + 'Z';
    })
    .filter(Boolean)
    .join(' ');
}

// ---------------------------------------------------------------------------
// 2. Sutherland–Hodgman Half-Plane Clipping (Surgical Old-Tail Stripper)
// ---------------------------------------------------------------------------

/**
 * Clips a polygon to the half-plane `evalSigned(p) >= 0`.
 * Positive side = KEEP (cat body). Negative side = DISCARD (old AI tail).
 */
export function clipRingHalfPlane(ring: Vec2[], evalSigned: (p: Vec2) => number): Vec2[] {
  if (ring.length < 3) return [];
  const out: Vec2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const da = evalSigned(a);
    const db = evalSigned(b);
    const aIn = da >= 0;
    const bIn = db >= 0;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    } else if (!aIn && bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      out.push(b);
    }
  }
  return dedupeRing(out);
}

/**
 * Helper to create a signed half-plane evaluator from two points `(p1 -> p2)` where
 * the kept body side is specified by a reference interior point `bodyPt`.
 */
export function makeHalfPlane(p1: Vec2, p2: Vec2, bodyPt: Vec2): (p: Vec2) => number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const raw = (p: Vec2) => (p.x - p1.x) * dy - (p.y - p1.y) * dx;
  const sign = raw(bodyPt) >= 0 ? 1 : -1;
  return (p: Vec2) => raw(p) * sign;
}

// ---------------------------------------------------------------------------
// 3. Exact Outer-Envelope Union of Two Simple Polygons (Zero evenodd holes!)
// ---------------------------------------------------------------------------

function pointInRing(pt: Vec2, ring: Vec2[]): boolean {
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

function segIntersect(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2,
): { pt: Vec2; t: number; u: number } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t > 1e-5 && t < 1 - 1e-5 && u > 1e-5 && u < 1 - 1e-5) {
    return { pt: { x: a.x + t * rX, y: a.y + t * rY }, t, u };
  }
  return null;
}

/** Removes any tiny self-intersection bowties on tight inner tail bends. */
export function clipSelfIntersections(input: Vec2[]): Vec2[] {
  let ring = dedupeRing(input);
  for (let pass = 0; pass < 24; pass++) {
    const n = ring.length;
    if (n < 4) break;
    let hitFound = false;
    for (let i = 0; i < n && !hitFound; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = ring[j];
        const d = ring[(j + 1) % n];
        const hit = segIntersect(a, b, c, d);
        if (!hit) continue;
        const loopA = [...ring.slice(0, i + 1), hit.pt, ...ring.slice(j + 1)];
        const loopB = [hit.pt, ...ring.slice(i + 1, j + 1)];
        ring = Math.abs(signedArea(loopA)) >= Math.abs(signedArea(loopB)) ? loopA : loopB;
        hitFound = true;
        break;
      }
    }
    if (!hitFound) break;
  }
  return dedupeRing(ring);
}

/**
 * Computes the exact outer boundary union of two overlapping simple polygons `polyA` (body)
 * and `polyB` (tail). Returns `[merged]` if they intersect, or `[polyA, polyB]` if disjoint.
 *
 * Because both rings are normalized to identical winding, walking the outer boundary
 * (switching polygons at every intersection where the active path enters the other polygon)
 * yields a single simple non-self-intersecting closed ring — 100% safe for `fillRule="evenodd"`.
 */
export function unionTwoSimplePolygons(rawA: Vec2[], rawB: Vec2[]): Vec2[][] {
  const A = normalizeWinding(rawA, true);
  const B = normalizeWinding(rawB, true);
  if (A.length < 3) return B.length >= 3 ? [B] : [];
  if (B.length < 3) return [A];

  // Quick AABB overlap check
  const bbox = (r: Vec2[]) => {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const p of r) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return { x0, x1, y0, y1 };
  };
  const ba = bbox(A);
  const bb = bbox(B);
  if (ba.x1 < bb.x0 || bb.x1 < ba.x0 || ba.y1 < bb.y0 || bb.y1 < ba.y0) {
    return [A, B];
  }

  // Slight deterministic jitter (1e-4 px) on B prevents exact vertex-on-edge degeneracies
  const Bj = B.map((p, idx) => ({
    x: p.x + ((idx % 3) - 1) * 1.3e-4 + 0.7e-4,
    y: p.y + (((idx + 1) % 3) - 1) * 1.7e-4 - 0.5e-4,
  }));

  interface XNode {
    id: number;
    pt: Vec2;
    idxA: number;
    tA: number;
    idxB: number;
    tB: number;
  }
  const hits: XNode[] = [];
  for (let i = 0; i < A.length; i++) {
    const a1 = A[i];
    const a2 = A[(i + 1) % A.length];
    for (let j = 0; j < Bj.length; j++) {
      const b1 = Bj[j];
      const b2 = Bj[(j + 1) % Bj.length];
      const x = segIntersect(a1, a2, b1, b2);
      if (x) {
        hits.push({ id: hits.length, pt: x.pt, idxA: i, tA: x.t, idxB: j, tB: x.u });
      }
    }
  }

  if (hits.length < 2) {
    // Either completely disjoint or one strictly contains the other
    if (pointInRing(B[0], A)) return [A];
    if (pointInRing(A[0], B)) return [B];
    return [A, B];
  }

  // Build augmented vertex lists for A and B with cross-links at every intersection
  interface AugNode {
    pt: Vec2;
    hitId: number; // -1 for regular vertex
    posOnOther?: number;
  }

  const buildAug = (poly: Vec2[], isA: boolean): AugNode[] => {
    const list: AugNode[] = [];
    for (let i = 0; i < poly.length; i++) {
      list.push({ pt: poly[i], hitId: -1 });
      const edgeHits = hits
        .filter((h) => (isA ? h.idxA === i : h.idxB === i))
        .sort((h1, h2) => (isA ? h1.tA - h2.tA : h1.tB - h2.tB));
      for (const h of edgeHits) {
        list.push({ pt: h.pt, hitId: h.id });
      }
    }
    return list;
  };

  const augA = buildAug(A, true);
  const augB = buildAug(Bj, false);

  const mapA = new Map<number, number>();
  const mapB = new Map<number, number>();
  augA.forEach((n, idx) => {
    if (n.hitId >= 0) mapA.set(n.hitId, idx);
  });
  augB.forEach((n, idx) => {
    if (n.hitId >= 0) mapB.set(n.hitId, idx);
  });
  augA.forEach((n) => {
    if (n.hitId >= 0) n.posOnOther = mapB.get(n.hitId);
  });
  augB.forEach((n) => {
    if (n.hitId >= 0) n.posOnOther = mapA.get(n.hitId);
  });

  // Find a starting vertex on A that is guaranteed strictly OUTSIDE B (maximum distance / extreme vertex)
  let startIdx = -1;
  let bestX = -Infinity;
  for (let i = 0; i < augA.length; i++) {
    if (augA[i].hitId >= 0) continue;
    if (!pointInRing(augA[i].pt, Bj) && augA[i].pt.x > bestX) {
      bestX = augA[i].pt.x;
      startIdx = i;
    }
  }
  if (startIdx < 0) return [A, B];

  // Walk outer envelope: whenever we hit an intersection, check whether the next segment on
  // the current polygon stays outside the other polygon or goes inside; pick the one OUTSIDE!
  const out: Vec2[] = [];
  let onA = true;
  let idx = startIdx;
  const maxSteps = (augA.length + augB.length) * 2 + 16;

  for (let step = 0; step < maxSteps; step++) {
    const curList = onA ? augA : augB;
    const node = curList[idx];
    out.push(node.pt);

    if (node.hitId >= 0 && node.posOnOther !== undefined) {
      // Decide whether continuing on current polygon or switching to the other stays OUTSIDE
      const nextCur = curList[(idx + 1) % curList.length];
      const midCur = { x: (node.pt.x + nextCur.pt.x) * 0.5, y: (node.pt.y + nextCur.pt.y) * 0.5 };
      const otherPoly = onA ? Bj : A;
      const curGoesInsideOther = pointInRing(midCur, otherPoly);
      if (curGoesInsideOther) {
        onA = !onA;
        idx = (node.posOnOther + 1) % (onA ? augA.length : augB.length);
      } else {
        idx = (idx + 1) % curList.length;
      }
    } else {
      idx = (idx + 1) % curList.length;
    }

    if (onA && idx === startIdx && step > 2) break;
  }

  const merged = dedupeRing(out);
  if (merged.length < 4 || Math.abs(signedArea(merged)) < Math.abs(signedArea(A)) * 0.85) {
    // Fallback safeguard (should never trigger on valid body+tail)
    return [A, B];
  }
  return [merged];
}

// ---------------------------------------------------------------------------
// 4. Silky Traveling-Wave Tail Spine & Constant-Thickness Polygon Builder
// ---------------------------------------------------------------------------

/**
 * Generates a silky traveling-wave tail spine (modeled on Loader Cat's smooth
 * propagating wave from haunch root to rounded tip) for loop phase `phaseRad` in `[0, 2π)`.
 */
export function buildTravelingWaveSpine(
  cfg: TailWaveConfig,
  phaseRad: number,
  samples = 30,
): Vec2[] {
  const pts: Vec2[] = [{ x: cfg.root.x, y: cfg.root.y }];
  const ds = cfg.length / samples;
  let x = cfg.root.x;
  let y = cfg.root.y;

  const deg2rad = Math.PI / 180;
  for (let i = 1; i <= samples; i++) {
    const s = i / samples; // 0 at root -> 1 at tip
    // Lush feline S-curve baseline: sweeps gently out/down from root, arcs gracefully upward
    // through mid-tail, and finishes with an expressive curled tip (like Idle Loader Cat!)
    const staticDeg =
      cfg.baseAngleDeg +
      cfg.midCurlDeg * Math.sin(s * Math.PI * 0.92) +
      cfg.tipCurlDeg * (s * s * (1.35 - 0.35 * s));

    // Phase-lagged traveling wave: root leads, mid follows, tip whips with generous lag
    const wavePhase = phaseRad - s * cfg.phaseLagRad;
    const waveAmp =
      cfg.waveAmpBaseDeg * (1 - s) * (1 - s) +
      cfg.waveAmpMidDeg * 2 * s * (1 - s) +
      cfg.waveAmpTipDeg * (s * s);

    // Subtle second harmonic gives the exact organic whip & tip curl of Loader Cat's Lottie Queue
    const waveDeg =
      waveAmp * Math.sin(wavePhase) + waveAmp * 0.22 * Math.sin(2 * wavePhase - 0.75);

    const theta = (staticDeg + waveDeg) * deg2rad;
    // In SVG y-down: positive angle curves UPWARD (-y), side=-1 goes LEFT (-x), side=+1 goes RIGHT (+x)
    x += cfg.side * Math.cos(theta) * ds;
    y -= Math.sin(theta) * ds;

    // Soft floor / ceiling cushion so tail gracefully glides along the floor instead of piercing it
    if (cfg.maxY !== undefined) {
      const margin = cfg.inkRadiusBase + 0.6;
      if (y > cfg.maxY - margin) {
        y = cfg.maxY - margin - Math.tanh((y - (cfg.maxY - margin)) * 0.1) * 1.4;
      }
    }
    if (cfg.minY !== undefined) {
      const margin = cfg.inkRadiusBase + 0.6;
      if (y < cfg.minY + margin) {
        y = cfg.minY + margin;
      }
    }

    pts.push({ x, y });
  }
  return pts;
}

/**
 * Interpolates smoothly between two tail spines of equal sample count (used for transitions
 * such as `Float Walk -> Front Idle` where the tail evolves from horizontal to upright).
 */
export function blendSpines(a: Vec2[], b: Vec2[], t: number): Vec2[] {
  const u = Math.max(0, Math.min(1, t));
  const n = Math.min(a.length, b.length);
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: a[i].x + (b[i].x - a[i].x) * u,
      y: a[i].y + (b[i].y - a[i].y) * u,
    });
  }
  return out;
}

/**
 * Expands a smooth spine polyline into a closed constant-width (gently tapered) polygon
 * with a clean semicircular rounded cap at BOTH the tip and the buried root.
 */
export function expandSpineToRing(
  spine: Vec2[],
  radiusBase: number,
  radiusTip: number,
  capSteps = 8,
): Vec2[] {
  if (spine.length < 2) return [];
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const n = spine.length;

  const tangentAt = (i: number): Vec2 => {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-5, Math.hypot(dx, dy));
    return { x: dx / len, y: dy / len };
  };

  for (let i = 0; i < n; i++) {
    const s = i / (n - 1);
    // Gentle organic taper with slight soft plumpness near tip (classic cute cat tail!)
    const r = radiusBase * (1 - s) + radiusTip * s + 0.35 * Math.sin(s * Math.PI);
    const t = tangentAt(i);
    const nx = -t.y;
    const ny = t.x;
    left.push({ x: spine[i].x + nx * r, y: spine[i].y + ny * r });
    right.push({ x: spine[i].x - nx * r, y: spine[i].y - ny * r });
  }

  // Semicircular tip cap
  const endPt = spine[n - 1];
  const endT = tangentAt(n - 1);
  const endN = { x: -endT.y, y: endT.x };
  const tipAngle0 = Math.atan2(endN.y, endN.x);
  const tipCap: Vec2[] = [];
  for (let k = 1; k < capSteps; k++) {
    const ang = tipAngle0 - (Math.PI * k) / capSteps;
    tipCap.push({
      x: endPt.x + Math.cos(ang) * radiusTip,
      y: endPt.y + Math.sin(ang) * radiusTip,
    });
  }

  // Semicircular root cap (stays buried cleanly inside haunch)
  const startPt = spine[0];
  const startT = tangentAt(0);
  const startN = { x: -startT.y, y: startT.x };
  const rootAngle0 = Math.atan2(-startN.y, -startN.x);
  const rootCap: Vec2[] = [];
  for (let k = 1; k < 5; k++) {
    const ang = rootAngle0 - (Math.PI * k) / 5;
    rootCap.push({
      x: startPt.x + Math.cos(ang) * radiusBase,
      y: startPt.y + Math.sin(ang) * radiusBase,
    });
  }

  const raw = [...left, ...tipCap, ...right.reverse(), ...rootCap];
  return normalizeWinding(clipSelfIntersections(raw), true);
}

// ---------------------------------------------------------------------------
// 5. High-Level Frame Tail Replacement Pipeline
// ---------------------------------------------------------------------------

export interface ReplaceTailOptions {
  /** Signed half-plane evaluator: >= 0 keeps body, < 0 discards old AI tail */
  keepBodyHalfPlane: (p: Vec2) => number;
  /** Spine points of the new silky tail (starts 3..6px inside the body hip) */
  spine: Vec2[];
  /** Outer dark ink half-width at base & tip */
  inkRadiusBase: number;
  inkRadiusTip: number;
  /** Ink border width on each side (coatRadius = inkRadius - inkBorder) */
  inkBorder: number;
}

/**
 * Surgically strips the old messy AI tail from `frame.ink` and `frame.coat` and grafts
 * a silky, constant-thickness vector tail via exact single-contour polygon union.
 */
export function replaceFrameTail(
  frame: BakedVectorFrame,
  opts: ReplaceTailOptions,
): BakedVectorFrame {
  const tailInkRing = expandSpineToRing(opts.spine, opts.inkRadiusBase, opts.inkRadiusTip);
  const coatBase = Math.max(1.5, opts.inkRadiusBase - opts.inkBorder);
  const coatTip = Math.max(1.4, opts.inkRadiusTip - opts.inkBorder);
  const tailCoatRing = expandSpineToRing(opts.spine, coatBase, coatTip);

  // 1. Strip old tail from `ink` and union with new `tailInkRing`
  const inkRings = parsePathToRings(frame.ink, 5)
    .map((r) => clipRingHalfPlane(r, opts.keepBodyHalfPlane))
    .filter((r) => r.length >= 3 && Math.abs(signedArea(r)) > 6);

  let mergedInkRings: Vec2[][] = [];
  if (inkRings.length > 0) {
    // Union tail with the largest body ring (guaranteed main cat silhouette)
    let bestIdx = 0;
    let bestArea = 0;
    inkRings.forEach((r, idx) => {
      const a = Math.abs(signedArea(r));
      if (a > bestArea) {
        bestArea = a;
        bestIdx = idx;
      }
    });
    const unioned = unionTwoSimplePolygons(inkRings[bestIdx], tailInkRing);
    inkRings.forEach((r, idx) => {
      if (idx === bestIdx) mergedInkRings.push(...unioned);
      else mergedInkRings.push(r);
    });
  } else {
    mergedInkRings = [tailInkRing];
  }

  // 2. Strip old tail from `coat` and cleanly merge `tailCoatRing`
  const coatRings = parsePathToRings(frame.coat, 5)
    .map((r) => clipRingHalfPlane(r, opts.keepBodyHalfPlane))
    .filter((r) => r.length >= 3 && Math.abs(signedArea(r)) > 4);

  // Merge tailCoatRing with any overlapping coat ring so `fillRule="evenodd"` NEVER punches a hole!
  let tailCoatActive: Vec2[] | null = tailCoatRing;
  const finalCoatRings: Vec2[][] = [];
  for (const r of coatRings) {
    if (tailCoatActive) {
      const u = unionTwoSimplePolygons(r, tailCoatActive);
      if (u.length === 1) {
        // Absorbed cleanly into this coat patch!
        tailCoatActive = u[0];
        continue;
      }
    }
    finalCoatRings.push(r);
  }
  if (tailCoatActive) {
    finalCoatRings.push(tailCoatActive);
  }

  return {
    ...frame,
    ink: ringsToSvgPath(mergedInkRings, 0.22),
    coat: ringsToSvgPath(finalCoatRings, 0.22),
  };
}

// ---------------------------------------------------------------------------
// 6. Raster Morphological-Opening Tail Stripper (Zero Flat Cuts on JPG Bakes!)
// ---------------------------------------------------------------------------

/**
 * 1D squared Euclidean distance transform (Felzenszwalb & Huttenlocher, O(n)).
 * `f[q]` is 0 for seed pixels and large INF for non-seed pixels.
 */
function edt1d(f: Float32Array, n: number, out: Float32Array): void {
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;

  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    out[q] = dq * dq + f[v[k]];
  }
}

/** Exact 2D squared Euclidean distance transform from pixels where `isSeed[idx] === 1`. */
function edt2d(isSeed: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const grid = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    grid[i] = isSeed[i] ? 0 : INF;
  }

  const colIn = new Float32Array(h);
  const colOut = new Float32Array(h);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) colIn[y] = grid[y * w + x];
    edt1d(colIn, h, colOut);
    for (let y = 0; y < h; y++) grid[y * w + x] = colOut[y];
  }

  const rowIn = new Float32Array(w);
  const rowOut = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const off = y * w;
    for (let x = 0; x < w; x++) rowIn[x] = grid[off + x];
    edt1d(rowIn, w, rowOut);
    for (let x = 0; x < w; x++) grid[off + x] = rowOut[x];
  }

  return grid;
}

export interface StripRasterTailOptions {
  /** Opening disk radius in raster pixels (e.g. 8.5px erases ~12px-thick tails while keeping plush bodies 100% intact) */
  openRadiusPx: number;
  /** Optional predicate returning true ONLY inside the region where the old tail lives (protects ears & paws 100%) */
  inTailZone: (x: number, y: number, fgBBox: { minX: number; maxX: number; minY: number; maxY: number }) => boolean;
  /** Dark ink rim width (px) painted onto newly exposed tail-detachment boundary so cel outline stays continuous */
  inkRimPx?: number;
}

/**
 * Surgically deletes thin rasterized tails directly from a cropped RGBA sprite cell using
 * exact Euclidean morphological opening (`dilate_R(erode_R(fg))`).
 *
 * Because morphological opening is strictly a subset of the original foreground that preserves
 * every convex body curve of radius >= R pixel-for-pixel, it removes 100% of the old tail
 * while leaving the cat's exact original curved back, shoulder, and rounded haunch completely
 * un-cropped (ZERO straight-line flat cuts!).
 */
export function stripRasterTailOpening(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  opts: StripRasterTailOptions,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const n = w * h;
  const fg = new Uint8Array(n);
  const bg = new Uint8Array(n);

  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      const a = out[p + 3];
      const luma = 0.299 * out[p] + 0.587 * out[p + 1] + 0.114 * out[p + 2];
      // Foreground = opaque non-white pixels (white background is luma >= 242)
      if (a > 120 && luma < 240) {
        fg[idx] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else {
        bg[idx] = 1;
      }
    }
  }
  if (minX >= maxX || minY >= maxY) return out;

  const fgBBox = { minX, maxX, minY, maxY };

  // 1. Erode by openRadiusPx: keep only pixels strictly inside thick body core
  const distToBgSq = edt2d(bg, w, h);
  const r2 = opts.openRadiusPx * opts.openRadiusPx;
  const core = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (fg[i] && distToBgSq[i] >= r2) {
      core[i] = 1;
    }
  }

  // 2. Dilate core back out by openRadiusPx (+0.45px anti-alias cushion) -> exact opened silhouette!
  const distToCoreSq = edt2d(core, w, h);
  const dilR2 = (opts.openRadiusPx + 0.45) * (opts.openRadiusPx + 0.45);

  const removed = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!fg[idx]) continue;
      if (!opts.inTailZone(x, y, fgBBox)) continue;
      if (distToCoreSq[idx] > dilR2) {
        removed[idx] = 1;
        const p = idx * 4;
        out[p] = 255;
        out[p + 1] = 255;
        out[p + 2] = 255;
        out[p + 3] = 255;
      }
    }
  }

  // 3. Paint crisp dark cel outline (#2D3343) on surviving body pixels directly bordering removed tail root
  const rimPx = opts.inkRimPx ?? 2.6;
  const rimR2 = rimPx * rimPx;
  const distToRemovedSq = edt2d(removed, w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (!fg[idx] || removed[idx]) continue;
      if (distToRemovedSq[idx] <= rimR2) {
        const p = idx * 4;
        // Only darken slate coat pixels (never darken white belly pixels!)
        const luma = 0.299 * out[p] + 0.587 * out[p + 1] + 0.114 * out[p + 2];
        if (luma < 170) {
          out[p] = 42;
          out[p + 1] = 48;
          out[p + 2] = 64;
        }
      }
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// 7. Organic Plush Back & Haunch Patch Restorers (For Vector-Only Clips!)
// ---------------------------------------------------------------------------

/** Evaluates a cubic Bezier curve at `t in [0..1]`. */
function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const m = 1 - t;
  return {
    x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
    y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y,
  };
}

/**
 * Builds a closed organic curved back/haunch patch (both outer `ink` and inset `coat`)
 * from a cubic Bezier outer curve `p0 -> p1 -> p2 -> p3` plus a safe inner anchor line
 * buried inside the cat's torso (`anchorX`).
 */
export function buildCurvedBackPatch(params: {
  /** Top tangent point on the cat's upper back / shoulder */
  p0: Vec2;
  /** First cubic control point (controls upper back sweep) */
  p1: Vec2;
  /** Second cubic control point (controls plush lower haunch bulge) */
  p2: Vec2;
  /** Bottom anchor point (on floor or lower hip) */
  p3: Vec2;
  /** X coordinate safely buried INSIDE the torso to close the patch */
  innerX: number;
  /** Dark outline inset thickness for the inner coat patch (typically 2.1px) */
  inkBorder?: number;
  /** Whether the outer curve bulges toward -X (left back) or +X (right hip) */
  outwardSide?: -1 | 1;
  steps?: number;
}): { inkPatch: Vec2[]; coatPatch: Vec2[] } {
  const { p0, p1, p2, p3, innerX, inkBorder = 2.1, outwardSide = -1, steps = 24 } = params;
  const curvePts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    curvePts.push(evalCubic(p0, p1, p2, p3, i / steps));
  }

  // Build inset coat curve by offsetting each outer curve point inward along its normal
  const coatCurvePts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const prev = curvePts[Math.max(0, i - 1)];
    const next = curvePts[Math.min(steps, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.max(1e-5, Math.hypot(tx, ty));
    // Two unit normals: (-ty/len, tx/len) and (ty/len, -tx/len); pick the one pointing INWARD (toward innerX)
    let nx = -ty / len;
    let ny = tx / len;
    const towardInnerX = innerX - curvePts[i].x;
    if (nx * towardInnerX < 0) {
      nx = -nx;
      ny = -ny;
    } else if (Math.abs(nx) < 0.05 && outwardSide * nx > 0) {
      nx = -nx;
      ny = -ny;
    }
    // Keep bottom/top endpoints slightly inset vertically too so coat never pokes past ink floor
    const endInsetY = i === 0 ? 0.6 : i === steps ? -inkBorder * 0.85 : 0;
    coatCurvePts.push({
      x: curvePts[i].x + nx * inkBorder,
      y: curvePts[i].y + ny * inkBorder + endInsetY,
    });
  }

  const inkPatch = normalizeWinding(
    [
      ...curvePts,
      { x: innerX, y: p3.y },
      { x: innerX, y: p0.y },
    ],
    true,
  );

  const coatPatch = normalizeWinding(
    [
      ...coatCurvePts,
      { x: innerX, y: p3.y - inkBorder },
      { x: innerX, y: p0.y + 0.8 },
    ],
    true,
  );

  return { inkPatch, coatPatch };
}

/**
 * Cleanly unions a pair of `(inkPatch, coatPatch)` polygons into an existing `BakedVectorFrame`
 * (single simple outer contour, 100% safe for `fillRule="evenodd"`).
 */
export function unionBackPatchIntoFrame(
  frame: BakedVectorFrame,
  patch: { inkPatch: Vec2[]; coatPatch: Vec2[] },
): BakedVectorFrame {
  const inkRings = parsePathToRings(frame.ink, 5);
  let mergedInk: Vec2[][] = [];
  if (inkRings.length > 0) {
    let bestIdx = 0;
    let bestArea = 0;
    inkRings.forEach((r, idx) => {
      const a = Math.abs(signedArea(r));
      if (a > bestArea) {
        bestArea = a;
        bestIdx = idx;
      }
    });
    const u = unionTwoSimplePolygons(inkRings[bestIdx], patch.inkPatch);
    inkRings.forEach((r, idx) => {
      if (idx === bestIdx) mergedInk.push(...u);
      else mergedInk.push(r);
    });
  } else {
    mergedInk = [patch.inkPatch];
  }

  const coatRings = parsePathToRings(frame.coat, 5);
  let activeCoat: Vec2[] | null = patch.coatPatch;
  const mergedCoat: Vec2[][] = [];
  for (const r of coatRings) {
    if (activeCoat) {
      const u = unionTwoSimplePolygons(r, activeCoat);
      if (u.length === 1) {
        activeCoat = u[0];
        continue;
      }
    }
    mergedCoat.push(r);
  }
  if (activeCoat) mergedCoat.push(activeCoat);

  return {
    ...frame,
    ink: ringsToSvgPath(mergedInk, 0.22),
    coat: ringsToSvgPath(mergedCoat, 0.22),
  };
}

/**
 * Attaches a silky vector tail cleanly onto a frame whose old tail was ALREADY stripped
 * (e.g. via raster morphological opening) — NEVER calls `clipRingHalfPlane`!
 */
export function attachSilkyTailOnly(
  frame: BakedVectorFrame,
  opts: {
    spine: Vec2[];
    inkRadiusBase: number;
    inkRadiusTip: number;
    inkBorder: number;
  },
): BakedVectorFrame {
  const tailInkRing = expandSpineToRing(opts.spine, opts.inkRadiusBase, opts.inkRadiusTip);
  const coatBase = Math.max(1.5, opts.inkRadiusBase - opts.inkBorder);
  const coatTip = Math.max(1.4, opts.inkRadiusTip - opts.inkBorder);
  const tailCoatRing = expandSpineToRing(opts.spine, coatBase, coatTip);

  const inkRings = parsePathToRings(frame.ink, 5).filter(
    (r) => r.length >= 3 && Math.abs(signedArea(r)) > 6,
  );
  let mergedInk: Vec2[][] = [];
  if (inkRings.length > 0) {
    let bestIdx = 0;
    let bestArea = 0;
    inkRings.forEach((r, idx) => {
      const a = Math.abs(signedArea(r));
      if (a > bestArea) {
        bestArea = a;
        bestIdx = idx;
      }
    });
    const u = unionTwoSimplePolygons(inkRings[bestIdx], tailInkRing);
    inkRings.forEach((r, idx) => {
      if (idx === bestIdx) mergedInk.push(...u);
      else mergedInk.push(r);
    });
  } else {
    mergedInk = [tailInkRing];
  }

  const coatRings = parsePathToRings(frame.coat, 5).filter(
    (r) => r.length >= 3 && Math.abs(signedArea(r)) > 4,
  );
  let activeTailCoat: Vec2[] | null = tailCoatRing;
  const mergedCoat: Vec2[][] = [];
  for (const r of coatRings) {
    if (activeTailCoat) {
      const u = unionTwoSimplePolygons(r, activeTailCoat);
      if (u.length === 1) {
        activeTailCoat = u[0];
        continue;
      }
    }
    mergedCoat.push(r);
  }
  if (activeTailCoat) mergedCoat.push(activeTailCoat);

  return {
    ...frame,
    ink: ringsToSvgPath(mergedInk, 0.22),
    coat: ringsToSvgPath(mergedCoat, 0.22),
  };
}

