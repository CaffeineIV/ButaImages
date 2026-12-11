/**
 * Procedural 2D Canvas Sakuga VFX Engine
 *
 * Implements the authentic hand-drawn anime VFX rendering math from
 * finktheartist/sakuga-vfx (MIT License, Copyright 2026 Justin Finkelman):
 *  - Multi-lobe unified Path2D cumulus clouds (`blob` + `puff`) with two-tone cel shading,
 *    crisp single-contour ink outline, and delicate interior cumulus curl arcs
 *  - Lumpy cel-shaded `evenodd` smoke rings (`donut`)
 *  - Concave 4-point anime `kira` glints, celestial stardust motes, and levitation rings
 *  - Zero blur, zero muddy gradients, zero opacity fade — shapes exit by shrinking or thinning
 *  - Split `back` and `front` draw passes + critically/under-damped `SakugaSpring` squash-and-stretch
 */

export interface SakugaPalette {
  fill: string;
  shade: string;
  line: string;
  accent: string;
  magic: string;
  magicSky: string;
  magicGold: string;
}

/** Harmonized directly with the Eyeless Cat palette (`#212736` ink, `#CBD5F0` cel shade, `#E07A5F` accent) */
export const DEFAULT_SAKUGA_PALETTE: SakugaPalette = {
  fill: '#FFFFFF',
  shade: '#CBD5F0',
  line: '#212736',
  accent: '#E07A5F',
  magic: '#7C6BFF',
  magicSky: '#38BDF8',
  magicGold: '#F59E0B',
};

export type VfxLayer = 'back' | 'front';

export type VfxEffectKind =
  | 'puff'
  | 'donut'
  | 'burst'
  | 'ring'
  | 'shards'
  | 'lines'
  | 'ticks'
  | 'wob'
  | 'kira'
  | 'magic-mote'
  | 'magic-ring';

const TAU = Math.PI * 2;

interface BaseEffect {
  kind: VfxEffectKind;
  layer: VfxLayer;
  age: number;
  life: number;
  x: number;
  y: number;
}

interface PuffLobe {
  a: number;
  d: number;
  r: number;
  ph: number;
  sp: number;
}

interface PuffEffect extends BaseEffect {
  kind: 'puff';
  vx: number;
  vy: number;
  size: number;
  lobes: PuffLobe[];
  lw: number;
  lx: number;
  deep: number;
  shadeOverride?: string;
}

interface DonutEffect extends BaseEffect {
  kind: 'donut';
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  rot: number;
  seed: number;
  lw: number;
}

interface BurstEffect extends BaseEffect {
  kind: 'burst';
  r: number;
  points: number;
  rot: number;
  spikes: number[];
  lw: number;
}

interface RingEffect extends BaseEffect {
  kind: 'ring';
  rx0: number;
  rx1: number;
  ryRatio: number;
  lw: number;
  accent: boolean;
}

interface ShardPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  s: number;
  accent: boolean;
}

interface ShardsEffect extends BaseEffect {
  kind: 'shards';
  pieces: ShardPiece[];
  gravity: number;
}

interface SpeedLinePiece {
  ox: number;
  oy: number;
  len: number;
  w: number;
  delay: number;
  accent: boolean;
}

interface LinesEffect extends BaseEffect {
  kind: 'lines';
  angle: number;
  speed: number;
  pieces: SpeedLinePiece[];
}

interface TickPiece {
  angle: number;
  dist: number;
  len: number;
  w: number;
}

interface TicksEffect extends BaseEffect {
  kind: 'ticks';
  pieces: TickPiece[];
}

interface WobEffect extends BaseEffect {
  kind: 'wob';
  dir: 1 | -1;
  radius: number;
  lw: number;
}

interface KiraEffect extends BaseEffect {
  kind: 'kira';
  vx: number;
  vy: number;
  r: number;
  rot: number;
  fillColor?: string;
  strokeColor?: string;
  accent: boolean;
}

interface MagicMotePiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  freq: number;
  sway: number;
  shape: 'diamond' | 'dot' | 'crescent';
  colorKey: 'magic' | 'magicSky' | 'magicGold' | 'fill';
}

interface MagicMoteEffect extends BaseEffect {
  kind: 'magic-mote';
  pieces: MagicMotePiece[];
}

interface MagicRingEffect extends BaseEffect {
  kind: 'magic-ring';
  vx: number;
  vy: number;
  rx0: number;
  rx1: number;
  ryRatio: number;
  rot: number;
  lw: number;
  colorKey: 'magic' | 'magicSky' | 'magicGold';
}

type SakugaEffect =
  | PuffEffect
  | DonutEffect
  | BurstEffect
  | RingEffect
  | ShardsEffect
  | LinesEffect
  | TicksEffect
  | WobEffect
  | KiraEffect
  | MagicMoteEffect
  | MagicRingEffect;

/**
 * Critically/under-damped spring with fixed 8ms substep integration (matching sakuga-vfx Spring).
 */
export class SakugaSpring {
  public v: number;
  public target: number;
  public vel = 0;
  public k: number;
  public d: number;

  constructor(initial = 0, k = 320, d = 20) {
    this.v = initial;
    this.target = initial;
    this.k = k;
    this.d = d;
  }

  impulse(dv: number): void {
    this.vel += dv;
  }

  step(dtSec: number): number {
    const safeDt = Math.max(0, Math.min(0.05, dtSec));
    let rem = safeDt;
    while (rem > 0.0001) {
      const h = Math.min(rem, 0.008);
      const a = (this.target - this.v) * this.k - this.vel * this.d;
      this.vel += a * h;
      this.v += this.vel * h;
      rem -= h;
    }
    return this.v;
  }
}

function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInCubic(t: number): number {
  const u = clamp01(t);
  return u * u * u;
}

