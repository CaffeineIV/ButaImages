import test from 'node:test';
import assert from 'node:assert/strict';
import type { BakedAnimationClip } from './animationSetBaker';
import {
  buildAtlasCacheKey,
  buildTexturePackerAtlasJson,
  computeSpriteAtlasLayout,
  resolveAtlasPalette,
} from './spriteAtlasEngine';

function makeSampleClip(frameCount = 30): BakedAnimationClip {
  return {
    id: 'cat-playing-yarn-ball',
    setId: 'actions',
    name: 'Playing with Yarn Ball',
    role: 'loop',
    subtitle: 'Yarn loop',
    fps: 24,
    viewBox: '0 0 240 150',
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    loopRange: [0, frameCount - 1],
    moveSpeedPx: 0,
    palette: {
      ink: '#212736',
      coat: '#3B4254',
      belly: '#F1F4F8',
      ear: '#7D7586',
      shadow: '#C8CEDE',
      prop: '#C8704B',
    },
    sourceInfo: {
      originalWidth: 240,
      originalHeight: 150,
      originalBytes: 12000,
      gridRows: 5,
      gridCols: 6,
    },
    frames: Array.from({ length: frameCount }, (_, i) => ({
      n: i + 1,
      sh: [120, 136, 52, 4.5] as [number, number, number, number],
      ink: 'M10 10L20 10L20 20L10 20Z',
      coat: 'M12 12L18 12L18 18L12 18Z',
      prop: 'M150 115L170 115L170 135L150 135Z',
    })),
  };
}

test('computeSpriteAtlasLayout packs all frames with non-overlapping padded rects', () => {
  const clip = makeSampleClip(30);
  const layout = computeSpriteAtlasLayout(clip, { logicalCellWidth: 200, dpr: 2, paddingPx: 4 });

  assert.equal(layout.frames.length, 30);
  assert.equal(layout.cellWidthPx, 400);
  assert.equal(layout.cellHeightPx, 250);
  assert.equal(layout.paddingPx, 8);
  assert.ok(layout.atlasWidthPx >= layout.cols * layout.cellWidthPx);
  assert.ok(layout.atlasHeightPx >= layout.rows * layout.cellHeightPx);
  assert.equal(layout.anchor.x, 0.5);
  assert.ok(Math.abs(layout.anchor.y - 136 / 150) < 0.001);

  // Verify zero overlap between any two packed rects
  for (let i = 0; i < layout.frames.length; i++) {
    for (let j = i + 1; j < layout.frames.length; j++) {
      const a = layout.frames[i];
      const b = layout.frames[j];
      const separated =
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.equal(separated, true, `Frames ${a.n} and ${b.n} must not overlap`);
    }
  }
});

test('buildTexturePackerAtlasJson generates valid PixiJS 8 / TexturePacker JSON Hash', () => {
  const clip = makeSampleClip(12);
  const layout = computeSpriteAtlasLayout(clip, { logicalCellWidth: 240, dpr: 2, paddingPx: 3 });
  const json = buildTexturePackerAtlasJson(clip, layout, 'yarn-atlas.png');

  assert.equal(json.meta.image, 'yarn-atlas.png');
  assert.equal(json.meta.format, 'RGBA8888');
  assert.equal(json.meta.fps, 24);
  assert.equal(json.meta.size.w, layout.atlasWidthPx);
  assert.equal(json.meta.size.h, layout.atlasHeightPx);
  assert.equal(json.animations[clip.id].length, 12);
  assert.equal(Object.keys(json.frames).length, 12);

  const firstKey = json.animations[clip.id][0];
  assert.equal(firstKey, 'cat-playing-yarn-ball_01.png');
  assert.deepEqual(json.frames[firstKey].sourceSize, {
    w: layout.cellWidthPx,
    h: layout.cellHeightPx,
  });
});

test('atlas cache keys distinguish coat colors, shadow mode, and dpr cleanly', () => {
  const clip = makeSampleClip(10);
  const pDefault = resolveAtlasPalette(clip.palette, null);
  const pGinger = resolveAtlasPalette(clip.palette, '#C25E24');

  assert.notEqual(pDefault.coat, pGinger.coat);
  assert.notEqual(pDefault.ink, pGinger.ink);

  const k1 = buildAtlasCacheKey(clip, pDefault, 2, false, true);
  const k2 = buildAtlasCacheKey(clip, pGinger, 2, false, true);
  const k3 = buildAtlasCacheKey(clip, pDefault, 2, true, true);
  const k4 = buildAtlasCacheKey(clip, pDefault, 2, false, false);
  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
});
