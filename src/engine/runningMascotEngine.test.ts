import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bakeCelCellToVectorFrame,
  buildGridCellBoxes,
  buildStandaloneBakedClipSvg,
  deriveInkFromCoatHex,
  detectBorderedSheetGrid,
  renderBakedFrameToSvgString,
} from './animationSetBaker';
import {
  ALL_LOCOMOTION_CLIPS,
  IDLE_TO_JUMPING_CLIP,
  IDLE_TO_RUNNING_CLIP,
  IDLE_TO_WALKING_CLIP,
  JUMPING_LOOP_CLIP,
  LANDING_CLIP,
  RUNNING_ANIMATION_SET,
  RUNNING_LOOP_CLIP,
  RUNNING_TO_IDLE_CLIP,
  RUNNING_TO_WALKING_CLIP,
  WALKING_LOOP_CLIP,
  WALKING_TO_IDLE_CLIP,
  WALKING_TO_RUNNING_CLIP,
} from '../data/mascotSets/runningSet';
import {
  applyClipTuningToClip,
  applyClipTuningToSet,
  buildLoaderCatColorOverrides,
  commandStartJump,
  commandStartRun,
  commandStartWalk,
  commandStopToIdle,
  computeCanonicalExactFrame,
  computeLiquidMorphParams,
  computeMorphBlendWeights,
  createDefaultClipTuningMap,
  createInitialRunningMascotState,
  findBestMatchingFrameIndex,
  generateBakedMascotReactComponent,
  getJumpElevationFactor,
  getPhaseMorphDurationMs,
  getPhasePlaybackRateMultiplier,
  getTransitionVelocityFactor,
  IDLE_LOADER_PALETTE,
  IDLE_LOADER_VIEWBOX,
  interpolateCatPalette,
  isTransitionPhase,
  lerpHexColor,
  resolveEffectivePalette,
  stepRunningMascot,
} from './runningMascotEngine';
import { sampleWalkPawTarget } from './catWalkCycleBaker';
import {
  buildExpandedTailOutlineRing,
  EXACT_IDLE_LOADER_FRAME0,
  interpolateTailSpec,
  LANDING_SIT_TAIL_LOCAL,
  LOADER_CAT_FRAME0_SHADOW,
  LOADER_CAT_FRAME0_TAIL_LOCAL,
  mapLoaderNativeToBakedRight,
  ringHasSelfIntersection,
  RUNNING_SIT_TAIL_LOCAL,
  WALKING_SIT_TAIL_LOCAL,
} from './loaderCatFrame0';
import { serializeRiggedSvg } from './serializeRiggedSvg';

function createSyntheticSheet(width: number, height: number, rows: number, cols: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  rgba.fill(255);
  const top = 60;
  const bottom = height - 10;
  const left = 12;
  const right = width - 12;

  for (let r = 0; r <= rows; r++) {
    const y = Math.round(top + (r * (bottom - top)) / rows);
    for (let x = left; x <= right; x++) {
      const off = (y * width + x) * 4;
      rgba[off] = 175;
      rgba[off + 1] = 175;
      rgba[off + 2] = 175;
    }
  }
  for (let c = 0; c <= cols; c++) {
    const x = Math.round(left + (c * (right - left)) / cols);
    for (let y = top; y <= bottom; y++) {
      const off = (y * width + x) * 4;
      rgba[off] = 175;
      rgba[off + 1] = 175;
      rgba[off + 2] = 175;
    }
  }
  return rgba;
}

function createSyntheticCelCatCell(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  rgba.fill(255);
  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const off = (y * w + x) * 4;
    rgba[off] = r;
    rgba[off + 1] = g;
    rgba[off + 2] = b;
    rgba[off + 3] = 255;
  };

  for (let y = 8; y < 18; y++) {
    for (let x = 8; x < 16; x++) {
      setPx(x, y, 25, 25, 30);
    }
  }

  for (let y = 96; y <= 106; y++) {
    for (let x = 55; x <= 145; x++) {
      const dx = (x - 100) / 45;
      const dy = (y - 101) / 5;
      if (dx * dx + dy * dy <= 1) setPx(x, y, 200, 206, 222);
    }
  }

  for (let y = 30; y <= 98; y++) {
    for (let x = 62; x <= 138; x++) {
      const dx = (x - 100) / 36;
      const dy = (y - 64) / 32;
      const d = dx * dx + dy * dy;
      if (d <= 1) {
        if (d > 0.78) {
          setPx(x, y, 30, 36, 50);
        } else {
          setPx(x, y, 62, 70, 88);
        }
      }
    }
  }

  for (let y = 66; y <= 84; y++) {
    for (let x = 86; x <= 114; x++) {
      setPx(x, y, 242, 244, 248);
    }
  }

  for (let y = 40; y <= 48; y++) {
    for (let x = 94; x <= 104; x++) {
      setPx(x, y, 128, 118, 134);
    }
  }

  return rgba;
}

