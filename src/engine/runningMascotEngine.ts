/**
 * Pure Deterministic Baked Locomotion State Machine & Code Exporter
 *
 * Orchestrates seamless chained playback across Idle, Walking, Running, and Jumping
 * in both Right and Left directions:
 *   Idle (Loader Cat) <-> Idle to Walking (30f) -> Walking Loop (12f) -> Walking to Idle (30f) -> Idle
 *   Walking <-> Walking to Running (30f) -> Running Loop (30f) -> Running to Walking (30f) -> Walking
 *   Idle (Loader Cat) <-> Idle to Running (30f) -> Running Loop (30f) -> Running to Idle (30f) -> Idle
 *   Idle / Walk / Run -> Idle to Jumping (30f) -> Jumping Arc (30f) -> Landing (30f) -> Idle
 */

import type {
  BakedAnimationClip,
  BakedAnimationSet,
  BakedClipPalette,
  BakedVectorFrame,
} from './animationSetBaker';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  deriveInkFromCoatHex,
  deriveShadeFromCoatHex,
} from './animationSetBaker';
import { MATCHED_IDLE_LOADER_VIEWBOX } from './loaderCatFrame0';
import type { LocomotionAnimationSet } from '../data/mascotSets/runningSet';

export type RunningPhase =
  | 'idle'
  | 'idle-to-walking'
  | 'walking'
  | 'walking-to-idle'
  | 'walking-to-running'
  | 'running'
  | 'running-to-walking'
  | 'idle-to-running'
  | 'running-to-idle'
  | 'idle-to-jumping'
  | 'jumping'
  | 'landing';

export type LocomotionGait = 'walking' | 'running';

export interface ClipPlaybackTuning {
  /** 1-based frame numbers (`frame.n`) disabled non-destructively (SVG data stays intact!) */
  disabledFrames: number[];
  /** Per-clip playback speed multiplier (default 1.0) */
  speedMultiplier: number;
  /** Optional curated base FPS override for snappier transitions */
  baseFps?: number;
}

export interface RunningMascotState {
  phase: RunningPhase;
  /** 0-based frame index within the currently active baked clip */
  frameIndex: number;
  /** Fractional frame accumulator for exact fps playback at arbitrary dt */
  frameAccum: number;
  /** Horizontal floor position along webpage stage (8..92%) */
  xPct: number;
  /** Optional target floor coordinate (8..92%) when moving to a clicked point */
  targetXPct: number | null;
  /** Current horizontal facing direction */
  facing: 'right' | 'left';
  /** Queued stop flag: finish active transition gracefully into idle */
  stopRequested: boolean;
  /** Queued gait flag: resume/shift into walking or running once current transition finishes */
  desiredGait: LocomotionGait | null;
  /** Legacy alias kept in sync for callers inspecting queued run */
  runRequested: boolean;
  /** Auto-demo cycle timer (ms) when autonomous patrol is enabled */
  idleHoldMs: number;
  /** Smoothed signed horizontal velocity in px/s (+ right, - left) for jerk-free phase & direction morphing */
  velocityPx: number;
  /** Human-readable status summary for stage header */
  statusLabel: string;
}

export interface StepRunningOptions {
  /** Global playback speed multiplier (default 1.0) */
  speedMultiplier?: number;
  /** Extra speed multiplier applied specifically to transition phases (Idle->Walk/Run/Jump, gait shifts, Landing) */
  transitionSpeedMultiplier?: number;
  /** Stage width in CSS px for physically consistent horizontal movement */
  stageWidthPx: number;
  /** When true, cat autonomously walks/runs/jumps to new spots, rests, and repeats */
  autoDemo?: boolean;
  /** Optional deterministic RNG for tests */
  rng?: () => number;
}

/**
 * Unified 16:10 framing for Idle (Loader Cat) in its native 280x200 Lottie space.
 * Uses exact 1:1 native scale (`240x150`) centered on the sitting cat's body midpoint
 * (`native x = 146 -> 120` in 240x150) and aligns its paws (`y = 142.9`) and ears (`y = 33.7`)
 * 1:1 with the 240x150 baked sitting frames in both Left and Right directions.
 */
export const IDLE_LOADER_VIEWBOX = MATCHED_IDLE_LOADER_VIEWBOX;

/**
 * Exact native palette of Idle (Loader Cat) extracted from Loader_cat_f29c67a5.json.
 * Used as the start/end palette anchor during liquid color morphs into/out of Idle.
 */
export const IDLE_LOADER_PALETTE: BakedClipPalette = {
  ink: '#212432',
  coat: '#333A4E',
  belly: '#D9DEED',
  ear: '#817688',
  shadow: '#9999C2',
};

const PHASE_LABELS: Record<RunningPhase, string> = {
  idle: 'Idle (Loader Cat)',
  'idle-to-walking': 'Idle to Walking',
  walking: 'Walking',
  'walking-to-idle': 'Walking to Idle',
  'walking-to-running': 'Walking to Running',
  running: 'Running',
  'running-to-walking': 'Running to Walking',
  'idle-to-running': 'Idle to Running',
  'running-to-idle': 'Running to Idle',
  'idle-to-jumping': 'Idle to Jumping',
  jumping: 'Jumping',
  landing: 'Landing',
};

export function getPhaseLabel(phase: RunningPhase): string {
  return PHASE_LABELS[phase];
}

const TRANSITION_PHASE_SET: ReadonlySet<RunningPhase> = new Set<RunningPhase>([
  'idle-to-walking',
  'idle-to-running',
  'idle-to-jumping',
  'walking-to-running',
  'running-to-walking',
  'walking-to-idle',
  'running-to-idle',
  'landing',
]);

export function isTransitionPhase(phase: RunningPhase): boolean {
  return TRANSITION_PHASE_SET.has(phase);
}

/**
 * Curated non-destructive transition defaults:
 * Disables redundant sit-hold & alternating dense in-between frames on 30f transitions
 * (keeping all 30 SVGs intact in source JSON!) while raising base FPS so Idle -> Walk/Run/Jump
 * feel crisp, snappy (~410–530ms instead of 1.25–1.36s), and silky-smooth.
 */
const EVEN_INTERIOR_30F = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28];

export const DEFAULT_CLIP_TUNING: Readonly<Record<string, ClipPlaybackTuning>> = {
  'cat-idle-to-walking': {
    disabledFrames: [...EVEN_INTERIOR_30F],
    speedMultiplier: 1,
    baseFps: 30,
  },
  'cat-idle-to-running': {
    disabledFrames: [...EVEN_INTERIOR_30F, 29],
    speedMultiplier: 1,
    baseFps: 34,
  },
  'cat-idle-to-jumping': {
    // Trim redundant early sit-crouch hold while keeping ALL takeoff push-off frames (23..30) 100% intact!
    disabledFrames: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22],
    speedMultiplier: 1,
    baseFps: 40,
  },
  'cat-walking-to-running': {
    disabledFrames: [...EVEN_INTERIOR_30F],
    speedMultiplier: 1,
    baseFps: 32,
  },
  'cat-running-to-walking': {
    disabledFrames: [...EVEN_INTERIOR_30F],
    speedMultiplier: 1,
    baseFps: 30,
  },
  'cat-walking-to-idle': {
    disabledFrames: [20, 22, 24, 26, 28],
    speedMultiplier: 1,
    baseFps: 30,
  },
  'cat-running-to-idle': {
    disabledFrames: [22, 24, 26, 28],
    speedMultiplier: 1,
    baseFps: 32,
  },
  'cat-landing': {
    disabledFrames: [22, 24, 26, 28],
    speedMultiplier: 1,
    baseFps: 28,
  },
};

