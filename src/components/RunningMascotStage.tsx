import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Footprints,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Zap,
} from './icons';
import { catSfxEngine, mapMascotActionToSfx } from '../utils/catSfxEngine';
import type { MedicalScene } from '../types/medicalSvg';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
  type BakedClipPalette,
} from '../engine/animationSetBaker';
import {
  applyClipTuningToClip,
  buildLoaderCatColorOverrides,
  IDLE_LOADER_VIEWBOX,
  resolveEffectivePalette,
  type ClipPlaybackTuning,
} from '../engine/runningMascotEngine';
import { LOADER_CAT_FRAME0_SHADOW } from '../engine/loaderCatFrame0';
import {
  drawAtlasFrame,
  VectorSpriteAtlasCache,
  type CompiledSpriteAtlas,
} from '../engine/spriteAtlasEngine';
import { SakugaVfxEngine } from '../engine/sakugaVfx';
import { getCachedMascotClip, getClipOrPlaceholder } from '../data/mascotSets/catalog';
import { Illustration } from '../engine/Illustration';
import {
  controllerClearQueue,
  controllerFlyTo,
  controllerPlayAction,
  controllerQueueAction,
  controllerSetAnimation,
  controllerSetFacing,
  createInitialMascotControllerState,
  evaluateFlightBezier,
  pickMascotClickResponse,
  shouldTriggerDizzyOverload,
  stepMascotController,
} from './mascot/MascotController';
import {
  getRequiredClipIdsForCommand,
  IDLE_LOADER_CLIP_ID,
  isFloatAnimation,
  MASCOT_ANIMATIONS,
} from './mascot/mascot.config';
import type {
  MascotAnimationName,
  MascotControllerState,
  MascotVfxEvent,
  PersistentAnimationName,
  ReactionAnimationName,
  TemporaryActionName,
} from './mascot/mascot.types';

