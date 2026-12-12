import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { BakedAnimationClip } from './animationSetBaker';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  deriveShadeFromCoatHex,
  renderBakedFrameToSvgString,
} from './animationSetBaker';
import {
  buildRimLockedCoatAndShadeMasks,
  evaluateMicroBridgeTransform,
  parseSvgPathToRings,
  ringsToSmoothCubicSvgPath,
  upsampleFramesTo60fps,
} from './smoothCurveEngine';
import {
  buildAtlasCacheKey,
  computeSpriteAtlasLayout,
  MAX_ATLAS_PAGE_DIM_PX,
  resolveAtlasPalette,
} from './spriteAtlasEngine';
import {
  controllerPlayAction,
  controllerSetAnimation,
  createInitialMascotControllerState,
  shouldTriggerDizzyOverload,
  stepMascotController,
} from '../components/mascot/MascotController';
import { MASCOT_ANIMATIONS } from '../components/mascot/mascot.config';
import { mapMascotActionToSfx } from '../utils/catSfxEngine';

const SETS_DIR = path.resolve(process.cwd(), 'src/data/mascotSets');

const UPGRADED_AND_NEW_CLIPS: Array<{ id: string; file: string; minFrames: number }> = [
  { id: 'cat-annoyed', file: 'annoyed.json', minFrames: 48 },
  { id: 'cat-laughing', file: 'laughing.json', minFrames: 48 },
  { id: 'cat-crying', file: 'crying.json', minFrames: 48 },
  { id: 'cat-confused-meow', file: 'confusedMeow.json', minFrames: 48 },
  { id: 'cat-happy-happy', file: 'happyHappy.json', minFrames: 48 },
  { id: 'cat-nya-dance', file: 'nyaDance.json', minFrames: 48 },
  { id: 'cat-walk-front-small', file: 'walkFrontSmall.json', minFrames: 24 },
  { id: 'cat-page-builder', file: 'pageBuilder.json', minFrames: 48 },
  { id: 'cat-page-builder-wrench', file: 'pageBuilderWrench.json', minFrames: 48 },
  { id: 'cat-page-builder-screwdriver', file: 'pageBuilderScrewdriver.json', minFrames: 48 },
  { id: 'cat-page-builder-saw', file: 'pageBuilderSaw.json', minFrames: 48 },
  { id: 'cat-celebrate', file: 'celebrate.json', minFrames: 48 },
  { id: 'cat-dizzy', file: 'dizzy.json', minFrames: 48 },
  { id: 'cat-sleepy-yawn', file: 'sleepyYawn.json', minFrames: 48 },
  { id: 'cat-peek-a-boo', file: 'peekABoo.json', minFrames: 48 },
  { id: 'cat-proud-applause', file: 'proudApplause.json', minFrames: 48 },
];

function computePathTotalArea(d: string | undefined): number {
  if (!d) return 0;
  const rings = parseSvgPathToRings(d, 4);
  let total = 0;
  for (const ring of rings) {
    let area = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      area += a.x * b.y - b.x * a.y;
    }
    total += Math.abs(area) * 0.5;
  }
  return total;
}

