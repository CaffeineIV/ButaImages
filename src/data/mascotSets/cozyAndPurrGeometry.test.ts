import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMascotClip } from './catalog';
import { parsePathToRings } from '../../../scripts/lib/silkyTailEngine';
import { getRingBBox, sampleInkBottomY } from '../../../scripts/lib/bodyConnectionRepair';

test('cozyReading has a smooth grounded loaf silhouette, zero stray belly slits, and intact book across all 16 frames', async () => {
  const clip = await loadMascotClip('cat-cozy-reading');
  assert.equal(clip.frames.length, 16);

  for (const frame of clip.frames) {
    const inkRings = parsePathToRings(frame.ink, 4);
    assert.equal(inkRings.length, 1, `cozyReading F${frame.n} ink must be 1 unified contour`);

    const ib = getRingBBox(inkRings[0]);
    assert.ok(ib.minX >= 10 && ib.maxX <= 230, `cozyReading F${frame.n} ink X (${ib.minX.toFixed(1)}..${ib.maxX.toFixed(1)}) must fit viewBox`);
    assert.ok(ib.minY >= 20 && ib.maxY <= 138, `cozyReading F${frame.n} ink Y (${ib.minY.toFixed(1)}..${ib.maxY.toFixed(1)}) must fit viewBox`);

    // Continuous grounded lower torso from loaf rump forward into front paws/book (x=108..170)
    for (let x = 108; x <= 170; x += 6) {
      const bottomY = sampleInkBottomY(inkRings, x, 90, 138);
      assert.ok(
        bottomY !== null && bottomY >= 129.0,
        `cozyReading F${frame.n} must stay continuously connected along underside at x=${x} (got ${bottomY})`,
      );
    }

    // No stray underside paper slit under left/middle loaf body; intact open book pages and prop
    const bellyRings = parsePathToRings(frame.belly, 4);
    for (const r of bellyRings) {
      const bb = getRingBBox(r);
      assert.ok(
        !(bb.maxX < 135 && bb.minY >= 122),
        `cozyReading F${frame.n} should not retain floating underside white slit (${bb.minX}..${bb.maxX}, ${bb.minY}..${bb.maxY})`,
      );
    }
    assert.ok(frame.prop && frame.prop.length > 20, `cozyReading F${frame.n} must keep terracotta book prop`);
  }
});

test('happyPurr connects smooth kneading loaf on terracotta cushion with floating purr waves across all 24 frames', async () => {
  const clip = await loadMascotClip('cat-happy-purr');
  assert.equal(clip.frames.length, 24);
  assert.equal(clip.palette.prop, '#C8704B');

  const cushionCenters: number[] = [];

  for (const frame of clip.frames) {
    const inkRings = parsePathToRings(frame.ink, 4);
    assert.equal(inkRings.length, 1, `happyPurr F${frame.n} ink must be 1 unified contour`);

    const ib = getRingBBox(inkRings[0]);
    assert.ok(ib.minX >= 10 && ib.maxX <= 220, `happyPurr F${frame.n} ink X fits viewBox`);
    assert.ok(ib.minY >= 20 && ib.maxY <= 136.5, `happyPurr F${frame.n} ink Y (${ib.minY.toFixed(1)}..${ib.maxY.toFixed(1)}) fits floor`);

    const coatRings = parsePathToRings(frame.coat, 4);
    for (const r of coatRings) {
      assert.ok(
        getRingBBox(r).area >= 12,
        `happyPurr F${frame.n} should not have tiny isolated eye/fur noise specks`,
      );
    }

    const bellyRings = parsePathToRings(frame.belly, 4);
    assert.ok(
      bellyRings.length >= 1 && bellyRings.length <= 2,
      `happyPurr F${frame.n} must keep clean white chest accent (got ${bellyRings.length} rings)`,
    );

    // Intact terracotta cushion (>800 area) plus floating purr waves + heart
    const propRings = parsePathToRings(frame.prop, 4);
    assert.ok(
      propRings.length >= 3,
      `happyPurr F${frame.n} must include cushion + purr waves/heart props (got ${propRings.length})`,
    );
    const mainCushion = propRings.reduce((a, b) =>
      getRingBBox(a).area >= getRingBBox(b).area ? a : b,
    );
    const cb = getRingBBox(mainCushion);
    assert.ok(cb.area >= 800, `happyPurr F${frame.n} cushion must stay plush (area=${cb.area.toFixed(0)})`);
    cushionCenters.push(cb.cx);

    // Grounded haunch/hind-leg (x=88..94) and cushion base (x=118..142) stay solidly grounded
    for (const x of [88, 94, 118, 126, 134, 142]) {
      const bottomY = sampleInkBottomY(inkRings, x, 90, 138);
      const minExpectedY = x >= 118 ? 133.0 : 129.5;
      assert.ok(
        bottomY !== null && bottomY >= minExpectedY,
        `happyPurr F${frame.n} floor contact gap at x=${x} (got ${bottomY})`,
      );
    }
  }

  const cushionSpan = Math.max(...cushionCenters) - Math.min(...cushionCenters);
  assert.ok(
    cushionSpan <= 2.5,
    `happyPurr cushion X alignment should stay rock steady (span=${cushionSpan.toFixed(2)}px)`,
  );
});

