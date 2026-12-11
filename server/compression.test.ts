import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import express from 'express';
import {
  createCompressionMiddleware,
  isCompressibleContentType,
  selectEncoding,
} from './compression';

test('selectEncoding prefers brotli over gzip and respects q=0', () => {
  assert.equal(selectEncoding('gzip, deflate, br'), 'br');
  assert.equal(selectEncoding('gzip, deflate'), 'gzip');
  assert.equal(selectEncoding('br;q=0, gzip'), 'gzip');
  assert.equal(selectEncoding('identity'), null);
  assert.equal(selectEncoding(undefined), null);
});

test('isCompressibleContentType classifies text, js, json, svg vs images/sse', () => {
  assert.equal(isCompressibleContentType('application/javascript; charset=utf-8'), true);
  assert.equal(isCompressibleContentType('application/json'), true);
  assert.equal(isCompressibleContentType('image/svg+xml; charset=utf-8'), true);
  assert.equal(isCompressibleContentType('text/html; charset=utf-8'), true);
  assert.equal(isCompressibleContentType('text/event-stream'), false);
  assert.equal(isCompressibleContentType('image/png'), false);
});

test('compression middleware compresses large JSON payloads with brotli and gzip and leaves tiny payloads raw', async () => {
  const app = express();
  app.use(createCompressionMiddleware());
  const bigPayload = JSON.stringify({ data: 'medvector-svg-path '.repeat(400) });
  app.get('/big', (_req, res) => {
    res.type('application/json').send(bigPayload);
  });
  app.get('/tiny', (_req, res) => {
    res.type('application/json').send('{"ok":true}');
  });
  const viteJsPayload = `export const data = ${JSON.stringify('module-code '.repeat(350))};\n`;
  app.get('/vite-like.js', (_req, res) => {
    const buf = Buffer.from(viteJsPayload, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Content-Length': String(buf.length),
    });
    res.end(buf);
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;

  const fetchRaw = (urlPath: string, acceptEncoding: string) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      const req = http.get(
        { host: '127.0.0.1', port, path: urlPath, headers: { 'Accept-Encoding': acceptEncoding } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () =>
            resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }),
          );
        },
      );
      req.on('error', reject);
    });

  try {
    const brRes = await fetchRaw('/big', 'gzip, br');
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    assert.ok(brRes.body.length < bigPayload.length / 4);
    assert.equal(zlib.brotliDecompressSync(brRes.body).toString('utf8'), bigPayload);

    const viteRes = await fetchRaw('/vite-like.js', 'gzip, br');
    assert.equal(viteRes.status, 200);
    assert.equal(viteRes.headers['content-encoding'], 'br');
    assert.equal(zlib.brotliDecompressSync(viteRes.body).toString('utf8'), viteJsPayload);

    const gzRes = await fetchRaw('/big', 'gzip');
    assert.equal(gzRes.status, 200);
    assert.equal(gzRes.headers['content-encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(gzRes.body).toString('utf8'), bigPayload);

    const tinyRes = await fetchRaw('/tiny', 'gzip, br');
    assert.equal(tinyRes.status, 200);
    assert.equal(tinyRes.headers['content-encoding'], undefined);
    assert.equal(tinyRes.body.toString('utf8'), '{"ok":true}');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
