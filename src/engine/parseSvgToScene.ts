import type { AnimSpec, Origin, PresetName, Rig, SceneNode } from './types';

const DISALLOWED_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'style',
]);

const ALLOWED_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'stop',
  'mask',
  'pattern',
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'text',
  'tspan',
]);

const VALID_PRESETS = new Set<PresetName>([
  'float',
  'drift',
  'sway',
  'breathe',
  'pulse',
  'blink',
  'shiver',
  'flash',
  'wince',
  'grow',
  'wag',
  'nod',
  'heartbeat',
  'sparkle',
  'custom',
]);

const VALID_ORIGINS = new Set<string>([
  'center',
  'top',
  'bottom',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]);

const ATTR_RENAME: Record<string, string> = {
  class: 'className',
  'clip-path': 'clipPath',
  'clip-rule': 'clipRule',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'letter-spacing': 'letterSpacing',
  'paint-order': 'paintOrder',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-opacity': 'strokeOpacity',
  'stroke-width': 'strokeWidth',
  'text-anchor': 'textAnchor',
  'xlink:href': 'xlinkHref',
  viewbox: 'viewBox',
};

const toCamel = (s: string) =>
  ATTR_RENAME[s.toLowerCase()] ??
  s.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());

type BBox = [number, number, number, number];

function mergeBoxes(boxes: BBox[]): BBox | undefined {
  if (!boxes.length) return undefined;
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

function num(v: string | undefined, fallback = 0): number {
  const n = v !== undefined ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Lightweight SVG path coordinate envelope calculator covering M/L/H/V/C/S/Q/T/A/Z
 * (both absolute and relative) to compute accurate bounding boxes for rig pivots.
 */
function computePathBBox(d: string): BBox | undefined {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return undefined;

  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const push = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  const nextNum = () => {
    if (i >= tokens.length) return NaN;
    return parseFloat(tokens[i++]);
  };

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      i++;
      continue;
    }

    const rel = cmd === cmd.toLowerCase();
    const u = cmd.toUpperCase();

    if (u === 'Z') {
      cx = sx;
      cy = sy;
      cmd = '';
      continue;
    }

    if (u === 'M' || u === 'L' || u === 'T') {
      const x = nextNum();
      const y = nextNum();
      if (!Number.isFinite(x) || !Number.isFinite(y)) break;
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      push(cx, cy);
      if (u === 'M') {
        sx = cx;
        sy = cy;
        cmd = rel ? 'l' : 'L';
      }
    } else if (u === 'H') {
      const x = nextNum();
      if (!Number.isFinite(x)) break;
      cx = rel ? cx + x : x;
      push(cx, cy);
    } else if (u === 'V') {
      const y = nextNum();
      if (!Number.isFinite(y)) break;
      cy = rel ? cy + y : y;
      push(cx, cy);
    } else if (u === 'C') {
      const x1 = nextNum(), y1 = nextNum();
      const x2 = nextNum(), y2 = nextNum();
      const x = nextNum(), y = nextNum();
      if (!Number.isFinite(y)) break;
      push(rel ? cx + x1 : x1, rel ? cy + y1 : y1);
      push(rel ? cx + x2 : x2, rel ? cy + y2 : y2);
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      push(cx, cy);
    } else if (u === 'S' || u === 'Q') {
      const x1 = nextNum(), y1 = nextNum();
      const x = nextNum(), y = nextNum();
      if (!Number.isFinite(y)) break;
      push(rel ? cx + x1 : x1, rel ? cy + y1 : y1);
      cx = rel ? cx + x : x;
      cy = rel ? cy + y : y;
      push(cx, cy);
    } else if (u === 'A') {
      const rx = Math.abs(nextNum());
      const ry = Math.abs(nextNum());
      nextNum(); // rotation
      nextNum(); // large-arc
      nextNum(); // sweep
      const x = nextNum();
      const y = nextNum();
      if (!Number.isFinite(y)) break;
      const nx = rel ? cx + x : x;
      const ny = rel ? cy + y : y;
      push(cx, cy);
      push(nx, ny);
      // Include arc bulge conservatively around midpoint
      if (rx > 0 && ry > 0) {
        const mx = (cx + nx) / 2;
        const my = (cy + ny) / 2;
        push(mx - rx * 0.5, my - ry * 0.5);
        push(mx + rx * 0.5, my + ry * 0.5);
      }
      cx = nx;
      cy = ny;
    } else {
      break;
    }
  }

  if (!Number.isFinite(minX)) return undefined;
  return [+minX.toFixed(2), +minY.toFixed(2), +maxX.toFixed(2), +maxY.toFixed(2)];
}

