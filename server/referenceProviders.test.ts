import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHeuristicRigForScene,
  parseStorysetSearchHtml,
  sanitizeExternalSvg,
  validateAllowedReferenceUrl,
} from './referenceProviders';
import { parseSvgToScene } from '../src/engine/parseSvgToScene';

test('validateAllowedReferenceUrl enforces HTTPS and hostname allowlist', () => {
  const ok = validateAllowedReferenceUrl(
    'https://stories.freepiklabs.com/storage/4479/doctor-amico_Mesa-de-trabajo-1.svg',
  );
  assert.equal(ok.hostname, 'stories.freepiklabs.com');

  assert.throws(() => validateAllowedReferenceUrl('http://stories.freepiklabs.com/test.svg'));
  assert.throws(() => validateAllowedReferenceUrl('https://127.0.0.1/secret'));
  assert.throws(() => validateAllowedReferenceUrl('https://169.254.169.254/latest/meta-data/'));
  assert.throws(() => validateAllowedReferenceUrl('https://evil.example.com/payload.svg'));
  assert.throws(() =>
    validateAllowedReferenceUrl('https://user:pass@stories.freepiklabs.com/test.svg'),
  );
});

test('sanitizeExternalSvg strips dangerous active tags, foreignObject, and event handlers', () => {
  const dirty = `<svg viewBox="0 0 100 100"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><iframe src="https://evil.example"></iframe><object data="x"></object><embed src="x"/><rect onclick="evil()" fill="#BA68C8" width="10" height="10"/><a href="javascript:alert(1)"></a></svg>`;
  const clean = sanitizeExternalSvg(dirty);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /foreignObject/i);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.doesNotMatch(clean, /<object/i);
  assert.doesNotMatch(clean, /<embed/i);
  assert.doesNotMatch(clean, /onclick/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.match(clean, /<rect/);
});

test('parseStorysetSearchHtml extracts lightweight Storyset metadata cleanly', () => {
  const sample = `window.__NUXT__={vectors:[{id:2463,src:"https:\\u002F\\u002Fstories.freepiklabs.com\\u002Fstorage\\u002F4644\\u002F317-Person-with-a-cold_Artboard-1.svg",preview:"https:\\u002F\\u002Fstories.freepiklabs.com\\u002Fstorage\\u002F11479\\u002Fperson-with-a-cold-rafiki-2463.png",preview_no_bg:"https:\\u002F\\u002Fstories.freepiklabs.com\\u002Fstorage\\u002F22629\\u002Fperson-with-a-cold-rafiki-2463.png",url:"https:\\u002F\\u002Fstoryset.com\\u002Fillustration\\u002Fperson-with-a-cold\\u002Frafiki",slug:"person-with-a-cold\\u002Frafiki"}]}`;
  const items = parseStorysetSearchHtml(sample);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Person With A Cold');
  assert.equal(items[0].style, 'rafiki');
  assert.equal(items[0].provider, 'storyset');
  assert.match(items[0].svgUrl, /^https:\/\/stories\.freepiklabs\.com\//);
  assert.match(items[0].previewUrl, /\.png$/);
});

test('buildHeuristicRigForScene detects Storyset layers and accent color', () => {
  const svg = `<svg viewBox="0 0 500 500">
    <g id="freepik--background-simple--inject-1"><rect x="0" y="0" width="500" height="500" fill="#F5F5F5"/></g>
    <g id="freepik--Plant--inject-1"><path d="M50,400 L60,300" fill="#407BFF"/></g>
    <g id="freepik--Character--inject-1"><circle cx="250" cy="250" r="60" fill="#407BFF"/><rect x="230" y="300" width="40" height="80" fill="#407BFF"/></g>
    <g id="freepik--speech-bubble--inject-1"><circle cx="380" cy="120" r="30" fill="#407BFF"/></g>
  </svg>`;
  const parsed = parseSvgToScene(svg);
  assert.equal(parsed.valid, true);
  const rig = buildHeuristicRigForScene(parsed.scene!, 'Doctor Scene');
  assert.equal(rig.baseAccentColor, '#407BFF');
  assert.ok(rig.animations.length >= 3);
  assert.ok(rig.animations.some((a) => a.preset === 'breathe'));
  assert.ok(rig.animations.some((a) => a.preset === 'sway'));
  assert.ok(rig.animations.some((a) => a.preset === 'float'));
});
