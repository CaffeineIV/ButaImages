import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAT_SFX_KINDS,
  isCatSfxKind,
  mapLectureBreakToSfx,
  mapMascotActionToSfx,
  shouldThrottleSfx,
} from './catSfxEngine';

test('mapMascotActionToSfx maps stage actions and modes accurately', () => {
  assert.equal(mapMascotActionToSfx('purr'), 'purr');
  assert.equal(mapMascotActionToSfx('belly-rub'), 'purr');
  assert.equal(mapMascotActionToSfx('groom'), 'purr');
  assert.equal(mapMascotActionToSfx('studying'), 'book');
  assert.equal(mapMascotActionToSfx('study'), 'book');
  assert.equal(mapMascotActionToSfx('curious'), 'curious');
  assert.equal(mapMascotActionToSfx('float'), 'float');
  assert.equal(mapMascotActionToSfx('float-twirl'), 'float');
  assert.equal(mapMascotActionToSfx('jump'), 'hop');
  assert.equal(mapMascotActionToSfx('hop'), 'hop');
  assert.equal(mapMascotActionToSfx('stretch'), 'stretch');
  assert.equal(mapMascotActionToSfx('sleep'), 'nap');
  assert.equal(mapMascotActionToSfx('yarn-ball'), 'yarn');
  assert.equal(mapMascotActionToSfx('startled-jump'), 'startled');
  assert.equal(mapMascotActionToSfx('crying'), 'crying');
  assert.equal(mapMascotActionToSfx('annoyed'), 'annoyed');
  assert.equal(mapMascotActionToSfx('laughing'), 'laughing');
  assert.equal(mapMascotActionToSfx('confused'), 'confused');
  assert.equal(mapMascotActionToSfx('happy-happy'), 'happy');
  assert.equal(mapMascotActionToSfx('nya-dance'), 'nya');
  assert.equal(mapMascotActionToSfx('walk'), 'chirrup');
});

test('mapLectureBreakToSfx maps companion break kinds cleanly', () => {
  assert.equal(mapLectureBreakToSfx('purr'), 'purr');
  assert.equal(mapLectureBreakToSfx('study'), 'book');
  assert.equal(mapLectureBreakToSfx('curious'), 'curious');
  assert.equal(mapLectureBreakToSfx('float-play'), 'float');
  assert.equal(mapLectureBreakToSfx('stretch'), 'stretch');
  assert.equal(mapLectureBreakToSfx('nap'), 'nap');
  assert.equal(mapLectureBreakToSfx('yarn'), 'yarn');
  assert.equal(mapLectureBreakToSfx('point'), 'chirrup');
});

test('shouldThrottleSfx prevents spam within debounce window and validates kinds', () => {
  assert.equal(shouldThrottleSfx(0, 100, 110), false);
  assert.equal(shouldThrottleSfx(1000, 1050, 110), true);
  assert.equal(shouldThrottleSfx(1000, 1120, 110), false);
  for (const kind of CAT_SFX_KINDS) {
    assert.equal(isCatSfxKind(kind), true);
  }
  assert.equal(isCatSfxKind('meow-soft'), true);
  assert.equal(isCatSfxKind('meow-roll'), true);
  assert.equal(isCatSfxKind('loud-airhorn'), false);
  assert.equal(isCatSfxKind(null), false);
});
