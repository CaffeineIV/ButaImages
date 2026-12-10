import {
  createElement,
  Fragment,
  memo,
  useId,
  useMemo,
  type ReactNode,
} from 'react';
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

interface IllustrationProps {
  scene: SceneNode;
  rig: Rig;
  /** 0..1 intensity driver (0.5 = authored strength). */
  fever?: number;
  /** Playback speed multiplier (default 1). */
  speed?: number;
  /** Live accent color override replacing rig.baseAccentColor (null = original scene colors) */
  accentColor?: string | null;
  /** Optional exact hex-to-hex color remap table (lowercase keys) for smooth live palette morphing */
  colorOverrides?: Record<string, string> | null;
  /** Vector aesthetic preset */
  vectorStyle?: VectorStyleId;
  /** Background visibility mode */
  backgroundMode?: BackgroundMode;
  mode?: PlayMode;
  /** Outline every animated part (for rig inspection) */
  showRig?: boolean;
  /** Render rig.extras (default true; ignored in "frozen" mode) */
  extras?: boolean;
  /** Override viewBox (e.g. Face Cam zoom) */
  viewBox?: string;
  className?: string;
}

export const Illustration = memo(function Illustration({
  scene: baseScene,
  rig,
  fever = 0.5,
  speed = 1,
  accentColor,
  colorOverrides,
  vectorStyle = 'soft-clinical',
  backgroundMode = 'detailed',
  mode = 'play',
  showRig = false,
  extras = true,
  viewBox,
  className,
}: IllustrationProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

  const resolveColor = (value: string): string => {
    if (colorOverrides) {
      const hit = colorOverrides[value.trim().toLowerCase()];
      if (hit) return hit;
    }
    return mapNodeColor(value, uid, rig, accentColor);
  };

  const runtime = useMemo(
    () =>
      prepareRigRuntime(baseScene, rig, {
        fever,
        speed,
        mode,
        extras,
        uid,
      }),
    [baseScene, rig, fever, speed, mode, extras, uid],
  );

  const playState = mode === 'pause' ? 'paused' : 'running';

  const wrap = (key: string, children: ReactNode, label: string): ReactNode => {
    const list = runtime.wrapperAnims.get(key);
    if (!list || list.length === 0 || mode === 'frozen') return children;
    return list.reduceRight<ReactNode>(
      (inner, inst, i) => (
        <g
          key={`${label}:${i}`}
          data-anim={inst.spec.preset}
          style={{
            animationName: inst.name,
            animationDuration: `${inst.durSec}s`,
            animationTimingFunction: inst.ease,
            animationDelay: `${inst.delaySec}s`,
            animationIterationCount: 'infinite',
            animationFillMode: 'backwards',
            animationPlayState: playState,
            transformOrigin: inst.origin,
            transformBox: 'view-box',
          }}
        >
          {inner}
        </g>
      ),
      children,
    );
  };

  const renderEl = (n: SceneNode): ReactNode => {
    if (shouldHideBackgroundNode(n.p, backgroundMode)) {
      return null;
    }

    const props: Record<string, unknown> = { key: n.p };
    let textContent: string | undefined;

    for (const [k, v] of Object.entries(n.a ?? {})) {
      if (k === '_text') {
        textContent = v;
        continue;
      }
      if (k === 'id') {
        props[DEF_TAGS.has(n.t) ? 'id' : 'data-id'] = DEF_TAGS.has(n.t) ? `${uid}-${v}` : v;
      } else if (k === 'fill' || k === 'stroke' || k === 'stopColor') {
        props[k] = resolveColor(v);
      } else {
        props[k] = prefixUrlIds(v, uid);
      }
    }

    const st: Record<string, string> = {};
    if (n.s) {
      for (const [k, v] of Object.entries(n.s)) {
        st[k] =
          k === 'fill' || k === 'stroke' || k === 'stopColor'
            ? resolveColor(v)
            : prefixUrlIds(v, uid);
      }
    }

    if (mode !== 'frozen') {
      const elAnims = runtime.elementAnims.get(n.p);
      if (elAnims && elAnims.length > 0) {
        st.animationName = elAnims.map((a) => a.name).join(', ');
        st.animationDuration = elAnims.map((a) => `${a.durSec}s`).join(', ');
        st.animationTimingFunction = elAnims.map((a) => a.ease).join(', ');
        st.animationDelay = elAnims.map((a) => `${a.delaySec}s`).join(', ');
        st.animationIterationCount = elAnims.map(() => 'infinite').join(', ');
        st.animationFillMode = elAnims.map(() => 'both').join(', ');
        st.animationPlayState = elAnims.map(() => playState).join(', ');
      }
    }

    applyVectorStyleOverrides(
      n.t,
      vectorStyle,
      rig,
      accentColor,
      st,
      props.fill as string | undefined,
      props.stroke as string | undefined,
      props.opacity as string | undefined,
    );

    if (Object.keys(st).length > 0) {
      props.style = st;
    }

    if (textContent !== undefined) {
      return createElement(n.t, props, textContent);
    }

    const kids = n.c ? renderNodes(n.c, runtime.groupKeys) : undefined;
    return createElement(n.t, props, kids);
  };

  const renderNodes = (nodes: SceneNode[], avail: string[]): ReactNode[] =>
    partitionPartGroups(nodes, avail, runtime.memberSets).map((item) => {
      if (item.kind === 'node') {
        return wrap(item.node.p, renderEl(item.node), item.node.p);
      }
      return (
        <Fragment key={`g:${item.name}`}>
          {wrap(
            `g:${item.name}`,
            <g data-part={item.name}>{renderNodes(item.members, item.innerGroups)}</g>,
            `g:${item.name}`,
          )}
        </Fragment>
      );
    });

  const resolvedViewBox = viewBox ?? runtime.scene.a?.viewBox ?? '0 0 500 500';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={resolvedViewBox}
      className={className}
      role="img"
      aria-label={rig.title}
      data-rigged="true"
      data-mode={mode}
    >
      {runtime.keyframesCss ? <style>{runtime.keyframesCss}</style> : null}
      {runtime.scene.c?.length ? renderNodes(runtime.scene.c, runtime.groupKeys) : null}
      {showRig && <RigOverlay rig={rig} index={runtime.index} />}
    </svg>
  );
});