export function createDefaultClipTuningMap(): Record<string, ClipPlaybackTuning> {
  const out: Record<string, ClipPlaybackTuning> = {};
  for (const [clipId, cfg] of Object.entries(DEFAULT_CLIP_TUNING)) {
    out[clipId] = {
      disabledFrames: [...cfg.disabledFrames],
      speedMultiplier: cfg.speedMultiplier,
      baseFps: cfg.baseFps,
    };
  }
  return out;
}

/**
 * Returns the enabled subset of frames for a clip without mutating or deleting source frames.
 * Always keeps at least 1 frame so playback can never stall on an empty clip.
 */
export function getEnabledFrames(
  clip: BakedAnimationClip,
  disabledFrames?: readonly number[],
): BakedVectorFrame[] {
  if (!disabledFrames || disabledFrames.length === 0) return clip.frames;
  const disabledSet = new Set(disabledFrames);
  const filtered = clip.frames.filter((f) => !disabledSet.has(f.n));
  return filtered.length > 0 ? filtered : clip.frames.slice(0, 1);
}

/**
 * Returns a lightweight playback-ready view of a clip with disabled frames skipped and
 * curated/user speed applied, leaving the original source clip & SVG frames untouched.
 */
export function applyClipTuningToClip(
  clip: BakedAnimationClip,
  tuning?: ClipPlaybackTuning,
): BakedAnimationClip {
  if (!tuning) return clip;
  const enabledFrames = getEnabledFrames(clip, tuning.disabledFrames);
  const baseFps = tuning.baseFps ?? clip.fps;
  const effectiveFps = Math.max(4, Math.min(96, Math.round(baseFps * Math.max(0.25, Math.min(4, tuning.speedMultiplier)))));
  const loopRange: [number, number] | undefined = clip.loopRange
    ? [
        Math.min(clip.loopRange[0], Math.max(0, enabledFrames.length - 1)),
        Math.min(clip.loopRange[1], Math.max(0, enabledFrames.length - 1)),
      ]
    : undefined;
  return {
    ...clip,
    fps: effectiveFps,
    frames: enabledFrames,
    loopRange,
  };
}

/**
 * Applies a per-clip tuning map across an entire LocomotionAnimationSet without mutating source clips.
 */
export function applyClipTuningToSet(
  set: LocomotionAnimationSet,
  tuningMap: Record<string, ClipPlaybackTuning>,
): LocomotionAnimationSet {
  const tune = (c?: BakedAnimationClip): BakedAnimationClip | undefined =>
    c ? applyClipTuningToClip(c, tuningMap[c.id]) : undefined;
  return {
    ...set,
    transitionIn: tune(set.transitionIn),
    loop: applyClipTuningToClip(set.loop, tuningMap[set.loop.id]),
    transitionOut: tune(set.transitionOut),
    idleToWalking: tune(set.idleToWalking),
    walkingLoop: tune(set.walkingLoop),
    walkingToIdle: tune(set.walkingToIdle),
    walkingToRunning: tune(set.walkingToRunning),
    runningToWalking: tune(set.runningToWalking),
    idleToJumping: tune(set.idleToJumping),
    jumpingLoop: tune(set.jumpingLoop),
    landing: tune(set.landing),
  };
}

/**
 * Maps an active-frame `(frameIndex, frameAccum)` back to the canonical 0-based source pose timeline
 * (`frame.n - 1`) so velocity curves, jump takeoff, parabolic height, and landing cushion remain
 * 100% pose-accurate even when redundant intermediate frames are disabled.
 */
export function computeCanonicalExactFrame(
  frames: readonly BakedVectorFrame[],
  frameIndex: number,
  frameAccum: number,
): number {
  if (frames.length === 0) return 0;
  const safeIdx = Math.max(0, Math.min(frames.length - 1, frameIndex));
  const f0 = frames[safeIdx];
  const f1 = frames[Math.min(frames.length - 1, safeIdx + 1)];
  const n0 = Math.max(0, (f0?.n ?? safeIdx + 1) - 1);
  const n1 = Math.max(n0, (f1?.n ?? n0 + 1) - 1);
  const stepSpan = Math.max(1, n1 - n0);
  return n0 + stepSpan * Math.max(0, Math.min(1, frameAccum));
}

export function createInitialRunningMascotState(): RunningMascotState {
  return {
    phase: 'idle',
    frameIndex: 0,
    frameAccum: 0,
    xPct: 26,
    targetXPct: null,
    facing: 'right',
    stopRequested: false,
    desiredGait: null,
    runRequested: false,
    idleHoldMs: 1800,
    velocityPx: 0,
    statusLabel: PHASE_LABELS.idle,
  };
}

/**
 * Resolves the active baked clip for the current locomotion phase.
 */
export function getActiveClipForPhase(
  phase: RunningPhase,
  set: LocomotionAnimationSet,
): BakedAnimationClip | null {
  switch (phase) {
    case 'idle':
      return null;
    case 'idle-to-walking':
      return set.idleToWalking ?? set.walkingLoop ?? set.loop;
    case 'walking':
      return set.walkingLoop ?? set.loop;
    case 'walking-to-idle':
      return set.walkingToIdle ?? set.transitionOut ?? set.loop;
    case 'walking-to-running':
      return set.walkingToRunning ?? set.transitionIn ?? set.loop;
    case 'running':
      return set.loop;
    case 'running-to-walking':
      return set.runningToWalking ?? set.walkingLoop ?? set.loop;
    case 'idle-to-running':
      return set.transitionIn ?? set.loop;
    case 'running-to-idle':
      return set.transitionOut ?? set.loop;
    case 'idle-to-jumping':
      return set.idleToJumping ?? set.jumpingLoop ?? set.loop;
    case 'jumping':
      return set.jumpingLoop ?? set.loop;
    case 'landing':
      return set.landing ?? set.transitionOut ?? set.loop;
  }
}

/**
 * Commands the mascot to begin walking (or shift down smoothly from Running -> Walking).
 */
export function commandStartWalk(
  state: RunningMascotState,
  targetXPct?: number | null,
): RunningMascotState {
  const clampedTarget =
    typeof targetXPct === 'number' ? Math.max(10, Math.min(90, targetXPct)) : null;

  if (
    state.phase === 'idle' &&
    clampedTarget !== null &&
    Math.abs(clampedTarget - state.xPct) < 4
  ) {
    return state;
  }

  const nextFacing =
    clampedTarget !== null
      ? clampedTarget >= state.xPct
        ? 'right'
        : 'left'
      : state.facing;

  if (state.phase === 'idle') {
    return {
      ...state,
      phase: 'idle-to-walking',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'walking',
      runRequested: false,
      statusLabel: PHASE_LABELS['idle-to-walking'],
    };
  }

  if (state.phase === 'running') {
    return {
      ...state,
      phase: 'running-to-walking',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'walking',
      runRequested: false,
      statusLabel: PHASE_LABELS['running-to-walking'],
    };
  }

  if (state.phase === 'walking-to-idle') {
    if (state.frameIndex <= 10) {
      return {
        ...state,
        phase: 'walking',
        frameIndex: 0,
        frameAccum: 0,
        targetXPct: clampedTarget,
        facing: nextFacing,
        stopRequested: false,
        desiredGait: 'walking',
        runRequested: false,
        statusLabel: PHASE_LABELS.walking,
      };
    }
    return {
      ...state,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'walking',
      runRequested: false,
    };
  }

  if (state.phase === 'running-to-idle') {
    if (state.frameIndex <= 8) {
      return {
        ...state,
        phase: 'running-to-walking',
        frameIndex: 0,
        frameAccum: 0,
        targetXPct: clampedTarget,
        facing: nextFacing,
        stopRequested: false,
        desiredGait: 'walking',
        runRequested: false,
        statusLabel: PHASE_LABELS['running-to-walking'],
      };
    }
    return {
      ...state,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'walking',
      runRequested: false,
    };
  }

  return {
    ...state,
    targetXPct: clampedTarget,
    facing: nextFacing,
    stopRequested: false,
    desiredGait: 'walking',
    runRequested: false,
    statusLabel: PHASE_LABELS[state.phase],
  };
}