describe('60fps Smooth Cubic Curves & Two-Tone Rim Lock Suite', () => {
  it('registers all 13 upgraded/new clips at 60fps with valid Cubic Bezier paths and heroManifest entries', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(SETS_DIR, 'heroManifest.json'), 'utf8'),
    ) as Array<{ id: string; fps: number; frameCount: number }>;
    const byId = new Map(manifest.map((m) => [m.id, m]));

    for (const spec of UPGRADED_AND_NEW_CLIPS) {
      const clipPath = path.join(SETS_DIR, spec.file);
      assert.equal(fs.existsSync(clipPath), true, `Missing baked clip file: ${spec.file}`);
      const clip = JSON.parse(fs.readFileSync(clipPath, 'utf8')) as BakedAnimationClip;

      assert.equal(clip.id, spec.id);
      assert.equal(clip.fps, 60, `${spec.id} must run at 60fps`);
      assert.ok(
        clip.frames.length >= spec.minFrames,
        `${spec.id} expected >= ${spec.minFrames} frames, got ${clip.frames.length}`,
      );

      for (const fr of clip.frames) {
        assert.ok(fr.ink && fr.ink.length > 20, `${spec.id} frame ${fr.n} has empty ink path`);
        assert.ok(fr.coat && fr.coat.length > 20, `${spec.id} frame ${fr.n} has empty coat path`);
        assert.ok(
          fr.ink.includes('C'),
          `${spec.id} frame ${fr.n} must emit smooth Cubic Bezier 'C' commands`,
        );
      }

      const manifestEntry = byId.get(spec.id);
      assert.ok(manifestEntry, `${spec.id} missing from heroManifest.json`);
      assert.equal(manifestEntry!.fps, 60);
      assert.equal(manifestEntry!.frameCount, clip.frames.length);
    }
  });

  it('prevents flickering dark coat cutouts (Two-Tone Rim Lock) on Crying, Laughing, and Annoyed', () => {
    for (const file of ['crying.json', 'laughing.json', 'annoyed.json']) {
      const clip = JSON.parse(
        fs.readFileSync(path.join(SETS_DIR, file), 'utf8'),
      ) as BakedAnimationClip;

      const ratios: number[] = [];
      for (const fr of clip.frames) {
        const inkArea = computePathTotalArea(fr.ink);
        const coatArea = computePathTotalArea(fr.coat);
        assert.ok(inkArea > 200, `${file} F${fr.n} ink area unexpectedly tiny: ${inkArea}`);
        const ratio = coatArea / Math.max(1, inkArea);
        ratios.push(ratio);
        assert.ok(
          ratio > 0.55,
          `${file} F${fr.n} coat/ink ratio dropped too low (${ratio.toFixed(3)}) — dark discoloration leak`,
        );
      }

      // Frame-to-frame coat continuity: no harsh sudden blotch flicker jumps
      for (let i = 1; i < ratios.length; i++) {
        const jump = Math.abs(ratios[i] - ratios[i - 1]);
        assert.ok(
          jump < 0.14,
          `${file} frame ${i + 1} coat ratio jumped by ${jump.toFixed(3)}`,
        );
      }

      // Verify renderBakedFrameToSvgString renders shade cleanly without crashing
      const svg = renderBakedFrameToSvgString(clip, 0, { coatColor: '#2563EB' });
      assert.ok(svg.includes('<svg') && svg.includes('#2563EB'));
    }
  });

  it('smoothCurveEngine fits corner-preserving Cubic Beziers and upsamples cleanly to 60fps', () => {
    const square = [
      { x: 10, y: 10 },
      { x: 40, y: 10 },
      { x: 40, y: 40 },
      { x: 10, y: 40 },
    ];
    const d = ringsToSmoothCubicSvgPath([square], { simplifyTol: 0.2 });
    assert.ok(d.startsWith('M') && d.endsWith('Z') && d.includes('C'));

    const frameA = { n: 1, ink: d, coat: d };
    const shiftedSquare = square.map((p) => ({ x: p.x + 8, y: p.y }));
    const d2 = ringsToSmoothCubicSvgPath([shiftedSquare], { simplifyTol: 0.2 });
    const frameB = { n: 2, ink: d2, coat: d2 };

    const upsampled = upsampleFramesTo60fps([frameA, frameB], { loop: true });
    assert.equal(upsampled.length, 4);
    assert.equal(upsampled[0].n, 1);
    assert.equal(upsampled[3].n, 4);
    assert.ok(upsampled[1].ink.includes('C'));
  });

  it('buildRimLockedCoatAndShadeMasks isolates broad dark patches into shade instead of carving coat holes', () => {
    const w = 24;
    const h = 24;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const inkMask = new Uint8Array(w * h);
    const excluded = new Uint8Array(w * h);

    // Fill 16x16 body inside inkMask: left half normal slate (#3B4254), right half broad darker shadow (#2B3140)
    for (let y = 4; y < 20; y++) {
      for (let x = 4; x < 20; x++) {
        const idx = y * w + x;
        inkMask[idx] = 1;
        const o = idx * 4;
        const isBroadShadow = x >= 12;
        rgba[o] = isBroadShadow ? 43 : 59;
        rgba[o + 1] = isBroadShadow ? 49 : 66;
        rgba[o + 2] = isBroadShadow ? 64 : 84;
        rgba[o + 3] = 255;
      }
    }

    const { coatMask, shadeMask } = buildRimLockedCoatAndShadeMasks(
      rgba,
      w,
      h,
      inkMask,
      excluded,
      65,
      { extractShadeLayer: true },
    );

    let coatPixels = 0;
    let shadePixels = 0;
    for (let y = 7; y < 17; y++) {
      for (let x = 7; x < 17; x++) {
        const idx = y * w + x;
        if (coatMask[idx]) coatPixels++;
        if (shadeMask[idx]) shadePixels++;
      }
    }
    // Interior coat must remain solid (no dark hole cut into the broad shadow side!)
    assert.ok(coatPixels >= 90, `Expected solid interior coat (>=90/100 px), got ${coatPixels}`);
    assert.ok(shadePixels > 0, 'Expected broad shadow pixels to be captured cleanly in shadeMask');
  });

  it('evaluateMicroBridgeTransform satisfies boundary identity and elastic windup/settle shapes', () => {
    const startWind = evaluateMicroBridgeTransform('windup', 0, 'right');
    const midWind = evaluateMicroBridgeTransform('windup', 0.45, 'right');
    const endWind = evaluateMicroBridgeTransform('windup', 1, 'right');
    assert.equal(startWind.scaleX, 1);
    assert.equal(startWind.scaleY, 1);
    assert.ok(midWind.scaleY < 1 && midWind.scaleX > 1, 'Windup must squash before launch');
    assert.ok(Math.abs(endWind.scaleX - 1) < 1e-6 && Math.abs(endWind.scaleY - 1) < 1e-6);

    const startSettle = evaluateMicroBridgeTransform('settle', 0, 'right');
    const midSettle = evaluateMicroBridgeTransform('settle', 0.25, 'right');
    const endSettle = evaluateMicroBridgeTransform('settle', 1, 'right');
    assert.equal(startSettle.scaleX, 1);
    assert.ok(midSettle.scaleY !== 1, 'Settle must oscillate elastically');
    assert.ok(Math.abs(endSettle.scaleX - 1) < 1e-6 && Math.abs(endSettle.scaleY - 1) < 1e-6);
  });

  it('multi-page sprite atlas layout strictly caps every canvas page <= 2048px and differentiates placeholders', () => {
    const dummyFrames = Array.from({ length: 96 }, (_, i) => ({
      n: i + 1,
      ink: 'M10 10C20 10 20 20 10 20Z',
      coat: 'M11 11C19 11 19 19 11 19Z',
      shade: 'M12 12C18 12 18 18 12 18Z',
    }));
    const clip = {
      id: 'cat-test-96f',
      viewWidth: 240,
      viewHeight: 150,
      frames: dummyFrames,
    } as unknown as BakedAnimationClip;

    const layout = computeSpriteAtlasLayout(clip, {
      logicalCellWidth: 240,
      dpr: 2,
      paddingPx: 3,
      maxPageDimPx: MAX_ATLAS_PAGE_DIM_PX,
    });

    assert.ok(layout.pageCount >= 2, '96f @ 2x DPR should split cleanly across multiple <=2048px pages');
    for (const page of layout.pages) {
      assert.ok(page.widthPx <= MAX_ATLAS_PAGE_DIM_PX, `Page width exceeded 2048px: ${page.widthPx}`);
      assert.ok(page.heightPx <= MAX_ATLAS_PAGE_DIM_PX, `Page height exceeded 2048px: ${page.heightPx}`);
    }

    // Placeholder (1f) vs loaded (96f) must never collide in atlas cache key
    const pal = resolveAtlasPalette(DEFAULT_EYELESS_CAT_PALETTE, '#2563EB');
    assert.equal(pal.shade, deriveShadeFromCoatHex('#2563EB'));
    const placeholderClip = { ...clip, frames: [dummyFrames[0]] } as unknown as BakedAnimationClip;
    assert.notEqual(
      buildAtlasCacheKey(placeholderClip, pal, 1.5, false, true),
      buildAtlasCacheKey(clip, pal, 1.5, false, true),
    );
  });

  it('MascotController wires all 6 new animations, micro-bridges, rapid-click Dizzy overload, and SFX', () => {
    const clipStub = (id: string) =>
      ({
        id,
        fps: 60,
        frames: Array.from({ length: 12 }, (_, i) => ({ n: i + 1, ink: 'M0 0Z', coat: 'M0 0Z' })),
      }) as unknown as BakedAnimationClip;

    const clips: Record<string, BakedAnimationClip> = {
      'cat-page-builder': clipStub('cat-page-builder'),
      'cat-celebrate': clipStub('cat-celebrate'),
      'cat-dizzy': clipStub('cat-dizzy'),
      'cat-sleepy-yawn': clipStub('cat-sleepy-yawn'),
      'cat-peek-a-boo': clipStub('cat-peek-a-boo'),
      'cat-proud-applause': clipStub('cat-proud-applause'),
    };

    // Persistent Page Builder mode
    let st = createInitialMascotControllerState('idle');
    st = controllerSetAnimation(st, 'page-builder', { force: true });
    assert.equal(st.currentAnimation, 'page-builder');
    assert.equal(st.activeClipId, 'cat-page-builder');
    assert.equal(mapMascotActionToSfx('page-builder'), 'mallet-tap');

    // New reactions trigger windup micro-bridge on entry and settle micro-bridge on return to idle
    const newReactions = [
      ['celebrate', 'celebrate'],
      ['dizzy', 'dizzy'],
      ['sleepy-yawn', 'yawn'],
      ['peek-a-boo', 'peek'],
      ['proud-applause', 'applause'],
    ] as const;

    for (const [action, expectedSfx] of newReactions) {
      assert.ok(MASCOT_ANIMATIONS[action]);
      assert.equal(mapMascotActionToSfx(action), expectedSfx);

      let s = createInitialMascotControllerState('idle');
      const res = controllerPlayAction(s, action, { force: true });
      assert.equal(res.started, true);
      assert.equal(res.state.bridgePhase, 'windup');
      assert.equal(res.state.activeClipId, MASCOT_ANIMATIONS[action].clipId);

      // Step mid-windup: bodyScaleY should squash slightly
      s = stepMascotController(res.state, 40, { stageWidthPx: 800, clips });
      assert.ok(s.bodyScaleY < 1, `${action} windup should apply anticipation squash`);

      // Step through entire reaction until return to idle -> enters settle micro-bridge
      for (let i = 0; i < 40; i++) {
        s = stepMascotController(s, 30, { stageWidthPx: 800, clips });
        if (s.currentAnimation === 'idle') break;
      }
      assert.equal(s.currentAnimation, 'idle', `${action} should return to idle`);
      assert.equal(s.bridgePhase, 'settle', `${action} should trigger settle micro-bridge on return`);
    }

    // Rapid-click Dizzy overload detection
    assert.equal(shouldTriggerDizzyOverload([100, 300, 500, 700], 900), false);
    assert.equal(shouldTriggerDizzyOverload([100, 300, 500, 700, 900], 900), true);
    assert.equal(shouldTriggerDizzyOverload([100, 200, 300, 2000, 2200], 2200), false);
  });
});
