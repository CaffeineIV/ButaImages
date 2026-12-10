import test from 'node:test';
import assert from 'node:assert/strict';
import { build, feverFactor, MOTION_CURVES, resolveCurve, resolveOrigin } from './presets';
import { group, remapAccentColor, shape } from './utils';
import { serializeRiggedSvg } from './serializeRiggedSvg';
import {
  indexSceneNodes,
  mergeRigExtras,
  partitionPartGroups,
  prepareRigRuntime,
} from './rigRuntime';
import type { Rig, SceneNode } from './types';
import {
  antibodyDetectionRig,
  antibodyDetectionScene,
} from '../data/rigged/antibody-detection';
import { vaccineVirusScene } from '../data/rigged/vaccine-virus/scene';
import { vaccineVirusRig } from '../data/rigged/vaccine-virus/rig';
import { laughingBacteriaScene } from '../data/rigged/laughing-bacteria/scene';
import { laughingBacteriaRig } from '../data/rigged/laughing-bacteria/rig';
import {
  pulmonologistLungsRig,
  pulmonologistLungsScene,
} from '../data/rigged/pulmonologist-lungs';
import { nurseDogLungsRig, nurseDogLungsScene } from '../data/rigged/nurse-dog-lungs';
import {
  getAgentSchema,
  listAllHeadlessScenes,
  renderHeadlessScene,
  rigSvgHeadless,
} from './headlessEngine';

test('feverFactor scales amplitude around authored 0.5 baseline', () => {
  assert.equal(feverFactor(0.5, 1), 1);
  assert.equal(feverFactor(0, 1), 0);
  assert.equal(feverFactor(1, 1), 2);
  assert.equal(feverFactor(1, 0), 1);
});

test('resolveOrigin resolves named corners and explicit coordinates', () => {
  const bbox: [number, number, number, number] = [10, 20, 50, 100];
  assert.equal(resolveOrigin('center', bbox), '30px 60px');
  assert.equal(resolveOrigin('bottom', bbox), '30px 100px');
  assert.equal(resolveOrigin('top-left', bbox), '10px 20px');
  assert.equal(resolveOrigin([196, 176], bbox), '196px 176px');
});