/**
 * Commands the mascot to begin running (or accelerate smoothly from Walking -> Running).
 */
export function commandStartRun(
  state: RunningMascotState,
  targetXPct?: number | null,
): RunningMascotState {
  const clampedTarget =
    typeof targetXPct === 'number' ? Math.max(10, Math.min(90, targetXPct)) : null;

  if (
    state.phase === 'idle' &&
    clampedTarget !== null &&
    Math.abs(clampedTarget - state.xPct) < 4
  ) {
    return state;
  }

  const nextFacing =
    clampedTarget !== null
      ? clampedTarget >= state.xPct
        ? 'right'
        : 'left'
      : state.facing;

  if (state.phase === 'idle') {
    return {
      ...state,
      phase: 'idle-to-running',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'running',
      runRequested: false,
      statusLabel: PHASE_LABELS['idle-to-running'],
    };
  }

  if (state.phase === 'walking') {
    return {
      ...state,
      phase: 'walking-to-running',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'running',
      runRequested: false,
      statusLabel: PHASE_LABELS['walking-to-running'],
    };
  }

  if (state.phase === 'running-to-idle') {
    if (state.frameIndex <= 8) {
      return {
        ...state,
        phase: 'running',
        frameIndex: 0,
        frameAccum: 0,
        targetXPct: clampedTarget,
        facing: nextFacing,
        stopRequested: false,
        desiredGait: 'running',
        runRequested: false,
        statusLabel: PHASE_LABELS.running,
      };
    }
    return {
      ...state,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'running',
      runRequested: true,
    };
  }

  if (state.phase === 'walking-to-idle') {
    if (state.frameIndex <= 10) {
      return {
        ...state,
        phase: 'walking-to-running',
        frameIndex: 0,
        frameAccum: 0,
        targetXPct: clampedTarget,
        facing: nextFacing,
        stopRequested: false,
        desiredGait: 'running',
        runRequested: false,
        statusLabel: PHASE_LABELS['walking-to-running'],
      };
    }
    return {
      ...state,
      targetXPct: clampedTarget,
      facing: nextFacing,
      stopRequested: false,
      desiredGait: 'running',
      runRequested: true,
    };
  }

  return {
    ...state,
    targetXPct: clampedTarget,
    facing: nextFacing,
    stopRequested: false,
    desiredGait: 'running',
    runRequested: false,
    statusLabel: PHASE_LABELS[state.phase],
  };
}

/**
 * Commands the mascot to execute a full jump arc (Idle/Crouch -> Takeoff -> Airborne Jump -> Landing -> Idle),
 * or launch directly into the airborne jump arc when already moving in Walk/Run.
 */
export function commandStartJump(
  state: RunningMascotState,
  targetXPct?: number | null,
): RunningMascotState {
  const clampedTarget =
    typeof targetXPct === 'number' ? Math.max(10, Math.min(90, targetXPct)) : null;

  let nextFacing: 'right' | 'left' =
    clampedTarget !== null
      ? clampedTarget >= state.xPct
        ? 'right'
        : 'left'
      : state.facing;

  // If parked without enough runway in front, flip inward so the long leap crosses open stage
  if (clampedTarget === null) {
    if (nextFacing === 'right' && state.xPct >= 66) nextFacing = 'left';
    else if (nextFacing === 'left' && state.xPct <= 34) nextFacing = 'right';
  }

  if (state.phase === 'idle-to-jumping' || state.phase === 'jumping') {
    return {
      ...state,
      facing: nextFacing,
      stopRequested: false,
    };
  }

  // Mid-stride jump starts smoothly at the takeoff lunge (frame 22 of idle-to-jumping)
  // so the cat springs upward off the floor seamlessly instead of popping into mid-air
  const isMidStride =
    state.phase === 'walking' ||
    state.phase === 'running' ||
    state.phase === 'idle-to-walking' ||
    state.phase === 'walking-to-running' ||
    state.phase === 'running-to-walking' ||
    state.phase === 'idle-to-running';

  return {
    ...state,
    phase: 'idle-to-jumping',
    frameIndex: isMidStride ? 22 : 0,
    frameAccum: 0,
    targetXPct: clampedTarget,
    facing: nextFacing,
    stopRequested: false,
    desiredGait: null,
    runRequested: false,
    statusLabel: PHASE_LABELS['idle-to-jumping'],
  };
}

/**
 * Commands the mascot to brake cleanly into Idle (via Walking to Idle, Running to Idle, or Landing).
 */