test('detectBorderedSheetGrid locates 5x6 and 3x4 grid boundaries accurately', () => {
  const rgba5x6 = createSyntheticSheet(600, 360, 5, 6);
  const grid5x6 = detectBorderedSheetGrid(rgba5x6, 600, 360, 5, 6);
  assert.equal(grid5x6.rows, 5);
  assert.equal(grid5x6.cols, 6);
  const cells30 = buildGridCellBoxes(grid5x6, 4);
  assert.equal(cells30.length, 30);

  const rgba3x4 = createSyntheticSheet(600, 360, 3, 4);
  const grid3x4 = detectBorderedSheetGrid(rgba3x4, 600, 360, 3, 4);
  assert.equal(grid3x4.rows, 3);
  assert.equal(grid3x4.cols, 4);
  const cells12 = buildGridCellBoxes(grid3x4, 4);
  assert.equal(cells12.length, 12);
});

test('bakeCelCellToVectorFrame strips corner numbers and extracts shadow, ink, coat, belly, ear', () => {
  const cell = createSyntheticCelCatCell(200, 120);
  const frame = bakeCelCellToVectorFrame(cell, 200, 120, { frameNumber: 1 });
  assert.equal(frame.n, 1);
  assert.ok(frame.sh && frame.sh.length === 4, 'shadow ellipse should be detected');
  assert.ok(frame.ink.startsWith('M'), 'ink silhouette path should exist');
  assert.ok(frame.coat.startsWith('M'), 'coat fill path should exist');
  assert.ok(frame.belly && frame.belly.startsWith('M'), 'enclosed white belly path should exist');
  assert.ok(frame.ear && frame.ear.startsWith('M'), 'mauve inner ear path should exist');
  assert.ok(!frame.ink.includes('M10 '), 'corner number should be stripped');
});

test('all 11 baked locomotion sheets have intact right-facing vector geometry and tuned speeds', () => {
  assert.equal(ALL_LOCOMOTION_CLIPS.length, 11);

  assert.equal(WALKING_LOOP_CLIP.frames.length, 16, '16-frame 4-beat quadruped walk cycle');
  assert.equal(WALKING_LOOP_CLIP.fps, 18);
  assert.equal(WALKING_LOOP_CLIP.canonicalFacing, 'right');

  // Verify 4-beat paw trajectory sweeps full stride with grounded stance & lifted swing
  const pawContact = sampleWalkPawTarget(148, 0.0, 46, 12.8, 0.6);
  const pawPushOff = sampleWalkPawTarget(148, 0.59, 46, 12.8, 0.6);
  const pawMidSwing = sampleWalkPawTarget(148, 0.78, 46, 12.8, 0.6);
  assert.equal(pawContact.isGrounded, true);
  assert.equal(pawPushOff.isGrounded, true);
  assert.ok(pawContact.x - pawPushOff.x > 40, 'stance paw must sweep full stride backward without freezing');
  assert.equal(pawMidSwing.isGrounded, false);
  assert.ok(pawContact.y - pawMidSwing.y >= 11, 'swing paw must lift clearly off the floor');

  assert.equal(JUMPING_LOOP_CLIP.frames.length, 28, 'clean 28-frame pure airborne jumping arc');
  assert.equal(JUMPING_LOOP_CLIP.fps, 32);
  assert.ok(JUMPING_LOOP_CLIP.moveSpeedPx >= 420, 'jumping should cover long horizontal leap distance');

  const thirtyFrameClips = [
    IDLE_TO_RUNNING_CLIP,
    RUNNING_LOOP_CLIP,
    RUNNING_TO_IDLE_CLIP,
    IDLE_TO_WALKING_CLIP,
    WALKING_TO_IDLE_CLIP,
    WALKING_TO_RUNNING_CLIP,
    RUNNING_TO_WALKING_CLIP,
    IDLE_TO_JUMPING_CLIP,
    LANDING_CLIP,
  ];
  for (const clip of thirtyFrameClips) {
    assert.equal(clip.frames.length, 30, `${clip.id} should have 30 frames`);
    assert.ok(clip.fps >= 20 && clip.fps <= 36, `${clip.id} should have tuned smooth fps (${clip.fps})`);
    assert.equal(clip.canonicalFacing, 'right');
  }

  for (const clip of ALL_LOCOMOTION_CLIPS) {
    for (const f of clip.frames) {
      assert.ok(f.ink.length > 50, `${clip.id} frame ${f.n} must have ink path`);
      assert.ok(f.coat.length > 50, `${clip.id} frame ${f.n} must have coat path`);
      assert.ok(f.belly && f.belly.length > 20, `${clip.id} frame ${f.n} must have belly path`);
      assert.ok(f.sh && f.sh.length === 4, `${clip.id} frame ${f.n} must have ground shadow`);
    }
  }
});