function RigOverlay({
  rig,
  index,
}: {
  rig: Rig;
  index: Map<string, SceneNode>;
}) {
  const targets = new Set(rig.animations.map((a) => a.target));
  return (
    <g pointerEvents="none" fontFamily="ui-monospace, monospace" fontSize="4.5">
      {[...targets].map((t) => {
        const part = rig.parts[t];
        const paths = Array.isArray(part)
          ? part
          : [typeof part === 'string' ? part : t];
        const boxes = paths
          .map((p) => index.get(p)?.b)
          .filter(Boolean) as NonNullable<SceneNode['b']>[];
        if (!boxes.length) return null;
        const x0 = Math.min(...boxes.map((b) => b[0]));
        const y0 = Math.min(...boxes.map((b) => b[1]));
        const x1 = Math.max(...boxes.map((b) => b[2]));
        const y1 = Math.max(...boxes.map((b) => b[3]));
        return (
          <g key={t}>
            <rect
              x={x0}
              y={y0}
              width={Math.max(1, x1 - x0)}
              height={Math.max(1, y1 - y0)}
              fill="rgba(236, 72, 153, 0.08)"
              stroke="#EC4899"
              strokeWidth={0.65}
              strokeDasharray="1.8 1.2"
            />
            <text
              x={x0}
              y={Math.max(6, y0 - 1.2)}
              fill="#EC4899"
              stroke="#FFFFFF"
              strokeWidth={0.9}
              paintOrder="stroke"
            >
              {t}
            </text>
          </g>
        );
      })}
    </g>
  );
}
