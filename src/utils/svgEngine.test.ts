import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileStandaloneSvg,
  DEFAULT_STUDIO_CONFIG,
  derivePaletteTokens,
  generateLottieStyleSpec,
  generateReactComponentCode,
  normalizeHex,
  sanitizeSvgMarkup,
} from './svgEngine';
import type { MedicalScene } from '../types/medicalSvg';

const SAMPLE_SCENE: MedicalScene = {
  id: 'test-trisomy',
  title: 'Trisomy 21 Sample',
  subtitle: 'Pediatric checkup',
  category: 'Genetic & Pediatric',
  sourceInspiration: 'Storyset + Clinical Atlas',
  animationType: 'Breathing & karyotype pulse',
  icdReference: 'ICD-10 Q90.9',
  clinicalSummary: 'Illustration showing three copies of chromosome 21.',
  representationNotes: 'Dignified pediatric vector portrait.',
  anatomicalNotes: [{ label: 'Trisomy 21', detail: 'Three copies of chromosome 21' }],
  viewBox: '0 0 640 480',
  svgBody:
    '<g class="mv-bg-simple"><circle cx="320" cy="240" r="180" class="mv-bg-fill"/></g><g class="mv-callouts"><text x="40" y="40" class="mv-callout-text">Chr 21</text></g>',
  sceneCss: '.mv-root .pulse { animation: mvPulse calc(2s / var(--mv-speed)) infinite; }',
};

test('normalizeHex normalizes 3-digit, 6-digit, and invalid hex colors', () => {
  assert.equal(normalizeHex('#0af'), '#00AAFF');
  assert.equal(normalizeHex('10b981'), '#10B981');
  assert.equal(normalizeHex('not-a-color'), '#2563EB');
});

test('derivePaletteTokens adapts background and ink contrast per vector style', () => {
  const flatTokens = derivePaletteTokens('#2563EB', 'flat-editorial');
  const lineTokens = derivePaletteTokens('#10B981', 'line-art');
  const contrastTokens = derivePaletteTokens('#EF4444', 'high-contrast');

  assert.equal(flatTokens.primary, '#2563EB');
  assert.equal(lineTokens.skin, '#FFFDF9');
  assert.equal(contrastTokens.ink, '#0F172A');
  assert.notEqual(flatTokens.primaryDark, flatTokens.primaryLight);
});

test('sanitizeSvgMarkup strips scripts, event handlers, and unsafe hrefs', () => {
  const dirty = `\`\`\`svg
  <svg viewBox="0 0 640 480" onload="alert(1)">
    <script>alert('xss')</script>
    <foreignObject><div>bad</div></foreignObject>
    <style>.a { fill: red; } @import url('http://evil.test');</style>
    <a href="javascript:alert(2)"><rect width="100" height="100" onclick="steal()" /></a>
  </svg>
  \`\`\``;

  const result = sanitizeSvgMarkup(dirty);
  assert.equal(result.valid, true);
  assert.equal(result.viewBox, '0 0 640 480');
  assert.equal(result.innerContent.includes('<script'), false);
  assert.equal(result.innerContent.includes('foreignObject'), false);
  assert.equal(result.innerContent.includes('onclick'), false);
  assert.equal(result.innerContent.includes('javascript:'), false);
  assert.equal(result.extractedCss.includes('@import'), false);
  assert.ok(result.warnings.length >= 3);
});

test('compileStandaloneSvg respects style, layer visibility, scoping, and static export', () => {
  const inlineSvg = compileStandaloneSvg(
    SAMPLE_SCENE,
    {
      ...DEFAULT_STUDIO_CONFIG,
      style: 'line-art',
      backgroundMode: 'hidden',
      showCallouts: false,
      isPlaying: false,
    },
    { scopeId: 'card1' },
  );

  assert.ok(inlineSvg.includes('mv-scope-card1'));
  assert.ok(inlineSvg.includes('data-style="line-art"'));
  assert.ok(inlineSvg.includes('data-playing="false"'));
  assert.ok(inlineSvg.includes('.mv-scope-card1 .mv-bg-simple, .mv-scope-card1 .mv-bg-detailed { display: none; }'));
  assert.ok(inlineSvg.includes('.mv-scope-card1 .mv-callouts { display: none; }'));

  const staticSvg = compileStandaloneSvg(SAMPLE_SCENE, DEFAULT_STUDIO_CONFIG, {
    staticExport: true,
  });
  assert.ok(staticSvg.includes('animation: none !important;'));
  assert.equal(staticSvg.includes('mvPulse'), false);
});

test('exporters produce valid React TSX and JSON animation specs', () => {
  const tsx = generateReactComponentCode(SAMPLE_SCENE, DEFAULT_STUDIO_CONFIG);
  assert.ok(tsx.includes('export function Trisomy21SampleIllustration'));
  assert.ok(tsx.includes('ICD-10 Q90.9'));

  const specJson = JSON.parse(generateLottieStyleSpec(SAMPLE_SCENE, DEFAULT_STUDIO_CONFIG));
  assert.equal(specJson.id, 'test-trisomy');
  assert.equal(specJson.layers.length, 5);
  assert.equal(specJson.styleProfile.preset, DEFAULT_STUDIO_CONFIG.style);
});