test('standalone SVG export supports both Right (unflipped) and Left (mirrored) directions', () => {
  const rightSvg = buildStandaloneBakedClipSvg(WALKING_LOOP_CLIP, {
    coatColor: '#C25E24',
    flipX: false,
  });
  assert.ok(rightSvg.startsWith('<svg '));
  assert.ok(rightSvg.includes('@keyframes'));
  assert.ok(rightSvg.includes('prefers-reduced-motion'));
  assert.ok(rightSvg.includes('#C25E24'));
  assert.ok(rightSvg.includes(deriveInkFromCoatHex('#C25E24')));
  assert.ok(!rightSvg.includes('scale(-1 1)'));

  const leftSvg = buildStandaloneBakedClipSvg(JUMPING_LOOP_CLIP, { flipX: true });
  assert.ok(leftSvg.includes('transform="translate(240 0) scale(-1 1)"'));

  const frameLeftSvg = renderBakedFrameToSvgString(LANDING_CLIP, 10, { flipX: true });
  assert.ok(frameLeftSvg.includes('id="ink-outline"'));
  assert.ok(frameLeftSvg.includes('transform="translate(240 0) scale(-1 1)"'));

  const riggedMirror = serializeRiggedSvg(
    { t: 'svg', p: '0', a: { viewBox: '35 38 210 144' }, c: [{ t: 'circle', p: '0.0', a: { cx: '100', cy: '100', r: '20' } }] },
    { title: 'Cat', baseAccentColor: '#3B4254', parts: {}, animations: [] },
    { viewBox: '35 38 210 144', flipX: true },
  );
  assert.ok(riggedMirror.includes('transform="translate(280 0) scale(-1 1)"'));
});

