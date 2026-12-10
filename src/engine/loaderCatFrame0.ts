/**
 * Pure Vector Geometry Builder for Idle (Loader Cat) Frame 0 & Smooth Tail-Curl Settle-In Frames.
 *
 * Extracts the exact native SVG shapes of `Loader_cat_f29c67a5.json` at t=0 (frame 0),
 * maps them through `IDLE_LOADER_VIEWBOX` (`26 19 240 150`) and mirrors them to canonical
 * right-facing `0 0 240 150` baked frame space so that every transition into Idle
 * (`walking-to-idle`, `running-to-idle`, `landing`) lands on the 100% exact first frame
 * of Idle (Loader Cat) with matching scale, paw baseline, silhouette, and curled S-tail.
 */

import type { BakedVectorFrame } from './animationSetBaker';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CubicTailSpec {
  p0: Vec2;
  c1: Vec2;
  c2: Vec2;
  p1: Vec2;
  c3: Vec2;
  c4: Vec2;
  p2: Vec2;
  c5: Vec2;
  c6: Vec2;
  p3: Vec2;
}

/**
 * Exact 16:10 viewBox for Idle (Loader Cat) in its native 280x200 Lottie space.
 * - 1:1 native pixel scale (`240 x 150`) matching all baked locomotion clips
 * - Horizontally centered on the sitting cat's body midpoint (`native x = 146 -> 120` in 240x150)
 * - Vertically aligned so paws rest at `y = 142.9` (matching baked sitting paws at `y = 143`)
 *   and ears top out at `y = 33.7` (matching baked sitting ears at `y = 34-35`)
 */
export const MATCHED_IDLE_LOADER_VIEWBOX = '26 19 240 150';

const VB_X = 26;
const VB_Y = 19;
const VB_W = 240;

/**
 * Maps a point from Loader Cat's native 280x200 left-facing space into canonical
 * right-facing `0 0 240 150` baked frame coordinates (exact inverse of `scaleX(-1)` in viewBox `26 19 240 150`).
 */
export function mapLoaderNativeToBakedRight(x: number, y: number): Vec2 {
  return {
    x: VB_X + VB_W - x, // 266 - x
    y: y - VB_Y, // y - 19
  };
}

function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
}

/**
 * Transforms an SVG path containing absolute M/L/C/Z commands from a Loader Cat layer's
 * local space (`+tx, +ty`) into right-facing `0 0 240 150` space.
 */
function mapLocalPathToBakedRight(d: string, tx: number, ty: number): string {
  const tokens = d.match(/[MLCZmlcz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return '';

  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'Z' || cmd === 'z') {
      out.push('Z');
      continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      const lx = Number(tokens[i++]);
      const ly = Number(tokens[i++]);
      const p = mapLoaderNativeToBakedRight(lx + tx, ly + ty);
      out.push(`${cmd}${fmt(p.x)} ${fmt(p.y)}`);
      continue;
    }
    if (cmd === 'C') {
      const coords: string[] = [];
      for (let k = 0; k < 3; k++) {
        const lx = Number(tokens[i++]);
        const ly = Number(tokens[i++]);
        const p = mapLoaderNativeToBakedRight(lx + tx, ly + ty);
        coords.push(`${fmt(p.x)} ${fmt(p.y)}`);
      }
      out.push(`C${coords.join(' ')}`);
    }
  }
  return out.join(' ');
}

function evalCubic1D(p0: number, c1: number, c2: number, p1: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * c1 + 3 * mt * t * t * c2 + t * t * t * p1;
}

function evalCubicDeriv1D(p0: number, c1: number, c2: number, p1: number, t: number): number {
  const mt = 1 - t;
  return 3 * mt * mt * (c1 - p0) + 6 * mt * t * (c2 - c1) + 3 * t * t * (p1 - c2);
}

/**
 * Exact Loader Cat Frame 0 (`t = 0%`) tail curve in native Queue local space
 * (before `translate(164.78, 130.31) scale(0.861, 0.812)`).
 */
