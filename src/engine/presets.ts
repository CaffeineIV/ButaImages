import type { AnimSpec, CurveName, Origin, SceneNode } from './types';

export interface Built {
  frames: string;
  dur: number;
  ease: string;
}

/**
 * Curated liquid-smooth cubic-bezier curves tuned for zero-kink velocity continuity.
 * Named curves can be passed directly in `AnimSpec.ease` (e.g. `ease: 'sine'`).
 */
export const MOTION_CURVES: Record<CurveName, string> = {
  sine: 'cubic-bezier(0.37, 0, 0.63, 1)',
  organic: 'cubic-bezier(0.45, 0.05, 0.55, 0.95)',
  breathing: 'cubic-bezier(0.42, 0, 0.25, 1)',
  pendulum: 'cubic-bezier(0.445, 0.05, 0.55, 0.95)',
  elasticSoft: 'cubic-bezier(0.34, 1.32, 0.64, 1)',
  snap: 'cubic-bezier(0.22, 1, 0.36, 1)',
  heartbeat: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
};

// Half-wave sine segments whose initial/final slopes match exactly (1 / 0.61 === 1 / 0.61),
// giving true C1-continuous harmonic oscillation through zero crossings with zero dwell.
const EASE_OUT_SINE = 'cubic-bezier(0.61, 1, 0.88, 1)';
const EASE_IN_SINE = 'cubic-bezier(0.12, 0, 0.39, 0)';

export function resolveCurve(ease: string | undefined, fallback: CurveName = 'sine'): string {
  if (!ease) return MOTION_CURVES[fallback];
  const key = ease.trim() as CurveName;
  if (key in MOTION_CURVES) return MOTION_CURVES[key];
  return ease.trim();
}

const pct = (n: number) => `${+(n * 100).toFixed(2)}%`;
const f = (n: number) => +n.toFixed(3);

const tf = (o: { x?: number; y?: number; rot?: number; sx?: number; sy?: number }) => {
  const parts: string[] = [];
  if (o.x || o.y) parts.push(`translate(${f(o.x ?? 0)}px, ${f(o.y ?? 0)}px)`);
  if (o.rot) parts.push(`rotate(${f(o.rot)}deg)`);
  if (o.sx !== undefined || o.sy !== undefined) {
    parts.push(`scale(${f(o.sx ?? 1)}, ${f(o.sy ?? 1)})`);
  }
  return parts.length ? parts.join(' ') : 'none';
};

const frame = (at: number, transform: string, opacity?: number, timing?: string) =>
  `${pct(at)}{transform:${transform};${opacity !== undefined ? `opacity:${f(opacity)};` : ''}${timing ? `animation-timing-function:${timing};` : ''}}`;

const JITTER: [number, number, number][] = [
  [1, -0.5, 0.4],
  [-1, 0.6, -0.4],
  [0.7, 0.8, 0.3],
  [-0.8, -0.7, -0.3],
  [1, 0.3, 0.5],
  [-0.6, 0.9, -0.5],
  [0.9, -0.8, 0.3],
  [-1, -0.2, -0.4],
  [0.5, 0.6, 0.2],
  [-0.7, 0.4, -0.2],
];

