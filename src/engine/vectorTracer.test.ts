import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExteriorBackgroundMask, traceRgbaToVector } from './vectorTracer';
import { buildMedicalSceneFromTracedVector } from './mascotAnimator';

test('exterior flood-fill removes outer white paper while preserving enclosed white tuxedo chest bib', () => {
  const w = 40;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // White exterior paper
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 255;
    rgba[i * 4 + 1] = 255;
    rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = 255;
  }
  // Dark charcoal cat torso ring (x 8..31, y 8..31)
  for (let y = 8; y <= 31; y++) {
    for (let x = 8; x <= 31; x++) {
      const off = (y * w + x) * 4;
      rgba[off] = 52;
      rgba[off + 1] = 58;
      rgba[off + 2] = 78;
    }
  }
  // Enclosed pure-white chest bib inside dark torso (x 15..24, y 15..24)
  for (let y = 15; y <= 24; y++) {
    for (let x = 15; x <= 24; x++) {
      const off = (y * w + x) * 4;
      rgba[off] = 248;
      rgba[off + 1] = 249;
      rgba[off + 2] = 252;
    }
  }

  const { bgMask } = buildExteriorBackgroundMask(rgba, w, h, 24);
  assert.equal(bgMask[0], 1);
  assert.equal(bgMask[20 * w + 20], 0);

  const traced = traceRgbaToVector(rgba, w, h, { colorCount: 3 });
  assert.equal(traced.layers.length, 2, 'Expected dark body layer + white chest bib layer');
  assert.ok(traced.svgMarkup.includes('<path'), 'Should output valid SVG path markup');
  assert.doesNotMatch(traced.svgMarkup, /NaN|undefined/);
  assert.ok(traced.layers.some((l) => l.isPrimaryBody));
  assert.ok(traced.layers.some((l) => !l.isPrimaryBody && l.fill.startsWith('#F')));

  const studioScene = buildMedicalSceneFromTracedVector({
    id: 'traced-synthetic-cat',
    title: 'Synthetic Tuxedo Cat',
    subtitle: 'Exact Trace',
    svgMarkup: traced.svgMarkup,
    primaryHex: traced.layers.find((l) => l.isPrimaryBody)?.fill ?? '#363D52',
  });
  assert.ok(studioScene, 'Should convert traced SVG cleanly into a Studio MedicalScene');
  assert.ok(studioScene!.rigged?.scene);
});