function computePointsBBox(pointsStr: string): BBox | undefined {
  const nums = pointsStr
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter(Number.isFinite);
  if (nums.length < 2) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    if (nums[i] < minX) minX = nums[i];
    if (nums[i] > maxX) maxX = nums[i];
    if (nums[i + 1] < minY) minY = nums[i + 1];
    if (nums[i + 1] > maxY) maxY = nums[i + 1];
  }
  return [+minX.toFixed(2), +minY.toFixed(2), +maxX.toFixed(2), +maxY.toFixed(2)];
}

function computeShapeBBox(tag: string, a: Record<string, string>): BBox | undefined {
  switch (tag) {
    case 'rect': {
      const x = num(a.x);
      const y = num(a.y);
      const w = num(a.width);
      const h = num(a.height);
      return w > 0 || h > 0 ? [x, y, +(x + w).toFixed(2), +(y + h).toFixed(2)] : undefined;
    }
    case 'circle': {
      const cx = num(a.cx);
      const cy = num(a.cy);
      const r = num(a.r);
      return r > 0 ? [+(cx - r).toFixed(2), +(cy - r).toFixed(2), +(cx + r).toFixed(2), +(cy + r).toFixed(2)] : undefined;
    }
    case 'ellipse': {
      const cx = num(a.cx);
      const cy = num(a.cy);
      const rx = num(a.rx);
      const ry = num(a.ry);
      return rx > 0 || ry > 0
        ? [+(cx - rx).toFixed(2), +(cy - ry).toFixed(2), +(cx + rx).toFixed(2), +(cy + ry).toFixed(2)]
        : undefined;
    }
    case 'line': {
      const x1 = num(a.x1), y1 = num(a.y1), x2 = num(a.x2), y2 = num(a.y2);
      return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
    }
    case 'polygon':
    case 'polyline':
      return a.points ? computePointsBBox(a.points) : undefined;
    case 'path':
      return a.d ? computePathBBox(a.d) : undefined;
    case 'text': {
      const x = num(a.x);
      const y = num(a.y);
      return [x - 20, y - 10, x + 20, y + 4];
    }
    default:
      return undefined;
  }
}

function parseStyleString(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of css.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const key = part.slice(0, colon).trim();
    const val = part.slice(colon + 1).trim();
    if (!key || !val) continue;
    if (/javascript:|expression\s*\(/i.test(val)) continue;
    out[toCamel(key)] = val;
  }
  return out;
}

interface RawEl {
  tag: string;
  attrs: Record<string, string>;
  style?: Record<string, string>;
  children: RawEl[];
  text?: string;
}

function parseAttrs(raw: string): { attrs: Record<string, string>; style?: Record<string, string> } {
  const attrs: Record<string, string> = {};
  let style: Record<string, string> | undefined;
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const rawName = m[1];
    const val = (m[2] ?? m[3] ?? '').trim();
    const lower = rawName.toLowerCase();
    if (lower.startsWith('on')) continue; // strip event handlers
    if ((lower === 'href' || lower === 'xlink:href') && /^\s*(?:javascript:|data:text\/html)/i.test(val)) {
      continue;
    }
    if (lower === 'style') {
      const parsed = parseStyleString(val);
      if (Object.keys(parsed).length) style = parsed;
      continue;
    }
    if (lower === 'xmlns' || lower === 'xmlns:xlink') continue;
    attrs[toCamel(rawName)] = val;
  }
  return { attrs, style };
}

