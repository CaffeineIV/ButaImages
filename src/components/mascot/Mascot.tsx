import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
} from '../../engine/animationSetBaker';
import type { MedicalScene } from '../../types/medicalSvg';
import {
  getCachedMascotClip,
  getClipOrPlaceholder,
  hasMascotClipImporter,
  loadMascotClips,
} from '../../data/mascotSets/catalog';
import { loadReferencePackScene } from '../../data/references/catalog';
import { Illustration } from '../../engine/Illustration';
import {
  buildLoaderCatColorOverrides,
  IDLE_LOADER_VIEWBOX,
  resolveEffectivePalette,
} from '../../engine/runningMascotEngine';
import { BakedCatFrameSvg } from '../BakedCatFrameSvg';
import { getRequiredClipIdsForCommand, IDLE_LOADER_CLIP_ID } from './mascot.config';
import {
  controllerClearQueue,
  controllerPlayAction,
  controllerQueueAction,
  controllerSetAnimation,
  createInitialMascotControllerState,
  stepMascotController,
} from './MascotController';
import type {
  MascotControllerState,
  MascotHandle,
  PersistentAnimationName,
  PlayActionOptions,
  ReactionAnimationName,
  TemporaryActionName,
} from './mascot.types';

export interface MascotProps {
  initialAnimation?: PersistentAnimationName;
  width?: number;
  height?: number;
  coatColor?: string | null;
  hideShadow?: boolean;
  className?: string;
  onStateChange?: (state: MascotControllerState) => void;
}

/**
 * Reusable Drop-In `<Mascot ref={mascotRef} />` React Component
 *
 * Exposes a clean imperative API (`setAnimation`, `playAction`, `queueAction`,
 * `idle`, `walk`, `run`, `float`, `stealth`, `sleep`, `jump`, `setSpeed`,
 * `setScale`, `setPosition`, `flipX`, `pause`, `resume`) over pure scalable SVG vectors.
 */