test('headTiltCurious maintains plump un-notched back and closed chest oval across all 16 frames', async () => {
  const clip = await loadMascotClip('cat-head-tilt-curious');
  assert.equal(clip.frames.length, 16);

  const chestCenters: number[] = [];

  for (const frame of clip.frames) {
    const inkRings = parsePathToRings(frame.ink, 4);
    assert.equal(inkRings.length, 1, `headTiltCurious F${frame.n} ink must be 1 unified contour`);

    const bellyRings = parsePathToRings(frame.belly, 4);
    assert.equal(bellyRings.length, 1, `headTiltCurious F${frame.n} must have 1 clean closed chest oval`);
    const bb = getRingBBox(bellyRings[0]);
    assert.ok(bb.w >= 14 && bb.h >= 50, `headTiltCurious F${frame.n} chest bib must be full teardrop`);
    chestCenters.push(bb.cx);

    // Seated floor base stays solidly grounded without hollow white leg arch (x=102..138)
    for (let x = 102; x <= 138; x += 4) {
      const bottomY = sampleInkBottomY(inkRings, x, 80, 138);
      assert.ok(
        bottomY !== null && bottomY >= 132.5,
        `headTiltCurious F${frame.n} floor base gap at x=${x} (got ${bottomY})`,
      );
    }
  }

  const centerSpan = Math.max(...chestCenters) - Math.min(...chestCenters);
  assert.ok(
    centerSpan <= 2.0,
    `headTiltCurious chest X alignment should stay rock steady (span=${centerSpan.toFixed(2)}px)`,
  );
});

test('idleBellyRub keeps single clean contour (zero hip-seam glitch) and un-cut rounded hind leg across all 26 frames', async () => {
  const clip = await loadMascotClip('cat-idle-belly-rub');
  assert.equal(clip.frames.length, 26);

  for (let i = 0; i < clip.frames.length; i++) {
    const frame = clip.frames[i];
    const inkRings = parsePathToRings(frame.ink, 4);
    assert.equal(
      inkRings.length,
      1,
      `idleBellyRub F${frame.n} (idx ${i}) must have strictly 1 unified ink contour (zero duplicate hipPatch seams)`,
    );

    const ib = getRingBBox(inkRings[0]);
    assert.ok(ib.minX >= 10 && ib.maxX <= 230, `idleBellyRub F${frame.n} ink X fits viewBox`);
    assert.ok(ib.minY >= 20 && ib.maxY <= 136.5, `idleBellyRub F${frame.n} ink Y fits floor`);

    const bellyRings = parsePathToRings(frame.belly, 4);
    assert.equal(bellyRings.length, 1, `idleBellyRub F${frame.n} must have 1 clean white belly oval`);

    const coatRings = parsePathToRings(frame.coat, 4);
    for (const r of coatRings) {
      assert.ok(
        getRingBBox(r).area >= 14,
        `idleBellyRub F${frame.n} should not contain stray closed-eye marks or coat specks`,
      );
    }

    // Belly-up loop (idx 5..20): confirm raised upper-right hind leg stays high and rounded without flat chop
    if (i >= 5 && i <= 20) {
      const raisedLegPts = inkRings[0].filter((p) => p.x >= 134 && p.x <= 168 && p.y <= 86);
      assert.ok(
        raisedLegPts.length >= 6,
        `idleBellyRub loop F${frame.n} must preserve upper-right raised hind leg contour`,
      );
    }
  }
});