function parseXmlTree(svgMarkup: string): RawEl | null {
  // Strip XML declarations, doctypes, comments, and disallowed tags with contents
  let cleaned = svgMarkup
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  for (const bad of DISALLOWED_TAGS) {
    cleaned = cleaned.replace(
      new RegExp(`<${bad}\\b[\\s\\S]*?<\\/${bad}>|<${bad}\\b[^>]*\\/?>`, 'gi'),
      '',
    );
  }

  const svgMatch = cleaned.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!svgMatch) return null;
  const src = svgMatch[0];

  const tokenRe = /<(\/)?([a-zA-Z][\w:-]*)((?:\s+[^<>]*?)?)(\/)?>|([^<]+)/g;
  const stack: RawEl[] = [];
  let root: RawEl | null = null;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(src)) !== null) {
    const [, isClose, tagName, rawAttrs, selfClose, textChunk] = m;

    if (textChunk !== undefined) {
      const trimmed = textChunk.trim();
      if (trimmed && stack.length > 0) {
        const top = stack[stack.length - 1];
        if (top.tag === 'text' || top.tag === 'tspan') {
          top.text = top.text ? `${top.text} ${trimmed}` : trimmed;
        }
      }
      continue;
    }

    const tag = tagName;
    if (isClose) {
      for (let idx = stack.length - 1; idx >= 0; idx--) {
        if (stack[idx].tag.toLowerCase() === tag.toLowerCase()) {
          stack.length = idx;
          break;
        }
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      continue;
    }

    const { attrs, style } = parseAttrs(rawAttrs ?? '');
    const el: RawEl = { tag, attrs, style, children: [] };

    if (!root) {
      root = el;
    } else if (stack.length > 0) {
      stack[stack.length - 1].children.push(el);
    }

    if (!selfClose) {
      stack.push(el);
    }
  }

  return root;
}

function buildSceneNode(el: RawEl, nodePath: string): SceneNode {
  const attrs: Record<string, string> = { ...el.attrs };
  if (el.text !== undefined) {
    attrs._text = el.text;
  }

  // Count duplicate tag names among children without ids
  const unnamedTotals = new Map<string, number>();
  for (const child of el.children) {
    if (!child.attrs.id) {
      unnamedTotals.set(child.tag, (unnamedTotals.get(child.tag) ?? 0) + 1);
    }
  }
  const unnamedIndex = new Map<string, number>();
  const usedSegments = new Set<string>();

  const children: SceneNode[] = el.children.map((child) => {
    let seg: string;
    if (child.attrs.id) {
      seg = child.attrs.id.replace(/^freepik--/i, '').trim() || child.tag;
    } else {
      const idx = unnamedIndex.get(child.tag) ?? 0;
      unnamedIndex.set(child.tag, idx + 1);
      seg = (unnamedTotals.get(child.tag) ?? 0) > 1 ? `${child.tag}[${idx}]` : child.tag;
    }
    while (usedSegments.has(seg)) {
      seg = `${seg}_`;
    }
    usedSegments.add(seg);
    const childPath = nodePath ? `${nodePath}/${seg}` : seg;
    return buildSceneNode(child, childPath);
  });

  const shapeBox = computeShapeBBox(el.tag, attrs);
  const childBoxes = children
    .map((c) => c.b)
    .filter((b): b is BBox => Boolean(b));
  const bbox = shapeBox ?? mergeBoxes(childBoxes);

  const node: SceneNode = {
    t: el.tag,
    p: nodePath,
  };
  if (Object.keys(attrs).length > 0) node.a = attrs;
  if (el.style && Object.keys(el.style).length > 0) node.s = el.style;
  if (bbox) node.b = bbox;
  if (children.length > 0) node.c = children;
  return node;
}

export interface ParsedSvgSceneResult {
  valid: boolean;
  scene: SceneNode | null;
  viewBox: string;
  nodeCount: number;
  warnings: string[];
}

