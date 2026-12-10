import type { AnimSpec, PlayMode, Rig, SceneNode } from './types';
import type { BackgroundMode, VectorStyleId } from '../types/medicalSvg';
import { build, feverFactor, resolveOrigin } from './presets';
import { remapAccentColor } from './utils';

export const DEF_TAGS = new Set([
  'clipPath',
  'linearGradient',
  'radialGradient',
  'mask',
  'pattern',
  'filter',
  'symbol',
]);

export const BG_NODE_IDS = new Set([
  'Floor',
  'Shadows',
  'Plants',
  'Backdrop',
  'Background',
  'bg-simple',
  'bg-detailed',
]);

export function hashFrames(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const round3 = (n: number): number => +n.toFixed(3);

export function prefixUrlIds(value: string, uid: string): string {
  if (!value.includes('url(#')) return value;
  return value.replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${uid}-${id})`);
}

export function isElementLevelAnim(spec: AnimSpec): boolean {
  if (spec.preset !== 'custom' || !spec.frames) return false;
  for (const rule of Object.values(spec.frames)) {
    if (
      rule.includes('d:') ||
      rule.includes('stroke-dashoffset') ||
      rule.includes('stroke-dasharray')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Shallow structural copy along the insertion path only (avoids expensive deep
 * `structuredClone` of hundreds/thousands of untouched SVG nodes).
 */
function insertExtraAfter(
  node: SceneNode,
  afterPath: string,
  extraNode: SceneNode,
): { node: SceneNode; inserted: boolean } {
  if (!node.c || node.c.length === 0) {
    return { node, inserted: false };
  }
  const directIdx = node.c.findIndex((child) => child.p === afterPath);
  if (directIdx >= 0) {
    const nextChildren = node.c.slice();
    nextChildren.splice(directIdx + 1, 0, extraNode);
    return { node: { ...node, c: nextChildren }, inserted: true };
  }
  for (let i = 0; i < node.c.length; i++) {
    const res = insertExtraAfter(node.c[i], afterPath, extraNode);
    if (res.inserted) {
      const nextChildren = node.c.slice();
      nextChildren[i] = res.node;
      return { node: { ...node, c: nextChildren }, inserted: true };
    }
  }
  return { node, inserted: false };
}

export function mergeRigExtras(
  baseScene: SceneNode,
  rig: Rig,
  options: { extras: boolean; mode: PlayMode },
): SceneNode {
  if (!options.extras || options.mode === 'frozen' || !rig.extras?.length) {
    return baseScene;
  }
  let root: SceneNode = baseScene;
  for (const ex of rig.extras) {
    if (!ex.after) {
      root = { ...root, c: [...(root.c ?? []), ex.node] };
      continue;
    }
    const res = insertExtraAfter(root, ex.after, ex.node);
    root = res.node;
  }
  return root;
}

export function indexSceneNodes(scene: SceneNode): Map<string, SceneNode> {
  const index = new Map<string, SceneNode>();
  const walk = (n: SceneNode) => {
    index.set(n.p, n);
    if (n.c) {
      for (const child of n.c) walk(child);
    }
  };
  walk(scene);
  return index;
}

export interface CompiledAnimInstance {
  spec: AnimSpec;
  name: string;
  durSec: number;
  delaySec: number;
  ease: string;
  origin: string;
  isElementLevel: boolean;
}

export interface PreparedRigRuntime {
  scene: SceneNode;
  index: Map<string, SceneNode>;
  groups: Map<string, string[]>;
  memberSets: Map<string, Set<string>>;
  groupKeys: string[];
  wrapperAnims: Map<string, CompiledAnimInstance[]>;
  elementAnims: Map<string, CompiledAnimInstance[]>;
  keyframesCss: string;
}

export function prepareRigRuntime(
  baseScene: SceneNode,
  rig: Rig,
  options: {
    fever: number;
    speed: number;
    mode: PlayMode;
    extras: boolean;
    uid: string;
  },
): PreparedRigRuntime {
  const scene = mergeRigExtras(baseScene, rig, {
    extras: options.extras,
    mode: options.mode,
  });
  const index = indexSceneNodes(scene);

  const groups = new Map<string, string[]>();
  const memberSets = new Map<string, Set<string>>();
  for (const [name, v] of Object.entries(rig.parts)) {
    if (Array.isArray(v)) {
      groups.set(name, v);
      memberSets.set(name, new Set(v));
    }
  }
  const groupKeys = [...memberSets.keys()];

  const nodeKey = (target: string) => {
    const part = rig.parts[target];
    if (Array.isArray(part)) return `g:${target}`;
    return typeof part === 'string' ? part : target;
  };

  const wrapperAnims = new Map<string, CompiledAnimInstance[]>();
  const elementAnims = new Map<string, CompiledAnimInstance[]>();
  const keyframes = new Map<string, string>();
  const clampedSpeed = Math.max(0.25, Math.min(4, options.speed || 1));

  if (options.mode !== 'frozen') {
    for (const spec of rig.animations) {
      const key = nodeKey(spec.target);
      const k = feverFactor(options.fever, spec.fever);
      const built = build(spec, k);
      const feverSpeed = spec.fever ? Math.max(0.35, k) : 1;
      const durSec = round3(built.dur / (feverSpeed * clampedSpeed));
      const delaySec = round3((spec.delay ?? 0) / clampedSpeed);
      const name = `a${options.uid}${hashFrames(built.frames)}`;
      if (!keyframes.has(name)) {
        keyframes.set(name, `@keyframes ${name}{${built.frames}}`);
      }

      let bbox: SceneNode['b'];
      if (key.startsWith('g:')) {
        const members = (groups.get(key.slice(2)) ?? [])
          .map((p) => index.get(p)?.b)
          .filter(Boolean) as NonNullable<SceneNode['b']>[];
        if (members.length) {
          bbox = [
            Math.min(...members.map((b) => b[0])),
            Math.min(...members.map((b) => b[1])),
            Math.max(...members.map((b) => b[2])),
            Math.max(...members.map((b) => b[3])),
          ];
        }
      } else {
        bbox = index.get(key)?.b;
      }

      const elemLevel = isElementLevelAnim(spec);
      const inst: CompiledAnimInstance = {
        spec,
        name,
        durSec,
        delaySec,
        ease: built.ease,
        origin: resolveOrigin(spec.origin, bbox),
        isElementLevel: elemLevel,
      };

      const targetMap = elemLevel ? elementAnims : wrapperAnims;
      const bucket = targetMap.get(key);
      if (bucket) bucket.push(inst);
      else targetMap.set(key, [inst]);
    }
  }

  return {
    scene,
    index,
    groups,
    memberSets,
    groupKeys,
    wrapperAnims,
    elementAnims,
    keyframesCss: keyframes.size > 0 ? [...keyframes.values()].join('\n') : '',
  };
}

export function applyVectorStyleOverrides(
  tag: string,
  vectorStyle: VectorStyleId,
  rig: Rig,
  accentColor: string | null | undefined,
  styleMap: Record<string, string>,
  attrFill: string | undefined,
  attrStroke: string | undefined,
  attrOpacity: string | undefined,
): void {
  if (
    (vectorStyle !== 'line-art' && vectorStyle !== 'high-contrast') ||
    tag === 'g' ||
    tag === 'svg' ||
    tag === 'defs' ||
    tag === 'text' ||
    DEF_TAGS.has(tag)
  ) {
    return;
  }

  const fillVal = (styleMap.fill ?? attrFill ?? '').toLowerCase();
  const opVal = parseFloat(styleMap.opacity ?? attrOpacity ?? '1');
  if (!fillVal || fillVal === 'none') return;

  if (vectorStyle === 'line-art' && opVal >= 0.7) {
    if (!styleMap.stroke && !attrStroke) {
      styleMap.stroke = '#263238';
      styleMap.strokeWidth = '0.85';
      styleMap.strokeLinejoin = 'round';
    }
    if (rig.baseAccentColor && accentColor && fillVal === accentColor.toLowerCase()) {
      styleMap.fillOpacity = '0.28';
    }
  } else if (vectorStyle === 'high-contrast' && opVal >= 0.85) {
    if (!styleMap.stroke && !attrStroke) {
      styleMap.stroke = '#0F172A';
      styleMap.strokeWidth = '0.65';
    }
  }
}

export function mapNodeColor(
  value: string,
  uid: string,
  rig: Rig,
  accentColor?: string | null,
): string {
  return remapAccentColor(
    prefixUrlIds(value, uid),
    rig.baseAccentColor,
    accentColor,
    rig.secondaryAccentColor,
  );
}

export function shouldHideBackgroundNode(
  nodePath: string,
  backgroundMode: BackgroundMode,
): boolean {
  return backgroundMode === 'hidden' && BG_NODE_IDS.has(nodePath);
}

const isSubset = (a: Set<string>, b: Set<string>): boolean => {
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
};

export type PartitionedItem =
  | { kind: 'node'; node: SceneNode }
  | { kind: 'group'; name: string; members: SceneNode[]; innerGroups: string[] };

/**
 * Partitions sibling SceneNodes into nested virtual rig part groups while preserving exact SVG z-order.
 * Shared by both React `<Illustration>` and standalone `serializeRiggedSvg()`.
 */
export function partitionPartGroups(
  nodes: SceneNode[],
  avail: string[],
  memberSets: Map<string, Set<string>>,
): PartitionedItem[] {
  if (avail.length === 0) {
    return nodes.map((node) => ({ kind: 'node', node }));
  }

  const here = new Set(nodes.map((n) => n.p));
  const live: string[] = [];
  const sets = new Map<string, Set<string>>();

  for (const g of avail) {
    const full = memberSets.get(g);
    if (!full) continue;
    const present = new Set<string>();
    for (const p of full) {
      if (here.has(p)) present.add(p);
    }
    if (present.size > 0) {
      live.push(g);
      sets.set(g, present);
    }
  }

  if (live.length === 0) {
    return nodes.map((node) => ({ kind: 'node', node }));
  }

  const outer = live.filter(
    (g, gIdx) =>
      !live.some(
        (o, oIdx) =>
          o !== g &&
          isSubset(sets.get(g)!, sets.get(o)!) &&
          (sets.get(o)!.size > sets.get(g)!.size || oIdx < gIdx),
      ),
  );

  const out: PartitionedItem[] = [];
  const done = new Set<string>();

  for (const c of nodes) {
    const g = outer.find((o) => sets.get(o)!.has(c.p));
    if (!g) {
      out.push({ kind: 'node', node: c });
      continue;
    }
    if (done.has(g)) continue;
    done.add(g);
    const gSet = sets.get(g)!;
    const members = nodes.filter((x) => gSet.has(x.p));
    const innerGroups = live.filter((o) => o !== g && isSubset(sets.get(o)!, gSet));
    out.push({ kind: 'group', name: g, members, innerGroups });
  }

  return out;
}
