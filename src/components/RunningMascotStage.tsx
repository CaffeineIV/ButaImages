import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Square,
  Zap,
} from 'lucide-react';
import type { MedicalScene } from '../types/medicalSvg';
import type {
  BakedAnimationClip,
  BakedClipPalette,
  BakedVectorFrame,
} from '../engine/animationSetBaker';
import type { LocomotionAnimationSet } from '../data/mascotSets/runningSet';
import {
  buildLoaderCatColorOverrides,
  commandStartJump,
  commandStartRun,
  commandStartWalk,
  commandStopToIdle,
  computeCanonicalExactFrame,
  computeLiquidMorphParams,
  createInitialRunningMascotState,
  getActiveClipForPhase,
  getJumpElevationFactor,
  getPhaseLabel,
  getPhaseMorphDurationMs,
  IDLE_LOADER_PALETTE,
  IDLE_LOADER_VIEWBOX,
  interpolateCatPalette,
  isTransitionPhase,
  resolveEffectivePalette,
  stepRunningMascot,
  type RunningMascotState,
  type RunningPhase,
} from '../engine/runningMascotEngine';
import { LOADER_CAT_FRAME0_SHADOW } from '../engine/loaderCatFrame0';
import { Illustration } from '../engine/Illustration';
import { BakedCatFrameSvg } from './BakedCatFrameSvg';

const MASCOT_SIZES = [
  { id: 'sm', label: 'S', px: 112 },
  { id: 'md', label: 'M', px: 152 },
  { id: 'lg', label: 'L', px: 196 },
] as const;

const SPEED_OPTIONS = [
  { label: '0.5×', value: 0.5 },
  { label: '0.75×', value: 0.75 },
  { label: '1×', value: 1 },
  { label: '1.25×', value: 1.25 },
] as const;

const TRANSITION_SPEED_OPTIONS = [
  { label: '0.75×', value: 0.75 },
  { label: '1×', value: 1 },
  { label: '1.5×', value: 1.5 },
  { label: '2×', value: 2 },
] as const;

const PIPELINE_STEPS: Array<{ id: RunningPhase; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'idle-to-walking', label: 'Idle → Walk' },
  { id: 'walking', label: 'Walking' },
  { id: 'walking-to-running', label: 'Walk → Run' },
  { id: 'running', label: 'Running' },
  { id: 'running-to-walking', label: 'Run → Walk' },
  { id: 'walking-to-idle', label: 'Walk → Idle' },
  { id: 'running-to-idle', label: 'Run → Idle' },
  { id: 'idle-to-jumping', label: 'Idle → Jump' },
  { id: 'jumping', label: 'Jumping' },
  { id: 'landing', label: 'Landing' },
];

type ActorVisualSnapshot =
  | {
      kind: 'idle';
      phase: RunningPhase;
      visualKey: string;
    }
  | {
      kind: 'baked';
      phase: RunningPhase;
      visualKey: string;
      clip: BakedAnimationClip;
      frame: BakedVectorFrame;
      jumpLiftPx: number;
      jumpElevation: number;
    };

interface ActiveMorphState {
  outgoing: ActorVisualSnapshot;
  fromPalette: BakedClipPalette;
  fromLiftPx: number;
  elapsedMs: number;
  durationMs: number;
  isIdleTransition: boolean;
  isAirborne: boolean;
  isColorWave: boolean;
  isExactFrameHandoff: boolean;
}

const IDLE_SHADOW_TUPLE: [number, number, number, number] = LOADER_CAT_FRAME0_SHADOW;

function getShadowTupleForVisual(visual: ActorVisualSnapshot): [number, number, number, number] {
  if (visual.kind === 'idle') return IDLE_SHADOW_TUPLE;
  if (visual.frame.sh) {
    const elev = visual.jumpElevation;
    return [
      visual.frame.sh[0],
      visual.frame.sh[1],
      Math.max(12, visual.frame.sh[2] * (1 - elev * 0.36)),
      Math.max(1.8, visual.frame.sh[3] * (1 - elev * 0.25)),
    ];
  }
  return IDLE_SHADOW_TUPLE;
}

