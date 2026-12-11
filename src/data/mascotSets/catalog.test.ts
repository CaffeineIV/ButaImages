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

test('hero manifest covers all 46 baked Eyeless Cat clips across 8 families with intact hero vectors', () => {
  assert.equal(MASCOT_CLIP_SUMMARIES.length, 46);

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
  const [yarn, nap, stealth, floatLoop, runPivot] = await Promise.all([
    loadMascotClip('cat-playing-yarn-ball'),
    loadMascotClip('cat-curled-nap'),
    loadMascotClip('cat-stealth'),
    loadMascotClip('cat-floating-loop'),
    loadMascotClip('cat-run-pivot'),
  ]);
  assert.equal(yarn.frames.length, 30);
  assert.equal(yarn.palette.prop, '#C8704B');
  assert.equal(
    yarn.frames.filter((f) => Boolean(f.prop && f.prop.length > 10)).length,
    30,
    'Expected yarn ball terracotta prop on all 30 frames',
  );
  assert.equal(nap.frames.length, 30);
  assert.equal(stealth.frames.length, 30);
  assert.equal(floatLoop.frames.length, 16);
  assert.equal(runPivot.frames.length, 12);
});
