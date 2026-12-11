import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_LECTURE_PAGES,
  LECTURE_REQUIRED_CLIP_IDS,
  buildCompanionBezierTravel,
  commandClickCat,
  commandCompanionBreak,
  commandGoToHotspot,
  commandHoverCat,
  createInitialLectureCompanionState,
  evaluateCompanionBezier,
  isAerialCompanionActivity,
  parseCustomLectureNotes,
  stepLectureCompanion,
  type LectureCompanionState,
} from './lectureGuideEngine';
import { hasMascotClipImporter } from '../data/mascotSets/catalog';

const MOCK_META: Record<
  string,
  { frameCount: number; fps: number; poseHolds?: Array<{ startIndex: number; endIndex: number; rateMul: number }> }
> = {
  'cat-walking-16f': { frameCount: 16, fps: 18 },
  'cat-idle-pointing': { frameCount: 16, fps: 10 },
  'cat-floating-pointing': { frameCount: 16, fps: 10 },
  'cat-floating-and-curve': { frameCount: 18, fps: 24 },
  'cat-floating-front-play': { frameCount: 12, fps: 11 },
  'cat-floating-twirl': { frameCount: 16, fps: 13 },
  'cat-floating-front-stretch': {
    frameCount: 12,
    fps: 10,
    poseHolds: [{ startIndex: 4, endIndex: 7, rateMul: 0.26 }],
  },
  'cat-curl-up': { frameCount: 30, fps: 24 },
  'cat-curled-nap': { frameCount: 30, fps: 12 },
  'cat-stretching': {
    frameCount: 30,
    fps: 14,
    poseHolds: [
      { startIndex: 6, endIndex: 9, rateMul: 0.24 },
      { startIndex: 14, endIndex: 18, rateMul: 0.21 },
    ],
  },
  'cat-head-tilt-curious': { frameCount: 16, fps: 10 },
  'cat-happy-purr': { frameCount: 10, fps: 9 },
  'cat-cozy-reading': { frameCount: 16, fps: 9 },
};

test('every required Lecture Guide clip ID has a registered catalog importer', () => {
  for (const id of LECTURE_REQUIRED_CLIP_IDS) {
    assert.equal(hasMascotClipImporter(id), true, `Missing catalog importer for ${id}`);
  }
});

test('companion travels along a positive upward arc to diagram callouts and points upon arrival', () => {
  const page = BUILTIN_LECTURE_PAGES[0];
  let state = createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES);
  assert.equal(state.clipId, 'cat-floating-pointing');

  // Move from hotspot 0 (left) -> hotspot 1 (right diagram callout)
  state = commandGoToHotspot(state, page, 1);
  assert.equal(state.activity, 'traveling-float');
  assert.ok(state.travel);

  // Midpoint of aerial Bezier travel must arch positively upward (smaller Y% on screen than linear midpoint!)
  const mid = evaluateCompanionBezier(state.travel!, 0.5);
  const linearMidY = (state.travel!.y0 + state.travel!.y3) / 2;
  assert.ok(mid.yPct < linearMidY, `Expected upward arch (midY=${mid.yPct} < linear=${linearMidY})`);

  // Advance until arrival
  for (let i = 0; i < 40 && state.travel; i++) {
    state = stepLectureCompanion(state, 50, page, MOCK_META);
  }
  assert.equal(state.travel, null);
  assert.equal(state.activity, 'explaining-float');
  assert.equal(state.clipId, 'cat-floating-pointing');
  assert.equal(state.facing, page.hotspots[1].facing);
});

test('companion switches to seated Idle Pointing for grounded clinical notes', () => {
  const page = BUILTIN_LECTURE_PAGES[0];
  let state = createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES);

  // Hotspot 3 is a grounded concept note (preferFloat: false)
  state = commandGoToHotspot(state, page, 3);
  for (let i = 0; i < 50 && state.travel; i++) {
    state = stepLectureCompanion(state, 50, page, MOCK_META);
  }
  assert.equal(state.activity, 'explaining-idle');
  assert.equal(state.clipId, 'cat-idle-pointing');
});

