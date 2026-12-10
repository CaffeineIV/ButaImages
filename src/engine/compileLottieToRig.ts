import type { AnimSpec, Rig, SceneNode } from './types';
import type { MedicalScene, SceneCategory } from '../types/medicalSvg';

/**
 * Pure-Code Lottie JSON -> SceneNode + CSS @keyframes Rig compiler.
 * Zero external Lottie runtime (no lottie-web / bodymovin).
 * Compiles vector Lottie shapes, nested groups, precomps, parent IK bone chains,
 * and keyframed layer/group transforms into standalone editable SVG + CSS.
 */

interface LottieKeyframe {
  t: number;
  s?: unknown;
  e?: unknown;
  i?: { x?: number | number[]; y?: number | number[] };
  o?: { x?: number | number[]; y?: number | number[] };
  h?: number;
}

interface LottieProp {
  a?: number;
  k?: unknown;
  s?: boolean;
  x?: LottieProp;
  y?: LottieProp;
}

interface LottieTransform {
  a?: LottieProp;
  p?: LottieProp;
  s?: LottieProp;
  r?: LottieProp;
  o?: LottieProp;
}

interface LottieShapeItem {
  ty?: string;
  nm?: string;
  hd?: boolean;
  it?: LottieShapeItem[];
  ks?: LottieProp;
  p?: LottieProp;
  s?: LottieProp;
  r?: LottieProp;
  c?: LottieProp;
  o?: LottieProp;
  w?: LottieProp;
  lc?: number;
  lj?: number;
  ml?: number;
  d?: Array<{ n?: string; v?: LottieProp }>;
  sy?: number;
  pt?: LottieProp;
  or?: LottieProp;
  ir?: LottieProp;
  g?: { p?: number; k?: LottieProp };
  // trim paths
  e?: LottieProp;
  // group transform
  a?: LottieProp;
}

interface LottieLayer {
  ind?: number;
  ty?: number;
  nm?: string;
  hd?: boolean;
  parent?: number;
  refId?: string;
  td?: number;
  tt?: number;
  ip?: number;
  op?: number;
  st?: number;
  ks?: LottieTransform;
  shapes?: LottieShapeItem[];
  sc?: string;
  sw?: number;
  sh?: number;
}

interface LottieAsset {
  id: string;
  w?: number;
  h?: number;
  p?: string;
  u?: string;
  layers?: LottieLayer[];
}

export interface LottieDocument {
  v?: string;
  fr?: number;
  ip?: number;
  op?: number;
  w?: number;
  h?: number;
  nm?: string;
  assets?: LottieAsset[];
  layers?: LottieLayer[];
}

export interface RasterMotionSummary {
  layerName: string;
  width?: number;
  height?: number;
  animatedProps: string[];
  rotationRange?: [number, number];
}

export interface LottieCompileResult {
  ok: boolean;
  isRasterOnly: boolean;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  viewBox: string;
  scene?: SceneNode;
  rig?: Rig;
  vectorShapeCount: number;
  rasterLayerCount: number;
  animatedTrackCount: number;
  layerMotionSummary?: RasterMotionSummary[];
  /** Largest embedded data:image PNG/JPEG from raster-only Lottie files (if any) */
  primaryRasterDataUrl?: string;
  error?: string;
}

const r2 = (n: number) => (Number.isFinite(n) ? +n.toFixed(2) : 0);
const r3 = (n: number) => (Number.isFinite(n) ? +n.toFixed(3) : 0);

function isKeyframeArray(k: unknown): k is LottieKeyframe[] {
  return (
    Array.isArray(k) &&
    k.length > 0 &&
    typeof k[0] === 'object' &&
    k[0] !== null &&
    't' in (k[0] as Record<string, unknown>)
  );
}

function isPropAnimated(prop: LottieProp | undefined): boolean {
  if (!prop) return false;
  if (prop.s) {
    return isPropAnimated(prop.x) || isPropAnimated(prop.y);
  }
  if (isKeyframeArray(prop.k)) {
    // Verify values actually change across keyframes
    const first = extractNumArray(prop.k[0]?.s);
    for (let i = 1; i < prop.k.length; i++) {
      const cur = extractNumArray(prop.k[i]?.s ?? prop.k[i - 1]?.e);
      if (first && cur) {
        for (let j = 0; j < Math.min(first.length, cur.length); j++) {
          if (Math.abs(first[j] - cur[j]) > 0.01) return true;
        }
      }
    }
    return false;
  }
  return false;
}

function extractNumArray(val: unknown): number[] | null {
  if (typeof val === 'number' && Number.isFinite(val)) return [val];
  if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'number') {
    return val.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
  }
  return null;
}

function sampleKeyframes(kfs: LottieKeyframe[], frame: number, fallback: number[]): number[] {
  if (kfs.length === 0) return fallback;
  if (frame <= kfs[0].t) {
    return extractNumArray(kfs[0].s) ?? fallback;
  }
  const last = kfs[kfs.length - 1];
  if (frame >= last.t) {
    return (
      extractNumArray(last.s) ??
      extractNumArray(kfs[kfs.length - 2]?.e) ??
      extractNumArray(kfs[0].s) ??
      fallback
    );
  }
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (frame >= a.t && frame <= b.t) {
      const sVal = extractNumArray(a.s) ?? fallback;
      if (a.h === 1 || b.t === a.t) return sVal;
      const eVal = extractNumArray(a.e) ?? extractNumArray(b.s) ?? sVal;
      const tNorm = Math.max(0, Math.min(1, (frame - a.t) / (b.t - a.t)));
      // Smooth cubic approximation when easing handles exist
      const ox = Array.isArray(a.o?.x) ? a.o!.x[0] : a.o?.x;
      const oy = Array.isArray(a.o?.y) ? a.o!.y[0] : a.o?.y;
      const ix = Array.isArray(a.i?.x) ? a.i!.x[0] : a.i?.x;
      const iy = Array.isArray(a.i?.y) ? a.i!.y[0] : a.i?.y;
      const u =
        ox !== undefined && oy !== undefined && ix !== undefined && iy !== undefined
          ? evalCubicBezierY(tNorm, ox, oy, ix, iy)
          : tNorm;
      const len = Math.max(sVal.length, eVal.length);
      const out: number[] = [];
      for (let j = 0; j < len; j++) {
        const sv = sVal[j] ?? 0;
        const ev = eVal[j] ?? sv;
        out.push(sv + (ev - sv) * u);
      }
      return out;
    }
  }
  return fallback;
}

function evalCubicBezierY(xTarget: number, x1: number, y1: number, x2: number, y2: number): number {
  const cx1 = Math.max(0, Math.min(1, x1));
  const cx2 = Math.max(0, Math.min(1, x2));
  // 5-iteration Newton/bisection solve for t given x(t) = xTarget
  let lo = 0;
  let hi = 1;
  let t = xTarget;
  for (let i = 0; i < 6; i++) {
    const mt = 1 - t;
    const x = 3 * mt * mt * t * cx1 + 3 * mt * t * t * cx2 + t * t * t;
    if (x < xTarget) lo = t;
    else hi = t;
    t = (lo + hi) * 0.5;
  }
  const mt = 1 - t;
  return 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t;
}

function evalPropVec(prop: LottieProp | undefined, frame: number, fallback: number[]): number[] {
  if (!prop) return fallback;
  if (prop.s) {
    const xv = evalPropVec(prop.x, frame, [fallback[0] ?? 0])[0];
    const yv = evalPropVec(prop.y, frame, [fallback[1] ?? 0])[0];
    return [xv, yv];
  }
  if (isKeyframeArray(prop.k)) {
    return sampleKeyframes(prop.k, frame, fallback);
  }
  return extractNumArray(prop.k) ?? fallback;
}

