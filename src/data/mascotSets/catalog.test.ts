import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_CLIP_IDS,
  ACTIONS_SET_SUMMARIES,
  buildLocomotionSetFromMap,
  FLOATING_SET_SUMMARIES,
  hasMascotClipImporter,
  IDLE_SET_SUMMARIES,
  JUMPING_SET_SUMMARIES,
  loadMascotClip,
  loadMascotClips,
  MASCOT_CLIP_SUMMARIES,
  RUNNING_AND_GAIT_SUMMARIES,
  SLEEPING_SET_SUMMARIES,
  STEALTH_SET_SUMMARIES,
  WALKING_SET_SUMMARIES,
} from './catalog';
import { ALL_LOCOMOTION_CLIPS } from './runningSet';

test('hero manifest covers all 71 baked Eyeless Cat clips across 8 families with intact hero vectors', () => {
  assert.equal(MASCOT_CLIP_SUMMARIES.length, 71);

  const groupedTotal =
    IDLE_SET_SUMMARIES.length +
    WALKING_SET_SUMMARIES.length +
    RUNNING_AND_GAIT_SUMMARIES.length +
    JUMPING_SET_SUMMARIES.length +
    FLOATING_SET_SUMMARIES.length +
    SLEEPING_SET_SUMMARIES.length +
    STEALTH_SET_SUMMARIES.length +
    ACTIONS_SET_SUMMARIES.length;
  assert.equal(groupedTotal, MASCOT_CLIP_SUMMARIES.length);
  assert.equal(WALKING_SET_SUMMARIES.length, 4);
  assert.equal(FLOATING_SET_SUMMARIES.length, 16);
  assert.ok(
    FLOATING_SET_SUMMARIES.some((c) => c.id === 'cat-walk-front-small'),
    'Float Walk (Front) must belong strictly to the Floating family',
  );
  assert.ok(
    !WALKING_SET_SUMMARIES.some((c) => c.id === 'cat-walk-front-small'),
    'Float Walk (Front) must NOT appear in grounded Walking family',
  );

  for (const summary of MASCOT_CLIP_SUMMARIES) {
    assert.ok(hasMascotClipImporter(summary.id), `Missing lazy importer for ${summary.id}`);
    assert.ok(summary.frameCount > 0, `Empty frame count for ${summary.id}`);
    assert.equal(summary.frameNumbers.length, summary.frameCount);
    assert.ok(summary.heroFrame.ink.length > 20, `Hero ink missing for ${summary.id}`);
    assert.ok(summary.heroFrame.coat.length > 20, `Hero coat missing for ${summary.id}`);
  }

  // All 11 curated core locomotion clips remain bit-exact with runningSet
  const summaryById = new Map(MASCOT_CLIP_SUMMARIES.map((c) => [c.id, c]));
  for (const full of ALL_LOCOMOTION_CLIPS) {
    const summary = summaryById.get(full.id);
    assert.ok(summary, `Missing core clip ${full.id}`);
    assert.equal(summary.name, full.name);
    assert.equal(summary.fps, full.fps);
    assert.equal(summary.frameCount, full.frames.length);
  }
});

