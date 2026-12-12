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
import { evaluateMicroBridgeTransform } from '../../engine/smoothCurveEngine';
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
  YarnHopArc,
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
 * Evaluates a clip's optional relieving pose-hold rate multiplier at a given frame index.
 * Smoothly decelerates into peak stretch poses (e.g. High-Arch and Deep Front-Bow) so the
 * mascot lingers naturally with a relieving cat-stretch cadence before easing out.
 */
export function getPoseHoldRateMul(
  clip: Pick<BakedAnimationClip, 'poseHolds'> | undefined,
  frameIndex: number,
): number {
  const holds = clip?.poseHolds;
  if (!holds || holds.length === 0) return 1;
  let mul = 1;
  for (const hold of holds) {
    if (frameIndex >= hold.startIndex && frameIndex <= hold.endIndex) {
      const span = Math.max(1, hold.endIndex - hold.startIndex);
      const t = (frameIndex - hold.startIndex) / span; // 0..1 across hold zone
      // Bell-shaped ease so middle frames linger deepest while edges blend smoothly (0.65..1.0 weight)
      const bell = 0.65 + 0.35 * Math.sin(Math.PI * t);
      const effectiveRate = 1 - (1 - clamp(hold.rateMul, 0.1, 1)) * bell;
      if (effectiveRate < mul) mul = effectiveRate;
    }
  }
  return mul;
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
  elasticLeap = true,
): FlightBezierCurve {
  const clampedX3 = clamp(x3, 10, 90);
  const clampedY3 = clamp(y3, 24, maxLiftPx);
  const dx = clampedX3 - x0;
  const dy = clampedY3 - y0;
  const dist = Math.hypot(dx * 6.5, dy);

  // Expressive magical upward rainbow C-arc sweeping across the sky!
  // Arch positively upwards almost always; only dip gently when both endpoints are pinned right against the top ceiling.
  const midY = y0 + dy * 0.5;
  const ceilingPx = maxLiftPx + 14;
  const headroom = Math.max(0, ceilingPx - midY);
  const wantsUpwardArc = headroom >= 14 || Math.min(y0, clampedY3) < maxLiftPx - 14;
  const desiredArc = clamp(28 + Math.abs(dx) * 0.78, 26, 58);
  const signedArc = wantsUpwardArc
    ? clamp(Math.min(desiredArc, Math.max(20, headroom * 0.94)), 20, 58)
    : -clamp(desiredArc * 0.42, 16, 26);
  const swayX = Math.abs(dx) < 12 ? (x0 < 50 ? 15 : -15) : 0;

  const cx1 = clamp(x0 + dx * 0.28 + swayX, 8, 92);
  const cy1 = clamp(y0 + dy * 0.22 + signedArc, 22, ceilingPx);
  const cx2 = clamp(x0 + dx * 0.72 - swayX * 0.45, 8, 92);
  const cy2 = clamp(y0 + dy * 0.78 + signedArc * 0.92, 22, ceilingPx);

  const durationMs = elasticLeap
    ? clamp(Math.round(740 + dist * 1.85), 760, 1460)
    : clamp(Math.round(820 + dist * 2.3), 850, 1850);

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
    elasticLeap,
    launchFired: false,
    recoilFired: false,
  };
}

function createTurnPivotStep(mode: 'walk' | 'run'): MascotTransitionStep {
  if (mode === 'run') {
    return {
      clipId: 'cat-run-pivot',
      label: 'Run C-Pivot',
      moveSpeedPx: 108,
      flipsOnComplete: true,
    };
  }
  return {
    clipId: 'cat-walk-pivot',
    label: 'Walk C-Pivot',
    moveSpeedPx: 42,
    flipsOnComplete: true,
  };
}