test('liquid-smooth MOTION_CURVES and new presets generate velocity-continuous CSS keyframes', () => {
  assert.equal(resolveCurve('sine'), MOTION_CURVES.sine);
  assert.equal(resolveCurve('breathing'), MOTION_CURVES.breathing);
  assert.equal(resolveCurve('pendulum'), MOTION_CURVES.pendulum);
  assert.equal(resolveCurve('cubic-bezier(0.2, 0.8, 0.2, 1)'), 'cubic-bezier(0.2, 0.8, 0.2, 1)');

  const wince = build({ target: 'lBrow', preset: 'wince', at: [0.5, 0.74], y: 1, rot: -9 }, 1);
  assert.equal(wince.dur, 6);
  assert.match(wince.frames, /rotate\(-9deg\)/);

  const shiver = build({ target: 'person', preset: 'shiver', amp: 0.4 }, 1.5);
  assert.equal(shiver.ease, 'linear');
  assert.match(shiver.frames, /translate\(/);

  const wag = build({ target: 'tail', preset: 'wag', amp: 12 }, 1);
  assert.equal(wag.ease, MOTION_CURVES.pendulum);
  assert.match(wag.frames, /animation-timing-function:cubic-bezier\(0\.61, 1, 0\.88, 1\)/);
  assert.match(wag.frames, /rotate\(12deg\)/);

  const nod = build({ target: 'head', preset: 'nod', amp: 2.5 }, 1);
  assert.equal(nod.ease, MOTION_CURVES.organic);
  assert.match(nod.frames, /rotate\(2\.5deg\)/);

  const beat = build({ target: 'heart', preset: 'heartbeat', amp: 0.08 }, 1);
  assert.equal(beat.ease, MOTION_CURVES.heartbeat);
  assert.match(beat.frames, /11%\{/);
  assert.match(beat.frames, /31%\{/);

  const star = build({ target: 'star', preset: 'sparkle', amp: 0.1, rot: 12 }, 1);
  assert.equal(star.ease, MOTION_CURVES.sine);
  assert.match(star.frames, /scale\(1\.1, 1\.1\)/);
});

test('remapAccentColor handles Original mode, primary accent, and two-tone secondary accent', () => {
  assert.equal(remapAccentColor('#ba68c8', '#BA68C8', '#2563EB'), '#2563EB');
  assert.equal(remapAccentColor('#263238', '#BA68C8', '#2563EB'), '#263238');
  assert.equal(remapAccentColor('#B9D8DA', '#B9D8DA', null, '#67A6A6'), '#B9D8DA');
  assert.equal(remapAccentColor('#67A6A6', '#B9D8DA', null, '#67A6A6'), '#67A6A6');
  const remappedSecondary = remapAccentColor('#67A6A6', '#B9D8DA', '#2563EB', '#67A6A6');
  assert.notEqual(remappedSecondary, '#67A6A6');
  assert.notEqual(remappedSecondary, '#2563EB');
  assert.match(remappedSecondary, /^#[0-9a-f]{6}$/i);
});

test('serializeRiggedSvg renders animated, frozen, and accent-remapped standalone SVGs', () => {
  const scene: SceneNode = {
    t: 'svg',
    p: '',
    a: { viewBox: '0 0 200 200' },
    c: [
      group('char', [
        shape('char/body', 'rect', { x: '40', y: '80', width: '60', height: '80' }, { fill: '#BA68C8' }, [40, 80, 100, 160]),
        shape('char/eye', 'circle', { cx: '70', cy: '60', r: '6' }, { fill: '#263238' }, [64, 54, 76, 66]),
      ]),
    ],
  };

  const rig: Rig = {
    title: 'Test Patient',
    baseAccentColor: '#BA68C8',
    parts: {
      torso: ['char/body'],
      eye: 'char/eye',
    },
    animations: [
      { target: 'torso', preset: 'breathe', dur: 3, fever: 0.8 },
      { target: 'eye', preset: 'blink', dur: 4 },
    ],
  };

  const animated = serializeRiggedSvg(scene, rig, {
    accentColor: '#10B981',
    mode: 'play',
    fever: 0.7,
    speed: 1.5,
  });

  assert.match(animated, /@keyframes/);
  assert.match(animated, /fill:#10B981/);
  assert.doesNotMatch(animated, /#BA68C8/i);
  assert.match(animated, /data-part="torso"/);
  assert.match(animated, /data-anim="blink"/);

  const frozen = serializeRiggedSvg(scene, rig, {
    accentColor: '#10B981',
    mode: 'frozen',
  });
  assert.doesNotMatch(frozen, /@keyframes/);
  assert.doesNotMatch(frozen, /data-anim=/);
});

test('Vaccine & Virus Response preserves native palette at frame 0 and animates cleanly in play mode', () => {
  const frozen = serializeRiggedSvg(vaccineVirusScene, vaccineVirusRig, {
    accentColor: null,
    mode: 'frozen',
  });
  assert.match(frozen, /viewBox="0 0 544 601"/);
  assert.match(frozen, /#B9D8DA/i);
  assert.match(frozen, /#67A6A6/i);
  assert.match(frozen, /#FF604B/i);
  assert.match(frozen, /#FCC330/i);
  assert.doesNotMatch(frozen, /M228,225/);
  assert.doesNotMatch(frozen, /@keyframes/);

  const animated = serializeRiggedSvg(vaccineVirusScene, vaccineVirusRig, {
    accentColor: '#2563EB',
    mode: 'play',
    fever: 0.5,
    speed: 1,
  });
  assert.match(animated, /@keyframes/);
  assert.match(animated, /M228,225/);
  assert.match(animated, /data-part="head"/);
  assert.match(animated, /fill:#2563EB/i);
  assert.match(animated, /fill:#1B47A9/i);
  assert.doesNotMatch(animated, /fill:#B9D8DA/i);
  assert.doesNotMatch(animated, /fill:#67A6A6/i);
});

test('Laughing Bacteria is calmed with sine curves and has zero side burst lines', () => {
  assert.equal(laughingBacteriaRig.extras, undefined);
  assert.equal('laughArcL' in laughingBacteriaRig.parts, false);
  assert.equal('laughArcR' in laughingBacteriaRig.parts, false);

  const frozen = serializeRiggedSvg(laughingBacteriaScene, laughingBacteriaRig, {
    accentColor: null,
    mode: 'frozen',
  });
  assert.match(frozen, /viewBox="0 0 829 709"/);
  assert.match(frozen, /#4BE080/i);
  assert.doesNotMatch(frozen, /M208,214/);
  assert.doesNotMatch(frozen, /M654,232/);
  assert.doesNotMatch(frozen, /@keyframes/);

  const animated = serializeRiggedSvg(laughingBacteriaScene, laughingBacteriaRig, {
    accentColor: '#BA68C8',
    mode: 'play',
    fever: 0.5,
    speed: 1,
  });
  assert.match(animated, /@keyframes/);
  assert.doesNotMatch(animated, /M208,214/);
  assert.doesNotMatch(animated, /M654,232/);
  assert.match(animated, /cubic-bezier\(0\.37, 0, 0\.63, 1\)/);
  assert.match(animated, /fill:#BA68C8/i);
});

test('Pulmonologist with Lung Chart and Nurse Dog with Lung Chart render pure-code animated SVGs', () => {
  const pulmoSvg = serializeRiggedSvg(pulmonologistLungsScene, pulmonologistLungsRig, {
    mode: 'play',
    accentColor: null,
  });
  assert.match(pulmoSvg, /viewBox="0 0 500 500"/);
  assert.match(pulmoSvg, /#2965FF/i);
  assert.match(pulmoSvg, /#FF6332/i);
  assert.match(pulmoSvg, /#F6C821/i);
  assert.match(pulmoSvg, /data-anim="breathe"/);
  assert.match(pulmoSvg, /data-anim="sparkle"/);
  assert.match(pulmoSvg, /data-anim="nod"/);
  assert.doesNotMatch(pulmoSvg, /data:image/i);

  const dogSvg = serializeRiggedSvg(nurseDogLungsScene, nurseDogLungsRig, {
    mode: 'play',
    accentColor: null,
  });
  assert.match(dogSvg, /viewBox="0 0 440 560"/);
  assert.match(dogSvg, /#8D5428/i);
  assert.match(dogSvg, /#49A9F6/i);
  assert.match(dogSvg, /#F6B6C9/i);
  assert.match(dogSvg, /data-anim="wag"/);
  assert.match(dogSvg, /data-anim="blink"/);
  assert.match(dogSvg, /data-anim="breathe"/);
  assert.doesNotMatch(dogSvg, /data:image/i);
});

test('headlessEngine exposes full agent schema, renders scenes, and sanitizes untrusted SVG input', async () => {
  const schema = getAgentSchema();
  assert.equal(schema.name, 'medvector-headless');
  assert.ok(schema.scenes.length >= 12);
  assert.ok(schema.presets.length >= 15);
  assert.equal(schema.curves.sine, MOTION_CURVES.sine);

  const scenes = listAllHeadlessScenes();
  assert.ok(scenes.some((s) => s.id === 'pulmonologist-lungs'));
  assert.ok(scenes.some((s) => s.id === 'nurse-dog-lungs'));

  const rendered = await renderHeadlessScene('pulmonologist-lungs', { speed: 1.25 });
  assert.equal(rendered.ok, true);
  assert.match(rendered.svg, /^<svg\b/);
  assert.ok(rendered.meta.trackCount >= 8);

  const sanitized = rigSvgHeadless(
    '<svg viewBox="0 0 100 100" onload="alert(1)"><script>alert(1)</script><g id="Heart"><circle cx="50" cy="50" r="24" fill="#EF4444" onclick="evil()"/></g></svg>',
    {
      title: 'Safe Heart',
      rig: {
        parts: { heart: 'Heart' },
        animations: [{ target: 'heart', preset: 'heartbeat', dur: 1.6 }],
      },
    },
  );
  assert.equal(sanitized.ok, true);
  assert.doesNotMatch(sanitized.svg, /<script/i);
  assert.doesNotMatch(sanitized.svg, /onload|onclick/i);
  assert.match(sanitized.svg, /data-anim="heartbeat"/);
});

test('rigRuntime merges extras without mutating base scene, splits animation buckets, and preserves z-order', () => {
  const baseScene: SceneNode = {
    t: 'svg',
    p: '',
    a: { viewBox: '0 0 200 200' },
    c: [
      group('char', [
        shape('char/back', 'rect', { x: '20', y: '20', width: '40', height: '40' }, { fill: '#111111' }, [20, 20, 60, 60]),
        shape('char/body', 'rect', { x: '40', y: '80', width: '60', height: '80' }, { fill: '#BA68C8' }, [40, 80, 100, 160]),
        shape('char/eye', 'circle', { cx: '70', cy: '60', r: '6' }, { fill: '#263238' }, [64, 54, 76, 66]),
      ]),
    ],
  };

  const rig: Rig = {
    title: 'Runtime Check',
    baseAccentColor: '#BA68C8',
    extras: [
      {
        after: 'char/eye',
        node: shape('char/spark', 'path', { d: 'M146,40 L154,40' }, { stroke: '#F6C821' }, [146, 36, 154, 44]),
      },
    ],
    parts: {
      torso: ['char/body', 'char/eye'],
      spark: 'char/spark',
    },
    animations: [
      { target: 'torso', preset: 'breathe', dur: 3 },
      { target: 'spark', preset: 'sparkle', dur: 2.5 },
      {
        target: 'spark',
        preset: 'custom',
        dur: 2,
        frames: { '0%': 'stroke-dashoffset:10', '100%': 'stroke-dashoffset:0' },
      },
    ],
  };

  const originalCharLen = baseScene.c![0].c!.length;
  const merged = mergeRigExtras(baseScene, rig, { extras: true, mode: 'play' });
  assert.equal(baseScene.c![0].c!.length, originalCharLen, 'baseScene must remain unmutated');
  assert.equal(merged.c![0].c!.length, originalCharLen + 1);
  assert.equal(merged.c![0].c![0], baseScene.c![0].c![0], 'untouched sibling nodes stay shared');

  const runtime = prepareRigRuntime(baseScene, rig, {
    mode: 'play',
    extras: true,
    fever: 0.5,
    speed: 1,
    uid: 'rt',
  });

  // 'spark' has both wrapper-level (sparkle) and element-level (stroke-dashoffset) animations
  assert.equal(runtime.wrapperAnims.get('char/spark')?.length, 1);
  assert.equal(runtime.elementAnims.get('char/spark')?.length, 1);
  assert.equal(runtime.wrapperAnims.get('g:torso')?.length, 1);

  const partitions = partitionPartGroups(
    merged.c![0].c!,
    runtime.groupKeys,
    runtime.memberSets,
  );
  assert.equal(partitions.length, 3);
  assert.equal(partitions[0].kind, 'node');
  assert.equal(partitions[0].node.p, 'char/back');
  assert.equal(partitions[1].kind, 'group');
  assert.equal(partitions[1].name, 'torso');
  assert.deepEqual(
    partitions[1].members.map((n) => n.p),
    ['char/body', 'char/eye'],
  );
  assert.equal(partitions[2].kind, 'node');
  assert.equal(partitions[2].node.p, 'char/spark');
});

test('Antibody Detection (ELISA) resolves every rigged part path and renders pure-code animated SVG', async () => {
  const index = indexSceneNodes(antibodyDetectionScene);
  for (const [partName, target] of Object.entries(antibodyDetectionRig.parts)) {
    const paths = Array.isArray(target) ? target : [target];
    for (const p of paths) {
      assert.ok(index.has(p), `Missing scene node "${p}" for part "${partName}"`);
    }
  }

  const animated = serializeRiggedSvg(antibodyDetectionScene, antibodyDetectionRig, {
    mode: 'play',
    accentColor: null,
  });
  assert.match(animated, /viewBox="0 0 500 500"/);
  assert.match(animated, /#BA68C8/i);
  assert.match(animated, /#6666FF/i);
  assert.match(animated, /#ffa8a7/i);
  assert.match(animated, /#CCDDFF/i);
  assert.doesNotMatch(animated, /stroke:#263238/i);
  assert.match(animated, /data-part="head"/);
  assert.match(animated, /data-anim="blink"/);
  assert.match(animated, /data-anim="sparkle"/);
  assert.doesNotMatch(animated, /data:image/i);

  const remapped = serializeRiggedSvg(antibodyDetectionScene, antibodyDetectionRig, {
    mode: 'play',
    accentColor: '#10B981',
  });
  assert.match(remapped, /#10B981/i);
  assert.doesNotMatch(remapped, /#BA68C8/i);

  const rendered = await renderHeadlessScene('antibody-detection-lab', { speed: 1 });
  assert.equal(rendered.ok, true);
  assert.equal(rendered.meta.trackCount, antibodyDetectionRig.animations.length);
});