export function commandStopToIdle(state: RunningMascotState): RunningMascotState {
  if (state.phase === 'idle') return state;
  if (
    state.phase === 'running-to-idle' ||
    state.phase === 'walking-to-idle' ||
    state.phase === 'landing'
  ) {
    return {
      ...state,
      stopRequested: true,
      desiredGait: null,
      runRequested: false,
      targetXPct: null,
    };
  }
  if (state.phase === 'walking') {
    return {
      ...state,
      phase: 'walking-to-idle',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: null,
      stopRequested: false,
      desiredGait: null,
      runRequested: false,
      statusLabel: PHASE_LABELS['walking-to-idle'],
    };
  }
  if (state.phase === 'running') {
    return {
      ...state,
      phase: 'running-to-idle',
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: null,
      stopRequested: false,
      desiredGait: null,
      runRequested: false,
      statusLabel: PHASE_LABELS['running-to-idle'],
    };
  }
  // Currently inside a launch, jump arc, or gait-shift transition: finish cleanly then settle into idle
  return {
    ...state,
    targetXPct: null,
    stopRequested: true,
    desiredGait: null,
    runRequested: false,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(v: number): number {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

/**
 * Smooth frame-rate timing curve per phase so crouch holds never drag, takeoff accelerates
 * organically into flight, apex has graceful hang-time, and descent accelerates smoothly into landing.
 */
export function getPhasePlaybackRateMultiplier(phase: RunningPhase, exactFrame: number): number {
  if (phase === 'idle-to-jumping') {
    // Frames 05..14 are nearly stationary deep crouch hold -> breeze smoothly through them (up to 1.38x),
    // then settle cleanly into matched 1.06x takeoff velocity into jumping!
    const crouchBell = Math.exp(-Math.pow((exactFrame - 9.5) / 4.2, 2));
    const launchRamp = smoothstep01((exactFrame - 22) / 8);
    return 1.02 + crouchBell * 0.36 + launchRamp * 0.05;
  }
  if (phase === 'jumping') {
    // Organic gravity arc pacing: brisk launch (1.06x) -> graceful apex hang-time (0.84x) -> brisk descent (1.05x)
    const u = clamp01(exactFrame / 28);
    const apexHang = Math.sin(Math.PI * u);
    return 1.06 - 0.22 * Math.pow(apexHang, 1.35);
  }
  if (phase === 'landing') {
    // Crisp impact absorb (1.06x) -> soft cushion -> brisk stand-to-sit recovery (1.12x)
    const u = clamp01(exactFrame / 30);
    if (u < 0.35) return 1.06 - 0.08 * smoothstep01(u / 0.35);
    return 0.98 + 0.14 * smoothstep01((u - 0.35) / 0.65);
  }
  return 1;
}

/**
 * Smooth C1-continuous normalized velocity envelope inside each locomotion clip so paws plant
 * without foot-skate and jump horizontal velocity flows seamlessly across
 * idle-to-jumping (0 -> 1.0) -> jumping (1.0 -> 0.72) -> landing (0.72 -> 0) with ZERO jolts.
 */
export function getTransitionVelocityFactor(phase: RunningPhase, exactFrame: number): number {
  switch (phase) {
    case 'idle':
      return 0;
    case 'walking':
    case 'running':
      return 1;
    case 'idle-to-walking':
      if (exactFrame < 9) return 0;
      return smoothstep01((exactFrame - 9) / 10);
    case 'walking-to-idle':
      if (exactFrame >= 13) return 0;
      return 1 - smoothstep01(exactFrame / 13);
    case 'walking-to-running':
      if (exactFrame < 9) return 0.38;
      return 0.38 + 0.62 * smoothstep01((exactFrame - 9) / 15);
    case 'running-to-walking':
      if (exactFrame >= 13) return 0.38;
      return 1 - 0.62 * smoothstep01(exactFrame / 13);
    case 'idle-to-running':
      if (exactFrame < 11) return 0;
      return smoothstep01((exactFrame - 11) / 14);
    case 'running-to-idle':
      if (exactFrame >= 15) return 0;
      return 1 - smoothstep01(exactFrame / 15);
    case 'idle-to-jumping': {
      // Frames 0..20 planted coiled crouch (0 px/s); 20..30 smooth C1 S-curve launch 0.0 -> 1.0
      if (exactFrame <= 20) return 0;
      const u = clamp01((exactFrame - 20) / 10);
      return 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.18));
    }
    case 'jumping': {
      // Starts at exact 1.0 (matching idle-to-jumping f=30!), glides across apex to exact 0.72 at f=28
      const u = clamp01(exactFrame / 28);
      return 1 - 0.28 * (0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, 1.15)));
    }
    case 'landing': {
      // Starts at exact 0.72 (matching jumping f=28!), cushions smoothly to 0.0 by f=11, planted 11..30
      if (exactFrame >= 11) return 0;
      const u = clamp01(exactFrame / 11);
      return 0.72 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * u), 1.25);
    }
  }
}

/**
 * Normalized vertical jump height factor (0 = grounded on floor, 1 = peak airborne apex)
 * following a SINGLE C1-continuous gravity parabola across takeoff -> airborne -> touchdown,
 * evaluated at continuous 60fps `exactFrame = frameIndex + frameAccum` for buttery-smooth lift.
 */
export function getJumpElevationFactor(
  phase: RunningPhase,
  exactFrame: number,
  totalFrames = 28,
): number {
  const takeoffFrames = 5; // idle-to-jumping frames 25..30 (after hind paws push off)
  const airFrames = Math.max(1, totalFrames);
  const touchFrames = 1.2; // landing frames 0..1.2 (front paws contact floor)
  const totalSpan = takeoffFrames + airFrames + touchFrames;

  let s = -1;
  if (phase === 'idle-to-jumping') {
    if (exactFrame <= 25) return 0;
    s = clamp01((exactFrame - 25) / totalSpan);
  } else if (phase === 'jumping') {
    s = clamp01((takeoffFrames + Math.max(0, exactFrame)) / totalSpan);
  } else if (phase === 'landing') {
    if (exactFrame >= touchFrames) return 0;
    s = clamp01((takeoffFrames + airFrames + Math.max(0, exactFrame)) / totalSpan);
  } else {
    return 0;
  }

  // True constant-gravity parabola 4*s*(1-s) with gentle 6% liftoff ease-in so takeoff never jerks
  const parabola = 4 * s * (1 - s);
  const liftoffEase = 0.35 + 0.65 * smoothstep01(s / 0.06);
  return clamp01(parabola * liftoffEase);
}

function getBaseSpeedPx(phase: RunningPhase, set: LocomotionAnimationSet): number {
  const walkSpeed = set.walkingLoop?.moveSpeedPx ?? 96;
  const runSpeed = set.loop.moveSpeedPx;
  if (phase === 'idle-to-walking' || phase === 'walking' || phase === 'walking-to-idle') {
    return walkSpeed;
  }
  // All three jump phases share one unified peak horizontal jump speed so velocity handoffs are 100% C1-continuous!
  if (phase === 'idle-to-jumping' || phase === 'jumping' || phase === 'landing') {
    return set.jumpingLoop?.moveSpeedPx ?? 435;
  }
  return runSpeed;
}

interface PoseSignature {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  legMinX: number;
  legMaxX: number;
  legCx: number;
  bellyCx: number;
}

const poseSigCache = new WeakMap<object, PoseSignature>();
const handoffFrameCache = new Map<string, number>();

function computePoseSignature(frame: BakedAnimationClip['frames'][number]): PoseSignature {
  const cached = poseSigCache.get(frame);
  if (cached) return cached;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let legMinX = Infinity;
  let legMaxX = -Infinity;
  let legSumX = 0;
  let legCount = 0;

  const nums = frame.ink.match(/-?\d+(\.\d+)?/g);
  if (nums) {
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = Number(nums[i]);
      const y = Number(nums[i + 1]);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (y >= 106) {
        if (x < legMinX) legMinX = x;
        if (x > legMaxX) legMaxX = x;
        legSumX += x;
        legCount++;
      }
    }
  }

  let bellyCx = 134;
  if (frame.belly) {
    const bNums = frame.belly.match(/-?\d+(\.\d+)?/g);
    if (bNums && bNums.length >= 2) {
      let bMin = Infinity;
      let bMax = -Infinity;
      for (let i = 0; i < bNums.length; i += 2) {
        const bx = Number(bNums[i]);
        if (bx < bMin) bMin = bx;
        if (bx > bMax) bMax = bx;
      }
      if (Number.isFinite(bMin) && Number.isFinite(bMax)) {
        bellyCx = (bMin + bMax) * 0.5;
      }
    }
  }

  const sig: PoseSignature = {
    minX: Number.isFinite(minX) ? minX : 20,
    maxX: Number.isFinite(maxX) ? maxX : 192,
    minY: Number.isFinite(minY) ? minY : 48,
    maxY: Number.isFinite(maxY) ? maxY : 138,
    legMinX: Number.isFinite(legMinX) ? legMinX : 72,
    legMaxX: Number.isFinite(legMaxX) ? legMaxX : 168,
    legCx: legCount > 0 ? legSumX / legCount : 120,
    bellyCx,
  };
  poseSigCache.set(frame, sig);
  return sig;
}