export function parseSvgToScene(svgMarkup: string): ParsedSvgSceneResult {
  const warnings: string[] = [];
  if (!svgMarkup || typeof svgMarkup !== 'string') {
    return { valid: false, scene: null, viewBox: '0 0 500 500', nodeCount: 0, warnings: ['Empty SVG input'] };
  }

  const rawRoot = parseXmlTree(svgMarkup);
  if (!rawRoot || rawRoot.tag !== 'svg') {
    return { valid: false, scene: null, viewBox: '0 0 500 500', nodeCount: 0, warnings: ['No valid <svg> root found'] };
  }

  const viewBox = rawRoot.attrs.viewBox?.trim() || '0 0 500 500';
  rawRoot.attrs = { viewBox };

  const scene = buildSceneNode(rawRoot, '');

  let nodeCount = 0;
  (function count(n: SceneNode) {
    nodeCount++;
    n.c?.forEach(count);
  })(scene);

  if (nodeCount < 5) {
    warnings.push('Generated SVG has fewer than 5 vector primitives');
  }

  return {
    valid: nodeCount >= 3,
    scene,
    viewBox,
    nodeCount,
    warnings,
  };
}

export interface RawAiRigInput {
  baseAccentColor?: string;
  secondaryAccentColor?: string;
  faceViewBox?: string;
  intensityMode?: 'fever' | 'motion';
  parts?: Record<string, string | string[]>;
  animations?: Array<Record<string, unknown>>;
}

/**
 * Validates and resolves an AI-authored Rig against the parsed SceneNode tree so every
 * part path & animation target cleanly matches an existing node (exact path or id suffix).
 */