test('locomotion state machine chains Idle -> Walk -> Run -> Walk -> Idle cleanly', () => {
  let state = createInitialRunningMascotState();
  assert.equal(state.phase, 'idle');

  // 1. Idle -> Idle to Walking -> Walking
  state = commandStartWalk(state, null);
  assert.equal(state.phase, 'idle-to-walking');
  assert.equal(getTransitionVelocityFactor('idle-to-walking', 2), 0);
  assert.ok(getTransitionVelocityFactor('idle-to-walking', 20) > 0.9);

  for (let i = 0; i < 50; i++) {
    state = stepRunningMascot(state, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
  }
  assert.equal(state.phase, 'walking', 'completes idle-to-walking and enters 12f walking loop');
  assert.ok(state.xPct > 28, 'cat walks forward across floor');

  // 2. Walking -> Walking to Running -> Running
  state = commandStartRun(state, null);
  assert.equal(state.phase, 'walking-to-running');
  assert.ok(getTransitionVelocityFactor('walking-to-running', 2) > 0.3);
  assert.ok(getTransitionVelocityFactor('walking-to-running', 26) > 0.95);

  for (let i = 0; i < 45; i++) {
    state = stepRunningMascot(state, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
  }
  assert.equal(state.phase, 'running', 'completes walking-to-running and enters running loop');

  // 3. Running -> Running to Walking -> Walking
  state = commandStartWalk(state, null);
  assert.equal(state.phase, 'running-to-walking');
  assert.ok(getTransitionVelocityFactor('running-to-walking', 1) > 0.9);
  assert.ok(getTransitionVelocityFactor('running-to-walking', 20) < 0.4);

  for (let i = 0; i < 45; i++) {
    state = stepRunningMascot(state, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
  }
  assert.equal(state.phase, 'walking', 'completes running-to-walking and returns to walking loop');

  // 4. Walking -> Walking to Idle -> Idle (Loader Cat)
  state = commandStopToIdle(state);
  assert.equal(state.phase, 'walking-to-idle');
  assert.equal(getTransitionVelocityFactor('walking-to-idle', 20), 0);

  for (let i = 0; i < 50; i++) {
    state = stepRunningMascot(state, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
  }
  assert.equal(state.phase, 'idle', 'completes walking-to-idle and settles cleanly back into idle');
});

test('jumping pipeline chains Idle -> Idle to Jumping -> Jumping -> Landing -> Idle with C1-continuous speed & parabolic arc in both directions', () => {
  // Verify exact C1-continuous horizontal velocity handoffs (zero jolts across phase boundaries!)
  assert.equal(getTransitionVelocityFactor('idle-to-jumping', 10), 0);
  const vTakeoffEnd = getTransitionVelocityFactor('idle-to-jumping', 30);
  const vJumpStart = getTransitionVelocityFactor('jumping', 0);
  assert.ok(Math.abs(vTakeoffEnd - vJumpStart) < 0.001, `idle-to-jumping -> jumping velocity must match (${vTakeoffEnd} vs ${vJumpStart})`);

  const vJumpEnd = getTransitionVelocityFactor('jumping', 28);
  const vLandStart = getTransitionVelocityFactor('landing', 0);
  assert.ok(Math.abs(vJumpEnd - vLandStart) < 0.001, `jumping -> landing velocity must match (${vJumpEnd} vs ${vLandStart})`);
  assert.equal(getTransitionVelocityFactor('landing', 14), 0);

  // Verify smooth frame-rate timing curve (brisk crouch, graceful apex hang-time)
  assert.ok(getPhasePlaybackRateMultiplier('idle-to-jumping', 9.5) > 1.25, 'crouch hold plays briskly');
  assert.ok(getPhasePlaybackRateMultiplier('jumping', 14) < 0.9, 'apex has natural hang-time float');
  assert.ok(getPhasePlaybackRateMultiplier('jumping', 0) > 1.0, 'launch plays briskly');

  // Verify C1-continuous parabolic vertical jump height curve
  assert.equal(getJumpElevationFactor('idle', 0, 30), 0);
  assert.equal(getJumpElevationFactor('idle-to-jumping', 24, 30), 0);
  const takeoffEnd = getJumpElevationFactor('idle-to-jumping', 30, 28);
  const jumpStart = getJumpElevationFactor('jumping', 0, 28);
  assert.ok(Math.abs(takeoffEnd - jumpStart) < 0.001, `takeoff handoff elevation must be continuous (${takeoffEnd} vs ${jumpStart})`);
  const jumpEndElev = getJumpElevationFactor('jumping', 28, 28);
  const landStartElev = getJumpElevationFactor('landing', 0, 28);
  assert.ok(Math.abs(jumpEndElev - landStartElev) < 0.001, `touchdown handoff elevation must be continuous (${jumpEndElev} vs ${landStartElev})`);
  const apex = getJumpElevationFactor('jumping', 12.1, 28);
  assert.ok(apex > 0.99, `jump apex should reach ~1.0 (got ${apex})`);
  assert.equal(getJumpElevationFactor('landing', 2, 30), 0);

  // Right-facing jump
  let rightState = createInitialRunningMascotState();
  rightState.xPct = 22;
  rightState.facing = 'right';
  rightState = commandStartJump(rightState, null);
  assert.equal(rightState.phase, 'idle-to-jumping');
  assert.equal(getTransitionVelocityFactor('idle-to-jumping', 10), 0);
  assert.ok(getTransitionVelocityFactor('idle-to-jumping', 28.5) > 0.85);

  let sawJumping = false;
  let sawLanding = false;
  let settledIdle = false;
  for (let i = 0; i < 160; i++) {
    rightState = stepRunningMascot(rightState, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
    if (rightState.phase === 'jumping') sawJumping = true;
    if (rightState.phase === 'landing') sawLanding = true;
    if (sawLanding && rightState.phase === 'idle') {
      settledIdle = true;
      break;
    }
  }
  assert.equal(sawJumping, true, 'should enter airborne jumping phase');
  assert.equal(sawLanding, true, 'should enter landing absorb phase');
  assert.equal(settledIdle, true, 'should settle back into idle after landing');
  assert.ok(rightState.xPct - 22 >= 40, `right-facing jump should cover long distance (traveled ${(rightState.xPct - 22).toFixed(1)}%)`);

  // Left-facing jump
  let leftState = createInitialRunningMascotState();
  leftState.xPct = 78;
  leftState.facing = 'left';
  leftState = commandStartJump(leftState, null);
  assert.equal(leftState.phase, 'idle-to-jumping');
  assert.equal(leftState.facing, 'left');

  for (let i = 0; i < 160; i++) {
    leftState = stepRunningMascot(leftState, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
    if (leftState.phase === 'idle') break;
  }
  assert.equal(leftState.phase, 'idle');
  assert.ok(78 - leftState.xPct >= 40, `left-facing jump should cover long distance (traveled ${(78 - leftState.xPct).toFixed(1)}%)`);

  // Mid-stride jump from walking launches smoothly from takeoff frame 22 instead of popping mid-air
  const midWalk = commandStartJump(
    { ...createInitialRunningMascotState(), phase: 'walking', xPct: 40 },
    null,
  );
  assert.equal(midWalk.phase, 'idle-to-jumping');
  assert.equal(midWalk.frameIndex, 22);
});

test('direct Idle -> Running -> Target Arrival -> Running to Idle -> Idle and TSX pack export work', () => {
  let state = createInitialRunningMascotState();
  state = commandStartRun(state, 80);
  assert.equal(state.phase, 'idle-to-running');

  let sawRunning = false;
  let sawBraking = false;
  let settledIdle = false;
  for (let i = 0; i < 240; i++) {
    state = stepRunningMascot(state, RUNNING_ANIMATION_SET, 33.4, { stageWidthPx: 960 });
    if (state.phase === 'running') sawRunning = true;
    if (state.phase === 'running-to-idle') sawBraking = true;
    if (sawBraking && state.phase === 'idle') {
      settledIdle = true;
      break;
    }
  }
  assert.equal(sawRunning, true);
  assert.equal(sawBraking, true);
  assert.equal(settledIdle, true);

  const tsx = generateBakedMascotReactComponent(RUNNING_ANIMATION_SET);
  assert.ok(tsx.includes('export function EyelessCatMascot'));
  assert.ok(tsx.includes('idleToWalking'));
  assert.ok(tsx.includes('walkingLoop'));
  assert.ok(tsx.includes('walkingToIdle'));
  assert.ok(tsx.includes('walkingToRunning'));
  assert.ok(tsx.includes('runningToWalking'));
  assert.ok(tsx.includes('idleToJumping'));
  assert.ok(tsx.includes('jumpingLoop'));
  assert.ok(tsx.includes('landing'));
  assert.ok(tsx.includes("facing === 'left'"));
});

test('walking cat proportions align 1:1 with adjacent transition clips (idleToWalking f30 & walkingToIdle f01)', () => {
  const pathBbox = (d: string) => {
    const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      if (nums[i] < minX) minX = nums[i];
      if (nums[i] > maxX) maxX = nums[i];
      if (nums[i + 1] < minY) minY = nums[i + 1];
      if (nums[i + 1] > maxY) maxY = nums[i + 1];
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2 };
  };

  const i2wEnd = pathBbox(IDLE_TO_WALKING_CLIP.frames[IDLE_TO_WALKING_CLIP.frames.length - 1].ink);
  const w2iStart = pathBbox(WALKING_TO_IDLE_CLIP.frames[0].ink);
  const walkF1 = pathBbox(WALKING_LOOP_CLIP.frames[0].ink);
  const walkBelly = pathBbox(WALKING_LOOP_CLIP.frames[0].belly ?? '');
  const i2wBelly = pathBbox(IDLE_TO_WALKING_CLIP.frames[IDLE_TO_WALKING_CLIP.frames.length - 1].belly ?? '');

  // Head/ear top, silhouette height, width, center X, and belly vertical placement must match within ~3px
  assert.ok(Math.abs(walkF1.minY - i2wEnd.minY) <= 2.5, `head/ear minY should match (${walkF1.minY} vs ${i2wEnd.minY})`);
  assert.ok(Math.abs(walkF1.h - w2iStart.h) <= 2.5, `silhouette height should match (${walkF1.h} vs ${w2iStart.h})`);
  assert.ok(Math.abs(walkF1.cx - i2wEnd.cx) <= 2.0, `center X should match (${walkF1.cx} vs ${i2wEnd.cx})`);
  assert.ok(Math.abs(walkBelly.minY - i2wBelly.minY) <= 2.5, `belly top Y should match (${walkBelly.minY} vs ${i2wBelly.minY})`);
  assert.ok(Math.abs(walkBelly.maxY - i2wBelly.maxY) <= 2.5, `belly bottom Y should match (${walkBelly.maxY} vs ${i2wBelly.maxY})`);
});

test('seamless morphing: pose-matched handoffs, opaque-preserving blend weights, smooth velocity continuity, and centered Idle viewBox', () => {
  // 1. Pose-matched entry indices are deterministic and inside valid loop bounds
  const walkEntryFromIdle = findBestMatchingFrameIndex(
    IDLE_TO_WALKING_CLIP,
    IDLE_TO_WALKING_CLIP.frames.length - 1,
    WALKING_LOOP_CLIP,
  );
  const walkEntryFromRun = findBestMatchingFrameIndex(
    RUNNING_TO_WALKING_CLIP,
    RUNNING_TO_WALKING_CLIP.frames.length - 1,
    WALKING_LOOP_CLIP,
  );
  assert.ok(walkEntryFromIdle >= 0 && walkEntryFromIdle < WALKING_LOOP_CLIP.frames.length);
  assert.ok(walkEntryFromRun >= 0 && walkEntryFromRun < WALKING_LOOP_CLIP.frames.length);

  // 2. Opaque-preserving morph blend never dips below 0.88 effective combined alpha
  assert.equal(computeMorphBlendWeights(0).outOpacity, 1);
  assert.equal(computeMorphBlendWeights(1).outOpacity, 0);
  assert.equal(computeMorphBlendWeights(1).inOpacity, 1);
  for (let i = 0; i <= 20; i++) {
    const { outOpacity, inOpacity } = computeMorphBlendWeights(i / 20);
    const combinedAlpha = outOpacity + (1 - outOpacity) * inOpacity;
    assert.ok(combinedAlpha >= 0.88, `morph midpoint alpha must remain solid (got ${combinedAlpha.toFixed(3)} at t=${i / 20})`);
  }

  // 3. Morph durations stay subtle & responsive: Idle handoffs ~220ms, gait ~150ms, airborne ~105ms
  assert.ok(getPhaseMorphDurationMs('idle', 'idle-to-walking') >= 180 && getPhaseMorphDurationMs('idle', 'idle-to-walking') <= 240);
  assert.ok(getPhaseMorphDurationMs('landing', 'idle') >= 180 && getPhaseMorphDurationMs('landing', 'idle') <= 240);
  assert.ok(getPhaseMorphDurationMs('idle-to-jumping', 'jumping') <= 120);
  assert.equal(getPhaseMorphDurationMs('walking', 'walking'), 0);

  // 4. Critically-damped velocity prevents abrupt speed snaps on mid-stride gait shifts
  let state = createInitialRunningMascotState();
  state = { ...state, phase: 'running', velocityPx: 225, facing: 'right', xPct: 30 };
  state = commandStartWalk(state, null);
  const afterOneFrame = stepRunningMascot(state, RUNNING_ANIMATION_SET, 16.6, { stageWidthPx: 960 });
  assert.ok(
    Math.abs(afterOneFrame.velocityPx - 225) < 40,
    `velocity should blend smoothly across running -> running-to-walking (got ${afterOneFrame.velocityPx.toFixed(1)})`,
  );

  // 5. IDLE_LOADER_VIEWBOX is exact 16:10 1:1 native scale (240x150) centered on sitting cat body midpoint (x=146)
  const [vx, vy, vw, vh] = IDLE_LOADER_VIEWBOX.split(' ').map(Number);
  assert.equal(vw / vh, 240 / 150, 'Idle Loader viewBox must match 16:10 baked aspect ratio');
  assert.equal(vw, 240, 'Idle Loader viewBox must use 1:1 native scale width');
  assert.equal(vh, 150, 'Idle Loader viewBox must use 1:1 native scale height');
  assert.equal(vx + vw / 2, 146, 'Idle Loader viewBox must center sitting cat body midpoint at native x=146');
  const pawsMapped = mapLoaderNativeToBakedRight(140.31, 161.94);
  const earsMapped = mapLoaderNativeToBakedRight(140.31, 52.73);
  assert.ok(Math.abs(pawsMapped.y - 143) <= 0.5, `Idle Loader paws must rest on y=143 baseline (got ${pawsMapped.y})`);
  assert.ok(Math.abs(earsMapped.y - 33.7) <= 0.5, `Idle Loader ears must match sitting height (got ${earsMapped.y})`);
  assert.equal(vy, 19);
});

test('single-cat subtle liquid blur morph: gamma hex lerp, palette morph, Loader Cat overrides, and zero-artifact endpoints', () => {
  // 1. Gamma-aware hex color interpolation preserves exact endpoints & produces rich valid hex midpoints
  assert.equal(lerpHexColor('#333A4E', '#C97A42', 0), '#333A4E');
  assert.equal(lerpHexColor('#333A4E', '#C97A42', 1), '#C97A42');
  const midHex = lerpHexColor('#333A4E', '#C97A42', 0.5);
  assert.match(midHex, /^#[0-9A-F]{6}$/);
  assert.notEqual(midHex, '#333A4E');
  assert.notEqual(midHex, '#C97A42');

  // 2. Full 5-channel palette interpolation smoothly bridges Idle Loader Cat and Ginger Baked Cat
  const bakedGinger = resolveEffectivePalette(WALKING_LOOP_CLIP.palette, '#C97A42');
  const midPalette = interpolateCatPalette(IDLE_LOADER_PALETTE, bakedGinger, 0.5);
  assert.match(midPalette.coat, /^#[0-9A-F]{6}$/);
  assert.match(midPalette.ink, /^#[0-9A-F]{6}$/);
  assert.match(midPalette.belly, /^#[0-9A-F]{6}$/);
  assert.match(midPalette.shadow, /^#[0-9A-F]{6}$/);
  assert.notEqual(midPalette.coat, IDLE_LOADER_PALETTE.coat);
  assert.notEqual(midPalette.belly, IDLE_LOADER_PALETTE.belly);

  // 3. Loader Cat color override map remaps coat, mid-shade, ink, belly, and shadow cleanly
  const overrides = buildLoaderCatColorOverrides(midPalette, false);
  assert.equal(overrides['#333a4e'], midPalette.coat);
  assert.equal(overrides['#212432'], midPalette.ink);
  assert.equal(overrides['#d9deed'], midPalette.belly);
  assert.equal(overrides['#9999c2'], midPalette.shadow);
  assert.equal(buildLoaderCatColorOverrides(midPalette, true)['#9999c2'], 'transparent');

  // 4. Single-cat subtle liquid filter envelope is exact identity at t=0 and t=1, peaks subtly at t=0.5
  const start = computeLiquidMorphParams(0, { isIdleTransition: true });
  const preHandoff = computeLiquidMorphParams(0.45, { isIdleTransition: true });
  const mid = computeLiquidMorphParams(0.5, { isIdleTransition: true });
  const end = computeLiquidMorphParams(1, { isIdleTransition: true });

  assert.equal(start.blurX, 0);
  assert.equal(start.blurY, 0);
  assert.equal(start.liquidWavePx, 0);
  assert.equal(start.scaleX, 1);
  assert.equal(start.scaleY, 1);
  assert.equal(start.bridgeFactor, 0);
  assert.equal(start.activeStage, 'outgoing');

  assert.equal(end.blurX, 0);
  assert.equal(end.blurY, 0);
  assert.equal(end.liquidWavePx, 0);
  assert.equal(end.scaleX, 1);
  assert.equal(end.scaleY, 1);
  assert.equal(end.bridgeFactor, 0);
  assert.equal(end.colorT, 1);
  assert.equal(end.activeStage, 'incoming');

  // 5. Strictly 1 cat handoff with subtle small blur + gentle liquid wave (never heavy/blobby)
  assert.equal(preHandoff.activeStage, 'outgoing');
  assert.ok(preHandoff.bridgeFactor > 0.45 && preHandoff.bridgeFactor <= 0.5);
  assert.equal(mid.activeStage, 'incoming');
  assert.ok(mid.bridgeFactor < -0.4 && mid.bridgeFactor >= -0.5);

  assert.ok(mid.blurX >= 1.0 && mid.blurX <= 1.8, `small subtle horizontal blur expected (got ${mid.blurX})`);
  assert.ok(mid.blurY >= 0.8 && mid.blurY <= 1.6, `small subtle vertical blur expected (got ${mid.blurY})`);
  assert.ok(mid.liquidWavePx >= 1.5 && mid.liquidWavePx <= 3.5, `gentle liquid wave expected (got ${mid.liquidWavePx})`);
  assert.ok(mid.colorSaturation > 1.02 && mid.colorSaturation <= 1.15, `subtle chromatic sheen expected (got ${mid.colorSaturation})`);
  assert.ok(mid.scaleX > 1.005 && mid.scaleX <= 1.04 && mid.scaleY < 0.995, 'subtle fluid buoyancy expected');

  // 6. Coat color wave stays on live single incoming cat throughout (zero pose freeze or jump)
  assert.equal(computeLiquidMorphParams(0.2, { isColorWave: true }).activeStage, 'incoming');
  assert.equal(computeLiquidMorphParams(0.2, { isColorWave: true }).bridgeFactor, 0);
});

test('non-destructive transition frame curation & transition speed controls keep source SVGs intact while speeding up transitions', () => {
  const tuningMap = createDefaultClipTuningMap();
  const tunedSet = applyClipTuningToSet(RUNNING_ANIMATION_SET, tuningMap);

  // 1. Source 30f SVGs are NEVER deleted or mutated
  assert.equal(IDLE_TO_WALKING_CLIP.frames.length, 30);
  assert.equal(IDLE_TO_RUNNING_CLIP.frames.length, 30);
  assert.equal(IDLE_TO_JUMPING_CLIP.frames.length, 30);

  // 2. Curated transitions play far fewer redundant frames (~14-16f) at snappier FPS (~400-550ms total!)
  assert.ok(tunedSet.idleToWalking!.frames.length <= 18 && tunedSet.idleToWalking!.frames.length >= 12);
  assert.ok(tunedSet.transitionIn!.frames.length <= 18 && tunedSet.transitionIn!.frames.length >= 12);
  assert.ok(tunedSet.idleToJumping!.frames.length <= 16 && tunedSet.idleToJumping!.frames.length >= 12);
  const idleToWalkMs = (tunedSet.idleToWalking!.frames.length / tunedSet.idleToWalking!.fps) * 1000;
  const idleToJumpMs = (tunedSet.idleToJumping!.frames.length / tunedSet.idleToJumping!.fps) * 1000;
  assert.ok(idleToWalkMs <= 600, `curated idle-to-walking should complete in <=600ms (got ${idleToWalkMs.toFixed(0)}ms)`);
  assert.ok(idleToJumpMs <= 500, `curated idle-to-jumping should complete in <=500ms (got ${idleToJumpMs.toFixed(0)}ms)`);

  // Loops remain untouched at full frame count by default
  assert.equal(tunedSet.walkingLoop!.frames.length, WALKING_LOOP_CLIP.frames.length);
  assert.equal(tunedSet.loop.frames.length, RUNNING_LOOP_CLIP.frames.length);
  assert.equal(tunedSet.jumpingLoop!.frames.length, JUMPING_LOOP_CLIP.frames.length);

  // 3. Canonical pose timeline mapping preserves exact takeoff height even with disabled frames
  const tunedJumpFrames = tunedSet.idleToJumping!.frames;
  const lastFrameIdx = tunedJumpFrames.length - 1;
  const canonicalLast = computeCanonicalExactFrame(tunedJumpFrames, lastFrameIdx, 0);
  assert.equal(canonicalLast, 29, 'last active frame (n=30) must map to canonical index 29');
  assert.ok(getJumpElevationFactor('idle-to-jumping', canonicalLast, 28) > 0.1, 'takeoff lift must engage accurately on curated jump');

  // 4. transitionSpeedMultiplier accelerates transition phases without altering loop phase playback speed
  assert.equal(isTransitionPhase('idle-to-running'), true);
  assert.equal(isTransitionPhase('idle-to-jumping'), true);
  assert.equal(isTransitionPhase('walking'), false);
  assert.equal(isTransitionPhase('running'), false);

  let normalSt = commandStartRun(createInitialRunningMascotState(), null);
  let fastSt = commandStartRun(createInitialRunningMascotState(), null);
  for (let i = 0; i < 12; i++) {
    normalSt = stepRunningMascot(normalSt, tunedSet, 25, { stageWidthPx: 960, transitionSpeedMultiplier: 1 });
    fastSt = stepRunningMascot(fastSt, tunedSet, 25, { stageWidthPx: 960, transitionSpeedMultiplier: 1.75 });
  }
  const fastAhead = fastSt.phase === 'running' || fastSt.frameIndex > normalSt.frameIndex;
  assert.equal(fastAhead, true, '1.75x transitionSpeedMultiplier must complete idle-to-running noticeably faster');

  // 5. Standalone SVG export respects disabledFrames while leaving source clip untouched
  const tunedSvg = buildStandaloneBakedClipSvg(IDLE_TO_JUMPING_CLIP, {
    disabledFrames: tuningMap['cat-idle-to-jumping'].disabledFrames,
  });
  const activeCount = applyClipTuningToClip(IDLE_TO_JUMPING_CLIP, tuningMap['cat-idle-to-jumping']).frames.length;
  const exportedGroups = (tunedSvg.match(/<g class="cat-idle-to-jumping-f\d+">/g) ?? []).length;
  assert.equal(exportedGroups, activeCount, 'exported SVG should include only enabled frames');
  assert.equal(IDLE_TO_JUMPING_CLIP.frames.length, 30, 'source clip still retains all 30 SVGs');
});

test('all transitions into Idle end on the exact first frame of Idle (Loader Cat) and hand off cleanly', () => {
  const intoIdleClips = [
    WALKING_TO_IDLE_CLIP,
    RUNNING_TO_IDLE_CLIP,
    LANDING_CLIP,
  ];
  const tunedSet = applyClipTuningToSet(RUNNING_ANIMATION_SET, createDefaultClipTuningMap());
  const tunedIntoIdle = [
    tunedSet.walkingToIdle!,
    tunedSet.transitionOut!,
    tunedSet.landing!,
  ];

  for (const clip of [...intoIdleClips, ...tunedIntoIdle]) {
    const last = clip.frames[clip.frames.length - 1];
    assert.equal(last.n, 30, `${clip.id} must end on frame 30`);
    assert.equal(last.ink, EXACT_IDLE_LOADER_FRAME0.ink, `${clip.id} final ink must match exact Idle Loader Cat Frame 0`);
    assert.equal(last.coat, EXACT_IDLE_LOADER_FRAME0.coat, `${clip.id} final coat (body + curled S-tail) must match exact Idle Loader Cat Frame 0`);
    assert.equal(last.belly, EXACT_IDLE_LOADER_FRAME0.belly, `${clip.id} final belly must match exact Idle Loader Cat Frame 0`);
    assert.deepEqual(last.sh, LOADER_CAT_FRAME0_SHADOW, `${clip.id} final shadow must match exact Idle Loader Cat Frame 0`);
  }

  // Exact-frame handoff morph keeps Idle Loader Cat razor-sharp at t=0 with zero blur/distortion
  const handoffMid = computeLiquidMorphParams(0.5, { isIdleTransition: true, isExactFrameHandoff: true });
  assert.equal(handoffMid.activeStage, 'incoming');
  assert.equal(handoffMid.blurX, 0);
  assert.equal(handoffMid.blurY, 0);
  assert.equal(handoffMid.liquidWavePx, 0);
  assert.equal(handoffMid.scaleX, 1);
  assert.equal(handoffMid.scaleY, 1);
  assert.equal(handoffMid.skewDeg, 0);
  assert.equal(handoffMid.bridgeFactor, 0);
  assert.ok(handoffMid.colorT > 0.4 && handoffMid.colorT < 0.6);

  // Even on a large dt tick, walking-to-idle / running-to-idle / landing never skip their final Frame 30 before entering Idle
  for (const phase of ['walking-to-idle', 'running-to-idle', 'landing'] as const) {
    const clip = phase === 'walking-to-idle'
      ? tunedSet.walkingToIdle!
      : phase === 'running-to-idle'
        ? tunedSet.transitionOut!
        : tunedSet.landing!;
    const nearEnd = {
      ...createInitialRunningMascotState(),
      phase,
      frameIndex: clip.frames.length - 2,
      frameAccum: 0.9,
    };
    const afterBigDt = stepRunningMascot(nearEnd, tunedSet, 80, { stageWidthPx: 960, speedMultiplier: 1.25 });
    assert.equal(afterBigDt.phase, phase, `${phase} must pause on final exact Frame 30 instead of skipping straight to idle`);
    assert.equal(afterBigDt.frameIndex, clip.frames.length - 1, `${phase} must land on last frame index`);
    const nextStep = stepRunningMascot(afterBigDt, tunedSet, 50, { stageWidthPx: 960, speedMultiplier: 1.25 });
    assert.equal(nextStep.phase, 'idle', `${phase} settles into idle immediately after presenting Frame 30`);
  }

  // Every interpolated tail curl-up outline must be a simple polygon with zero self-intersections (no evenodd pinholes)
  for (const [name, startSpec] of [
    ['walking', WALKING_SIT_TAIL_LOCAL],
    ['landing', LANDING_SIT_TAIL_LOCAL],
    ['running', RUNNING_SIT_TAIL_LOCAL],
  ] as const) {
    for (let step = 0; step <= 10; step++) {
      const t = step / 10;
      const ring = buildExpandedTailOutlineRing(interpolateTailSpec(startSpec, LOADER_CAT_FRAME0_TAIL_LOCAL, t));
      assert.equal(ringHasSelfIntersection(ring), false, `${name} tail outline at t=${t} must not self-intersect`);
    }
  }
});