function evalPropNum(prop: LottieProp | undefined, frame: number, fallback: number): number {
  return evalPropVec(prop, frame, [fallback])[0] ?? fallback;
}

function lottieColorToHex(cProp: LottieProp | undefined, frame = 0): string {
  const arr = evalPropVec(cProp, frame, [0, 0, 0]);
  const scale = arr[0] > 1 || arr[1] > 1 || arr[2] > 1 ? 1 : 255;
  const r = Math.max(0, Math.min(255, Math.round((arr[0] ?? 0) * scale)));
  const g = Math.max(0, Math.min(255, Math.round((arr[1] ?? 0) * scale)));
  const b = Math.max(0, Math.min(255, Math.round((arr[2] ?? 0) * scale)));
  return (
    '#' +
    r.toString(16).padStart(2, '0') +
    g.toString(16).padStart(2, '0') +
    b.toString(16).padStart(2, '0')
  ).toUpperCase();
}

function gradientToHex(g: { p?: number; k?: LottieProp } | undefined): string {
  const arr = evalPropVec(g?.k, 0, [0, 0.4, 0.5, 0.9]);
  if (arr.length >= 4) {
    const r = Math.max(0, Math.min(255, Math.round(arr[1] * 255)));
    const gr = Math.max(0, Math.min(255, Math.round(arr[2] * 255)));
    const b = Math.max(0, Math.min(255, Math.round(arr[3] * 255)));
    return (
      '#' +
      r.toString(16).padStart(2, '0') +
      gr.toString(16).padStart(2, '0') +
      b.toString(16).padStart(2, '0')
    ).toUpperCase();
  }
  return '#64748B';
}

interface LottieBezierShape {
  v?: number[][];
  i?: number[][];
  o?: number[][];
  c?: boolean;
}

interface BezierKeyframeEntry {
  t: number;
  shape: LottieBezierShape;
  hold?: boolean;
  o?: { x?: number | number[]; y?: number | number[] };
  i?: { x?: number | number[]; y?: number | number[] };
}

function unwrapBezierValue(val: unknown): LottieBezierShape | null {
  if (!val) return null;
  const obj = Array.isArray(val) ? val[0] : val;
  if (obj && typeof obj === 'object' && 'v' in (obj as Record<string, unknown>)) {
    return obj as LottieBezierShape;
  }
  return null;
}

function extractBezierKeyframes(ks: LottieProp | undefined): BezierKeyframeEntry[] {
  if (!ks || !isKeyframeArray(ks.k)) return [];
  const kfs = ks.k;
  const out: BezierKeyframeEntry[] = [];
  for (let idx = 0; idx < kfs.length; idx++) {
    const kf = kfs[idx];
    const shape =
      unwrapBezierValue(kf.s) ??
      (idx > 0 ? unwrapBezierValue(kfs[idx - 1]?.e) : null);
    if (!shape || !shape.v || shape.v.length === 0) continue;
    out.push({
      t: kf.t,
      shape,
      hold: kf.h === 1,
      o: kf.o,
      i: kf.i,
    });
  }
  return out;
}

function interpolateBezier(
  a: LottieBezierShape,
  b: LottieBezierShape,
  u: number,
): LottieBezierShape {
  const va = a.v ?? [];
  const vb = b.v ?? [];
  if (va.length !== vb.length) return u < 0.5 ? a : b;
  const ia = a.i ?? [];
  const ib = b.i ?? [];
  const oa = a.o ?? [];
  const ob = b.o ?? [];
  const v: number[][] = [];
  const i: number[][] = [];
  const o: number[][] = [];
  for (let k = 0; k < va.length; k++) {
    v.push([
      va[k][0] + (vb[k][0] - va[k][0]) * u,
      va[k][1] + (vb[k][1] - va[k][1]) * u,
    ]);
    const ia0 = ia[k] ?? [0, 0];
    const ib0 = ib[k] ?? [0, 0];
    i.push([
      ia0[0] + (ib0[0] - ia0[0]) * u,
      ia0[1] + (ib0[1] - ia0[1]) * u,
    ]);
    const oa0 = oa[k] ?? [0, 0];
    const ob0 = ob[k] ?? [0, 0];
    o.push([
      oa0[0] + (ob0[0] - oa0[0]) * u,
      oa0[1] + (ob0[1] - oa0[1]) * u,
    ]);
  }
  return { v, i, o, c: Boolean(a.c) };
}

function extractBezierAtFrame(ks: LottieProp | undefined, frame = 0): LottieBezierShape | null {
  if (!ks || ks.k === undefined) return null;
  if (isKeyframeArray(ks.k)) {
    const entries = extractBezierKeyframes(ks);
    if (entries.length === 0) return null;
    if (frame <= entries[0].t) return entries[0].shape;
    if (frame >= entries[entries.length - 1].t) return entries[entries.length - 1].shape;
    for (let idx = 0; idx < entries.length - 1; idx++) {
      const a = entries[idx];
      const b = entries[idx + 1];
      if (frame >= a.t && frame <= b.t) {
        if (a.hold || b.t === a.t) return a.shape;
        const tNorm = Math.max(0, Math.min(1, (frame - a.t) / (b.t - a.t)));
        const ox = Array.isArray(a.o?.x) ? a.o!.x[0] : a.o?.x;
        const oy = Array.isArray(a.o?.y) ? a.o!.y[0] : a.o?.y;
        const ix = Array.isArray(a.i?.x) ? a.i!.x[0] : a.i?.x;
        const iy = Array.isArray(a.i?.y) ? a.i!.y[0] : a.i?.y;
        const u =
          ox !== undefined && oy !== undefined && ix !== undefined && iy !== undefined
            ? evalCubicBezierY(tNorm, ox, oy, ix, iy)
            : tNorm;
        return interpolateBezier(a.shape, b.shape, u);
      }
    }
    return entries[entries.length - 1].shape;
  }
  return unwrapBezierValue(ks.k);
}

function bezierToSvgPath(shape: LottieBezierShape, forceCubic = false): string {
  const v = shape.v ?? [];
  const i = shape.i ?? [];
  const o = shape.o ?? [];
  if (v.length === 0) return '';
  const parts: string[] = [`M${r2(v[0][0])},${r2(v[0][1])}`];
  const count = shape.c ? v.length : v.length - 1;
  for (let idx = 0; idx < count; idx++) {
    const nextIdx = (idx + 1) % v.length;
    const p0 = v[idx];
    const p1 = v[nextIdx];
    const o0 = o[idx] ?? [0, 0];
    const i1 = i[nextIdx] ?? [0, 0];
    const isStraight =
      !forceCubic &&
      Math.abs(o0[0]) < 0.001 &&
      Math.abs(o0[1]) < 0.001 &&
      Math.abs(i1[0]) < 0.001 &&
      Math.abs(i1[1]) < 0.001;
    if (isStraight) {
      parts.push(`L${r2(p1[0])},${r2(p1[1])}`);
    } else {
      const c1x = p0[0] + o0[0];
      const c1y = p0[1] + o0[1];
      const c2x = p1[0] + i1[0];
      const c2y = p1[1] + i1[1];
      parts.push(
        `C${r2(c1x)},${r2(c1y)} ${r2(c2x)},${r2(c2y)} ${r2(p1[0])},${r2(p1[1])}`,
      );
    }
  }
  if (shape.c) parts.push('Z');
  return parts.join('');
}

