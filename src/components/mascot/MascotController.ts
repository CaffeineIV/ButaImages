/**
 * Pure Framework-Agnostic 2D Mascot Controller & State Machine
 *
 * Features:
 *  - Three categories: Persistent (idle/walk/run/float/yarn-ball/stealth/sleep),
 *    Temporary actions (jump/pounce/stretch/groom/roll-over/hop/...),
 *    and Reactions (sneeze-shake, startled-jump).
 *  - Automatic return to the previous persistent animation after temporary actions & reactions.
 *  - Priorities, interruption rules, and FIFO action queue (`queueAction`, `playAction({ queue: true })`).
 *  - Graph-routed transition clip chaining (e.g., idle -> curl-up -> sleep -> wake-from-nap -> walk).
 *  - Curvy 2D aerial flight: cubic Bezier click-to-fly swoops + organic Lissajous sky cruising
 *    with smooth spring-damped banking tilt (`bankDeg`) and dynamic floating clip selection.
 *  - Deterministic `lastVfxEvents` emission on every tick for Sakuga cloud & impact effects.
 */

import type { BakedAnimationClip } from '../../engine/animationSetBaker';
import {
  IDLE_LOADER_CLIP_ID,
  isFloatAnimation,
  MASCOT_ANIMATIONS,
  resolveActionClipChain,
  resolvePersistentTransitionChain,
} from './mascot.config';
import type {
  FlightBezierCurve,
  MascotAnimationName,
  MascotControllerState,
  MascotTransitionStep,
  MascotVfxEvent,
  PersistentAnimationName,
  PlayActionOptions,
  ReactionAnimationName,
  TemporaryActionName,
} from './mascot.types';