function easeOutBack(t: number, overshoot = 1.70158): number {
  const u = clamp01(t) - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

/**
 * Authentic `finktheartist/sakuga-vfx` `blob(cs, lw, { lx, arcs, deep })` renderer:
 * Draws overlapping circles as ONE unified Path2D silhouette with:
 *  1. Crisp outer outline (zero internal circle seams!)
 *  2. Clipped two-tone cel shade (`shade` base + offset `fill` highlight)
 *  3. Delicate interior cumulus curl arcs on medium/large clouds
 */
function drawSakugaBlob(
  ctx: CanvasRenderingContext2D,
  circles: ReadonlyArray<[number, number, number]>,
  lw: number,
  pal: SakugaPalette,
  opts?: { lx?: number; arcs?: boolean; deep?: number; shade?: string; fill?: string },
): void {
  if (circles.length === 0) return;
  const lx = opts?.lx ?? 0.5;
  const deep = opts?.deep ?? 1.5;
  const arcs = opts?.arcs ?? false;
  const shadeColor = opts?.shade ?? pal.shade;
  const fillColor = opts?.fill ?? pal.fill;

  if (typeof Path2D === 'undefined') {
    // Headless fallback for environments without Path2D
    ctx.save();
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = lw;
    for (const [x, y, r] of circles) {
      if (r <= 0.35) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const u = new Path2D();
  let visibleCount = 0;
  let r0 = 0;
  for (const [x, y, r] of circles) {
    if (r > 0.35) {
      u.moveTo(x + r, y);
      u.arc(x, y, r, 0, TAU);
      if (visibleCount === 0) r0 = r;
      visibleCount++;
    }
  }
  if (visibleCount === 0) return;

  // 1. Unified outer silhouette outline (double width so half sits cleanly outside the clip!)
  ctx.save();
  ctx.lineWidth = lw * 2;
  ctx.strokeStyle = pal.line;
  ctx.lineJoin = 'round';
  ctx.stroke(u);
  ctx.restore();

  // 2. Clipped interior: fill flat cel shade, then offset union up-left for crisp highlight
  ctx.save();
  ctx.clip(u);
  ctx.fillStyle = shadeColor;
  ctx.fillRect(-1e4, -1e4, 2e4, 2e4);

  ctx.save();
  ctx.translate(lx * r0 * 0.2 * deep, -r0 * 0.26 * deep);
  ctx.fillStyle = fillColor;
  ctx.fill(u);
  ctx.restore();

  // 3. Delicate interior anime cumulus curl arcs
  if (arcs) {
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(0.75, lw * 0.72);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x, y, rr] of circles) {
      if (rr > 3.2) {
        ctx.moveTo(x + Math.cos(-2.7) * rr, y + Math.sin(-2.7) * rr);
        ctx.arc(x, y, rr, -2.7, -0.5);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawPuff(
  ctx: CanvasRenderingContext2D,
  e: PuffEffect,
  pal: SakugaPalette,
): void {
  const t = e.age;
  const k = clamp01(t / e.life);
  const outK = easeOutCubic(k);
  const grow = easeOutBack(clamp01(t / 0.22), 1.45);
  const die = 1 - easeInCubic(clamp01((k - 0.55) / 0.45));
  const scale = grow * die;
  if (scale <= 0.03) return;

  const px = e.x + e.vx * outK * e.life;
  const py = e.y + e.vy * outK * e.life;
  const circles: Array<[number, number, number]> = [];

  for (let i = 0; i < e.lobes.length; i++) {
    const l = e.lobes[i];
    const ang = l.a + t * 0.9 * l.sp;
    const spreadDist = l.d * (0.5 + outK * 0.9);
    const lx = px + Math.cos(ang) * spreadDist;
    const ly = py + Math.sin(ang) * spreadDist - outK * 5 * l.sp;
    const lr = l.r * scale * (1 + Math.sin(t * 9 + l.ph) * 0.05);
    if (lr > 0.4) {
      circles.push([lx, ly, lr]);
    }
  }

  if (circles.length === 0) return;
  const thinLw = Math.max(0.85, e.lw * (k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1));
  drawSakugaBlob(ctx, circles, thinLw, pal, {
    lx: e.lx,
    arcs: e.size > 6.5 && k < 0.82,
    deep: e.deep,
    shade: e.shadeOverride ?? pal.shade,
  });
}

/**
 * Authentic `finktheartist/sakuga-vfx` lumpy cel-shaded `evenodd` smoke ring (`donut`).
 */
function drawDonut(
  ctx: CanvasRenderingContext2D,
  e: DonutEffect,
  pal: SakugaPalette,
): void {
  const k = clamp01(e.age / e.life);
  const outK = easeOutCubic(k);
  const grow = easeOutBack(clamp01(e.age / 0.16), 1.35);
  const die = 1 - easeInCubic(clamp01((k - 0.58) / 0.42));
  if (die <= 0.04) return;

  const rx = e.rx * (0.48 + 0.68 * outK) * grow * (0.65 + 0.35 * die);
  const ry = e.ry * (0.48 + 0.68 * outK) * grow * (0.65 + 0.35 * die);
  if (rx < 2.5 || ry < 1.5) return;

  const hole = Math.min(0.84, 0.42 + 0.28 * k);
  const cx = e.x + e.vx * outK * e.life;
  const cy = e.y + e.vy * outK * e.life;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(e.rot);

  if (typeof Path2D === 'undefined') {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(1, e.lw * die);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const p = new Path2D();
  const segs = 40;
  // Outer lumpy contour
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    const wobble = 1 + Math.sin(a * 5 + e.seed) * 0.09 + Math.cos(a * 3 - e.seed) * 0.05;
    const x = Math.cos(a) * rx * wobble;
    const y = Math.sin(a) * ry * wobble;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();

  // Inner lumpy hole (opposite winding for clean evenodd cutout)
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * TAU;
    const wobble = hole + Math.sin(a * 5 + e.seed) * 0.05;
    const x = Math.cos(a) * rx * wobble;
    const y = Math.sin(a) * ry * wobble;
    if (i === segs) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();

  // 1. Crisp outer + inner ink contour
  ctx.save();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = Math.max(1.1, e.lw * 1.9 * die);
  ctx.lineJoin = 'round';
  ctx.stroke(p);
  ctx.restore();

  // 2. Clipped two-tone cel shade
  ctx.save();
  ctx.clip(p, 'evenodd');
  ctx.fillStyle = pal.shade;
  ctx.fillRect(-rx * 2, -ry * 2, rx * 4, ry * 4);
  ctx.translate(rx * 0.06, -ry * 0.22);
  ctx.fillStyle = pal.fill;
  ctx.fill(p, 'evenodd');
  ctx.restore();

  ctx.restore();
}

function traceStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: readonly number[],
  rot: number,
): void {
  const n = spikes.length;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i / (n * 2)) * TAU;
    const isOuter = i % 2 === 0;
    const r = isOuter ? outerR * spikes[i >> 1] : innerR;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r * 0.78;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  e: BurstEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  const grow = easeOutCubic(Math.min(1, t / 0.36));
  const shrink = t < 0.34 ? 1 : Math.max(0, 1 - (t - 0.34) / 0.66);
  const r = e.r * grow * (0.45 + 0.55 * shrink);
  if (r < 2 || shrink <= 0.02) return;

  ctx.save();
  traceStarburst(ctx, e.x, e.y, r * 1.18, r * 0.32, e.spikes, e.rot + 0.14);
  ctx.fillStyle = pal.accent;
  ctx.fill();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = Math.max(1, e.lw * shrink);
  ctx.lineJoin = 'miter';
  ctx.stroke();

  traceStarburst(ctx, e.x, e.y, r * 0.84, r * 0.24, e.spikes, e.rot);
  ctx.fillStyle = pal.fill;
  ctx.fill();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = Math.max(0.9, e.lw * 0.85 * shrink);
  ctx.stroke();
  ctx.restore();
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  e: RingEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  const ease = easeOutCubic(t);
  const rx = e.rx0 + (e.rx1 - e.rx0) * ease;
  const ry = rx * e.ryRatio;
  const lw = e.lw * (1 - t);
  if (lw < 0.35) return;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(e.x, e.y, rx, ry, 0, 0, TAU);
  ctx.strokeStyle = e.accent ? pal.accent : pal.line;
  ctx.lineWidth = lw;
  ctx.stroke();
  ctx.restore();
}

function drawShards(
  ctx: CanvasRenderingContext2D,
  e: ShardsEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  const scale = t < 0.45 ? 1 : Math.max(0, 1 - (t - 0.45) / 0.55);
  if (scale <= 0.04) return;

  for (const p of e.pieces) {
    const s = p.s * scale;
    if (s < 0.9) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.beginPath();
    ctx.moveTo(s * 1.25, 0);
    ctx.lineTo(-s * 0.7, -s * 0.65);
    ctx.lineTo(-s * 0.95, s * 0.55);
    ctx.closePath();
    ctx.fillStyle = p.accent ? pal.accent : pal.fill;
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(0.8, 1.35 * scale);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  e: LinesEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.angle);

  for (const p of e.pieces) {
    const lt = clamp01((t - p.delay) / Math.max(0.15, 1 - p.delay));
    if (lt <= 0 || lt >= 1) continue;
    const travel = easeOutCubic(lt) * e.speed;
    const tailShrink = lt < 0.35 ? lt / 0.35 : 1 - (lt - 0.35) / 0.65;
    const curLen = p.len * Math.max(0, tailShrink);
    const curW = p.w * (1 - lt * 0.7);
    if (curLen < 2 || curW < 0.4) continue;

    ctx.beginPath();
    ctx.moveTo(p.ox + travel, p.oy);
    ctx.lineTo(p.ox + travel - curLen, p.oy);
    ctx.strokeStyle = p.accent ? pal.accent : pal.line;
    ctx.lineWidth = curW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawTicks(
  ctx: CanvasRenderingContext2D,
  e: TicksEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  const push = easeOutCubic(t);
  const thin = Math.max(0, 1 - t);
  if (thin < 0.05) return;

  ctx.save();
  for (const p of e.pieces) {
    const d0 = p.dist * (0.45 + 0.8 * push);
    const d1 = d0 + p.len * thin;
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    const perpX = -sin * p.w * thin * 0.5;
    const perpY = cos * p.w * thin * 0.5;

    ctx.beginPath();
    ctx.moveTo(e.x + cos * d1, e.y + sin * d1);
    ctx.lineTo(e.x + cos * d0 + perpX, e.y + sin * d0 + perpY);
    ctx.lineTo(e.x + cos * d0 - perpX, e.y + sin * d0 - perpY);
    ctx.closePath();
    ctx.fillStyle = pal.accent;
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(0.7, 1.15 * thin);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWob(
  ctx: CanvasRenderingContext2D,
  e: WobEffect,
  pal: SakugaPalette,
): void {
  const t = clamp01(e.age / e.life);
  const thin = Math.max(0, 1 - t);
  if (thin < 0.06) return;

  const spread = 1 + easeOutCubic(t) * 0.45;
  ctx.save();
  ctx.strokeStyle = pal.line;
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const r = (e.radius + i * 7.5) * spread;
    const baseAngle = e.dir > 0 ? 0 : Math.PI;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, baseAngle - 0.52, baseAngle + 0.52);
    ctx.lineWidth = Math.max(0.8, (e.lw - i * 0.5) * thin);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Authentic `finktheartist/sakuga-vfx` concave 4-point `kira` star glint:
 * opens and closes smoothly via `sin(k * PI)^0.6` with sharp concave quadratic curves!
 */
function drawKira(
  ctx: CanvasRenderingContext2D,
  e: KiraEffect,
  pal: SakugaPalette,
): void {
  const k = clamp01(e.age / e.life);
  const s = e.r * Math.pow(Math.max(0, Math.sin(k * Math.PI)), 0.6);
  if (s < 1.1) return;
  const q = s * 0.16;
  const sx = s * 0.72;

  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.rot + k * 0.42);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(q, -q, sx, 0);
  ctx.quadraticCurveTo(q, q, 0, s);
  ctx.quadraticCurveTo(-q, q, -sx, 0);
  ctx.quadraticCurveTo(-q, -q, 0, -s);
  ctx.closePath();

  ctx.fillStyle = e.fillColor ?? (e.accent ? pal.fill : pal.fill);
  ctx.fill();
  ctx.strokeStyle = e.strokeColor ?? (e.accent ? pal.accent : pal.line);
  ctx.lineWidth = Math.max(0.85, 1.35 * (1 - k * 0.35));
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * Crisp anime magical stardust motes (diamonds, glowing pips, tiny crescents) that
 * drift gently and exit purely by shrinking — zero blurry neon fog!
 */
function drawMagicMotes(
  ctx: CanvasRenderingContext2D,
  e: MagicMoteEffect,
  pal: SakugaPalette,
): void {
  const k = clamp01(e.age / e.life);
  const env = Math.pow(Math.max(0, Math.sin(k * Math.PI)), 0.55);
  if (env < 0.05) return;

  for (const p of e.pieces) {
    const twinkle = 0.75 + 0.35 * Math.sin(e.age * p.freq + p.phase);
    const r = p.r * env * twinkle;
    if (r < 0.75) continue;

    const color =
      p.colorKey === 'magic'
        ? pal.magic
        : p.colorKey === 'magicSky'
          ? pal.magicSky
          : p.colorKey === 'magicGold'
            ? pal.magicGold
            : pal.fill;

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.shape === 'diamond') {
      ctx.rotate(p.phase * 0.4 + e.age * 0.9);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.35);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(0, r * 1.35);
      ctx.lineTo(-r * 0.85, 0);
      ctx.closePath();
      ctx.fillStyle = pal.fill;
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.85, 1.2 * env);
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else if (p.shape === 'crescent') {
      ctx.rotate(p.phase + e.age * 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.arc(r * 0.38, 0, r * 0.88, Math.PI * 0.55, -Math.PI * 0.55, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = Math.max(0.7, 0.95 * env);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = Math.max(0.6, 0.85 * env);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Delicate tilted magical levitation halo ring that expands & thins cleanly.
 */
function drawMagicRing(
  ctx: CanvasRenderingContext2D,
  e: MagicRingEffect,
  pal: SakugaPalette,
): void {
  const k = clamp01(e.age / e.life);
  const outK = easeOutCubic(k);
  const rx = e.rx0 + (e.rx1 - e.rx0) * outK;
  const ry = rx * e.ryRatio;
  const lw = e.lw * (1 - k);
  if (lw < 0.35 || rx < 2) return;

  const color =
    e.colorKey === 'magic'
      ? pal.magic
      : e.colorKey === 'magicSky'
        ? pal.magicSky
        : pal.magicGold;

  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.rotate(e.rot);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.stroke();

  // Delicate outer accent highlight arc
  if (lw > 0.7) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.12, ry * 1.12, 0, -2.5, -0.7);
    ctx.strokeStyle = pal.fill;
    ctx.lineWidth = lw * 0.65;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export class SakugaVfxEngine {
  private effects: SakugaEffect[] = [];
  private readonly maxEffects: number;
  private readonly rng: () => number;
  public palette: SakugaPalette;

  /** Impact squash-and-stretch springs (target 1.0 -> impulse on takeoff/landing/bounce!) */
  public readonly scaleXSpring = new SakugaSpring(1, 360, 20);
  public readonly scaleYSpring = new SakugaSpring(1, 360, 20);

  constructor(options?: {
    palette?: Partial<SakugaPalette>;
    maxEffects?: number;
    rng?: () => number;
  }) {
    this.palette = { ...DEFAULT_SAKUGA_PALETTE, ...options?.palette };
    this.maxEffects = options?.maxEffects ?? 130;
    this.rng = options?.rng ?? Math.random;
  }

  get activeCount(): number {
    return this.effects.length;
  }

  getActiveKinds(): VfxEffectKind[] {
    return this.effects.map((e) => e.kind);
  }

  clear(): void {
    this.effects.length = 0;
    this.scaleXSpring.v = 1;
    this.scaleXSpring.vel = 0;
    this.scaleYSpring.v = 1;
    this.scaleYSpring.vel = 0;
  }

  private push(effect: SakugaEffect): void {
    this.effects.push(effect);
    if (this.effects.length > this.maxEffects) {
      this.effects.splice(0, this.effects.length - this.maxEffects);
    }
  }

  /**
   * Spawns an authentic multi-lobe `finktheartist/sakuga-vfx` cumulus cloud puff.
   */
  spawnPuff(
    x: number,
    y: number,
    opts?: {
      vx?: number;
      vy?: number;
      r?: number;
      n?: number;
      spread?: number;
      life?: number;
      lw?: number;
      lx?: number;
      deep?: number;
      layer?: VfxLayer;
      shadeOverride?: string;
    },
  ): void {
    const size = opts?.r ?? 10 + this.rng() * 5;
    const count = opts?.n ?? 5;
    const spread = opts?.spread ?? 1;
    const lobes: PuffLobe[] = [{ a: 0, d: 0, r: size, ph: 0, sp: 1 }];
    for (let i = 0; i < count; i++) {
      lobes.push({
        a: (i / count) * TAU + (this.rng() - 0.5) * 0.6,
        d: (0.28 + this.rng() * 0.62) * size * spread,
        r: (0.55 + this.rng() * 0.45) * size,
        ph: this.rng() * TAU,
        sp: 0.6 + this.rng() * 0.7,
      });
    }

    this.push({
      kind: 'puff',
      layer: opts?.layer ?? 'back',
      age: 0,
      life: opts?.life ?? 0.62 + this.rng() * 0.22,
      x,
      y,
      vx: opts?.vx ?? (this.rng() - 0.5) * 28,
      vy: opts?.vy ?? -(14 + this.rng() * 18),
      size,
      lobes,
      lw: opts?.lw ?? 1.5,
      lx: opts?.lx ?? 0.5,
      deep: opts?.deep ?? 1.5,
      shadeOverride: opts?.shadeOverride,
    });
  }

  /** Spawns an authentic lumpy cel-shaded anime smoke ring (`evenodd` donut) */
  spawnDonut(
    x: number,
    y: number,
    opts?: {
      vx?: number;
      vy?: number;
      rx?: number;
      ry?: number;
      rot?: number;
      life?: number;
      lw?: number;
      layer?: VfxLayer;
    },
  ): void {
    this.push({
      kind: 'donut',
      layer: opts?.layer ?? 'back',
      age: 0,
      life: opts?.life ?? 0.58,
      x,
      y,
      vx: opts?.vx ?? 0,
      vy: opts?.vy ?? -10,
      rx: opts?.rx ?? 14,
      ry: opts?.ry ?? 8.5,
      rot: opts?.rot ?? 0,
      seed: this.rng() * TAU,
      lw: opts?.lw ?? 1.4,
    });
  }

  /** Spawns an impact starburst */
  spawnBurst(
    x: number,
    y: number,
    opts?: { r?: number; points?: number; life?: number; layer?: VfxLayer },
  ): void {
    const points = opts?.points ?? 8;
    const spikes: number[] = [];
    for (let i = 0; i < points; i++) {
      spikes.push(0.76 + this.rng() * 0.42);
    }
    this.push({
      kind: 'burst',
      layer: opts?.layer ?? 'front',
      age: 0,
      life: opts?.life ?? 0.28,
      x,
      y,
      r: opts?.r ?? 28,
      points,
      rot: this.rng() * TAU,
      spikes,
      lw: 1.8,
    });
  }

  /** Spawns an expanding ground shockwave ring */
  spawnRing(
    x: number,
    y: number,
    opts?: { rx0?: number; rx1?: number; ryRatio?: number; lw?: number; life?: number; accent?: boolean },
  ): void {
    this.push({
      kind: 'ring',
      layer: 'back',
      age: 0,
      life: opts?.life ?? 0.36,
      x,
      y,
      rx0: opts?.rx0 ?? 10,
      rx1: opts?.rx1 ?? 64,
      ryRatio: opts?.ryRatio ?? 0.24,
      lw: opts?.lw ?? 2.6,
      accent: Boolean(opts?.accent),
    });
  }

  /** Spawns tumbling impact shards with gravity */
  spawnShards(
    x: number,
    y: number,
    opts?: { count?: number; speed?: number; life?: number },
  ): void {
    const count = opts?.count ?? 6;
    const baseSpeed = opts?.speed ?? 125;
    const pieces: ShardPiece[] = [];
    for (let i = 0; i < count; i++) {
      const spread = -Math.PI * (0.14 + (i / Math.max(1, count - 1)) * 0.72) + (this.rng() - 0.5) * 0.18;
      const spd = baseSpeed * (0.65 + this.rng() * 0.65);
      pieces.push({
        x: x + (this.rng() - 0.5) * 14,
        y: y - 2,
        vx: Math.cos(spread) * spd,
        vy: Math.sin(spread) * spd - 20,
        rot: this.rng() * TAU,
        vrot: (this.rng() - 0.5) * 12,
        s: 3.4 + this.rng() * 2.8,
        accent: i % 2 === 0,
      });
    }
    this.push({
      kind: 'shards',
      layer: 'front',
      age: 0,
      life: opts?.life ?? 0.44,
      x,
      y,
      pieces,
      gravity: 420,
    });
  }

  /** Spawns crisp anime speed lines */
  spawnLines(
    x: number,
    y: number,
    opts?: { angle?: number; count?: number; len?: number; speed?: number; life?: number; layer?: VfxLayer },
  ): void {
    const count = opts?.count ?? 4;
    const pieces: SpeedLinePiece[] = [];
    for (let i = 0; i < count; i++) {
      pieces.push({
        ox: (this.rng() - 0.5) * 16,
        oy: (i - (count - 1) * 0.5) * 11 + (this.rng() - 0.5) * 4,
        len: (opts?.len ?? 34) * (0.75 + this.rng() * 0.5),
        w: 1.6 + this.rng() * 1.1,
        delay: i * 0.04,
        accent: i === 1,
      });
    }
    this.push({
      kind: 'lines',
      layer: opts?.layer ?? 'back',
      age: 0,
      life: opts?.life ?? 0.28,
      x,
      y,
      angle: opts?.angle ?? Math.PI,
      speed: opts?.speed ?? 44,
      pieces,
    });
  }

  /** Spawns radiating accent impact wedges */
  spawnTicks(
    x: number,
    y: number,
    opts?: { count?: number; dist?: number; len?: number; life?: number; arcStart?: number; arcSpan?: number },
  ): void {
    const count = opts?.count ?? 5;
    const arcStart = opts?.arcStart ?? -Math.PI * 0.92;
    const arcSpan = opts?.arcSpan ?? Math.PI * 0.84;
    const pieces: TickPiece[] = [];
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      pieces.push({
        angle: arcStart + u * arcSpan + (this.rng() - 0.5) * 0.1,
        dist: (opts?.dist ?? 18) * (0.85 + this.rng() * 0.25),
        len: (opts?.len ?? 14) * (0.8 + this.rng() * 0.4),
        w: 3.6 + this.rng() * 1.4,
      });
    }
    this.push({
      kind: 'ticks',
      layer: 'front',
      age: 0,
      life: opts?.life ?? 0.26,
      x,
      y,
      pieces,
    });
  }

  /** Spawns comic double skid/stop wobble arcs */
  spawnWob(x: number, y: number, dir: 1 | -1, radius = 14): void {
    this.push({
      kind: 'wob',
      layer: 'front',
      age: 0,
      life: 0.24,
      x,
      y,
      dir,
      radius,
      lw: 2.1,
    });
  }

  /** Spawns a concave 4-point anime `kira` sparkle glint */
  spawnKira(
    x: number,
    y: number,
    opts?: {
      vx?: number;
      vy?: number;
      r?: number;
      accent?: boolean;
      life?: number;
      fillColor?: string;
      strokeColor?: string;
      layer?: VfxLayer;
    },
  ): void {
    this.push({
      kind: 'kira',
      layer: opts?.layer ?? 'front',
      age: 0,
      life: opts?.life ?? 0.54,
      x,
      y,
      vx: opts?.vx ?? (this.rng() - 0.5) * 14,
      vy: opts?.vy ?? -(6 + this.rng() * 12),
      r: opts?.r ?? 8.5 + this.rng() * 4.5,
      rot: (this.rng() - 0.5) * 0.5,
      accent: opts?.accent ?? this.rng() > 0.45,
      fillColor: opts?.fillColor,
      strokeColor: opts?.strokeColor,
    });
  }

  /** Spawns a cluster of crisp anime celestial stardust motes */
  spawnMagicMotes(
    x: number,
    y: number,
    opts?: { count?: number; vx?: number; vy?: number; spread?: number; life?: number; layer?: VfxLayer },
  ): void {
    const count = opts?.count ?? 4;
    const spread = opts?.spread ?? 24;
    const baseVx = opts?.vx ?? 0;
    const baseVy = opts?.vy ?? -10;
    const colorKeys: Array<'magic' | 'magicSky' | 'magicGold' | 'fill'> = [
      'magic',
      'magicSky',
      'magicGold',
      'magic',
    ];
    const shapes: Array<'diamond' | 'dot' | 'crescent'> = ['diamond', 'dot', 'diamond', 'crescent'];
    const pieces: MagicMotePiece[] = [];
    for (let i = 0; i < count; i++) {
      const a = this.rng() * TAU;
      const d = (0.2 + this.rng() * 0.8) * spread;
      pieces.push({
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d * 0.72,
        vx: baseVx + (this.rng() - 0.5) * 18,
        vy: baseVy - 4 - this.rng() * 16,
        r: 2.3 + this.rng() * 2.5,
        phase: this.rng() * TAU,
        freq: 6 + this.rng() * 5,
        sway: 6 + this.rng() * 10,
        shape: shapes[i % shapes.length],
        colorKey: colorKeys[i % colorKeys.length],
      });
    }
    this.push({
      kind: 'magic-mote',
      layer: opts?.layer ?? 'front',
      age: 0,
      life: opts?.life ?? 0.82 + this.rng() * 0.28,
      x,
      y,
      pieces,
    });
  }

  /** Spawns a delicate tilted celestial levitation halo ring */
  spawnMagicRing(
    x: number,
    y: number,
    opts?: {
      vx?: number;
      vy?: number;
      rx0?: number;
      rx1?: number;
      ryRatio?: number;
      rot?: number;
      lw?: number;
      life?: number;
      colorKey?: 'magic' | 'magicSky' | 'magicGold';
      layer?: VfxLayer;
    },
  ): void {
    this.push({
      kind: 'magic-ring',
      layer: opts?.layer ?? 'back',
      age: 0,
      life: opts?.life ?? 0.58,
      x,
      y,
      vx: opts?.vx ?? 0,
      vy: opts?.vy ?? 6,
      rx0: opts?.rx0 ?? 10,
      rx1: opts?.rx1 ?? 34,
      ryRatio: opts?.ryRatio ?? 0.34,
      rot: opts?.rot ?? 0,
      lw: opts?.lw ?? 2.1,
      colorKey: opts?.colorKey ?? 'magic',
    });
  }

  // ── SEMANTIC MASCOT EVENT PRESETS ──

  /** Jump takeoff: billowing sakuga cumulus clouds + upward speed lines + stretch impulse */
  triggerJumpTakeoff(x: number, groundY: number, dir: 1 | -1): void {
    this.scaleXSpring.impulse(-1.4);
    this.scaleYSpring.impulse(1.85);

    this.spawnRing(x, groundY - 1, { rx0: 8, rx1: 42, lw: 2.2, life: 0.28 });
    this.spawnPuff(x - dir * 14, groundY - 8, {
      vx: -dir * 42,
      vy: -20,
      r: 11.5,
      n: 5,
      life: 0.62,
      layer: 'back',
    });
    this.spawnPuff(x + dir * 10, groundY - 5, {
      vx: dir * 24,
      vy: -14,
      r: 8.5,
      n: 4,
      life: 0.52,
      layer: 'front',
    });
    this.spawnLines(x - dir * 6, groundY - 26, {
      angle: -Math.PI * 0.5 + dir * 0.25,
      count: 3,
      len: 26,
      speed: 36,
      life: 0.24,
      layer: 'back',
    });
  }

  /** Landing impact: crisp starburst + expanding shockwave ring + flanking billowing sakuga clouds + shards */
  triggerLandImpact(x: number, groundY: number, intensity = 1): void {
    const k = Math.max(0.55, Math.min(1.5, intensity));
    this.scaleXSpring.impulse(2.45 * k);
    this.scaleYSpring.impulse(-2.55 * k);

    this.spawnRing(x, groundY, { rx0: 12, rx1: 72 * k, lw: 2.8, life: 0.38 });
    this.spawnRing(x, groundY, { rx0: 6, rx1: 46 * k, lw: 1.9, life: 0.28, accent: true });
    this.spawnBurst(x, groundY - 6, { r: 26 * k, points: 8, life: 0.25, layer: 'front' });
    this.spawnTicks(x, groundY - 8, { count: 5, dist: 18 * k, len: 13 * k, life: 0.26 });
    this.spawnShards(x, groundY - 2, { count: Math.round(5 * k), speed: 120 * k, life: 0.42 });

    // Flanking authentic multi-lobe sakuga cumulus dust clouds
    this.spawnPuff(x - 24 * k, groundY - 9, {
      vx: -54 * k,
      vy: -24 * k,
      r: 12.5 * k,
      n: 5,
      spread: 1.05,
      life: 0.72,
      layer: 'back',
    });
    this.spawnPuff(x + 24 * k, groundY - 9, {
      vx: 54 * k,
      vy: -24 * k,
      r: 12.5 * k,
      n: 5,
      spread: 1.05,
      life: 0.72,
      layer: 'back',
    });
    this.spawnPuff(x - 10 * k, groundY - 6, {
      vx: -26 * k,
      vy: -30 * k,
      r: 9 * k,
      n: 4,
      life: 0.56,
      layer: 'front',
    });
    this.spawnPuff(x + 12 * k, groundY - 5, {
      vx: 28 * k,
      vy: -26 * k,
      r: 8.5 * k,
      n: 4,
      life: 0.54,
      layer: 'front',
    });
  }

  /** Pounce impact: directional burst + billowing clouds + wedges + strong squash */
  triggerPounceImpact(x: number, groundY: number, dir: 1 | -1): void {
    this.triggerLandImpact(x + dir * 10, groundY, 1.15);
    this.spawnLines(x - dir * 16, groundY - 28, {
      angle: dir > 0 ? Math.PI : 0,
      count: 4,
      len: 36,
      speed: 52,
      life: 0.26,
      layer: 'back',
    });
  }

  /** Running / sprinting heel dust puffs & speed lines */
  triggerDashPuff(x: number, groundY: number, dir: 1 | -1, isRunning: boolean): void {
    const heelX = x - dir * (isRunning ? 22 : 16);
    this.spawnPuff(heelX, groundY - 7, {
      vx: -dir * (isRunning ? 42 : 22),
      vy: -(isRunning ? 16 : 9),
      r: isRunning ? 9 : 6.5,
      n: isRunning ? 5 : 4,
      life: isRunning ? 0.55 : 0.44,
      lw: 1.4,
      layer: 'back',
    });
    if (isRunning) {
      this.spawnLines(heelX - dir * 6, groundY - 30, {
        angle: dir > 0 ? Math.PI : 0,
        count: 3,
        len: 30,
        speed: 44,
        life: 0.22,
        layer: 'back',
      });
    }
  }

  /** Braking / skid-pivot turnaround dust puffs + comic wobble arcs */
  triggerSkidStop(x: number, groundY: number, dir: 1 | -1): void {
    this.scaleXSpring.impulse(1.1);
    this.scaleYSpring.impulse(-1.0);
    this.spawnPuff(x + dir * 14, groundY - 8, {
      vx: dir * 32,
      vy: -18,
      r: 10.5,
      n: 5,
      life: 0.58,
      layer: 'front',
    });
    this.spawnPuff(x + dir * 6, groundY - 6, {
      vx: dir * 16,
      vy: -12,
      r: 7.5,
      n: 4,
      life: 0.48,
      layer: 'back',
    });
    this.spawnWob(x + dir * 18, groundY - 34, dir, 14);
  }

  /** Startled reaction: crisp overhead starburst + radiating wedges + billowing clouds under paws */
  triggerStartledBurst(x: number, groundY: number): void {
    this.scaleXSpring.impulse(-1.8);
    this.scaleYSpring.impulse(2.1);
    this.spawnBurst(x, groundY - 62, { r: 24, points: 7, life: 0.28, layer: 'front' });
    this.spawnTicks(x, groundY - 58, {
      count: 6,
      dist: 24,
      len: 15,
      life: 0.3,
      arcStart: -Math.PI,
      arcSpan: Math.PI,
    });
    this.spawnPuff(x - 16, groundY - 7, { vx: -34, vy: -18, r: 10, n: 5, life: 0.6, layer: 'back' });
    this.spawnPuff(x + 16, groundY - 7, { vx: 34, vy: -18, r: 10, n: 5, life: 0.6, layer: 'back' });
  }

  /**
   * Magical aerial levitation & curvy flight trail:
   *  - Authentic multi-lobe billowing `sakuga-vfx` cumulus cloud (soft celestial lavender shadow)
   *  - Twinkling concave 4-point `kira` stars (periwinkle, sky blue, warm gold)
   *  - Drifting anime stardust diamonds & crescents (`magic-mote`)
   *  - On swoop boosts / liftoff (`withAccentRing`): lumpy `evenodd` air donut + tilted celestial halo ring
   */
  triggerFloatCloud(
    x: number,
    y: number,
    vx: number,
    vy: number,
    withAccentRing = false,
  ): void {
    const trailVx = -vx * 0.12 + (this.rng() - 0.5) * 10;
    const trailVy = -vy * 0.1 + 2 + (this.rng() - 0.5) * 8;

    // 1. Airy, billowing authentic sakuga cumulus cloud wisp (multi-lobe unified contour!)
    this.spawnPuff(x, y + 8, {
      vx: trailVx,
      vy: trailVy,
      r: withAccentRing ? 9.5 + this.rng() * 2.5 : 7.5 + this.rng() * 2.5,
      n: 5,
      spread: 1.05,
      life: 0.78 + this.rng() * 0.22,
      lw: 1.25,
      deep: 1.4,
      shadeOverride: '#D8E0F8',
      layer: 'back',
    });

    // 2. Spaced-out delicate magical stardust motes floating upward from the wake
    this.spawnMagicMotes(x + (this.rng() - 0.5) * 26, y - 4 + (this.rng() - 0.5) * 22, {
      count: withAccentRing ? 4 : 2,
      vx: trailVx * 0.4,
      vy: trailVy * 0.35 - 8,
      spread: withAccentRing ? 34 : 26,
      life: 0.78 + this.rng() * 0.24,
      layer: 'front',
    });

    // 3. Single crisp concave 4-point celestial starlight glint offset cleanly from the cloud
    const starColors = [this.palette.magic, this.palette.magicSky, this.palette.magicGold];
    const pickedStroke = starColors[Math.floor(this.rng() * starColors.length) % starColors.length];
    this.spawnKira(x + (this.rng() - 0.5) * 38, y - 14 + (this.rng() - 0.5) * 24, {
      vx: trailVx * 0.25,
      vy: -12 - this.rng() * 8,
      r: withAccentRing ? 9.5 + this.rng() * 2.5 : 7 + this.rng() * 2.5,
      life: 0.62 + this.rng() * 0.16,
      fillColor: this.palette.fill,
      strokeColor: pickedStroke,
      accent: true,
      layer: 'front',
    });

    // 4. On swoop launches / liftoff only: spaced cel-shaded air donut + subtle celestial halo ring
    if (withAccentRing) {
      const ang = Math.atan2(vy, vx);
      this.spawnDonut(x - Math.cos(ang) * 14, y + 2, {
        vx: trailVx * 0.35,
        vy: trailVy * 0.35,
        rx: 11.5,
        ry: 6,
        rot: ang + Math.PI * 0.5,
        life: 0.52,
        lw: 1.2,
        layer: 'back',
      });
      this.spawnMagicRing(x, y + 12, {
        vx: trailVx * 0.2,
        vy: 6,
        rx0: 12,
        rx1: 36,
        ryRatio: 0.32,
        rot: Math.max(-0.3, Math.min(0.3, vy * 0.002)),
        lw: 1.75,
        life: 0.56,
        colorKey: this.rng() > 0.5 ? 'magic' : 'magicSky',
        layer: 'back',
      });
    }
  }

  /** Playful yarn ball sparkle + tiny paw accent ticks */
  triggerYarnGlint(x: number, groundY: number, dir: 1 | -1): void {
    const yarnX = x + dir * 24;
    const yarnY = groundY - 16;
    this.spawnKira(yarnX + (this.rng() - 0.5) * 12, yarnY - 8, {
      r: 8.5,
      accent: true,
      life: 0.48,
      strokeColor: this.palette.accent,
    });
    this.spawnTicks(yarnX, yarnY, {
      count: 3,
      dist: 12,
      len: 8,
      life: 0.22,
      arcStart: -Math.PI * 0.85,
      arcSpan: Math.PI * 0.7,
    });
  }

  /**
   * Elastic magical leap launch: rubbery stretch impulse + celestial air donut + tilted magic halo + speed streaks
   */
  triggerFloatLeapLaunch(x: number, y: number, vx: number, vy: number): void {
    this.scaleXSpring.impulse(2.15);
    this.scaleYSpring.impulse(-1.45);

    const ang = Math.atan2(vy, vx || 1);
    const trailVx = -Math.cos(ang) * 32;
    const trailVy = -Math.sin(ang) * 26;

    this.spawnDonut(x - Math.cos(ang) * 14, y + 4, {
      vx: trailVx * 0.45,
      vy: trailVy * 0.45,
      rx: 14,
      ry: 7.5,
      rot: ang + Math.PI * 0.5,
      life: 0.5,
      lw: 1.35,
      layer: 'back',
    });
    this.spawnMagicRing(x, y + 4, {
      vx: trailVx * 0.2,
      vy: trailVy * 0.2,
      rx0: 10,
      rx1: 42,
      ryRatio: 0.42,
      rot: ang * 0.35,
      lw: 2.0,
      life: 0.52,
      colorKey: 'magic',
      layer: 'back',
    });
    this.spawnLines(x - Math.cos(ang) * 12, y, {
      angle: ang + Math.PI,
      count: 4,
      len: 36,
      speed: 58,
      life: 0.26,
      layer: 'back',
    });
    this.spawnMagicMotes(x, y, {
      count: 5,
      vx: trailVx * 0.5,
      vy: trailVy * 0.5 - 6,
      spread: 32,
      life: 0.78,
      layer: 'front',
    });
    this.spawnKira(x + (this.rng() - 0.5) * 24, y - 10, {
      r: 10.5,
      life: 0.56,
      fillColor: this.palette.fill,
      strokeColor: this.palette.magicSky,
      accent: true,
      layer: 'front',
    });
  }

  /**
   * Elastic magical leap arrival recoil: rubbery squash settle + soft cloud halo + twin star glints
   */
  triggerFloatLeapRecoil(x: number, y: number): void {
    this.scaleXSpring.impulse(-1.45);
    this.scaleYSpring.impulse(1.65);

    this.spawnPuff(x, y + 10, {
      vx: (this.rng() - 0.5) * 18,
      vy: 6,
      r: 8.5,
      n: 5,
      spread: 1.05,
      life: 0.68,
      lw: 1.2,
      deep: 1.35,
      shadeOverride: '#D8E0F8',
      layer: 'back',
    });
    this.spawnMagicRing(x, y + 12, {
      vx: 0,
      vy: 5,
      rx0: 10,
      rx1: 34,
      ryRatio: 0.32,
      rot: 0,
      lw: 1.65,
      life: 0.48,
      colorKey: 'magicSky',
      layer: 'back',
    });
    this.spawnKira(x - 16, y - 12, {
      r: 8.5,
      life: 0.52,
      fillColor: this.palette.fill,
      strokeColor: this.palette.magicGold,
      accent: true,
      layer: 'front',
    });
    this.spawnKira(x + 18, y - 4, {
      r: 7.5,
      life: 0.48,
      fillColor: this.palette.fill,
      strokeColor: this.palette.magic,
      accent: true,
      layer: 'front',
    });
  }

  /** Playful yarn ball hop across to the other side: terracotta sparkle + paw bat ticks + bounce spring */
  triggerYarnHop(fromX: number, toX: number, groundY: number): void {
    const dir: 1 | -1 = toX >= fromX ? 1 : -1;
    this.scaleXSpring.impulse(0.75);
    this.scaleYSpring.impulse(-0.65);

    this.spawnKira(fromX, groundY - 22, {
      vx: dir * 18,
      vy: -26,
      r: 9.5,
      accent: true,
      life: 0.52,
      strokeColor: this.palette.accent,
    });
    this.spawnTicks(fromX, groundY - 14, {
      count: 4,
      dist: 12,
      len: 9,
      life: 0.24,
      arcStart: -Math.PI * 0.9,
      arcSpan: Math.PI * 0.8,
    });
    this.spawnPuff(fromX, groundY - 6, {
      vx: -dir * 16,
      vy: -10,
      r: 6.5,
      n: 4,
      life: 0.4,
      lw: 1.2,
      layer: 'back',
    });
  }

  /**
   * Stretchy C-curve turnaround pivot apex: elastic squash-whip spring + curved cel dust + comic turn ticks
   */
  triggerPivotCurve(x: number, groundY: number, dir: 1 | -1, isRun: boolean): void {
    const k = isRun ? 1.25 : 0.82;
    this.scaleXSpring.impulse(-1.5 * k);
    this.scaleYSpring.impulse(1.3 * k);

    this.spawnPuff(x + dir * 12, groundY - 7, {
      vx: dir * (isRun ? 42 : 22),
      vy: -(isRun ? 20 : 12),
      r: isRun ? 10.5 : 7.5,
      n: isRun ? 5 : 4,
      life: isRun ? 0.56 : 0.44,
      lw: 1.3,
      layer: 'back',
    });
    this.spawnWob(x + dir * 14, groundY - 30, dir, isRun ? 16 : 12);
    this.spawnLines(x - dir * 8, groundY - 28, {
      angle: dir > 0 ? 0 : Math.PI,
      count: isRun ? 4 : 2,
      len: isRun ? 32 : 22,
      speed: isRun ? 48 : 30,
      life: 0.24,
      layer: 'back',
    });
    if (isRun) {
      this.spawnTicks(x + dir * 10, groundY - 12, {
        count: 4,
        dist: 14,
        len: 10,
        life: 0.24,
        arcStart: dir > 0 ? -Math.PI * 0.45 : Math.PI * 0.55,
        arcSpan: Math.PI * 0.6,
      });
    }
  }

  /** Advances all active particles and springs by `dtSec` */
  step(dtSec: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dtSec));
    this.scaleXSpring.step(safeDt);
    this.scaleYSpring.step(safeDt);

    if (this.effects.length === 0) return;

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.age += safeDt;
      if (e.age >= e.life) {
        this.effects.splice(i, 1);
        continue;
      }

      if (e.kind === 'shards') {
        for (const p of e.pieces) {
          p.vy += e.gravity * safeDt;
          p.x += p.vx * safeDt;
          p.y += p.vy * safeDt;
          p.rot += p.vrot * safeDt;
        }
      } else if (e.kind === 'kira') {
        const drag = Math.exp(-safeDt * 2.1);
        e.vx *= drag;
        e.vy *= drag;
        e.x += e.vx * safeDt;
        e.y += e.vy * safeDt;
      } else if (e.kind === 'magic-mote') {
        const drag = Math.exp(-safeDt * 1.6);
        for (const p of e.pieces) {
          p.vx *= drag;
          p.vy *= drag;
          p.x += (p.vx + Math.sin(e.age * 3.5 + p.phase) * p.sway) * safeDt;
          p.y += p.vy * safeDt;
        }
      } else if (e.kind === 'magic-ring') {
        const drag = Math.exp(-safeDt * 2.0);
        e.vx *= drag;
        e.vy *= drag;
        e.x += e.vx * safeDt;
        e.y += e.vy * safeDt;
      }
    }
  }

  /** Renders either the `'back'` (behind cat) or `'front'` (in front of cat) sakuga VFX pass */
  draw(ctx: CanvasRenderingContext2D, layer: VfxLayer): void {
    if (this.effects.length === 0) return;
    const pal = this.palette;
    for (let i = 0; i < this.effects.length; i++) {
      const e = this.effects[i];
      if (e.layer !== layer) continue;
      switch (e.kind) {
        case 'puff':
          drawPuff(ctx, e, pal);
          break;
        case 'donut':
          drawDonut(ctx, e, pal);
          break;
        case 'burst':
          drawBurst(ctx, e, pal);
          break;
        case 'ring':
          drawRing(ctx, e, pal);
          break;
        case 'shards':
          drawShards(ctx, e, pal);
          break;
        case 'lines':
          drawLines(ctx, e, pal);
          break;
        case 'ticks':
          drawTicks(ctx, e, pal);
          break;
        case 'wob':
          drawWob(ctx, e, pal);
          break;
        case 'kira':
          drawKira(ctx, e, pal);
          break;
        case 'magic-mote':
          drawMagicMotes(ctx, e, pal);
          break;
        case 'magic-ring':
          drawMagicRing(ctx, e, pal);
          break;
      }
    }
  }
}
