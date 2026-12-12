import test from 'node:test';
import assert from 'node:assert/strict';
import { exportClipAsVectorSpriteSheetSvg } from './animationSetBaker';
import { loadMascotClip } from '../data/mascotSets/catalog';
import { parsePathToRings } from '../../scripts/lib/silkyTailEngine';
import { getRingBBox } from '../../scripts/lib/bodyConnectionRepair';

test('exportClipAsVectorSpriteSheetSvg renders crisp 4K (3840x2160) and 8K (7680x4320) vector sprite sheets', async () => {
  const happy = await loadMascotClip('cat-happy-happy');
  assert.equal(happy.frames.length, 60);

  const svg4k = exportClipAsVectorSpriteSheetSvg(happy, { resolution: '4k' });
  assert.match(svg4k, /width="3840"\s+height="2160"/);
  assert.match(svg4k, /viewBox="0 0 3840 2160"/);
  const cells4k = svg4k.match(/data-frame="\d+"/g) ?? [];
  assert.equal(cells4k.length, 60);

  const svg8k = exportClipAsVectorSpriteSheetSvg(happy, {
    resolution: '8k',
    flipX: true,
    hideShadow: true,
    disabledFrames: [2, 4],
  });
  assert.match(svg8k, /width="7680"\s+height="4320"/);
  assert.match(svg8k, /viewBox="0 0 7680 4320"/);
  assert.match(svg8k, /scale\(-1 1\)/);
  assert.equal((svg8k.match(/<ellipse/g) ?? []).length, 0);
  const cells8k = svg8k.match(/data-frame="\d+"/g) ?? [];
  assert.equal(cells8k.length, 58);

  const laugh = await loadMascotClip('cat-laughing');
  assert.equal(laugh.frames.length, 108);
  const laugh4k = exportClipAsVectorSpriteSheetSvg(laugh, { resolution: '4k' });
  assert.equal((laugh4k.match(/data-frame="\d+"/g) ?? []).length, 108);
});

test('all 6 60fps emote & dance clips keep single seamless ink contour, floor lock, smooth looping, and zero tiny coat specks', async () => {
  const expectedSpecs: ReadonlyArray<{
    id: string;
    frames: number;
    maxStepCx: number;
    maxWrapDy: number;
  }> = [
    { id: 'cat-crying', frames: 114, maxStepCx: 10.5, maxWrapDy: 6.0 },
    { id: 'cat-annoyed', frames: 108, maxStepCx: 5.5, maxWrapDy: 4.0 },
    { id: 'cat-laughing', frames: 108, maxStepCx: 8.5, maxWrapDy: 4.0 },
    { id: 'cat-confused-meow', frames: 114, maxStepCx: 5.5, maxWrapDy: 2.0 },
    { id: 'cat-happy-happy', frames: 60, maxStepCx: 10.5, maxWrapDy: 15.0 },
    { id: 'cat-nya-dance', frames: 60, maxStepCx: 10.5, maxWrapDy: 6.0 },
  ];

  for (const spec of expectedSpecs) {
    const clip = await loadMascotClip(spec.id);
    assert.equal(clip.frames.length, spec.frames, `${spec.id} must have ${spec.frames} frames`);
    assert.equal(clip.fps, 60, `${spec.id} must run at 60 fps`);

    let prevCx: number | null = null;
    let firstBox: ReturnType<typeof getRingBBox> | null = null;
    let lastBox: ReturnType<typeof getRingBBox> | null = null;

    for (const frame of clip.frames) {
      const inkRings = parsePathToRings(frame.ink, 4);
      assert.equal(
        inkRings.length,
        1,
        `${spec.id} F${frame.n} must have strictly 1 seamless ink contour (got ${inkRings.length})`,
      );
      const ib = getRingBBox(inkRings[0]);
      if (!firstBox) firstBox = ib;
      lastBox = ib;

      assert.ok(ib.minX >= 8 && ib.maxX <= 232, `${spec.id} F${frame.n} X out of bounds (${ib.minX}..${ib.maxX})`);
      assert.ok(ib.minY >= 6 && ib.maxY <= 137.5, `${spec.id} F${frame.n} Y out of bounds (${ib.minY}..${ib.maxY})`);

      if (prevCx !== null) {
        const dx = Math.abs(ib.cx - prevCx);
        assert.ok(
          dx <= spec.maxStepCx,
          `${spec.id} F${frame.n} frame-to-frame center step too jerky (dx=${dx.toFixed(2)}px)`,
        );
      }
      prevCx = ib.cx;

      const coatRings = parsePathToRings(frame.coat, 4);
      for (const r of coatRings) {
        const rb = getRingBBox(r);
        // Allow Loader Cat's authentic upturned snout cutout (~6.4px² in upper forehead) while blocking tiny specks
        const isSnoutCutout = rb.area >= 4.5 && rb.minY >= 24 && rb.maxY <= 72;
        assert.ok(
          rb.area >= 12 || isSnoutCutout,
          `${spec.id} F${frame.n} has tiny isolated coat speck (area=${rb.area.toFixed(1)})`,
        );
      }
    }

    // Verify seamless loop seam continuity between last frame and first frame
    if (firstBox && lastBox) {
      const wrapDx = Math.abs(lastBox.cx - firstBox.cx);
      const wrapDy = Math.abs(lastBox.minY - firstBox.minY);
      assert.ok(wrapDx <= spec.maxStepCx, `${spec.id} loop seam X jump too large (${wrapDx.toFixed(2)}px)`);
      assert.ok(wrapDy <= spec.maxWrapDy, `${spec.id} loop seam Y jump too large (${wrapDy.toFixed(2)}px)`);
    }
  }
});
