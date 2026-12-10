import type { SceneNode } from './types';

export function findNode(root: SceneNode, p: string): SceneNode {
  let hit: SceneNode | undefined;
  (function walk(n: SceneNode) {
    if (hit) return;
    if (n.p === p) hit = n;
    else n.c?.forEach(walk);
  })(root);
  if (!hit) throw new Error(`node not found: ${p}`);
  return hit;
}

export function cloneNode(
  node: SceneNode,
  p: string,
  style: Record<string, string> = {},
): SceneNode {
  const copy = structuredClone(node);
  copy.p = p;
  copy.s = { ...(copy.s ?? {}), ...style };
  const fix = (n: SceneNode, prefix: string) => {
    n.c?.forEach((c, i) => {
      c.p = `${prefix}/${i}`;
      fix(c, c.p);
    });
  };
  fix(copy, p);
  return copy;
}

export const shape = (
  p: string,
  t: 'path' | 'circle' | 'ellipse' | 'rect' | 'polygon' | 'line' | 'polyline' | 'text',
  a: Record<string, string>,
  s: Record<string, string>,
  b: [number, number, number, number],
  textContent?: string,
): SceneNode => ({
  t,
  p,
  a: textContent !== undefined ? { ...a, _text: textContent } : a,
  s,
  b,
});

export const group = (p: string, c: SceneNode[], style?: Record<string, string>): SceneNode => {
  const bs = c.map((n) => n.b).filter(Boolean) as NonNullable<SceneNode['b']>[];
  return {
    t: 'g',
    p,
    c,
    ...(style ? { s: style } : {}),
    b: bs.length
      ? [
          Math.min(...bs.map((b) => b[0])),
          Math.min(...bs.map((b) => b[1])),
          Math.max(...bs.map((b) => b[2])),
          Math.max(...bs.map((b) => b[3])),
        ]
      : undefined,
  };
};

function darkenHex(hex: string, amount = 0.28): string {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount));
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount));
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount));
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Replace base accent (and optional secondary accent) case-insensitively inside a color value string */
export function remapAccentColor(
  value: string,
  baseAccent?: string,
  targetAccent?: string | null,
  secondaryAccent?: string,
): string {
  if (!targetAccent) return value;
  const trimmed = value.trim().toLowerCase();
  const to = targetAccent.trim();
  if (!to) return value;

  if (baseAccent) {
    const from = baseAccent.trim().toLowerCase();
    if (from && trimmed === from) {
      return from === to.toLowerCase() ? value : to;
    }
  }
  if (secondaryAccent) {
    const fromSec = secondaryAccent.trim().toLowerCase();
    if (fromSec && trimmed === fromSec) {
      if (baseAccent && baseAccent.trim().toLowerCase() === to.toLowerCase()) {
        return value;
      }
      return darkenHex(to, 0.28);
    }
  }
  return value;
}
