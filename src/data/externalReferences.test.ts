import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlatformSearchUrl,
  EXTERNAL_REFERENCE_PLATFORMS,
  filterExternalPlatforms,
  GENERATION_STYLE_PRESETS,
} from './externalReferences';
import { REFERENCE_PACK_CATALOG } from './references/catalog';

test('EXTERNAL_REFERENCE_PLATFORMS includes all 8 requested reference websites', () => {
  const ids = EXTERNAL_REFERENCE_PLATFORMS.map((p) => p.id);
  for (const required of [
    'lottiefiles',
    'storyset',
    'iconscout',
    'creattie',
    'lottielab',
    'useanimations',
    'finsweet-lottieflow',
    'biorender',
  ]) {
    assert.ok(ids.includes(required), `Missing platform: ${required}`);
  }
  assert.equal(EXTERNAL_REFERENCE_PLATFORMS.length, 8);
});

test('buildPlatformSearchUrl builds safe HTTPS search URLs for dynamic platforms', () => {
  const lottie = EXTERNAL_REFERENCE_PLATFORMS.find((p) => p.id === 'lottiefiles')!;
  const storyset = EXTERNAL_REFERENCE_PLATFORMS.find((p) => p.id === 'storyset')!;
  const iconscout = EXTERNAL_REFERENCE_PLATFORMS.find((p) => p.id === 'iconscout')!;
  const creattie = EXTERNAL_REFERENCE_PLATFORMS.find((p) => p.id === 'creattie')!;
  const biorender = EXTERNAL_REFERENCE_PLATFORMS.find((p) => p.id === 'biorender')!;

  assert.equal(
    buildPlatformSearchUrl(lottie, 'sick doctor'),
    'https://lottiefiles.com/free-animations/sick-doctor',
  );
  assert.equal(
    buildPlatformSearchUrl(storyset, 'heart rate'),
    'https://storyset.com/search?q=heart%20rate',
  );
  assert.equal(
    buildPlatformSearchUrl(iconscout, 'medical care'),
    'https://iconscout.com/all-assets/medical-care',
  );
  assert.equal(
    buildPlatformSearchUrl(creattie, 'heart'),
    'https://creattie.com/all-items/heart?type=all&orderBy=order&page=1',
  );
  assert.equal(buildPlatformSearchUrl(biorender, 'cell'), 'https://www.biorender.com/');
});

test('filterExternalPlatforms filters accurately by category', () => {
  assert.equal(filterExternalPlatforms(EXTERNAL_REFERENCE_PLATFORMS, 'all').length, 8);
  assert.equal(filterExternalPlatforms(EXTERNAL_REFERENCE_PLATFORMS, 'characters').length, 5);
  assert.equal(filterExternalPlatforms(EXTERNAL_REFERENCE_PLATFORMS, 'icons').length, 2);
  assert.equal(filterExternalPlatforms(EXTERNAL_REFERENCE_PLATFORMS, 'scientific').length, 1);
  assert.ok(GENERATION_STYLE_PRESETS.some((s) => s.id === 'lottie-25d'));
});

test('all 7 JSON gallery scenes map to valid Gallery categories', () => {
  const validCategories = new Set(['Patient Care', 'Pathogens & Lab', 'Stickers & UI']);
  assert.equal(REFERENCE_PACK_CATALOG.length, 7);
  for (const entry of REFERENCE_PACK_CATALOG) {
    assert.ok(
      validCategories.has(entry.category),
      `Unexpected category "${entry.category}" on ${entry.id}`,
    );
  }
});