/**
 * Finds the frame index in `targetClip` whose silhouette and lower-leg stride stance
 * matches `sourceFrame` most closely so phase handoffs never teleport legs mid-stride.
 */
export function findBestMatchingFrameIndex(
  sourceClip: BakedAnimationClip | null | undefined,
  sourceFrameIdx: number,
  targetClip: BakedAnimationClip | null | undefined,
): number {
  if (!sourceClip || !targetClip || targetClip.frames.length <= 1) {
    return targetClip?.loopRange?.[0] ?? 0;
  }
  const safeSrcIdx = Math.max(0, Math.min(sourceClip.frames.length - 1, sourceFrameIdx));
  const cacheKey = `${sourceClip.id}:${safeSrcIdx}->${targetClip.id}`;
  const cached = handoffFrameCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const srcSig = computePoseSignature(sourceClip.frames[safeSrcIdx]);
  const [start, end] = targetClip.loopRange ?? [0, targetClip.frames.length - 1];
  let bestIdx = start;
  let bestScore = Infinity;

  for (let i = start; i <= end; i++) {
    const f = targetClip.frames[i];
    if (!f) continue;
    const tSig = computePoseSignature(f);
    const score =
      Math.abs(srcSig.legMinX - tSig.legMinX) * 1.45 +
      Math.abs(srcSig.legMaxX - tSig.legMaxX) * 1.45 +
      Math.abs(srcSig.legCx - tSig.legCx) * 1.3 +
      Math.abs(srcSig.minY - tSig.minY) * 0.9 +
      Math.abs(srcSig.maxY - tSig.maxY) * 0.8 +
      Math.abs(srcSig.bellyCx - tSig.bellyCx) * 0.7 +
      Math.abs(srcSig.maxX - tSig.maxX) * 0.5;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  handoffFrameCache.set(cacheKey, bestIdx);
  return bestIdx;
}

/**
 * Optimal liquidly fluffy morph duration (ms) between any two locomotion phases.
 */
export function getPhaseMorphDurationMs(fromPhase: RunningPhase, toPhase: RunningPhase): number {
  if (fromPhase === toPhase) return 0;
  if (fromPhase === 'idle' || toPhase === 'idle') return 220;
  if (
    (fromPhase === 'idle-to-jumping' && toPhase === 'jumping') ||
    (fromPhase === 'jumping' && toPhase === 'landing')
  ) {
    return 105;
  }
  return 150;
}

/**
 * Opaque-preserving dual-layer optical cross-morph weights:
 * The incoming frame sits underneath rising rapidly to 1.0 while the outgoing frame
 * melts smoothly on top (1 -> 0), keeping combined visual opacity >= 0.90 at midpoint
 * so transitions look like a solid, premium morph with zero semi-transparent ghosting dip.
 */
export function computeMorphBlendWeights(progress01: number): {
  outOpacity: number;
  inOpacity: number;
  ease: number;
} {
  const t = clamp01(progress01);
  const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
  const outOpacity = 1 - ease;
  const inOpacity = clamp01(0.42 + 0.58 * smoothstep01(t / 0.72));
  return { outOpacity, inOpacity, ease };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return [65, 72, 91];
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
}

/**
 * Perceptually smooth gamma-2.2 linear-light hex color interpolation so coat, ink,
 * tuxedo chest, and shadow transitions stay rich and luminous with zero muddy grey midpoints.
 */
export function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const u = clamp01(t);
  if (u <= 0) return hexA.toUpperCase();
  if (u >= 1) return hexB.toUpperCase();
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const blend = (a: number, b: number) => {
    const la = Math.pow(a / 255, 2.2);
    const lb = Math.pow(b / 255, 2.2);
    return Math.pow(la + (lb - la) * u, 1 / 2.2) * 255;
  };
  return `#${toHexByte(blend(r1, r2))}${toHexByte(blend(g1, g2))}${toHexByte(blend(b1, b2))}`;
}

/**
 * Resolves the effective 5-channel cat palette after applying an optional custom coat color.
 */
export function resolveEffectivePalette(
  basePalette: BakedClipPalette | undefined,
  coatColor: string | null | undefined,
): BakedClipPalette {
  const base = basePalette ?? DEFAULT_EYELESS_CAT_PALETTE;
  if (!coatColor) {
    return {
      ...base,
      shade: base.shade ?? deriveShadeFromCoatHex(base.coat),
    };
  }
  return {
    ...base,
    coat: coatColor,
    shade: deriveShadeFromCoatHex(coatColor),
    ink: deriveInkFromCoatHex(coatColor),
  };
}

/**
 * Smoothly interpolates all 5 cat palette channels (`ink`, `coat`, `belly`, `ear`, `shadow`).
 */
export function interpolateCatPalette(
  from: BakedClipPalette,
  to: BakedClipPalette,
  t: number,
): BakedClipPalette {
  const u = clamp01(t);
  return {
    ink: lerpHexColor(from.ink, to.ink, u),
    coat: lerpHexColor(from.coat, to.coat, u),
    belly: lerpHexColor(from.belly, to.belly, u),
    ear: lerpHexColor(from.ear, to.ear, u),
    shadow: lerpHexColor(from.shadow, to.shadow, u),
  };
}

/**
 * Maps an active interpolated cat palette onto Idle (Loader Cat)'s exact native SVG hex fills/strokes
 * so Idle seamlessly shares custom coat colors and liquidly morphs colors with every locomotion clip.
 */
export function buildLoaderCatColorOverrides(
  palette: BakedClipPalette,
  hideShadow = false,
): Record<string, string> {
  const midCoat = lerpHexColor(palette.coat, palette.ink, 0.36);
  const bellyShade = lerpHexColor(palette.belly, palette.shadow, 0.34);
  return {
    '#333a4e': palette.coat,
    '#282e3d': midCoat,
    '#212432': palette.ink,
    '#d9deed': palette.belly,
    '#bac1d8': bellyShade,
    '#9999c2': hideShadow ? 'transparent' : palette.shadow,
  };
}

export interface LiquidMorphParams {
  ease: number;
  colorT: number;
  /** 0 at endpoints, 1 at peak morph midpoint */
  fluffEnvelope: number;
  /** Strictly ONE cat is rendered at any instant: outgoing glides in, hands off cleanly at peak soft blur to incoming */
  activeStage: 'outgoing' | 'incoming';
  /** Continuous centroid bridge offset (-0.5..+0.5) so the single-cat handoff has zero jump */
  bridgeFactor: number;
  /** Nice small subtle directional Gaussian blur (px) */
  blurX: number;
  blurY: number;
  /** Gentle low-frequency fluid wave displacement scale (px) for authentic subtle liquid feel */
  liquidWavePx: number;
  /** Subtle chromatic richness sheen during color interpolation (1.0..1.10) */
  colorSaturation: number;
  /** Subtle plush liquid squash-and-stretch buoyancy anchored at paws */
  scaleX: number;
  scaleY: number;
  /** Subtle fluid momentum lean (deg) */
  skewDeg: number;
}

