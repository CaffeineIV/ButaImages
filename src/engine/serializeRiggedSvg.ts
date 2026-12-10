import type { PlayMode, Rig, SceneNode } from './types';
import type { BackgroundMode, VectorStyleId } from '../types/medicalSvg';
import {
  applyVectorStyleOverrides,
  DEF_TAGS,
  mapNodeColor,
  partitionPartGroups,
  prefixUrlIds,
  prepareRigRuntime,
  shouldHideBackgroundNode,
} from './rigRuntime';

const CAMEL_TO_KEBAB_ATTR: Record<string, string> = {
  clipPath: 'clip-path',
  clipRule: 'clip-rule',
  fillOpacity: 'fill-opacity',
  fillRule: 'fill-rule',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontWeight: 'font-weight',
  letterSpacing: 'letter-spacing',
  maskContentUnits: 'maskContentUnits',
  maskUnits: 'maskUnits',
  paintOrder: 'paint-order',
  pathLength: 'pathLength',
  preserveAspectRatio: 'preserveAspectRatio',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  strokeDasharray: 'stroke-dasharray',
  strokeDashoffset: 'stroke-dashoffset',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  strokeMiterlimit: 'stroke-miterlimit',
  strokeOpacity: 'stroke-opacity',
  strokeWidth: 'stroke-width',
  textAnchor: 'text-anchor',
  viewBox: 'viewBox',
  xlinkHref: 'xlink:href',
};

const toKebab = (s: string) =>
  CAMEL_TO_KEBAB_ATTR[s] ?? s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

const escapeAttr = (str: string) =>
  str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeText = (str: string) =>
  str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export interface SerializeRigOptions {
  fever?: number;
  speed?: number;
  accentColor?: string | null;
  vectorStyle?: VectorStyleId;
  backgroundMode?: BackgroundMode;
  mode?: PlayMode;
  extras?: boolean;
  viewBox?: string;
  scopeId?: string;
  flipX?: boolean;
}

