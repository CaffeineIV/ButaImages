import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileLottieToRig, type LottieDocument } from './compileLottieToRig';
import { serializeRiggedSvg } from './serializeRiggedSvg';
import { BACTERIUM_CELL_SCENE } from '../data/references/bacteriumCell';
import { DRINK_MEDICINE_SCENE } from '../data/references/drinkMedicine';
import { ORANG_SAKIT_SCENE } from '../data/references/orangSakit';

const ASSET_DIR = path.resolve(process.cwd(), 'public/assets/aistudio');

function loadLottie(filename: string): LottieDocument {
  return JSON.parse(fs.readFileSync(path.join(ASSET_DIR, filename), 'utf8')) as LottieDocument;
}

test('compiles corona_virus_sick with exact composition-time left_hand tissue motion, face sneeze, and trim bursts', () => {
  const res = compileLottieToRig(loadLottie('corona_virus_sick_160daf5c.json'), {
    title: 'Sick Character Sneezing',
  });
  assert.equal(res.ok, true);
  assert.equal(res.isRasterOnly, false);
  assert.equal(res.viewBox, '0 0 500 500');
  assert.ok(res.vectorShapeCount > 20, `expected >20 shapes, got ${res.vectorShapeCount}`);
  assert.ok(res.animatedTrackCount >= 12, `expected >=12 tracks, got ${res.animatedTrackCount}`);

  const anims = res.rig!.animations;
  // left_hand (st=-52 in JSON) MUST peak at t=26/75 = 34.67% with translate(-16px) & rotate(-9deg)
  const leftHand = anims.find((a) => a.target.includes('left_hand'));
  assert.ok(leftHand?.frames, 'expected left_hand animation');
  const peakRule = leftHand.frames['34.67%'];
  assert.ok(peakRule, `expected 34.67% keyframe on left_hand, got ${Object.keys(leftHand.frames).join(',')}`);
  assert.match(peakRule, /translate\(-15\.99px,0px\)|translate\(-16px,0px\)/);
  assert.match(peakRule, /rotate\(-8\.99deg\)|rotate\(-9deg\)/);

  // Sneeze burst lines must emit real CSS stroke-dasharray trim path animations
  const trimAnims = anims.filter((a) =>
    Object.values(a.frames ?? {}).some((v) => v.includes('stroke-dasharray:')),
  );
  assert.equal(trimAnims.length, 3, 'expected 3 sneeze burst trim-path animations');

  const svg = serializeRiggedSvg(res.scene!, res.rig!);
  assert.match(svg, /^<svg[^>]+viewBox="0 0 500 500"/);
  assert.match(svg, /pathLength="100"/);
  assert.match(svg, /@keyframes/);
  assert.doesNotMatch(svg, /data:image/);
});