export function normalizeRigForScene(
  scene: SceneNode,
  rawRig: RawAiRigInput | undefined,
  title: string,
  description?: string,
): Rig {
  const allPaths = new Set<string>();
  const byLeafId = new Map<string, string>();
  const byLowerPath = new Map<string, string>();

  (function indexNodes(n: SceneNode) {
    if (n.p) {
      allPaths.add(n.p);
      byLowerPath.set(n.p.toLowerCase(), n.p);
      const leaf = n.p.split('/').pop() ?? '';
      if (leaf && !byLeafId.has(leaf.toLowerCase())) {
        byLeafId.set(leaf.toLowerCase(), n.p);
      }
      if (n.a?.id && !byLeafId.has(n.a.id.toLowerCase())) {
        byLeafId.set(n.a.id.toLowerCase(), n.p);
      }
    }
    n.c?.forEach(indexNodes);
  })(scene);

  const resolvePath = (candidate: string): string | null => {
    const trimmed = candidate.trim().replace(/^\/+/, '');
    if (!trimmed) return null;
    if (allPaths.has(trimmed)) return trimmed;
    const lowerHit = byLowerPath.get(trimmed.toLowerCase());
    if (lowerHit) return lowerHit;
    const leafHit = byLeafId.get(trimmed.toLowerCase());
    if (leafHit) return leafHit;
    const suffix = trimmed.split('/').pop()?.toLowerCase();
    if (suffix && byLeafId.has(suffix)) return byLeafId.get(suffix)!;
    return null;
  };

  const parts: Record<string, string | string[]> = {};
  if (rawRig?.parts && typeof rawRig.parts === 'object') {
    for (const [partName, ref] of Object.entries(rawRig.parts)) {
      if (typeof ref === 'string') {
        const hit = resolvePath(ref);
        if (hit) parts[partName] = hit;
      } else if (Array.isArray(ref)) {
        const resolved = ref
          .filter((item): item is string => typeof item === 'string')
          .map(resolvePath)
          .filter((p): p is string => Boolean(p));
        const unique = [...new Set(resolved)];
        if (unique.length === 1) parts[partName] = unique[0];
        else if (unique.length > 1) parts[partName] = unique;
      }
    }
  }

  const animations: AnimSpec[] = [];
  if (Array.isArray(rawRig?.animations)) {
    for (const item of rawRig.animations) {
      if (!item || typeof item !== 'object') continue;
      const targetRaw = typeof item.target === 'string' ? item.target.trim() : '';
      const presetRaw = typeof item.preset === 'string' ? item.preset.trim() : '';
      if (!targetRaw || !VALID_PRESETS.has(presetRaw as PresetName)) continue;

      let target = targetRaw;
      if (!parts[target]) {
        const directPath = resolvePath(target);
        if (!directPath) continue;
        target = directPath;
      }

      const spec: AnimSpec = {
        target,
        preset: presetRaw as PresetName,
      };
      if (typeof item.dur === 'number' && Number.isFinite(item.dur) && item.dur > 0.05 && item.dur <= 30) {
        spec.dur = item.dur;
      }
      if (typeof item.delay === 'number' && Number.isFinite(item.delay) && item.delay >= -10 && item.delay <= 20) {
        spec.delay = item.delay;
      }
      if (typeof item.ease === 'string' && item.ease.trim().length <= 40) {
        spec.ease = item.ease.trim();
      }
      if (typeof item.amp === 'number' && Number.isFinite(item.amp)) {
        spec.amp = item.amp;
      }
      if (typeof item.fever === 'number' && Number.isFinite(item.fever)) {
        spec.fever = Math.max(0, Math.min(1, item.fever));
      }
      if (typeof item.x === 'number' && Number.isFinite(item.x)) spec.x = item.x;
      if (typeof item.y === 'number' && Number.isFinite(item.y)) spec.y = item.y;
      if (typeof item.rot === 'number' && Number.isFinite(item.rot)) spec.rot = item.rot;
      if (typeof item.sx === 'number' && Number.isFinite(item.sx)) spec.sx = item.sx;
      if (typeof item.sy === 'number' && Number.isFinite(item.sy)) spec.sy = item.sy;
      if (typeof item.opacity === 'number' && Number.isFinite(item.opacity)) spec.opacity = item.opacity;

      if (typeof item.origin === 'string' && VALID_ORIGINS.has(item.origin)) {
        spec.origin = item.origin as Origin;
      } else if (
        Array.isArray(item.origin) &&
        item.origin.length === 2 &&
        typeof item.origin[0] === 'number' &&
        typeof item.origin[1] === 'number'
      ) {
        spec.origin = [item.origin[0], item.origin[1]];
      }

      if (
        Array.isArray(item.at) &&
        item.at.length === 2 &&
        typeof item.at[0] === 'number' &&
        typeof item.at[1] === 'number'
      ) {
        spec.at = [item.at[0], item.at[1]];
      }

      if (item.frames && typeof item.frames === 'object' && !Array.isArray(item.frames)) {
        const cleanFrames: Record<string, string> = {};
        for (const [k, v] of Object.entries(item.frames as Record<string, unknown>)) {
          if (typeof v === 'string' && !/javascript:|expression\s*\(/i.test(v)) {
            cleanFrames[k] = v;
          }
        }
        if (Object.keys(cleanFrames).length > 0) {
          spec.frames = cleanFrames;
        }
      }

      animations.push(spec);
    }
  }

  // Fallback gentle breathing if none resolved
  if (animations.length === 0 && scene.c && scene.c.length > 0) {
    const mainLayer =
      scene.c.find((c) => /character|patient|subject|person/i.test(c.p)) ??
      scene.c[scene.c.length - 1];
    if (mainLayer?.p) {
      parts.subject = mainLayer.p;
      animations.push({
        target: 'subject',
        preset: 'breathe',
        amp: 0.01,
        dur: 3.4,
        fever: 0.6,
      });
    }
  }

  const faceViewBox =
    typeof rawRig?.faceViewBox === 'string' &&
    /^\s*-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s*$/.test(rawRig.faceViewBox)
      ? rawRig.faceViewBox.trim()
      : undefined;

  return {
    title,
    description,
    baseAccentColor: rawRig?.baseAccentColor?.trim() || '#BA68C8',
    secondaryAccentColor: rawRig?.secondaryAccentColor?.trim() || undefined,
    faceViewBox,
    intensityMode: rawRig?.intensityMode === 'fever' ? 'fever' : 'motion',
    parts,
    animations,
  };
}