export function serializeRiggedSvg(
  baseScene: SceneNode,
  rig: Rig,
  options: SerializeRigOptions = {},
): string {
  const {
    fever = 0.5,
    speed = 1,
    accentColor,
    vectorStyle = 'soft-clinical',
    backgroundMode = 'detailed',
    mode = 'play',
    extras = true,
    viewBox,
    scopeId = 'mv',
    flipX = false,
  } = options;

  const uid = scopeId.replace(/[^a-zA-Z0-9]/g, '') || 'mv';
  const runtime = prepareRigRuntime(baseScene, rig, {
    fever,
    speed,
    mode,
    extras,
    uid,
  });

  const playStateCss = mode === 'pause' ? ';animation-play-state:paused' : '';

  const wrap = (key: string, inner: string): string => {
    const list = runtime.wrapperAnims.get(key);
    if (!list || list.length === 0 || mode === 'frozen') return inner;
    return list.reduceRight((acc, inst) => {
      const styleCss = `animation:${inst.name} ${inst.durSec}s ${inst.ease} ${inst.delaySec}s infinite backwards;transform-origin:${inst.origin};transform-box:view-box${playStateCss}`;
      return `<g data-anim="${escapeAttr(inst.spec.preset)}" style="${escapeAttr(styleCss)}">${acc}</g>`;
    }, inner);
  };

  const renderEl = (n: SceneNode): string => {
    if (shouldHideBackgroundNode(n.p, backgroundMode)) {
      return '';
    }

    const attrs: string[] = [];
    let textContent: string | undefined;
    let fillAttr: string | undefined;
    let strokeAttr: string | undefined;
    let opacityAttr: string | undefined;

    for (const [k, v] of Object.entries(n.a ?? {})) {
      if (k === '_text') {
        textContent = v;
        continue;
      }
      if (k === 'id') {
        const attrName = DEF_TAGS.has(n.t) ? 'id' : 'data-id';
        const attrVal = DEF_TAGS.has(n.t) ? `${uid}-${v}` : v;
        attrs.push(`${attrName}="${escapeAttr(attrVal)}"`);
      } else if (k === 'fill' || k === 'stroke' || k === 'stopColor') {
        const mapped = mapNodeColor(v, uid, rig, accentColor);
        if (k === 'fill') fillAttr = mapped;
        if (k === 'stroke') strokeAttr = mapped;
        attrs.push(`${toKebab(k)}="${escapeAttr(mapped)}"`);
      } else {
        if (k === 'opacity') opacityAttr = v;
        attrs.push(`${toKebab(k)}="${escapeAttr(prefixUrlIds(v, uid))}"`);
      }
    }

    const styleMap: Record<string, string> = {};
    if (n.s) {
      for (const [k, v] of Object.entries(n.s)) {
        styleMap[k] =
          k === 'fill' || k === 'stroke' || k === 'stopColor'
            ? mapNodeColor(v, uid, rig, accentColor)
            : prefixUrlIds(v, uid);
      }
    }

    if (mode !== 'frozen') {
      const elAnims = runtime.elementAnims.get(n.p);
      if (elAnims && elAnims.length > 0) {
        styleMap.animation = elAnims
          .map((a) => `${a.name} ${a.durSec}s ${a.ease} ${a.delaySec}s infinite both`)
          .join(', ');
        if (mode === 'pause') {
          styleMap.animationPlayState = 'paused';
        }
      }
    }

    applyVectorStyleOverrides(
      n.t,
      vectorStyle,
      rig,
      accentColor,
      styleMap,
      fillAttr,
      strokeAttr,
      opacityAttr,
    );

    const styleEntries = Object.entries(styleMap);
    if (styleEntries.length > 0) {
      const cssStr = styleEntries.map(([k, v]) => `${toKebab(k)}:${v}`).join(';');
      attrs.push(`style="${escapeAttr(cssStr)}"`);
    }

    const attrPrefix = attrs.length ? ' ' + attrs.join(' ') : '';
    if (textContent !== undefined) {
      return `<${n.t}${attrPrefix}>${escapeText(textContent)}</${n.t}>`;
    }
    if (!n.c || n.c.length === 0) {
      return `<${n.t}${attrPrefix}/>`;
    }
    return `<${n.t}${attrPrefix}>${renderNodes(n.c, runtime.groupKeys)}</${n.t}>`;
  };

  const renderNodes = (nodes: SceneNode[], avail: string[]): string =>
    partitionPartGroups(nodes, avail, runtime.memberSets)
      .map((item) => {
        if (item.kind === 'node') {
          return wrap(item.node.p, renderEl(item.node));
        }
        return wrap(
          `g:${item.name}`,
          `<g data-part="${escapeAttr(item.name)}">${renderNodes(item.members, item.innerGroups)}</g>`,
        );
      })
      .join('');

  const resolvedViewBox = viewBox ?? runtime.scene.a?.viewBox ?? '0 0 500 500';
  const cssBlock = runtime.keyframesCss
    ? `<style><![CDATA[${runtime.keyframesCss}]]></style>`
    : '';
  const body = runtime.scene.c?.length ? renderNodes(runtime.scene.c, runtime.groupKeys) : '';
  const vbParts = resolvedViewBox.trim().split(/[\s,]+/).map(Number);
  const vbX = Number.isFinite(vbParts[0]) ? vbParts[0] : 0;
  const vbW = Number.isFinite(vbParts[2]) ? vbParts[2] : 500;
  const finalBody = flipX
    ? `<g transform="translate(${vbX * 2 + vbW} 0) scale(-1 1)">${body}</g>`
    : body;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeAttr(resolvedViewBox)}" role="img" aria-label="${escapeAttr(rig.title)}"><title>${escapeText(rig.title)}</title>${cssBlock}${finalBody}</svg>`;
}
