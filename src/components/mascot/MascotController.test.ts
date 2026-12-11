import test from 'node:test';
import assert from 'node:assert/strict';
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
  stepMascotController,
} from './MascotController';
import {
  getRequiredClipIdsForCommand,
  IDLE_LOADER_CLIP_ID,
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
    'cat-floating-loop',
    'cat-floating-and-curve',
    'cat-floating-c-stretch',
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
  ].map((id) => [id, makeClip(id, 10, 20)]),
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
  let sawFloatLoop = false;
  let minLift = 999;
  let maxLift = 0;
  for (let i = 0; i < 80; i++) {
    s = stepMascotController(s, 40, { stageWidthPx: 900, clips: TEST_CLIPS });
    if (Math.abs(s.bankDeg) > 1.8) sawBank = true;
    if (s.activeClipId === 'cat-floating-loop') sawFloatLoop = true;
    if (s.liftPx < minLift) minLift = s.liftPx;
    if (s.liftPx > maxLift) maxLift = s.liftPx;
  }
  assert.equal(sawBank, true, 'Curvy flight should bank smoothly with climb/dive angle');
  assert.equal(sawFloatLoop, true, 'Curvy flight should smoothly play the upgraded cat-floating-loop');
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

  // Floating: 20 intact centered frames, zero wrapped wide frames
  const floating = JSON.parse(fs.readFileSync(path.join(setsDir, 'floating.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(floating.frames.length, 20);
  for (const fr of floating.frames) {
    const b = computeBBox(fr.ink);
    assert.ok(b.w < 130, `floating F${fr.n} should not be edge-wrapped (w=${b.w})`);
    assert.ok(b.minY >= 10, `floating F${fr.n} top ears should not clip (minY=${b.minY})`);
    assert.ok(Math.abs(b.cx - 120) < 2, `floating F${fr.n} should be centered (cx=${b.cx})`);
  }

  // Rolling over: zero stray top-edge baked numbers, full scale across rows 2 & 3
  const rolling = JSON.parse(fs.readFileSync(path.join(setsDir, 'rollingOver.json'), 'utf8')) as BakedAnimationClip;
  for (const fr of rolling.frames) {
    const b = computeBBox(fr.ink);
    assert.ok(b.minY > 20, `rollingOver F${fr.n} should have no stray top-edge numbers (minY=${b.minY})`);
    assert.ok(b.h >= 45, `rollingOver F${fr.n} should be full-scale (h=${b.h})`);
  }

  // Stealth: clean stalking loopRange and full-scale stalking frames
  const stealth = JSON.parse(fs.readFileSync(path.join(setsDir, 'stealth.json'), 'utf8')) as BakedAnimationClip;
  assert.deepEqual(stealth.loopRange, [13, 27]);
  for (let i = 13; i <= 27; i++) {
    const b = computeBBox(stealth.frames[i].ink);
    assert.ok(b.w >= 100 && b.h >= 48, `stealth loop F${stealth.frames[i].n} should be full stalking scale (${b.w}x${b.h})`);
  }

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

  const runPivot = JSON.parse(fs.readFileSync(path.join(setsDir, 'runPivot.json'), 'utf8')) as BakedAnimationClip;
  assert.equal(runPivot.frames.length, 12);
  const rpStartBelly = computeBBox(runPivot.frames[0].belly!).cx - computeBBox(runPivot.frames[0].ink).cx;
  const rpEndBelly = computeBBox(runPivot.frames[11].belly!).cx - computeBBox(runPivot.frames[11].ink).cx;
  assert.ok(rpStartBelly > 10, `runPivot F1 must start facing RIGHT (bellyRelX=${rpStartBelly.toFixed(1)})`);
  assert.ok(rpEndBelly < -10, `runPivot F12 must finish facing LEFT (bellyRelX=${rpEndBelly.toFixed(1)})`);

  for (const floatFile of ['floatingLoop.json', 'floating.json', 'floatingAndCurve.json', 'floatingCStretch.json']) {
    const fc = JSON.parse(fs.readFileSync(path.join(setsDir, floatFile), 'utf8')) as BakedAnimationClip;
    for (const fr of fc.frames) {
      if (!fr.belly) continue;
      const bRel = computeBBox(fr.belly).cx - computeBBox(fr.ink).cx;
      assert.ok(
        bRel > 0,
        `${floatFile} F${fr.n} must canonically face RIGHT (bellyRelX=${bRel.toFixed(1)})`,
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


