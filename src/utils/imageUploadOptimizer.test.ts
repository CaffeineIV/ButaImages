import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  estimateBase64Bytes,
  isSupportedRasterFile,
  parseApiResponseJson,
} from './imageUploadOptimizer';

test('isSupportedRasterFile accepts standard MIME types, non-standard image/jpg, and extension-only files', () => {
  assert.equal(isSupportedRasterFile({ name: 'sheet.png', type: 'image/png' }), true);
  assert.equal(isSupportedRasterFile({ name: 'sheet.jpeg', type: 'image/jpeg' }), true);
  assert.equal(isSupportedRasterFile({ name: 'photo.jpg', type: 'image/jpg' }), true);
  assert.equal(isSupportedRasterFile({ name: 'walk-sheet.JPG', type: '' }), true);
  assert.equal(isSupportedRasterFile({ name: 'frames.webp', type: '' }), true);
  assert.equal(isSupportedRasterFile({ name: 'frames.avif', type: 'image/avif' }), true);
  assert.equal(isSupportedRasterFile({ name: 'notes.txt', type: 'text/plain' }), false);
  assert.equal(isSupportedRasterFile({ name: 'archive.zip', type: 'application/zip' }), false);
});

test('computeScaledDimensions caps oversized 4K/8K dimensions while preserving aspect ratio', () => {
  assert.deepEqual(computeScaledDimensions(1000, 600, 1536), {
    width: 1000,
    height: 600,
    wasScaled: false,
  });

  const scaled8k = computeScaledDimensions(8192, 5120, 2600);
  assert.equal(scaled8k.width, 2600);
  assert.equal(scaled8k.height, 1625);
  assert.equal(scaled8k.wasScaled, true);

  const portrait = computeScaledDimensions(2000, 4000, 1536);
  assert.equal(portrait.height, 1536);
  assert.equal(portrait.width, 768);
  assert.equal(portrait.wasScaled, true);
});

test('estimateBase64Bytes calculates accurate byte counts', () => {
  assert.equal(estimateBase64Bytes(''), 0);
  // "Hello" -> "SGVsbG8=" (5 bytes)
  assert.equal(estimateBase64Bytes('SGVsbG8='), 5);
  // "Hi" -> "SGk=" (2 bytes)
  assert.equal(estimateBase64Bytes('SGk='), 2);
});

test('parseApiResponseJson surfaces clean error messages for HTML 413 responses and valid JSON errors', async () => {
  const html413 = new Response('<html><body>413 Request Entity Too Large</body></html>', {
    status: 413,
    headers: { 'Content-Type': 'text/html' },
  });
  const res413 = await parseApiResponseJson(html413);
  assert.equal(res413.ok, false);
  assert.equal(res413.status, 413);
  assert.match(res413.errorMessage ?? '', /too large/i);

  const jsonErr = new Response(JSON.stringify({ error: 'Invalid input' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });
  const res400 = await parseApiResponseJson(jsonErr);
  assert.equal(res400.ok, false);
  assert.equal(res400.errorMessage, 'Invalid input');

  const jsonOk = new Response(JSON.stringify({ ok: true, count: 3 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const res200 = await parseApiResponseJson<{ ok: boolean; count: number }>(jsonOk);
  assert.equal(res200.ok, true);
  assert.equal(res200.data?.count, 3);
});