function getVisualLiftPx(visual: ActorVisualSnapshot | null): number {
  return visual && visual.kind === 'baked' ? visual.jumpLiftPx : 0;
}

interface RunningMascotStageProps {
  animationSet: LocomotionAnimationSet;
  loaderCatScene: MedicalScene | null;
  /** Optional clip locked for direct stage preview */
  previewClip: BakedAnimationClip | null;
  previewLoaderIdle: boolean;
  onExitClipPreview: () => void;
  coatColor: string | null;
  hideShadow: boolean;
  facing?: 'left' | 'right';
  onFacingChange?: (facing: 'left' | 'right') => void;
  transitionSpeedMultiplier?: number;
  onTransitionSpeedMultiplierChange?: (mul: number) => void;
}

/**
 * Live interactive baked-SVG mascot stage chaining Idle (Loader Cat) <-> Walking <-> Running <-> Jumping.
 * Works identically in both Right and Left directions with subtle single-cat liquid morph transitions.
 * Owns its own requestAnimationFrame loop so playback never reconciles the outer workspace.
 */
export const RunningMascotStage = memo(function RunningMascotStage({
  animationSet,
  loaderCatScene,
  previewClip,
  previewLoaderIdle,
  onExitClipPreview,
  coatColor,
  hideShadow,
  facing: controlledFacing,
  onFacingChange,
  transitionSpeedMultiplier = 1,
  onTransitionSpeedMultiplierChange,
}: RunningMascotStageProps) {
  const rawUid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const liquidFilterId = `cat-liquid-fluff-${rawUid}`;

  const [isPlaying, setIsPlaying] = useState(true);
  const [autoDemo, setAutoDemo] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [sizeId, setSizeId] = useState<(typeof MASCOT_SIZES)[number]['id']>('md');
  const [state, setState] = useState<RunningMascotState>(() => createInitialRunningMascotState());
  const [previewProgress, setPreviewProgress] = useState(0);
  const [morph, setMorph] = useState<ActiveMorphState | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastVisualRef = useRef<ActorVisualSnapshot | null>(null);
  const lastLiftRef = useRef<number>(0);
  const lastPaletteRef = useRef<BakedClipPalette>(
    resolveEffectivePalette(IDLE_LOADER_PALETTE, coatColor),
  );
  const prevCoatColorRef = useRef<string | null>(coatColor);
  const [stageWidthPx, setStageWidthPx] = useState(960);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStageWidthPx(Math.max(280, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Sync external facing changes (e.g. toggling Right/Left in the Clip Inspector) into the stage
  useEffect(() => {
    if (!controlledFacing) return;
    setState((prev) => (prev.facing === controlledFacing ? prev : { ...prev, facing: controlledFacing }));
  }, [controlledFacing]);

  // Propagate internal facing changes (e.g. stage wall bounce or clicking left/right on floor) outward
  useEffect(() => {
    onFacingChange?.(state.facing);
  }, [state.facing, onFacingChange]);

  useEffect(() => {
    setPreviewProgress(0);
  }, [previewClip?.id]);

  // Keep rAF running while a liquidly fluffy morph finishes, then park cleanly at 0% idle CPU
  const needsRaf =
    Boolean(morph) ||
    (isPlaying &&
      (Boolean(previewClip) || (!previewLoaderIdle && (state.phase !== 'idle' || autoDemo))));

  useEffect(() => {
    if (!needsRaf) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(80, Math.max(0, now - lastTime));
      lastTime = now;
      const dtSec = dtMs / 1000;

      setMorph((prev) => {
        if (!prev) return null;
        const nextElapsed = prev.elapsedMs + dtMs;
        return nextElapsed >= prev.durationMs ? null : { ...prev, elapsedMs: nextElapsed };
      });

      if (isPlaying) {
        if (previewClip) {
          const durSec = Math.max(0.25, previewClip.frames.length / Math.max(1, previewClip.fps));
          setPreviewProgress((prev) => (prev + (dtSec * speedMultiplier) / durSec) % 1);
        } else if (!previewLoaderIdle) {
          setState((prev) =>
            stepRunningMascot(prev, animationSet, dtMs, {
              speedMultiplier,
              transitionSpeedMultiplier,
              stageWidthPx,
              autoDemo,
            }),
          );
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    needsRaf,
    isPlaying,
    previewClip,
    previewLoaderIdle,
    animationSet,
    speedMultiplier,
    transitionSpeedMultiplier,
    stageWidthPx,
    autoDemo,
  ]);

  const handleStageFloorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const clickXPct = Math.max(
      10,
      Math.min(90, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100),
    );
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
    }
    setAutoDemo(false);
    setState((prev) => {
      const dist = Math.abs(clickXPct - prev.xPct);
      const isAlreadyRunning =
        prev.phase === 'running' ||
        prev.phase === 'idle-to-running' ||
        prev.phase === 'walking-to-running';
      if (isAlreadyRunning || dist >= 32) {
        return commandStartRun(prev, clickXPct);
      }
      return commandStartWalk(prev, clickXPct);
    });
  };

  const handleWalk = () => {
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
    }
    setAutoDemo(false);
    setState((prev) => commandStartWalk(prev, null));
  };

  const handleRun = () => {
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
    }
    setAutoDemo(false);
    setState((prev) => commandStartRun(prev, null));
  };

  const handleJump = () => {
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
    }
    setAutoDemo(false);
    setState((prev) => commandStartJump(prev, null));
  };

  const handleStop = () => {
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
    }
    setAutoDemo(false);
    setState((prev) => commandStopToIdle(prev));
  };

  const handleSetFacing = (dir: 'left' | 'right') => {
    setState((prev) => ({
      ...prev,
      facing: dir,
      targetXPct: null,
    }));
    onFacingChange?.(dir);
  };

  const handleMascotClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
      setAutoDemo(false);
      setState((prev) => commandStartWalk(prev, null));
      return;
    }
    if (
      state.phase === 'idle' ||
      state.phase === 'walking-to-idle' ||
      state.phase === 'running-to-idle' ||
      state.phase === 'landing'
    ) {
      handleWalk();
    } else if (
      state.phase === 'walking' ||
      state.phase === 'idle-to-walking' ||
      state.phase === 'running-to-walking'
    ) {
      handleRun();
    } else if (
      state.phase === 'running' ||
      state.phase === 'idle-to-running' ||
      state.phase === 'walking-to-running'
    ) {
      handleJump();
    } else {
      handleStop();
    }
  };

  const mascotWidthPx = MASCOT_SIZES.find((s) => s.id === sizeId)?.px ?? 152;
  const mascotHeightPx = Math.round(mascotWidthPx * (150 / 240));
  const actorTranslateX = (state.xPct / 100) * stageWidthPx - mascotWidthPx / 2;

  const isShowingIdleLoader =
    previewLoaderIdle || (!previewClip && state.phase === 'idle');

  const activeBakedClip: BakedAnimationClip | null = previewClip
    ? previewClip
    : getActiveClipForPhase(state.phase, animationSet);

  const activeFrameIndex = previewClip
    ? Math.floor(previewProgress * previewClip.frames.length) % Math.max(1, previewClip.frames.length)
    : state.frameIndex;
  const activeFrameAccum = previewClip
    ? (previewProgress * previewClip.frames.length) % 1
    : state.frameAccum;
  const activeBakedFrame = activeBakedClip
    ? activeBakedClip.frames[activeFrameIndex % activeBakedClip.frames.length]
    : undefined;

  const effectiveJumpPhase: RunningPhase = previewClip
    ? previewClip.id === 'cat-idle-to-jumping'
      ? 'idle-to-jumping'
      : previewClip.id === 'cat-jumping-cycle'
        ? 'jumping'
        : previewClip.id === 'cat-landing'
          ? 'landing'
          : 'idle'
    : previewLoaderIdle
      ? 'idle'
      : state.phase;

  const canonicalExactFrame = activeBakedClip
    ? computeCanonicalExactFrame(activeBakedClip.frames, activeFrameIndex, activeFrameAccum)
    : 0;
  const jumpElevation = getJumpElevationFactor(
    effectiveJumpPhase,
    canonicalExactFrame,
    effectiveJumpPhase === 'jumping' ? (activeBakedClip?.frames.length ?? 28) : 28,
  );
  const maxJumpHeightPx = mascotHeightPx * 0.98;
  const jumpLiftPx = jumpElevation * maxJumpHeightPx;

  const activeVisualKey = previewLoaderIdle
    ? 'preview:idle'
    : previewClip
      ? `preview:${previewClip.id}`
      : `live:${state.phase}`;

  const currentVisual: ActorVisualSnapshot | null = isShowingIdleLoader
    ? { kind: 'idle', phase: 'idle', visualKey: activeVisualKey }
    : activeBakedClip && activeBakedFrame
      ? {
          kind: 'baked',
          phase: effectiveJumpPhase,
          visualKey: activeVisualKey,
          clip: activeBakedClip,
          frame: activeBakedFrame,
          jumpLiftPx,
          jumpElevation,
        }
      : null;

  const targetPalette: BakedClipPalette =
    currentVisual?.kind === 'baked'
      ? resolveEffectivePalette(currentVisual.clip.palette, coatColor)
      : resolveEffectivePalette(IDLE_LOADER_PALETTE, coatColor);

  // Trigger a subtle single-cat liquid morph BEFORE paint whenever the active phase or preview clip changes
  useLayoutEffect(() => {
    const prev = lastVisualRef.current;
    if (prev && currentVisual && prev.visualKey !== currentVisual.visualKey) {
      const isExactIdleArrival =
        currentVisual.kind === 'idle' &&
        (prev.phase === 'walking-to-idle' ||
          prev.phase === 'running-to-idle' ||
          prev.phase === 'landing');
      const dur = isExactIdleArrival
        ? 140
        : getPhaseMorphDurationMs(prev.phase, currentVisual.phase) || 150;
      const isIdleTransition = prev.phase === 'idle' || currentVisual.phase === 'idle';
      const isAirborne =
        (prev.phase === 'idle-to-jumping' && currentVisual.phase === 'jumping') ||
        (prev.phase === 'jumping' && currentVisual.phase === 'landing');
      setMorph({
        outgoing: prev,
        fromPalette: lastPaletteRef.current,
        fromLiftPx: lastLiftRef.current,
        elapsedMs: 0,
        durationMs: Math.max(90, Math.round(dur / Math.max(0.7, Math.min(1.35, speedMultiplier)))),
        isIdleTransition,
        isAirborne,
        isColorWave: false,
        isExactFrameHandoff: isExactIdleArrival,
      });
    }
    if (currentVisual) {
      lastVisualRef.current = currentVisual;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVisualKey]);

  // Trigger a subtle single-cat liquid color wave BEFORE paint whenever the user changes Coat Color in Controls
  useLayoutEffect(() => {
    if (prevCoatColorRef.current !== coatColor) {
      prevCoatColorRef.current = coatColor;
      const snapshot = lastVisualRef.current ?? currentVisual;
      if (snapshot) {
        setMorph({
          outgoing: snapshot,
          fromPalette: lastPaletteRef.current,
          fromLiftPx: lastLiftRef.current,
          elapsedMs: 0,
          durationMs: 300,
          isIdleTransition: false,
          isAirborne: false,
          isColorWave: true,
          isExactFrameHandoff: false,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coatColor]);

  const liquidParams = morph
    ? computeLiquidMorphParams(morph.elapsedMs / Math.max(1, morph.durationMs), {
        isIdleTransition: morph.isIdleTransition,
        isAirborne: morph.isAirborne,
        isColorWave: morph.isColorWave,
        isExactFrameHandoff: morph.isExactFrameHandoff,
      })
    : null;

  const activePalette: BakedClipPalette =
    morph && liquidParams
      ? interpolateCatPalette(morph.fromPalette, targetPalette, liquidParams.colorT)
      : targetPalette;

  // Strictly ONE single cat body is rendered on every frame (zero dual-cat ghosting or double tails)
  const renderedVisual: ActorVisualSnapshot | null =
    morph && liquidParams && liquidParams.activeStage === 'outgoing'
      ? morph.outgoing
      : currentVisual;

  // Smoothly interpolate vertical jump lift across phase boundaries so the single cat never pops vertically
  const targetLiftPx = getVisualLiftPx(currentVisual);
  const effectiveJumpLiftPx =
    morph && liquidParams
      ? morph.fromLiftPx + (targetLiftPx - morph.fromLiftPx) * liquidParams.ease
      : targetLiftPx;

  // Subtle horizontal centroid bridge across the single-cat soft-blur handoff (clamped to ±10px)
  let bridgeTranslateXPx = 0;
  if (morph && liquidParams && currentVisual && !morph.isColorWave) {
    const outCx = getShadowTupleForVisual(morph.outgoing)[0];
    const inCx = getShadowTupleForVisual(currentVisual)[0];
    const rawDeltaPx = ((inCx - outCx) / 240) * mascotWidthPx;
    const clampedDeltaPx = Math.max(-10, Math.min(10, rawDeltaPx));
    bridgeTranslateXPx = clampedDeltaPx * liquidParams.bridgeFactor;
  }

  // Keep snapshot, vertical lift & rendered palette fresh synchronously before paint for rapid chained transitions
  useLayoutEffect(() => {
    if (renderedVisual) {
      lastVisualRef.current = renderedVisual;
    }
    lastLiftRef.current = effectiveJumpLiftPx;
    lastPaletteRef.current = activePalette;
  });

  const isWalkingActive =
    !previewClip &&
    !previewLoaderIdle &&
    (state.phase === 'walking' ||
      state.phase === 'idle-to-walking' ||
      state.phase === 'running-to-walking');

  const isRunningActive =
    !previewClip &&
    !previewLoaderIdle &&
    (state.phase === 'running' ||
      state.phase === 'idle-to-running' ||
      state.phase === 'walking-to-running');

  const isJumpingActive =
    !previewClip &&
    !previewLoaderIdle &&
    (state.phase === 'idle-to-jumping' ||
      state.phase === 'jumping' ||
      state.phase === 'landing');

  const isMoving = !previewClip && !previewLoaderIdle && state.phase !== 'idle';

  const statusText = previewLoaderIdle
    ? 'Idle (Loader Cat)'
    : previewClip
      ? previewClip.name
      : getPhaseLabel(state.phase);

  const activeEffectiveFps = activeBakedClip
    ? Math.round(
        activeBakedClip.fps *
          speedMultiplier *
          (!previewClip && isTransitionPhase(state.phase) ? transitionSpeedMultiplier : 1),
      )
    : 25;

  const frameReadout = isShowingIdleLoader
    ? `25 fps · ${state.facing === 'right' ? 'Right' : 'Left'}`
    : activeBakedClip
      ? `F${String(activeBakedFrame?.n ?? 1).padStart(2, '0')} (${activeFrameIndex + 1}/${activeBakedClip.frames.length}) · ${activeEffectiveFps} fps · ${state.facing === 'right' ? 'Right' : 'Left'}`
      : '';

  const isLiquidFilterActive = Boolean(
    morph && liquidParams && (liquidParams.blurX > 0.04 || liquidParams.liquidWavePx > 0.08),
  );

  const renderSingleCatBody = (
    visual: ActorVisualSnapshot,
    opts: { palette: BakedClipPalette; suppressShadow: boolean; liftPx: number; frozen: boolean },
  ) => {
    const liftStyle =
      opts.liftPx > 0.5
        ? { transform: `translate3d(0, ${(-opts.liftPx).toFixed(1)}px, 0)` }
        : undefined;

    if (visual.kind === 'idle') {
      if (!loaderCatScene?.rigged) return null;
      const overrides = buildLoaderCatColorOverrides(opts.palette, opts.suppressShadow);
      return (
        // Native Loader Cat faces Left; inner scaleX(-1) normalizes it to canonical Right inside our unified facing wrapper
        <div
          className="w-full h-full flex items-end justify-center will-change-transform overflow-visible"
          style={
            opts.liftPx > 0.5
              ? { transform: `translate3d(0, ${(-opts.liftPx).toFixed(1)}px, 0) scaleX(-1)` }
              : { transform: 'scaleX(-1)' }
          }
        >
          <Illustration
            scene={loaderCatScene.rigged.scene}
            rig={loaderCatScene.rigged.rig}
            mode={isPlaying && !opts.frozen ? 'play' : 'pause'}
            accentColor={null}
            colorOverrides={overrides}
            viewBox={IDLE_LOADER_VIEWBOX}
            className="w-full h-full overflow-visible"
          />
        </div>
      );
    }

    return (
      <div
        className="w-full h-full will-change-transform overflow-visible"
        style={liftStyle}
      >
        <BakedCatFrameSvg
          frame={visual.frame}
          viewBox={visual.clip.viewBox}
          palette={opts.palette}
          coatColor={null}
          hideShadow={opts.suppressShadow}
          flipX={false}
          className="w-full h-full"
        />
      </div>
    );
  };

  // Smoothly interpolated ground shadow rendered cleanly OUTSIDE the liquid filter (zero blobby or doubled shadows!)
  const renderIndependentShadow = () => {
    if (hideShadow || !currentVisual) return null;
    // When resting in pure Idle with no active morph, Loader Cat renders its own native floor shadow
    if (!isLiquidFilterActive && currentVisual.kind === 'idle') return null;

    const inSh = getShadowTupleForVisual(currentVisual);
    const outSh = morph ? getShadowTupleForVisual(morph.outgoing) : inSh;
    const t = liquidParams ? liquidParams.ease : 1;

    const cx = outSh[0] + (inSh[0] - outSh[0]) * t;
    const cy = outSh[1] + (inSh[1] - outSh[1]) * t;
    const rx = outSh[2] + (inSh[2] - outSh[2]) * t;
    const ry = outSh[3] + (inSh[3] - outSh[3]) * t;

    const inElev = currentVisual.kind === 'baked' ? currentVisual.jumpElevation : 0;
    const outElev = morph && morph.outgoing.kind === 'baked' ? morph.outgoing.jumpElevation : 0;
    const elev = outElev + (inElev - outElev) * t;
    const opacity = Math.max(0.24, 0.62 * (1 - elev * 0.45));

    return (
      <svg
        viewBox="0 0 240 150"
        fill="none"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <ellipse
          cx={cx.toFixed(1)}
          cy={cy.toFixed(1)}
          rx={rx.toFixed(1)}
          ry={ry.toFixed(1)}
          fill={activePalette.shadow}
          opacity={opacity}
        />
      </svg>
    );
  };

  return (
    <section
      aria-label="Interactive mascot stage"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Stage Toolbar */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="font-semibold text-slate-900" data-testid="mascot-status-text">
            {statusText}
          </span>
          {frameReadout && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span
                className="font-mono tabular-nums text-slate-500"
                data-testid="mascot-frame-readout"
              >
                {frameReadout}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(previewClip || previewLoaderIdle) && (
            <button
              type="button"
              onClick={onExitClipPreview}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Live Stage
            </button>
          )}

          <button
            type="button"
            onClick={handleWalk}
            aria-pressed={isWalkingActive}
            data-testid="mascot-walk-btn"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isWalkingActive
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            Walk
          </button>

          <button
            type="button"
            onClick={handleRun}
            aria-pressed={isRunningActive}
            data-testid="mascot-run-toggle"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRunningActive
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Run
          </button>

          <button
            type="button"
            onClick={handleJump}
            aria-pressed={isJumpingActive}
            data-testid="mascot-jump-btn"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isJumpingActive
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            Jump
          </button>

          {isMoving && (
            <button
              type="button"
              onClick={handleStop}
              data-testid="mascot-stop-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (previewClip || previewLoaderIdle) onExitClipPreview();
              setAutoDemo((v) => {
                const next = !v;
                if (next && state.phase === 'idle') {
                  setState((prev) => commandStartWalk(prev, prev.xPct > 50 ? 22 : 76));
                }
                return next;
              });
            }}
            aria-pressed={autoDemo}
            data-testid="mascot-autodemo-toggle"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              autoDemo
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Patrol
          </button>

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause mascot playback' : 'Play mascot playback'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          {/* Left / Right Facing Mirror Toggle */}
          <div
            className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
            role="group"
            aria-label="Mascot facing direction"
          >
            <button
              type="button"
              onClick={() => handleSetFacing('left')}
              aria-pressed={state.facing === 'left'}
              data-testid="stage-facing-left"
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                state.facing === 'left'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Left
            </button>
            <button
              type="button"
              onClick={() => handleSetFacing('right')}
              aria-pressed={state.facing === 'right'}
              data-testid="stage-facing-right"
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                state.facing === 'right'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Right
            </button>
          </div>

          <div
            className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
            role="group"
            aria-label="Playback speed"
          >
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setSpeedMultiplier(opt.value)}
                aria-pressed={speedMultiplier === opt.value}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  speedMultiplier === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
            role="group"
            aria-label="Mascot display size"
          >
            {MASCOT_SIZES.map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => setSizeId(sz.id)}
                aria-pressed={sizeId === sz.id}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sizeId === sz.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* State Transition Pipeline + Dedicated Transitions Speed Control */}
      <div className="px-4 sm:px-5 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {PIPELINE_STEPS.map((step, idx) => {
            const active = !previewClip && !previewLoaderIdle && state.phase === step.id;
            return (
              <span key={step.id} className="inline-flex items-center gap-2">
                {idx > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                <span
                  className={`font-medium transition-colors ${
                    active ? 'text-blue-600 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {step.label}
                </span>
              </span>
            );
          })}
        </div>

        {onTransitionSpeedMultiplierChange && (
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Transitions
            </span>
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-md"
              role="group"
              aria-label="Transition playback speed"
            >
              {TRANSITION_SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onTransitionSpeedMultiplierChange(opt.value)}
                  aria-pressed={transitionSpeedMultiplier === opt.value}
                  data-testid={`stage-trans-speed-${opt.value}`}
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    transitionSpeedMultiplier === opt.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Floor Stage */}
      <div
        ref={stageRef}
        onClick={handleStageFloorClick}
        data-testid="mascot-webpage-stage"
        data-facing={state.facing}
        data-phase={
          previewClip
            ? `preview-${previewClip.id}`
            : previewLoaderIdle
              ? 'preview-idle'
              : state.phase
        }
        className="relative h-[256px] sm:h-[296px] bg-gradient-to-b from-white via-[#F9FAFC] to-[#F1F5F9] overflow-hidden cursor-crosshair select-none"
      >
        {/* Click target dot */}
        {state.targetXPct !== null && !previewClip && !previewLoaderIdle && (
          <div
            className="absolute bottom-5 left-0 w-2.5 h-2.5 rounded-full border-2 border-blue-600 bg-white pointer-events-none"
            style={{
              transform: `translate3d(${Math.round((state.targetXPct / 100) * stageWidthPx - 5)}px, 0, 0)`,
            }}
          />
        )}

        {/* Baseline floor rule */}
        <div className="absolute inset-x-0 bottom-5 h-px bg-slate-200/90 pointer-events-none" />

        {/* Subtle Single-Cat Liquid Wave + Small Soft Blur SVG Filter (mounted ONLY while morphing!) */}
        {isLiquidFilterActive && liquidParams && (
          <svg
            className="absolute w-0 h-0 overflow-hidden pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <filter
                id={liquidFilterId}
                x="-20%"
                y="-20%"
                width="140%"
                height="140%"
                colorInterpolationFilters="sRGB"
              >
                {/* 1. Gentle low-frequency fluid ripple so the single cat flows like soft liquid velvet */}
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.015 0.022"
                  numOctaves="1"
                  seed="7"
                  result="liquidField"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="liquidField"
                  scale={liquidParams.liquidWavePx}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="liquidRipple"
                />
                {/* 2. Nice small soft directional blur (zero harsh alpha crushing or blobby spots) */}
                <feGaussianBlur
                  in="liquidRipple"
                  stdDeviation={`${liquidParams.blurX} ${liquidParams.blurY}`}
                  result="softLiquid"
                />
                {/* 3. Subtle chromatic sheen as gamma-interpolated coat colors flow smoothly */}
                <feColorMatrix
                  in="softLiquid"
                  type="saturate"
                  values={String(liquidParams.colorSaturation)}
                />
              </filter>
            </defs>
          </svg>
        )}

        {/* Live Mascot Actor */}
        <button
          type="button"
          onClick={handleMascotClick}
          aria-label={`Interact with cat mascot (${statusText})`}
          data-testid="mascot-live-actor"
          data-jump-lift={Math.round(effectiveJumpLiftPx)}
          data-morphing={morph ? 'true' : 'false'}
          data-morph-stage={liquidParams ? liquidParams.activeStage : 'resting'}
          data-morph-color={activePalette.coat}
          data-rendered-cats={renderedVisual ? '1' : '0'}
          className="absolute bottom-3 left-0 p-0 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg will-change-transform flex items-end justify-center overflow-visible"
          style={{
            transform: `translate3d(${actorTranslateX.toFixed(1)}px, 0, 0)`,
            width: `${mascotWidthPx}px`,
            height: `${mascotHeightPx}px`,
          }}
        >
          {/* Unified Left/Right Facing Turnaround Frame (smooth 160ms pivot on cat's center spine) */}
          <div
            className="relative w-full h-full overflow-visible will-change-transform"
            style={{
              transform: state.facing === 'left' ? 'scaleX(-1)' : 'scaleX(1)',
              transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {/* Floor shadow rendered cleanly OUTSIDE the liquid filter so it never blurs or doubles */}
            {renderIndependentShadow()}

            {/* Strictly SINGLE-CAT Subtle Liquid Morph + Centroid Bridge + Plush Fluid Buoyancy */}
            <div
              className="relative w-full h-full overflow-visible will-change-transform"
              style={{
                filter: isLiquidFilterActive ? `url(#${liquidFilterId})` : undefined,
                transformOrigin: '50% 92%',
                transform: liquidParams
                  ? `translate3d(${bridgeTranslateXPx.toFixed(2)}px, 0, 0) scale3d(${liquidParams.scaleX}, ${liquidParams.scaleY}, 1) skewX(${liquidParams.skewDeg}deg)`
                  : undefined,
              }}
            >
              {renderedVisual &&
                renderSingleCatBody(renderedVisual, {
                  palette: activePalette,
                  suppressShadow:
                    hideShadow || isLiquidFilterActive || renderedVisual.kind === 'baked',
                  liftPx: effectiveJumpLiftPx,
                  frozen: Boolean(liquidParams && liquidParams.activeStage === 'outgoing'),
                })}
            </div>
          </div>
        </button>
      </div>
    </section>
  );
});