/**
 * Computes subtle single-cat liquid morph parameters:
 * - ALWAYS renders strictly 1 single cat (`activeStage: 'outgoing' | 'incoming'`) — NEVER 2 cats or double tails
 * - Gentle low-frequency liquid wave (`feDisplacementMap`, 1.8–3.0px) + nice small soft blur (`0.9–1.55px`)
 * - Zero harsh metaball alpha-threshold crushing (no dark mud or floating belly blobs)
 * - Continuous centroid `bridgeFactor` + gamma-2.2 `colorT` so pose and coat colors flow seamlessly
 * - Exact identity (`0` blur, `0` wave, `1.0` scale) at `progress = 0` and `progress = 1`
 */
export function computeLiquidMorphParams(
  progress01: number,
  options?: {
    isIdleTransition?: boolean;
    isAirborne?: boolean;
    isColorWave?: boolean;
    /** True when outgoing final frame is already the exact Frame 0 of Idle Loader Cat (smooth color-only handoff, zero blur/wobble) */
    isExactFrameHandoff?: boolean;
  },
): LiquidMorphParams {
  const t = clamp01(progress01);
  const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
  const colorT = smoothstep01(t);

  if (options?.isExactFrameHandoff) {
    return {
      ease,
      colorT,
      fluffEnvelope: 0,
      activeStage: 'incoming',
      bridgeFactor: 0,
      blurX: 0,
      blurY: 0,
      liquidWavePx: 0,
      colorSaturation: 1,
      scaleX: 1,
      scaleY: 1,
      skewDeg: 0,
    };
  }

  const bell = Math.sin(Math.PI * ease);
  const fluffEnvelope = bell <= 0.0005 ? 0 : Math.pow(bell, 0.92);

  const isIdle = Boolean(options?.isIdleTransition);
  const isAir = Boolean(options?.isAirborne);
  const isColorWave = Boolean(options?.isColorWave);

  const handoffT = 0.46;
  const activeStage: 'outgoing' | 'incoming' =
    isColorWave || t >= handoffT ? 'incoming' : 'outgoing';

  // Continuous centroid bridge: outgoing glides 0 -> +0.5; incoming begins at -0.5 and eases smoothly -> 0
  let bridgeFactor = 0;
  if (!isColorWave) {
    if (activeStage === 'outgoing') {
      const u = clamp01(t / handoffT);
      bridgeFactor = 0.5 * u * u;
    } else {
      const u = clamp01((t - handoffT) / (1 - handoffT));
      const inv = 1 - u;
      bridgeFactor = -0.5 * inv * inv * (3 - 2 * inv);
    }
  }

  // Subtle, tasteful small soft blur & gentle low-frequency liquid wave (never heavy or muddy)
  const peakBlurX = isColorWave ? 1.15 : isAir ? 1.1 : isIdle ? 1.55 : 1.4;
  const peakBlurY = isColorWave ? 1.15 : isAir ? 1.2 : isIdle ? 1.4 : 0.95;
  const peakWave = isColorWave ? 2.4 : isAir ? 1.85 : isIdle ? 2.95 : 2.35;
  const peakPuff = isColorWave ? 0.018 : isAir ? 0.016 : isIdle ? 0.028 : 0.02;
  const peakSkew = isColorWave ? 0 : isAir ? 1.3 : isIdle ? 1.6 : 1.8;

  const puff = peakPuff * bell;
  const skewSign = activeStage === 'outgoing' ? 1 : -0.65;

  return {
    ease,
    colorT,
    fluffEnvelope,
    activeStage,
    bridgeFactor: Number(bridgeFactor.toFixed(4)),
    blurX: Number((peakBlurX * fluffEnvelope).toFixed(2)),
    blurY: Number((peakBlurY * fluffEnvelope).toFixed(2)),
    liquidWavePx: Number((peakWave * fluffEnvelope).toFixed(2)),
    colorSaturation: Number((1 + (isColorWave ? 0.1 : 0.07) * fluffEnvelope).toFixed(3)),
    scaleX: Number((1 + puff).toFixed(4)),
    scaleY: Number((1 - puff * 0.85).toFixed(4)),
    skewDeg: Number((peakSkew * fluffEnvelope * skewSign).toFixed(2)),
  };
}

/**
 * Pure deterministic step function advancing the locomotion state machine by `dtMs`.
 */
