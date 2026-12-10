/**
 * Pure TypeScript 4-Beat Quadruped Feline Walk Cycle Cel-Vector Synthesizer
 *
 * Generates a seamless 16-frame pure-SVG BakedAnimationClip (`240×150` viewBox,
 * 5-layer Ink-First Cel format) matching the Eyeless Cat's exact silhouette,
 * proportions, tuxedo chest/belly, ears, and palette while animating ALL FOUR LEGS
 * through a genuine 4-beat lateral-sequence feline walk cycle (zero foot-skate).
 */

import {
  bakeCelCellToVectorFrame,
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedVectorFrame,
} from './animationSetBaker';

interface Vec2 {
  x: number;
  y: number;
}

interface RGBA {
  r: number;
  g: number;
  b: number;
}

const INK_RGB: RGBA = { r: 33, g: 39, b: 54 }; // #212736
const COAT_RGB: RGBA = { r: 62, g: 70, b: 89 }; // ~#3E4659 (cleanly above ink threshold)
const BELLY_RGB: RGBA = { r: 242, g: 245, b: 249 }; // #F2F5F9
const EAR_RGB: RGBA = { r: 129, g: 118, b: 136 }; // #817688 (r > g for mauve inner ear)
const SHADOW_RGB: RGBA = { r: 202, g: 208, b: 224 }; // #CAD0E0

const FLOOR_Y = 138;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function evalQuad(p0: Vec2, p1: Vec2, p2: Vec2, t: number): { pt: Vec2; tan: Vec2 } {
  const mt = 1 - t;
  const x = mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x;
  const y = mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y;
  const dx = 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  return { pt: { x, y }, tan: { x: dx / len, y: dy / len } };
}