test('lazy clip loaders hydrate core locomotion sets and all new CaffeineIV/myC4t families cleanly', async () => {
  const emptySet = buildLocomotionSetFromMap({});
  assert.equal(emptySet.walkingLoop?.frames.length, 1);
  assert.equal(emptySet.loop.frames.length, 1);

  const walking = await loadMascotClip('cat-walking-16f');
  assert.equal(walking.id, 'cat-walking-16f');
  assert.equal(walking.frames.length, 16);

  const jumpClips = await loadMascotClips(ACTION_CLIP_IDS.jump);
  assert.equal(Object.keys(jumpClips).length, ACTION_CLIP_IDS.jump.length);
  const hydrated = buildLocomotionSetFromMap({ ...jumpClips, [walking.id]: walking });
  assert.equal(hydrated.walkingLoop?.frames.length, 16);
  assert.equal(hydrated.jumpingLoop?.frames.length, 28);
  assert.equal(hydrated.landing?.frames.length, 30);

  // Verify new baked families load cleanly with terracotta yarn ball prop preserved
  const [
    yarn,
    nap,
    stealth,
    floatIdle,
    floatLoop,
    floatWalkToFront,
    floatLeap,
    floatStretch,
    floatFrontStretch,
    floatFrontPlay,
    floatTwirl,
    idlePointing,
    floatPointing,
    walkFrontSmall,
    walkPivot,
    runPivot,
    headTiltCurious,
    happyPurr,
    bellyRub,
    cozyReading,
    stretching,
  ] = await Promise.all([
    loadMascotClip('cat-playing-yarn-ball'),
    loadMascotClip('cat-curled-nap'),
    loadMascotClip('cat-stealth'),
    loadMascotClip('cat-floating'),
    loadMascotClip('cat-floating-loop'),
    loadMascotClip('cat-float-walk-to-front'),
    loadMascotClip('cat-floating-and-curve'),
    loadMascotClip('cat-floating-c-stretch'),
    loadMascotClip('cat-floating-front-stretch'),
    loadMascotClip('cat-floating-front-play'),
    loadMascotClip('cat-floating-twirl'),
    loadMascotClip('cat-idle-pointing'),
    loadMascotClip('cat-floating-pointing'),
    loadMascotClip('cat-walk-front-small'),
    loadMascotClip('cat-walk-pivot'),
    loadMascotClip('cat-run-pivot'),
    loadMascotClip('cat-head-tilt-curious'),
    loadMascotClip('cat-happy-purr'),
    loadMascotClip('cat-idle-belly-rub'),
    loadMascotClip('cat-cozy-reading'),
    loadMascotClip('cat-stretching'),
  ]);
  assert.equal(yarn.frames.length, 30);
  assert.equal(yarn.palette.prop, '#C8704B');
  assert.equal(
    yarn.frames.filter((f) => Boolean(f.prop && f.prop.length > 10)).length,
    30,
    'Expected yarn ball terracotta prop on all 30 frames',
  );
  assert.equal(nap.frames.length, 30);
  assert.equal(stealth.frames.length, 16);
  assert.equal(floatIdle.frames.length, 20);
  assert.equal(floatLoop.frames.length, 20);
  assert.equal(floatWalkToFront.frames.length, 12);
  assert.equal(floatLeap.frames.length, 18);
  assert.equal(floatStretch.frames.length, 16);
  assert.equal(floatFrontStretch.frames.length, 12);
  assert.equal(floatFrontPlay.frames.length, 12);
  assert.equal(floatTwirl.frames.length, 16);
  assert.equal(idlePointing.frames.length, 16);
  assert.equal(idlePointing.role, 'loop');
  assert.equal(floatPointing.frames.length, 16);
  assert.equal(floatPointing.role, 'loop');
  assert.equal(walkFrontSmall.frames.length, 32);
  assert.equal(walkFrontSmall.fps, 60);
  assert.equal(walkFrontSmall.role, 'loop');
  assert.equal(walkFrontSmall.setId, 'floating');
  // Verify Float Walk (Front) paws hover cleanly airborne above y=136 floor across all 32 frames
  for (const fr of walkFrontSmall.frames) {
    const ys = (fr.ink.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number).filter((_, i) => i % 2 === 1);
    const maxY = Math.max(...ys);
    assert.ok(
      maxY <= 131.5,
      `Float Walk (Front) frame ${fr.n} must hover airborne above floor (maxY=${maxY.toFixed(1)})`,
    );
  }
  assert.equal(walkPivot.frames.length, 20);
  assert.equal(runPivot.frames.length, 20);
  assert.equal(headTiltCurious.frames.length, 16);
  assert.equal(happyPurr.frames.length, 24);
  assert.equal(happyPurr.palette.prop, '#C8704B');
  assert.equal(
    happyPurr.frames.filter((f) => Boolean(f.prop && f.prop.length > 20)).length,
    24,
    'Expected terracotta kneading cushion and purr waves prop on all 24 happyPurr frames',
  );
  assert.equal(bellyRub.frames.length, 26);
  assert.equal(cozyReading.frames.length, 16);
  assert.equal(cozyReading.palette.prop, '#C8704B');
  assert.equal(
    cozyReading.frames.filter((f) => Boolean(f.prop && f.prop.length > 10)).length,
    16,
    'Expected open terracotta book prop on all 16 cozy reading frames',
  );
  assert.ok(
    Array.isArray(stretching.poseHolds) && stretching.poseHolds.length >= 2,
    'Expected relieving poseHolds on cat-stretching for High-Arch and Deep Front-Bow poses',
  );

  // Verify the 6 upgraded 60fps emote & dance clips plus all 9 new Nano Banana 3 clips load cleanly at 60fps
  const [
    crying,
    annoyed,
    laughing,
    confused,
    happyHappy,
    nyaDance,
    pageBuilder,
    pageBuilderWrench,
    pageBuilderScrewdriver,
    pageBuilderSaw,
    celebrate,
    dizzy,
    sleepyYawn,
    peekABoo,
    proudApplause,
  ] = await Promise.all([
    loadMascotClip('cat-crying'),
    loadMascotClip('cat-annoyed'),
    loadMascotClip('cat-laughing'),
    loadMascotClip('cat-confused-meow'),
    loadMascotClip('cat-happy-happy'),
    loadMascotClip('cat-nya-dance'),
    loadMascotClip('cat-page-builder'),
    loadMascotClip('cat-page-builder-wrench'),
    loadMascotClip('cat-page-builder-screwdriver'),
    loadMascotClip('cat-page-builder-saw'),
    loadMascotClip('cat-celebrate'),
    loadMascotClip('cat-dizzy'),
    loadMascotClip('cat-sleepy-yawn'),
    loadMascotClip('cat-peek-a-boo'),
    loadMascotClip('cat-proud-applause'),
  ]);
  const expectedCounts = new Map([
    [crying.id, 114],
    [annoyed.id, 108],
    [laughing.id, 108],
    [confused.id, 114],
    [happyHappy.id, 60],
    [nyaDance.id, 60],
    [pageBuilder.id, 114],
    [pageBuilderWrench.id, 114],
    [pageBuilderScrewdriver.id, 114],
    [pageBuilderSaw.id, 120],
    [celebrate.id, 108],
    [dizzy.id, 120],
    [sleepyYawn.id, 132],
    [peekABoo.id, 132],
    [proudApplause.id, 114],
  ]);
  for (const clip60 of [
    crying,
    annoyed,
    laughing,
    confused,
    happyHappy,
    nyaDance,
    pageBuilder,
    pageBuilderWrench,
    pageBuilderScrewdriver,
    pageBuilderSaw,
    celebrate,
    dizzy,
    sleepyYawn,
    peekABoo,
    proudApplause,
  ]) {
    assert.equal(
      clip60.frames.length,
      expectedCounts.get(clip60.id),
      `Expected ${expectedCounts.get(clip60.id)} frames for ${clip60.id}`,
    );
    assert.equal(clip60.fps, 60, `Expected 60 fps for ${clip60.id}`);
  }
  for (const emoteClip of [crying, annoyed, laughing, confused, happyHappy, nyaDance]) {
    assert.ok(emoteClip.palette.prop, `Expected expressive accent prop color on ${emoteClip.id}`);
  }

  // Verify grounded positional stability (zero vertical paw-to-floor drift AND rock-solid shadow lock) on Curious & Happy Purr
  const measurePawFloorStability = (
    frames: typeof headTiltCurious.frames,
  ): { bottomYRange: number; shadowXRange: number; shadowYRange: number } => {
    const bottomYs: number[] = [];
    const shXs: number[] = [];
    const shYs: number[] = [];
    for (const f of frames) {
      const nums = (f.ink.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      let maxY = -Infinity;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = nums[i];
        const y = nums[i + 1];
        if (x >= 104 && x <= 146 && y > maxY) {
          maxY = y;
        }
      }
      if (Number.isFinite(maxY)) bottomYs.push(maxY);
      if (f.sh) {
        shXs.push(f.sh[0]);
        shYs.push(f.sh[1]);
      }
    }
    const span = (arr: number[]) => (arr.length > 1 ? Math.max(...arr) - Math.min(...arr) : 0);
    return {
      bottomYRange: span(bottomYs),
      shadowXRange: span(shXs),
      shadowYRange: span(shYs),
    };
  };
  const curiousStab = measurePawFloorStability(headTiltCurious.frames);
  const purrStab = measurePawFloorStability(happyPurr.frames);
  assert.ok(
    curiousStab.bottomYRange <= 0.5 &&
      curiousStab.shadowXRange <= 0.5 &&
      curiousStab.shadowYRange <= 0.5,
    `Expected rock-solid Curious floor & shadow lock (dY=${curiousStab.bottomYRange.toFixed(2)}px, dShX=${curiousStab.shadowXRange.toFixed(2)}px)`,
  );
  assert.ok(
    purrStab.bottomYRange <= 0.5 &&
      purrStab.shadowXRange <= 0.5 &&
      purrStab.shadowYRange <= 0.5,
    `Expected rock-solid Happy Purr floor & shadow lock (dY=${purrStab.bottomYRange.toFixed(2)}px, dShX=${purrStab.shadowXRange.toFixed(2)}px)`,
  );
});