function extractCssTimingFn(kf: {
  hold?: boolean;
  o?: { x?: number | number[]; y?: number | number[] };
  i?: { x?: number | number[]; y?: number | number[] };
}): string | null {
  if (kf.hold) return 'steps(1,end)';
  const ox = Array.isArray(kf.o?.x) ? kf.o!.x[0] : kf.o?.x;
  const oy = Array.isArray(kf.o?.y) ? kf.o!.y[0] : kf.o?.y;
  const ix = Array.isArray(kf.i?.x) ? kf.i!.x[0] : kf.i?.x;
  const iy = Array.isArray(kf.i?.y) ? kf.i!.y[0] : kf.i?.y;
  if (
    ox !== undefined &&
    oy !== undefined &&
    ix !== undefined &&
    iy !== undefined &&
    Number.isFinite(ox) &&
    Number.isFinite(oy) &&
    Number.isFinite(ix) &&
    Number.isFinite(iy)
  ) {
    const x1 = Math.max(0, Math.min(1, ox));
    const x2 = Math.max(0, Math.min(1, ix));
    return `cubic-bezier(${r3(x1)},${r3(oy)},${r3(x2)},${r3(iy)})`;
  }
  return null;
}

function polystarToPoints(item: LottieShapeItem, frame = 0): string {
  const pt = Math.max(3, Math.round(evalPropNum(item.pt, frame, 5)));
  const pos = evalPropVec(item.p, frame, [0, 0]);
  const rotDeg = evalPropNum(item.r, frame, 0);
  const outerR = evalPropNum(item.or, frame, 20);
  const innerR = evalPropNum(item.ir, frame, outerR * 0.5);
  const isStar = (item.sy ?? 1) === 1;
  const total = isStar ? pt * 2 : pt;
  const startRad = ((rotDeg - 90) * Math.PI) / 180;
  const coords: string[] = [];
  for (let idx = 0; idx < total; idx++) {
    const rad = startRad + (idx * 2 * Math.PI) / total;
    const radius = isStar && idx % 2 === 1 ? innerR : outerR;
    coords.push(`${r2(pos[0] + Math.cos(rad) * radius)},${r2(pos[1] + Math.sin(rad) * radius)}`);
  }
  return coords.join(' ');
}

function isSaturatedColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 35 || min > 225) return false;
  return max - min > 38;
}

interface CompileContext {
  doc: LottieDocument;
  assetMap: Map<string, LottieAsset>;
  fps: number;
  ip: number;
  op: number;
  durationSec: number;
  parts: Record<string, string | string[]>;
  animations: AnimSpec[];
  defs: SceneNode[];
  colorCounts: Map<string, number>;
  vectorShapeCount: number;
  uidCounter: number;
}

function nextId(ctx: CompileContext, prefix: string): string {
  ctx.uidCounter += 1;
  const safe = prefix
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  return `${safe || 'node'}_${ctx.uidCounter}`;
}

interface SampledTransform {
  px: number;
  py: number;
  ax: number;
  ay: number;
  sx: number;
  sy: number;
  rot: number;
  op: number;
}

function evalTransform(tr: LottieTransform | undefined, frame: number): SampledTransform {
  const p = evalPropVec(tr?.p, frame, [0, 0]);
  const a = evalPropVec(tr?.a, frame, [0, 0]);
  const s = evalPropVec(tr?.s, frame, [100, 100]);
  const rot = evalPropNum(tr?.r, frame, 0);
  const op = evalPropNum(tr?.o, frame, 100);
  return {
    px: p[0] ?? 0,
    py: p[1] ?? 0,
    ax: a[0] ?? 0,
    ay: a[1] ?? 0,
    sx: s[0] ?? 100,
    sy: s[1] ?? 100,
    rot,
    op,
  };
}

function hasAnimatedTransform(tr: LottieTransform | undefined): boolean {
  if (!tr) return false;
  return (
    isPropAnimated(tr.p) ||
    isPropAnimated(tr.r) ||
    isPropAnimated(tr.s) ||
    isPropAnimated(tr.o) ||
    isPropAnimated(tr.a)
  );
}

function collectPropSampleTimes(
  props: (LottieProp | undefined)[],
  startFrame: number,
  endFrame: number,
  maxSamples = 64,
): number[] {
  const rawTimes = new Set<number>([startFrame, endFrame]);
  const easedSegments: [number, number][] = [];

  const collect = (prop: LottieProp | undefined) => {
    if (!prop) return;
    if (prop.s) {
      collect(prop.x);
      collect(prop.y);
      return;
    }
    if (isKeyframeArray(prop.k)) {
      const kfs = prop.k;
      for (let i = 0; i < kfs.length; i++) {
        const kf = kfs[i];
        if (kf.t >= startFrame && kf.t <= endFrame) {
          rawTimes.add(kf.t);
        }
        if (i < kfs.length - 1) {
          const next = kfs[i + 1];
          const segStart = Math.max(startFrame, kf.t);
          const segEnd = Math.min(endFrame, next.t);
          if (segEnd - segStart > 2 && kf.h !== 1 && (kf.o || kf.i)) {
            easedSegments.push([segStart, segEnd]);
          }
        }
      }
    }
  };

  for (const prop of props) collect(prop);

  // If sparse eased keyframes exist, add intermediate samples so cubic-bezier curves stay silky smooth
  if (rawTimes.size <= 24 && easedSegments.length > 0) {
    const subSteps = rawTimes.size <= 10 ? 5 : 3;
    for (const [a, b] of easedSegments) {
      for (let s = 1; s < subSteps; s++) {
        rawTimes.add(a + ((b - a) * s) / subSteps);
      }
    }
  }

  const sorted = [...rawTimes].sort((a, b) => a - b);
  if (sorted.length <= maxSamples) {
    return sorted;
  }

  // Subsample evenly across [startFrame, endFrame] for dense baked per-frame IK tracks
  const out: number[] = [];
  for (let i = 0; i < maxSamples; i++) {
    out.push(startFrame + ((endFrame - startFrame) * i) / (maxSamples - 1));
  }
  return out;
}