const MASCOT_SIZES = [
  { id: 'sm', label: 'S', px: 118 },
  { id: 'md', label: 'M', px: 156 },
  { id: 'lg', label: 'L', px: 198 },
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

const PERSISTENT_MODES: Array<{
  id: PersistentAnimationName;
  label: string;
  testId: string;
}> = [
  { id: 'walk', label: 'Walk', testId: 'mascot-walk-btn' },
  { id: 'run', label: 'Run', testId: 'mascot-run-toggle' },
  { id: 'float', label: 'Float', testId: 'mascot-float-btn' },
  { id: 'pointing', label: 'Point', testId: 'mascot-pointing-btn' },
  { id: 'studying', label: 'Study Book', testId: 'mascot-studying-btn' },
  { id: 'yarn-ball', label: 'Yarn Ball', testId: 'mascot-yarn-btn' },
  { id: 'stealth', label: 'Stealth', testId: 'mascot-stealth-btn' },
  { id: 'sleep', label: 'Sleep', testId: 'mascot-sleep-btn' },
  { id: 'page-builder', label: 'Page Builder', testId: 'mascot-page-builder-btn' },
];

const QUICK_ACTIONS: Array<{
  id: TemporaryActionName | ReactionAnimationName;
  label: string;
  category: 'temporary' | 'reaction';
  testId: string;
}> = [
  { id: 'jump', label: 'Jump', category: 'temporary', testId: 'mascot-jump-btn' },
  { id: 'pounce', label: 'Pounce', category: 'temporary', testId: 'mascot-action-pounce' },
  { id: 'stretch', label: 'Stretch', category: 'temporary', testId: 'mascot-action-stretch' },
  { id: 'groom', label: 'Groom', category: 'temporary', testId: 'mascot-action-groom' },
  { id: 'roll-over', label: 'Roll Over', category: 'temporary', testId: 'mascot-action-roll-over' },
  { id: 'hop', label: 'Hop', category: 'temporary', testId: 'mascot-action-hop' },
  { id: 'bat-sway', label: 'Bat Swat', category: 'temporary', testId: 'mascot-action-bat-sway' },
  { id: 'belly-rub', label: 'Belly Rub', category: 'temporary', testId: 'mascot-action-belly-rub' },
  { id: 'curious', label: 'Curious', category: 'temporary', testId: 'mascot-action-curious' },
  { id: 'purr', label: 'Purr', category: 'temporary', testId: 'mascot-action-purr' },
  { id: 'study', label: 'Study Book', category: 'temporary', testId: 'mascot-action-study' },
  { id: 'walk-pivot', label: 'Pivot', category: 'temporary', testId: 'mascot-action-walk-pivot' },
  { id: 'sneeze-shake', label: 'Sneeze', category: 'reaction', testId: 'mascot-action-sneeze-shake' },
  { id: 'startled-jump', label: 'Startled', category: 'reaction', testId: 'mascot-action-startled-jump' },
  { id: 'crying', label: 'Cry', category: 'reaction', testId: 'mascot-action-crying' },
  { id: 'annoyed', label: 'Annoyed', category: 'reaction', testId: 'mascot-action-annoyed' },
  { id: 'laughing', label: 'Laugh', category: 'temporary', testId: 'mascot-action-laughing' },
  { id: 'confused', label: 'Confused', category: 'temporary', testId: 'mascot-action-confused' },
  { id: 'happy-happy', label: 'Happy Happy', category: 'temporary', testId: 'mascot-action-happy-happy' },
  { id: 'nya-dance', label: 'Nya Dance', category: 'temporary', testId: 'mascot-action-nya-dance' },
  { id: 'celebrate', label: 'Celebrate', category: 'reaction', testId: 'mascot-action-celebrate' },
  { id: 'dizzy', label: 'Dizzy', category: 'reaction', testId: 'mascot-action-dizzy' },
  { id: 'sleepy-yawn', label: 'Sleepy Yawn', category: 'reaction', testId: 'mascot-action-sleepy-yawn' },
  { id: 'peek-a-boo', label: 'Peek-a-Boo', category: 'reaction', testId: 'mascot-action-peek-a-boo' },
  { id: 'proud-applause', label: 'Proud Clap', category: 'reaction', testId: 'mascot-action-proud-applause' },
];

const FLOOR_BOTTOM_MARGIN_PX = 26;
const IDLE_FRAME30_SETTLE_CLIP_IDS = new Set([
  'cat-walking-to-idle',
  'cat-running-to-idle',
  'cat-landing',
]);
/** Fast ballistic & turnaround clips must cut cleanly without opacity ghosting (prevents double-cat frames on jump landing!). */
const NO_CROSSFADE_CLIP_IDS = new Set([
  'cat-idle-to-jumping',
  'cat-running-to-jumping',
  'cat-jumping-cycle',
  'cat-landing',
  'cat-landing-to-walking',
  'cat-landing-to-running',
  'cat-jumping-to-floating',
  'cat-pouncing',
  'cat-idle-to-startled-jump',
  'cat-floating-and-curve',
  'cat-float-walk-to-front',
  'cat-floating-twirl',
  'cat-walk-pivot',
  'cat-run-pivot',
]);

function drawArcingYarnBall(
  ctx: CanvasRenderingContext2D,
  params: {
    x: number;
    groundY: number;
    liftPx: number;
    radius: number;
    rotationRad: number;
    travelDir: 1 | -1;
    alpha: number;
    inkColor: string;
    shadowColor: string;
  },
): void {
  const { x, groundY, liftPx, radius, rotationRad, travelDir, alpha, inkColor, shadowColor } = params;
  if (alpha <= 0.01) return;
  const y = groundY - radius - liftPx;
  const elev = Math.min(1, Math.max(0, liftPx / 90));

  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground shadow directly beneath the flying yarn ball
  ctx.save();
  ctx.globalAlpha = alpha * Math.max(0.14, 0.45 * (1 - elev * 0.58));
  ctx.fillStyle = shadowColor;
  ctx.beginPath();
  ctx.ellipse(
    x,
    groundY + 0.8,
    Math.max(4.5, radius * (1.05 - elev * 0.42)),
    Math.max(1.5, radius * (0.28 - elev * 0.1)),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Playful trailing loose yarn strand waving behind the ball
  ctx.save();
  ctx.beginPath();
  const tailStartX = x - travelDir * radius * 0.72;
  const tailStartY = y + radius * 0.25;
  const wave = Math.sin(rotationRad * 2.2) * 4.5;
  ctx.moveTo(tailStartX, tailStartY);
  ctx.quadraticCurveTo(
    tailStartX - travelDir * radius * 1.15,
    tailStartY + wave + 3,
    tailStartX - travelDir * radius * 2.05,
    tailStartY - wave * 0.6 + 6,
  );
  ctx.strokeStyle = '#C8704B';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Cel-shaded rotating terracotta yarn ball
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotationRad);

  // Base warm terracotta sphere
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#C8704B';
  ctx.fill();

  // Clipped inner shading, highlight, and curved yarn strands
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();

  // Lower-right cel shadow crescent
  ctx.beginPath();
  ctx.arc(radius * 0.28, radius * 0.3, radius * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(138, 62, 34, 0.34)';
  ctx.fill();

  // Subtle upper-left highlight
  ctx.beginPath();
  ctx.ellipse(-radius * 0.32, -radius * 0.34, radius * 0.36, radius * 0.22, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(246, 192, 162, 0.45)';
  ctx.fill();

  // Wrapped yarn grooves
  ctx.strokeStyle = 'rgba(42, 34, 48, 0.52)';
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-radius * 0.42, 0, radius * 0.88, -0.95, 0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(radius * 0.55, -radius * 0.1, radius * 0.86, Math.PI - 0.9, Math.PI + 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, radius * 0.58, radius * 0.86, -Math.PI * 0.82, -Math.PI * 0.18);
  ctx.stroke();
  ctx.restore();

  // Crisp cel-ink outline
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

interface StageUiSnapshot {
  currentAnimation: MascotAnimationName;
  previousPersistent: PersistentAnimationName;
  pendingPersistent: PersistentAnimationName | null;
  activeClipId: string;
  statusLabel: string;
  facing: 'right' | 'left';
  actionQueue: MascotAnimationName[];
  hasActiveTransition: boolean;
}

function toUiSnapshot(s: MascotControllerState): StageUiSnapshot {
  return {
    currentAnimation: s.currentAnimation,
    previousPersistent: s.previousPersistent,
    pendingPersistent: s.pendingPersistent,
    activeClipId: s.activeClipId,
    statusLabel: s.statusLabel,
    facing: s.facing,
    actionQueue: s.actionQueue,
    hasActiveTransition: Boolean(s.activeTransition),
  };
}

function sameUiSnapshot(a: StageUiSnapshot, b: StageUiSnapshot): boolean {
  if (
    a.currentAnimation !== b.currentAnimation ||
    a.previousPersistent !== b.previousPersistent ||
    a.pendingPersistent !== b.pendingPersistent ||
    a.activeClipId !== b.activeClipId ||
    a.statusLabel !== b.statusLabel ||
    a.facing !== b.facing ||
    a.hasActiveTransition !== b.hasActiveTransition ||
    a.actionQueue.length !== b.actionQueue.length
  ) {
    return false;
  }
  for (let i = 0; i < a.actionQueue.length; i++) {
    if (a.actionQueue[i] !== b.actionQueue[i]) return false;
  }
  return true;
}

interface CrossfadeSnapshot {
  atlas: CompiledSpriteAtlas;
  frameIndex: number;
  flipX: boolean;
  elapsedMs: number;
  durationMs: number;
}

interface RunningMascotStageProps {
  loadedClips: Readonly<Record<string, BakedAnimationClip>>;
  clipTuningMap: Readonly<Record<string, ClipPlaybackTuning>>;
  loaderCatScene: MedicalScene | null;
  /** Optional clip locked for direct stage preview */
  previewClip: BakedAnimationClip | null;
  previewLoaderIdle: boolean;
  onExitClipPreview: () => void;
  onEnsureClipIds?: (clipIds: string[]) => Promise<void> | void;
  coatColor: string | null;
  hideShadow: boolean;
  facing?: 'left' | 'right';
  onFacingChange?: (facing: 'left' | 'right') => void;
  transitionSpeedMultiplier?: number;
  onTransitionSpeedMultiplierChange?: (mul: number) => void;
}

/**
 * Hardware-Accelerated 60fps 2D Mascot Stage
 *
 * Uses a PixiJS/TexturePacker-inspired HiDPI `VectorSpriteAtlasCache` (`Path2D` compiled once
 * per clip + palette) and procedural 2D Canvas `SakugaVfxEngine` (two-tone cumulus clouds,
 * impact starbursts, ground shockwave rings, shards, speed lines, and spring squash-and-stretch).
 *
 * Zero React re-renders occur during 60fps animation playback — the simulation, atlas blits,
 * and VFX run exclusively inside refs and `<canvas>`.
 */
export const RunningMascotStage = memo(function RunningMascotStage({
  loadedClips,
  clipTuningMap,
  loaderCatScene,
  previewClip,
  previewLoaderIdle,
  onExitClipPreview,
  onEnsureClipIds,
  coatColor,
  hideShadow,
  facing: controlledFacing,
  transitionSpeedMultiplier = 1,
  onTransitionSpeedMultiplierChange,
}: RunningMascotStageProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [vfxEnabled, setVfxEnabled] = useState(true);
  const [sfxEnabled, setSfxEnabled] = useState(() => catSfxEngine.isEnabled());
  const [queueMode, setQueueMode] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [sizeId, setSizeId] = useState<(typeof MASCOT_SIZES)[number]['id']>('md');

  useEffect(() => catSfxEngine.subscribe(setSfxEnabled), []);

  const initialController = useMemo(() => createInitialMascotControllerState('idle'), []);
  const controllerRef = useRef<MascotControllerState>(initialController);
  const [uiSnap, setUiSnap] = useState<StageUiSnapshot>(() => toUiSnapshot(initialController));

  // Refs for zero-React-render 60fps loop
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitTargetRef = useRef<HTMLButtonElement | null>(null);
  const idleOverlayRef = useRef<HTMLDivElement | null>(null);
  const frameReadoutRef = useRef<HTMLSpanElement | null>(null);

  const stageSizeRef = useRef({ width: 960, height: 320 });
  const atlasCacheRef = useRef<VectorSpriteAtlasCache | null>(null);
  const vfxRef = useRef<SakugaVfxEngine | null>(null);
  const previewProgressRef = useRef(0);
  const crossfadeRef = useRef<CrossfadeSnapshot | null>(null);
  const lastBlitRef = useRef<{ clipId: string; atlas: CompiledSpriteAtlas; frameIndex: number; flipX: boolean } | null>(null);

  const commandSeqRef = useRef(0);
  const clickCountRef = useRef(0);
  const recentClickTimesRef = useRef<number[]>([]);
  const clipTuningMapRef = useRef(clipTuningMap);
  clipTuningMapRef.current = clipTuningMap;

  if (!atlasCacheRef.current) atlasCacheRef.current = new VectorSpriteAtlasCache(28);
  if (!vfxRef.current) vfxRef.current = new SakugaVfxEngine();

  // Build tuned clips map lazily for loaded clips
  const tunedClips = useMemo(() => {
    const out: Record<string, BakedAnimationClip> = {};
    for (const [id, clip] of Object.entries(loadedClips)) {
      const tuning = clipTuningMap[id];
      out[id] = tuning ? applyClipTuningToClip(clip, tuning) : clip;
    }
    return out;
  }, [loadedClips, clipTuningMap]);

  // Unified Eyeless Cat palette (shared 1:1 between Idle Loader Cat and all 45 baked clips!)
  const unifiedPalette: BakedClipPalette = useMemo(
    () => resolveEffectivePalette(DEFAULT_EYELESS_CAT_PALETTE, coatColor),
    [coatColor],
  );
  const idleColorOverrides = useMemo(
    () => buildLoaderCatColorOverrides(unifiedPalette, hideShadow),
    [unifiedPalette, hideShadow],
  );

  // Sync sakuga ink outline color with active coat/ink palette
  useEffect(() => {
    if (vfxRef.current) {
      vfxRef.current.palette.line = unifiedPalette.ink;
    }
  }, [unifiedPalette.ink]);

  // Mirror latest React props/settings into refs so the rAF loop never restarts unnecessarily
  const configRef = useRef({
    isPlaying,
    vfxEnabled,
    speedMultiplier,
    transitionSpeedMultiplier,
    sizeId,
    coatColor,
    hideShadow,
    previewClip,
    previewLoaderIdle,
    tunedClips,
    unifiedPalette,
  });
  configRef.current = {
    isPlaying,
    vfxEnabled,
    speedMultiplier,
    transitionSpeedMultiplier,
    sizeId,
    coatColor,
    hideShadow,
    previewClip,
    previewLoaderIdle,
    tunedClips,
    unifiedPalette,
  };

  const syncUiIfChanged = useCallback((next: MascotControllerState) => {
    const snap = toUiSnapshot(next);
    setUiSnap((prev) => (sameUiSnapshot(prev, snap) ? prev : snap));
  }, []);

  const dispatchVfxEvents = useCallback(
    (events: readonly MascotVfxEvent[], stageW: number, stageH: number) => {
      if (!configRef.current.vfxEnabled || events.length === 0 || !vfxRef.current) return;
      const vfx = vfxRef.current;
      const groundY = stageH - FLOOR_BOTTOM_MARGIN_PX;

      for (const ev of events) {
        const x = (ev.xPct / 100) * stageW;
        const dir: 1 | -1 = ev.facing === 'right' ? 1 : -1;
        switch (ev.type) {
          case 'jump-takeoff':
            vfx.triggerJumpTakeoff(x, groundY, dir);
            break;
          case 'land-impact':
            vfx.triggerLandImpact(x, groundY, ev.intensity ?? 1);
            break;
          case 'pounce-impact':
            vfx.triggerPounceImpact(x, groundY, dir);
            break;
          case 'startled-burst':
            vfx.triggerStartledBurst(x, groundY - ev.liftPx);
            break;
          case 'dash-puff':
            vfx.triggerDashPuff(x, groundY, dir, (ev.intensity ?? 1) > 0.7);
            break;
          case 'skid-stop':
            vfx.triggerSkidStop(x, groundY, dir);
            break;
          case 'pivot-curve':
            vfx.triggerPivotCurve(x, groundY, dir, (ev.intensity ?? 1) > 0.9);
            break;
          case 'wall-bounce':
            vfx.triggerSkidStop(x, groundY, dir);
            break;
          case 'float-wisp':
            vfx.triggerFloatCloud(
              x - dir * 18,
              groundY - ev.liftPx - 34,
              ev.vxPx ?? dir * 50,
              -(ev.vyPx ?? 0),
              Boolean(ev.accent),
            );
            break;
          case 'float-leap-launch':
            vfx.triggerFloatLeapLaunch(
              x - dir * 14,
              groundY - ev.liftPx - 32,
              ev.vxPx ?? dir * 120,
              -(ev.vyPx ?? 20),
            );
            break;
          case 'float-leap-recoil':
            vfx.triggerFloatLeapRecoil(x, groundY - ev.liftPx - 30);
            break;
          case 'yarn-glint':
            vfx.triggerYarnGlint(x, groundY, dir);
            break;
          case 'yarn-hop': {
            const targetX =
              ev.targetXPct !== undefined ? (ev.targetXPct / 100) * stageW : x - dir * 88;
            vfx.triggerYarnHop(x, targetX, groundY);
            break;
          }
        }
      }
    },
    [],
  );

  // ResizeObserver keeps HiDPI canvas pixel-sharp with zero layout thrash
  useEffect(() => {
    const stageEl = stageRef.current;
    const canvasEl = canvasRef.current;
    if (!stageEl || !canvasEl) return;

    const resize = () => {
      const w = Math.max(280, Math.round(stageEl.clientWidth));
      const h = Math.max(220, Math.round(stageEl.clientHeight));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      stageSizeRef.current = { width: w, height: h };
      if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
        canvasEl.width = Math.round(w * dpr);
        canvasEl.height = Math.round(h * dpr);
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, []);

  // Sync external facing changes ONLY when controlledFacing explicitly changes from Inspector (one-way, zero ping-pong!)
  const prevControlledFacingRef = useRef(controlledFacing);
  useEffect(() => {
    if (!controlledFacing || controlledFacing === prevControlledFacingRef.current) return;
    prevControlledFacingRef.current = controlledFacing;
    if (controllerRef.current.facing !== controlledFacing) {
      crossfadeRef.current = null;
      controllerRef.current = { ...controllerRef.current, facing: controlledFacing };
      syncUiIfChanged(controllerRef.current);
    }
  }, [controlledFacing, syncUiIfChanged]);

  // Sync speed & pause into controller state
  useEffect(() => {
    controllerRef.current = {
      ...controllerRef.current,
      speed: speedMultiplier,
      paused: !isPlaying,
    };
  }, [speedMultiplier, isPlaying]);

  useEffect(() => {
    previewProgressRef.current = 0;
  }, [previewClip?.id]);

  // Lightweight on-demand atlas warm-up for active clip only (never stalls main thread with batch loops!)
  useEffect(() => {
    const cache = atlasCacheRef.current;
    if (!cache) return;
    const dpr = Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5));
    const targetClip =
      previewClip ??
      (uiSnap.activeClipId !== IDLE_LOADER_CLIP_ID ? tunedClips[uiSnap.activeClipId] : null);
    if (targetClip && !cache.has(targetClip, { coatColor, includeShadow: false, dpr })) {
      cache.getOrCompile(targetClip, {
        logicalCellWidth: 184,
        coatColor,
        includeShadow: false,
        dpr,
      });
    }
  }, [previewClip, uiSnap.activeClipId, tunedClips, coatColor]);

  // Single persistent 60fps rAF render loop — zero React state updates per frame!
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsAccumMs = 0;

    const tick = (now: number) => {
      const dtMs = Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;
      const dtSec = dtMs / 1000;

      const cfg = configRef.current;
      const stageW = stageSizeRef.current.width;
      const stageH = stageSizeRef.current.height;
      const groundY = stageH - FLOOR_BOTTOM_MARGIN_PX;
      const mascotWidthPx = MASCOT_SIZES.find((s) => s.id === cfg.sizeId)?.px ?? 156;
      const mascotHeightPx = Math.round(mascotWidthPx * (150 / 240));
      // Generous top sky margin so even Large (198px) floating cat never clips top edge
      const maxFlightLift = Math.max(72, Math.min(138, groundY - mascotHeightPx - 30));

      const vfx = vfxRef.current!;
      const cache = atlasCacheRef.current!;

      // Helper that checks both React-committed tunedClips and synchronous module cache (0-frame lag!)
      const resolveLiveClip = (clipId: string): BakedAnimationClip | undefined => {
        const fromReact = cfg.tunedClips[clipId];
        if (fromReact) return fromReact;
        const cachedRaw = getCachedMascotClip(clipId);
        if (!cachedRaw) return undefined;
        const tuning = clipTuningMapRef.current[clipId];
        return tuning ? applyClipTuningToClip(cachedRaw, tuning) : cachedRaw;
      };

      // 1. Step simulation
      if (cfg.isPlaying) {
        if (cfg.previewClip) {
          const durSec = Math.max(0.25, cfg.previewClip.frames.length / Math.max(1, cfg.previewClip.fps));
          previewProgressRef.current =
            (previewProgressRef.current + (dtSec * cfg.speedMultiplier) / durSec) % 1;
        } else if (!cfg.previewLoaderIdle) {
          const curId = controllerRef.current.activeClipId;
          const liveClips =
            curId !== IDLE_LOADER_CLIP_ID && !cfg.tunedClips[curId]
              ? (() => {
                  const synced = resolveLiveClip(curId);
                  return synced ? { ...cfg.tunedClips, [curId]: synced } : cfg.tunedClips;
                })()
              : cfg.tunedClips;
          const nextState = stepMascotController(controllerRef.current, dtMs, {
            stageWidthPx: stageW,
            maxFlightLiftPx: maxFlightLift,
            clips: liveClips,
            transitionSpeedMultiplier: cfg.transitionSpeedMultiplier,
          });
          controllerRef.current = nextState;
          if (nextState.lastVfxEvents.length > 0) {
            dispatchVfxEvents(nextState.lastVfxEvents, stageW, stageH);
          }
          syncUiIfChanged(nextState);
        }
      }

      // 2. Step Sakuga VFX & springs
      if (cfg.vfxEnabled) {
        vfx.step(dtSec);
      } else if (vfx.activeCount > 0) {
        vfx.clear();
      }

      // Step lightweight 85ms canvas crossfade if active
      if (crossfadeRef.current) {
        crossfadeRef.current.elapsedMs += dtMs;
        if (crossfadeRef.current.elapsedMs >= crossfadeRef.current.durationMs) {
          crossfadeRef.current = null;
        }
      }

      // 3. Resolve current visual & coordinates
      const st = controllerRef.current;
      const isShowingIdleLoader =
        cfg.previewLoaderIdle || (!cfg.previewClip && st.activeClipId === IDLE_LOADER_CLIP_ID);
      const activeClip: BakedAnimationClip | null = cfg.previewClip
        ? cfg.previewClip
        : isShowingIdleLoader
          ? null
          : (resolveLiveClip(st.activeClipId) ?? getClipOrPlaceholder(st.activeClipId, cfg.tunedClips) ?? null);

      const activeFrameIndex = cfg.previewClip
        ? Math.floor(previewProgressRef.current * cfg.previewClip.frames.length) %
          Math.max(1, cfg.previewClip.frames.length)
        : st.frameIndex;

      const liftPx = cfg.previewClip || cfg.previewLoaderIdle ? 0 : st.liftPx;
      const bankDeg = cfg.previewClip || cfg.previewLoaderIdle ? 0 : st.bankDeg;
      const skewDeg = cfg.previewClip || cfg.previewLoaderIdle ? 0 : st.skewDeg;
      const bodyScaleX = cfg.previewClip || cfg.previewLoaderIdle ? 1 : st.bodyScaleX;
      const bodyScaleY = cfg.previewClip || cfg.previewLoaderIdle ? 1 : st.bodyScaleY;
      const anchorX = cfg.previewClip || cfg.previewLoaderIdle ? stageW * 0.5 : (st.xPct / 100) * stageW;
      const flipX = st.facing === 'left';

      // Position Idle Loader Cat overlay & accessible hit button cleanly on groundY:
      // Loader Cat paws sit at y = 142.9 inside the 150-unit viewBox (7.1 units above bottom),
      // so offsetting down by 7.1/150 lands paws pixel-exact on the floor rule with zero piercing.
      const idleBaselineOffsetPx = mascotHeightPx * (7.1 / 150);
      const actorLeftPx = anchorX - mascotWidthPx * 0.5;
      const actorBottomPx = FLOOR_BOTTOM_MARGIN_PX - idleBaselineOffsetPx + liftPx;

      if (hitTargetRef.current) {
        hitTargetRef.current.style.width = `${mascotWidthPx}px`;
        hitTargetRef.current.style.height = `${mascotHeightPx}px`;
        hitTargetRef.current.style.transform = `translate3d(${actorLeftPx.toFixed(1)}px, ${(-actorBottomPx).toFixed(1)}px, 0)`;
        hitTargetRef.current.dataset.jumpLift = String(Math.round(liftPx));
        hitTargetRef.current.dataset.bankDeg = bankDeg.toFixed(1);
        hitTargetRef.current.dataset.skewDeg = skewDeg.toFixed(1);
        hitTargetRef.current.dataset.yarnHop = st.yarnHopArc ? '1' : '0';
        hitTargetRef.current.dataset.vfxCount = String(vfx.activeCount);
        hitTargetRef.current.dataset.morphColor = cfg.unifiedPalette.coat;
      }

      if (idleOverlayRef.current) {
        if (isShowingIdleLoader) {
          idleOverlayRef.current.style.opacity = '1';
          idleOverlayRef.current.style.pointerEvents = 'none';
          idleOverlayRef.current.style.width = `${mascotWidthPx}px`;
          idleOverlayRef.current.style.height = `${mascotHeightPx}px`;
          const idleScaleX = (flipX ? 1 : -1) * vfx.scaleXSpring.v * bodyScaleX;
          const idleScaleY = vfx.scaleYSpring.v * bodyScaleY;
          const skewPart = Math.abs(skewDeg) > 0.05 ? ` skewX(${skewDeg.toFixed(2)}deg)` : '';
          idleOverlayRef.current.style.transform = `translate3d(${actorLeftPx.toFixed(1)}px, ${(-actorBottomPx).toFixed(1)}px, 0)${skewPart} scale(${idleScaleX.toFixed(3)}, ${idleScaleY.toFixed(3)})`;
        } else {
          idleOverlayRef.current.style.opacity = '0';
        }
      }

      // 4. Render HiDPI Canvas (zero React overhead!)
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const dpr = canvas.width / Math.max(1, stageW);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, stageW, stageH);

        // Subtle baseline floor rule
        ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.fillRect(0, groundY, stageW, 1);

        // Optional click target indicator on floor or sky Bezier swoop arc
        if (!cfg.previewClip && !cfg.previewLoaderIdle) {
          if (st.flightCurve) {
            const c = st.flightCurve;
            ctx.save();
            ctx.setLineDash([4, 6]);
            ctx.strokeStyle = 'rgba(124, 107, 255, 0.36)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let i = 0; i <= 24; i++) {
              const p = evaluateFlightBezier(c, i / 24);
              const px = (p.x / 100) * stageW;
              const py = groundY - p.y - mascotHeightPx * 0.42;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.setLineDash([]);
            const tx = (c.x3 / 100) * stageW;
            const ty = groundY - c.y3 - mascotHeightPx * 0.42;
            // Delicate 4-point destination star marker
            ctx.beginPath();
            ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(124, 107, 255, 0.32)';
            ctx.lineWidth = 1.25;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(tx, ty - 5.5);
            ctx.quadraticCurveTo(tx + 1.2, ty - 1.2, tx + 5.5, ty);
            ctx.quadraticCurveTo(tx + 1.2, ty + 1.2, tx, ty + 5.5);
            ctx.quadraticCurveTo(tx - 1.2, ty + 1.2, tx - 5.5, ty);
            ctx.quadraticCurveTo(tx - 1.2, ty - 1.2, tx, ty - 5.5);
            ctx.closePath();
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#7C6BFF';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
          } else if (st.targetXPct !== null) {
            const tx = (st.targetXPct / 100) * stageW;
            ctx.beginPath();
            ctx.arc(tx, groundY, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#2563EB';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          }
        }

        // Ground shadow (for baked canvas clips; Idle Loader Cat draws its own unified shadow)
        if (!isShowingIdleLoader && !cfg.hideShadow && activeClip) {
          const frame = activeClip.frames[activeFrameIndex % Math.max(1, activeClip.frames.length)];
          const sh = frame?.sh ?? LOADER_CAT_FRAME0_SHADOW;
          const elev = Math.min(1, Math.max(0, liftPx / 135));
          const shOffsetX = ((sh[0] - 120) / 240) * mascotWidthPx * (flipX ? -1 : 1);
          const shRx = Math.max(10, (sh[2] / 240) * mascotWidthPx * (1 - elev * 0.44));
          const shRy = Math.max(1.8, (sh[3] / 150) * mascotHeightPx * (1 - elev * 0.35));
          ctx.save();
          ctx.globalAlpha = Math.max(0.16, 0.56 * (1 - elev * 0.52));
          ctx.fillStyle = cfg.unifiedPalette.shadow;
          ctx.beginPath();
          ctx.ellipse(anchorX + shOffsetX, groundY + 1, shRx, shRy, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Sakuga VFX BACK layer (cumulus clouds, ground shockwave rings, speed lines)
        if (cfg.vfxEnabled) {
          vfx.draw(ctx, 'back');
        }

        // Baked Cat Sprite Atlas Blit (0.05ms single GPU drawImage!)
        if (!isShowingIdleLoader && activeClip) {
          const hideBakedYarnBall =
            !cfg.previewClip &&
            !cfg.previewLoaderIdle &&
            Boolean(st.yarnHopArc) &&
            activeClip.id === 'cat-playing-yarn-ball';
          const atlas = cache.getOrCompile(activeClip, {
            logicalCellWidth: 184,
            coatColor: cfg.coatColor,
            includeShadow: false,
            includeProp: !hideBakedYarnBall,
            dpr: Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5)),
          });

          // Trigger brief canvas crossfade only on calm grounded transitions — NEVER on jump/landing/aerial/pivot clips (eliminates double-cat ghost frames!)
          if (lastBlitRef.current && lastBlitRef.current.clipId !== activeClip.id) {
            if (
              NO_CROSSFADE_CLIP_IDS.has(lastBlitRef.current.clipId) ||
              NO_CROSSFADE_CLIP_IDS.has(activeClip.id)
            ) {
              crossfadeRef.current = null;
            } else {
              crossfadeRef.current = {
                atlas: lastBlitRef.current.atlas,
                frameIndex: lastBlitRef.current.frameIndex,
                flipX: lastBlitRef.current.flipX,
                elapsedMs: 0,
                durationMs: 75,
              };
            }
          }
          lastBlitRef.current = {
            clipId: activeClip.id,
            atlas,
            frameIndex: activeFrameIndex,
            flipX,
          };

          // Align settle-to-idle Frame 30 (exact Loader Cat paws at y=142.9) onto groundY
          // so the handoff to Idle (Loader Cat) is pixel-exact with zero vertical jump or floor piercing.
          const currentFrameObj =
            activeClip.frames[activeFrameIndex % Math.max(1, activeClip.frames.length)];
          const frame30AdjustPx =
            currentFrameObj?.n === 30 && IDLE_FRAME30_SETTLE_CLIP_IDS.has(activeClip.id)
              ? mascotHeightPx * (6.9 / 150)
              : 0;
          const drawY = groundY - liftPx - frame30AdjustPx;
          const effScaleX = vfx.scaleXSpring.v * bodyScaleX;
          const effScaleY = vfx.scaleYSpring.v * bodyScaleY;

          if (crossfadeRef.current) {
            const rawU = Math.min(1, crossfadeRef.current.elapsedMs / crossfadeRef.current.durationMs);
            const u = rawU * rawU * (3 - 2 * rawU);
            // Draw incoming solid underneath, melt outgoing smoothly on top (opaque-preserving!)
            drawAtlasFrame(ctx, atlas, activeFrameIndex, {
              anchorX,
              anchorY: drawY,
              widthPx: mascotWidthPx,
              heightPx: mascotHeightPx,
              flipX,
              rotationDeg: bankDeg,
              skewDeg,
              scaleX: effScaleX,
              scaleY: effScaleY,
              alpha: 0.6 + 0.4 * u,
            });
            drawAtlasFrame(ctx, crossfadeRef.current.atlas, crossfadeRef.current.frameIndex, {
              anchorX,
              anchorY: drawY,
              widthPx: mascotWidthPx,
              heightPx: mascotHeightPx,
              flipX: crossfadeRef.current.flipX,
              rotationDeg: bankDeg * 0.6,
              skewDeg: skewDeg * 0.55,
              scaleX: effScaleX,
              scaleY: effScaleY,
              alpha: (1 - u) * 0.58,
            });
          } else {
            drawAtlasFrame(ctx, atlas, activeFrameIndex, {
              anchorX,
              anchorY: drawY,
              widthPx: mascotWidthPx,
              heightPx: mascotHeightPx,
              flipX,
              rotationDeg: bankDeg,
              skewDeg,
              scaleX: effScaleX,
              scaleY: effScaleY,
            });
          }
        } else {
          lastBlitRef.current = null;
        }

        // Playful arcing terracotta yarn ball hopping over to the opposite side
        if (!cfg.previewClip && !cfg.previewLoaderIdle && st.yarnHopArc) {
          const arc = st.yarnHopArc;
          const u = Math.max(0, Math.min(1, arc.elapsedMs / Math.max(1, arc.durationMs)));
          const uHoriz = 1 - Math.pow(1 - u, 1.32);
          const ballX = ((arc.fromXPct + (arc.toXPct - arc.fromXPct) * uHoriz) / 100) * stageW;
          let arcLift = 0;
          if (u <= 0.86) {
            const t = u / 0.86;
            arcLift = 4 * t * (1 - t) * arc.peakHeightPx;
          } else {
            const bt = (u - 0.86) / 0.14;
            arcLift = Math.sin(bt * Math.PI) * 5.5;
          }
          const travelDir: 1 | -1 = arc.toXPct >= arc.fromXPct ? 1 : -1;
          const radius = Math.max(7.5, Math.min(12.5, mascotWidthPx * 0.068));
          const fadeAlpha = u > 0.91 ? Math.max(0, (1 - u) / 0.09) : 1;
          drawArcingYarnBall(ctx, {
            x: ballX,
            groundY,
            liftPx: arcLift,
            radius,
            rotationRad: u * Math.PI * 3.6 * travelDir,
            travelDir,
            alpha: fadeAlpha,
            inkColor: cfg.unifiedPalette.ink,
            shadowColor: cfg.unifiedPalette.shadow,
          });
        }

        // Sakuga VFX FRONT layer (impact starbursts, foreground puffs, shards, ticks, glints)
        if (cfg.vfxEnabled) {
          vfx.draw(ctx, 'front');
        }

        ctx.restore();
      }

      // 5. Update lightweight DOM frame readout without touching React state
      if (frameReadoutRef.current) {
        const dirLabel = st.facing === 'right' ? 'Right' : 'Left';
        if (isShowingIdleLoader) {
          frameReadoutRef.current.textContent = `25 fps · ${dirLabel}`;
        } else if (activeClip) {
          const fr = activeClip.frames[activeFrameIndex % Math.max(1, activeClip.frames.length)];
          const curDef = MASCOT_ANIMATIONS[st.currentAnimation];
          const effFps = Math.round(
            activeClip.fps *
              cfg.speedMultiplier *
              (!cfg.previewClip && st.activeTransition && curDef.category === 'persistent'
                ? cfg.transitionSpeedMultiplier
                : 1),
          );
          frameReadoutRef.current.textContent = `F${String(fr?.n ?? 1).padStart(2, '0')} (${activeFrameIndex + 1}/${activeClip.frames.length}) · ${effFps} fps · ${dirLabel}`;
        }
      }

      // Track rolling FPS internally on stage data attribute for automated smoothness verification
      fpsFrames++;
      fpsAccumMs += dtMs;
      if (fpsAccumMs >= 500 && stageRef.current) {
        stageRef.current.dataset.measuredFps = String(Math.round((fpsFrames * 1000) / fpsAccumMs));
        fpsFrames = 0;
        fpsAccumMs = 0;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [dispatchVfxEvents, syncUiIfChanged]);

  const runWithRequiredClips = (clipIds: string[], apply: () => void) => {
    const seq = ++commandSeqRef.current;
    // Auto-resume playback whenever the user explicitly commands a mode or action while paused
    if (!configRef.current.isPlaying) {
      setIsPlaying(true);
      controllerRef.current = { ...controllerRef.current, paused: false };
    }
    const missing = clipIds.filter(
      (id) => id !== IDLE_LOADER_CLIP_ID && !loadedClips[id] && !getCachedMascotClip(id),
    );
    if (missing.length > 0 && onEnsureClipIds) {
      const maybePromise = onEnsureClipIds(missing);
      if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
        void (maybePromise as Promise<void>).then(() => {
          if (commandSeqRef.current === seq) {
            apply();
          }
        });
        return;
      }
    }
    apply();
  };

  const warmPrefetchForCommand = useCallback(
    (target: MascotAnimationName) => {
      const fromPersistent = controllerRef.current.previousPersistent;
      const reqIds = getRequiredClipIdsForCommand(target, fromPersistent);
      const missing = reqIds.filter(
        (id) => id !== IDLE_LOADER_CLIP_ID && !loadedClips[id] && !getCachedMascotClip(id),
      );
      if (missing.length > 0 && onEnsureClipIds) {
        void onEnsureClipIds(missing);
      }
      // Pre-compile already-loaded primary clip into offscreen HiDPI atlas on hover so click is 0ms
      const primaryId = reqIds[0];
      if (primaryId && primaryId !== IDLE_LOADER_CLIP_ID) {
        const clip = configRef.current.tunedClips[primaryId] ?? getCachedMascotClip(primaryId);
        if (clip && clip.frames.length > 1) {
          atlasCacheRef.current?.getOrCompile(clip, {
            logicalCellWidth: 184,
            coatColor: configRef.current.coatColor,
            includeShadow: false,
            includeProp: true,
            dpr: Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5)),
          });
        }
      }
    },
    [loadedClips, onEnsureClipIds],
  );

  const applyControllerUpdate = useCallback(
    (updater: (prev: MascotControllerState) => MascotControllerState) => {
      const next = updater(controllerRef.current);
      controllerRef.current = next;
      if (next.lastVfxEvents.length > 0) {
        dispatchVfxEvents(
          next.lastVfxEvents,
          stageSizeRef.current.width,
          stageSizeRef.current.height,
        );
      }
      syncUiIfChanged(next);
    },
    [dispatchVfxEvents, syncUiIfChanged],
  );

  const handleSetPersistent = (
    target: PersistentAnimationName,
    targetXPct: number | null = null,
    targetLiftPx: number | null = null,
  ) => {
    if (previewClip || previewLoaderIdle) onExitClipPreview();
    const cue = mapMascotActionToSfx(target);
    catSfxEngine.play(cue);
    void catSfxEngine.prefetchGeminiSfx(cue);
    const fromPersistent = controllerRef.current.previousPersistent;
    const reqIds = getRequiredClipIdsForCommand(target, fromPersistent);
    runWithRequiredClips(reqIds, () => {
      applyControllerUpdate((prev) =>
        controllerSetAnimation(prev, target, { targetXPct, targetLiftPx, force: true }),
      );
    });
  };

  const handleTriggerAction = (
    action: TemporaryActionName | ReactionAnimationName,
    useQueueOverride?: boolean,
  ) => {
    if (previewClip || previewLoaderIdle) onExitClipPreview();
    const cue = mapMascotActionToSfx(action);
    catSfxEngine.play(cue);
    void catSfxEngine.prefetchGeminiSfx(cue);
    const curState = controllerRef.current;
    const fromPersistent = curState.previousPersistent;
    const reqIds = getRequiredClipIdsForCommand(action, fromPersistent);
    const shouldQueue = useQueueOverride ?? queueMode;
    const curDef = MASCOT_ANIMATIONS[curState.currentAnimation];
    const isCurrentlyBusy =
      curDef.category !== 'persistent' || Boolean(curState.activeTransition);

    if (shouldQueue && isCurrentlyBusy) {
      const missing = reqIds.filter(
        (id) => id !== IDLE_LOADER_CLIP_ID && !loadedClips[id] && !getCachedMascotClip(id),
      );
      if (missing.length > 0 && onEnsureClipIds) {
        void onEnsureClipIds(missing);
      }
      applyControllerUpdate((prev) => controllerQueueAction(prev, action));
      return;
    }

    runWithRequiredClips(reqIds, () => {
      applyControllerUpdate((prev) =>
        shouldQueue
          ? controllerQueueAction(prev, action)
          : controllerPlayAction(prev, action, { force: true }).state,
      );
    });
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const clickXPct = Math.max(
      10,
      Math.min(90, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100),
    );
    const groundY = rect.height - FLOOR_BOTTOM_MARGIN_PX;
    const clickY = e.clientY - rect.top;
    const mascotWidthPx = MASCOT_SIZES.find((s) => s.id === sizeId)?.px ?? 156;
    const mascotHeightPx = Math.round(mascotWidthPx * (150 / 240));
    const maxFlightLift = Math.max(72, Math.min(138, groundY - mascotHeightPx - 30));
    const clickLiftPx = Math.max(0, Math.min(maxFlightLift, groundY - clickY - mascotHeightPx * 0.35));

    const curAnim = controllerRef.current.currentAnimation;
    const isFloatingActive =
      isFloatAnimation(curAnim) ||
      (controllerRef.current.pendingPersistent !== null &&
        isFloatAnimation(controllerRef.current.pendingPersistent));
    // When floating, clicking anywhere on the stage launches an elastic recoily C-curve leap to that spot!
    if (isFloatingActive) {
      const reqIds = getRequiredClipIdsForCommand('float', controllerRef.current.previousPersistent);
      if (previewClip || previewLoaderIdle) onExitClipPreview();
      runWithRequiredClips(reqIds, () => {
        applyControllerUpdate((prev) =>
          controllerFlyTo(prev, clickXPct, Math.max(36, clickLiftPx)),
        );
      });
      return;
    }

    const dist = Math.abs(clickXPct - controllerRef.current.xPct);
    const targetMode: PersistentAnimationName =
      curAnim === 'stealth'
        ? 'stealth'
        : curAnim === 'run' || dist >= 34
          ? 'run'
          : 'walk';
    handleSetPersistent(targetMode, clickXPct);
  };

  const handleSetFacing = (dir: 'left' | 'right') => {
    const cur = controllerRef.current;
    if (cur.facing === dir) return;
    catSfxEngine.play('click');
    // Cancel crossfade on explicit facing change so stationary states mirror cleanly,
    // while Walking and Running smoothly trigger (or mid-pivot re-curve!) their elastic C-curve turnaround!
    crossfadeRef.current = null;
    const pivotClipId =
      cur.currentAnimation === 'run' || cur.previousPersistent === 'run'
        ? 'cat-run-pivot'
        : cur.currentAnimation === 'walk' || cur.previousPersistent === 'walk'
          ? 'cat-walk-pivot'
          : null;
    if (pivotClipId && (cur.currentAnimation === 'walk' || cur.currentAnimation === 'run')) {
      runWithRequiredClips([pivotClipId], () => {
        applyControllerUpdate((prev) => controllerSetFacing(prev, dir));
      });
      return;
    }
    applyControllerUpdate((prev) => controllerSetFacing(prev, dir));
  };

  const handleMascotClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (previewClip || previewLoaderIdle) {
      onExitClipPreview();
      handleSetPersistent('walk');
      return;
    }
    const nowMs = performance.now();
    const recent = recentClickTimesRef.current.filter((ts) => nowMs - ts <= 1500);
    recent.push(nowMs);
    recentClickTimesRef.current = recent;

    if (shouldTriggerDizzyOverload(recent, nowMs, 1500, 5)) {
      recentClickTimesRef.current = [];
      handleTriggerAction('dizzy', false);
      return;
    }

    const resp = pickMascotClickResponse(controllerRef.current, clickCountRef.current++);
    if (resp.kind === 'fly-away') {
      catSfxEngine.play('float');
      const reqIds = getRequiredClipIdsForCommand('float', controllerRef.current.previousPersistent);
      runWithRequiredClips(reqIds, () => {
        applyControllerUpdate((prev) =>
          controllerFlyTo(prev, resp.targetXPct, resp.targetLiftPx),
        );
      });
      return;
    }
    handleTriggerAction(resp.action, false);
  };

  const currentDef = MASCOT_ANIMATIONS[uiSnap.currentAnimation];
  const isActionOrReactionActive =
    !previewClip && !previewLoaderIdle && currentDef.category !== 'persistent';
  const isNonIdleActive =
    !previewClip &&
    !previewLoaderIdle &&
    (uiSnap.currentAnimation !== 'idle' || uiSnap.hasActiveTransition);

  const isFloatModeActive =
    !previewClip &&
    !previewLoaderIdle &&
    (isFloatAnimation(uiSnap.currentAnimation) ||
      (uiSnap.pendingPersistent !== null && isFloatAnimation(uiSnap.pendingPersistent)) ||
      (currentDef.category !== 'persistent' && isFloatAnimation(uiSnap.previousPersistent)));

  const statusText = previewLoaderIdle
    ? 'Idle (Loader Cat)'
    : previewClip
      ? previewClip.name
      : uiSnap.statusLabel;

  return (
    <section
      aria-label="Interactive mascot stage"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Row 1: Live Status + Persistent State Controls + Playback Controls */}
      <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0">
          <span className="font-semibold text-slate-900" data-testid="mascot-status-text">
            {statusText}
          </span>
          {isActionOrReactionActive && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-blue-700 font-medium" data-testid="mascot-return-readout">
                returns to {MASCOT_ANIMATIONS[uiSnap.previousPersistent].label}
              </span>
            </>
          )}
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span
            ref={frameReadoutRef}
            className="font-mono tabular-nums text-slate-500"
            data-testid="mascot-frame-readout"
          >
            25 fps · {uiSnap.facing === 'right' ? 'Right' : 'Left'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(previewClip || previewLoaderIdle) && (
            <button
              type="button"
              onClick={onExitClipPreview}
              data-testid="mascot-exit-preview-btn"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Live Stage
            </button>
          )}

          {/* Persistent Modes */}
          {PERSISTENT_MODES.map((mode) => {
            const active =
              !previewClip &&
              !previewLoaderIdle &&
              (mode.id === 'float'
                ? isFloatModeActive
                : uiSnap.currentAnimation === mode.id || uiSnap.pendingPersistent === mode.id);
            return (
              <button
                key={mode.id}
                type="button"
                onPointerEnter={() => warmPrefetchForCommand(mode.id)}
                onClick={() => handleSetPersistent(mode.id)}
                aria-pressed={active}
                data-testid={mode.testId}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {mode.id === 'walk' && <Footprints className="w-3.5 h-3.5" />}
                {mode.id === 'run' && <Zap className="w-3.5 h-3.5" />}
                {mode.label}
              </button>
            );
          })}

          {isNonIdleActive && (
            <button
              type="button"
              onClick={() => handleSetPersistent('idle')}
              data-testid="mascot-stop-btn"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Idle
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause mascot playback' : 'Play mascot playback'}
            data-testid="mascot-pause-toggle"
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
              aria-pressed={uiSnap.facing === 'left'}
              data-testid="stage-facing-left"
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                uiSnap.facing === 'left'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Left
            </button>
            <button
              type="button"
              onClick={() => handleSetFacing('right')}
              aria-pressed={uiSnap.facing === 'right'}
              data-testid="stage-facing-right"
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                uiSnap.facing === 'right'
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

      {/* Row 2: One-Shot Temporary Actions, Reactions, VFX Toggle, Action Queue, & Transitions Speed */}
      <div className="px-4 sm:px-5 py-2 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mr-0.5">
            Actions
          </span>
          {QUICK_ACTIONS.map((act) => {
            const isActive =
              !previewClip && !previewLoaderIdle && uiSnap.currentAnimation === act.id;
            return (
              <button
                key={act.id}
                type="button"
                onPointerEnter={() => warmPrefetchForCommand(act.id)}
                onClick={(e) => handleTriggerAction(act.id, e.shiftKey ? true : undefined)}
                aria-pressed={isActive}
                data-testid={act.testId}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : act.category === 'reaction'
                      ? 'bg-amber-50/70 text-amber-900 border-amber-200/80 hover:bg-amber-100/70'
                      : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100'
                }`}
              >
                {act.id === 'jump' && <ArrowUpRight className="w-3 h-3" />}
                {act.category === 'reaction' && <Sparkles className="w-3 h-3" />}
                {act.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => catSfxEngine.toggle()}
            aria-pressed={sfxEnabled}
            data-testid="mascot-sfx-toggle"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              sfxEnabled
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-500 border-slate-200 hover:text-slate-900'
            }`}
          >
            {sfxEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
            SFX {sfxEnabled ? 'On' : 'Off'}
          </button>

          <div
            className="inline-flex items-center gap-1"
            role="group"
            aria-label="Audio-only meow sound triggers"
          >
            <button
              type="button"
              onClick={() => {
                catSfxEngine.play('meow-soft');
                void catSfxEngine.prefetchGeminiSfx('meow-soft');
              }}
              aria-label="Play normal soft meow SFX (audio only)"
              data-testid="mascot-sfx-meow-soft"
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="w-3 h-3 text-slate-500" />
              Meow
            </button>
            <button
              type="button"
              onClick={() => {
                catSfxEngine.play('meow-roll');
                void catSfxEngine.prefetchGeminiSfx('meow-roll');
              }}
              aria-label="Play expressive rolled meowrgh SFX (audio only)"
              data-testid="mascot-sfx-meow-roll"
              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Volume2 className="w-3 h-3 text-slate-500" />
              Meowrgh
            </button>
          </div>

          <button
            type="button"
            onClick={() => setVfxEnabled((v) => !v)}
            aria-pressed={vfxEnabled}
            data-testid="mascot-vfx-toggle"
            className={`px-2 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              vfxEnabled
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-500 border-slate-200 hover:text-slate-900'
            }`}
          >
            VFX {vfxEnabled ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => setQueueMode((q) => !q)}
            aria-pressed={queueMode}
            data-testid="mascot-queue-toggle"
            className={`px-2 py-1 text-[10px] font-semibold uppercase tracking-wide rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              queueMode
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-500 border-slate-200 hover:text-slate-900'
            }`}
          >
            Queue {queueMode ? 'On' : 'Off'}
          </button>

          {uiSnap.actionQueue.length > 0 && (
            <div
              className="inline-flex items-center gap-1.5 text-[11px] text-slate-600"
              data-testid="mascot-queue-readout"
            >
              <span className="font-mono tabular-nums text-blue-700 font-medium">
                Next: {uiSnap.actionQueue.map((a) => MASCOT_ANIMATIONS[a].label).join(' → ')}
              </span>
              <button
                type="button"
                onClick={() => applyControllerUpdate((prev) => controllerClearQueue(prev))}
                className="text-slate-400 hover:text-slate-700 underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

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
      </div>

      {/* Contextual Row 2B: Floating Sub-States (Idle Front, Floating Walk, Elastic Leap, Floating Stretch) */}
      {isFloatModeActive && (
        <div
          className="px-4 sm:px-5 py-2 border-b border-indigo-100 bg-indigo-50/50 flex flex-wrap items-center justify-between gap-2 text-[11px]"
          data-testid="mascot-floating-substates-bar"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-500 mr-0.5">
              Float States
            </span>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-front')}
              onClick={() => handleSetPersistent('float-front')}
              aria-pressed={
                uiSnap.currentAnimation === 'float-front' ||
                uiSnap.pendingPersistent === 'float-front' ||
                (uiSnap.currentAnimation === 'float' && uiSnap.activeClipId === 'cat-floating')
              }
              data-testid="mascot-float-idle-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-front' || uiSnap.pendingPersistent === 'float-front'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Idle (Front)
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-walk-front')}
              onClick={() => handleSetPersistent('float-walk-front')}
              aria-pressed={
                uiSnap.currentAnimation === 'float-walk-front' ||
                uiSnap.pendingPersistent === 'float-walk-front' ||
                uiSnap.activeClipId === 'cat-walk-front-small'
              }
              data-testid="mascot-float-walk-front-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-walk-front' ||
                uiSnap.pendingPersistent === 'float-walk-front'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Front Walk
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float')}
              onClick={() => handleSetPersistent('float')}
              aria-pressed={
                (uiSnap.currentAnimation === 'float' && uiSnap.activeClipId === 'cat-floating-loop') ||
                uiSnap.pendingPersistent === 'float'
              }
              data-testid="mascot-float-walk-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                (uiSnap.currentAnimation === 'float' && uiSnap.activeClipId !== 'cat-floating-and-curve') ||
                uiSnap.pendingPersistent === 'float'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Float Walk
            </button>
            <button
              type="button"
              onClick={() => handleTriggerAction('float-leap', false)}
              aria-pressed={
                uiSnap.currentAnimation === 'float-leap' ||
                uiSnap.activeClipId === 'cat-floating-and-curve'
              }
              data-testid="mascot-float-leap-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-leap' ||
                uiSnap.activeClipId === 'cat-floating-and-curve'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Elastic Leap
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-stretch')}
              onClick={() => handleTriggerAction('float-stretch', false)}
              aria-pressed={
                uiSnap.currentAnimation === 'float-stretch' ||
                uiSnap.activeClipId === 'cat-floating-c-stretch'
              }
              data-testid="mascot-float-stretch-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-stretch' ||
                uiSnap.activeClipId === 'cat-floating-c-stretch'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Float Stretch
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-front-stretch')}
              onClick={() => handleTriggerAction('float-front-stretch', false)}
              aria-pressed={
                uiSnap.currentAnimation === 'float-front-stretch' ||
                uiSnap.activeClipId === 'cat-floating-front-stretch'
              }
              data-testid="mascot-float-front-stretch-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-front-stretch' ||
                uiSnap.activeClipId === 'cat-floating-front-stretch'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Stretch (Front)
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-front-play')}
              onClick={() => handleTriggerAction('float-front-play', false)}
              aria-pressed={
                uiSnap.currentAnimation === 'float-front-play' ||
                uiSnap.activeClipId === 'cat-floating-front-play'
              }
              data-testid="mascot-float-front-play-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-front-play' ||
                uiSnap.activeClipId === 'cat-floating-front-play'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Float Play (Front)
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-twirl')}
              onClick={() => handleTriggerAction('float-twirl', false)}
              aria-pressed={
                uiSnap.currentAnimation === 'float-twirl' ||
                uiSnap.activeClipId === 'cat-floating-twirl'
              }
              data-testid="mascot-float-twirl-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-twirl' ||
                uiSnap.activeClipId === 'cat-floating-twirl'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Float Twirl
            </button>
            <button
              type="button"
              onPointerEnter={() => warmPrefetchForCommand('float-pointing')}
              onClick={() => handleSetPersistent('float-pointing')}
              aria-pressed={
                uiSnap.currentAnimation === 'float-pointing' ||
                uiSnap.activeClipId === 'cat-floating-pointing'
              }
              data-testid="mascot-float-point-btn"
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                uiSnap.currentAnimation === 'float-pointing' ||
                uiSnap.activeClipId === 'cat-floating-pointing'
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-slate-700 border-indigo-200/80 hover:bg-indigo-50'
              }`}
            >
              Float Point
            </button>
          </div>
          <span className="text-[11px] text-indigo-700/80">
            Click anywhere in the sky to leap elastically
          </span>
        </div>
      )}

      {/* Interactive Sky & Floor 60fps HiDPI Canvas Stage */}
      <div
        ref={stageRef}
        onClick={handleStageClick}
        data-testid="mascot-webpage-stage"
        data-facing={uiSnap.facing}
        data-phase={
          previewClip
            ? `preview-${previewClip.id}`
            : previewLoaderIdle
              ? 'preview-idle'
              : uiSnap.currentAnimation
        }
        data-clip-id={previewClip ? previewClip.id : uiSnap.activeClipId}
        className="relative h-[296px] sm:h-[344px] bg-gradient-to-b from-white via-[#F9FAFC] to-[#F1F5F9] overflow-hidden cursor-crosshair select-none"
      >
        <canvas
          ref={canvasRef}
          data-testid="mascot-stage-canvas"
          className="absolute inset-0 w-full h-full pointer-events-none block"
        />

        {/* Procedural Idle Loader Cat (exact 1:1 floor alignment & unified Eyeless Cat palette) */}
        <div
          ref={idleOverlayRef}
          className="absolute bottom-0 left-0 pointer-events-none will-change-transform flex items-end justify-center overflow-visible"
          style={{ transformOrigin: '50% 95.3%' }}
        >
          {loaderCatScene?.rigged && (
            <Illustration
              scene={loaderCatScene.rigged.scene}
              rig={loaderCatScene.rigged.rig}
              mode={isPlaying ? 'play' : 'pause'}
              accentColor={null}
              colorOverrides={idleColorOverrides}
              viewBox={IDLE_LOADER_VIEWBOX}
              className="w-full h-full overflow-visible"
            />
          )}
        </div>

        {/* Accessible Interactive Hit Target over the Mascot */}
        <button
          ref={hitTargetRef}
          type="button"
          onClick={handleMascotClick}
          aria-label={`Interact with cat mascot (${statusText})`}
          data-testid="mascot-live-actor"
          className="absolute bottom-0 left-0 p-0 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg will-change-transform"
        />
      </div>
    </section>
  );
});