export function build(spec: AnimSpec, k: number): Built {
  const amp = (spec.amp ?? 1) * k;

  switch (spec.preset) {
    case 'float': {
      const a = spec.amp === undefined ? 3 * k : amp;
      return {
        dur: spec.dur ?? 4.2,
        ease: resolveCurve(spec.ease, 'sine'),
        frames: [frame(0, 'none'), frame(0.5, tf({ x: spec.x, y: -a })), frame(1, 'none')].join(''),
      };
    }
    case 'drift': {
      const a = spec.amp === undefined ? 4 * k : amp;
      return {
        dur: spec.dur ?? 3.8,
        ease: resolveCurve(spec.ease, 'sine'),
        frames: [
          frame(0, 'none', 1),
          frame(0.5, tf({ x: spec.x ?? 1.5, y: -a, sx: 1.06, sy: 1.1 }), spec.opacity ?? 0.45),
          frame(1, 'none', 1),
        ].join(''),
      };
    }
    case 'sway': {
      const a = spec.amp === undefined ? 2 * k : amp;
      const useHarmonic = !spec.ease || spec.ease === 'sine' || spec.ease === 'pendulum';
      return {
        dur: spec.dur ?? 5,
        ease: resolveCurve(spec.ease, 'pendulum'),
        frames: [
          frame(0, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(0.25, tf({ rot: a, x: spec.x, y: spec.y }), undefined, useHarmonic ? EASE_IN_SINE : undefined),
          frame(0.5, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(
            0.75,
            tf({ rot: -a, x: spec.x ? -spec.x : 0, y: spec.y }),
            undefined,
            useHarmonic ? EASE_IN_SINE : undefined,
          ),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'wag': {
      const a = spec.amp === undefined ? 10 * k : amp;
      const dx = (spec.x ?? 0) * k;
      const dy = (spec.y ?? 0) * k;
      const useHarmonic = !spec.ease || spec.ease === 'pendulum' || spec.ease === 'sine';
      return {
        dur: spec.dur ?? 1.4,
        ease: resolveCurve(spec.ease, 'pendulum'),
        frames: [
          frame(0, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(0.25, tf({ rot: a, x: dx, y: dy }), undefined, useHarmonic ? EASE_IN_SINE : undefined),
          frame(0.5, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(0.75, tf({ rot: -a * 0.88, x: -dx * 0.85, y: dy * 0.7 }), undefined, useHarmonic ? EASE_IN_SINE : undefined),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'nod': {
      const a = spec.amp === undefined ? 2.2 * k : amp;
      const dy = (spec.y ?? 1.4) * k;
      const useHarmonic = !spec.ease || spec.ease === 'organic' || spec.ease === 'sine';
      return {
        dur: spec.dur ?? 4.8,
        ease: resolveCurve(spec.ease, 'organic'),
        frames: [
          frame(0, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(0.28, tf({ rot: a, y: dy }), undefined, useHarmonic ? EASE_IN_SINE : undefined),
          frame(0.54, 'none', undefined, useHarmonic ? EASE_OUT_SINE : undefined),
          frame(0.78, tf({ rot: -a * 0.65, y: -dy * 0.45 }), undefined, useHarmonic ? EASE_IN_SINE : undefined),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'breathe': {
      const a = spec.amp === undefined ? 0.015 * k : amp;
      return {
        dur: spec.dur ?? 3.6,
        ease: resolveCurve(spec.ease, 'breathing'),
        frames: [
          frame(0, 'none', undefined, MOTION_CURVES.sine),
          frame(
            0.44,
            tf({
              x: spec.x,
              y: spec.y,
              sx: 1 + a * (spec.sx ?? 1),
              sy: 1 + a * (spec.sy ?? 1),
            }),
            undefined,
            MOTION_CURVES.breathing,
          ),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'pulse': {
      const a = spec.amp === undefined ? 0.08 * k : amp;
      return {
        dur: spec.dur ?? 2.6,
        ease: resolveCurve(spec.ease, 'sine'),
        frames: [
          frame(0, 'none', 1),
          frame(0.5, tf({ sx: 1 + a, sy: 1 + a }), spec.opacity ?? 0.8),
          frame(1, 'none', 1),
        ].join(''),
      };
    }
    case 'heartbeat': {
      const a = spec.amp === undefined ? 0.075 * k : amp;
      return {
        dur: spec.dur ?? 1.6,
        ease: resolveCurve(spec.ease, 'heartbeat'),
        frames: [
          frame(0, 'none', 1, MOTION_CURVES.snap),
          frame(0.11, tf({ sx: 1 + a, sy: 1 + a }), 1, MOTION_CURVES.sine),
          frame(0.2, tf({ sx: 1 + a * 0.15, sy: 1 + a * 0.15 }), 0.96, MOTION_CURVES.snap),
          frame(0.31, tf({ sx: 1 + a * 0.65, sy: 1 + a * 0.65 }), 1, MOTION_CURVES.breathing),
          frame(0.5, 'none', 0.94, MOTION_CURVES.sine),
          frame(1, 'none', 1),
        ].join(''),
      };
    }
    case 'sparkle': {
      const a = spec.amp === undefined ? 0.12 * k : amp;
      const rot = (spec.rot ?? 12) * k;
      const dy = (spec.y ?? -3.5) * k;
      return {
        dur: spec.dur ?? 3.8,
        ease: resolveCurve(spec.ease, 'sine'),
        frames: [
          frame(0, 'none', 1, MOTION_CURVES.sine),
          frame(0.35, tf({ y: dy, rot: rot * 0.7, sx: 1 + a, sy: 1 + a }), 1, MOTION_CURVES.sine),
          frame(0.68, tf({ y: dy * 0.2, rot: -rot * 0.5, sx: 1 - a * 0.45, sy: 1 - a * 0.45 }), spec.opacity ?? 0.84, MOTION_CURVES.sine),
          frame(1, 'none', 1),
        ].join(''),
      };
    }
    case 'blink': {
      const closed = spec.amp ?? 0.08;
      const at = spec.at?.[0] ?? 0.9;
      const w = 0.025;
      return {
        dur: spec.dur ?? 5,
        ease: resolveCurve(spec.ease, 'snap'),
        frames: [
          frame(0, 'none'),
          frame(at, 'none'),
          frame(at + w, tf({ sy: closed, y: spec.y })),
          frame(at + w * 2.2, 'none'),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'shiver': {
      const a = spec.amp === undefined ? 0.8 * k : amp;
      const parts = [frame(0, 'none')];
      JITTER.forEach((j, i) => {
        parts.push(
          frame(
            (i + 1) / (JITTER.length + 1),
            tf({
              x: j[0] * a,
              y: j[1] * a * 0.7,
              rot: j[2] * a * (spec.rot ?? 0.6),
            }),
          ),
        );
      });
      parts.push(frame(1, 'none'));
      return { dur: spec.dur ?? 0.45, ease: spec.ease ? resolveCurve(spec.ease) : 'linear', frames: parts.join('') };
    }
    case 'flash': {
      const a = spec.amp === undefined ? 0.12 * k : amp;
      return {
        dur: spec.dur ?? 1.4,
        ease: spec.ease ? resolveCurve(spec.ease) : 'steps(1, end)',
        frames: [
          frame(0, 'none', 1),
          frame(0.5, tf({ sx: 1 + a, sy: 1 + a }), spec.opacity ?? 0.25),
          frame(0.75, 'none', 1),
          frame(1, 'none', 1),
        ].join(''),
      };
    }
    case 'wince': {
      const [s, e] = spec.at ?? [0.55, 0.75];
      const peak = tf({
        x: (spec.x ?? 0) * k,
        y: (spec.y ?? 0) * k,
        rot: (spec.rot ?? 0) * k,
        sx: spec.sx !== undefined ? 1 + (spec.sx - 1) * k : undefined,
        sy: spec.sy !== undefined ? 1 + (spec.sy - 1) * k : undefined,
      });
      const ramp = Math.min(0.05, (e - s) / 3);
      return {
        dur: spec.dur ?? 6,
        ease: resolveCurve(spec.ease, 'organic'),
        frames: [
          frame(0, 'none'),
          frame(s, 'none'),
          frame(s + ramp, peak),
          frame(e - ramp, peak),
          frame(e, 'none'),
          frame(1, 'none'),
        ].join(''),
      };
    }
    case 'grow': {
      const a = spec.amp === undefined ? 0.08 * k : amp;
      return {
        dur: spec.dur ?? 3.2,
        ease: resolveCurve(spec.ease, 'sine'),
        frames: [frame(0, 'none'), frame(0.5, tf({ sy: 1 - a })), frame(1, 'none')].join(''),
      };
    }
    case 'custom': {
      const body = Object.entries(
        spec.frames ?? { '0%': 'transform:none', '100%': 'transform:none' },
      )
        .map(([key, css]) => `${key}{${css}}`)
        .join('');
      return { dur: spec.dur ?? 3, ease: resolveCurve(spec.ease, 'sine'), frames: body };
    }
  }
}

export function resolveOrigin(
  origin: Origin | undefined,
  bbox: SceneNode['b'],
  fallback: Origin = 'center',
): string {
  const o = origin ?? fallback;
  if (Array.isArray(o)) return `${o[0]}px ${o[1]}px`;
  const [x0, y0, x1, y1] = bbox ?? [0, 0, 0, 0];
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const X = o.includes('left') ? x0 : o.includes('right') ? x1 : cx;
  const Y = o.includes('top') ? y0 : o.includes('bottom') ? y1 : cy;
  return `${f(X)}px ${f(Y)}px`;
}

export function feverFactor(level: number, s = 0): number {
  return Math.max(0, 1 + s * (level - 0.5) * 2);
}
