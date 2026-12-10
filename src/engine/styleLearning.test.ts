import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditGeneratedSvg,
  buildAdaptiveSystemInstruction,
  createDefaultStyleMemory,
  extractExemplarFromScene,
  extractLessonFromFeedback,
  normalizeRecipeId,
  STYLE_RECIPES,
} from './styleLearning';
import { serializeRiggedSvg } from './serializeRiggedSvg';
import { antibodyDetectionRig, antibodyDetectionScene } from '../data/rigged/antibody-detection';

test('Antibody Detection (ELISA) passes amico-bacterium quality audit with 95+ score and zero dark outlines', () => {
  const svg = serializeRiggedSvg(antibodyDetectionScene, antibodyDetectionRig, {
    mode: 'frozen',
    viewBox: '0 0 500 500',
  });
  const memory = createDefaultStyleMemory();
  const audit = auditGeneratedSvg(svg, antibodyDetectionRig, 'amico-bacterium', memory.lessons);

  assert.equal(audit.passed, true, `Expected ELISA audit to pass; issues: ${JSON.stringify(audit.issues)}`);
  assert.ok(audit.score >= 95, `Expected score >= 95, got ${audit.score}`);
  assert.equal(audit.metrics.darkOutlineStrokeCount, 0);
  assert.equal(audit.metrics.unresolvedPartPaths, 0);
  assert.equal(audit.metrics.hasBaseAccent, true);
  assert.equal(audit.metrics.hasFaceViewBox, true);
  assert.ok(audit.metrics.gradientCount >= 6);
});

test('auditGeneratedSvg flags dark cartoon outlines and clashing yellow glows on amico-bacterium', () => {
  const badSvg = `<svg viewBox="0 0 500 500" xmlns="http://www.w3.org/2000/svg">
    <g id="Character">
      <circle id="face" cx="250" cy="180" r="40" fill="#ffa8a7" stroke="#263238" stroke-width="3" />
      <rect id="coat" x="210" y="220" width="80" height="100" fill="#ffffff" stroke="#000000" stroke-width="2" />
      <circle cx="250" cy="300" r="24" fill="#FBBF24" opacity="0.5" />
    </g>
  </svg>`;

  const audit = auditGeneratedSvg(badSvg, undefined, 'amico-bacterium');
  assert.equal(audit.passed, false);
  assert.ok(audit.score < 85);
  assert.ok(audit.issues.some((i) => i.code === 'dark-cartoon-outlines'));
  assert.ok(audit.issues.some((i) => i.code === 'clashing-glow-palette'));
  assert.ok(audit.issues.some((i) => i.code === 'missing-base-accent'));
});

test('extractLessonFromFeedback classifies critiques and extracts avoid clauses', () => {
  const colorLesson = extractLessonFromFeedback(
    'Make gradients match lavender and coral tones, never use neon yellow glow',
    'amico-bacterium',
    'user',
    'Antibody Detection',
  );
  assert.ok(colorLesson);
  assert.equal(colorLesson.category, 'color');
  assert.equal(colorLesson.recipeId, 'amico-bacterium');
  assert.match(colorLesson.avoid ?? '', /use neon yellow glow/i);
  assert.match(colorLesson.rule, /Antibody Detection/);

  const characterLesson = extractLessonFromFeedback(
    'Soften the character eyebrows and avoid giant cartoon spectacles',
    'amico-bacterium',
    'refinement',
  );
  assert.ok(characterLesson);
  assert.equal(characterLesson.category, 'character');
  assert.match(characterLesson.avoid ?? '', /giant cartoon spectacles/i);

  assert.equal(extractLessonFromFeedback('short', 'amico-bacterium'), null);
});

test('extractExemplarFromScene fingerprints palette, gradients, nodes, and tracks', () => {
  const svg = serializeRiggedSvg(antibodyDetectionScene, antibodyDetectionRig, {
    mode: 'frozen',
    viewBox: '0 0 500 500',
  });
  const exemplar = extractExemplarFromScene({
    sceneId: 'antibody-detection-lab',
    title: 'Antibody Detection (ELISA)',
    svgMarkup: svg,
    rig: antibodyDetectionRig,
    recipeId: 'amico-bacterium',
  });

  assert.equal(exemplar.recipeId, 'amico-bacterium');
  assert.equal(exemplar.darkOutlineStrokes, 0);
  assert.ok(exemplar.gradientCount >= 6);
  assert.ok(exemplar.nodeCount > 50);
  assert.equal(exemplar.trackCount, antibodyDetectionRig.animations.length);
  assert.ok(exemplar.palette.length > 0);
});

test('buildAdaptiveSystemInstruction injects learned lessons and exemplars dynamically', () => {
  const memory = createDefaultStyleMemory();
  memory.lessons.unshift({
    id: 'custom-test-rule',
    recipeId: 'amico-bacterium',
    category: 'lighting',
    rule: 'Always cast a soft tabletop overhang shadow onto isometric lab cabinets.',
    avoid: 'floating ungrounded furniture',
    source: 'user',
    confidence: 0.99,
    votes: 12,
    createdAt: new Date().toISOString(),
  });

  const prompt = buildAdaptiveSystemInstruction('amico-bacterium', memory);
  assert.match(prompt, /Amico × Bacterium/);
  assert.match(prompt, /Always cast a soft tabletop overhang shadow/);
  assert.match(prompt, /AVOID: floating ungrounded furniture/);
  assert.match(prompt, /Antibody Detection \(ELISA\)/);
  assert.equal(normalizeRecipeId('unknown-style'), 'amico-bacterium');
  assert.ok(STYLE_RECIPES['amico-bacterium'].lineless);
});