export const LOADER_CAT_FRAME0_TAIL_LOCAL: CubicTailSpec = {
  p0: { x: 7.64, y: 18.5 },
  c1: { x: 7.64, y: 18.5 },
  c2: { x: 19.79, y: 29.78 },
  p1: { x: 27.32, y: 11.81 },
  c3: { x: 32.44, y: -0.39 },
  c4: { x: 12.76, y: -25.2 },
  p2: { x: 23.78, y: -35.04 },
  c5: { x: 33.54, y: -43.76 },
  c6: { x: 56.85, y: -35.04 },
  p3: { x: 46.61, y: -14.96 },
};

/**
 * Natural low-floor tail curve (matching `walkingToIdle` F25) in Queue local space,
 * parameterized with consistent orientation into Frame 0 so every interpolated frame
 * sweeps smoothly upward without forming a tip cusp.
 */
export const WALKING_SIT_TAIL_LOCAL: CubicTailSpec = {
  p0: { x: 7.64, y: 18.5 },
  c1: { x: 14, y: 22 },
  c2: { x: 30, y: 25 },
  p1: { x: 48, y: 23 },
  c3: { x: 60, y: 21 },
  c4: { x: 68, y: 16 },
  p2: { x: 74, y: 9 },
  c5: { x: 79, y: 3 },
  c6: { x: 84, y: -3 },
  p3: { x: 82, y: -11 },
};

/**
 * Natural low-U tail curve (matching `landing` F25) in Queue local space,
 * parameterized with consistent orientation into Frame 0 so every interpolated frame
 * sweeps smoothly upward without forming a tip cusp.
 */
export const LANDING_SIT_TAIL_LOCAL: CubicTailSpec = {
  p0: { x: 7.64, y: 18.5 },
  c1: { x: 14, y: 22 },
  c2: { x: 28, y: 24 },
  p1: { x: 44, y: 21 },
  c3: { x: 56, y: 18 },
  c4: { x: 62, y: 9 },
  p2: { x: 67, y: -2 },
  c5: { x: 71, y: -10 },
  c6: { x: 76, y: -17 },
  p3: { x: 71, y: -22 },
};

/**
 * Natural lifted-arc tail curve (matching `runningToIdle` F27) in Queue local space,
 * parameterized with consistent orientation into Frame 0 so every interpolated frame
 * sweeps smoothly into the curled '?' S-curve without forming a tip cusp.
 */
export const RUNNING_SIT_TAIL_LOCAL: CubicTailSpec = {
  p0: { x: 7.64, y: 18.5 },
  c1: { x: 14, y: 22 },
  c2: { x: 26, y: 23 },
  p1: { x: 39, y: 15 },
  c3: { x: 48, y: 8 },
  c4: { x: 46, y: -9 },
  p2: { x: 51, y: -21 },
  c5: { x: 56, y: -31 },
  c6: { x: 66, y: -33 },
  p3: { x: 61, y: -22 },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

export function interpolateTailSpec(from: CubicTailSpec, to: CubicTailSpec, t: number): CubicTailSpec {
  const u = Math.max(0, Math.min(1, t));
  return {
    p0: lerpVec(from.p0, to.p0, u),
    c1: lerpVec(from.c1, to.c1, u),
    c2: lerpVec(from.c2, to.c2, u),
    p1: lerpVec(from.p1, to.p1, u),
    c3: lerpVec(from.c3, to.c3, u),
    c4: lerpVec(from.c4, to.c4, u),
    p2: lerpVec(from.p2, to.p2, u),
    c5: lerpVec(from.c5, to.c5, u),
    c6: lerpVec(from.c6, to.c6, u),
    p3: lerpVec(from.p3, to.p3, u),
  };
}

function segmentIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return null;
  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (t > 1e-4 && t < 1 - 1e-4 && u > 1e-4 && u < 1 - 1e-4) {
    return { x: a.x + t * rX, y: a.y + t * rY };
  }
  return null;
}

/**
 * Checks whether a closed polygon ring has any proper self-intersection between non-adjacent edges.
 */
export function ringHasSelfIntersection(ring: Vec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (segmentIntersection(a, b, c, d)) return true;
    }
  }
  return false;
}

/**
 * Clips inner-bend self-intersection bowtie loops from a closed offset ring so
 * `fillRule="evenodd"` can never punch a pinhole on tight tail curls.
 */