test('hovering and clicking the cat emit halo/burst VFX and separate floating vs grounded reactions', () => {
  const page = BUILTIN_LECTURE_PAGES[0];
  let state = createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES);
  assert.equal(state.activity, 'explaining-float');

  state = commandHoverCat(state, true);
  assert.equal(state.isHovered, true);
  assert.equal(state.lastVfxPulses[0]?.type, 'hover-halo');

  state = stepLectureCompanion(state, 80, page, MOCK_META);
  assert.ok(state.hoverEnergy > 0.3, 'hoverEnergy should ramp up smoothly');

  // Floating click 1: Zero-G Float Twirl
  state = commandClickCat(state);
  assert.equal(state.activity, 'react-float-twirl');
  assert.equal(state.clipId, 'cat-floating-twirl');
  assert.equal(isAerialCompanionActivity(state.activity), true);
  assert.equal(state.lastVfxPulses[0]?.type, 'click-burst');

  // Floating click 2: Playfully darts/runs away across the sky to the opposite side and settles in inward-facing relax-idle (never pointing backwards!)
  const startX = state.xPct;
  state = commandClickCat(state);
  assert.equal(state.activity, 'traveling-float');
  assert.equal(state.clipId, 'cat-floating-and-curve');
  assert.ok(state.travel && Math.abs(state.travel.x3 - startX) >= 40, 'Floating run-away should dart across to the opposite side');
  let arrivedFlyAway = state;
  for (let i = 0; i < 50 && arrivedFlyAway.travel; i++) {
    arrivedFlyAway = stepLectureCompanion(arrivedFlyAway, 50, page, MOCK_META);
  }
  assert.equal(arrivedFlyAway.travel, null);
  assert.equal(arrivedFlyAway.activity, 'relax-idle', 'Fly-away must settle into floating idle instead of pointing backwards');
  assert.equal(arrivedFlyAway.clipId, 'cat-floating');
  assert.equal(arrivedFlyAway.facing, 'left', 'At right edge x=82, cat must face inward (left) toward the lecture page');

  // Floating click 3: Float Play Cheer (still aerial, never grounded!)
  state = commandClickCat(state);
  assert.equal(state.activity, 'react-float-play');
  assert.equal(state.clipId, 'cat-floating-front-play');
  assert.equal(isAerialCompanionActivity(state.activity), true);

  // Grounded clicks ONLY trigger grounded reactions (Purr -> Curious -> Belly Rub), never floating!
  let grounded: LectureCompanionState = {
    ...createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES),
    activity: 'explaining-idle',
    clipId: 'cat-idle-pointing',
    clickReactionIndex: 0,
  };
  grounded = commandClickCat(grounded);
  assert.equal(grounded.activity, 'react-purr');
  assert.equal(isAerialCompanionActivity(grounded.activity), false);

  grounded = commandClickCat(grounded);
  assert.equal(grounded.activity, 'react-curious');
  assert.equal(isAerialCompanionActivity(grounded.activity), false);

  grounded = commandClickCat(grounded);
  assert.equal(grounded.activity, 'react-belly-rub');
  assert.equal(grounded.clipId, 'cat-idle-belly-rub');
  assert.equal(isAerialCompanionActivity(grounded.activity), false);
});

test('napping break curls up smoothly and settles into curled nap with Zzz pulses', () => {
  const page = BUILTIN_LECTURE_PAGES[0];
  let state = createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES);
  state = commandCompanionBreak(state, 'nap');

  for (let i = 0; i < 80 && state.activity !== 'relax-nap'; i++) {
    state = stepLectureCompanion(state, 50, page, MOCK_META);
  }
  assert.equal(state.activity, 'relax-nap');
  assert.equal(state.clipId, 'cat-curled-nap');
});

test('study, curious, purr, and relieving pose-hold stretch breaks work seamlessly on lecture pages', () => {
  const page = BUILTIN_LECTURE_PAGES[0];
  let state = createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES);

  const studying = commandCompanionBreak(state, 'study');
  assert.equal(studying.activity, 'relax-study');
  assert.equal(studying.clipId, 'cat-cozy-reading');

  const curious = commandCompanionBreak(state, 'curious');
  assert.equal(curious.activity, 'react-curious');
  assert.equal(curious.clipId, 'cat-head-tilt-curious');

  const purring = commandCompanionBreak(state, 'purr');
  assert.equal(purring.activity, 'react-purr');
  assert.equal(purring.clipId, 'cat-happy-purr');

  // Verify relieving poseHolds slow frame advancement inside cat-stretching peak hold (idx 16)
  state = {
    ...commandCompanionBreak({ ...state, activity: 'explaining-idle' }, 'stretch'),
    frameIndex: 16,
    frameAccum: 0,
  };
  assert.equal(state.clipId, 'cat-stretching');
  assert.ok(state.activityDurationMs >= 5000, 'Stretch break should last long enough to savor holds');
  const afterHoldStep = stepLectureCompanion(state, 100, page, MOCK_META);
  // At 14 fps without hold, 100ms would advance 1.4 frames -> frameIndex 17; with 0.21x hold it stays on frame 16!
  assert.equal(afterHoldStep.frameIndex, 16, 'Peak stretch poseHold should linger smoothly on frame 16');
});

test('parseCustomLectureNotes extracts bullet points into interactive hotspots', () => {
  const parsed = parseCustomLectureNotes(
    'Cardiology_Week4.md',
    '# Cardiac Output\n- Frank-Starling law increases stroke volume with venous return.\n- Sympathetic beta-1 stimulation elevates heart rate and contractility.\n- Afterload rises when systemic vascular resistance increases.',
  );
  assert.equal(parsed.title, 'Cardiology Week4');
  assert.equal(parsed.hotspots.length, 4);
  assert.equal(parsed.hotspots[0].indexLabel, '01');
  const travel = buildCompanionBezierTravel(15, 40, 80, 42, true);
  assert.ok(travel.cy1 < travel.y0, 'Aerial travel control point should arch upward');
});
