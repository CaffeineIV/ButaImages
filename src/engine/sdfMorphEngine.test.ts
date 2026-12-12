import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSymmetricSdfWarp,
  computeSignedDistanceField,
  morphPropMasksSdf,
  morphSdfSymmetricToMask,
} from './sdfMorphEngine';
import { parseSvgPathToRings, type CurveVec2 } from './smoothCurveEngine';
import { loadMascotClip } from '../data/mascotSets/catalog';

function drawDisc(w: number, h: number, cx: number, cy: number, r: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (Math.hypot(x - cx, y - cy) <= r) mask[y * w + x] = 1;
    }
  }
  return mask;
}

function maskCentroidAndArea(mask: Uint8Array, w: number, h: number): { cx: number; cy: number; area: number } {
  let sx = 0;
  let sy = 0;
  let area = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (mask[row + x]) {
        sx += x;
        sy += y;
        area++;
      }
    }
  }
  return { cx: area ? sx / area : 0, cy: area ? sy / area : 0, area };
}

function segmentsIntersect(a: CurveVec2, b: CurveVec2, c: CurveVec2, d: CurveVec2): boolean {
  const ccw = (p1: CurveVec2, p2: CurveVec2, p3: CurveVec2) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function hasSelfIntersection(ring: CurveVec2[]): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const aMinX = a.x < b.x ? a.x : b.x;
    const aMaxX = a.x > b.x ? a.x : b.x;
    const aMinY = a.y < b.y ? a.y : b.y;
    const aMaxY = a.y > b.y ? a.y : b.y;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (
        (c.x > aMaxX && d.x > aMaxX) ||
        (c.x < aMinX && d.x < aMinX) ||
        (c.y > aMaxY && d.y > aMaxY) ||
        (c.y < aMinY && d.y < aMinY)
      ) {
        continue;
      }
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

test('computeSignedDistanceField produces negative interior and positive exterior Euclidean distances', () => {
  const w = 64;
  const h = 64;
  const mask = drawDisc(w, h, 32, 32, 12);
  const sdf = computeSignedDistanceField(mask, w, h);

  // Center is ~12px inside
  assert.ok(sdf.data[32 * w + 32] < -10 && sdf.data[32 * w + 32] > -13);
  // Corner (0, 0) is far outside
  assert.ok(sdf.data[0] > 30);
});

test('buildSymmetricSdfWarp + morphSdfSymmetricToMask smoothly translates shape without collapsing area', () => {
  const w = 96;
  const h = 64;
  const maskA = drawDisc(w, h, 36, 32, 12);
  const maskB = drawDisc(w, h, 52, 32, 12);
  const sdfA = computeSignedDistanceField(maskA, w, h);
  const sdfB = computeSignedDistanceField(maskB, w, h);

  const warp = buildSymmetricSdfWarp(sdfA, sdfB, { halfRes: false, iterations: 16 });
  const mid = morphSdfSymmetricToMask(sdfA, sdfB, warp.pullAtoB, warp.pullBtoA, 0.5);

  const statsA = maskCentroidAndArea(maskA, w, h);
  const statsMid = maskCentroidAndArea(mid, w, h);
  const statsB = maskCentroidAndArea(maskB, w, h);

  assert.ok(
    Math.abs(statsMid.cx - (statsA.cx + statsB.cx) * 0.5) <= 1.5,
    `Midpoint centroid should sit halfway between A and B (got ${statsMid.cx.toFixed(2)})`,
  );
  assert.ok(
    Math.abs(statsMid.area - statsA.area) <= statsA.area * 0.12,
    `Midpoint area should remain conserved without pinching (got ${statsMid.area} vs ${statsA.area})`,
  );
});

test('morphPropMasksSdf moves matched prop components smoothly across gap', () => {
  const w = 96;
  const h = 64;
  const maskA = drawDisc(w, h, 24, 30, 7);
  const maskB = drawDisc(w, h, 56, 38, 7);
  const mid = morphPropMasksSdf(maskA, maskB, w, h, 0.5, 80);

  const statsMid = maskCentroidAndArea(mid, w, h);
  assert.ok(Math.abs(statsMid.cx - 40) <= 1.2, `Expected cx≈40, got ${statsMid.cx}`);
  assert.ok(Math.abs(statsMid.cy - 34) <= 1.2, `Expected cy≈34, got ${statsMid.cy}`);
  assert.ok(statsMid.area >= 120, `Expected full prop area preserved, got ${statsMid.area}`);
});

test('all 13 SDF-morphed Nano Banana 3 clips have zero self-intersecting ink silhouettes across all frames', async () => {
  const ids = [
    'cat-annoyed',
    'cat-crying',
    'cat-laughing',
    'cat-confused-meow',
    'cat-celebrate',
    'cat-dizzy',
    'cat-sleepy-yawn',
    'cat-peek-a-boo',
    'cat-proud-applause',
    'cat-page-builder',
    'cat-page-builder-wrench',
    'cat-page-builder-screwdriver',
    'cat-page-builder-saw',
  ];

  for (const id of ids) {
    const clip = await loadMascotClip(id);
    for (const f of clip.frames) {
      const rings = parseSvgPathToRings(f.ink, 3);
      for (const ring of rings) {
        assert.equal(
          hasSelfIntersection(ring),
          false,
          `${id} F${f.n} must not have self-intersecting ink contour`,
        );
      }
    }
  }
});
