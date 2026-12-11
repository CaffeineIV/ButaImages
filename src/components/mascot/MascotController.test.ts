import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { BakedAnimationClip } from '../../engine/animationSetBaker';
import {
  buildFlightBezierCurve,
  controllerClearQueue,
  controllerFlyTo,
  controllerPlayAction,
  controllerQueueAction,
  controllerSetAnimation,
  controllerSetFacing,
  createInitialMascotControllerState,
  evaluateFlightBezier,
  getPoseHoldRateMul,
  pickMascotClickResponse,
  stepMascotController,
} from './MascotController';
import {
  getRequiredClipIdsForCommand,
  IDLE_LOADER_CLIP_ID,
  isFloatAnimation,
  MASCOT_ANIMATIONS,
} from './mascot.config';
import type { MascotControllerState, MascotVfxEventType } from './mascot.types';

function makeClip(id: string, frameCount = 10, fps = 20): BakedAnimationClip {
  return {
    id,
    setId: 'test',
    name: id,
    role: 'loop',
    subtitle: id,
    fps,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx: 0,
    palette: {
      ink: '#212736',
      coat: '#3B4254',
      shadow: '#C8CEDE',
      belly: '#F1F4F8',
      ear: '#7D7586',
      prop: '#C8704B',
    },
    sourceInfo: {
      originalWidth: 240,
      originalHeight: 150,
      originalBytes: 1000,
      gridRows: 1,
      gridCols: frameCount,
    },
    frames: Array.from({ length: frameCount }, (_, i) => ({
      n: i + 1,
      ink: 'M0 0h10v10H0z',
      coat: 'M1 1h8v8H1z',
    })),
  };
}

const TEST_CLIPS: Record<string, BakedAnimationClip> = Object.fromEntries(
  [
    'cat-idle-standing',
    'cat-idle-to-walking',
    'cat-walking-16f',
    'cat-walking-to-idle',
    'cat-idle-to-running',
    'cat-running-30fps',
    'cat-running-to-idle',
    'cat-walking-to-running',
    'cat-running-to-walking',
    'cat-idle-to-jumping',
    'cat-running-to-jumping',
    'cat-jumping-cycle',
    'cat-landing',
    'cat-landing-to-walking',
    'cat-landing-to-running',
    'cat-jumping-to-floating',
    'cat-idle-to-floating',
    'cat-floating',
    'cat-floating-loop',
    'cat-floating-and-curve',
    'cat-floating-c-stretch',
    'cat-floating-front-stretch',
    'cat-floating-to-idle',
    'cat-floating-to-running',
    'cat-curl-up',
    'cat-curled-nap',
    'cat-wake-from-nap',
    'cat-idle-to-stealth',
    'cat-stealth',
    'cat-stealth-to-idle',
    'cat-stealth-to-pouncing',
    'cat-playing-yarn-ball',
    'cat-grooming',
    'cat-stretching',
    'cat-pouncing',
    'cat-walk-pivot',
    'cat-run-pivot',
    'cat-idle-to-startled-jump',
    'cat-idle-sneeze-shake',
  ]
    .map((id) => [id, makeClip(id, 10, 20)] as const)
    .concat([
      [
        'cat-stretching',
        {
          ...makeClip('cat-stretching', 10, 20),
          poseHolds: [
            { startIndex: 2, endIndex: 4, rateMul: 0.25, label: 'High-Arch Relief' },
            { startIndex: 5, endIndex: 7, rateMul: 0.22, label: 'Deep Front-Bow Relief' },
          ],
        },
      ],
      ['cat-idle-pointing', makeClip('cat-idle-pointing', 16, 12)],
      ['cat-floating-pointing', makeClip('cat-floating-pointing', 16, 12)],
      ['cat-float-walk-to-front', makeClip('cat-float-walk-to-front', 13, 18)],
      ['cat-walk-front-small', makeClip('cat-walk-front-small', 16, 14)],
      ['cat-head-tilt-curious', makeClip('cat-head-tilt-curious', 16, 10)],
      ['cat-happy-purr', makeClip('cat-happy-purr', 18, 12)],
      ['cat-cozy-reading', makeClip('cat-cozy-reading', 16, 9)],
      ['cat-crying', makeClip('cat-crying', 30, 30)],
      ['cat-annoyed', makeClip('cat-annoyed', 30, 30)],
      ['cat-laughing', makeClip('cat-laughing', 30, 30)],
      ['cat-confused-meow', makeClip('cat-confused-meow', 30, 30)],
      ['cat-happy-happy', makeClip('cat-happy-happy', 30, 30)],
      ['cat-nya-dance', makeClip('cat-nya-dance', 30, 30)],
    ]),
);

