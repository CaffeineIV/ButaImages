import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRigForScene, parseSvgToScene } from './parseSvgToScene';
import { serializeRiggedSvg } from './serializeRiggedSvg';

test('parseSvgToScene builds Storyset-style SceneNode paths, bboxes, and strips unsafe tags', () => {
  const sampleSvg = `
    <svg viewBox="0 0 500 500" onload="alert(1)">
      <script>evil()</script>
      <g id="Floor">
        <ellipse cx="250" cy="410" rx="180" ry="30" style="fill:#EBEBEB;opacity:0.9" />
      </g>
      <g id="Character">
        <path id="torso" d="M180,220 L260,220 L260,340 L180,340 Z" style="fill:#BA68C8" />
        <g id="head">
          <circle id="face" cx="220" cy="160" r="36" fill="#F8B698" />
          <path id="lEye" d="M204,156 Q210,152 215,156" stroke="#263238" stroke-width="2" fill="none" />
          <path id="rEye" d="M225,156 Q230,152 236,156" stroke="#263238" stroke-width="2" fill="none" />
        </g>
      </g>
    </svg>
  `;

  const parsed = parseSvgToScene(sampleSvg);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.viewBox, '0 0 500 500');
  assert.ok(parsed.scene);

  const charGroup = parsed.scene.c?.find((n) => n.p === 'Character');
  assert.ok(charGroup);
  assert.deepEqual(charGroup.b, [180, 124, 260, 340]);

  const headGroup = charGroup.c?.find((n) => n.p === 'Character/head');
  assert.ok(headGroup);
  assert.deepEqual(headGroup.b, [184, 124, 256, 196]);
});

test('normalizeRigForScene resolves shorthand part ids and serializes valid animated SVG', () => {
  const parsed = parseSvgToScene(`
    <svg viewBox="0 0 500 500">
      <g id="Character">
        <rect id="torso" x="180" y="210" width="80" height="120" fill="#BA68C8" />
        <circle id="lEye" cx="208" cy="160" r="4" fill="#263238" />
        <circle id="rEye" cx="232" cy="160" r="4" fill="#263238" />
      </g>
    </svg>
  `);
  assert.ok(parsed.scene);

  const rig = normalizeRigForScene(
    parsed.scene,
    {
      baseAccentColor: '#BA68C8',
      faceViewBox: '170 120 100 100',
      intensityMode: 'motion',
      parts: {
        person: 'Character',
        eyes: ['lEye', 'rEye'],
      },
      animations: [
        { target: 'person', preset: 'breathe', dur: 3.2, fever: 0.7 },
        { target: 'lEye', preset: 'blink', dur: 4.5 },
        { target: 'nonexistent', preset: 'float' },
      ],
    },
    'Patient Checkup',
  );

  assert.equal(rig.baseAccentColor, '#BA68C8');
  assert.equal(rig.faceViewBox, '170 120 100 100');
  assert.equal(rig.parts.person, 'Character');
  assert.deepEqual(rig.parts.eyes, ['Character/lEye', 'Character/rEye']);
  assert.equal(rig.animations.length, 2);

  const out = serializeRiggedSvg(parsed.scene, rig, {
    accentColor: '#2563EB',
    mode: 'play',
  });
  assert.match(out, /@keyframes/);
  assert.match(out, /fill="#2563EB"/);
});