function buildYarnHopArc(xPct: number, currentFacing: 'left' | 'right'): YarnHopArc {
  const dir = currentFacing === 'right' ? 1 : -1;
  const nextFacing: 'left' | 'right' = currentFacing === 'right' ? 'left' : 'right';
  const offsetPct = 6.5;
  return {
    fromXPct: clamp(xPct + dir * offsetPct, 8, 92),
    toXPct: clamp(xPct - dir * offsetPct, 8, 92),
    elapsedMs: 0,
    durationMs: 560,
    peakHeightPx: 62,
    nextFacing,
    flippedCat: false,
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
    stepRepeatCount: 0,
    stepPlayDir: 1,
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
    skewDeg: 0,
    bodyScaleX: 1,
    bodyScaleY: 1,
    elasticTurnMs: 0,
    elasticTurnDir: 1,
    yarnCycleCount: 0,
    yarnHopArc: null,
    flightCurve: null,
    flightPhase: 0,
    cruiseAltitudePx: def.hoverLiftPx ?? 74,
    hoverHoldMs: 0,
    vfxCooldownMs: 0,
    bridgePhase: 'none',
    bridgeElapsedMs: 0,
    bridgeDurationMs: 0,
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

  // Click-to-fly Bezier swoop when already floating (or entering float with an explicit sky target),
  // except `float-walk-front` which glides gently facing front without rotating sideways!
  const shouldBuildFlightCurve =
    isFloatAnimation(target) && target !== 'float-walk-front' && clampedTarget !== null;

  // If already in the requested persistent state and not transitioning, update target/curve cleanly
  if (
    state.currentAnimation === target &&
    !state.activeTransition &&
    state.transitionQueue.length === 0
  ) {
    if (shouldBuildFlightCurve) {
      const destLift = clampedLift ?? state.cruiseAltitudePx;
      const curve = buildFlightBezierCurve(
        state.xPct,
        Math.max(24, state.liftPx),
        clampedTarget!,
        destLift,
        140,
        true,
      );
      return {
        ...state,
        previousPersistent: target,
        pendingPersistent: null,
        activeClipId: 'cat-floating-and-curve',
        statusLabel: 'Floating Leap',
        frameIndex: 0,
        frameAccum: 0,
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
        stepRepeatCount: 0,
        stepPlayDir: 1,
        targetXPct: clampedTarget,
        targetLiftPx: clampedLift,
        // Keep current facing during the 180-degree pivot clip; flipsOnComplete flips cleanly at the end!
        facing: state.facing,
        elasticTurnMs: 420,
        elasticTurnDir: state.facing === 'right' ? 1 : -1,
        yarnHopArc: null,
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
      frameIndex: first.startFrameIndex ?? 0,
      frameAccum: 0,
      stepRepeatCount: 0,
      stepPlayDir: 1,
      targetXPct: clampedTarget,
      targetLiftPx: clampedLift,
      facing: needsLeadPivot ? state.facing : nextFacing,
      elasticTurnMs: needsLeadPivot ? 420 : state.elasticTurnMs,
      elasticTurnDir: needsLeadPivot ? (state.facing === 'right' ? 1 : -1) : state.elasticTurnDir,
      yarnHopArc: null,
      yarnCycleCount: 0,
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
    activeClipId: nextCurve ? 'cat-floating-and-curve' : targetDef.clipId,
    statusLabel: nextCurve ? 'Floating Leap' : targetDef.label,
    frameIndex: 0,
    frameAccum: 0,
    stepRepeatCount: 0,
    stepPlayDir: 1,
    targetXPct: clampedTarget,
    targetLiftPx: clampedLift,
    facing: nextFacing,
    yarnHopArc: null,
    yarnCycleCount: 0,
    flightCurve: nextCurve,
    bankDeg: isFloatAnimation(target) ? state.bankDeg : 0,
    liftPx: isFloatAnimation(target) ? Math.max(24, state.liftPx || (targetDef.hoverLiftPx ?? 72)) : 0,
    cruiseAltitudePx: clampedLift ?? targetDef.hoverLiftPx ?? state.cruiseAltitudePx,
    hoverHoldMs: 0,
    lastVfxEvents: events,
  };
}

/**
 * Convenience command to glide or leap elastically to `(targetXPct, targetLiftPx)`:
 * - Short floating distances glide gently facing front (`float-walk-front`, never grounded!).
 * - Longer floating distances launch a sweeping positive-arc elastic Bezier leap.
 */
export function controllerFlyTo(
  state: MascotControllerState,
  targetXPct: number,
  targetLiftPx: number,
): MascotControllerState {
  const clampedX = clamp(targetXPct, 10, 90);
  const clampedLift = clamp(targetLiftPx, 24, 145);
  const floatDist = Math.hypot(
    clampedX - state.xPct,
    (clampedLift - Math.max(24, state.liftPx || state.cruiseAltitudePx)) * 0.35,
  );
  if (floatDist < 22) {
    return controllerSetAnimation(state, 'float-walk-front', {
      targetXPct: clampedX,
      targetLiftPx: clampedLift,
      force: true,
    });
  }
  const targetMode: PersistentAnimationName =
    state.currentAnimation === 'float-front' ||
    state.currentAnimation === 'float-walk-front' ||
    state.previousPersistent === 'float-front' ||
    state.previousPersistent === 'float-walk-front'
      ? 'float-front'
      : 'float';
  return controllerSetAnimation(state, targetMode, {
    targetXPct: clampedX,
    targetLiftPx: clampedLift,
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
  // Handle rapid mid-pivot direction changes by elastically re-curving into a fresh C-curve!
  if (
    state.activeTransition &&
    (state.activeTransition.clipId === 'cat-walk-pivot' ||
      state.activeTransition.clipId === 'cat-run-pivot')
  ) {
    const isRun = state.activeTransition.clipId === 'cat-run-pivot';
    const currentExitFacing: 'left' | 'right' = state.facing === 'right' ? 'left' : 'right';
    if (dir === currentExitFacing) {
      return { ...state, lastVfxEvents: [] };
    }
    // User reversed direction AGAIN mid-pivot -> whip elastically into the newly requested direction!
    const pivotStep = createTurnPivotStep(isRun ? 'run' : 'walk');
    return {
      ...state,
      facing: currentExitFacing,
      pendingPersistent: isRun ? 'run' : 'walk',
      activeTransition: pivotStep,
      transitionQueue: [],
      activeClipId: pivotStep.clipId,
      statusLabel: pivotStep.label,
      frameIndex: 2,
      frameAccum: 0,
      stepRepeatCount: 0,
      stepPlayDir: 1,
      targetXPct: null,
      elasticTurnMs: 420,
      elasticTurnDir: dir === 'right' ? 1 : -1,
      lastVfxEvents: [
        {
          type: 'pivot-curve',
          xPct: state.xPct,
          liftPx: 0,
          facing: currentExitFacing,
          intensity: isRun ? 1.15 : 0.78,
        },
      ],
    };
  }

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
      stepRepeatCount: 0,
      stepPlayDir: 1,
      targetXPct: null,
      // Keep current facing during the 180-degree turnaround; flips cleanly to `dir` on completion!
      facing: state.facing,
      elasticTurnMs: 420,
      elasticTurnDir: state.facing === 'right' ? 1 : -1,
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
      elasticTurnMs: 360,
      elasticTurnDir: dir === 'right' ? 1 : -1,
      lastVfxEvents: [
        {
          type: 'float-wisp',
          xPct: state.xPct,
          liftPx: Math.max(28, state.liftPx),
          facing: dir,
          vxPx: dir === 'right' ? 65 : -65,
          vyPx: 14,
          accent: true,
        },
      ],
    };
  }

  return {
    ...state,
    facing: dir,
    targetXPct: null,
    yarnHopArc: null,
    yarnCycleCount: 0,
    elasticTurnMs: 260,
    elasticTurnDir: dir === 'right' ? 1 : -1,
    lastVfxEvents: [],
  };
}

function buildAutoLeapCurve(state: MascotControllerState, maxLiftPx = 138): FlightBezierCurve {
  const startLift = Math.max(44, state.liftPx || state.cruiseAltitudePx || 74);
  const goRight = state.xPct < 52;
  const destX = goRight
    ? clamp(state.xPct + 44, 68, 84)
    : clamp(state.xPct - 44, 16, 32);
  const destLift =
    startLift > 88
      ? clamp(startLift - 24, 48, 76)
      : clamp(startLift + 26, 86, Math.min(126, maxLiftPx - 10));
  return buildFlightBezierCurve(state.xPct, startLift, destX, destLift, maxLiftPx, true);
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
  const isAirborneFloat = isFloatAnimation(returnPersistent);

  // Magical Elastic Floating Leap when already floating!
  if ((action === 'float-leap' || (action === 'jump' && isAirborneFloat)) && isAirborneFloat) {
    const curve = buildAutoLeapCurve(state, 138);
    const leapFacing: 'left' | 'right' = curve.x3 >= curve.x0 ? 'right' : 'left';
    return {
      ...state,
      currentAnimation: 'float-leap',
      previousPersistent: returnPersistent,
      pendingPersistent: null,
      activeTransition: null,
      transitionQueue: [],
      activeClipId: 'cat-floating-and-curve',
      statusLabel: 'Floating Leap',
      frameIndex: 0,
      frameAccum: 0,
      facing: leapFacing,
      flightCurve: curve,
      cruiseAltitudePx: curve.y3,
      hoverHoldMs: 0,
      bankDeg: 0,
      lastVfxEvents: [
        {
          type: 'float-wisp',
          xPct: state.xPct,
          liftPx: Math.max(36, state.liftPx),
          facing: leapFacing,
          vxPx: (curve.x3 - curve.x0) * 6,
          vyPx: curve.y3 - curve.y0,
          accent: true,
        },
      ],
    };
  }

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
      liftPx: isAirborneFloat ? Math.max(48, state.liftPx) : 0,
      facing: nextFacing,
    });
  } else if (action === 'jump' && first?.isJumpArc === 'takeoff') {
    events.push({
      type: 'jump-takeoff',
      xPct: state.xPct,
      liftPx: 0,
      facing: nextFacing,
    });
  } else if (
    action === 'float-stretch' ||
    action === 'float-front-stretch' ||
    action === 'float-leap' ||
    (action === 'stretch' && isAirborneFloat)
  ) {
    events.push({
      type: 'float-wisp',
      xPct: state.xPct,
      liftPx: Math.max(32, state.liftPx || state.cruiseAltitudePx),
      facing: nextFacing,
      vxPx: 0,
      vyPx: 18,
      accent: true,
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
    stepRepeatCount: 0,
    stepPlayDir: 1,
    facing: nextFacing,
    yarnHopArc: null,
    yarnCycleCount: 0,
    flightCurve: null,
    bankDeg: 0,
    elasticTurnMs:
      action === 'walk-pivot' || action === 'run-pivot' ? 420 : state.elasticTurnMs,
    elasticTurnDir:
      action === 'walk-pivot' || action === 'run-pivot'
        ? nextFacing === 'right'
          ? 1
          : -1
        : state.elasticTurnDir,
    // 6-frame (~95ms @ 60fps) Anticipation Wind-Up micro-bridge into expressive actions & reactions!
    bridgePhase: 'windup',
    bridgeElapsedMs: 0,
    bridgeDurationMs: 95,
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
  previousPersistent: PersistentAnimationName,
  exactFrame: number,
  totalFrames: number,
  prevLiftPx: number,
  cruiseAltitudePx: number,
  elapsedMs: number,
): number {
  const baseAirLift = Math.max(54, cruiseAltitudePx || 74);
  const airborneHoverBob = Math.sin(elapsedMs * 0.0028) * 7;

  if (activeTransition?.isJumpArc) {
    const u = clamp(exactFrame / Math.max(1, totalFrames), 0, 1);
    const handoffLiftPx = 22;
    if (activeTransition.isJumpArc === 'takeoff') {
      // Smooth C1 ease-in takeoff: planted coil (0..0.60) -> smooth acceleration into 22px liftoff
      if (u <= 0.60) return 0;
      const t = smoothstep01((u - 0.60) / 0.40);
      return handoffLiftPx * t * t;
    }
    if (activeTransition.isJumpArc === 'airborne') {
      // Single continuous sinusoidal gravity parabola: starts at exact 22px, peaks smoothly at 88px, descends to exact 22px
      const arch = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 1.08);
      return handoffLiftPx + arch * 66;
    }
    // landing: starts at exact 22px and cushions smoothly onto 0px with zero cliff drop
    const cushion = 1 - smoothstep01(u / 0.36);
    return handoffLiftPx * Math.pow(cushion, 1.35);
  }

  if (
    activeTransition?.clipId === 'cat-idle-to-floating' ||
    activeTransition?.clipId === 'cat-idle-to-floating-ascent' ||
    activeTransition?.clipId === 'cat-idle-to-floating-stretch' ||
    activeTransition?.clipId === 'cat-jumping-to-floating'
  ) {
    const u = smoothstep01(exactFrame / Math.max(1, totalFrames));
    return u * baseAirLift;
  }

  if (
    activeTransition?.clipId === 'cat-floating-to-idle' ||
    activeTransition?.clipId === 'cat-floating-to-idle-descent' ||
    activeTransition?.clipId === 'cat-floating-to-running'
  ) {
    const u = smoothstep01(exactFrame / Math.max(1, totalFrames));
    return Math.max(0, prevLiftPx * (1 - u * 0.22));
  }

  // Keep mid-air turn, stretch, play, pointing & floating reactions weightlessly airborne instead of snapping to the floor!
  if (
    activeTransition?.clipId === 'cat-float-walk-to-front' ||
    activeTransition?.clipId === 'cat-floating-c-stretch' ||
    activeTransition?.clipId === 'cat-floating-front-stretch' ||
    activeTransition?.clipId === 'cat-floating-front-play' ||
    activeTransition?.clipId === 'cat-floating-pointing' ||
    currentAnimation === 'float-stretch' ||
    currentAnimation === 'float-front-stretch' ||
    currentAnimation === 'float-front-play' ||
    currentAnimation === 'float-point'
  ) {
    return Math.max(36, baseAirLift + airborneHoverBob);
  }

  if (isFloatAnimation(previousPersistent)) {
    if (currentAnimation === 'startled-jump') {
      const u = clamp(exactFrame / Math.max(1, totalFrames), 0, 1);
      const pop = u > 0.12 && u < 0.76 ? 4 * ((u - 0.12) / 0.64) * (1 - (u - 0.12) / 0.64) * 30 : 0;
      return Math.max(38, baseAirLift + airborneHoverBob + pop);
    }
    if (
      currentAnimation === 'sneeze-shake' ||
      currentAnimation === 'stretch' ||
      currentAnimation === 'crying' ||
      currentAnimation === 'annoyed' ||
      currentAnimation === 'laughing' ||
      currentAnimation === 'confused' ||
      currentAnimation === 'happy-happy' ||
      currentAnimation === 'nya-dance' ||
      currentAnimation === 'celebrate' ||
      currentAnimation === 'dizzy' ||
      currentAnimation === 'sleepy-yawn' ||
      currentAnimation === 'peek-a-boo' ||
      currentAnimation === 'proud-applause'
    ) {
      return Math.max(36, baseAirLift + airborneHoverBob);
    }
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
    const nextElasticMs = Math.max(0, state.elasticTurnMs - safeDt);
    let idleSkew = 0;
    let idleScaleX = 1;
    let idleScaleY = 1;
    if (nextElasticMs > 0) {
      const t = 1 - nextElasticMs / 260;
      const wave = Math.sin(t * Math.PI * 1.4) * Math.exp(-t * 2.5);
      idleSkew = state.elasticTurnDir * wave * 8;
      idleScaleX = 1 + wave * 0.08;
      idleScaleY = 1 - wave * 0.05;
    }
    let nextIdleBridgePhase = state.bridgePhase;
    let nextIdleBridgeElapsed = state.bridgeElapsedMs;
    let nextIdleBridgeDuration = state.bridgeDurationMs;
    if (nextIdleBridgePhase !== 'none' && nextIdleBridgeDuration > 0) {
      nextIdleBridgeElapsed += safeDt;
      const bt = clamp(nextIdleBridgeElapsed / nextIdleBridgeDuration, 0, 1);
      const bxf = evaluateMicroBridgeTransform(nextIdleBridgePhase, bt, state.facing);
      idleScaleX *= bxf.scaleX;
      idleScaleY *= bxf.scaleY;
      idleSkew += bxf.skewDeg;
      if (nextIdleBridgeElapsed >= nextIdleBridgeDuration) {
        nextIdleBridgePhase = 'none';
        nextIdleBridgeElapsed = 0;
        nextIdleBridgeDuration = 0;
      }
    }
    return {
      ...state,
      liftPx: 0,
      vxPx: 0,
      vyPx: 0,
      bankDeg: 0,
      skewDeg: idleSkew,
      bodyScaleX: idleScaleX,
      bodyScaleY: idleScaleY,
      elasticTurnMs: nextElasticMs,
      bridgePhase: nextIdleBridgePhase,
      bridgeElapsedMs: nextIdleBridgeElapsed,
      bridgeDurationMs: nextIdleBridgeDuration,
      yarnHopArc: null,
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

  // Smooth gravity hang-time modulation during jump arcs + relieving slow-motion pose holds during stretches!
  let phaseRateMul = 1;
  const poseHoldRateMul = getPoseHoldRateMul(activeClip, state.frameIndex);
  if (state.activeTransition?.isJumpArc === 'takeoff') {
    phaseRateMul = 1.28;
  } else if (state.activeTransition?.isJumpArc === 'airborne') {
    const jumpU = clamp((state.frameIndex + state.frameAccum) / Math.max(1, frameCount), 0, 1);
    phaseRateMul = 0.86 - 0.16 * Math.sin(Math.PI * jumpU);
  } else if (state.activeTransition?.isJumpArc === 'landing') {
    phaseRateMul = 0.92;
  }
  phaseRateMul *= poseHoldRateMul;

  const speedMul =
    clamp(state.speed, 0.25, 4) *
    phaseRateMul *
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
  let skewDeg = 0;
  let bodyScaleX = 1;
  let bodyScaleY = 1;
  // Subtle relieving chest-sigh elongation while lingering inside a stretch pose-hold zone
  if (poseHoldRateMul < 0.78) {
    const holdIntensity = clamp((0.78 - poseHoldRateMul) / 0.58, 0, 1);
    const sighWave = 0.5 + 0.5 * Math.sin(nextElapsedMs * 0.0042);
    bodyScaleX = 1 + holdIntensity * (0.018 + 0.016 * sighWave);
    bodyScaleY = 1 + holdIntensity * (0.012 - 0.01 * sighWave);
  }
  let elasticTurnMs = Math.max(0, state.elasticTurnMs - safeDt);
  let elasticTurnDir = state.elasticTurnDir;
  let bridgePhase = state.bridgePhase;
  let bridgeElapsedMs = state.bridgeElapsedMs;
  let bridgeDurationMs = state.bridgeDurationMs;
  if (bridgePhase !== 'none' && bridgeDurationMs > 0) {
    bridgeElapsedMs += safeDt;
    const bt = clamp(bridgeElapsedMs / bridgeDurationMs, 0, 1);
    const bxf = evaluateMicroBridgeTransform(bridgePhase, bt, facing);
    bodyScaleX *= bxf.scaleX;
    bodyScaleY *= bxf.scaleY;
    skewDeg += bxf.skewDeg;
    if (bridgeElapsedMs >= bridgeDurationMs) {
      bridgePhase = 'none';
      bridgeElapsedMs = 0;
      bridgeDurationMs = 0;
    }
  }
  let yarnCycleCount = state.yarnCycleCount;
  let yarnHopArc = state.yarnHopArc;
  let flightCurve = state.flightCurve;
  let flightPhase = state.flightPhase;
  let cruiseAltitudePx = state.cruiseAltitudePx;
  let hoverHoldMs = state.hoverHoldMs;
  let vfxCooldownMs = Math.max(0, state.vfxCooldownMs - safeDt);
  let activeClipId = state.activeClipId;
  let statusLabel = state.statusLabel;
  let forcedFrameIndex: number | null = null;

  // Step active yarn ball hop arc (if the yarn is arcing over to the other side of the cat!)
  if (yarnHopArc) {
    const nextArcMs = yarnHopArc.elapsedMs + safeDt * clamp(state.speed, 0.25, 4);
    const arcU = clamp(nextArcMs / Math.max(1, yarnHopArc.durationMs), 0, 1);
    let flippedCat = Boolean(yarnHopArc.flippedCat);
    if (!flippedCat && arcU >= 0.52) {
      flippedCat = true;
      facing = yarnHopArc.nextFacing;
      elasticTurnMs = 280;
      elasticTurnDir = facing === 'right' ? 1 : -1;
      events.push({ type: 'yarn-glint', xPct, liftPx: 0, facing });
    }
    if (arcU >= 1) {
      facing = yarnHopArc.nextFacing;
      yarnHopArc = null;
    } else {
      yarnHopArc = { ...yarnHopArc, elapsedMs: nextArcMs, flippedCat };
    }
  }

  const isCurvyFloating = !state.activeTransition && isFloatAnimation(state.currentAnimation);

  if (isCurvyFloating) {
    const prevX = xPct;
    const prevLift = liftPx;
    const speedFactor = clamp(state.speed, 0.25, 4);

    if (flightCurve) {
      // Magical Elastic Recoily Leap along Cubic Bezier C-Curve!
      const nextCurveElapsed = flightCurve.elapsedMs + safeDt * speedFactor;
      const rawU = clamp(nextCurveElapsed / Math.max(1, flightCurve.durationMs), 0, 1);
      const isElastic = flightCurve.elasticLeap !== false;
      let nextLaunchFired = Boolean(flightCurve.launchFired);
      let nextRecoilFired = Boolean(flightCurve.recoilFired);

      if (isElastic) {
        const launchDx = flightCurve.x3 - flightCurve.x0;
        const launchDir = launchDx >= 0 ? 1 : -1;
        const arrDx = flightCurve.x3 - flightCurve.cx2;
        const arrDy = flightCurve.y3 - flightCurve.cy2;
        const arrLen = Math.max(0.01, Math.hypot(arrDx, arrDy));

        if (rawU < 0.2) {
          // Phase 1: Elastic coil anticipation (pull back slightly before snapping forward)
          const coilT = rawU / 0.2;
          const coilWave = Math.sin(coilT * Math.PI);
          xPct = clamp(flightCurve.x0 - launchDir * coilWave * 2.4, 8, 92);
          liftPx = clamp(flightCurve.y0 - coilWave * 6, 24, maxFlightLift);
          facing = launchDx >= 0 ? 'right' : 'left';
          forcedFrameIndex = Math.min(3, Math.floor(coilT * 4));
          bodyScaleX = 1 - 0.1 * coilWave;
          bodyScaleY = 1 + 0.11 * coilWave;
          skewDeg = -launchDir * 7 * coilWave;
        } else if (rawU < 0.78) {
          // Phase 2: Snappy elastic stretch & C-curve arc across the page!
          if (!nextLaunchFired) {
            nextLaunchFired = true;
            events.push({
              type: 'float-leap-launch',
              xPct,
              liftPx,
              facing: launchDx >= 0 ? 'right' : 'left',
              vxPx: launchDx * 7.5,
              vyPx: flightCurve.cy1 - flightCurve.y0,
              accent: true,
            });
          }
          const flightT = (rawU - 0.2) / 0.58;
          const easedU = 0.4 * smoothstep01(flightT) + 0.6 * (1 - Math.pow(1 - flightT, 2.25));
          const pt = evaluateFlightBezier(flightCurve, easedU);
          xPct = clamp(pt.x, 8, 92);
          liftPx = clamp(pt.y, 24, maxFlightLift);
          if (Math.abs(pt.dx) > 2.2) {
            facing = pt.dx >= 0 ? 'right' : 'left';
          }
          forcedFrameIndex = Math.min(13, 4 + Math.floor(flightT * 10));
          const stretchArc = Math.sin(flightT * Math.PI);
          bodyScaleX = 1 + 0.14 * stretchArc;
          bodyScaleY = 1 - 0.09 * stretchArc;
          skewDeg = launchDir * 9 * stretchArc;
        } else {
          // Phase 3: Elastic rubbery recoil & overshoot settle onto target!
          if (!nextRecoilFired) {
            nextRecoilFired = true;
            events.push({
              type: 'float-leap-recoil',
              xPct: flightCurve.x3,
              liftPx: flightCurve.y3,
              facing,
            });
          }
          const recoilT = clamp((rawU - 0.78) / 0.22, 0, 1);
          const overshoot = Math.sin(recoilT * Math.PI) * Math.exp(-recoilT * 1.8) * (1 - recoilT * 0.4);
          xPct = clamp(flightCurve.x3 + (arrDx / arrLen) * overshoot * 3.4, 8, 92);
          liftPx = clamp(flightCurve.y3 + (arrDy / arrLen) * overshoot * 9, 24, maxFlightLift);
          forcedFrameIndex = Math.min(17, 14 + Math.floor(recoilT * 4));
          bodyScaleX = 1 - 0.08 * overshoot;
          bodyScaleY = 1 + 0.09 * overshoot;
          skewDeg = -launchDir * 6 * overshoot;
        }

        if (options.clips['cat-floating-and-curve']) {
          activeClipId = 'cat-floating-and-curve';
        }
        statusLabel = 'Floating Leap';
      } else {
        const easedU = smoothstep01(rawU);
        const pt = evaluateFlightBezier(flightCurve, easedU);
        xPct = clamp(pt.x, 8, 92);
        liftPx = clamp(pt.y, 24, maxFlightLift);
        if (Math.abs(pt.dx) > 2.2) {
          facing = pt.dx >= 0 ? 'right' : 'left';
        }
      }

      const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
      const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const blend = 1 - Math.exp(-safeDt / 70);
      vxPx = vxPx + (instVx - vxPx) * blend;
      vyPx = vyPx + (instVy - vyPx) * blend;

      if (rawU >= 1) {
        // Arrived with elastic settle -> rest serenely in Idle Floating (Front) before drifting again
        xPct = clamp(flightCurve.x3, 8, 92);
        liftPx = clamp(flightCurve.y3, 24, maxFlightLift);
        const normX = clamp((xPct - 50) / 28, -0.96, 0.96);
        flightPhase = facing === 'right' ? Math.asin(normX) : Math.PI - Math.asin(normX);
        cruiseAltitudePx = clamp(liftPx, 42, maxFlightLift - 18);
        hoverHoldMs = 2600;
        flightCurve = null;
        targetXPct = null;
        targetLiftPx = null;
        forcedFrameIndex = null;

        // If this was a one-shot `float-leap` temporary action, return cleanly to previous persistent state!
        if (state.currentAnimation === 'float-leap') {
          if (state.actionQueue.length > 0) {
            const [nextAction, ...restQueue] = state.actionQueue;
            const started = startTemporaryOrReactionNow(
              {
                ...state,
                actionQueue: restQueue,
                xPct,
                liftPx,
                facing,
                flightCurve: null,
                cruiseAltitudePx,
                flightPhase,
                hoverHoldMs,
                elapsedMs: nextElapsedMs,
              },
              nextAction as TemporaryActionName | ReactionAnimationName,
            );
            return {
              ...started,
              lastVfxEvents: [...events, ...started.lastVfxEvents],
            };
          }
          const prevDef = MASCOT_ANIMATIONS[state.previousPersistent];
          const stayIdleFront =
            isFloatAnimation(state.previousPersistent) && Boolean(options.clips['cat-floating']);
          return {
            ...state,
            currentAnimation: state.previousPersistent,
            pendingPersistent: null,
            activeTransition: null,
            transitionQueue: [],
            activeClipId: stayIdleFront ? 'cat-floating' : prevDef.clipId,
            statusLabel: stayIdleFront ? 'Idle Floating (Front)' : prevDef.label,
            frameIndex: 0,
            frameAccum: 0,
            stepRepeatCount: 0,
            stepPlayDir: 1,
            xPct,
            facing,
            targetXPct: null,
            targetLiftPx: null,
            liftPx: isFloatAnimation(state.previousPersistent) ? liftPx : 0,
            vxPx: vxPx * 0.2,
            vyPx: 0,
            bankDeg: 0,
            skewDeg: 0,
            bodyScaleX: 1,
            bodyScaleY: 1,
            elasticTurnMs,
            elasticTurnDir,
            yarnCycleCount,
            yarnHopArc,
            flightCurve: null,
            flightPhase,
            cruiseAltitudePx,
            hoverHoldMs,
            vfxCooldownMs,
            lastVfxEvents: events,
            elapsedMs: nextElapsedMs,
          };
        }
      } else {
        flightCurve = {
          ...flightCurve,
          elapsedMs: nextCurveElapsed,
          launchFired: nextLaunchFired,
          recoilFired: nextRecoilFired,
        };
      }
    } else if (
      state.currentAnimation === 'float-front' ||
      state.currentAnimation === 'float-pointing'
    ) {
      // Idle Floating (Front) & Endless Float Pointing: serene dual-harmonic weightless hover + gentle breathing!
      const isFloatPoint = state.currentAnimation === 'float-pointing';
      const gentleBob =
        Math.sin(nextElapsedMs * 0.0022) * (isFloatPoint ? 6 : 8) +
        Math.sin(nextElapsedMs * 0.0011) * 2.5;
      const desiredLift = clamp(cruiseAltitudePx + gentleBob, 28, maxFlightLift);
      const hoverBlend = 1 - Math.exp(-safeDt / 310);
      liftPx = clamp(liftPx + (desiredLift - liftPx) * hoverBlend, 24, maxFlightLift);
      vxPx = vxPx * Math.exp(-safeDt / 160);
      if (Math.abs(vxPx) < 0.8) vxPx = 0;
      vyPx = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const breath = Math.sin(nextElapsedMs * 0.0026);
      bodyScaleX = 1 - 0.02 * breath;
      bodyScaleY = 1 + 0.022 * breath;
      if (isFloatPoint) {
        activeClipId = options.clips['cat-floating-pointing']
          ? 'cat-floating-pointing'
          : 'cat-floating';
        statusLabel = 'Float Pointing Loop';
      } else {
        activeClipId = options.clips['cat-floating'] ? 'cat-floating' : 'cat-floating-loop';
        statusLabel = 'Idle Floating (Front)';
      }
    } else if (state.currentAnimation === 'float-walk-front') {
      // Airborne Float Walk (Front): cute front-facing aerial footstep glide — strictly floating, NEVER grounded!
      const stepPhase =
        ((state.frameIndex + state.frameAccum) / Math.max(1, frameCount)) * Math.PI * 2;
      if (targetXPct !== null) {
        const destLift = clamp(targetLiftPx ?? cruiseAltitudePx, 28, maxFlightLift);
        const dx = targetXPct - xPct;
        const dy = destLift - liftPx;
        const horizStepPct = ((currentDef.moveSpeedPx * speedFactor * dtSec) / stageWidth) * 100;
        const moveX = Math.abs(dx) <= horizStepPct ? dx : Math.sign(dx) * horizStepPct;
        const liftBlend = 1 - Math.exp(-safeDt / 200);
        xPct = clamp(xPct + moveX, 8, 92);
        liftPx = clamp(liftPx + dy * liftBlend, 24, maxFlightLift);
        if (Math.abs(dx) > 0.6) {
          facing = dx >= 0 ? 'right' : 'left';
        }
        const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
        const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
        vxPx = vxPx + (instVx - vxPx) * (1 - Math.exp(-safeDt / 120));
        vyPx = vyPx + (instVy - vyPx) * (1 - Math.exp(-safeDt / 120));
        if (Math.abs(targetXPct - xPct) <= 1.2 && Math.abs(destLift - liftPx) <= 6) {
          // Arrived cleanly -> settle seamlessly into Idle Floating (Front) with zero pop!
          xPct = clamp(targetXPct, 8, 92);
          liftPx = destLift;
          cruiseAltitudePx = destLift;
          const settled = controllerSetAnimation(
            {
              ...state,
              xPct,
              liftPx,
              cruiseAltitudePx,
              facing,
              vxPx: vxPx * 0.25,
              vyPx: 0,
              targetXPct: null,
              targetLiftPx: null,
              elapsedMs: nextElapsedMs,
            },
            'float-front',
            { force: true },
          );
          return settled;
        }
      } else {
        // Gentle front-facing aerial patrol across the sky
        flightPhase += dtSec * 0.24 * speedFactor;
        const desiredX = 50 + Math.sin(flightPhase) * 26;
        const waveY =
          Math.sin(flightPhase * 2) * 10 + Math.cos(flightPhase * 1.1) * 4.5;
        const desiredLift = clamp(cruiseAltitudePx + waveY, 30, maxFlightLift);
        const glideBlend = 1 - Math.exp(-safeDt / 340);
        xPct = clamp(xPct + (desiredX - xPct) * glideBlend, 8, 92);
        liftPx = clamp(liftPx + (desiredLift - liftPx) * glideBlend, 24, maxFlightLift);
        const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
        const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
        vxPx = vxPx + (instVx - vxPx) * (1 - Math.exp(-safeDt / 140));
        vyPx = vyPx + (instVy - vyPx) * (1 - Math.exp(-safeDt / 140));
        if (Math.abs(vxPx) > 8) {
          facing = vxPx >= 0 ? 'right' : 'left';
        }
      }
      bodyScaleY = 1 + 0.016 * Math.abs(Math.sin(stepPhase));
      bodyScaleX = 1 - 0.01 * Math.abs(Math.sin(stepPhase));
      skewDeg = clamp((vxPx / 160) * 2.8, -3, 3);
      activeClipId = options.clips['cat-walk-front-small']
        ? 'cat-walk-front-small'
        : 'cat-floating';
      statusLabel = 'Float Walk (Front)';
    } else if (hoverHoldMs > 0) {
      // Post-leap serene weightless hover in front-facing idle before resuming Floating Walk!
      hoverHoldMs = Math.max(0, hoverHoldMs - safeDt * speedFactor);
      const gentleBob =
        Math.sin(nextElapsedMs * 0.0022) * 8 + Math.sin(nextElapsedMs * 0.0011) * 3;
      const desiredLift = clamp(cruiseAltitudePx + gentleBob, 28, maxFlightLift);
      const hoverBlend = 1 - Math.exp(-safeDt / 310);
      liftPx = clamp(liftPx + (desiredLift - liftPx) * hoverBlend, 24, maxFlightLift);
      vxPx = vxPx * Math.exp(-safeDt / 160);
      vyPx = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const breath = Math.sin(nextElapsedMs * 0.0026);
      bodyScaleX = 1 - 0.02 * breath;
      bodyScaleY = 1 + 0.022 * breath;
      if (state.currentAnimation === 'float' && options.clips['cat-floating']) {
        activeClipId = 'cat-floating';
        statusLabel = 'Idle Floating (Front)';
      }
    } else {
      // Floating Walk: calm, silky side-to-side aerial ribbon glide with smooth unhurried 4-limb paddling!
      flightPhase += dtSec * 0.28 * speedFactor;
      const desiredX = 50 + Math.sin(flightPhase) * 28;
      const waveY =
        Math.sin(flightPhase * 2) * 14 +
        Math.cos(flightPhase * 1.1) * 7;
      const desiredLift = clamp(cruiseAltitudePx + waveY, 30, maxFlightLift);

      // Extra-smooth critically-damped levitation onto the gentle ribbon
      const glideBlend = 1 - Math.exp(-safeDt / 380);
      xPct = clamp(xPct + (desiredX - xPct) * glideBlend, 8, 92);
      liftPx = clamp(liftPx + (desiredLift - liftPx) * glideBlend, 24, maxFlightLift);

      const instVx = (((xPct - prevX) / 100) * stageWidth) / Math.max(0.004, dtSec);
      const instVy = (liftPx - prevLift) / Math.max(0.004, dtSec);
      const velBlend = 1 - Math.exp(-safeDt / 150);
      vxPx = vxPx + (instVx - vxPx) * velBlend;
      vyPx = vyPx + (instVy - vyPx) * velBlend;

      if (Math.abs(vxPx) > 10) {
        const nextFloatFacing: 'left' | 'right' = vxPx >= 0 ? 'right' : 'left';
        if (nextFloatFacing !== facing) {
          elasticTurnMs = 340;
          elasticTurnDir = nextFloatFacing === 'right' ? 1 : -1;
        }
        facing = nextFloatFacing;
      }
      const swimBreath = Math.sin(nextElapsedMs * 0.003);
      bodyScaleX = 1 + 0.022 * swimBreath;
      bodyScaleY = 1 - 0.018 * swimBreath;
      skewDeg = clamp((vxPx / 140) * 3.5, -4, 4);
      if (state.currentAnimation === 'float') {
        activeClipId = 'cat-floating-loop';
        statusLabel = 'Floating Walk';
      }
    }

    // Apply elastic C-curve turn recoil during airborne direction changes
    if (elasticTurnMs > 0 && !flightCurve) {
      const t = 1 - elasticTurnMs / 360;
      const wave = Math.sin(t * Math.PI * 1.35) * Math.exp(-t * 2.2);
      skewDeg += elasticTurnDir * wave * 10.5;
      bodyScaleX += wave * 0.1;
      bodyScaleY -= wave * 0.06;
    }

    // Expressive banking during elastic leap, serene calm pitch during float-walk, level during idle-front / float-walk-front / float-pointing
    if (
      (state.currentAnimation === 'float-front' ||
        state.currentAnimation === 'float-walk-front' ||
        state.currentAnimation === 'float-pointing') &&
      !flightCurve
    ) {
      bankDeg = bankDeg * Math.exp(-safeDt / 140);
      if (Math.abs(bankDeg) < 0.1) bankDeg = 0;
    } else {
      const maxBank = flightCurve?.elasticLeap ? 17 : 8.5;
      const climbDiv = flightCurve?.elasticLeap ? 140 : 180;
      const signedClimbRatio = (facing === 'right' ? -1 : 1) * clamp(vyPx / climbDiv, -1, 1);
      const targetBankDeg = clamp(signedClimbRatio * maxBank, -maxBank, maxBank);
      bankDeg = bankDeg + (targetBankDeg - bankDeg) * (1 - Math.exp(-safeDt / 160));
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
        accent: false,
      });
      vfxCooldownMs = isSwooping
        ? 260
        : state.currentAnimation === 'float-front' || state.currentAnimation === 'float-pointing'
          ? 580
          : 420;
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
    let signedPivotOverride: number | null = null;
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
          // Matches airborne exit speed (215 px/s) -> cushions smoothly to 0 over first 52% of landing!
          const absorb = 1 - smoothstep01(progress01 / 0.52);
          targetAbsSpeedPx = 215 * absorb * absorb;
          break;
        }
        case 'cat-landing-to-walking': {
          targetAbsSpeedPx = 215 - (215 - 98) * smoothstep01(progress01 / 0.65);
          break;
        }
        case 'cat-landing-to-running': {
          targetAbsSpeedPx = 215 + (245 - 215) * smoothstep01(progress01 / 0.65);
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
            progress01 < 0.52 ? 0 : 305 * smoothstep01((progress01 - 0.52) / 0.48);
          break;
        case 'cat-running-to-jumping':
          targetAbsSpeedPx = 245 + 60 * smoothstep01(progress01 / 0.8);
          break;
        case 'cat-jumping-cycle':
          // Starts at exact 305 (matching takeoff!) and glides smoothly to 215 (matching landing!)
          targetAbsSpeedPx = 305 - 90 * smoothstep01(progress01);
          break;
        case 'cat-floating-to-running':
          targetAbsSpeedPx = 245 * smoothstep01(progress01 / 0.65);
          break;
        case 'cat-walk-pivot': {
          // Stretchy 20f C-curve walk pivot with dynamic elastic C-stretch deformation!
          const pivotDir = facing === 'right' ? 1 : -1;
          if (progress01 < 0.44) {
            const u = progress01 / 0.44;
            const brake = 1 - smoothstep01(u);
            signedPivotOverride = 92 * Math.pow(brake, 1.5);
            const bend = Math.sin(u * Math.PI);
            skewDeg = pivotDir * 9.5 * bend;
            bodyScaleX = 1 + 0.08 * bend - 0.1 * Math.pow(u, 2);
            bodyScaleY = 1 + 0.06 * Math.pow(u, 1.5);
            bankDeg = -pivotDir * 3.5 * bend;
          } else if (progress01 < 0.56) {
            const u = (progress01 - 0.44) / 0.12;
            signedPivotOverride = 0;
            const whip = Math.cos(u * Math.PI);
            skewDeg = pivotDir * 11 * whip;
            bodyScaleX = 0.89 + 0.24 * Math.sin(u * Math.PI);
            bodyScaleY = 1.07 - 0.12 * Math.sin(u * Math.PI);
            bankDeg = -pivotDir * 4.5 * whip;
          } else {
            const u = (progress01 - 0.56) / 0.44;
            const exitRamp = smoothstep01(u);
            signedPivotOverride = -86 * exitRamp;
            const recoil = Math.sin(u * Math.PI) * (1 - u * 0.45);
            skewDeg = -pivotDir * 8.5 * recoil;
            bodyScaleX = 1 + 0.11 * recoil;
            bodyScaleY = 1 - 0.06 * recoil;
            bankDeg = pivotDir * 2.8 * recoil;
          }
          break;
        }
        case 'cat-run-pivot': {
          // Stretchy 20f C-curve run skid-pivot with dramatic elastic whip & C-arc stretch!
          const pivotDir = facing === 'right' ? 1 : -1;
          if (progress01 < 0.44) {
            const u = progress01 / 0.44;
            const brake = 1 - smoothstep01(u);
            signedPivotOverride = 215 * Math.pow(brake, 1.45);
            const bend = Math.sin(u * Math.PI);
            skewDeg = pivotDir * 14 * bend;
            bodyScaleX = 1 + 0.1 * bend - 0.14 * Math.pow(u, 2);
            bodyScaleY = 1 + 0.08 * Math.pow(u, 1.4);
            bankDeg = -pivotDir * 5.5 * bend;
          } else if (progress01 < 0.56) {
            const u = (progress01 - 0.44) / 0.12;
            signedPivotOverride = 0;
            const whip = Math.cos(u * Math.PI);
            skewDeg = pivotDir * 15.5 * whip;
            bodyScaleX = 0.86 + 0.3 * Math.sin(u * Math.PI);
            bodyScaleY = 1.1 - 0.15 * Math.sin(u * Math.PI);
            bankDeg = -pivotDir * 6.5 * whip;
          } else {
            const u = (progress01 - 0.56) / 0.44;
            const exitRamp = smoothstep01(u);
            signedPivotOverride = -195 * exitRamp;
            const recoil = Math.sin(u * Math.PI) * (1 - u * 0.4);
            skewDeg = -pivotDir * 12.5 * recoil;
            bodyScaleX = 1 + 0.15 * recoil;
            bodyScaleY = 1 - 0.08 * recoil;
            bankDeg = pivotDir * 4.2 * recoil;
          }
          break;
        }
        case 'cat-stretching': {
          // Subtle luxurious extra elongation during Big Stretch while anchored cleanly on floor!
          const stretchBell = Math.sin(progress01 * Math.PI);
          bodyScaleX = 1 + 0.048 * stretchBell;
          bodyScaleY = 1 - 0.02 * stretchBell;
          targetAbsSpeedPx = 0;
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
        case 'cat-float-walk-to-front': {
          // Gentle airborne turn deceleration into Front Idle (or smooth launch acceleration in reverse)
          const turnProg = state.activeTransition.reverse ? 1 - progress01 : progress01;
          targetAbsSpeedPx = state.activeTransition.reverse
            ? 24 * smoothstep01(turnProg)
            : 24 * (1 - smoothstep01(turnProg));
          break;
        }
        default:
          targetAbsSpeedPx = state.activeTransition.moveSpeedPx;
          break;
      }
    } else if (state.currentAnimation === 'walk') {
      // Plush procedural 4-beat stride buoyancy & subtle forward momentum lean for silky walking!
      const stridePhase = ((state.frameIndex + state.frameAccum) / Math.max(1, frameCount)) * Math.PI * 4;
      const walkDir = facing === 'right' ? 1 : -1;
      bodyScaleY = 1 + 0.022 * Math.sin(stridePhase);
      bodyScaleX = 1 - 0.014 * Math.sin(stridePhase);
      skewDeg = walkDir * 1.4 * Math.cos(stridePhase);
    }

    // Apply responsive elastic C-curve recoil when rapidly reversing direction in non-pivot states
    if (
      elasticTurnMs > 0 &&
      state.activeTransition?.clipId !== 'cat-walk-pivot' &&
      state.activeTransition?.clipId !== 'cat-run-pivot'
    ) {
      const t = 1 - elasticTurnMs / 300;
      const wave = Math.sin(t * Math.PI * 1.4) * Math.exp(-t * 2.5);
      skewDeg += elasticTurnDir * wave * 9.5;
      bodyScaleX += wave * 0.09;
      bodyScaleY -= wave * 0.055;
    }

    const dir = facing === 'right' ? 1 : -1;
    const speedFactor = clamp(state.speed, 0.25, 4);
    const desiredVxPx =
      signedPivotOverride !== null
        ? dir * signedPivotOverride * speedFactor
        : dir * targetAbsSpeedPx * speedFactor;

    // Critically-damped velocity smoothing prevents ANY instantaneous velocity snap/jolt!
    const isPlanted = signedPivotOverride !== null ? Math.abs(signedPivotOverride) <= 0.5 : targetAbsSpeedPx <= 0.5;
    const tauMs = isPlanted ? 48 : state.activeTransition ? 58 : 78;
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
      const brakeLeadPct = clamp((brakeLeadPx / stageWidth) * 100, 1.4, 13.5);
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
    const isReverseStep = Boolean(state.activeTransition.reverse);
    const prevIdx = clamp(state.frameIndex, 0, frameCount - 1);
    const repeat = state.activeTransition.repeatSection;
    let nextIdx = prevIdx;
    let nextRepeatCount = state.stepRepeatCount;
    let nextPlayDir: 1 | -1 = state.stepPlayDir;

    if (isReverseStep) {
      nextIdx = prevIdx - wholeSteps;
    } else if (repeat && frameCount >= 4 && wholeSteps > 0) {
      const loopStartIdx = clamp(Math.floor(repeat.startFrac * (frameCount - 1)), 0, frameCount - 2);
      const loopEndIdx = clamp(
        Math.floor(repeat.endFrac * (frameCount - 1)),
        loopStartIdx + 1,
        frameCount - 1,
      );
      for (let s = 0; s < wholeSteps; s++) {
        nextIdx += nextPlayDir;
        if (repeat.pingPong) {
          if (nextPlayDir === 1 && nextIdx >= loopEndIdx && nextRepeatCount < repeat.count) {
            nextIdx = loopEndIdx;
            nextPlayDir = -1;
          } else if (nextPlayDir === -1 && nextIdx <= loopStartIdx) {
            nextIdx = loopStartIdx;
            nextPlayDir = 1;
            nextRepeatCount++;
          }
        } else {
          if (nextIdx > loopEndIdx && nextRepeatCount < repeat.count) {
            nextIdx = loopStartIdx;
            nextRepeatCount++;
            // In play-yarn one-shot action, launch the yarn ball over to the other side on the 2nd beat!
            if (
              state.activeTransition.clipId === 'cat-playing-yarn-ball' &&
              nextRepeatCount === 1 &&
              !yarnHopArc
            ) {
              yarnHopArc = buildYarnHopArc(xPct, facing);
              events.push({
                type: 'yarn-hop',
                xPct: yarnHopArc.fromXPct,
                targetXPct: yarnHopArc.toXPct,
                liftPx: 0,
                facing,
              });
            }
          }
        }
      }
    } else {
      nextIdx = prevIdx + wholeSteps;
    }

    // Trigger mid-clip impacts (C-curve pivot whip, pounce strike, startled touchdown, hop bounces)
    if (
      (state.activeTransition.clipId === 'cat-walk-pivot' ||
        state.activeTransition.clipId === 'cat-run-pivot') &&
      prevIdx < Math.floor(frameCount * 0.44) &&
      nextIdx >= Math.floor(frameCount * 0.44)
    ) {
      events.push({
        type: 'pivot-curve',
        xPct,
        liftPx: 0,
        facing,
        intensity: state.activeTransition.clipId === 'cat-run-pivot' ? 1.15 : 0.7,
      });
    }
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
      !isFloatAnimation(state.previousPersistent) &&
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

    if (isReverseStep ? nextIdx < 0 : nextIdx >= frameCount) {
      const flippedFromStep = Boolean(state.activeTransition.flipsOnComplete);
      const postStepFacing = flippedFromStep
        ? facing === 'right'
          ? 'left'
          : 'right'
        : facing;
      // Preserve smooth bidirectional exit momentum out of the 20f C-curve pivot!
      const postStepVx = flippedFromStep
        ? Math.abs(vxPx) > 25 && Math.sign(vxPx) === (postStepFacing === 'right' ? 1 : -1)
          ? vxPx
          : (postStepFacing === 'right' ? 1 : -1) *
            (state.pendingPersistent === 'run' ? 185 : 82)
        : vxPx;

      // Advance to next queued transition step if any
      if (state.transitionQueue.length > 0) {
        const [nextStep, ...restSteps] = state.transitionQueue;

        // If transitioning from grounded ascent into a `float-leap` action, launch the elastic Bezier leap!
        if (
          state.currentAnimation === 'float-leap' &&
          nextStep.clipId === 'cat-floating-and-curve'
        ) {
          const curve = buildAutoLeapCurve(
            { ...state, xPct, liftPx: Math.max(54, cruiseAltitudePx), facing: postStepFacing },
            maxFlightLift,
          );
          const leapFacing: 'left' | 'right' = curve.x3 >= curve.x0 ? 'right' : 'left';
          return {
            ...state,
            activeTransition: null,
            transitionQueue: [],
            activeClipId: 'cat-floating-and-curve',
            statusLabel: 'Floating Leap',
            frameIndex: 0,
            frameAccum: 0,
            stepRepeatCount: 0,
            stepPlayDir: 1,
            xPct,
            facing: leapFacing,
            liftPx: Math.max(54, cruiseAltitudePx),
            skewDeg: 0,
            bodyScaleX: 1,
            bodyScaleY: 1,
            elasticTurnMs,
            elasticTurnDir,
            yarnCycleCount,
            yarnHopArc: null,
            flightCurve: curve,
            cruiseAltitudePx: curve.y3,
            hoverHoldMs: 0,
            lastVfxEvents: [
              ...events,
              {
                type: 'float-wisp',
                xPct,
                liftPx: Math.max(54, cruiseAltitudePx),
                facing: leapFacing,
                vxPx: (curve.x3 - curve.x0) * 6,
                vyPx: curve.y3 - curve.y0,
                accent: true,
              },
            ],
            elapsedMs: nextElapsedMs,
          };
        }

        if (nextStep.isJumpArc === 'airborne') {
          events.push({ type: 'jump-takeoff', xPct, liftPx: 12, facing: postStepFacing });
        } else if (nextStep.isJumpArc === 'landing') {
          events.push({ type: 'land-impact', xPct, liftPx: 0, facing: postStepFacing, intensity: 1.15 });
        }

        const nextStepFrameCount = Math.max(
          1,
          options.clips[nextStep.clipId]?.frames.length ?? frameCount,
        );
        const nextStepStartFrame = nextStep.reverse
          ? Math.min(nextStepFrameCount - 1, nextStep.startFrameIndex ?? nextStepFrameCount - 1)
          : (nextStep.startFrameIndex ?? 0);

        return {
          ...state,
          activeTransition: nextStep,
          transitionQueue: restSteps,
          activeClipId: nextStep.clipId,
          statusLabel: nextStep.label,
          frameIndex: nextStepStartFrame,
          frameAccum: 0,
          stepRepeatCount: 0,
          stepPlayDir: 1,
          xPct,
          facing: postStepFacing,
          targetXPct,
          targetLiftPx,
          liftPx: computeStepLiftPx(
            nextStep,
            state.currentAnimation,
            state.previousPersistent,
            nextStepStartFrame,
            nextStepFrameCount,
            liftPx,
            cruiseAltitudePx,
            nextElapsedMs,
          ),
          vxPx: postStepVx,
          vyPx,
          bankDeg,
          skewDeg,
          bodyScaleX,
          bodyScaleY,
          elasticTurnMs,
          elasticTurnDir,
          yarnCycleCount,
          yarnHopArc,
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
        const startLift = enteringFloat ? Math.max(48, liftPx || cruiseAltitudePx) : 0;

        // If descending from float to ground, fire a soft landing dust cloud!
        if (
          state.activeTransition.clipId === 'cat-floating-to-idle' ||
          state.activeTransition.clipId === 'cat-floating-to-idle-descent' ||
          state.activeTransition.clipId === 'cat-floating-to-running'
        ) {
          events.push({ type: 'land-impact', xPct, liftPx: 0, facing: postStepFacing, intensity: 0.72 });
        }

        // If user clicked a sky point while entering float, start the elastic Bezier leap right after ascent!
        const postAscentCurve =
          enteringFloat && targetXPct !== null
            ? buildFlightBezierCurve(
                xPct,
                startLift,
                targetXPct,
                targetLiftPx ?? cruiseAltitudePx,
                maxFlightLift,
                true,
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
          activeClipId: postAscentCurve ? 'cat-floating-and-curve' : targetDef.clipId,
          statusLabel: postAscentCurve ? 'Floating Leap' : targetDef.label,
          frameIndex: 0,
          frameAccum: 0,
          stepRepeatCount: 0,
          stepPlayDir: 1,
          xPct,
          facing: postStepFacing,
          targetXPct,
          targetLiftPx,
          liftPx: startLift,
          vxPx: postStepVx,
          vyPx,
          bankDeg: 0,
          skewDeg: 0,
          bodyScaleX: 1,
          bodyScaleY: 1,
          elasticTurnMs: flippedFromStep ? 160 : 0,
          elasticTurnDir: postStepFacing === 'right' ? 1 : -1,
          yarnCycleCount: 0,
          yarnHopArc: null,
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
            liftPx,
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

      // Automatically return to the previous persistent animation (preserving altitude if floating!)
      const prevDef = MASCOT_ANIMATIONS[state.previousPersistent];
      const returnAirborne = isFloatAnimation(state.previousPersistent);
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
        stepRepeatCount: 0,
        stepPlayDir: 1,
        xPct,
        facing: finalFacing,
        targetXPct,
        targetLiftPx,
        liftPx: returnAirborne ? Math.max(42, liftPx || (prevDef.hoverLiftPx ?? 74)) : 0,
        vxPx: flippedFromStep || currentDef.flipsOnComplete ? postStepVx : vxPx,
        vyPx,
        bankDeg: 0,
        skewDeg: 0,
        bodyScaleX: 1,
        bodyScaleY: 1,
        elasticTurnMs: flippedFromStep || currentDef.flipsOnComplete ? 160 : 0,
        elasticTurnDir: finalFacing === 'right' ? 1 : -1,
        // 8-frame (~130ms @ 60fps) damped spring settling micro-bridge back into Idle/persistent loop!
        bridgePhase: 'settle',
        bridgeElapsedMs: 0,
        bridgeDurationMs: 130,
        yarnCycleCount: 0,
        yarnHopArc: null,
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
      stepRepeatCount: nextRepeatCount,
      stepPlayDir: nextPlayDir,
      xPct,
      facing,
      targetXPct,
      targetLiftPx,
      liftPx: computeStepLiftPx(
        state.activeTransition,
        state.currentAnimation,
        state.previousPersistent,
        nextIdx + nextAccum,
        frameCount,
        liftPx,
        cruiseAltitudePx,
        nextElapsedMs,
      ),
      vxPx,
      vyPx,
      bankDeg,
      skewDeg,
      bodyScaleX,
      bodyScaleY,
      elasticTurnMs,
      elasticTurnDir,
      bridgePhase,
      bridgeElapsedMs,
      bridgeDurationMs,
      yarnCycleCount,
      yarnHopArc,
      flightCurve,
      flightPhase,
      cruiseAltitudePx,
      hoverHoldMs,
      vfxCooldownMs,
      lastVfxEvents: events,
      elapsedMs: nextElapsedMs,
    };
  }

  // Case B: Persistent looping animation (or elastic flightCurve leap)
  if (state.actionQueue.length > 0 && !flightCurve) {
    const [nextAction, ...restQueue] = state.actionQueue;
    return startTemporaryOrReactionNow(
      {
        ...state,
        actionQueue: restQueue,
        xPct,
        liftPx,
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
  let nextIdx: number;
  if (forcedFrameIndex !== null) {
    nextIdx = clamp(forcedFrameIndex, 0, targetFrameCount - 1);
  } else {
    const [loopStart, loopEnd] = targetClip?.loopRange ?? [0, targetFrameCount - 1];
    const clampedStart = clamp(loopStart, 0, targetFrameCount - 1);
    const clampedEnd = clamp(loopEnd, clampedStart, targetFrameCount - 1);
    const loopLen = Math.max(1, clampedEnd - clampedStart + 1);
    const offset = Math.max(0, (state.frameIndex % targetFrameCount) - clampedStart);
    nextIdx = clampedStart + ((offset + wholeSteps) % loopLen);

    // In persistent Yarn Ball mode, periodically bounce the yarn ball over to the other side!
    if (
      state.currentAnimation === 'yarn-ball' &&
      wholeSteps > 0 &&
      offset + wholeSteps >= loopLen
    ) {
      yarnCycleCount += 1;
      if (yarnCycleCount % 2 === 0 && !yarnHopArc) {
        yarnHopArc = buildYarnHopArc(xPct, facing);
        events.push({
          type: 'yarn-hop',
          xPct: yarnHopArc.fromXPct,
          targetXPct: yarnHopArc.toXPct,
          liftPx: 0,
          facing,
        });
      }
    }

    // In persistent Page Builder mode, rotate smoothly across all 4 builder tool variations!
    if (
      state.currentAnimation === 'page-builder' &&
      wholeSteps > 0 &&
      offset + wholeSteps >= loopLen
    ) {
      const builderSequence: ReadonlyArray<{ clipId: string; label: string }> = [
        { clipId: 'cat-page-builder', label: 'Page Builder · Hammer' },
        { clipId: 'cat-page-builder-wrench', label: 'Page Builder · Wrench' },
        { clipId: 'cat-page-builder-screwdriver', label: 'Page Builder · Screwdriver' },
        { clipId: 'cat-page-builder-saw', label: 'Page Builder · Saw' },
      ];
      const curIdx = Math.max(
        0,
        builderSequence.findIndex((entry) => entry.clipId === activeClipId),
      );
      for (let step = 1; step <= builderSequence.length; step++) {
        const candidate = builderSequence[(curIdx + step) % builderSequence.length];
        if (options.clips[candidate.clipId]) {
          activeClipId = candidate.clipId;
          statusLabel = candidate.label;
          nextIdx = 0;
          break;
        }
      }
    }
  }

  return {
    ...state,
    activeClipId,
    statusLabel,
    frameIndex: nextIdx,
    frameAccum: forcedFrameIndex !== null ? 0 : nextAccum,
    stepRepeatCount: 0,
    stepPlayDir: 1,
    xPct,
    facing,
    targetXPct,
    targetLiftPx,
    liftPx: isCurvyFloating ? liftPx : 0,
    vxPx,
    vyPx,
    bankDeg,
    skewDeg,
    bodyScaleX,
    bodyScaleY,
    elasticTurnMs,
    elasticTurnDir,
    bridgePhase,
    bridgeElapsedMs,
    bridgeDurationMs,
    yarnCycleCount,
    yarnHopArc,
    flightCurve,
    flightPhase,
    cruiseAltitudePx,
    hoverHoldMs,
    vfxCooldownMs,
    lastVfxEvents: events,
    elapsedMs: nextElapsedMs,
  };
}

export type MascotClickResponse =
  | { kind: 'action'; action: TemporaryActionName | ReactionAnimationName }
  | { kind: 'fly-away'; targetXPct: number; targetLiftPx: number };

const FLOATING_CLICK_CYCLE: ReadonlyArray<'float-twirl' | 'fly-away' | 'float-front-play' | 'float-front-stretch' | 'float-stretch'> = [
  'float-twirl',
  'fly-away',
  'float-front-play',
  'float-front-stretch',
  'fly-away',
  'float-stretch',
];

const GROUNDED_CLICK_CYCLE: ReadonlyArray<TemporaryActionName | ReactionAnimationName> = [
  'purr',
  'annoyed',
  'belly-rub',
  'curious',
  'bat-sway',
  'roll-over',
  'hop',
  'startled-jump',
  'sneeze-shake',
];

/**
 * Context-aware click response picker:
 * - When floating (airborne), clicking the cat triggers ONLY zero-gravity floating reactions
 *   (Float Twirl, Float Play, Float Stretch) OR playfully darting/running away across the sky!
 * - When grounded, clicking the cat triggers playful grounded reactions (Purr, Belly Rub,
 *   Curious, Bat Swat, Roll Over, Hop, Startled, Sneeze; or a relieving Stretch when waking from sleep).
 */
export function pickMascotClickResponse(
  state: Pick<MascotControllerState, 'currentAnimation' | 'pendingPersistent' | 'previousPersistent' | 'liftPx' | 'xPct'>,
  clickIndex: number,
): MascotClickResponse {
  const isAirborne =
    isFloatAnimation(state.currentAnimation) ||
    (state.pendingPersistent !== null && isFloatAnimation(state.pendingPersistent)) ||
    state.liftPx > 18;

  if (isAirborne) {
    const pick = FLOATING_CLICK_CYCLE[Math.abs(clickIndex) % FLOATING_CLICK_CYCLE.length];
    if (pick === 'fly-away') {
      // Playfully dart away across the sky to the opposite side of the stage!
      const goRight = state.xPct < 50;
      const targetXPct = goRight ? 78 + (clickIndex % 2) * 8 : 16 + (clickIndex % 2) * 8;
      const targetLiftPx = 76 + ((clickIndex * 19) % 34);
      return { kind: 'fly-away', targetXPct, targetLiftPx };
    }
    return { kind: 'action', action: pick };
  }

  if (state.currentAnimation === 'sleep') {
    return { kind: 'action', action: 'stretch' };
  }

  const groundedPick = GROUNDED_CLICK_CYCLE[Math.abs(clickIndex) % GROUNDED_CLICK_CYCLE.length];
  return { kind: 'action', action: groundedPick };
}

/**
 * Pure rapid-click overload detector: returns true when the user has clicked the mascot
 * at least `threshold` times (default 5) within `windowMs` (default 1500ms), triggering
 * the Dizzy / Overload Wobble animation.
 */
export function shouldTriggerDizzyOverload(
  recentClickTimestampsMs: readonly number[],
  nowMs: number,
  windowMs = 1500,
  threshold = 5,
): boolean {
  let count = 0;
  const cutoff = nowMs - windowMs;
  for (let i = 0; i < recentClickTimestampsMs.length; i++) {
    if (recentClickTimestampsMs[i] >= cutoff && recentClickTimestampsMs[i] <= nowMs) {
      count++;
    }
  }
  return count >= threshold;
}


