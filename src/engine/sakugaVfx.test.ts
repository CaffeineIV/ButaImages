import test from 'node:test';
import assert from 'node:assert/strict';
import { SakugaSpring, SakugaVfxEngine } from './sakugaVfx';

test('SakugaSpring responds to impact impulse and settles smoothly to target', () => {
  const spring = new SakugaSpring(1, 360, 20);
  spring.impulse(2.5);
  const peak = spring.step(0.032);
  assert.ok(peak > 1.04, `Expected spring squash overshoot > 1.04, got ${peak}`);

  for (let i = 0; i < 60; i++) {
    spring.step(0.016);
  }
  assert.ok(Math.abs(spring.v - 1) < 0.01, `Expected spring to settle near 1.0, got ${spring.v}`);
});

test('SakugaVfxEngine spawns clouds, bursts, shockwaves, and expires them cleanly', () => {
  let seed = 42;
  const deterministicRng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const vfx = new SakugaVfxEngine({ rng: deterministicRng });
  assert.equal(vfx.activeCount, 0);

  vfx.triggerLandImpact(300, 240, 1.0);
  const kinds = new Set(vfx.getActiveKinds());
  assert.ok(kinds.has('puff'), 'Landing impact should spawn sakuga cumulus clouds');
  assert.ok(kinds.has('burst'), 'Landing impact should spawn starburst');
  assert.ok(kinds.has('ring'), 'Landing impact should spawn ground shockwave ring');
  assert.ok(kinds.has('shards'), 'Landing impact should spawn debris shards');
  assert.ok(kinds.has('ticks'), 'Landing impact should spawn accent wedges');
  assert.ok(vfx.scaleXSpring.vel > 0, 'Landing should apply horizontal squash impulse');
  assert.ok(vfx.scaleYSpring.vel < 0, 'Landing should apply vertical squash impulse');

  // Advance 1.2 seconds -> all effects should expire cleanly
  for (let i = 0; i < 40; i++) {
    vfx.step(0.03);
  }
  assert.equal(vfx.activeCount, 0, 'All expired sakuga effects must clean up automatically');
});

test('SakugaVfxEngine triggers magical float clouds with stardust motes, halo rings, smoke donuts, and yarn glints', () => {
  const vfx = new SakugaVfxEngine({ rng: () => 0.5 });

  vfx.triggerFloatCloud(220, 110, 90, -25, true);
  const floatKinds = new Set(vfx.getActiveKinds());
  assert.ok(floatKinds.has('puff'), 'Float trail should spawn multi-lobe sakuga cumulus cloud');
  assert.ok(floatKinds.has('donut'), 'Accent float swoop should spawn cel-shaded lumpy smoke ring');
  assert.ok(floatKinds.has('kira'), 'Float trail should spawn concave 4-point celestial star');
  assert.ok(floatKinds.has('magic-mote'), 'Float trail should spawn drifting stardust motes');
  assert.ok(floatKinds.has('magic-ring'), 'Accent float swoop should spawn tilted levitation halo ring');

  // Advance 1.4 seconds -> all magical float particles expire cleanly
  for (let i = 0; i < 48; i++) {
    vfx.step(0.03);
  }
  assert.equal(vfx.activeCount, 0, 'All magical float particles must expire cleanly');

  vfx.triggerYarnGlint(350, 240, 1);
  const yarnKinds = new Set(vfx.getActiveKinds());
  assert.ok(yarnKinds.has('kira'));
  assert.ok(yarnKinds.has('ticks'));
});