export function stepRunningMascot(
  state: RunningMascotState,
  set: LocomotionAnimationSet,
  dtMs: number,
  options: StepRunningOptions,
): RunningMascotState {
  const safeDt = Math.max(0, Math.min(100, dtMs));
  const speedMul = Math.max(0.1, Math.min(4, options.speedMultiplier ?? 1));
  const transSpeedMul = Math.max(0.25, Math.min(4, options.transitionSpeedMultiplier ?? 1));
  const stageWidth = Math.max(260, options.stageWidthPx);
  const rand = options.rng ?? Math.random;

  // 1. IDLE (Loader Cat)
  if (state.phase === 'idle') {
    const settledState = state.velocityPx !== 0 ? { ...state, velocityPx: 0 } : state;
    if (settledState.desiredGait === 'walking') {
      return commandStartWalk({ ...settledState, desiredGait: null }, settledState.targetXPct);
    }
    if (settledState.desiredGait === 'running' || settledState.runRequested) {
      return commandStartRun(
        { ...settledState, desiredGait: null, runRequested: false },
        settledState.targetXPct,
      );
    }
    if (options.autoDemo) {
      const nextHold = settledState.idleHoldMs - safeDt;
      if (nextHold <= 0) {
        const nextTarget =
          settledState.xPct > 50 ? 15 + Math.round(rand() * 20) : 65 + Math.round(rand() * 20);
        const nextState = { ...settledState, idleHoldMs: 2200 + Math.round(rand() * 1400) };
        const roll = rand();
        if (roll < 0.28 && set.idleToJumping) {
          return commandStartJump(nextState, nextTarget);
        }
        return roll < 0.64 && set.idleToWalking
          ? commandStartWalk(nextState, nextTarget)
          : commandStartRun(nextState, nextTarget);
      }
      return { ...settledState, idleHoldMs: nextHold };
    }
    return settledState;
  }

  const activeClip = getActiveClipForPhase(state.phase, set) ?? set.loop;
  const phaseSpeedMul = isTransitionPhase(state.phase) ? speedMul * transSpeedMul : speedMul;
  const canonicalExactFrame = computeCanonicalExactFrame(
    activeClip.frames,
    state.frameIndex,
    state.frameAccum,
  );
  const rateCurveMul = getPhasePlaybackRateMultiplier(state.phase, canonicalExactFrame);
  const framesPerSec = Math.max(1, activeClip.fps) * phaseSpeedMul * rateCurveMul;
  const accum = state.frameAccum + (safeDt / 1000) * framesPerSec;
  const wholeSteps = Math.floor(accum);
  const nextAccum = accum - wholeSteps;

  // Compute smooth 60Hz floor movement with critically-damped velocity continuity
  const midCanonicalFrame = computeCanonicalExactFrame(
    activeClip.frames,
    state.frameIndex,
    Math.min(1, state.frameAccum + (safeDt / 1000) * framesPerSec * 0.5),
  );
  const velFactor = getTransitionVelocityFactor(state.phase, midCanonicalFrame);
  const baseSpeed = getBaseSpeedPx(state.phase, set);
  const intendedDir = state.facing === 'right' ? 1 : -1;
  const targetVelocityPx = intendedDir * baseSpeed * velFactor * speedMul;

  const isPlantedZeroVel = velFactor <= 0.001;
  const isJumpPhase =
    state.phase === 'idle-to-jumping' || state.phase === 'jumping' || state.phase === 'landing';
  const prevVel = Number.isFinite(state.velocityPx) ? state.velocityPx : targetVelocityPx;
  const velTauMs = isPlantedZeroVel ? 24 : isJumpPhase ? 26 : 52;
  const velBlend = safeDt > 0 ? 1 - Math.exp(-safeDt / velTauMs) : 1;
  let nextVelocityPx = prevVel + (targetVelocityPx - prevVel) * velBlend;
  if (isPlantedZeroVel && Math.abs(nextVelocityPx) < 2) {
    nextVelocityPx = 0;
  }

  const signedStepPct = ((nextVelocityPx * (safeDt / 1000)) / stageWidth) * 100;
  const absStepPct = Math.abs(signedStepPct);

  let xPct = state.xPct;
  let facing = state.facing;
  let targetXPct = state.targetXPct;

  const isLoopPhase = state.phase === 'walking' || state.phase === 'running';
  const brakingDistPx = state.phase === 'walking' ? baseSpeed * 0.22 : baseSpeed * 0.24;
  const brakingDistPct = (brakingDistPx / stageWidth) * 100;

  if (absStepPct > 0 || (isLoopPhase && targetXPct !== null)) {
    if (isLoopPhase && targetXPct !== null) {
      const dx = targetXPct - xPct;
      if (Math.abs(dx) <= Math.max(2.2, brakingDistPct)) {
        const nextOutPhase: RunningPhase =
          state.phase === 'walking'
            ? set.walkingToIdle
              ? 'walking-to-idle'
              : 'idle'
            : set.transitionOut
              ? 'running-to-idle'
              : 'idle';
        return {
          ...state,
          phase: nextOutPhase,
          frameIndex: 0,
          frameAccum: 0,
          velocityPx: nextVelocityPx,
          targetXPct: null,
          desiredGait: null,
          runRequested: false,
          statusLabel: PHASE_LABELS[nextOutPhase],
        };
      }
      facing = dx >= 0 ? 'right' : 'left';
      xPct = Math.max(8, Math.min(92, xPct + signedStepPct));
    } else if (isLoopPhase) {
      // Continuous free patrol across the stage (works cleanly Right and Left)
      xPct += signedStepPct;
      if (xPct >= 90) {
        xPct = 90;
        facing = 'left';
        nextVelocityPx = -Math.abs(nextVelocityPx) * 0.5;
      } else if (xPct <= 10) {
        xPct = 10;
        facing = 'right';
        nextVelocityPx = Math.abs(nextVelocityPx) * 0.5;
      }
    } else {
      // Carry-through velocity during launch, long jump arc, landing absorb, braking, and gait shifts
      xPct = Math.max(7, Math.min(93, xPct + signedStepPct));
    }
  }

  // Loop phases: walking & running
  if (state.phase === 'walking') {
    if (state.stopRequested) {
      const nextPhase: RunningPhase = set.walkingToIdle ? 'walking-to-idle' : 'idle';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct: null,
        stopRequested: false,
        desiredGait: null,
        runRequested: false,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    if (state.desiredGait === 'running') {
      const nextPhase: RunningPhase = set.walkingToRunning ? 'walking-to-running' : 'running';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    const [loopStart, loopEnd] = activeClip.loopRange ?? [0, Math.max(0, activeClip.frames.length - 1)];
    const loopLen = Math.max(1, loopEnd - loopStart + 1);
    const offset = Math.max(0, state.frameIndex - loopStart);
    const nextIdx = loopStart + ((offset + wholeSteps) % loopLen);
    return {
      ...state,
      frameIndex: nextIdx,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
    };
  }

  if (state.phase === 'running') {
    if (state.stopRequested) {
      const nextPhase: RunningPhase = set.transitionOut ? 'running-to-idle' : 'idle';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct: null,
        stopRequested: false,
        desiredGait: null,
        runRequested: false,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    if (state.desiredGait === 'walking') {
      const nextPhase: RunningPhase = set.runningToWalking ? 'running-to-walking' : 'walking';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    const [loopStart, loopEnd] = activeClip.loopRange ?? [0, Math.max(0, activeClip.frames.length - 1)];
    const loopLen = Math.max(1, loopEnd - loopStart + 1);
    const offset = Math.max(0, state.frameIndex - loopStart);
    const nextIdx = loopStart + ((offset + wholeSteps) % loopLen);
    return {
      ...state,
      frameIndex: nextIdx,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
    };
  }

  // One-shot transition & jump phases
  const nextIdx = state.frameIndex + wholeSteps;
  const lastFrameIdx = Math.max(0, activeClip.frames.length - 1);
  const settlesIntoIdle =
    state.phase === 'walking-to-idle' ||
    state.phase === 'running-to-idle' ||
    state.phase === 'landing';
  // Never skip the exact Idle Loader Cat Frame-0 landing pose on the final frame even on large dt ticks
  if (settlesIntoIdle && state.frameIndex < lastFrameIdx && nextIdx >= activeClip.frames.length) {
    return {
      ...state,
      frameIndex: lastFrameIdx,
      frameAccum: 0,
      xPct,
      facing,
      velocityPx: 0,
      targetXPct,
    };
  }
  if (nextIdx < activeClip.frames.length) {
    return {
      ...state,
      frameIndex: nextIdx,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
    };
  }

  // Jump pipeline handoffs: idle-to-jumping -> jumping -> landing -> idle
  if (state.phase === 'idle-to-jumping') {
    const nextPhase: RunningPhase = set.jumpingLoop
      ? 'jumping'
      : set.landing
        ? 'landing'
        : 'idle';
    return {
      ...state,
      phase: nextPhase,
      frameIndex: 0,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
      statusLabel: PHASE_LABELS[nextPhase],
    };
  }

  if (state.phase === 'jumping') {
    const nextPhase: RunningPhase = set.landing ? 'landing' : 'idle';
    return {
      ...state,
      phase: nextPhase,
      frameIndex: 0,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct: nextPhase === 'idle' ? null : targetXPct,
      statusLabel: PHASE_LABELS[nextPhase],
    };
  }

  // Locomotion transition handoffs with deterministic pose-matched loop entry
  if (state.phase === 'idle-to-walking' || state.phase === 'running-to-walking') {
    if (state.stopRequested) {
      const nextPhase: RunningPhase = set.walkingToIdle ? 'walking-to-idle' : 'idle';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct: null,
        stopRequested: false,
        desiredGait: null,
        runRequested: false,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    if (state.desiredGait === 'running') {
      const nextPhase: RunningPhase = set.walkingToRunning ? 'walking-to-running' : 'running';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    const walkStart = findBestMatchingFrameIndex(
      activeClip,
      activeClip.frames.length - 1,
      set.walkingLoop,
    );
    return {
      ...state,
      phase: 'walking',
      frameIndex: walkStart,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
      statusLabel: PHASE_LABELS.walking,
    };
  }

  if (state.phase === 'idle-to-running' || state.phase === 'walking-to-running') {
    if (state.stopRequested) {
      const nextPhase: RunningPhase = set.transitionOut ? 'running-to-idle' : 'idle';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct: null,
        stopRequested: false,
        desiredGait: null,
        runRequested: false,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    if (state.desiredGait === 'walking') {
      const nextPhase: RunningPhase = set.runningToWalking ? 'running-to-walking' : 'walking';
      return {
        ...state,
        phase: nextPhase,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing,
        velocityPx: nextVelocityPx,
        targetXPct,
        statusLabel: PHASE_LABELS[nextPhase],
      };
    }
    const runStart = findBestMatchingFrameIndex(
      activeClip,
      activeClip.frames.length - 1,
      set.loop,
    );
    return {
      ...state,
      phase: 'running',
      frameIndex: runStart,
      frameAccum: nextAccum,
      xPct,
      facing,
      velocityPx: nextVelocityPx,
      targetXPct,
      statusLabel: PHASE_LABELS.running,
    };
  }

  // walking-to-idle, running-to-idle, or landing -> settle cleanly into Idle (Loader Cat)
  return {
    ...state,
    phase: 'idle',
    frameIndex: 0,
    frameAccum: 0,
    xPct,
    facing,
    velocityPx: 0,
    targetXPct: state.desiredGait || state.runRequested ? state.targetXPct : null,
    stopRequested: false,
    idleHoldMs: 2200 + Math.round(rand() * 1400),
    statusLabel: PHASE_LABELS.idle,
  };
}

/**
 * Generates a self-contained, zero-dependency React TypeScript component (`EyelessCatMascot.tsx`)
 * containing the baked pure-SVG Walking, Running, and Jumping Animation Sets with Right & Left mirroring.
 */
export function generateBakedMascotReactComponent(
  set: BakedAnimationSet | LocomotionAnimationSet,
  options?: { coatColor?: string | null; hideShadow?: boolean },
): string {
  const loco = set as LocomotionAnimationSet;
  const coatHex = options?.coatColor || set.loop.palette.coat;
  const inkHex = options?.coatColor ? deriveInkFromCoatHex(options.coatColor) : set.loop.palette.ink;

  const packClip = (clip: BakedAnimationClip | undefined) =>
    clip
      ? {
          id: clip.id,
          fps: clip.fps,
          viewBox: clip.viewBox,
          loopRange: clip.loopRange,
          frames: clip.frames.map((f) => ({
            sh: options?.hideShadow ? undefined : f.sh,
            ink: f.ink,
            coat: f.coat,
            belly: f.belly,
            ear: f.ear,
          })),
        }
      : null;

  const payload = {
    palette: {
      ink: inkHex,
      coat: coatHex,
      belly: set.loop.palette.belly,
      ear: set.loop.palette.ear,
      shadow: set.loop.palette.shadow,
    },
    transitionIn: packClip(set.transitionIn),
    loop: packClip(set.loop),
    transitionOut: packClip(set.transitionOut),
    idleToWalking: packClip(loco.idleToWalking),
    walkingLoop: packClip(loco.walkingLoop),
    walkingToIdle: packClip(loco.walkingToIdle),
    walkingToRunning: packClip(loco.walkingToRunning),
    runningToWalking: packClip(loco.runningToWalking),
    idleToJumping: packClip(loco.idleToJumping),
    jumpingLoop: packClip(loco.jumpingLoop),
    landing: packClip(loco.landing),
  };

  return `import { useEffect, useState } from 'react';

interface BakedFrame {
  sh?: [number, number, number, number];
  ink: string;
  coat: string;
  belly?: string;
  ear?: string;
}

type ClipKey =
  | 'idleToWalking'
  | 'walkingLoop'
  | 'walkingToIdle'
  | 'walkingToRunning'
  | 'loop'
  | 'runningToWalking'
  | 'transitionIn'
  | 'transitionOut'
  | 'idleToJumping'
  | 'jumpingLoop'
  | 'landing';

const PACK = ${JSON.stringify(payload)};

/**
 * Self-contained pure-SVG Eyeless Cat Locomotion Mascot (Walking, Running & Jumping).
 * Supports facing="right" | "left" on every animation clip.
 * Click the cat to cycle Walk -> Run -> Jump -> Land -> Walk.
 */
export function EyelessCatMascot({
  size = 156,
  facing = 'right',
  initialClip = 'walkingLoop',
}: {
  size?: number;
  facing?: 'right' | 'left';
  initialClip?: ClipKey;
}) {
  const [phase, setPhase] = useState<ClipKey>(PACK[initialClip] ? initialClip : 'loop');
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const clip = PACK[phase] ?? PACK.loop;
    if (!clip) return;
    const ms = Math.round(1000 / clip.fps);
    const id = window.setInterval(() => {
      setIdx((prev) => {
        if (phase === 'idleToWalking' || phase === 'runningToWalking') {
          if (prev + 1 >= clip.frames.length) {
            setPhase('walkingLoop');
            return 0;
          }
          return prev + 1;
        }
        if (phase === 'transitionIn' || phase === 'walkingToRunning') {
          if (prev + 1 >= clip.frames.length) {
            setPhase('loop');
            return 0;
          }
          return prev + 1;
        }
        if (phase === 'idleToJumping') {
          if (prev + 1 >= clip.frames.length) {
            setPhase(PACK.jumpingLoop ? 'jumpingLoop' : 'walkingLoop');
            return 0;
          }
          return prev + 1;
        }
        if (phase === 'jumpingLoop') {
          if (prev + 1 >= clip.frames.length) {
            setPhase(PACK.landing ? 'landing' : 'walkingLoop');
            return 0;
          }
          return prev + 1;
        }
        if (phase === 'landing') {
          if (prev + 1 >= clip.frames.length) {
            setPhase('walkingLoop');
            return 0;
          }
          return prev + 1;
        }
        if (phase === 'walkingToIdle' || phase === 'transitionOut') {
          if (prev + 1 >= clip.frames.length) {
            setPhase(phase === 'walkingToIdle' ? 'idleToWalking' : 'transitionIn');
            return 0;
          }
          return prev + 1;
        }
        const [start, end] = clip.loopRange ?? [0, clip.frames.length - 1];
        return prev >= end ? start : prev + 1;
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [phase]);

  const clip = PACK[phase] ?? PACK.loop;
  const frame: BakedFrame | undefined = clip?.frames[idx] ?? PACK.loop?.frames[0];
  if (!clip || !frame) return null;

  return (
    <button
      type="button"
      onClick={() => {
        setPhase((p) =>
          p === 'walkingLoop' && PACK.walkingToRunning
            ? 'walkingToRunning'
            : p === 'loop' && PACK.idleToJumping
              ? 'idleToJumping'
              : 'walkingLoop',
        );
        setIdx(0);
      }}
      aria-label="Cycle cat mascot animation"
      style={{
        width: size,
        height: Math.round(size * 0.625),
        background: 'transparent',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
      }}
    >
      <svg
        viewBox={clip.viewBox}
        width="100%"
        height="100%"
        fill="none"
        style={facing === 'left' ? { transform: 'scaleX(-1)' } : undefined}
      >
        {frame.sh && (
          <ellipse
            cx={frame.sh[0]}
            cy={frame.sh[1]}
            rx={frame.sh[2]}
            ry={frame.sh[3]}
            fill={PACK.palette.shadow}
            opacity={0.62}
          />
        )}
        <path d={frame.ink} fill={PACK.palette.ink} fillRule="evenodd" />
        <path d={frame.coat} fill={PACK.palette.coat} fillRule="evenodd" />
        {frame.belly && <path d={frame.belly} fill={PACK.palette.belly} fillRule="evenodd" />}
        {frame.ear && <path d={frame.ear} fill={PACK.palette.ear} fillRule="evenodd" />}
      </svg>
    </button>
  );
}
`;
}