test('compiles Loader_cat with real CSS d:path() tail morphs (16+ keyframes) and zero bogus sway rotations', () => {
  const res = compileLottieToRig(loadLottie('Loader_cat_f29c67a5.json'), {
    title: 'Loader Cat',
  });
  assert.equal(res.ok, true);
  assert.equal(res.viewBox, '0 0 280 200');
  assert.ok(res.vectorShapeCount >= 10);

  const anims = res.rig!.animations;
  assert.equal(
    anims.filter((a) => a.preset === 'sway').length,
    0,
    'tail morph must use real d:path() morphing, not rigid sway rotation',
  );
  const tailMorphs = anims.filter((a) =>
    Object.values(a.frames ?? {}).some((v) => v.includes('d:path(')),
  );
  assert.equal(tailMorphs.length, 2, 'expected 2 tail morph tracks (Queue + Queue Ombre)');
  for (const m of tailMorphs) {
    assert.ok(Object.keys(m.frames ?? {}).length >= 15, 'expected all 16+ tail morph keyframes');
  }

  const svg = serializeRiggedSvg(res.scene!, res.rig!);
  assert.match(svg, /d:path\("/);
  assert.match(svg, /<path[^>]+style="[^"]*animation:/);
});

test('unrolls Cat_laughing_loudly repeating precomp with real CSS d:path() morphs and synchronized 0.267s loop', () => {
  const res = compileLottieToRig(
    loadLottie('Cat_laughing_loudly._HahahahLOL_emojisticker_animation_226b7bcd.json'),
    { title: 'Laughing Cat' },
  );
  assert.equal(res.ok, true);
  assert.equal(res.viewBox, '0 0 500 500');
  assert.ok(res.vectorShapeCount >= 40 && res.vectorShapeCount < 150, `unrolled shape count=${res.vectorShapeCount}`);

  const anims = res.rig!.animations;
  assert.equal(anims.filter((a) => a.preset === 'sway').length, 0);
  const morphs = anims.filter((a) =>
    Object.values(a.frames ?? {}).some((v) => v.includes('d:path(')),
  );
  assert.ok(morphs.length >= 50, `expected >=50 real path morphs, got ${morphs.length}`);
  assert.ok(
    morphs.every((m) => Math.abs((m.dur ?? 0) - 0.267) < 0.02),
    'all laugh morphs must share the 8-frame (0.267s) cycle',
  );

  const svg = serializeRiggedSvg(res.scene!, res.rig!);
  assert.match(svg, /d:path\("/);
  assert.doesNotMatch(svg, /data:image/);
});

test('compiles Doctor_welcoming_pacient preserving hidden IK arm bones AND SVG <mask> inverted track mattes', () => {
  const res = compileLottieToRig(loadLottie('Doctor_welcoming_pacient_95d83891.json'), {
    title: 'Doctor Welcoming Patient',
  });
  assert.equal(res.ok, true);
  assert.equal(res.viewBox, '0 0 750 500');
  assert.ok(res.vectorShapeCount >= 30);
  assert.ok(res.animatedTrackCount >= 12, `expected >=12 IK bone/limb tracks, got ${res.animatedTrackCount}`);

  const svg = serializeRiggedSvg(res.scene!, res.rig!);
  assert.match(svg, /<mask[^>]+maskUnits="userSpaceOnUse"/);
  assert.match(svg, /mask="url\(#[^"]+\)"/);
  assert.match(svg, /@keyframes/);
});

test('detects raster-embedded Lottie files cleanly without embedding PNGs', () => {
  const syntheticRasterLottie: LottieDocument = {
    v: '5.7.4',
    fr: 30,
    ip: 0,
    op: 60,
    w: 500,
    h: 500,
    assets: [
      { id: 'img_0', w: 100, h: 100, p: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' },
      { id: 'img_1', w: 100, h: 100, p: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' },
    ],
    layers: [
      {
        ty: 2,
        nm: 'Head',
        refId: 'img_0',
        ip: 0,
        op: 60,
        ks: {
          r: { a: 1, k: [{ t: 0, s: [0] }, { t: 30, s: [8] }, { t: 60, s: [0] }] },
        },
      },
      {
        ty: 2,
        nm: 'Body',
        refId: 'img_1',
        ip: 0,
        op: 60,
        ks: {},
      },
    ],
  };
  const res = compileLottieToRig(syntheticRasterLottie);
  assert.equal(res.ok, false);
  assert.equal(res.isRasterOnly, true);
  assert.equal(res.rasterLayerCount, 2);
  assert.ok(res.primaryRasterDataUrl?.startsWith('data:image/png;base64,'));
  assert.ok(res.layerMotionSummary?.some((l) => l.animatedProps.includes('rotation')));
});

test('pure-code recreations (Bacterium, Drink Medicine, Orang Sakit) serialize cleanly with zero raster images', () => {
  for (const scene of [BACTERIUM_CELL_SCENE, DRINK_MEDICINE_SCENE, ORANG_SAKIT_SCENE]) {
    assert.ok(scene.rigged, `missing rig on ${scene.id}`);
    const svg = serializeRiggedSvg(scene.rigged.scene, scene.rigged.rig);
    assert.match(svg, /^<svg[^>]+viewBox=/);
    assert.match(svg, /@keyframes/);
    assert.doesNotMatch(svg, /data:image/);
  }
  assert.equal(BACTERIUM_CELL_SCENE.rigged!.rig.animations.length, 16);
});