function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): { pt: Vec2; tan: Vec2 } {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const x = mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x;
  const y = mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y;
  const dx = 3 * mt2 * (p1.x - p0.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t2 * (p3.x - p2.x);
  const dy = 3 * mt2 * (p1.y - p0.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t2 * (p3.y - p2.y);
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  return { pt: { x, y }, tan: { x: dx / len, y: dy / len } };
}

function sampleCubicChain(segments: Array<[Vec2, Vec2, Vec2, Vec2]>, stepsPerSeg = 18): Vec2[] {
  const pts: Vec2[] = [];
  for (let s = 0; s < segments.length; s++) {
    const [p0, p1, p2, p3] = segments[s];
    const start = s === 0 ? 0 : 1;
    for (let i = start; i <= stepsPerSeg; i++) {
      pts.push(evalCubic(p0, p1, p2, p3, i / stepsPerSeg).pt);
    }
  }
  return pts;
}

/**
 * Analytic 2-bone Inverse Kinematics solver in 2D viewBox space (+X right, +Y down).
 * `bendSign = +1` bends the mid-joint toward `-X` (anatomical feline elbow & hock when facing right).
 */
function solveTwoBoneIk(
  root: Vec2,
  target: Vec2,
  len1: number,
  len2: number,
  bendSign: 1 | -1 = 1,
): { mid: Vec2; end: Vec2 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(len1 - len2) + 0.8;
  const maxDist = len1 + len2 - 0.35;
  const dist = clamp(rawDist, minDist, maxDist);

  const baseAngle = Math.atan2(dy, dx);
  const cosA = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
  const alpha = Math.acos(cosA);
  const jointAngle = baseAngle + bendSign * alpha;

  const mid: Vec2 = {
    x: root.x + Math.cos(jointAngle) * len1,
    y: root.y + Math.sin(jointAngle) * len1,
  };
  const scale = rawDist > 1e-4 ? dist / rawDist : 1;
  const end: Vec2 =
    rawDist > maxDist
      ? { x: root.x + dx * scale, y: root.y + dy * scale }
      : { x: target.x, y: target.y };

  return { mid, end };
}

/**
 * 4-beat feline paw trajectory:
 *  - Stance [0..stanceFraction]: paw glides linearly backward at exact constant ground velocity on y = FLOOR_Y (zero foot-skate!)
 *  - Swing  [stanceFraction..1]: paw lifts cleanly, relaxes wrist/ankle softly, swings far forward, and plants cleanly on FLOOR_Y.
 */
export function sampleWalkPawTarget(
  anchorX: number,
  phase: number,
  strideLength: number,
  liftHeight: number,
  stanceFraction = 0.60,
): { x: number; y: number; swingCurl: number; swingPhase: number; isGrounded: boolean } {
  const u = ((phase % 1) + 1) % 1;
  if (u < stanceFraction) {
    const s = u / stanceFraction;
    const x = anchorX + (0.5 - s) * strideLength;
    return { x, y: FLOOR_Y, swingCurl: 0, swingPhase: 0, isGrounded: true };
  }
  const w = (u - stanceFraction) / (1 - stanceFraction);
  const smoothW = 0.5 - 0.5 * Math.cos(Math.PI * w);
  const x = anchorX + (-0.5 + smoothW) * strideLength;
  const liftU = Math.pow(w, 0.85);
  const arc = Math.sin(Math.PI * liftU);
  const lift = Math.pow(arc, 1.05) * liftHeight;
  return {
    x,
    y: Math.min(FLOOR_Y, FLOOR_Y - lift),
    swingCurl: arc,
    swingPhase: w,
    isGrounded: false,
  };
}

class CelCanvas {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly rgba: Uint8ClampedArray;

  constructor(viewW: number, viewH: number, scale = 2) {
    this.scale = scale;
    this.width = Math.round(viewW * scale);
    this.height = Math.round(viewH * scale);
    this.rgba = new Uint8ClampedArray(this.width * this.height * 4);
    this.rgba.fill(255);
  }

  private setPx(x: number, y: number, col: RGBA): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    const o = (y * this.width + x) * 4;
    this.rgba[o] = col.r;
    this.rgba[o + 1] = col.g;
    this.rgba[o + 2] = col.b;
    this.rgba[o + 3] = 255;
  }

  fillEllipse(cx: number, cy: number, rx: number, ry: number, col: RGBA): void {
    const scx = cx * this.scale;
    const scy = cy * this.scale;
    const srx = rx * this.scale;
    const sry = ry * this.scale;
    const x0 = Math.max(0, Math.floor(scx - srx - 1));
    const x1 = Math.min(this.width - 1, Math.ceil(scx + srx + 1));
    const y0 = Math.max(0, Math.floor(scy - sry - 1));
    const y1 = Math.min(this.height - 1, Math.ceil(scy + sry + 1));
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - scy) / sry;
      const dy2 = dy * dy;
      if (dy2 > 1) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - scx) / srx;
        if (dx * dx + dy2 <= 1) this.setPx(x, y, col);
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, col: RGBA): void {
    this.fillEllipse(cx, cy, r, r, col);
  }

  fillPolygon(pts: Vec2[], col: RGBA): void {
    if (pts.length < 3) return;
    const s = this.scale;
    const n = pts.length;
    const sx = new Float64Array(n);
    const sy = new Float64Array(n);
    let minY = this.height;
    let maxY = 0;
    for (let i = 0; i < n; i++) {
      sx[i] = pts[i].x * s;
      sy[i] = pts[i].y * s;
      if (sy[i] < minY) minY = sy[i];
      if (sy[i] > maxY) maxY = sy[i];
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.height - 1, Math.ceil(maxY));
    const xs: number[] = [];

    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      xs.length = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = sy[i];
        const yj = sy[j];
        if ((yi > py) !== (yj > py)) {
          xs.push(sx[j] + ((py - yj) * (sx[i] - sx[j])) / (yi - yj));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xStart = Math.max(0, Math.ceil(xs[k] - 0.5));
        const xEnd = Math.min(this.width - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = xStart; x <= xEnd; x++) {
          this.setPx(x, y, col);
        }
      }
    }
  }

  strokePolyline(pts: Vec2[], radius: number, col: RGBA, closed = false): void {
    if (pts.length < 2) return;
    const s = this.scale;
    const sr = Math.max(0.6, radius * s);
    const sr2 = sr * sr;
    const count = closed ? pts.length : pts.length - 1;

    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ax = a.x * s;
      const ay = a.y * s;
      const bx = b.x * s;
      const by = b.y * s;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;

      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - sr - 1));
      const x1 = Math.min(this.width - 1, Math.ceil(Math.max(ax, bx) + sr + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - sr - 1));
      const y1 = Math.min(this.height - 1, Math.ceil(Math.max(ay, by) + sr + 1));

      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const t = lenSq > 1e-6 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
          const cx = ax + t * dx;
          const cy = ay + t * dy;
          const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
          if (d2 <= sr2) this.setPx(x, y, col);
        }
      }
    }
  }

  drawCelPolygon(pts: Vec2[], fill: RGBA, outlineRadius = 1.15, outlineCol = INK_RGB): void {
    if (outlineRadius > 0) {
      this.strokePolyline(pts, outlineRadius, outlineCol, true);
    }
    this.fillPolygon(pts, fill);
  }
}