function registerTransformAnimation(
  ctx: CompileContext,
  partName: string,
  nodePath: string,
  tr: LottieTransform,
  base: SampledTransform,
  startFrame: number,
  endFrame: number,
  durSec: number,
  frameOffset = 0,
): void {
  const span = Math.max(1, endFrame - startFrame);
  const times = collectPropSampleTimes(
    [tr.p, tr.r, tr.s, tr.o, tr.a],
    startFrame + frameOffset,
    endFrame + frameOffset,
    64,
  );
  const animP = isPropAnimated(tr.p);
  const animR = isPropAnimated(tr.r);
  const animS = isPropAnimated(tr.s);
  const animO = isPropAnimated(tr.o);
  const animA = isPropAnimated(tr.a);
  const needBaseCancel = animS && Math.abs(base.rot) > 0.01;

  const frames: Record<string, string> = {};
  let hasRealChange = false;

  for (const t of times) {
    const pctNum = Math.max(0, Math.min(100, ((t - (startFrame + frameOffset)) / span) * 100));
    const pctKey = `${+pctNum.toFixed(2)}%`;
    const cur = evalTransform(tr, t);
    const dx = cur.px - base.px;
    const dy = cur.py - base.py;
    const dr = cur.rot - base.rot;
    const dsx = Math.abs(base.sx) > 0.01 ? cur.sx / base.sx : 1;
    const dsy = Math.abs(base.sy) > 0.01 ? cur.sy / base.sy : 1;
    const dax = base.ax - cur.ax;
    const day = base.ay - cur.ay;
    const opVal = Math.max(0, Math.min(1, cur.op / 100));

    if (
      Math.abs(dx) > 0.05 ||
      Math.abs(dy) > 0.05 ||
      Math.abs(dr) > 0.05 ||
      Math.abs(dsx - 1) > 0.005 ||
      Math.abs(dsy - 1) > 0.005 ||
      Math.abs(dax) > 0.05 ||
      Math.abs(day) > 0.05 ||
      (animO && Math.abs(opVal - base.op / 100) > 0.01)
    ) {
      hasRealChange = true;
    }

    const tfParts: string[] = [];
    if (animP && (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)) {
      tfParts.push(`translate(${r2(dx)}px,${r2(dy)}px)`);
    }
    if (needBaseCancel) {
      // Exact matrix-order cancellation when base.rot != 0 and scale is animated:
      // R(cur.rot) * S(cur.sx, cur.sy) * S(1/base.sx, 1/base.sy) * R(-base.rot) * [inner: R(base.rot)*S(base.sx, base.sy)]
      if (Math.abs(cur.rot) > 0.01) tfParts.push(`rotate(${r2(cur.rot)}deg)`);
      if (Math.abs(cur.sx - 100) > 0.05 || Math.abs(cur.sy - 100) > 0.05) {
        tfParts.push(`scale(${r3(cur.sx / 100)},${r3(cur.sy / 100)})`);
      }
      if (Math.abs(base.sx) > 0.01 && Math.abs(base.sy) > 0.01) {
        if (Math.abs(base.sx - 100) > 0.05 || Math.abs(base.sy - 100) > 0.05) {
          tfParts.push(`scale(${r3(100 / base.sx)},${r3(100 / base.sy)})`);
        }
      }
      tfParts.push(`rotate(${r2(-base.rot)}deg)`);
    } else {
      if (animR && Math.abs(dr) > 0.01) {
        tfParts.push(`rotate(${r2(dr)}deg)`);
      }
      if (animS && (Math.abs(dsx - 1) > 0.002 || Math.abs(dsy - 1) > 0.002)) {
        tfParts.push(`scale(${r3(dsx)},${r3(dsy)})`);
      }
    }
    if (animA && (Math.abs(dax) > 0.01 || Math.abs(day) > 0.01)) {
      tfParts.push(`translate(${r2(dax)}px,${r2(day)}px)`);
    }

    const tfCss = tfParts.length > 0 ? tfParts.join(' ') : 'none';
    const cssRule = animO
      ? `transform:${tfCss};opacity:${r3(opVal)}`
      : `transform:${tfCss}`;
    frames[pctKey] = cssRule;
  }

  if (!hasRealChange) return;
  if (!frames['0%']) frames['0%'] = animO ? `transform:none;opacity:${r3(base.op / 100)}` : 'transform:none';
  if (!frames['100%']) {
    const keys = Object.keys(frames);
    frames['100%'] = frames[keys[keys.length - 1]] ?? frames['0%'];
  }

  ctx.parts[partName] = nodePath;
  ctx.animations.push({
    target: partName,
    preset: 'custom',
    dur: r3(Math.max(0.2, durSec)),
    ease: 'linear',
    origin: [0, 0],
    frames,
  });
}