function clipSelfIntersectionLoops(input: Vec2[]): Vec2[] {
  let ring = input.slice();
  for (let pass = 0; pass < 16; pass++) {
    const n = ring.length;
    if (n < 4) break;
    let found = false;
    for (let i = 0; i < n && !found; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const c = ring[j];
        const d = ring[(j + 1) % n];
        const hit = segmentIntersection(a, b, c, d);
        if (!hit) continue;
        // Split into two candidate loops and keep the larger main silhouette
        const loopA = [...ring.slice(0, i + 1), hit, ...ring.slice(j + 1)];
        const loopB = [hit, ...ring.slice(i + 1, j + 1)];
        const area = (pts: Vec2[]) => {
          let sum = 0;
          for (let k = 0; k < pts.length; k++) {
            const p = pts[k];
            const q = pts[(k + 1) % pts.length];
            sum += p.x * q.y - q.x * p.y;
          }
          return Math.abs(sum) * 0.5;
        };
        ring = area(loopA) >= area(loopB) ? loopA : loopB;
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  return ring;
}

/**
 * Builds the closed vertex ring for a Queue local-space cubic Bezier tail curve
 * expanded with `stroke-width = 13` and `stroke-linecap = round` in right-facing `0 0 240 150` space.
 */
export function buildExpandedTailOutlineRing(
  tail: CubicTailSpec,
  halfStrokeLocal = 6.5,
  samplesPerSegment = 16,
  bodyOffsetY = 0,
): Vec2[] {
  const segments: Array<[Vec2, Vec2, Vec2, Vec2]> = [
    [tail.p0, tail.c1, tail.c2, tail.p1],
    [tail.p1, tail.c3, tail.c4, tail.p2],
    [tail.p2, tail.c5, tail.c6, tail.p3],
  ];

  const queueTx = 164.78;
  const queueTy = 130.31;
  const queueSx = 0.861;
  const queueSy = 0.812;

  const toBaked = (lx: number, ly: number): Vec2 => {
    const p = mapLoaderNativeToBakedRight(queueTx + queueSx * lx, queueTy + queueSy * ly);
    return { x: p.x, y: p.y + bodyOffsetY };
  };

  const spine: Array<{ pt: Vec2; tx: number; ty: number; nx: number; ny: number; nativeX: number }> = [];

  for (let s = 0; s < segments.length; s++) {
    const [a, b, c, d] = segments[s];
    const startStep = s === 0 ? 0 : 1;
    for (let k = startStep; k <= samplesPerSegment; k++) {
      const t = k / samplesPerSegment;
      const lx = evalCubic1D(a.x, b.x, c.x, d.x, t);
      const ly = evalCubic1D(a.y, b.y, c.y, d.y, t);
      let dx = evalCubicDeriv1D(a.x, b.x, c.x, d.x, t);
      let dy = evalCubicDeriv1D(a.y, b.y, c.y, d.y, t);
      if (Math.hypot(dx, dy) < 1e-4) {
        const eps = t < 0.5 ? 0.02 : -0.02;
        const lx2 = evalCubic1D(a.x, b.x, c.x, d.x, t + eps);
        const ly2 = evalCubic1D(a.y, b.y, c.y, d.y, t + eps);
        dx = (lx2 - lx) * Math.sign(eps);
        dy = (ly2 - ly) * Math.sign(eps);
      }
      const len = Math.max(1e-5, Math.hypot(dx, dy));
      const tx = dx / len;
      const ty = dy / len;
      // Unit normal in local space (where stroke-width=13 is isotropic)
      const nx = -ty;
      const ny = tx;
      spine.push({
        pt: { x: lx, y: ly },
        tx,
        ty,
        nx,
        ny,
        nativeX: queueTx + queueSx * lx,
      });
    }
  }

  // Start cleanly at the outer hindquarters contour (nativeX ~ 179.0) so tail joins flush behind dark haunch
  let firstIdx = spine.findIndex((p) => p.nativeX >= 179.0);
  if (firstIdx < 0) firstIdx = 0;
  const trimmed = spine.slice(firstIdx);
  if (trimmed.length < 2) return [];

  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];

  for (const s of trimmed) {
    leftEdge.push(toBaked(s.pt.x + s.nx * halfStrokeLocal, s.pt.y + s.ny * halfStrokeLocal));
    rightEdge.push(toBaked(s.pt.x - s.nx * halfStrokeLocal, s.pt.y - s.ny * halfStrokeLocal));
  }

  // Semicircular round cap at the tail tip (end of curve) in local space
  const end = trimmed[trimmed.length - 1];
  const endAngle = Math.atan2(end.ny, end.nx);
  const tipCap: Vec2[] = [];
  const capSteps = 7;
  for (let i = 1; i < capSteps; i++) {
    const ang = endAngle - (Math.PI * i) / capSteps;
    tipCap.push(
      toBaked(
        end.pt.x + Math.cos(ang) * halfStrokeLocal,
        end.pt.y + Math.sin(ang) * halfStrokeLocal,
      ),
    );
  }

  const rawRing: Vec2[] = [
    ...leftEdge,
    ...tipCap,
    ...rightEdge.reverse(),
  ];

  return clipSelfIntersectionLoops(rawRing);
}

/**
 * Expands a Queue local-space cubic Bezier tail curve with `stroke-width = 13` and `stroke-linecap = round`
 * into an exact closed SVG outline polygon in right-facing `0 0 240 150` coordinates.
 *
 * Samples along the curve starting cleanly at the outer hindquarters contour (`native x >= 179.0`)
 * so the tail attaches seamlessly behind the dark haunch without painting over it.
 */
export function buildExpandedTailOutlinePath(
  tail: CubicTailSpec,
  halfStrokeLocal = 6.5,
  samplesPerSegment = 16,
  bodyOffsetY = 0,
): string {
  const ring = buildExpandedTailOutlineRing(tail, halfStrokeLocal, samplesPerSegment, bodyOffsetY);
  if (ring.length < 3) return '';
  const parts = ring.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`);
  parts.push('Z');
  return parts.join(' ');
}

// Exact Loader Cat Frame 0 static body layer paths (in each layer's native local space)
const OREILLE_GAUCHE_LOCAL =
  'M6.19,-12.9C6,-15.95 2.15,-17.02 0.68,-14.35L-7.61,-4.58L5.42,17.02C5.42,17.02 7.61,9.78 6.19,-12.9Z';
const OREILLE_DROITE_LOCAL =
  'M6.96,-2.14L1.45,-8.29C0.01,-10.98 -4.07,-9.95 -4.07,-6.9L-6.96,10.98L6.96,-2.14Z';
const ARRIERE_TRAIN_LOCAL =
  'M30.13,34.36C32.88,27.22 34.42,18.99 34.34,10.25C34.1,-16.58 18.46,-38.3 -0.4,-38.03C-19.22,-37.75 -34.42,-15.96 -34.42,10.89C-34.42,19.41 -32.89,27.42 -30.2,34.4C-29.26,36.82 -27.45,38.3 -25.51,38.3L25.43,38.3C27.39,38.3 29.2,36.8 30.13,34.36Z';
const CORPS_LOCAL =
  'M0,49.47L0,49.47C-12.49,49.47 -22.71,39.25 -22.71,26.76L-22.71,-29.7C-22.71,-42.19 -12.49,-52.41 0,-52.41C12.49,-52.41 22.71,-42.19 22.71,-29.7L22.71,34.87C22.71,45.66 12.95,37.89 12.95,42.41C12.95,52.41 3.96,48.84 0,49.47Z';
const PATTE_DROITE_LOCAL =
  'M3.75,4.03C5.06,3.19 5.89,1.92 5.89,0.49C5.89,-2.04 3.25,-4.09 0,-4.09C-3.25,-4.09 -5.89,-2.04 -5.89,0.49C-5.89,1.76 -4.98,3.26 -3.91,4.09L3.75,4.03Z';
const VENTRE_BLANC_LOCAL =
  'M-3.95,9.75C-3.95,9.75 -0.51,8 -2.12,4.34C-2.66,3.02 -4.02,2.52 -4.02,2.52L-1.48,-9.23C-1.38,-9.71 -0.71,-9.75 -0.55,-9.28C0.25,-6.87 1.86,-2.42 3.82,0.75C4.02,1.06 3.82,1.46 3.45,1.48C2.32,1.53 0.41,1.89 0,3.69C-0.41,5.48 0.13,9.16 2.03,9.74L-3.95,9.75Z';
const COLLIER_BLANC_LOCAL =
  'M10.42,-10.55C11.06,-12.1 11.36,-13.78 11.11,-15.44C10.22,-21.54 7.34,-35.72 -0.36,-37.77C-10.21,-40.4 -11.36,-23.99 -9.72,-12.99C-8.08,-1.99 -5.28,-7.74 -4.13,10.81C-2.99,29.36 -2.38,36.27 -3.19,38.32C-3.67,39.53 -4.96,40.35 -4.96,40.35L8.84,40.4C8.84,40.4 6.2,38.38 6.04,33.46C5.89,28.84 5.59,1.15 10.42,-10.55Z';
const MUSEAU_LOCAL =
  'M1.08,-0.35C-1.08,-1.63 -3.83,-0.51 -2.14,0.56C-0.45,1.63 3.83,1.28 1.08,-0.35Z';

/**
 * Exact shadow tuple `[cx, cy, rx, ry]` of Idle (Loader Cat) mapped into `0 0 240 150`
 * (right-facing, matching `IDLE_LOADER_VIEWBOX = '26 19 240 150'`).
 */
export const LOADER_CAT_FRAME0_SHADOW: [number, number, number, number] = [123.5, 138, 40.3, 5.3];

/**
 * Builds a pure-SVG 5-layer `BakedVectorFrame` matching Idle (Loader Cat)'s exact body,
 * ears, hindquarters, white chest, front paw, snout, and ground shadow, with a caller-provided
 * tail curve (defaults to exact Frame 0 curled S-tail).
 */
export function buildLoaderCatBakedFrame(
  frameNumber: number,
  tailLocal: CubicTailSpec = LOADER_CAT_FRAME0_TAIL_LOCAL,
  options?: { headSettleY?: number },
): BakedVectorFrame {
  const dy = options?.headSettleY ?? 0;
  const backEar = mapLocalPathToBakedRight(OREILLE_GAUCHE_LOCAL, 156.59, 69.79 + dy);
  const frontEar = mapLocalPathToBakedRight(OREILLE_DROITE_LOCAL, 132.43, 63.71 + dy);
  const haunch = mapLocalPathToBakedRight(ARRIERE_TRAIN_LOCAL, 145.81, 123.6);
  const corps = mapLocalPathToBakedRight(CORPS_LOCAL, 140.31, 112.47 + dy * 0.5);
  const frontPaw = mapLocalPathToBakedRight(PATTE_DROITE_LOCAL, 125.27, 157.85);
  const bellyFold = mapLocalPathToBakedRight(VENTRE_BLANC_LOCAL, 153.8, 152.17);
  const chestBib = mapLocalPathToBakedRight(COLLIER_BLANC_LOCAL, 133.98, 121.55 + dy * 0.35);
  const nose = mapLocalPathToBakedRight(MUSEAU_LOCAL, 137.44, 69.22 + dy);
  const tailOutline = buildExpandedTailOutlinePath(tailLocal);

  // `ink` renders first (dark #212736): ears + haunch + corps backing (so evenodd nose cutout reveals dark snout)
  const ink = [backEar, frontEar, haunch, corps].join(' ');
  // `coat` renders second (#3B4254): main body (with evenodd snout cutout) + front paw + curled tail
  const coat = [corps, nose, frontPaw, tailOutline].join(' ');
  // `belly` renders third (#F1F4F8): exact white chest bib + lower belly notch
  const belly = [chestBib, bellyFold].join(' ');

  return {
    n: frameNumber,
    sh: [...LOADER_CAT_FRAME0_SHADOW],
    ink,
    coat,
    belly,
  };
}

/**
 * Exact BakedVectorFrame representing Frame 0 (t=0s) of Idle (Loader Cat) in `0 0 240 150` space.
 */
export const EXACT_IDLE_LOADER_FRAME0: BakedVectorFrame = buildLoaderCatBakedFrame(
  30,
  LOADER_CAT_FRAME0_TAIL_LOCAL,
);