/**
 * Builds a plush, soft-booted feline leg polygon matching `walk.jpeg` & `idleToWalking f30`
 * (full curved thigh/shoulder tapering gently into a plump rounded feline paw).
 */
function buildFelineLegPolygon(
  root: Vec2,
  ikMid: Vec2,
  paw: Vec2,
  opts: {
    rTopFront: number;
    rTopBack: number;
    rAnkle: number;
    pawToeForward: number;
    swingCurl: number;
    swingPhase: number;
    isHind: boolean;
    bendWeight: number;
  },
): { poly: Vec2[]; outerOutline: Vec2[]; crease: Vec2[] } {
  const soleY = Math.min(FLOOR_Y, paw.y);
  const droop = opts.swingCurl * (1 - opts.swingPhase * 0.45);
  const ankle: Vec2 = {
    x: paw.x - 0.8 - droop * 1.4,
    y: soleY - 4.6,
  };
  const chordMid = lerpVec(root, ankle, 0.5);
  const ctrl: Vec2 = {
    x: lerp(chordMid.x, ikMid.x, opts.bendWeight),
    y: lerp(chordMid.y, ikMid.y, opts.bendWeight),
  };

  const steps = 16;
  const frontPts: Vec2[] = [];
  const backPts: Vec2[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sample = evalQuad(root, ctrl, ankle, t);
    const ease = Math.pow(0.5 - 0.5 * Math.cos(Math.PI * t), 0.86);
    const haunchBump = opts.isHind ? Math.sin(Math.PI * clamp(t / 0.58, 0, 1)) * 2.8 : 0;
    const rFront = lerp(opts.rTopFront, opts.rAnkle, ease) + haunchBump * 0.55;
    const rBack = lerp(opts.rTopBack, opts.rAnkle, ease) + haunchBump;
    const backNx = -sample.tan.y;
    const backNy = sample.tan.x;
    backPts.push({ x: sample.pt.x + backNx * rBack, y: sample.pt.y + backNy * rBack });
    frontPts.push({ x: sample.pt.x - backNx * rFront, y: sample.pt.y - backNy * rFront });
  }

  const startSample = evalQuad(root, ctrl, ankle, 0);
  const capR = Math.max(opts.rTopFront, opts.rTopBack) * 0.52;
  const topCap: Vec2[] = [];
  for (let k = 1; k < 5; k++) {
    const t = k / 5;
    topCap.push(
      evalQuad(
        backPts[0],
        { x: root.x - startSample.tan.x * capR, y: root.y - startSample.tan.y * capR },
        frontPts[0],
        t,
      ).pt,
    );
  }

  // Plump rounded plush cat paw matching idleToWalking f30 & walk.jpeg
  const aFront = frontPts[steps];
  const aBack = backPts[steps];
  const toeReach = opts.rAnkle + opts.pawToeForward * (1 - droop * 0.4);
  const toeDrop = droop * 2.0;
  const toeX = Math.max(aFront.x + 1.4, paw.x + toeReach);
  const heelX = Math.min(aBack.x - 0.3, paw.x - opts.rAnkle * 0.9);
  const pawCurve = sampleCubicChain(
    [
      [
        aFront,
        { x: toeX + 1.0, y: aFront.y + 1.0 + toeDrop * 0.5 },
        { x: toeX + 0.9, y: soleY + 0.3 + toeDrop },
        { x: (toeX + heelX) * 0.5 + 0.6, y: soleY + 0.25 + toeDrop * 0.35 },
      ],
      [
        { x: (toeX + heelX) * 0.5 + 0.6, y: soleY + 0.25 + toeDrop * 0.35 },
        { x: heelX - 0.8, y: soleY + 0.3 },
        { x: heelX - 1.0, y: aBack.y + 1.4 },
        aBack,
      ],
    ],
    8,
  );

  const poly: Vec2[] = [
    ...backPts.slice(0, 1),
    ...topCap,
    ...frontPts,
    ...pawCurve.slice(1, -1),
    ...[...backPts].reverse(),
  ];

  return { poly, outerOutline: [], crease: [] };
}