function buildStaticTransformAttr(tr: SampledTransform, includeTranslate = true): string | undefined {
  const parts: string[] = [];
  if (includeTranslate && (Math.abs(tr.px) > 0.01 || Math.abs(tr.py) > 0.01)) {
    parts.push(`translate(${r2(tr.px)} ${r2(tr.py)})`);
  }
  if (Math.abs(tr.rot) > 0.01) {
    parts.push(`rotate(${r2(tr.rot)})`);
  }
  if (Math.abs(tr.sx - 100) > 0.05 || Math.abs(tr.sy - 100) > 0.05) {
    parts.push(`scale(${r3(tr.sx / 100)} ${r3(tr.sy / 100)})`);
  }
  if (Math.abs(tr.ax) > 0.01 || Math.abs(tr.ay) > 0.01) {
    parts.push(`translate(${r2(-tr.ax)} ${r2(-tr.ay)})`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function evalTrimDash(
  trimItem: LottieShapeItem,
  frame: number,
): { dasharray: string; dashoffset: string; visible: boolean } {
  const s = evalPropNum(trimItem.s, frame, 0);
  const e = evalPropNum(trimItem.e, frame, 100);
  const o = evalPropNum(trimItem.o, frame, 0);
  const lo = Math.max(0, Math.min(100, Math.min(s, e)));
  const hi = Math.max(0, Math.min(100, Math.max(s, e)));
  const len = Math.max(0, hi - lo);
  const start = (((lo + (o / 360) * 100) % 100) + 100) % 100;
  return {
    dasharray: `${r2(len)} 100`,
    dashoffset: `${r2(-start)}`,
    visible: len > 0.05,
  };
}

function registerTrimPathAnimation(
  ctx: CompileContext,
  partName: string,
  nodePath: string,
  trimItem: LottieShapeItem,
  baseStrokeOpacity: number,
  startFrame: number,
  endFrame: number,
  durSec: number,
  frameOffset = 0,
): void {
  const span = Math.max(1, endFrame - startFrame);
  const times = collectPropSampleTimes(
    [trimItem.s, trimItem.e, trimItem.o],
    startFrame + frameOffset,
    endFrame + frameOffset,
    48,
  );
  const frames: Record<string, string> = {};
  for (const t of times) {
    const pctNum = Math.max(0, Math.min(100, ((t - (startFrame + frameOffset)) / span) * 100));
    const pctKey = `${+pctNum.toFixed(2)}%`;
    const td = evalTrimDash(trimItem, t);
    const op = td.visible ? r3(baseStrokeOpacity) : 0;
    frames[pctKey] = `stroke-dasharray:${td.dasharray};stroke-dashoffset:${td.dashoffset};stroke-opacity:${op}`;
  }
  if (!frames['0%']) {
    const td = evalTrimDash(trimItem, startFrame + frameOffset);
    frames['0%'] = `stroke-dasharray:${td.dasharray};stroke-dashoffset:${td.dashoffset};stroke-opacity:${td.visible ? r3(baseStrokeOpacity) : 0}`;
  }
  if (!frames['100%']) {
    const td = evalTrimDash(trimItem, endFrame + frameOffset);
    frames['100%'] = `stroke-dasharray:${td.dasharray};stroke-dashoffset:${td.dashoffset};stroke-opacity:${td.visible ? r3(baseStrokeOpacity) : 0}`;
  }

  ctx.parts[partName] = nodePath;
  ctx.animations.push({
    target: partName,
    preset: 'custom',
    dur: r3(Math.max(0.2, durSec)),
    ease: 'linear',
    frames,
  });
}

function registerPathMorphAnimation(
  ctx: CompileContext,
  partName: string,
  nodePath: string,
  shItems: LottieShapeItem[],
  startFrame: number,
  endFrame: number,
  durSec: number,
  frameOffset = 0,
): boolean {
  // Verify every morphing sh item has consistent vertex count & closed flag across keyframes
  const kfLists = shItems.map((sh) => extractBezierKeyframes(sh.ks));
  let anyAnimated = false;

  for (const list of kfLists) {
    if (list.length >= 2) {
      const v0 = list[0].shape.v?.length ?? 0;
      const c0 = Boolean(list[0].shape.c);
      if (v0 === 0) return false;
      for (let i = 1; i < list.length; i++) {
        if ((list[i].shape.v?.length ?? 0) !== v0 || Boolean(list[i].shape.c) !== c0) {
          return false;
        }
      }
      anyAnimated = true;
    }
  }
  if (!anyAnimated) return false;

  const span = Math.max(1, endFrame - startFrame);
  const windowStart = startFrame + frameOffset;
  const windowEnd = endFrame + frameOffset;

  // Collect all unique keyframe timestamps in [windowStart, windowEnd]
  const rawTimes = new Set<number>([windowStart, windowEnd]);
  for (const list of kfLists) {
    for (const entry of list) {
      if (entry.t >= windowStart && entry.t <= windowEnd) {
        rawTimes.add(entry.t);
      }
    }
  }
  const times = [...rawTimes].sort((a, b) => a - b);

  // Pick a single representative easing map if all animated sh items share the same timestamps
  const primaryAnimList = kfLists.find((l) => l.length >= 2);
  const easingByTime = new Map<number, string>();
  if (primaryAnimList) {
    for (let i = 0; i < primaryAnimList.length - 1; i++) {
      const tf = extractCssTimingFn(primaryAnimList[i]);
      if (tf) easingByTime.set(primaryAnimList[i].t, tf);
    }
  }

  const frames: Record<string, string> = {};
  let prevD = '';
  let hasRealChange = false;

  for (let idx = 0; idx < times.length; idx++) {
    const t = times[idx];
    const pctNum = Math.max(0, Math.min(100, ((t - windowStart) / span) * 100));
    const pctKey = `${+pctNum.toFixed(2)}%`;

    const subPaths: string[] = [];
    for (const sh of shItems) {
      const bez = extractBezierAtFrame(sh.ks, t);
      if (bez && bez.v && bez.v.length > 0) {
        subPaths.push(bezierToSvgPath(bez, true));
      }
    }
    if (subPaths.length === 0) continue;
    const dStr = subPaths.join(' ');
    if (prevD && dStr !== prevD) hasRealChange = true;
    prevD = dStr;

    const timingFn = idx < times.length - 1 ? easingByTime.get(t) : null;
    frames[pctKey] = timingFn
      ? `d:path("${dStr}");animation-timing-function:${timingFn}`
      : `d:path("${dStr}")`;
  }

  if (!hasRealChange) return false;

  ctx.parts[partName] = nodePath;
  ctx.animations.push({
    target: partName,
    preset: 'custom',
    dur: r3(Math.max(0.2, durSec)),
    ease: 'linear',
    frames,
  });
  return true;
}

interface PaintStyle {
  fill: string;
  fillOpacity?: string;
  fillRule?: string;
  stroke?: string;
  strokeWidth?: string;
  strokeOpacity?: string;
  strokeLinecap?: string;
  strokeLinejoin?: string;
  strokeDasharray?: string;
}

function compileShapeItems(
  ctx: CompileContext,
  items: LottieShapeItem[],
  parentPath: string,
  startFrame: number,
  endFrame: number,
  durSec: number,
  frameOffset: number,
  inheritedTrim?: LottieShapeItem,
  maskFillOverride?: string,
): SceneNode[] {
  const results: SceneNode[] = [];
  const geomItems: LottieShapeItem[] = [];
  let fillItem: LottieShapeItem | undefined;
  let strokeItem: LottieShapeItem | undefined;
  const localTrim = items.find((it) => !it.hd && it.ty === 'tm');
  const activeTrim = localTrim ?? inheritedTrim;

  // Lottie shape items are ordered top-to-bottom (index 0 is foreground),
  // so iterate in reverse to emit SVG elements in painter's order (background first, foreground last).
  for (let itemIdx = items.length - 1; itemIdx >= 0; itemIdx--) {
    const item = items[itemIdx];
    if (item.hd) continue;
    if (item.ty === 'gr' && item.it) {
      const groupId = nextId(ctx, item.nm || 'grp');
      const groupPath = `${parentPath}/${groupId}`;
      const trItem = item.it.find((sub) => sub.ty === 'tr');
      const trObj: LottieTransform | undefined = trItem
        ? {
            a: trItem.a,
            p: trItem.p,
            s: trItem.s,
            r: trItem.r,
            o: trItem.o,
          }
        : undefined;
      const baseTr = evalTransform(trObj, startFrame + frameOffset);
      const isAnim = !maskFillOverride && hasAnimatedTransform(trObj);
      const innerNodes = compileShapeItems(
        ctx,
        item.it.filter((sub) => sub.ty !== 'tr'),
        groupPath,
        startFrame,
        endFrame,
        durSec,
        frameOffset,
        activeTrim,
        maskFillOverride,
      );
      if (innerNodes.length === 0) continue;

      if (isAnim && trObj) {
        const animTargetPath = `${groupPath}/anim`;
        const innerTf = buildStaticTransformAttr(baseTr, false);
        const animAttrs: Record<string, string> = {};
        if (innerTf) animAttrs.transform = innerTf;
        if (!isPropAnimated(trObj.o) && baseTr.op < 99.9) {
          animAttrs.opacity = String(r3(baseTr.op / 100));
        }

        const animNode: SceneNode = {
          t: 'g',
          p: animTargetPath,
          a: Object.keys(animAttrs).length ? animAttrs : undefined,
          c: innerNodes,
        };
        registerTransformAnimation(
          ctx,
          groupId,
          animTargetPath,
          trObj,
          baseTr,
          startFrame,
          endFrame,
          durSec,
          frameOffset,
        );

        const outerAttrs: Record<string, string> = {};
        if (Math.abs(baseTr.px) > 0.01 || Math.abs(baseTr.py) > 0.01) {
          outerAttrs.transform = `translate(${r2(baseTr.px)} ${r2(baseTr.py)})`;
        }
        results.push({
          t: 'g',
          p: groupPath,
          a: Object.keys(outerAttrs).length ? outerAttrs : undefined,
          c: [animNode],
        });
      } else {
        const tf = buildStaticTransformAttr(baseTr, true);
        const attrs: Record<string, string> = {};
        if (tf) attrs.transform = tf;
        if (baseTr.op < 99.9) attrs.opacity = String(r3(baseTr.op / 100));
        results.push({
          t: 'g',
          p: groupPath,
          a: Object.keys(attrs).length ? attrs : undefined,
          c: innerNodes,
        });
      }
    } else if (item.ty === 'sh' || item.ty === 'el' || item.ty === 'rc' || item.ty === 'sr') {
      geomItems.push(item);
    } else if (item.ty === 'fl' || item.ty === 'gf') {
      fillItem = item;
    } else if (item.ty === 'st' || item.ty === 'gs') {
      strokeItem = item;
    }
  }

  if (geomItems.length > 0 && (fillItem || strokeItem)) {
    const paint: PaintStyle = { fill: 'none' };
    let baseStrokeOpacity = 1;

    if (fillItem) {
      const hex = maskFillOverride
        ? maskFillOverride
        : fillItem.ty === 'gf'
          ? gradientToHex(fillItem.g)
          : lottieColorToHex(fillItem.c, startFrame + frameOffset);
      paint.fill = hex;
      if (!maskFillOverride && isSaturatedColor(hex)) {
        ctx.colorCounts.set(hex, (ctx.colorCounts.get(hex) ?? 0) + 1);
      }
      const fOp = evalPropNum(fillItem.o, startFrame + frameOffset, 100);
      if (fOp < 99.9) paint.fillOpacity = String(r3(fOp / 100));
      if ((fillItem.r as unknown) === 2) paint.fillRule = 'evenodd';
    }
    if (strokeItem) {
      const hex = maskFillOverride
        ? maskFillOverride
        : strokeItem.ty === 'gs'
          ? gradientToHex(strokeItem.g)
          : lottieColorToHex(strokeItem.c, startFrame + frameOffset);
      paint.stroke = hex;
      if (!maskFillOverride && isSaturatedColor(hex)) {
        ctx.colorCounts.set(hex, (ctx.colorCounts.get(hex) ?? 0) + 1);
      }
      const sw = evalPropNum(strokeItem.w, startFrame + frameOffset, 1);
      paint.strokeWidth = String(r2(sw));
      const sOp = evalPropNum(strokeItem.o, startFrame + frameOffset, 100);
      baseStrokeOpacity = Math.max(0, Math.min(1, sOp / 100));
      if (sOp < 99.9) paint.strokeOpacity = String(r3(baseStrokeOpacity));
      paint.strokeLinecap =
        strokeItem.lc === 2 ? 'round' : strokeItem.lc === 3 ? 'square' : 'butt';
      paint.strokeLinejoin =
        strokeItem.lj === 2 ? 'round' : strokeItem.lj === 3 ? 'bevel' : 'miter';
      if (Array.isArray(strokeItem.d) && strokeItem.d.length > 0) {
        const dashes = strokeItem.d
          .filter((d) => d.n === 'd' || d.n === 'g')
          .map((d) => r2(evalPropNum(d.v, startFrame + frameOffset, 4)));
        if (dashes.length > 0) paint.strokeDasharray = dashes.join(' ');
      }
    }

    const baseAttrs: Record<string, string> = { fill: paint.fill };
    if (paint.fillOpacity) baseAttrs.fillOpacity = paint.fillOpacity;
    if (paint.fillRule) baseAttrs.fillRule = paint.fillRule;
    if (paint.stroke) baseAttrs.stroke = paint.stroke;
    if (paint.strokeWidth) baseAttrs.strokeWidth = paint.strokeWidth;
    if (paint.strokeOpacity) baseAttrs.strokeOpacity = paint.strokeOpacity;
    if (paint.strokeLinecap) baseAttrs.strokeLinecap = paint.strokeLinecap;
    if (paint.strokeLinejoin) baseAttrs.strokeLinejoin = paint.strokeLinejoin;
    if (paint.strokeDasharray) baseAttrs.strokeDasharray = paint.strokeDasharray;

    const shItems = geomItems.filter((g) => g.ty === 'sh');
    const hasAnimatedSh =
      !maskFillOverride &&
      shItems.some((g) => isKeyframeArray(g.ks?.k) && g.ks!.k.length >= 2);

    const pathStrings: string[] = [];

    for (const g of geomItems) {
      if (g.ty === 'sh') {
        const bez = extractBezierAtFrame(g.ks, startFrame + frameOffset);
        if (bez && bez.v && bez.v.length > 0) {
          const d = bezierToSvgPath(bez, hasAnimatedSh);
          if (d) pathStrings.push(d);
        }
      } else if (g.ty === 'el') {
        const pos = evalPropVec(g.p, startFrame + frameOffset, [0, 0]);
        const sz = evalPropVec(g.s, startFrame + frameOffset, [0, 0]);
        const nodePath = `${parentPath}/${nextId(ctx, g.nm || 'ellipse')}`;
        if (!maskFillOverride) ctx.vectorShapeCount += 1;
        results.push({
          t: 'ellipse',
          p: nodePath,
          a: {
            ...baseAttrs,
            cx: String(r2(pos[0])),
            cy: String(r2(pos[1])),
            rx: String(r2(Math.abs(sz[0]) / 2)),
            ry: String(r2(Math.abs(sz[1]) / 2)),
          },
        });
      } else if (g.ty === 'rc') {
        const pos = evalPropVec(g.p, startFrame + frameOffset, [0, 0]);
        const sz = evalPropVec(g.s, startFrame + frameOffset, [0, 0]);
        const rad = evalPropNum(g.r, startFrame + frameOffset, 0);
        const nodePath = `${parentPath}/${nextId(ctx, g.nm || 'rect')}`;
        if (!maskFillOverride) ctx.vectorShapeCount += 1;
        results.push({
          t: 'rect',
          p: nodePath,
          a: {
            ...baseAttrs,
            x: String(r2(pos[0] - sz[0] / 2)),
            y: String(r2(pos[1] - sz[1] / 2)),
            width: String(r2(Math.abs(sz[0]))),
            height: String(r2(Math.abs(sz[1]))),
            ...(rad > 0 ? { rx: String(r2(rad)), ry: String(r2(rad)) } : {}),
          },
        });
      } else if (g.ty === 'sr') {
        const pts = polystarToPoints(g, startFrame + frameOffset);
        const nodePath = `${parentPath}/${nextId(ctx, g.nm || 'star')}`;
        if (!maskFillOverride) ctx.vectorShapeCount += 1;
        results.push({
          t: 'polygon',
          p: nodePath,
          a: {
            ...baseAttrs,
            points: pts,
          },
        });
      }
    }

    if (pathStrings.length > 0) {
      const shapeId = nextId(ctx, shItems[0]?.nm || 'path');
      const nodePath = `${parentPath}/${shapeId}`;
      if (!maskFillOverride) ctx.vectorShapeCount += 1;

      const pathAttrs: Record<string, string> = {
        ...baseAttrs,
        d: pathStrings.join(' '),
      };

      const hasTrimOnStroke = Boolean(!maskFillOverride && activeTrim && strokeItem);
      if (hasTrimOnStroke && activeTrim) {
        const td0 = evalTrimDash(activeTrim, startFrame + frameOffset);
        pathAttrs.pathLength = '100';
        pathAttrs.strokeDasharray = td0.dasharray;
        pathAttrs.strokeDashoffset = td0.dashoffset;
        if (!td0.visible) {
          pathAttrs.strokeOpacity = '0';
        }
      }

      results.push({
        t: 'path',
        p: nodePath,
        a: pathAttrs,
      });

      if (
        hasTrimOnStroke &&
        activeTrim &&
        (isPropAnimated(activeTrim.s) ||
          isPropAnimated(activeTrim.e) ||
          isPropAnimated(activeTrim.o))
      ) {
        registerTrimPathAnimation(
          ctx,
          `${shapeId}_trim`,
          nodePath,
          activeTrim,
          baseStrokeOpacity,
          startFrame,
          endFrame,
          durSec,
          frameOffset,
        );
      }

      if (hasAnimatedSh) {
        registerPathMorphAnimation(
          ctx,
          shapeId,
          nodePath,
          shItems,
          startFrame,
          endFrame,
          durSec,
          frameOffset,
        );
      }
    }
  }

  return results;
}

function wrapLayerWithAncestors(
  ctx: CompileContext,
  layer: LottieLayer,
  byInd: Map<number, LottieLayer>,
  layerPath: string,
  layerId: string,
  contentNodes: SceneNode[],
  startFrame: number,
  endFrame: number,
  durSec: number,
  isStaticMask = false,
): SceneNode[] {
  const chain: LottieLayer[] = [];
  const visited = new Set<number>();
  let cur: LottieLayer | undefined = layer;
  while (cur) {
    chain.unshift(cur);
    if (cur.parent !== undefined && !visited.has(cur.parent)) {
      visited.add(cur.parent);
      cur = byInd.get(cur.parent);
    } else {
      break;
    }
  }

  let wrapped: SceneNode[] = contentNodes;
  for (let idx = chain.length - 1; idx >= 0; idx--) {
    const link = chain[idx];
    // Lottie layer keyframes are already in composition time — never shift by link.st
    const baseTr = evalTransform(link.ks, startFrame);
    const isAnim = !isStaticMask && hasAnimatedTransform(link.ks);
    const linkPath = `${layerPath}/anc_${idx}_${link.ind ?? idx}`;

    if (isAnim && link.ks) {
      const animPartId = nextId(ctx, `${link.nm || 'bone'}_${layerId}`);
      const animTargetPath = `${linkPath}/anim`;
      const innerTf = buildStaticTransformAttr(baseTr, false);
      const animAttrs: Record<string, string> = {};
      if (innerTf) animAttrs.transform = innerTf;
      if (!isPropAnimated(link.ks.o) && baseTr.op < 99.9) {
        animAttrs.opacity = String(r3(baseTr.op / 100));
      }

      const animNode: SceneNode = {
        t: 'g',
        p: animTargetPath,
        a: Object.keys(animAttrs).length ? animAttrs : undefined,
        c: wrapped,
      };
      registerTransformAnimation(
        ctx,
        animPartId,
        animTargetPath,
        link.ks,
        baseTr,
        startFrame,
        endFrame,
        durSec,
        0,
      );

      const outerAttrs: Record<string, string> = {};
      if (Math.abs(baseTr.px) > 0.01 || Math.abs(baseTr.py) > 0.01) {
        outerAttrs.transform = `translate(${r2(baseTr.px)} ${r2(baseTr.py)})`;
      }
      wrapped = [
        {
          t: 'g',
          p: linkPath,
          a: Object.keys(outerAttrs).length ? outerAttrs : undefined,
          c: [animNode],
        },
      ];
    } else {
      const tf = buildStaticTransformAttr(baseTr, true);
      const attrs: Record<string, string> = {};
      if (tf) attrs.transform = tf;
      if (baseTr.op < 99.9) attrs.opacity = String(r3(baseTr.op / 100));
      wrapped = [
        {
          t: 'g',
          p: linkPath,
          a: Object.keys(attrs).length ? attrs : undefined,
          c: wrapped,
        },
      ];
    }
  }
  return wrapped;
}

function compileCompLayers(
  ctx: CompileContext,
  layers: LottieLayer[],
  parentPath: string,
  startFrame: number,
  endFrame: number,
  durSec: number,
  depth = 0,
): SceneNode[] {
  if (depth > 5) return [];

  // Detect repeating single-asset precomp loop (e.g., Cat_laughing_loudly repeating comp_1 22x)
  const visiblePrecomps = layers.filter((l) => !l.hd && l.ty === 0 && l.refId);
  if (
    visiblePrecomps.length >= 3 &&
    visiblePrecomps.length === layers.filter((l) => !l.hd).length &&
    new Set(visiblePrecomps.map((l) => l.refId)).size === 1
  ) {
    const firstLoop = [...visiblePrecomps].sort((a, b) => (a.ip ?? 0) - (b.ip ?? 0))[0];
    const subAsset = ctx.assetMap.get(firstLoop.refId!);
    if (subAsset?.layers) {
      const loopSpan = Math.max(4, (firstLoop.op ?? endFrame) - (firstLoop.ip ?? 0));
      const loopDur = Math.max(0.24, loopSpan / ctx.fps);
      return compileCompLayers(
        ctx,
        subAsset.layers,
        parentPath,
        0,
        loopSpan,
        loopDur,
        depth + 1,
      );
    }
  }

  const byInd = new Map<number, LottieLayer>();
  for (const l of layers) {
    if (typeof l.ind === 'number') byInd.set(l.ind, l);
  }

  // Map each track-matted layer (tt=1 Alpha Matte, tt=2 Inverted Alpha Matte) to its matte layer (immediately preceding in layers[])
  const matteSourceByLayer = new Map<LottieLayer, { source: LottieLayer; mode: number }>();
  for (let i = 1; i < layers.length; i++) {
    const l = layers[i];
    if ((l.tt === 1 || l.tt === 2) && layers[i - 1]) {
      matteSourceByLayer.set(l, { source: layers[i - 1], mode: l.tt });
    }
  }

  // Render bottom-to-top (reverse Lottie order)
  const ordered = [...layers].reverse();
  const nodes: SceneNode[] = [];
  const compW = Math.max(16, Math.round(ctx.doc.w ?? 500));
  const compH = Math.max(16, Math.round(ctx.doc.h ?? 500));

  for (const layer of ordered) {
    // Skip hidden helper layers, track matte source shapes, and null layers when rendering visible geometry
    if (layer.hd || layer.td === 1) continue;
    if (layer.ty !== 4 && layer.ty !== 0 && layer.ty !== 1) continue;

    const layerId = nextId(ctx, layer.nm || `layer_${layer.ind ?? 0}`);
    const layerPath = `${parentPath}/${layerId}`;

    let contentNodes: SceneNode[] = [];
    if (layer.ty === 4 && layer.shapes) {
      contentNodes = compileShapeItems(
        ctx,
        layer.shapes,
        layerPath,
        startFrame,
        endFrame,
        durSec,
        0,
      );
    } else if (layer.ty === 0 && layer.refId) {
      const subAsset = ctx.assetMap.get(layer.refId);
      if (subAsset?.layers) {
        contentNodes = compileCompLayers(
          ctx,
          subAsset.layers,
          layerPath,
          startFrame,
          endFrame,
          durSec,
          depth + 1,
        );
      }
    } else if (layer.ty === 1 && layer.sc) {
      ctx.vectorShapeCount += 1;
      contentNodes = [
        {
          t: 'rect',
          p: `${layerPath}/solid`,
          a: {
            x: '0',
            y: '0',
            width: String(layer.sw ?? compW),
            height: String(layer.sh ?? compH),
            fill: layer.sc,
          },
        },
      ];
    }

    if (contentNodes.length === 0) continue;

    let wrapped = wrapLayerWithAncestors(
      ctx,
      layer,
      byInd,
      layerPath,
      layerId,
      contentNodes,
      startFrame,
      endFrame,
      durSec,
      false,
    );

    // Apply SVG <mask> if this layer uses an Alpha (tt=1) or Inverted Alpha (tt=2) Track Matte
    const matteInfo = matteSourceByLayer.get(layer);
    if (matteInfo && matteInfo.source.ty === 4 && matteInfo.source.shapes) {
      const maskId = nextId(ctx, `matte_${layer.nm || layer.ind || 'm'}`);
      const isInverted = matteInfo.mode === 2;
      const maskBg = isInverted ? '#FFFFFF' : '#000000';
      const maskShapeFill = isInverted ? '#000000' : '#FFFFFF';
      const mattePath = `LottieDefs/${maskId}`;
      const matteShapes = compileShapeItems(
        ctx,
        matteInfo.source.shapes,
        mattePath,
        startFrame,
        endFrame,
        durSec,
        0,
        undefined,
        maskShapeFill,
      );
      if (matteShapes.length > 0) {
        const wrappedMatte = wrapLayerWithAncestors(
          ctx,
          matteInfo.source,
          byInd,
          mattePath,
          maskId,
          matteShapes,
          startFrame,
          endFrame,
          durSec,
          true,
        );
        ctx.defs.push({
          t: 'mask',
          p: mattePath,
          a: {
            id: maskId,
            maskUnits: 'userSpaceOnUse',
            x: '0',
            y: '0',
            width: String(compW),
            height: String(compH),
          },
          c: [
            {
              t: 'rect',
              p: `${mattePath}/bg`,
              a: {
                x: '0',
                y: '0',
                width: String(compW),
                height: String(compH),
                fill: maskBg,
              },
            },
            ...wrappedMatte,
          ],
        });
        wrapped = [
          {
            t: 'g',
            p: `${layerPath}/masked`,
            a: { mask: `url(#${maskId})` },
            c: wrapped,
          },
        ];
      }
    }

    nodes.push(...wrapped);
  }

  return nodes;
}

function summarizeRasterLottie(doc: LottieDocument): {
  rasterLayerCount: number;
  layerMotionSummary: RasterMotionSummary[];
  primaryRasterDataUrl?: string;
} {
  const assets = doc.assets ?? [];
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const layers = doc.layers ?? [];
  const rasterLayers = layers.filter((l) => l.ty === 2 && !l.hd);
  const layerMotionSummary: RasterMotionSummary[] = [];

  for (const l of rasterLayers) {
    const ks = l.ks ?? {};
    const animProps: string[] = [];
    if (isPropAnimated(ks.p)) animProps.push('position');
    if (isPropAnimated(ks.r)) animProps.push('rotation');
    if (isPropAnimated(ks.s)) animProps.push('scale');
    if (isPropAnimated(ks.o)) animProps.push('opacity');

    let rotationRange: [number, number] | undefined;
    if (isPropAnimated(ks.r) && isKeyframeArray(ks.r?.k)) {
      const vals = ks.r!.k
        .map((k) => extractNumArray(k.s)?.[0])
        .filter((v): v is number => typeof v === 'number');
      if (vals.length > 0) {
        rotationRange = [r2(Math.min(...vals)), r2(Math.max(...vals))];
      }
    }
    const asset = l.refId ? assetMap.get(l.refId) : undefined;
    layerMotionSummary.push({
      layerName: l.nm || l.refId || 'layer',
      width: asset?.w,
      height: asset?.h,
      animatedProps: animProps,
      rotationRange,
    });
  }

  const dataAssets = assets
    .filter((a) => typeof a.p === 'string' && a.p.startsWith('data:image/'))
    .sort((a, b) => (b.p?.length ?? 0) - (a.p?.length ?? 0));

  return {
    rasterLayerCount: rasterLayers.length,
    layerMotionSummary,
    primaryRasterDataUrl: dataAssets[0]?.p,
  };
}

export function compileLottieToRig(
  doc: LottieDocument,
  options?: { title?: string; description?: string },
): LottieCompileResult {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.layers)) {
    return {
      ok: false,
      isRasterOnly: false,
      width: 500,
      height: 500,
      fps: 30,
      durationSec: 2,
      viewBox: '0 0 500 500',
      vectorShapeCount: 0,
      rasterLayerCount: 0,
      animatedTrackCount: 0,
      error: 'Invalid Lottie JSON: missing layers array.',
    };
  }

  const width = Math.max(16, Math.round(doc.w ?? 500));
  const height = Math.max(16, Math.round(doc.h ?? 500));
  const fps = Math.max(1, doc.fr ?? 30);
  const ip = doc.ip ?? 0;
  const op = Math.max(ip + 1, doc.op ?? ip + fps * 2);
  const durationSec = r3((op - ip) / fps);
  const viewBox = `0 0 ${width} ${height}`;

  const rasterInfo = summarizeRasterLottie(doc);
  const assetMap = new Map<string, LottieAsset>();
  for (const a of doc.assets ?? []) {
    if (a?.id) assetMap.set(a.id, a);
  }

  const ctx: CompileContext = {
    doc,
    assetMap,
    fps,
    ip,
    op,
    durationSec,
    parts: {},
    animations: [],
    defs: [],
    colorCounts: new Map(),
    vectorShapeCount: 0,
    uidCounter: 0,
  };

  const compiledChildren = compileCompLayers(
    ctx,
    doc.layers,
    'LottieRoot',
    ip,
    op,
    durationSec,
    0,
  );

  if (ctx.vectorShapeCount === 0) {
    return {
      ok: false,
      isRasterOnly: rasterInfo.rasterLayerCount > 0,
      width,
      height,
      fps,
      durationSec,
      viewBox,
      vectorShapeCount: 0,
      rasterLayerCount: rasterInfo.rasterLayerCount,
      animatedTrackCount: 0,
      layerMotionSummary: rasterInfo.layerMotionSummary,
      primaryRasterDataUrl: rasterInfo.primaryRasterDataUrl,
      error:
        rasterInfo.rasterLayerCount > 0
          ? 'This Lottie file contains embedded raster PNGs rather than vector paths.'
          : 'No renderable vector paths found in this Lottie file.',
    };
  }

  // Pick dominant saturated fill color for live Studio palette remapping
  let baseAccentColor: string | undefined;
  let maxCount = 0;
  for (const [hex, count] of ctx.colorCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      baseAccentColor = hex;
    }
  }

  const rootChildren: SceneNode[] =
    ctx.defs.length > 0
      ? [{ t: 'defs', p: 'LottieDefs', c: ctx.defs }, ...compiledChildren]
      : compiledChildren;

  const scene: SceneNode = {
    t: 'svg',
    p: '',
    a: { viewBox },
    c: rootChildren,
  };

  const title = options?.title || doc.nm || 'Compiled Vector Animation';
  const rig: Rig = {
    title,
    description: options?.description || 'Pure-code SVG + CSS animation compiled directly from vector keyframes.',
    baseAccentColor,
    intensityMode: 'motion',
    parts: ctx.parts,
    animations: ctx.animations,
  };

  return {
    ok: true,
    isRasterOnly: false,
    width,
    height,
    fps,
    durationSec,
    viewBox,
    scene,
    rig,
    vectorShapeCount: ctx.vectorShapeCount,
    rasterLayerCount: rasterInfo.rasterLayerCount,
    animatedTrackCount: ctx.animations.length,
  };
}