export interface StepControllerOptions {
  stageWidthPx: number;
  /** Optional stage sky height budget for curvy flight (default 145px max lift) */
  maxFlightLiftPx?: number;
  clips: Readonly<Record<string, BakedAnimationClip>>;
  transitionSpeedMultiplier?: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep01(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * Evaluates a cubic Bezier curve and its derivative at parameter `u in [0..1]`.
 */
export function evaluateFlightBezier(
  curve: FlightBezierCurve,
  uRaw: number,
): { x: number; y: number; dx: number; dy: number } {
  const u = clamp(uRaw, 0, 1);
  const inv = 1 - u;
  const inv2 = inv * inv;
  const u2 = u * u;

  const x =
    inv2 * inv * curve.x0 +
    3 * inv2 * u * curve.cx1 +
    3 * inv * u2 * curve.cx2 +
    u2 * u * curve.x3;
  const y =
    inv2 * inv * curve.y0 +
    3 * inv2 * u * curve.cy1 +
    3 * inv * u2 * curve.cy2 +
    u2 * u * curve.y3;

  const dx =
    3 * inv2 * (curve.cx1 - curve.x0) +
    6 * inv * u * (curve.cx2 - curve.cx1) +
    3 * u2 * (curve.x3 - curve.cx2);
  const dy =
    3 * inv2 * (curve.cy1 - curve.y0) +
    6 * inv * u * (curve.cy2 - curve.cy1) +
    3 * u2 * (curve.y3 - curve.cy2);

  return { x, y, dx, dy };
}

/**
 * Constructs a sweeping, graceful cubic Bezier aerial swoop from `(x0, y0)` to `(x3, y3)`.
 */
export function buildFlightBezierCurve(
  x0: number,
  y0: number,
  x3: number,
  y3: number,
  maxLiftPx = 140,
): FlightBezierCurve {
  const clampedX3 = clamp(x3, 10, 90);
  const clampedY3 = clamp(y3, 24, maxLiftPx);
  const dx = clampedX3 - x0;
  const dy = clampedY3 - y0;
  const dist = Math.hypot(dx * 6.5, dy);

  // Arc gracefully upward when gliding horizontally, or S-curve dramatically when diving/climbing
  const arcLift = clamp(24 + Math.abs(dx) * 0.72, 22, 58);
  const peakDir = y0 + dy * 0.5 + arcLift > maxLiftPx ? -0.65 : 1;
  const swayX = Math.abs(dx) < 12 ? (x0 < 50 ? 14 : -14) : 0;

  const cx1 = clamp(x0 + dx * 0.28 + swayX, 8, 92);
  const cy1 = clamp(y0 + dy * 0.18 + arcLift * peakDir, 22, maxLiftPx + 8);
  const cx2 = clamp(x0 + dx * 0.72 - swayX * 0.5, 8, 92);
  const cy2 = clamp(y0 + dy * 0.88 + arcLift * 0.65 * peakDir, 22, maxLiftPx + 8);

  const durationMs = clamp(Math.round(820 + dist * 2.3), 850, 1850);

  return {
    x0,
    y0,
    cx1,
    cy1,
    cx2,
    cy2,
    x3: clampedX3,
    y3: clampedY3,
    elapsedMs: 0,
    durationMs,
  };
}

function createTurnPivotStep(mode: 'walk' | 'run'): MascotTransitionStep {
  if (mode === 'run') {
    return {
      clipId: 'cat-run-pivot',
      label: 'Run Skid Pivot',
      moveSpeedPx: 95,
      flipsOnComplete: true,
    };
  }
  return {
    clipId: 'cat-walk-pivot',
    label: 'Walk Pivot',
    moveSpeedPx: 36,
    flipsOnComplete: true,
  };
}

export function createInitialMascotControllerState(
  initialAnimation: PersistentAnimationName = 'idle',
): MascotControllerState {
  const def = MASCOT_ANIMATIONS[initialAnimation];
  return {
    currentAnimation: initialAnimation,
    previousPersistent: initialAnimation,
    pendingPersistent: null,
    activeTransition: null,
    transitionQueue: [],
    actionQueue: [],
    activeClipId: def.clipId,
    statusLabel: def.label,
    frameIndex: 0,
    frameAccum: 0,
    xPct: 28,
    targetXPct: null,
    targetLiftPx: null,
    facing: 'right',
    speed: 1,
    scale: 1,
    paused: false,
    liftPx: def.hoverLiftPx ?? 0,
    vxPx: 0,
    vyPx: 0,
    bankDeg: 0,
    flightCurve: null,
    flightPhase: 0,
    cruiseAltitudePx: def.hoverLiftPx ?? 74,
    hoverHoldMs: 0,
    vfxCooldownMs: 0,
    lastVfxEvents: [],
    elapsedMs: 0,
  };
}

/**
 * Transitions the mascot to a persistent looping animation (`idle`, `walk`, `run`, `float`, `yarn-ball`, `stealth`, `sleep`, etc.).
 * Automatically routes through transition clips when available (e.g., `idle -> curl-up -> sleep`).
 */
export function controllerSetAnimation(
  state: MascotControllerState,
  target: PersistentAnimationName,
  options?: { targetXPct?: number | null; targetLiftPx?: number | null; force?: boolean },
): MascotControllerState {
  const targetDef = MASCOT_ANIMATIONS[target];
  const currentDef = MASCOT_ANIMATIONS[state.currentAnimation];
  const clampedTarget =
    typeof options?.targetXPct === 'number' ? clamp(options.targetXPct, 10, 90) : null;
  const clampedLift =
    typeof options?.targetLiftPx === 'number' ? clamp(options.targetLiftPx, 24, 145) : null;

  const nextFacing =
    clampedTarget !== null
      ? clampedTarget >= state.xPct
        ? 'right'
        : 'left'
      : state.facing;

  // Respect non-interruptible higher-priority reactions/actions unless forced
  if (
    !options?.force &&
    currentDef.category !== 'persistent' &&
    !currentDef.interruptible &&
    targetDef.priority < currentDef.priority
  ) {
    return {
      ...state,
      previousPersistent: target,
      targetXPct: clampedTarget,
      targetLiftPx: clampedLift,
      facing: nextFacing,
      lastVfxEvents: [],
    };
  }

  // Click-to-fly Bezier swoop when already floating (or entering float with an explicit sky target)
  const shouldBuildFlightCurve =
    isFloatAnimation(target) && clampedTarget !== null;

  // If already in the requested persistent state and not transitioning, update target/curve cleanly
  if (
    state.currentAnimation === target &&
    !state.activeTransition &&
    state.transitionQueue.length === 0
  ) {
    if (shouldBuildFlightCurve) {
      const destLift = clampedLift ?? state.cruiseAltitudePx;
      const curve = buildFlightBezierCurve(state.xPct, Math.max(24, state.liftPx), clampedTarget!, destLift);
      return {
        ...state,
        previousPersistent: target,
        pendingPersistent: null,
        targetXPct: clampedTarget,
        targetLiftPx: destLift,
        facing: nextFacing,
        flightCurve: curve,
        cruiseAltitudePx: destLift,
        hoverHoldMs: 0,
        lastVfxEvents: [
          {
            type: 'float-wisp',
            xPct: state.xPct,
            liftPx: Math.max(24, state.liftPx),
            facing: nextFacing,
            vxPx: (clampedTarget! - state.xPct) * 6,
            vyPx: destLift - state.liftPx,
            accent: true,
          },
        ],
      };
    }

    // Smooth 180-degree turnaround pivot when reversing direction while walking or running!
    if (
      (target === 'walk' || target === 'run') &&
      clampedTarget !== null &&
      nextFacing !== state.facing
    ) {
      const pivotStep = createTurnPivotStep(target);
      return {
        ...state,
        previousPersistent: target,
        pendingPersistent: target,
        activeTransition: pivotStep,
        transitionQueue: [],
        activeClipId: pivotStep.clipId,
        statusLabel: pivotStep.label,
        frameIndex: 0,
        frameAccum: 0,
        targetXPct: clampedTarget,
        targetLiftPx: clampedLift,
        // Keep current facing during the 180-degree pivot clip; flipsOnComplete flips cleanly at the end!
        facing: state.facing,
        lastVfxEvents: [
          {
            type: target === 'run' ? 'skid-stop' : 'dash-puff',
            xPct: state.xPct,
            liftPx: 0,
            facing: state.facing,
            intensity: target === 'run' ? 0.95 : 0.45,
          },
        ],
      };
    }

    return {
      ...state,
      previousPersistent: target,
      pendingPersistent: null,
      targetXPct: clampedTarget,
      targetLiftPx: clampedLift,
      facing: nextFacing,
      lastVfxEvents: [],
    };
  }

  const fromPersistent =
    currentDef.category === 'persistent'
      ? (state.currentAnimation as PersistentAnimationName)
      : state.previousPersistent;

  const chain = resolvePersistentTransitionChain(fromPersistent, target);
  const events: MascotVfxEvent[] = [];

  // Gentle soft paw-dust on fast run deceleration (no harsh skid slam!)
  if (fromPersistent === 'run' && (target === 'idle' || target === 'walk' || target === 'yarn-ball')) {
    events.push({
      type: 'dash-puff',
      xPct: state.xPct,
      liftPx: 0,
      facing: state.facing,
      intensity: 0.45,
    });
  } else if (!isFloatAnimation(fromPersistent) && isFloatAnimation(target)) {
    events.push({
      type: 'float-wisp',
      xPct: state.xPct,
      liftPx: Math.max(18, state.liftPx),
      facing: nextFacing,
      vxPx: 0,
      vyPx: 60,
      accent: true,
    });
  }

  const nextCurve =
    shouldBuildFlightCurve && chain.length === 0
      ? buildFlightBezierCurve(
          state.xPct,
          Math.max(26, state.liftPx),
          clampedTarget!,
          clampedLift ?? (targetDef.hoverLiftPx ?? 74),
        )
      : null;

  if (chain.length > 0) {
    // If switching walk<->run in the OPPOSITE direction, smoothly pivot first!
    const needsLeadPivot =
      !state.activeTransition &&
      (fromPersistent === 'walk' || fromPersistent === 'run') &&
      (target === 'walk' || target === 'run') &&
      clampedTarget !== null &&
      nextFacing !== state.facing;

    const fullChain = needsLeadPivot
      ? [createTurnPivotStep(fromPersistent), ...chain]
      : chain;
    const [first, ...rest] = fullChain;
    if (needsLeadPivot) {
      events.push({
        type: fromPersistent === 'run' ? 'skid-stop' : 'dash-puff',
        xPct: state.xPct,
        liftPx: 0,
        facing: state.facing,
        intensity: fromPersistent === 'run' ? 0.95 : 0.45,
      });
    }
    return {
      ...state,
      currentAnimation: target,
      previousPersistent: target,
      pendingPersistent: target,
      activeTransition: first,
      transitionQueue: rest,
      activeClipId: first.clipId,
      statusLabel: first.label,
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: clampedTarget,
      targetLiftPx: clampedLift,
      facing: needsLeadPivot ? state.facing : nextFacing,
      flightCurve: null,
      hoverHoldMs: 0,
      cruiseAltitudePx: clampedLift ?? targetDef.hoverLiftPx ?? state.cruiseAltitudePx,
      lastVfxEvents: events,
    };
  }

  return {
    ...state,
    currentAnimation: target,
    previousPersistent: target,
    pendingPersistent: null,
    activeTransition: null,
    transitionQueue: [],
    activeClipId: targetDef.clipId,
    statusLabel: targetDef.label,
    frameIndex: 0,
    frameAccum: 0,
    targetXPct: clampedTarget,
    targetLiftPx: clampedLift,
    facing: nextFacing,
    flightCurve: nextCurve,
    bankDeg: isFloatAnimation(target) ? state.bankDeg : 0,
    liftPx: isFloatAnimation(target) ? Math.max(24, state.liftPx || (targetDef.hoverLiftPx ?? 72)) : 0,
    cruiseAltitudePx: clampedLift ?? targetDef.hoverLiftPx ?? state.cruiseAltitudePx,
    hoverHoldMs: 0,
    lastVfxEvents: events,
  };
}

/**
 * Convenience command to fly smoothly along a cubic Bezier swoop curve to `(targetXPct, targetLiftPx)`.
 */
export function controllerFlyTo(
  state: MascotControllerState,
  targetXPct: number,
  targetLiftPx: number,
): MascotControllerState {
  return controllerSetAnimation(state, 'float', {
    targetXPct,
    targetLiftPx,
    force: true,
  });
}

/**
 * Sets horizontal facing direction cleanly:
 * - While walking or running, smoothly plays the 180-degree `cat-walk-pivot` or `cat-run-pivot` turnaround!
 * - For stationary, stealth, yarn-ball, and floating states, updates facing cleanly with zero jitter.
 */
export function controllerSetFacing(
  state: MascotControllerState,
  dir: 'left' | 'right',
): MascotControllerState {
  if (state.facing === dir) {
    return { ...state, lastVfxEvents: [] };
  }

  if (
    !state.activeTransition &&
    (state.currentAnimation === 'walk' || state.currentAnimation === 'run')
  ) {
    const mode = state.currentAnimation;
    const pivotStep = createTurnPivotStep(mode);
    return {
      ...state,
      pendingPersistent: mode,
      activeTransition: pivotStep,
      transitionQueue: [],
      activeClipId: pivotStep.clipId,
      statusLabel: pivotStep.label,
      frameIndex: 0,
      frameAccum: 0,
      targetXPct: null,
      // Keep current facing during the 180-degree turnaround; flips cleanly to `dir` on completion!
      facing: state.facing,
      lastVfxEvents: [
        {
          type: mode === 'run' ? 'skid-stop' : 'dash-puff',
          xPct: state.xPct,
          liftPx: 0,
          facing: state.facing,
          intensity: mode === 'run' ? 0.95 : 0.45,
        },
      ],
    };
  }

  if (isFloatAnimation(state.currentAnimation)) {
    const normX = clamp((state.xPct - 50) / 28, -0.96, 0.96);
    const alignedPhase = dir === 'right' ? Math.asin(normX) : Math.PI - Math.asin(normX);
    return {
      ...state,
      facing: dir,
      targetXPct: null,
      targetLiftPx: null,
      flightCurve: null,
      flightPhase: alignedPhase,
      hoverHoldMs: 0,
      lastVfxEvents: [],
    };
  }

  return {
    ...state,
    facing: dir,
    targetXPct: null,
    lastVfxEvents: [],
  };
}

function startTemporaryOrReactionNow(
  state: MascotControllerState,
  action: TemporaryActionName | ReactionAnimationName,
): MascotControllerState {
  const actionDef = MASCOT_ANIMATIONS[action];
  const currentDef = MASCOT_ANIMATIONS[state.currentAnimation];
  const returnPersistent: PersistentAnimationName =
    currentDef.category === 'persistent'
      ? (state.currentAnimation as PersistentAnimationName)
      : state.previousPersistent;

  // Ensure jump/pounce have runway if near stage edge
  let nextFacing = state.facing;
  if (action === 'jump' || action === 'pounce') {
    if (nextFacing === 'right' && state.xPct >= 70) nextFacing = 'left';
    else if (nextFacing === 'left' && state.xPct <= 30) nextFacing = 'right';
  }

  const chain = resolveActionClipChain(action, returnPersistent);
  const [first, ...rest] = chain;
  const events: MascotVfxEvent[] = [];

  if (action === 'startled-jump') {
    events.push({
      type: 'startled-burst',
      xPct: state.xPct,
      liftPx: 0,
      facing: nextFacing,
    });
  } else if (action === 'jump' && first?.isJumpArc === 'takeoff') {
    events.push({
      type: 'jump-takeoff',
      xPct: state.xPct,
      liftPx: 0,
      facing: nextFacing,
    });
  }

  return {
    ...state,
    currentAnimation: action,
    previousPersistent: returnPersistent,
    pendingPersistent: null,
    activeTransition: first ?? null,
    transitionQueue: rest,
    activeClipId: first ? first.clipId : actionDef.clipId,
    statusLabel: first ? first.label : actionDef.label,
    frameIndex: 0,
    frameAccum: 0,
    facing: nextFacing,
    flightCurve: null,
    bankDeg: 0,
    lastVfxEvents: events,
  };
}

/**
 * Plays a temporary one-shot action or reaction with priority, interruption, and optional queueing.
 * Returns `true` if started immediately, or `false` if queued / blocked by higher priority.
 */
export function controllerPlayAction(
  state: MascotControllerState,
  action: TemporaryActionName | ReactionAnimationName,
  options?: PlayActionOptions,
): { state: MascotControllerState; started: boolean } {
  const incomingDef = MASCOT_ANIMATIONS[action];
  const currentDef = MASCOT_ANIMATIONS[state.currentAnimation];
  const isBusyWithAction = currentDef.category !== 'persistent' || Boolean(state.activeTransition);

  if (options?.queue && isBusyWithAction) {
    return {
      state: {
        ...state,
        actionQueue: [...state.actionQueue, action],
        lastVfxEvents: [],
      },
      started: false,
    };
  }

  if (!options?.force && currentDef.category !== 'persistent') {
    const canPreempt =
      incomingDef.priority > currentDef.priority ||
      (currentDef.interruptible && incomingDef.priority >= currentDef.priority);
    if (!canPreempt) {
      return {
        state: {
          ...state,
          actionQueue: [...state.actionQueue, action],
          lastVfxEvents: [],
        },
        started: false,
      };
    }
  }

  return {
    state: startTemporaryOrReactionNow(state, action),
    started: true,
  };
}

export function controllerQueueAction(
  state: MascotControllerState,
  action: TemporaryActionName | ReactionAnimationName,
): MascotControllerState {
  const currentDef = MASCOT_ANIMATIONS[state.currentAnimation];
  if (currentDef.category === 'persistent' && !state.activeTransition) {
    return startTemporaryOrReactionNow(state, action);
  }
  return {
    ...state,
    actionQueue: [...state.actionQueue, action],
    lastVfxEvents: [],
  };
}

export function controllerClearQueue(state: MascotControllerState): MascotControllerState {
  if (state.actionQueue.length === 0) return state;
  return { ...state, actionQueue: [], lastVfxEvents: [] };
}

function computeStepLiftPx(
  activeTransition: MascotTransitionStep | null,
  currentAnimation: MascotAnimationName,
  exactFrame: number,
  totalFrames: number,
  prevLiftPx: number,
  cruiseAltitudePx: number,
): number {
  if (activeTransition?.isJumpArc) {
    const u = clamp(exactFrame / Math.max(1, totalFrames), 0, 1);
    if (activeTransition.isJumpArc === 'takeoff') {
      return u < 0.68 ? 0 : ((u - 0.68) / 0.32) * 20;
    }
    if (activeTransition.isJumpArc === 'airborne') {
      const parabola = 4 * u * (1 - u);
      return 20 + parabola * 68;
    }
    // landing
    return Math.max(0, 20 * (1 - u * 4.5));
  }

  if (
    activeTransition?.clipId === 'cat-idle-to-floating' ||
    activeTransition?.clipId === 'cat-idle-to-floating-ascent' ||
    activeTransition?.clipId === 'cat-idle-to-floating-stretch' ||
    activeTransition?.clipId === 'cat-jumping-to-floating'
  ) {
    const u = smoothstep01(exactFrame / Math.max(1, totalFrames));
    return u * Math.max(48, cruiseAltitudePx);
  }

  if (
    activeTransition?.clipId === 'cat-floating-to-idle' ||
    activeTransition?.clipId === 'cat-floating-to-idle-descent' ||
    activeTransition?.clipId === 'cat-floating-to-running'
  ) {
    const u = smoothstep01(exactFrame / Math.max(1, totalFrames));
    return Math.max(0, prevLiftPx * (1 - u * 0.22));
  }

  if (currentAnimation === 'startled-jump') {
    const u = clamp(exactFrame / Math.max(1, totalFrames), 0, 1);
    if (u > 0.14 && u < 0.72) {
      const s = (u - 0.14) / 0.58;
      return 4 * s * (1 - s) * 38;
    }
    return 0;
  }

  if (currentAnimation === 'pounce') {
    const u = clamp(exactFrame / Math.max(1, totalFrames), 0, 1);
    if (u > 0.25 && u < 0.74) {
      const s = (u - 0.25) / 0.49;
      return 4 * s * (1 - s) * 26;
    }
    return 0;
  }

  return 0;
}

/**
 * Pure deterministic frame, curvy flight physics, and Sakuga VFX event step advancing by `dtMs`.
 */
export function stepMascotController(
  state: MascotControllerState,
  dtMs: number,
  options: StepControllerOptions,
): MascotControllerState {
  if (state.paused) return state;
  const safeDt = clamp(dtMs, 0, 100);
  if (safeDt <= 0) return state;

  const dtSec = safeDt / 1000;
  const nextElapsedMs = state.elapsedMs + safeDt;
  const stageWidth = Math.max(260, options.stageWidthPx);
  const maxFlightLift = Math.max(96, options.maxFlightLiftPx ?? 138);
  const currentDef = MASCOT_ANIMATIONS[state.currentAnimation];
  const events: MascotVfxEvent[] = [];

  // Procedural Loader Cat Idle has its own internal CSS/SVG animation loop
  if (state.activeClipId === IDLE_LOADER_CLIP_ID && !state.activeTransition) {
    if (state.actionQueue.length > 0) {
      const [nextAction, ...restQueue] = state.actionQueue;
      return startTemporaryOrReactionNow(
        { ...state, actionQueue: restQueue, elapsedMs: nextElapsedMs, lastVfxEvents: [] },
        nextAction as TemporaryActionName | ReactionAnimationName,
      );
    }
    return {
      ...state,
      liftPx: 0,
      vxPx: 0,
      vyPx: 0,
      bankDeg: 0,
      flightCurve: null,
      lastVfxEvents: [],
      elapsedMs: nextElapsedMs,
    };
  }

  const activeClip = options.clips[state.activeClipId];
  const frameCount = Math.max(1, activeClip?.frames.length ?? 30);
  const baseFps = Math.max(1, activeClip?.fps ?? 24);
  const isTransitionStep =
    Boolean(state.activeTransition) && currentDef.category === 'persistent';
  const speedMul =
    clamp(state.speed, 0.25, 4) *
    (isTransitionStep ? clamp(options.transitionSpeedMultiplier ?? 1, 0.25, 4) : 1);

  const accum = state.frameAccum + dtSec * baseFps * speedMul;
  const wholeSteps = Math.floor(accum);
  const nextAccum = accum - wholeSteps;

  let xPct = state.xPct;
  let facing = state.facing;
  let targetXPct = state.targetXPct;
  let targetLiftPx = state.targetLiftPx;
  let liftPx = state.liftPx;
  let vxPx = state.vxPx;
  let vyPx = state.vyPx;
  let bankDeg = state.bankDeg;
  let flightCurve = state.flightCurve;
  let flightPhase = state.flightPhase;
  let cruiseAltitudePx = state.cruiseAltitudePx;
  let hoverHoldMs = state.hoverHoldMs;
  let vfxCooldownMs = Math.max(0, state.vfxCooldownMs - safeDt);
  let activeClipId = state.activeClipId;

  const isCurvyFloating = !state.activeTransition && isFloatAnimation(state.currentAnimation);

  if (isCurvyFloating) {
    const prevX = xPct;
    const prevLift = liftPx;
    const speedFactor = clamp(state.speed, 0.25, 4);

    if (flightCurve) {
      // Silky magical Cubic Bezier Swoop to clicked sky coordinate!
      const nextCurveElapsed = flightCurve.elapsedMs + safeDt * speedFactor;
      const rawU = clamp(nextCurveElapsed / Math.max(1, flightCurve.durationMs), 0, 1);
      const easedU = smoothstep01(rawU);
      const pt = evaluateFlightBezier(flightCurve, easedU);

      xPct = clamp(pt.x, 8, 92);
      liftPx = clamp(pt.y, 24, maxFlightLift);

      const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
      const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const blend = 1 - Math.exp(-safeDt / 85);
      vxPx = vxPx + (instVx - vxPx) * blend;
      vyPx = vyPx + (instVy - vyPx) * blend;

      // Always face the exact direction of travel along the Bezier tangent!
      if (Math.abs(pt.dx) > 2.2) {
        facing = pt.dx >= 0 ? 'right' : 'left';
      } else if (Math.abs(vxPx) > 10) {
        facing = vxPx >= 0 ? 'right' : 'left';
      }

      if (rawU >= 1) {
        // Arrived serenely -> hover gently in place for ~2.2s before resuming slow dreamy sky drift
        const normX = clamp((xPct - 50) / 28, -0.96, 0.96);
        flightPhase = facing === 'right' ? Math.asin(normX) : Math.PI - Math.asin(normX);
        cruiseAltitudePx = clamp(liftPx, 42, maxFlightLift - 20);
        hoverHoldMs = 2200;
        flightCurve = null;
        targetXPct = null;
        targetLiftPx = null;
      } else {
        flightCurve = { ...flightCurve, elapsedMs: nextCurveElapsed };
      }
    } else if (hoverHoldMs > 0) {
      // Serene weightless hover right at the clicked sky destination!
      hoverHoldMs = Math.max(0, hoverHoldMs - safeDt * speedFactor);
      const gentleBob = Math.sin(nextElapsedMs * 0.0026) * 9;
      const desiredLift = clamp(cruiseAltitudePx + gentleBob, 28, maxFlightLift);
      const hoverBlend = 1 - Math.exp(-safeDt / 260);
      liftPx = clamp(liftPx + (desiredLift - liftPx) * hoverBlend, 24, maxFlightLift);
      vxPx = vxPx * Math.exp(-safeDt / 160);
      vyPx = (liftPx - prevLift) / Math.max(0.004, dtSec);
    } else {
      // Serene, dreamy zero-gravity sky glide (smooth slow wave, zero erratic whipping!)
      flightPhase += dtSec * 0.38 * speedFactor;
      const desiredX = 50 + Math.sin(flightPhase) * 28;
      const waveY =
        Math.sin(flightPhase * 2) * 18 +
        Math.cos(flightPhase * 1.15) * 9;
      const desiredLift = clamp(cruiseAltitudePx + waveY, 30, maxFlightLift);

      // Critically-damped silky levitation onto the gentle ribbon
      const glideBlend = 1 - Math.exp(-safeDt / 320);
      xPct = clamp(xPct + (desiredX - xPct) * glideBlend, 8, 92);
      liftPx = clamp(liftPx + (desiredLift - liftPx) * glideBlend, 24, maxFlightLift);

      const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
      const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const velBlend = 1 - Math.exp(-safeDt / 110);
      vxPx = vxPx + (instVx - vxPx) * velBlend;
      vyPx = vyPx + (instVy - vyPx) * velBlend;

      if (Math.abs(vxPx) > 10) {
        facing = vxPx >= 0 ? 'right' : 'left';
      }
    }

    // Gentle ethereal banking pitch along climb/dive angle (kept calm & magical!)
    const signedClimbRatio = (facing === 'right' ? -1 : 1) * clamp(vyPx / 165, -1, 1);
    const targetBankDeg = clamp(signedClimbRatio * 10.5, -11, 11);
    bankDeg = bankDeg + (targetBankDeg - bankDeg) * (1 - Math.exp(-safeDt / 140));

    // Keep our smooth 16-frame Nano Banana Magical Floating Loop across both serene hover & Bezier glides!
    if (state.currentAnimation === 'float') {
      activeClipId = 'cat-floating-loop';
    }

    // Emit clean, well-spaced magical sakuga clouds + celestial stardust along the flight path
    if (vfxCooldownMs <= 0) {
      const isSwooping = Boolean(flightCurve);
      events.push({
        type: 'float-wisp',
        xPct,
        liftPx,
        facing,
        vxPx,
        vyPx,
        // Launch already fires an accent halo + air donut; mid-flight wisps stay airy & uncluttered!
        accent: false,
      });
      vfxCooldownMs = isSwooping ? 300 : 420;
    }
  } else {
    // Grounded / Jump / Transition horizontal movement with C1-continuous ease-in/ease-out velocity!
    bankDeg = bankDeg * Math.exp(-safeDt / 80);
    if (Math.abs(bankDeg) < 0.1) bankDeg = 0;

    const progress01 = state.activeTransition
      ? clamp((state.frameIndex + state.frameAccum) / Math.max(1, frameCount), 0, 1)
      : 0;

    // Smooth physiological velocity envelopes for every transition so there is ZERO sudden stop!
    let targetAbsSpeedPx = currentDef.moveSpeedPx;
    if (state.activeTransition) {
      const cid = state.activeTransition.clipId;
      switch (cid) {
        case 'cat-idle-to-walking':
          targetAbsSpeedPx = 98 * smoothstep01((progress01 - 0.18) / 0.58);
          break;
        case 'cat-idle-to-running':
          targetAbsSpeedPx = 245 * smoothstep01((progress01 - 0.18) / 0.62);
          break;
        case 'cat-walking-to-running':
          targetAbsSpeedPx = 98 + (245 - 98) * smoothstep01((progress01 - 0.12) / 0.68);
          break;
        case 'cat-running-to-walking':
          targetAbsSpeedPx = 245 - (245 - 98) * smoothstep01(progress01 / 0.72);
          break;
        case 'cat-walking-to-idle': {
          // Graceful glide from walk (98 px/s) down to 0 px/s over the first 62% of the clip
          const brake = 1 - smoothstep01(progress01 / 0.62);
          targetAbsSpeedPx = 98 * brake * brake;
          break;
        }
        case 'cat-running-to-idle':
        case 'cat-running-to-seated-idle': {
          // Silky progressive braking from sprint (245 px/s) down to 0 px/s over first 68% of clip
          const brake = 1 - smoothstep01(progress01 / 0.68);
          targetAbsSpeedPx = 245 * brake * brake;
          break;
        }
        case 'cat-landing': {
          const absorb = 1 - smoothstep01(progress01 / 0.48);
          targetAbsSpeedPx = 190 * absorb * absorb;
          break;
        }
        case 'cat-idle-to-stealth':
          targetAbsSpeedPx = 62 * smoothstep01((progress01 - 0.25) / 0.55);
          break;
        case 'cat-stealth-to-idle': {
          const brake = 1 - smoothstep01(progress01 / 0.5);
          targetAbsSpeedPx = 62 * brake * brake;
          break;
        }
        case 'cat-idle-to-jumping':
          targetAbsSpeedPx =
            progress01 < 0.55 ? 0 : 325 * smoothstep01((progress01 - 0.55) / 0.45);
          break;
        case 'cat-running-to-jumping':
          targetAbsSpeedPx = 245 + 80 * smoothstep01(progress01 / 0.75);
          break;
        case 'cat-jumping-cycle':
          targetAbsSpeedPx = 325 * (1 - 0.28 * smoothstep01(progress01));
          break;
        case 'cat-floating-to-running':
          targetAbsSpeedPx = 245 * smoothstep01(progress01 / 0.65);
          break;
        case 'cat-walk-pivot': {
          // Smoothly slow into the 180-degree walk pivot over first 48%, then plant cleanly during turn
          const brake = 1 - smoothstep01(progress01 / 0.48);
          targetAbsSpeedPx = 82 * brake * brake;
          break;
        }
        case 'cat-run-pivot': {
          // Crisp braking skid into the 180-degree run turnaround over first 52%, then ready to spring out!
          const brake = 1 - smoothstep01(progress01 / 0.52);
          targetAbsSpeedPx = 195 * brake * brake;
          break;
        }
        case 'cat-pouncing':
        case 'cat-stealth-to-pouncing':
          targetAbsSpeedPx =
            progress01 < 0.22
              ? 0
              : progress01 < 0.7
                ? state.activeTransition.moveSpeedPx * Math.sin(((progress01 - 0.22) / 0.48) * Math.PI)
                : 0;
          break;
        default:
          targetAbsSpeedPx = state.activeTransition.moveSpeedPx;
          break;
      }
    }

    const dir = facing === 'right' ? 1 : -1;
    const speedFactor = clamp(state.speed, 0.25, 4);
    const desiredVxPx = dir * targetAbsSpeedPx * speedFactor;

    // Critically-damped velocity smoothing prevents ANY instantaneous velocity snap/jolt!
    const isPlanted = targetAbsSpeedPx <= 0.5;
    const tauMs = isPlanted ? 48 : state.activeTransition ? 62 : 78;
    const velAlpha = 1 - Math.exp(-safeDt / tauMs);
    vxPx = state.vxPx + (desiredVxPx - state.vxPx) * velAlpha;
    if (isPlanted && Math.abs(vxPx) < 1.8) {
      vxPx = 0;
    }
    vyPx = 0;

    const stepPct = ((vxPx * dtSec) / stageWidth) * 100;

    if (
      targetXPct !== null &&
      !state.activeTransition &&
      (state.currentAnimation === 'walk' ||
        state.currentAnimation === 'run' ||
        state.currentAnimation === 'stealth')
    ) {
      const dx = targetXPct - xPct;
      // Look-ahead braking distance so the cat glides smoothly ONTO the clicked point without slamming or teleporting!
      const brakeLeadPx =
        state.currentAnimation === 'run'
          ? 82 * speedFactor
          : state.currentAnimation === 'walk'
            ? 32 * speedFactor
            : 20 * speedFactor;
      const brakeLeadPct = clamp((brakeLeadPx / stageWidth) * 100, 2.4, 13.5);
      if (Math.abs(dx) <= brakeLeadPct) {
        const arrived = controllerSetAnimation(
          {
            ...state,
            xPct,
            vxPx,
            targetXPct: null,
            targetLiftPx: null,
            elapsedMs: nextElapsedMs,
          },
          'idle',
        );
        return arrived;
      }
      facing = dx >= 0 ? 'right' : 'left';
      const stepMag = Math.max(Math.abs(stepPct), ((targetAbsSpeedPx * speedFactor * dtSec) / stageWidth) * 100 * 0.35);
      xPct = clamp(xPct + (dx >= 0 ? stepMag : -stepMag), 8, 92);
    } else if (Math.abs(stepPct) > 0.0001) {
      xPct += stepPct;
      if (xPct >= 90) {
        xPct = 90;
        if (!state.activeTransition && currentDef.moveSpeedPx > 0) {
          if (
            (state.currentAnimation === 'walk' || state.currentAnimation === 'run') &&
            facing === 'right'
          ) {
            const pivotStep = createTurnPivotStep(state.currentAnimation);
            if (options.clips[pivotStep.clipId]) {
              return {
                ...state,
                pendingPersistent: state.currentAnimation,
                activeTransition: pivotStep,
                transitionQueue: [],
                activeClipId: pivotStep.clipId,
                statusLabel: pivotStep.label,
                frameIndex: 0,
                frameAccum: 0,
                xPct: 90,
                facing: 'right',
                vxPx: vxPx * 0.5,
                vyPx: 0,
                bankDeg: 0,
                hoverHoldMs: 0,
                lastVfxEvents: [
                  ...events,
                  {
                    type: state.currentAnimation === 'run' ? 'skid-stop' : 'dash-puff',
                    xPct: 90,
                    liftPx: 0,
                    facing: 'right',
                    intensity: state.currentAnimation === 'run' ? 0.95 : 0.45,
                  },
                ],
                elapsedMs: nextElapsedMs,
              };
            }
          }
          facing = 'left';
          vxPx = -Math.abs(vxPx) * 0.35;
          events.push({
            type: 'dash-puff',
            xPct: 90,
            liftPx: 0,
            facing: 'left',
            intensity: 0.55,
          });
        }
      } else if (xPct <= 10) {
        xPct = 10;
        if (!state.activeTransition && currentDef.moveSpeedPx > 0) {
          if (
            (state.currentAnimation === 'walk' || state.currentAnimation === 'run') &&
            facing === 'left'
          ) {
            const pivotStep = createTurnPivotStep(state.currentAnimation);
            if (options.clips[pivotStep.clipId]) {
              return {
                ...state,
                pendingPersistent: state.currentAnimation,
                activeTransition: pivotStep,
                transitionQueue: [],
                activeClipId: pivotStep.clipId,
                statusLabel: pivotStep.label,
                frameIndex: 0,
                frameAccum: 0,
                xPct: 10,
                facing: 'left',
                vxPx: vxPx * 0.5,
                vyPx: 0,
                bankDeg: 0,
                hoverHoldMs: 0,
                lastVfxEvents: [
                  ...events,
                  {
                    type: state.currentAnimation === 'run' ? 'skid-stop' : 'dash-puff',
                    xPct: 10,
                    liftPx: 0,
                    facing: 'left',
                    intensity: state.currentAnimation === 'run' ? 0.95 : 0.45,
                  },
                ],
                elapsedMs: nextElapsedMs,
              };
            }
          }
          facing = 'right';
          vxPx = Math.abs(vxPx) * 0.35;
          events.push({
            type: 'dash-puff',
            xPct: 10,
            liftPx: 0,
            facing: 'right',
            intensity: 0.55,
          });
        }
      }
    }

    // Rhythmic footstep sakuga dust puffs while running / walking
    if (!state.activeTransition && (state.currentAnimation === 'run' || state.currentAnimation === 'walk')) {
      if (vfxCooldownMs <= 0) {
        events.push({
          type: 'dash-puff',
          xPct,
          liftPx: 0,
          facing,
          intensity: state.currentAnimation === 'run' ? 1 : 0.5,
        });
        vfxCooldownMs = state.currentAnimation === 'run' ? 230 : 480;
      }
    }

    // Periodic playful sparkle glint when looping Yarn Ball
    if (!state.activeTransition && state.currentAnimation === 'yarn-ball') {
      if (vfxCooldownMs <= 0) {
        events.push({ type: 'yarn-glint', xPct, liftPx: 0, facing });
        vfxCooldownMs = 680;
      }
    }
  }

  // Case A: Active one-shot step (either a transition step OR a temporary/reaction clip chain)
  if (state.activeTransition) {
    const prevIdx = state.frameIndex;
    const nextIdx = prevIdx + wholeSteps;

    // Trigger mid-clip impacts (pounce strike, startled touchdown, hop bounces)
    if (
      (state.activeTransition.clipId === 'cat-pouncing' ||
        state.activeTransition.clipId === 'cat-stealth-to-pouncing') &&
      prevIdx < Math.floor(frameCount * 0.68) &&
      nextIdx >= Math.floor(frameCount * 0.68)
    ) {
      events.push({ type: 'pounce-impact', xPct, liftPx: 0, facing, intensity: 1.15 });
    }
    if (
      state.activeTransition.clipId === 'cat-idle-to-startled-jump' &&
      prevIdx < Math.floor(frameCount * 0.72) &&
      nextIdx >= Math.floor(frameCount * 0.72)
    ) {
      events.push({ type: 'land-impact', xPct, liftPx: 0, facing, intensity: 0.85 });
    }
    if (
      state.activeTransition.clipId === 'cat-hopping' &&
      prevIdx < Math.floor(frameCount * 0.55) &&
      nextIdx >= Math.floor(frameCount * 0.55)
    ) {
      events.push({ type: 'land-impact', xPct, liftPx: 0, facing, intensity: 0.65 });
    }
    if (
      state.activeTransition.clipId === 'cat-playing-yarn-ball' &&
      prevIdx < Math.floor(frameCount * 0.45) &&
      nextIdx >= Math.floor(frameCount * 0.45)
    ) {
      events.push({ type: 'yarn-glint', xPct, liftPx: 0, facing });
    }

    if (nextIdx >= frameCount) {
      const flippedFromStep = Boolean(state.activeTransition.flipsOnComplete);
      const postStepFacing = flippedFromStep
        ? facing === 'right'
          ? 'left'
          : 'right'
        : facing;
      const postStepVx = flippedFromStep
        ? (postStepFacing === 'right' ? 1 : -1) *
          (state.pendingPersistent === 'run' ? 115 : 46)
        : vxPx;

      // Advance to next queued transition step if any
      if (state.transitionQueue.length > 0) {
        const [nextStep, ...restSteps] = state.transitionQueue;
        if (nextStep.isJumpArc === 'airborne') {
          events.push({ type: 'jump-takeoff', xPct, liftPx: 12, facing: postStepFacing });
        } else if (nextStep.isJumpArc === 'landing') {
          events.push({ type: 'land-impact', xPct, liftPx: 0, facing: postStepFacing, intensity: 1.15 });
        }

        return {
          ...state,
          activeTransition: nextStep,
          transitionQueue: restSteps,
          activeClipId: nextStep.clipId,
          statusLabel: nextStep.label,
          frameIndex: 0,
          frameAccum: 0,
          xPct,
          facing: postStepFacing,
          targetXPct,
          targetLiftPx,
          liftPx: computeStepLiftPx(
            nextStep,
            state.currentAnimation,
            0,
            frameCount,
            liftPx,
            cruiseAltitudePx,
          ),
          vxPx: postStepVx,
          vyPx,
          bankDeg,
          flightCurve,
          flightPhase,
          cruiseAltitudePx,
          hoverHoldMs,
          vfxCooldownMs,
          lastVfxEvents: events,
          elapsedMs: nextElapsedMs,
        };
      }

      // Finished all steps of a persistent transition -> enter target persistent loop!
      if (state.pendingPersistent) {
        const targetDef = MASCOT_ANIMATIONS[state.pendingPersistent];
        const enteringFloat = isFloatAnimation(state.pendingPersistent);
        const startLift = enteringFloat ? Math.max(48, cruiseAltitudePx) : 0;

        // If descending from float to ground, fire a soft landing dust cloud!
        if (
          state.activeTransition.clipId === 'cat-floating-to-idle' ||
          state.activeTransition.clipId === 'cat-floating-to-idle-descent' ||
          state.activeTransition.clipId === 'cat-floating-to-running'
        ) {
          events.push({ type: 'land-impact', xPct, liftPx: 0, facing: postStepFacing, intensity: 0.72 });
        }

        // If user clicked a sky point while entering float, start the Bezier swoop right after ascent!
        const postAscentCurve =
          enteringFloat && targetXPct !== null
            ? buildFlightBezierCurve(
                xPct,
                startLift,
                targetXPct,
                targetLiftPx ?? cruiseAltitudePx,
                maxFlightLift,
              )
            : null;

        // Align patrol phase smoothly with current xPct so entering float never snaps horizontally
        const normX = clamp((xPct - 50) / 28, -0.96, 0.96);
        const alignedPhase =
          postStepFacing === 'right' ? Math.asin(normX) : Math.PI - Math.asin(normX);

        return {
          ...state,
          currentAnimation: state.pendingPersistent,
          previousPersistent: state.pendingPersistent,
          pendingPersistent: null,
          activeTransition: null,
          transitionQueue: [],
          activeClipId: targetDef.clipId,
          statusLabel: targetDef.label,
          frameIndex: 0,
          frameAccum: 0,
          xPct,
          facing: postStepFacing,
          targetXPct,
          targetLiftPx,
          liftPx: startLift,
          vxPx: postStepVx,
          vyPx,
          bankDeg: 0,
          flightCurve: postAscentCurve,
          flightPhase: enteringFloat ? alignedPhase : flightPhase,
          cruiseAltitudePx,
          hoverHoldMs: 0,
          vfxCooldownMs: 0,
          lastVfxEvents: events,
          elapsedMs: nextElapsedMs,
        };
      }

      // Finished a temporary action or reaction!
      const finalFacing =
        flippedFromStep || currentDef.flipsOnComplete
          ? facing === 'right'
            ? 'left'
            : 'right'
          : facing;

      if (state.actionQueue.length > 0) {
        const [nextAction, ...restQueue] = state.actionQueue;
        const started = startTemporaryOrReactionNow(
          {
            ...state,
            activeTransition: null,
            transitionQueue: [],
            actionQueue: restQueue,
            xPct,
            facing: finalFacing,
            targetXPct,
            targetLiftPx,
            elapsedMs: nextElapsedMs,
          },
          nextAction as TemporaryActionName | ReactionAnimationName,
        );
        return {
          ...started,
          lastVfxEvents: [...events, ...started.lastVfxEvents],
        };
      }

      // Automatically return to the previous persistent animation
      const prevDef = MASCOT_ANIMATIONS[state.previousPersistent];
      return {
        ...state,
        currentAnimation: state.previousPersistent,
        pendingPersistent: null,
        activeTransition: null,
        transitionQueue: [],
        activeClipId: prevDef.clipId,
        statusLabel: prevDef.label,
        frameIndex: 0,
        frameAccum: 0,
        xPct,
        facing: finalFacing,
        targetXPct,
        targetLiftPx,
        liftPx: prevDef.hoverLiftPx ?? 0,
        vxPx: flippedFromStep || currentDef.flipsOnComplete ? postStepVx : vxPx,
        vyPx,
        bankDeg: 0,
        flightCurve: null,
        flightPhase,
        cruiseAltitudePx,
        hoverHoldMs,
        vfxCooldownMs,
        lastVfxEvents: events,
        elapsedMs: nextElapsedMs,
      };
    }

    return {
      ...state,
      frameIndex: nextIdx,
      frameAccum: nextAccum,
      xPct,
      facing,
      targetXPct,
      targetLiftPx,
      liftPx: computeStepLiftPx(
        state.activeTransition,
        state.currentAnimation,
        nextIdx + nextAccum,
        frameCount,
        liftPx,
        cruiseAltitudePx,
      ),
      vxPx,
      vyPx,
      bankDeg,
      flightCurve,
      flightPhase,
      cruiseAltitudePx,
      hoverHoldMs,
      vfxCooldownMs,
      lastVfxEvents: events,
      elapsedMs: nextElapsedMs,
    };
  }

  // Case B: Persistent looping animation
  if (state.actionQueue.length > 0) {
    const [nextAction, ...restQueue] = state.actionQueue;
    return startTemporaryOrReactionNow(
      {
        ...state,
        actionQueue: restQueue,
        xPct,
        facing,
        targetXPct,
        targetLiftPx,
        elapsedMs: nextElapsedMs,
      },
      nextAction as TemporaryActionName | ReactionAnimationName,
    );
  }

  const targetClip = options.clips[activeClipId] ?? activeClip;
  const targetFrameCount = Math.max(1, targetClip?.frames.length ?? frameCount);
  const [loopStart, loopEnd] = targetClip?.loopRange ?? [0, targetFrameCount - 1];
  const clampedStart = clamp(loopStart, 0, targetFrameCount - 1);
  const clampedEnd = clamp(loopEnd, clampedStart, targetFrameCount - 1);
  const loopLen = Math.max(1, clampedEnd - clampedStart + 1);
  const offset = Math.max(0, (state.frameIndex % targetFrameCount) - clampedStart);
  const nextIdx = clampedStart + ((offset + wholeSteps) % loopLen);

  return {
    ...state,
    activeClipId,
    frameIndex: nextIdx,
    frameAccum: nextAccum,
    xPct,
    facing,
    targetXPct,
    targetLiftPx,
    liftPx: isCurvyFloating ? liftPx : 0,
    vxPx,
    vyPx,
    bankDeg,
    flightCurve,
    flightPhase,
    cruiseAltitudePx,
    hoverHoldMs,
    vfxCooldownMs,
    lastVfxEvents: events,
    elapsedMs: nextElapsedMs,
  };
}