function buildTailPolygon(base: Vec2, c1: Vec2, c2: Vec2, tip: Vec2, rRoot: number, rTip: number): Vec2[] {
  const steps = 20;
  const topPts: Vec2[] = [];
  const botPts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = evalCubic(base, c1, c2, tip, t);
    // Plush, thick velvety cat tail tapering gently to a round bulbous tip
    const r = lerp(rRoot, rTip, Math.pow(t, 0.72));
    const nx = -s.tan.y;
    const ny = s.tan.x;
    topPts.push({ x: s.pt.x + nx * r, y: s.pt.y + ny * r });
    botPts.push({ x: s.pt.x - nx * r, y: s.pt.y - ny * r });
  }
  const endS = evalCubic(base, c1, c2, tip, 1);
  const tanA = Math.atan2(endS.tan.y, endS.tan.x);
  const cap: Vec2[] = [];
  for (let k = 1; k < 8; k++) {
    const theta = tanA + Math.PI * 0.5 - (k / 8) * Math.PI;
    cap.push({ x: tip.x + Math.cos(theta) * rTip, y: tip.y + Math.sin(theta) * rTip });
  }
  return [...topPts, ...cap, ...botPts.reverse()];
}

function rotateAround(pt: Vec2, pivot: Vec2, deg: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = pt.x - pivot.x;
  const dy = pt.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

/**
 * Renders one frame of the 4-beat Eyeless Cat walk cycle onto a supersampled CelCanvas
 * calibrated 1:1 (scaleMultiplier = 1.0) to `walk.jpeg`, `idleToWalking f30`,
 * `walkingToIdle f01`, and `runningToWalking f30` in exact `240×150` viewBox coordinates:
 *  - Soft, gentle, low-domed plush back flowing seamlessly into a FULL, ROUNDED feline rump/ass
 *  - Thick curved J-swoop tail emerging smoothly from the rounded ass
 *  - Chubby, round, low-set Eyeless Cat face with plump cheeks, soft shorter ears, & tiny dash nose
 *  - Crisp enclosed white tuxedo chest & belly crescent (zero background flood-fill bleed!)
 *  - All 4 plush feline legs animating cleanly through a 4-beat lateral-sequence walk (zero foot-skate)
 */
export function renderWalkCycleFrameRgba(
  phaseU: number,
  scale = 2,
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const u = ((phaseU % 1) + 1) % 1;
  const canvas = new CelCanvas(240, 150, scale);

  // Gentle organic quadruped walk rhythm
  const bobY = -Math.cos(4 * Math.PI * u) * 1.25;
  const shoulderLift = Math.sin(2 * Math.PI * (u + 0.18)) * 0.9 + bobY * 0.5;
  const hipLift = Math.sin(2 * Math.PI * (u - 0.32)) * 1.15 + bobY * 0.55;
  const headBobY = bobY * 0.35;
  const headPitchDeg = Math.sin(4 * Math.PI * u - 0.4) * 1.1;

  // Classic 4-beat lateral-sequence feline walk:
  // Back-Far (0.00) -> Front-Far (0.25) -> Back-Near (0.50) -> Front-Near (0.75)
  const frontStride = 44;
  const backStride = 42;
  const frontLift = 11.5;
  const backLift = 10.5;
  const stanceFrac = 0.60;

  const backFarPaw = sampleWalkPawTarget(90, u + 0.0, backStride, backLift, stanceFrac);
  const frontFarPaw = sampleWalkPawTarget(156, u + 0.25, frontStride, frontLift, stanceFrac);
  const backNearPaw = sampleWalkPawTarget(78, u + 0.5, backStride, backLift, stanceFrac);
  const frontNearPaw = sampleWalkPawTarget(142, u + 0.75, frontStride, frontLift, stanceFrac);

  // Soft ground shadow calibrated 1:1 with idleToWalking f30 (~[118, 138, 62, 4.8])
  const minPawX = Math.min(backFarPaw.x, backNearPaw.x, frontFarPaw.x, frontNearPaw.x);
  const maxPawX = Math.max(backFarPaw.x, backNearPaw.x, frontFarPaw.x, frontNearPaw.x);
  const shadowRx = clamp((maxPawX - minPawX) * 0.56 + 18, 59, 65);
  canvas.fillEllipse(118, FLOOR_Y, shadowRx, 4.8, SHADOW_RGB);

  // Limb roots anchored deep inside the plump feline haunch & chest
  const backFarRoot: Vec2 = { x: 92, y: 97 + hipLift };
  const frontFarRoot: Vec2 = { x: 155, y: 97 + shoulderLift };
  const backNearRoot: Vec2 = { x: 78, y: 93 + hipLift };
  const frontNearRoot: Vec2 = { x: 141, y: 96 + shoulderLift };

  const bfIk = solveTwoBoneIk(backFarRoot, backFarPaw, 22.5, 23.0, 1);
  const ffIk = solveTwoBoneIk(frontFarRoot, frontFarPaw, 22.5, 23.0, 1);
  const bnIk = solveTwoBoneIk(backNearRoot, backNearPaw, 23.8, 24.0, 1);
  const fnIk = solveTwoBoneIk(frontNearRoot, frontNearPaw, 22.8, 23.2, 1);

  const bfLeg = buildFelineLegPolygon(backFarRoot, bfIk.mid, bfIk.end, {
    rTopFront: 11.4,
    rTopBack: 11.0,
    rAnkle: 5.2,
    pawToeForward: 4.5,
    swingCurl: backFarPaw.swingCurl,
    swingPhase: backFarPaw.swingPhase,
    isHind: true,
    bendWeight: 0.64,
  });

  const ffLeg = buildFelineLegPolygon(frontFarRoot, ffIk.mid, ffIk.end, {
    rTopFront: 9.0,
    rTopBack: 8.8,
    rAnkle: 5.1,
    pawToeForward: 4.4,
    swingCurl: frontFarPaw.swingCurl,
    swingPhase: frontFarPaw.swingPhase,
    isHind: false,
    bendWeight: 0.42,
  });

  const bnLeg = buildFelineLegPolygon(backNearRoot, bnIk.mid, bnIk.end, {
    rTopFront: 13.8,
    rTopBack: 13.2,
    rAnkle: 5.5,
    pawToeForward: 4.7,
    swingCurl: backNearPaw.swingCurl,
    swingPhase: backNearPaw.swingPhase,
    isHind: true,
    bendWeight: 0.65,
  });

  const fnLeg = buildFelineLegPolygon(frontNearRoot, fnIk.mid, fnIk.end, {
    rTopFront: 10.2,
    rTopBack: 9.8,
    rAnkle: 5.4,
    pawToeForward: 4.6,
    swingCurl: frontNearPaw.swingCurl,
    swingPhase: frontNearPaw.swingPhase,
    isHind: false,
    bendWeight: 0.44,
  });

  // 1. FAR-SIDE LEGS (deep navy-ink behind torso & white tuxedo chest — exact walk.jpeg depth)
  canvas.fillPolygon(bfLeg.poly, INK_RGB);
  canvas.fillPolygon(ffLeg.poly, INK_RGB);

  // 2. PLUSH THICK J-SWOOP TAIL (calibrated 1:1 to idleToWalking f30, runningToWalking f30, and walk.jpeg!)
  // Reference slices: x=20:[100..111], x=30:[100..112], x=40:[101..112], x=50:[92..111], x=60:[80..98]
  const tailWave1 = Math.sin(2 * Math.PI * u - 0.6) * 2.2;
  const tailWave2 = Math.sin(2 * Math.PI * u - 1.6) * 3.4;
  const tailBase: Vec2 = { x: 75, y: 81.5 + hipLift };
  const tailC1: Vec2 = { x: 54, y: 95 + hipLift + tailWave1 * 0.4 };
  const tailC2: Vec2 = { x: 38, y: 113 + tailWave1 * 0.6 };
  const tailTip: Vec2 = { x: 22, y: 103 + tailWave2 };
  const tailPoly = buildTailPolygon(tailBase, tailC1, tailC2, tailTip, 7.2, 5.6);

  // 3. PLUMP, FULL, LOW-DOMED TORSO WITH SUPER ROUND SLOPING RUMP/ASS (exact match to idleToWalking f30 & walk.jpeg!)
  const torsoPoly = sampleCubicChain([
    // Thick plush horizontal shoulder-to-back flow (gentle soft dome, NO camel hump!)
    [
      { x: 152, y: 65.0 + shoulderLift * 0.5 },
      { x: 138, y: 65.4 + shoulderLift * 0.55 },
      { x: 120, y: 61.6 + bobY * 0.65 },
      { x: 103, y: 61.8 + hipLift * 0.7 },
    ],
    // FULL, SILKY, CONTINUOUS ROUNDED FELINE RUMP/ASS sloping smoothly straight into tail & thigh!
    [
      { x: 103, y: 61.8 + hipLift * 0.7 },
      { x: 85, y: 62.0 + hipLift * 0.85 },
      { x: 71, y: 68.5 + hipLift * 0.92 },
      { x: 64, y: 86.5 + hipLift },
    ],
    // Broad plush lower haunch wrapping smoothly around hind thigh into deep underbelly
    [
      { x: 64, y: 86.5 + hipLift },
      { x: 61, y: 101.0 + hipLift },
      { x: 74, y: 111.5 + hipLift * 0.8 },
      { x: 96, y: 112.0 + bobY },
    ],
    // Plump sweeping belly & full chest
    [
      { x: 96, y: 112.0 + bobY },
      { x: 124, y: 113.2 + bobY },
      { x: 154, y: 112.0 + shoulderLift },
      { x: 171, y: 101.0 + shoulderLift },
    ],
    // Full rounded chest sweeping right up into the chubby lower cheek
    [
      { x: 171, y: 101.0 + shoulderLift },
      { x: 180, y: 94.5 + shoulderLift * 0.7 },
      { x: 183, y: 83.0 + headBobY },
      { x: 174, y: 69.5 + headBobY },
    ],
    [
      { x: 174, y: 69.5 + headBobY },
      { x: 167, y: 64.5 + headBobY },
      { x: 160, y: 64.5 + shoulderLift * 0.5 },
      { x: 152, y: 65.0 + shoulderLift * 0.5 },
    ],
  ]);

  canvas.fillPolygon(tailPoly, COAT_RGB);
  canvas.fillPolygon(torsoPoly, COAT_RGB);
  // Subtle interior rump-to-tail weld tucked cleanly INSIDE the silhouette (zero bump!)
  canvas.fillEllipse(71.5, 84.5 + hipLift, 8.0, 7.2, COAT_RGB);

  // 4. ENCLOSED WHITE TUXEDO CHEST & BELLY CRESCENT (1.8px safely inside torso coat rim so zero background bleed!)
  // Matches idleToWalking f30 belly slices: x=96..171, y=90..110!
  const bellyPoly = sampleCubicChain([
    // Upper-front chest tucked cleanly inside the plump cheek & outer chest edge
    [
      { x: 172.0, y: 89.2 + headBobY },
      { x: 170.8, y: 97.5 + shoulderLift },
      { x: 162.5, y: 106.5 + shoulderLift },
      { x: 146.0, y: 109.8 + bobY },
    ],
    // Smooth lower belly curve safely ~2px above torso outer rim
    [
      { x: 146.0, y: 109.8 + bobY },
      { x: 127.0, y: 111.2 + bobY },
      { x: 109.0, y: 109.5 + bobY },
      { x: 96.0, y: 106.2 + hipLift * 0.7 },
    ],
    // Soft inner tuxedo crescent curve (wider across chest, tapering gently along belly)
    [
      { x: 96.0, y: 106.2 + hipLift * 0.7 },
      { x: 108.0, y: 101.8 + bobY },
      { x: 128.0, y: 103.5 + bobY },
      { x: 146.0, y: 100.8 + shoulderLift * 0.8 },
    ],
    [
      { x: 146.0, y: 100.8 + shoulderLift * 0.8 },
      { x: 157.5, y: 98.2 + shoulderLift * 0.8 },
      { x: 165.0, y: 92.8 + headBobY },
      { x: 172.0, y: 89.2 + headBobY },
    ],
  ]);
  // Subtle coat/ink framing behind belly rim ensures crisp enclosed tuxedo white in baked vector trace
  canvas.strokePolyline(bellyPoly, 1.4, COAT_RGB, true);
  canvas.fillPolygon(bellyPoly, BELLY_RGB);

  // 5. CHUBBY, ROUND, LOW-SET EYELESS CAT HEAD + SOFT SHORTER EARS (exact idleToWalking f30 & walk.jpeg!)
  // Reference head box: x=150..193.5, crown y=55, cheeks y=88..91, ears peaks y=47..48.5!
  const headPivot: Vec2 = { x: 170, y: 74 + headBobY };
  const xform = (pts: Vec2[]) => pts.map((p) => rotateAround(p, headPivot, headPitchDeg));

  // Far ear: short, soft-tipped rounded cat triangle (peak x=181, y=48.2)
  const farEarPoly = xform(
    sampleCubicChain([
      [
        { x: 172.0, y: 58.0 + headBobY },
        { x: 175.5, y: 52.0 + headBobY },
        { x: 179.0, y: 47.6 + headBobY },
        { x: 181.8, y: 48.2 + headBobY },
      ],
      [
        { x: 181.8, y: 48.2 + headBobY },
        { x: 184.4, y: 49.5 + headBobY },
        { x: 185.8, y: 55.8 + headBobY },
        { x: 186.5, y: 63.0 + headBobY },
      ],
      [
        { x: 186.5, y: 63.0 + headBobY },
        { x: 181.0, y: 62.0 + headBobY },
        { x: 176.0, y: 60.5 + headBobY },
        { x: 172.0, y: 58.0 + headBobY },
      ],
    ]),
  );
  canvas.fillPolygon(farEarPoly, COAT_RGB);

  // PLUMP ROUND EYELESS CAT HEAD: broad soft crown -> full round front face -> chubby plush cheek -> thick neck!
  const headPoly = xform(
    sampleCubicChain([
      // Seamless plush nape -> broad softly-domed crown
      [
        { x: 149.0, y: 70.0 + headBobY },
        { x: 150.5, y: 58.0 + headBobY },
        { x: 161.0, y: 54.5 + headBobY },
        { x: 174.5, y: 55.2 + headBobY },
      ],
      // Soft rounded forehead flowing into a PLUMP, VERTICAL-ROUNDED front face (NOT a pointy fox snout!)
      [
        { x: 174.5, y: 55.2 + headBobY },
        { x: 185.5, y: 56.2 + headBobY },
        { x: 193.0, y: 63.5 + headBobY },
        { x: 193.5, y: 74.5 + headBobY },
      ],
      // CHUBBY, ROUND, PLUSH CHEEK curving deeply down to y=90.5!
      [
        { x: 193.5, y: 74.5 + headBobY },
        { x: 193.5, y: 84.5 + headBobY },
        { x: 185.5, y: 90.8 + headBobY },
        { x: 173.5, y: 91.2 + headBobY },
      ],
      // Thick seamless feline neck back into the shoulders
      [
        { x: 173.5, y: 91.2 + headBobY },
        { x: 160.0, y: 91.2 + headBobY },
        { x: 148.0, y: 83.0 + headBobY },
        { x: 149.0, y: 70.0 + headBobY },
      ],
    ]),
  );

  // Near ear: wider-based, shorter, soft-tipped rounded triangle (peak x=160.5, y=47.0, shallow crown dish!)
  const nearEarPoly = xform(
    sampleCubicChain([
      [
        { x: 153.0, y: 64.5 + headBobY },
        { x: 154.5, y: 56.0 + headBobY },
        { x: 157.2, y: 47.2 + headBobY },
        { x: 160.4, y: 46.8 + headBobY },
      ],
      [
        { x: 160.4, y: 46.8 + headBobY },
        { x: 164.2, y: 47.4 + headBobY },
        { x: 168.5, y: 52.5 + headBobY },
        { x: 172.0, y: 57.5 + headBobY },
      ],
      [
        { x: 172.0, y: 57.5 + headBobY },
        { x: 166.0, y: 61.0 + headBobY },
        { x: 159.0, y: 63.2 + headBobY },
        { x: 153.0, y: 64.5 + headBobY },
      ],
    ]),
  );

  canvas.fillPolygon(headPoly, COAT_RGB);
  canvas.fillPolygon(nearEarPoly, COAT_RGB);
  // Thick plush shoulder-to-neck fillet matching idleToWalking f30
  canvas.fillEllipse(153.0, 74.0 + headBobY, 12.5, 10.5, COAT_RGB);

  // Tiny subtle dark dash nose tucked softly on the plump front cheek (matches idleToWalking f30!)
  const noseCenter = rotateAround({ x: 185.5, y: 76.2 + headBobY }, headPivot, headPitchDeg);
  canvas.fillEllipse(noseCenter.x, noseCenter.y, 2.2, 0.95, INK_RGB);

  // 6. NEAR-SIDE LEGS (plush velvety coat fill matching walk.jpeg & idleToWalking f30 seamlessly!)
  canvas.fillPolygon(bnLeg.poly, COAT_RGB);
  canvas.fillPolygon(fnLeg.poly, COAT_RGB);

  return { width: canvas.width, height: canvas.height, rgba: canvas.rgba };
}

/**
 * Bakes the complete 16-frame 4-beat quadruped walking clip into a compact pure-SVG BakedAnimationClip.
 */
export function bakeFourBeatWalkClip(options?: {
  frameCount?: number;
  fps?: number;
  moveSpeedPx?: number;
  sourceBytes?: number;
}): BakedAnimationClip {
  const frameCount = options?.frameCount ?? 16;
  const fps = options?.fps ?? 18;
  const moveSpeedPx = options?.moveSpeedPx ?? 96;

  const frames: BakedVectorFrame[] = [];
  for (let i = 0; i < frameCount; i++) {
    const u = i / frameCount;
    const rendered = renderWalkCycleFrameRgba(u, 2);
    const frame = bakeCelCellToVectorFrame(rendered.rgba, rendered.width, rendered.height, {
      frameNumber: i + 1,
      mirrorX: false,
      viewWidth: 240,
      viewHeight: 150,
      smoothness: 0.88,
      floorBaselineY: FLOOR_Y,
      referenceBaselineRatio: FLOOR_Y / 150,
      // Calibrated 1:1 with idleToWalking f30, walkingToIdle f01, and runningToWalking f30
      scaleMultiplier: 1.06,
      anchorMode: 'cell-center',
    });
    frames.push(frame);
  }

  return {
    id: 'cat-walking-16f',
    setId: 'walking',
    name: 'Walking',
    role: 'loop',
    subtitle: '16-frame 4-beat quadruped walk cycle (18fps)',
    fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx,
    palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
    sourceInfo: {
      originalWidth: 1408,
      originalHeight: 768,
      originalBytes: options?.sourceBytes ?? 1473262,
      gridRows: 4,
      gridCols: 4,
    },
    frames,
  };
}