export function compileLottieToMedicalScene(
  doc: LottieDocument,
  meta: {
    id: string;
    title: string;
    category?: SceneCategory;
    icdReference?: string;
    clinicalSummary?: string;
    sourceInspiration?: string;
  },
): { ok: true; scene: MedicalScene } | { ok: false; result: LottieCompileResult } {
  const compiled = compileLottieToRig(doc, {
    title: meta.title,
    description: meta.clinicalSummary,
  });

  if (!compiled.ok || !compiled.scene || !compiled.rig) {
    return { ok: false, result: compiled };
  }

  const scene: MedicalScene = {
    id: meta.id,
    title: meta.title,
    subtitle: `Pure SVG · ${compiled.animatedTrackCount} tracks`,
    category: meta.category ?? 'Patient Care',
    sourceInspiration: meta.sourceInspiration ?? 'Pure-Code Vector Compilation',
    animationType: `Pure CSS Rig · ${compiled.animatedTrackCount} tracks`,
    icdReference: meta.icdReference ?? 'Vector Reference',
    clinicalSummary:
      meta.clinicalSummary ??
      'Compiled directly from vector keyframes into standalone editable SVG paths and CSS animations with zero runtime players.',
    representationNotes: '100% pure-code SVG SceneNode + CSS @keyframes (no external Lottie player).',
    anatomicalNotes: [
      {
        label: 'Pure Vector Paths',
        detail: `${compiled.vectorShapeCount} compiled SVG shapes inside ${compiled.viewBox}.`,
      },
      {
        label: 'Zero Runtime Player',
        detail: `${compiled.animatedTrackCount} native CSS @keyframes tracks — runs anywhere SVG renders.`,
      },
      {
        label: 'Editable Rig',
        detail: 'Supports live palette recoloring, speed scaling, pause, and standalone SVG export.',
      },
    ],
    viewBox: compiled.viewBox,
    rigged: {
      scene: compiled.scene,
      rig: compiled.rig,
    },
    svgBody: '',
    sceneCss: '',
    isAiGenerated: true,
    createdAt: new Date().toISOString(),
  };

  return { ok: true, scene };
}