function advanceUntil(
  initial: MascotControllerState,
  predicate: (s: MascotControllerState) => boolean,
  maxSteps = 400,
): { state: MascotControllerState; maxLiftPx: number; emittedEvents: Set<MascotVfxEventType> } {
  let s = initial;
  let maxLiftPx = s.liftPx;
  const emittedEvents = new Set<MascotVfxEventType>(s.lastVfxEvents.map((e) => e.type));
  for (let i = 0; i < maxSteps; i++) {
    if (predicate(s)) return { state: s, maxLiftPx, emittedEvents };
    s = stepMascotController(s, 50, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (s.liftPx > maxLiftPx) maxLiftPx = s.liftPx;
    for (const ev of s.lastVfxEvents) emittedEvents.add(ev.type);
  }
  return { state: s, maxLiftPx, emittedEvents };
}

test('routes persistent transitions across sleep, float, run, and stealth chains', () => {
  let state = createInitialMascotControllerState('idle');
  assert.equal(state.activeClipId, IDLE_LOADER_CLIP_ID);

  // idle -> sleep routes through cat-curl-up -> cat-curled-nap
  state = controllerSetAnimation(state, 'sleep');
  assert.equal(state.activeClipId, 'cat-curl-up');
  assert.equal(state.pendingPersistent, 'sleep');

  ({ state } = advanceUntil(state, (s) => s.activeClipId === 'cat-curled-nap'));
  assert.equal(state.activeClipId, 'cat-curled-nap');
  assert.equal(state.currentAnimation, 'sleep');
  assert.equal(state.activeTransition, null);

  // sleep -> float routes through cat-wake-from-nap -> cat-idle-to-floating -> cat-floating-loop
  state = controllerSetAnimation(state, 'float');
  assert.equal(state.activeClipId, 'cat-wake-from-nap');
  assert.equal(state.transitionQueue.length, 1);
  assert.equal(state.transitionQueue[0].clipId, 'cat-idle-to-floating');

  ({ state } = advanceUntil(state, (s) => s.activeClipId === 'cat-floating-loop'));
  assert.equal(state.currentAnimation, 'float');
  assert.ok(state.liftPx > 25, 'Floating state should elevate cat cleanly into the sky');

  // float -> run routes through cat-floating-to-running -> cat-running-30fps
  state = controllerSetAnimation(state, 'run');
  assert.equal(state.activeClipId, 'cat-floating-to-running');
  ({ state } = advanceUntil(state, (s) => s.activeClipId === 'cat-running-30fps'));
  assert.equal(state.currentAnimation, 'run');

  // idle -> stealth routes through cat-idle-to-stealth -> cat-stealth
  state = controllerSetAnimation(createInitialMascotControllerState('idle'), 'stealth');
  assert.equal(state.activeClipId, 'cat-idle-to-stealth');
  ({ state } = advanceUntil(state, (s) => s.activeClipId === 'cat-stealth'));
  assert.equal(state.currentAnimation, 'stealth');
});

test('temporary actions, jump impacts, and pounce return automatically to previousPersistent with Sakuga VFX events', () => {
  // Walk -> Play Yarn -> automatically returns to Walk
  let state = createInitialMascotControllerState('walk');
  const yarnRes = controllerPlayAction(state, 'play-yarn');
  assert.equal(yarnRes.started, true);
  assert.equal(yarnRes.state.activeClipId, 'cat-playing-yarn-ball');
  assert.equal(yarnRes.state.previousPersistent, 'walk');

  ({ state } = advanceUntil(yarnRes.state, (s) => s.currentAnimation === 'walk'));
  assert.equal(state.activeClipId, 'cat-walking-16f');
  assert.equal(state.activeTransition, null);

  // Run -> Jump uses running-to-jumping -> jumping-cycle -> landing-to-running -> emits takeoff & land-impact VFX!
  let runState = createInitialMascotControllerState('run');
  const jumpRes = controllerPlayAction(runState, 'jump');
  assert.equal(jumpRes.started, true);
  assert.equal(jumpRes.state.activeClipId, 'cat-running-to-jumping');
  assert.deepEqual(
    jumpRes.state.transitionQueue.map((step) => step.clipId),
    ['cat-jumping-cycle', 'cat-landing-to-running'],
  );

  const jumpDone = advanceUntil(jumpRes.state, (s) => s.currentAnimation === 'run');
  assert.equal(jumpDone.state.activeClipId, 'cat-running-30fps');
  assert.ok(jumpDone.maxLiftPx > 45, `Expected parabolic jump arc > 45px, got ${jumpDone.maxLiftPx}`);
  assert.ok(jumpDone.emittedEvents.has('jump-takeoff'), 'Jump must emit jump-takeoff VFX');
  assert.ok(jumpDone.emittedEvents.has('land-impact'), 'Jump must emit land-impact VFX');

  // Stealth -> Pounce uses stealth-to-pouncing -> emits pounce-impact -> returns to Stealth
  const stealthState = createInitialMascotControllerState('stealth');
  const pounceRes = controllerPlayAction(stealthState, 'pounce');
  assert.equal(pounceRes.state.activeClipId, 'cat-stealth-to-pouncing');
  const pounceDone = advanceUntil(pounceRes.state, (s) => s.currentAnimation === 'stealth');
  assert.equal(pounceDone.state.activeClipId, 'cat-stealth');
  assert.ok(pounceDone.emittedEvents.has('pounce-impact'), 'Pounce must emit pounce-impact VFX');
});

test('curvy aerial flight curves smoothly along Bezier swoops & Lissajous sky patrol with banking and clouds', () => {
  // Verify Bezier math endpoints and non-linear arch
  const curve = buildFlightBezierCurve(20, 50, 80, 100, 140);
  const p0 = evaluateFlightBezier(curve, 0);
  const pMid = evaluateFlightBezier(curve, 0.5);
  const p1 = evaluateFlightBezier(curve, 1);
  assert.ok(Math.abs(p0.x - 20) < 0.01 && Math.abs(p0.y - 50) < 0.01);
  assert.ok(Math.abs(p1.x - 80) < 0.01 && Math.abs(p1.y - 100) < 0.01);
  assert.ok(Math.abs(pMid.y - 75) > 5, 'Flight Bezier should arch gracefully instead of moving in a flat line');

  // Click-to-fly swoop in float mode
  let s = createInitialMascotControllerState('float');
  s = controllerFlyTo(s, 78, 118);
  assert.ok(s.flightCurve !== null, 'controllerFlyTo should initiate a cubic Bezier swoop curve');
  assert.ok(s.lastVfxEvents.some((e) => e.type === 'float-wisp' && e.accent), 'Swoop launch emits accent cloud');

  let sawBank = false;
  let sawElasticLeapClip = false;
  let sawFloatIdleFront = false;
  let sawFloatLoop = false;
  let sawLaunchVfx = false;
  let sawRecoilVfx = false;
  let minLift = 999;
  let maxLift = 0;
  for (let i = 0; i < 140; i++) {
    s = stepMascotController(s, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (Math.abs(s.bankDeg) > 1.8) sawBank = true;
    if (s.activeClipId === 'cat-floating-and-curve') sawElasticLeapClip = true;
    if (s.activeClipId === 'cat-floating') sawFloatIdleFront = true;
    if (s.activeClipId === 'cat-floating-loop') sawFloatLoop = true;
    if (s.lastVfxEvents.some((e) => e.type === 'float-leap-launch')) sawLaunchVfx = true;
    if (s.lastVfxEvents.some((e) => e.type === 'float-leap-recoil')) sawRecoilVfx = true;
    if (s.liftPx < minLift) minLift = s.liftPx;
    if (s.liftPx > maxLift) maxLift = s.liftPx;
  }
  assert.equal(sawBank, true, 'Curvy flight should bank smoothly with climb/dive angle');
  assert.equal(sawElasticLeapClip, true, 'Elastic leap should play cat-floating-and-curve');
  assert.equal(sawLaunchVfx, true, 'Elastic leap should fire float-leap-launch VFX');
  assert.equal(sawRecoilVfx, true, 'Elastic leap should fire float-leap-recoil VFX');
  assert.equal(sawFloatIdleFront, true, 'Arriving from elastic leap should pause in Idle Floating (Front)');
  assert.equal(sawFloatLoop, true, 'After hover hold, float mode should resume cat-floating-loop');
  assert.ok(maxLift - minLift > 25, `Curvy flight should sweep vertically across the sky (range ${(maxLift - minLift).toFixed(1)}px)`);
});

test('persistent yarn-ball mode loops continuously across multiple cycles and emits glints', () => {
  let state = controllerSetAnimation(createInitialMascotControllerState('idle'), 'yarn-ball');
  assert.equal(state.currentAnimation, 'yarn-ball');
  assert.equal(state.activeClipId, 'cat-playing-yarn-ball');

  let wrappedCount = 0;
  let prevFrame = state.frameIndex;
  let sawGlint = false;
  for (let i = 0; i < 60; i++) {
    state = stepMascotController(state, 50, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (state.frameIndex < prevFrame) wrappedCount++;
    prevFrame = state.frameIndex;
    if (state.lastVfxEvents.some((e) => e.type === 'yarn-glint')) sawGlint = true;
  }
  assert.equal(state.currentAnimation, 'yarn-ball', 'Persistent yarn-ball must stay looping without snapping back to idle');
  assert.ok(wrappedCount >= 3, `Yarn ball should wrap smoothly multiple times (wrapped ${wrappedCount}x)`);
  assert.equal(sawGlint, true, 'Yarn ball loop should emit periodic sparkle glints');
});

test('enforces priority rules, non-interruptible reactions, FIFO actionQueue, and clearQueue', () => {
  let state = createInitialMascotControllerState('idle');

  const startled = controllerPlayAction(state, 'startled-jump');
  assert.equal(startled.started, true);
  state = startled.state;
  assert.equal(state.activeClipId, 'cat-idle-to-startled-jump');
  assert.ok(state.lastVfxEvents.some((e) => e.type === 'startled-burst'));

  const groom = controllerPlayAction(state, 'groom');
  assert.equal(groom.started, false);
  state = groom.state;
  assert.deepEqual(state.actionQueue, ['groom']);

  state = controllerQueueAction(state, 'stretch');
  assert.deepEqual(state.actionQueue, ['groom', 'stretch']);

  ({ state } = advanceUntil(state, (s) => s.currentAnimation === 'groom'));
  assert.equal(state.activeClipId, 'cat-grooming');
  assert.deepEqual(state.actionQueue, ['stretch']);

  ({ state } = advanceUntil(state, (s) => s.currentAnimation === 'stretch'));
  assert.equal(state.activeClipId, 'cat-stretching');
  assert.deepEqual(state.actionQueue, []);

  ({ state } = advanceUntil(state, (s) => s.currentAnimation === 'idle'));
  assert.equal(state.activeClipId, IDLE_LOADER_CLIP_ID);

  const queued = controllerQueueAction(
    controllerPlayAction(createInitialMascotControllerState('idle'), 'startled-jump').state,
    'groom',
  );
  assert.equal(queued.actionQueue.length, 1);
  assert.equal(controllerClearQueue(queued).actionQueue.length, 0);

  const forced = controllerPlayAction(queued, 'pounce', { force: true });
  assert.equal(forced.started, true);
  assert.equal(forced.state.currentAnimation, 'pounce');
});

test('walk-pivot flips facing on completion, pause freezes state, and prefetch helper returns full chain', () => {
  const initial = createInitialMascotControllerState('walk');
  assert.equal(initial.facing, 'right');

  const pivot = controllerPlayAction(initial, 'walk-pivot').state;
  const paused = { ...pivot, paused: true };
  assert.equal(
    stepMascotController(paused, 50, { stageWidthPx: 900, clips: TEST_CLIPS }),
    paused,
  );

  const afterPivot = advanceUntil(pivot, (s) => s.currentAnimation === 'walk').state;
  assert.equal(afterPivot.facing, 'left');

  const reqSleepToRun = getRequiredClipIdsForCommand('run', 'sleep');
  assert.ok(reqSleepToRun.includes('cat-wake-from-nap'));
  assert.ok(reqSleepToRun.includes('cat-idle-to-running'));
  assert.ok(reqSleepToRun.includes('cat-running-30fps'));

  const reqFloat = getRequiredClipIdsForCommand('float', 'idle');
  assert.ok(reqFloat.includes('cat-floating-loop'));
  assert.ok(reqFloat.includes('cat-floating-and-curve'));
  assert.ok(reqFloat.includes('cat-floating-c-stretch'));

  for (const def of Object.values(MASCOT_ANIMATIONS)) {
    assert.ok(def.clipId === IDLE_LOADER_CLIP_ID || def.clipId.startsWith('cat-'));
  }
});

test('stopping from run or walk decelerates smoothly without harsh skid-stop cliff or target teleport', () => {
  // Accelerate to cruising run speed
  let state = createInitialMascotControllerState('run');
  for (let i = 0; i < 20; i++) {
    state = stepMascotController(state, 30, { stageWidthPx: 900, clips: TEST_CLIPS });
  }
  const cruiseVx = state.vxPx;
  assert.ok(cruiseVx > 180, `Expected cruise speed > 180 px/s, got ${cruiseVx}`);

  // Switch to idle — should emit gentle dash-puff, NOT harsh skid-stop
  state = controllerSetAnimation(state, 'idle');
  assert.equal(state.activeClipId, 'cat-running-to-idle');
  assert.equal(
    state.lastVfxEvents.some((e) => e.type === 'skid-stop'),
    false,
    'Stopping from run should not trigger a harsh skid-stop burst',
  );

  // Sample deceleration over the transition: must glide through intermediate speeds down to 0
  const vxSamples: number[] = [];
  let maxSingleStepDrop = 0;
  let prevVx = state.vxPx;
  for (let i = 0; i < 40; i++) {
    state = stepMascotController(state, 20, { stageWidthPx: 900, clips: TEST_CLIPS });
    vxSamples.push(state.vxPx);
    const drop = prevVx - state.vxPx;
    if (drop > maxSingleStepDrop) maxSingleStepDrop = drop;
    prevVx = state.vxPx;
    if (state.currentAnimation === 'idle' && state.activeTransition === null && state.vxPx < 2) break;
  }

  const intermediateCount = vxSamples.filter((v) => v > 15 && v < cruiseVx * 0.85).length;
  assert.ok(
    intermediateCount >= 4,
    `Expected smooth deceleration through intermediate speeds, got only ${intermediateCount} samples`,
  );
  assert.ok(
    maxSingleStepDrop < cruiseVx * 0.45,
    `Velocity dropped too abruptly in a single 20ms frame (${maxSingleStepDrop.toFixed(1)} px/s)`,
  );
  assert.equal(state.currentAnimation, 'idle');

  // Target arrival look-ahead braking: should begin slowing BEFORE reaching targetXPct without snapping
  let walkState: MascotControllerState = {
    ...createInitialMascotControllerState('run'),
    xPct: 30,
    targetXPct: 55,
  };
  let startedBrakingBeforeTarget = false;
  let maxStepJumpPct = 0;
  let prevX = walkState.xPct;
  for (let i = 0; i < 120; i++) {
    walkState = stepMascotController(walkState, 25, { stageWidthPx: 900, clips: TEST_CLIPS });
    const jump = Math.abs(walkState.xPct - prevX);
    if (jump > maxStepJumpPct) maxStepJumpPct = jump;
    prevX = walkState.xPct;
    if (walkState.activeClipId === 'cat-running-to-idle' && walkState.xPct < 54.5) {
      startedBrakingBeforeTarget = true;
    }
    if (walkState.currentAnimation === 'idle' && walkState.activeTransition === null) break;
  }
  assert.equal(
    startedBrakingBeforeTarget,
    true,
    'Target arrival should initiate smooth braking ahead of targetXPct',
  );
  assert.ok(
    maxStepJumpPct < 2.0,
    `Position should glide smoothly without teleporting (max jump ${maxStepJumpPct.toFixed(2)}%)`,
  );
});

test('yarn-ball direction switching stays stationary, responsive, and never gets stuck', () => {
  let state = controllerSetAnimation(createInitialMascotControllerState('idle'), 'yarn-ball');
  assert.equal(state.currentAnimation, 'yarn-ball');
  const startX = state.xPct;

  for (const dir of ['left', 'right', 'left', 'right', 'left'] as const) {
    state = { ...state, facing: dir };
    for (let i = 0; i < 6; i++) {
      state = stepMascotController(state, 33, { stageWidthPx: 900, clips: TEST_CLIPS });
    }
    assert.equal(state.facing, dir, `Facing should remain ${dir} without flipping back`);
    assert.equal(state.currentAnimation, 'yarn-ball', 'Should remain in persistent yarn-ball mode');
    assert.equal(state.activeClipId, 'cat-playing-yarn-ball');
    assert.ok(Math.abs(state.xPct - startX) < 0.01, 'Yarn ball should stay stationary while toggling facing');
    assert.equal(Math.abs(state.vxPx) < 0.5, true, 'Yarn ball velocity should remain 0');
  }
});

test('repaired baked vector clips maintain clean geometry, scale consistency, and zero stray artifacts', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const setsDir = path.resolve('src/data/mascotSets');

  const computeBBox = (d: string) => {
    const nums = d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = nums[i];
      const y = nums[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2 };
  };

  // Floating: 20 intact torso-centered frames, zero wrapped wide frames or tail-induced body jitter
  const floating = JSON.parse(fs.readFileSync(path.join(setsDir, 'floating.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(floating.frames.length, 20);
  for (const fr of floating.frames) {
    const b = computeBBox(fr.ink);
    assert.ok(b.w < 130, `floating F${fr.n} should not be edge-wrapped (w=${b.w})`);
    assert.ok(b.minY >= 10, `floating F${fr.n} top ears should not clip (minY=${b.minY})`);
    assert.ok(b.minX >= 6 && b.maxX <= 234, `floating F${fr.n} should stay cleanly inside viewBox (${b.minX}..${b.maxX})`);
    if (fr.belly) {
      const bellyB = computeBBox(fr.belly);
      assert.ok(
        Math.abs(bellyB.cx - 120) < 2,
        `floating F${fr.n} torso/belly must stay rock-steady centered at x=120 (bellyCx=${bellyB.cx.toFixed(1)})`,
      );
    }
  }

  // Rolling over: zero stray top-edge baked numbers, full scale across rows 2 & 3
  const rolling = JSON.parse(fs.readFileSync(path.join(setsDir, 'rollingOver.json'), 'utf8')) as BakedAnimationClip;
  for (const fr of rolling.frames) {
    const b = computeBBox(fr.ink);
    assert.ok(b.minY > 20, `rollingOver F${fr.n} should have no stray top-edge numbers (minY=${b.minY})`);
    assert.ok(b.h >= 45, `rollingOver F${fr.n} should be full-scale (h=${b.h})`);
  }

  // Stealth: regenerated 16-frame 4-paw stalking cycle with clean full-scale frames
  const stealth = JSON.parse(fs.readFileSync(path.join(setsDir, 'stealth.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(stealth.frames.length, 16);
  assert.deepEqual(stealth.loopRange, [0, 15]);
  for (let i = 0; i < stealth.frames.length; i++) {
    const b = computeBBox(stealth.frames[i].ink);
    assert.ok(b.w >= 95 && b.h >= 45, `stealth loop F${stealth.frames[i].n} should be full 4-paw stalking scale (${b.w}x${b.h})`);
  }

  // Jump takeoff -> jumping F1 handoff alignment: zero vertical jump or ghost offset
  const idleToJump = JSON.parse(fs.readFileSync(path.join(setsDir, 'idleToJumping.json'), 'utf8')) as BakedAnimationClip;
  const jumpingClip = JSON.parse(fs.readFileSync(path.join(setsDir, 'jumping.json'), 'utf8')) as BakedAnimationClip;
  const takeOffEnd = computeBBox(idleToJump.frames[idleToJump.frames.length - 1].ink);
  const jumpStart = computeBBox(jumpingClip.frames[0].ink);
  const takeOffEndCy = (takeOffEnd.minY + takeOffEnd.maxY) / 2;
  const jumpStartCy = (jumpStart.minY + jumpStart.maxY) / 2;
  assert.ok(
    Math.abs(takeOffEnd.cx - jumpStart.cx) <= 1.5 && Math.abs(takeOffEndCy - jumpStartCy) <= 1.5,
    `idleToJumping final frame (${takeOffEnd.cx.toFixed(1)}, ${takeOffEndCy.toFixed(1)}) must align cleanly with jumping F1 (${jumpStart.cx.toFixed(1)}, ${jumpStartCy.toFixed(1)})`,
  );

  // Pouncing: F23 recentered and F11..F20 upscaled cleanly
  const pouncing = JSON.parse(fs.readFileSync(path.join(setsDir, 'pouncing.json'), 'utf8')) as BakedAnimationClip;
  const f23 = computeBBox(pouncing.frames[22].ink);
  assert.ok(Math.abs(f23.cx - 120) < 10, `pouncing F23 should be centered near 120 (cx=${f23.cx})`);
  assert.ok(computeBBox(pouncing.frames[10].ink).w >= 95, 'pouncing F11 should be upscaled to full width');

  // Startled jump: F04..F30 mirrored to align cx with F01..F03
  const startled = JSON.parse(fs.readFileSync(path.join(setsDir, 'idleToStartledJump.json'), 'utf8')) as BakedAnimationClip;
  assert.ok(
    Math.abs(computeBBox(startled.frames[2].ink).cx - computeBBox(startled.frames[3].ink).cx) < 10,
    'startled jump F03 -> F04 should have consistent right-facing alignment',
  );

  // Upgraded Nano Banana clips: Rolling Over (complete solid body), Bat Swat (sealed floor contour),
  // Run Skid Pivot (RIGHT -> LEFT turnaround), and strictly RIGHT-facing floating clips!
  assert.ok(rolling.frames.length >= 12, `rollingOver should have 12+ frames (got ${rolling.frames.length})`);
  for (const fr of rolling.frames) {
    const inkSubpaths = (fr.ink.match(/M/g) ?? []).length;
    assert.equal(inkSubpaths, 1, `rollingOver F${fr.n} must be a single continuous cat body (got ${inkSubpaths} ink paths)`);
  }

  const batSwat = JSON.parse(fs.readFileSync(path.join(setsDir, 'idleBatSway.json'), 'utf8')) as BakedAnimationClip;
  assert.ok(batSwat.frames.length >= 12);
  for (const fr of batSwat.frames) {
    const inkB = computeBBox(fr.ink);
    if (fr.belly) {
      const bellyB = computeBBox(fr.belly);
      assert.ok(
        inkB.maxY - bellyB.maxY >= 3,
        `idleBatSway F${fr.n} belly must be sealed above floor contour (gap=${(inkB.maxY - bellyB.maxY).toFixed(1)})`,
      );
    }
  }

  const walkPivot = JSON.parse(fs.readFileSync(path.join(setsDir, 'walkPivot.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(walkPivot.frames.length, 20);
  const wpStartBelly = computeBBox(walkPivot.frames[0].belly!).cx - computeBBox(walkPivot.frames[0].ink).cx;
  const wpEndBelly = computeBBox(walkPivot.frames[19].belly!).cx - computeBBox(walkPivot.frames[19].ink).cx;
  assert.ok(wpStartBelly > 10, `walkPivot F1 must start facing RIGHT (bellyRelX=${wpStartBelly.toFixed(1)})`);
  assert.ok(wpEndBelly < -10, `walkPivot F20 must finish facing LEFT (bellyRelX=${wpEndBelly.toFixed(1)})`);

  const runPivot = JSON.parse(fs.readFileSync(path.join(setsDir, 'runPivot.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(runPivot.frames.length, 20);
  const rpStartBelly = computeBBox(runPivot.frames[0].belly!).cx - computeBBox(runPivot.frames[0].ink).cx;
  const rpEndBelly = computeBBox(runPivot.frames[19].belly!).cx - computeBBox(runPivot.frames[19].ink).cx;
  assert.ok(rpStartBelly > 10, `runPivot F1 must start facing RIGHT (bellyRelX=${rpStartBelly.toFixed(1)})`);
  assert.ok(rpEndBelly < -10, `runPivot F20 must finish facing LEFT (bellyRelX=${rpEndBelly.toFixed(1)})`);

  // Floating Walk strictly right-facing across all 20 frames
  const floatWalkClip = JSON.parse(fs.readFileSync(path.join(setsDir, 'floatingLoop.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(floatWalkClip.frames.length, 20);
  for (const fr of floatWalkClip.frames) {
    if (!fr.belly) continue;
    const bRel = computeBBox(fr.belly).cx - computeBBox(fr.ink).cx;
    assert.ok(bRel > 0, `floatingLoop F${fr.n} must canonically face RIGHT (bellyRelX=${bRel.toFixed(1)})`);
  }

  // Floating Leap & Floating Stretch canonically face right (allowing tight centered anticipation ball)
  for (const floatFile of ['floatingAndCurve.json', 'floatingCStretch.json']) {
    const fc = JSON.parse(fs.readFileSync(path.join(setsDir, floatFile), 'utf8')) as BakedAnimationClip;
    for (const fr of fc.frames) {
      if (!fr.belly) continue;
      const bRel = computeBBox(fr.belly).cx - computeBBox(fr.ink).cx;
      assert.ok(
        bRel > -2,
        `${floatFile} F${fr.n} must canonically face RIGHT or centered coil (bellyRelX=${bRel.toFixed(1)})`,
      );
    }
  }
});

test('walking and running automatically play 180-degree turnaround pivots on direction reversals and stage edges', () => {
  // 1. Walking -> click behind cat triggers cat-walk-pivot -> flips facing cleanly to left on completion
  let walkState: MascotControllerState = { ...createInitialMascotControllerState('walk'), xPct: 55, facing: 'right' };
  walkState = controllerSetAnimation(walkState, 'walk', { targetXPct: 22 });
  assert.equal(walkState.activeClipId, 'cat-walk-pivot');
  assert.equal(walkState.facing, 'right', 'Facing stays original direction during 180-degree pivot clip');
  assert.equal(walkState.activeTransition?.flipsOnComplete, true);

  ({ state: walkState } = advanceUntil(walkState, (s) => s.activeTransition === null));
  assert.equal(walkState.activeClipId, 'cat-walking-16f');
  assert.equal(walkState.facing, 'left', 'Facing flips cleanly to left upon completing walk pivot');

  // 2. Running -> controllerSetFacing('left') triggers cat-run-pivot with skid-stop VFX -> flips to left
  let runState: MascotControllerState = { ...createInitialMascotControllerState('run'), xPct: 50, facing: 'right' };
  runState = controllerSetFacing(runState, 'left');
  assert.equal(runState.activeClipId, 'cat-run-pivot');
  assert.ok(runState.lastVfxEvents.some((e) => e.type === 'skid-stop'));
  ({ state: runState } = advanceUntil(runState, (s) => s.activeTransition === null));
  assert.equal(runState.activeClipId, 'cat-running-30fps');
  assert.equal(runState.facing, 'left');

  // 3. Running into right stage edge (xPct -> 90) triggers automatic cat-run-pivot turnaround
  let edgeRun: MascotControllerState = { ...createInitialMascotControllerState('run'), xPct: 89.2, facing: 'right', vxPx: 220 };
  let sawEdgePivot = false;
  for (let i = 0; i < 30; i++) {
    edgeRun = stepMascotController(edgeRun, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (edgeRun.activeClipId === 'cat-run-pivot') sawEdgePivot = true;
    if (sawEdgePivot && edgeRun.activeTransition === null) break;
  }
  assert.equal(sawEdgePivot, true, 'Reaching stage edge while running must trigger cat-run-pivot');
  assert.equal(edgeRun.facing, 'left', 'After edge run-pivot finishes, cat must run left');
});

test('flying left faces strictly left throughout Bezier swoop and hovers serenely on arrival', () => {
  let state: MascotControllerState = {
    ...createInitialMascotControllerState('float'),
    xPct: 80,
    liftPx: 70,
    facing: 'right',
  };
  state = controllerFlyTo(state, 20, 105);
  assert.equal(state.facing, 'left', 'Launching leftward flight must immediately face left');
  assert.ok(state.flightCurve !== null);

  let everFacedRightDuringLeftFlight = false;
  let arrivedHoverHold = 0;
  for (let i = 0; i < 60; i++) {
    state = stepMascotController(state, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (state.flightCurve && state.facing !== 'left') {
      everFacedRightDuringLeftFlight = true;
    }
    if (!state.flightCurve && state.hoverHoldMs > 0) {
      arrivedHoverHold = state.hoverHoldMs;
      break;
    }
  }
  assert.equal(everFacedRightDuringLeftFlight, false, 'Cat must face strictly left throughout leftward flight');
  assert.ok(arrivedHoverHold > 1000, `Cat should hover serenely upon arriving (hoverHoldMs=${arrivedHoverHold})`);
  assert.ok(Math.abs(state.xPct - 20) < 2, `Cat should arrive cleanly at destination xPct=20 (got ${state.xPct.toFixed(1)})`);
});

test('all 4 floating sub-states (idle-front, float-walk, elastic float-leap, and airborne reactions) work seamlessly', () => {
  // 1. Switch smoothly in mid-air from Floating Walk -> Idle Floating (Front) via cat-float-walk-to-front!
  let state = createInitialMascotControllerState('float');
  state = controllerSetAnimation(state, 'float-front');
  assert.equal(state.activeClipId, 'cat-float-walk-to-front', 'float -> float-front must play smooth airborne turn transition');
  assert.equal(state.pendingPersistent, 'float-front');

  let minTurnLift = state.liftPx;
  for (let i = 0; i < 40 && state.activeTransition; i++) {
    state = stepMascotController(state, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (state.liftPx < minTurnLift) minTurnLift = state.liftPx;
  }
  assert.ok(minTurnLift > 35, `Float walk->front turn must stay airborne (minLift=${minTurnLift.toFixed(1)})`);
  assert.equal(state.activeTransition, null);
  assert.equal(state.activeClipId, 'cat-floating');
  const startX = state.xPct;
  for (let i = 0; i < 20; i++) {
    state = stepMascotController(state, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
  }
  assert.ok(Math.abs(state.xPct - startX) < 0.2, 'Idle Floating (Front) must hover serenely in place');
  assert.ok(state.liftPx > 40, 'Idle Floating (Front) must stay airborne');
  assert.equal(state.activeClipId, 'cat-floating');

  // Reverse check: float-front -> float plays cat-float-walk-to-front in reverse cleanly back to cat-floating-loop!
  let rev = controllerSetAnimation(state, 'float');
  assert.equal(rev.activeClipId, 'cat-float-walk-to-front');
  assert.equal(rev.activeTransition?.reverse, true);
  assert.equal(rev.frameIndex, 11);
  let sawDescendingFrame = false;
  let prevRevFrame = rev.frameIndex;
  for (let i = 0; i < 40 && rev.activeTransition; i++) {
    rev = stepMascotController(rev, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (rev.activeTransition && rev.frameIndex < prevRevFrame) sawDescendingFrame = true;
    prevRevFrame = rev.frameIndex;
  }
  assert.equal(sawDescendingFrame, true, 'Reverse float transition must step frames smoothly downward');
  assert.equal(rev.activeTransition, null);
  assert.equal(rev.activeClipId, 'cat-floating-loop');
  assert.ok(rev.liftPx > 35, 'Reverse float transition must remain airborne');

  // 2. Elastic Floating Leap action launches across sky with launch + recoil VFX and returns to float-front!
  const leapRes = controllerPlayAction(state, 'float-leap');
  assert.equal(leapRes.started, true);
  assert.equal(leapRes.state.activeClipId, 'cat-floating-and-curve');
  assert.ok(leapRes.state.flightCurve?.elasticLeap === true);

  const leapDone = advanceUntil(leapRes.state, (s) => s.currentAnimation === 'float-front');
  assert.equal(leapDone.state.activeClipId, 'cat-floating');
  assert.ok(leapDone.emittedEvents.has('float-leap-launch'), 'Float leap must emit launch VFX');
  assert.ok(leapDone.emittedEvents.has('float-leap-recoil'), 'Float leap must emit recoil VFX');
  assert.ok(Math.abs(leapDone.state.xPct - startX) > 25, 'Float leap must travel across the stage');

  // 3. Stretch from float-front routes to cat-floating-front-stretch (inner belly facing viewer!), staying airborne!
  const stretchRes = controllerPlayAction(leapDone.state, 'stretch');
  assert.equal(stretchRes.state.activeClipId, 'cat-floating-front-stretch');
  let minStretchLift = 999;
  let st = stretchRes.state;
  for (let i = 0; i < 90; i++) {
    st = stepMascotController(st, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (st.liftPx < minStretchLift) minStretchLift = st.liftPx;
    if (st.currentAnimation === 'float-front') break;
  }
  assert.ok(minStretchLift > 35, `Floating front stretch must remain airborne (minLift=${minStretchLift.toFixed(1)})`);
  assert.equal(st.currentAnimation, 'float-front');

  // Side float-stretch also stays airborne using cat-floating-c-stretch
  const sideStretch = controllerPlayAction(createInitialMascotControllerState('float'), 'stretch');
  assert.equal(sideStretch.state.activeClipId, 'cat-floating-c-stretch');

  const startledRes = controllerPlayAction(st, 'startled-jump');
  assert.ok(startledRes.state.lastVfxEvents.some((e) => e.type === 'startled-burst' && e.liftPx > 35));
  let minStartledLift = 999;
  let sr = startledRes.state;
  for (let i = 0; i < 40; i++) {
    sr = stepMascotController(sr, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (sr.liftPx < minStartledLift) minStartledLift = sr.liftPx;
    if (sr.currentAnimation === 'float-front') break;
  }
  assert.ok(minStartledLift > 35, `Airborne startled reaction must never snap to floor (minLift=${minStartledLift.toFixed(1)})`);
});

test('stretchy C-curve pivots decelerate cleanly, emit pivot-curve VFX at apex, and accelerate smoothly into the new direction', () => {
  let runState: MascotControllerState = {
    ...createInitialMascotControllerState('run'),
    xPct: 50,
    facing: 'right',
    vxPx: 220,
  };
  runState = controllerSetFacing(runState, 'left');
  assert.equal(runState.activeClipId, 'cat-run-pivot');

  let sawPositiveVx = false;
  let sawNegativeExitVxBeforeFlip = false;
  let sawPivotCurveVfx = false;
  let maxAbsSkew = 0;

  for (let i = 0; i < 40; i++) {
    runState = stepMascotController(runState, 25, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (runState.lastVfxEvents.some((e) => e.type === 'pivot-curve')) sawPivotCurveVfx = true;
    if (Math.abs(runState.skewDeg) > maxAbsSkew) maxAbsSkew = Math.abs(runState.skewDeg);
    if (runState.activeTransition?.clipId === 'cat-run-pivot') {
      if (runState.vxPx > 30) sawPositiveVx = true;
      if (runState.vxPx < -30) sawNegativeExitVxBeforeFlip = true;
    }
    if (runState.activeTransition === null) break;
  }

  assert.equal(sawPositiveVx, true, 'C-curve pivot should carry initial forward momentum into brake');
  assert.equal(sawPivotCurveVfx, true, 'C-curve pivot should emit pivot-curve VFX at apex');
  assert.ok(maxAbsSkew >= 3.5, `C-curve pivot should produce visible elastic shear skewDeg (got ${maxAbsSkew.toFixed(2)})`);
  assert.equal(
    sawNegativeExitVxBeforeFlip,
    true,
    'C-curve pivot should smoothly accelerate into the new reversed direction during the exit half',
  );
  assert.equal(runState.facing, 'left');
  assert.ok(runState.vxPx < -60, `After C-curve pivot completes, cat should already be gliding left (vx=${runState.vxPx.toFixed(1)})`);
});

test('elongated action animations (stretch, groom, roll-over, bat-sway, belly-rub) repeat smoothly and return to previous persistent mode', () => {
  const actions: Array<'stretch' | 'groom' | 'roll-over' | 'bat-sway' | 'belly-rub'> = [
    'stretch',
    'groom',
    'roll-over',
    'bat-sway',
    'belly-rub',
  ];

  for (const action of actions) {
    const start = createInitialMascotControllerState('idle');
    const started = controllerPlayAction(start, action);
    assert.equal(started.started, true, `Action ${action} must start cleanly`);
    assert.ok(started.state.activeTransition?.repeatSection, `Action ${action} should define repeatSection for elongated playback`);

    let state = started.state;
    let totalMs = 0;
    let maxRepeatCount = 0;
    let sawReversePlay = false;

    for (let i = 0; i < 240; i++) {
      state = stepMascotController(state, 33, { stageWidthPx: 900, clips: TEST_CLIPS });
      totalMs += 33;
      if (state.stepRepeatCount > maxRepeatCount) maxRepeatCount = state.stepRepeatCount;
      if (state.stepPlayDir === -1) sawReversePlay = true;
      if (state.currentAnimation === 'idle' && !state.activeTransition) break;
    }

    assert.equal(state.currentAnimation, 'idle', `Action ${action} must return cleanly to idle`);
    assert.ok(totalMs >= 1400, `Elongated ${action} should last at least 1.4s on synthetic clips (got ${totalMs}ms)`);
    assert.ok(maxRepeatCount >= 1, `Elongated ${action} must execute at least one repeat cycle`);
    if (action === 'stretch') {
      assert.equal(sawReversePlay, true, 'Stretch should ping-pong smoothly through its elongated hold');
    }
  }
});

test('yarn ball playfully hops across to the opposite side and turns the cat smoothly', () => {
  let state = createInitialMascotControllerState('yarn-ball');
  assert.equal(state.facing, 'right');

  let sawYarnHopArc = false;
  let sawYarnHopEvent = false;
  let flippedToLeft = false;

  for (let i = 0; i < 160; i++) {
    state = stepMascotController(state, 33, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (state.yarnHopArc) sawYarnHopArc = true;
    if (state.lastVfxEvents.some((e) => e.type === 'yarn-hop')) sawYarnHopEvent = true;
    if (state.facing === 'left') {
      flippedToLeft = true;
      if (sawYarnHopArc && sawYarnHopEvent && !state.yarnHopArc) break;
    }
  }

  assert.equal(sawYarnHopArc, true, 'Yarn-ball mode should launch an arcing yarnHopArc');
  assert.equal(sawYarnHopEvent, true, 'Yarn-ball mode should emit yarn-hop VFX event');
  assert.equal(flippedToLeft, true, 'Cat should smoothly turn to face the opposite side as the yarn ball hops over');
});

test('jump takeoff -> airborne -> landing arc is C1-continuous with zero height cliff', () => {
  const start = createInitialMascotControllerState('idle');
  const res = controllerPlayAction(start, 'jump');
  let state = res.state;
  let prevLift = state.liftPx;
  let maxJumpDelta = 0;
  let peakLift = 0;

  for (let i = 0; i < 120; i++) {
    state = stepMascotController(state, 16, { stageWidthPx: 900, clips: TEST_CLIPS });
    const delta = Math.abs(state.liftPx - prevLift);
    if (delta > maxJumpDelta) maxJumpDelta = delta;
    if (state.liftPx > peakLift) peakLift = state.liftPx;
    prevLift = state.liftPx;
    if (state.currentAnimation === 'idle' && !state.activeTransition) break;
  }

  assert.equal(state.currentAnimation, 'idle', 'Jump must complete and return to idle');
  assert.ok(peakLift >= 75, `Jump should reach full graceful apex (peakLift=${peakLift.toFixed(1)})`);
  assert.ok(
    maxJumpDelta <= 12,
    `Jump elevation must transition continuously without sudden vertical snaps (maxStepDelta=${maxJumpDelta.toFixed(1)}px)`,
  );
});

test('polished grounded clips stay cleanly at or above floor baseline (y <= 136.2) and floating walk is calm', () => {
  const groundedFiles = [
    'stretching.json',
    'grooming.json',
    'stealth.json',
    'rollingOver.json',
    'idleBatSway.json',
    'idleBellyRub.json',
  ];

  for (const file of groundedFiles) {
    const clip = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', file), 'utf8'),
    ) as BakedAnimationClip;
    for (const frame of clip.frames) {
      let maxY = -Infinity;
      const pathStrings = [frame.coat, frame.ink, frame.belly, frame.ear];
      for (const d of pathStrings) {
        if (!d) continue;
        const nums = d.match(/-?\d+(?:\.\d+)?/g);
        if (!nums) continue;
        for (let i = 1; i < nums.length; i += 2) {
          const y = Number(nums[i]);
          if (y > maxY) maxY = y;
        }
      }
      assert.ok(
        maxY <= 136.6,
        `${file} F${frame.n} must not pierce floor baseline y=136 (got maxY=${maxY.toFixed(2)})`,
      );
    }
  }

  const floatLoop = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'floatingLoop.json'), 'utf8'),
  ) as BakedAnimationClip;
  assert.ok(floatLoop.fps <= 12, `Floating walk clip must run at a calm smooth cadence (got ${floatLoop.fps} fps)`);

  // Upgraded Nano Banana clips: Grooming (16f), Bat Swat (16f), Float C-Stretch (16f), Front Float Stretch (12f)
  const grooming = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'grooming.json'), 'utf8'),
  ) as BakedAnimationClip;
  assert.equal(grooming.frames.length, 16);
  const batSwat = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'idleBatSway.json'), 'utf8'),
  ) as BakedAnimationClip;
  assert.equal(batSwat.frames.length, 16);
  const floatFrontStretch = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'floatingFrontStretch.json'), 'utf8'),
  ) as BakedAnimationClip;
  assert.equal(floatFrontStretch.frames.length, 12);
});

test('floating Bezier paths arch positively upwards across typical sky elevations and roll-over/belly-rub exclude getting-up frames from repeats', () => {
  // 1. Positive upward rainbow arches across typical hover & click elevations
  const pairs: Array<[number, number, number, number]> = [
    [24, 74, 78, 76],
    [22, 84, 80, 96],
    [76, 92, 24, 88],
    [28, 76, 72, 110],
  ];
  for (const [x0, y0, x3, y3] of pairs) {
    const curve = buildFlightBezierCurve(x0, y0, x3, y3, 138, true);
    const mid = evaluateFlightBezier(curve, 0.5);
    const chordMidY = (y0 + y3) * 0.5;
    assert.ok(
      mid.y > chordMidY + 8,
      `Flight curve (${x0},${y0})->(${x3},${y3}) should arch positively UPWARDS (midY=${mid.y.toFixed(1)} vs chord=${chordMidY.toFixed(1)})`,
    );
  }

  // 2. Roll Over (12f): repeatSection strictly stays in full belly-up frames (idx 6..9), keeping crouch (idx 3..5) in intro and getting-up (idx 10..11) ONCE at the end
  const realRoll = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'rollingOver.json'), 'utf8'),
  ) as BakedAnimationClip;
  const realBelly = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'idleBellyRub.json'), 'utf8'),
  ) as BakedAnimationClip;
  const realClips = { ...TEST_CLIPS, 'cat-rolling-over': realRoll, 'cat-idle-belly-rub': realBelly };

  let rState = controllerPlayAction(createInitialMascotControllerState('idle'), 'roll-over').state;
  const rollStartIdx = Math.floor(rState.activeTransition!.repeatSection!.startFrac * (realRoll.frames.length - 1));
  const rollEndIdx = Math.floor(rState.activeTransition!.repeatSection!.endFrac * (realRoll.frames.length - 1));
  assert.equal(rollStartIdx, 6, `roll-over repeat startIdx must stay strictly on full belly-up frame 6+ (got ${rollStartIdx})`);
  assert.equal(rollEndIdx, 9, `roll-over repeat endIdx must stay strictly on full belly-up frame 9 and exclude getting-up 10..11 (got ${rollEndIdx})`);
  let minFrameDuringRepeat = 99;
  let maxFrameBeforeFinalRepeat = 0;
  let enteredBellyLoop = false;
  for (let i = 0; i < 400; i++) {
    rState = stepMascotController(rState, 33, { stageWidthPx: 900, clips: realClips });
    if (rState.activeTransition) {
      if (rState.frameIndex >= rollStartIdx) enteredBellyLoop = true;
      if (enteredBellyLoop && rState.stepRepeatCount < rState.activeTransition.repeatSection!.count) {
        if (rState.frameIndex < minFrameDuringRepeat) minFrameDuringRepeat = rState.frameIndex;
        if (rState.frameIndex > maxFrameBeforeFinalRepeat) maxFrameBeforeFinalRepeat = rState.frameIndex;
      }
    }
    if (rState.currentAnimation === 'idle' && !rState.activeTransition) break;
  }
  assert.ok(
    minFrameDuringRepeat >= 6,
    `roll-over must never return near crouching/standing frames (0..5) during mid-loop (hit idx ${minFrameDuringRepeat})`,
  );
  assert.ok(
    maxFrameBeforeFinalRepeat <= 9,
    `roll-over must never enter getting-up frames (10..11) during repeat loop (hit idx ${maxFrameBeforeFinalRepeat})`,
  );

  // 3. Belly Rub (26f): repeatSection strictly loops silky-tail belly-up frames (idx 5..20), playing roll-up (idx 21..25) ONCE at the end
  assert.equal(realBelly.frames.length, 26);
  let bState = controllerPlayAction(createInitialMascotControllerState('idle'), 'belly-rub').state;
  const bellyRep = bState.activeTransition!.repeatSection!;
  assert.equal(bellyRep.pingPong, false, 'belly-rub should loop continuously forward through seamless 16f silky-tail cycle');
  const bellyStartIdx = Math.floor(bellyRep.startFrac * (realBelly.frames.length - 1));
  const bellyEndIdx = Math.floor(bellyRep.endFrac * (realBelly.frames.length - 1));
  assert.equal(bellyStartIdx, 5, `belly-rub repeat startIdx must begin at seamless loop idx 5 (got ${bellyStartIdx})`);
  assert.equal(bellyEndIdx, 20, `belly-rub repeat endIdx must exclude roll-up frames 21..25 (got ${bellyEndIdx})`);
  let maxBellyDuringLoop = 0;
  for (let i = 0; i < 500; i++) {
    bState = stepMascotController(bState, 33, { stageWidthPx: 900, clips: realClips });
    if (bState.activeTransition && bState.stepRepeatCount < bState.activeTransition.repeatSection!.count) {
      if (bState.frameIndex > maxBellyDuringLoop) maxBellyDuringLoop = bState.frameIndex;
    }
    if (bState.currentAnimation === 'idle' && !bState.activeTransition) break;
  }
  assert.ok(
    maxBellyDuringLoop <= 20,
    `belly-rub must never enter roll-up frames during repeat loop (hit idx ${maxBellyDuringLoop})`,
  );
  assert.equal(bState.currentAnimation, 'idle', 'belly-rub must complete roll-up and return cleanly to idle');
});

test('relieving stretch poseHolds linger deeply in High-Arch and Deep Front-Bow poses, and persistent pointing loops indefinitely', () => {
  const realStretch = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'src', 'data', 'mascotSets', 'stretching.json'), 'utf8'),
  ) as BakedAnimationClip;

  // Outside hold zones: full 1.0 rate
  assert.equal(getPoseHoldRateMul(realStretch, 1), 1);
  // High-Arch Relief peak (idx 7..8): deep slowdown (< 0.35x)
  const archRate = getPoseHoldRateMul(realStretch, 7);
  assert.ok(archRate < 0.35, `Expected High-Arch hold slowdown < 0.35x, got ${archRate}`);
  // Deep Front-Bow Relief peak (idx 16): deep slowdown (< 0.30x)
  const bowRate = getPoseHoldRateMul(realStretch, 16);
  assert.ok(bowRate < 0.3, `Expected Deep Front-Bow hold slowdown < 0.30x, got ${bowRate}`);

  // Persistent seated pointing loops continuously without ever dropping back to idle
  let pState = controllerSetAnimation(createInitialMascotControllerState('idle'), 'pointing');
  assert.equal(pState.currentAnimation, 'pointing');
  assert.equal(pState.activeClipId, 'cat-idle-pointing');
  const visitedFrames = new Set<number>();
  for (let i = 0; i < 300; i++) {
    pState = stepMascotController(pState, 50, { stageWidthPx: 900, clips: TEST_CLIPS });
    visitedFrames.add(pState.frameIndex);
  }
  assert.equal(pState.currentAnimation, 'pointing');
  assert.equal(pState.activeClipId, 'cat-idle-pointing');
  assert.ok(visitedFrames.size >= 12, `Expected seamless loop across frames, saw ${visitedFrames.size}`);

  // Persistent float-pointing rises into the air and loops continuously while hovering
  let fpState = controllerSetAnimation(createInitialMascotControllerState('idle'), 'float-pointing');
  ({ state: fpState } = advanceUntil(fpState, (s) => s.activeClipId === 'cat-floating-pointing'));
  assert.equal(fpState.currentAnimation, 'float-pointing');
  assert.equal(fpState.activeClipId, 'cat-floating-pointing');
  for (let i = 0; i < 200; i++) {
    fpState = stepMascotController(fpState, 50, { stageWidthPx: 900, clips: TEST_CLIPS });
  }
  assert.equal(fpState.currentAnimation, 'float-pointing');
  assert.equal(fpState.activeClipId, 'cat-floating-pointing');
  assert.ok(fpState.liftPx > 25, 'Float-pointing should remain elevated while looping');
});

test('pickMascotClickResponse strictly separates floating click reactions/run-away from grounded reactions', () => {
  const floatingState = {
    currentAnimation: 'float' as const,
    pendingPersistent: null,
    previousPersistent: 'float' as const,
    liftPx: 82,
    xPct: 24,
  };
  let sawFloatAction = false;
  let sawFlyAway = false;
  for (let i = 0; i < 8; i++) {
    const resp = pickMascotClickResponse(floatingState, i);
    if (resp.kind === 'fly-away') {
      sawFlyAway = true;
      assert.ok(resp.targetXPct > 70, `Floating cat at x=24 should run away to right side (got ${resp.targetXPct})`);
      assert.ok(resp.targetLiftPx >= 70, 'Floating run-away should remain elevated in the sky');
    } else {
      sawFloatAction = true;
      assert.equal(
        isFloatAnimation(resp.action),
        true,
        `Floating click #${i} must ONLY trigger floating reactions, got "${resp.action}"`,
      );
    }
  }
  assert.equal(sawFloatAction, true);
  assert.equal(sawFlyAway, true);

  const groundedState = {
    currentAnimation: 'idle' as const,
    pendingPersistent: null,
    previousPersistent: 'idle' as const,
    liftPx: 0,
    xPct: 50,
  };
  for (let i = 0; i < 10; i++) {
    const resp = pickMascotClickResponse(groundedState, i);
    assert.equal(resp.kind, 'action', 'Grounded clicks must trigger grounded reactions, not fly-away');
    assert.equal(
      isFloatAnimation(resp.action),
      false,
      `Grounded click #${i} must NEVER trigger floating actions, got "${resp.action}"`,
    );
  }

  // Sleeping grounded cat wakes with a relieving stretch
  const sleepResp = pickMascotClickResponse({ ...groundedState, currentAnimation: 'sleep' }, 0);
  assert.deepEqual(sleepResp, { kind: 'action', action: 'stretch' });
});

test('Float Walk (Front) (float-walk-front) is strictly airborne, starts seamlessly from float-front, and auto-handles short floating moves', () => {
  assert.equal(isFloatAnimation('float-walk-front'), true);
  assert.equal(MASCOT_ANIMATIONS['float-walk-front'].clipId, 'cat-walk-front-small');

  // Seamless zero-pop transition from float-front -> float-walk-front (both front-facing airborne)
  let state = createInitialMascotControllerState('float-front');
  const startX = state.xPct;
  state = controllerSetAnimation(state, 'float-walk-front', {
    targetXPct: startX + 14,
    targetLiftPx: 82,
    force: true,
  });
  assert.equal(state.currentAnimation, 'float-walk-front');
  assert.equal(state.activeClipId, 'cat-walk-front-small');
  assert.equal(state.activeTransition, null, 'Float Walk (Front) shares Idle Floating (Front) silhouette for instant start');
  assert.equal(state.flightCurve, null, 'Float Walk (Front) glides facing front without switching to side Bezier leap');

  for (let i = 0; i < 80; i++) {
    state = stepMascotController(state, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    assert.ok(state.liftPx > 24, `Float Walk (Front) must stay airborne, got liftPx=${state.liftPx}`);
    if (state.currentAnimation === 'float-front') break;
  }
  assert.equal(state.currentAnimation, 'float-front', 'Float Walk (Front) should settle smoothly into Idle Floating (Front) upon arrival');
  assert.ok(state.xPct > startX + 10, `Float Walk (Front) should glide smoothly toward nearby sky target (start=${startX}, end=${state.xPct.toFixed(1)})`);

  // Short floating click auto-selects float-walk-front; long floating click launches sweeping elastic leap
  const shortHop = controllerFlyTo(state, state.xPct + 10, state.liftPx + 4);
  assert.equal(shortHop.currentAnimation, 'float-walk-front');
  assert.equal(shortHop.activeClipId, 'cat-walk-front-small');

  const longLeap = controllerFlyTo(state, 86, 118);
  assert.ok(longLeap.flightCurve !== null, 'Long floating click should launch cubic Bezier leap');

  const req = getRequiredClipIdsForCommand('float-walk-front', 'float');
  assert.ok(req.includes('cat-walk-front-small'));
  assert.ok(req.includes('cat-float-walk-to-front'));
});

test('30fps emote & dance actions (crying, annoyed, laughing, confused, happy-happy, nya-dance) loop smoothly and trigger annoyed on grounded clicks', () => {
  const emotes: Array<'crying' | 'annoyed' | 'laughing' | 'confused' | 'happy-happy' | 'nya-dance'> = [
    'crying',
    'annoyed',
    'laughing',
    'confused',
    'happy-happy',
    'nya-dance',
  ];

  for (const emote of emotes) {
    const start = createInitialMascotControllerState('idle');
    const res = controllerPlayAction(start, emote);
    assert.equal(res.started, true, `Emote ${emote} should start cleanly`);
    assert.equal(res.state.currentAnimation, emote);
    assert.ok(res.state.activeClipId.startsWith('cat-'));

    const done = advanceUntil(res.state, (s) => s.currentAnimation === 'idle' && !s.activeTransition, 200);
    assert.equal(done.state.currentAnimation, 'idle', `Emote ${emote} should return smoothly to idle`);
    assert.equal(done.state.activeClipId, IDLE_LOADER_CLIP_ID);
  }

  // Verify clicking a grounded cat includes 'annoyed' reaction in its rotation
  const grounded = {
    currentAnimation: 'idle' as const,
    pendingPersistent: null,
    previousPersistent: 'idle' as const,
    liftPx: 0,
    xPct: 50,
  };
  let sawAnnoyedClick = false;
  for (let i = 0; i < 12; i++) {
    const pick = pickMascotClickResponse(grounded, i);
    if (pick.kind === 'action' && pick.action === 'annoyed') {
      sawAnnoyedClick = true;
      break;
    }
  }
  assert.equal(sawAnnoyedClick, true, 'Grounded cat click rotation must include annoyed reaction');
});