export const Mascot = forwardRef<MascotHandle, MascotProps>(function Mascot(
  {
    initialAnimation = 'idle',
    width = 240,
    height = 150,
    coatColor = null,
    hideShadow = false,
    className,
    onStateChange,
  },
  ref,
) {
  const [state, setState] = useState<MascotControllerState>(() =>
    createInitialMascotControllerState(initialAnimation),
  );
  const [loaderCatScene, setLoaderCatScene] = useState<MedicalScene | null>(null);
  const [loadedClips, setLoadedClips] = useState<Record<string, BakedAnimationClip>>({});

  const stateRef = useRef(state);
  stateRef.current = state;
  const loadedClipsRef = useRef(loadedClips);
  loadedClipsRef.current = loadedClips;

  const ensureClipsLoaded = useCallback((ids: string[]) => {
    const missing = ids.filter(
      (id) => id !== IDLE_LOADER_CLIP_ID && hasMascotClipImporter(id) && !getCachedMascotClip(id),
    );
    const cachedPatch: Record<string, BakedAnimationClip> = {};
    for (const id of ids) {
      const c = getCachedMascotClip(id);
      if (c && !loadedClipsRef.current[id]) cachedPatch[id] = c;
    }
    if (Object.keys(cachedPatch).length > 0) {
      setLoadedClips((prev) => ({ ...prev, ...cachedPatch }));
    }
    if (missing.length === 0) return;
    void loadMascotClips(missing)
      .then((loaded) => {
        setLoadedClips((prev) => ({ ...prev, ...loaded }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadReferencePackScene('ref-loader-cat')
      .then((scene) => {
        if (!cancelled) setLoaderCatScene(scene);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (state.activeClipId !== IDLE_LOADER_CLIP_ID) {
      ensureClipsLoaded([state.activeClipId]);
    }
  }, [state.activeClipId, ensureClipsLoaded]);

  useEffect(() => {
    onStateChange?.(state);
  }, [state, onStateChange]);

  const needsRaf =
    !state.paused &&
    (state.activeClipId !== IDLE_LOADER_CLIP_ID ||
      Boolean(state.activeTransition) ||
      state.actionQueue.length > 0);

  useEffect(() => {
    if (!needsRaf) return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(80, Math.max(0, now - lastTime));
      lastTime = now;
      setState((prev) =>
        stepMascotController(prev, dtMs, {
          stageWidthPx: Math.max(320, width * 3),
          clips: loadedClipsRef.current,
        }),
      );
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [needsRaf, width]);

  useImperativeHandle(
    ref,
    () => ({
      setAnimation(name: PersistentAnimationName) {
        ensureClipsLoaded(getRequiredClipIdsForCommand(name, stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, name));
      },
      playAction(name: TemporaryActionName | ReactionAnimationName, options?: PlayActionOptions) {
        ensureClipsLoaded(getRequiredClipIdsForCommand(name, stateRef.current.previousPersistent));
        let started = false;
        setState((prev) => {
          const res = controllerPlayAction(prev, name, options);
          started = res.started;
          return res.state;
        });
        return started;
      },
      queueAction(name: TemporaryActionName | ReactionAnimationName) {
        ensureClipsLoaded(getRequiredClipIdsForCommand(name, stateRef.current.previousPersistent));
        setState((prev) => controllerQueueAction(prev, name));
      },
      clearQueue() {
        setState((prev) => controllerClearQueue(prev));
      },
      idle() {
        ensureClipsLoaded(getRequiredClipIdsForCommand('idle', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'idle'));
      },
      walk(targetXPct?: number | null) {
        ensureClipsLoaded(getRequiredClipIdsForCommand('walk', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'walk', { targetXPct }));
      },
      run(targetXPct?: number | null) {
        ensureClipsLoaded(getRequiredClipIdsForCommand('run', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'run', { targetXPct }));
      },
      float() {
        ensureClipsLoaded(getRequiredClipIdsForCommand('float', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'float'));
      },
      stealth() {
        ensureClipsLoaded(getRequiredClipIdsForCommand('stealth', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'stealth'));
      },
      sleep() {
        ensureClipsLoaded(getRequiredClipIdsForCommand('sleep', stateRef.current.previousPersistent));
        setState((prev) => controllerSetAnimation(prev, 'sleep'));
      },
      jump() {
        ensureClipsLoaded(getRequiredClipIdsForCommand('jump', stateRef.current.previousPersistent));
        setState((prev) => controllerPlayAction(prev, 'jump').state);
      },
      setSpeed(speed: number) {
        setState((prev) => ({ ...prev, speed: Math.max(0.25, Math.min(4, speed)) }));
      },
      setScale(scale: number) {
        setState((prev) => ({ ...prev, scale: Math.max(0.5, Math.min(2, scale)) }));
      },
      setPosition(xPct: number) {
        setState((prev) => ({ ...prev, xPct: Math.max(8, Math.min(92, xPct)), targetXPct: null }));
      },
      flipX(flipped: boolean) {
        setState((prev) => ({ ...prev, facing: flipped ? 'left' : 'right' }));
      },
      pause() {
        setState((prev) => ({ ...prev, paused: true }));
      },
      resume() {
        setState((prev) => ({ ...prev, paused: false }));
      },
      reset() {
        setState(createInitialMascotControllerState(initialAnimation));
      },
      getState() {
        return stateRef.current;
      },
    }),
    [ensureClipsLoaded, initialAnimation],
  );

  const idleOverrides = useMemo(
    () =>
      buildLoaderCatColorOverrides(
        resolveEffectivePalette(DEFAULT_EYELESS_CAT_PALETTE, coatColor),
        hideShadow,
      ),
    [coatColor, hideShadow],
  );

  const activeClip =
    state.activeClipId !== IDLE_LOADER_CLIP_ID
      ? getClipOrPlaceholder(state.activeClipId, loadedClips)
      : undefined;
  const activeFrame = activeClip
    ? activeClip.frames[state.frameIndex % Math.max(1, activeClip.frames.length)]
    : undefined;

  return (
    <div
      className={`inline-flex items-end justify-center select-none ${className ?? ''}`}
      style={{
        width: `${Math.round(width * state.scale)}px`,
        height: `${Math.round(height * state.scale)}px`,
        transform: `translate3d(0, ${(-state.liftPx).toFixed(1)}px, 0) scaleX(${state.facing === 'left' ? -1 : 1})`,
        transition: 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      data-mascot-animation={state.currentAnimation}
      data-mascot-clip={state.activeClipId}
      data-mascot-facing={state.facing}
    >
      {state.activeClipId === IDLE_LOADER_CLIP_ID && loaderCatScene?.rigged ? (
        <div className="w-full h-full flex items-end justify-center" style={{ transform: 'scaleX(-1)' }}>
          <Illustration
            scene={loaderCatScene.rigged.scene}
            rig={loaderCatScene.rigged.rig}
            mode={state.paused ? 'pause' : 'play'}
            accentColor={null}
            colorOverrides={idleOverrides}
            viewBox={IDLE_LOADER_VIEWBOX}
            className="w-full h-full overflow-visible"
          />
        </div>
      ) : activeClip && activeFrame ? (
        <BakedCatFrameSvg
          frame={activeFrame}
          viewBox={activeClip.viewBox}
          palette={activeClip.palette}
          coatColor={coatColor}
          hideShadow={hideShadow}
          className="w-full h-full"
        />
      ) : null}
    </div>
  );
});
