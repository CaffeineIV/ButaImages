import zlib from 'node:zlib';
import type http from 'node:http';
import type express from 'express';

const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:text\/|application\/(?:javascript|x-javascript|json|xml|wasm|manifest\+json)|image\/svg\+xml)/i;

const MIN_COMPRESS_BYTES = 1024;

export function selectEncoding(acceptEncodingHeader: string | undefined): 'br' | 'gzip' | null {
  if (!acceptEncodingHeader) return null;
  const lower = acceptEncodingHeader.toLowerCase();
  if (/\bbr\b/.test(lower) && !/\bbr\s*;\s*q=0(?:\.0+)?\b/.test(lower)) {
    return 'br';
  }
  if (/\bgzip\b/.test(lower) && !/\bgzip\s*;\s*q=0(?:\.0+)?\b/.test(lower)) {
    return 'gzip';
  }
  return null;
}

export function isCompressibleContentType(contentType: string | number | string[] | undefined): boolean {
  if (!contentType) return false;
  const value = Array.isArray(contentType) ? contentType[0] : String(contentType);
  if (/text\/event-stream/i.test(value)) return false;
  return COMPRESSIBLE_CONTENT_TYPE_RE.test(value.trim());
}

/**
 * Lightweight zero-dependency Brotli / Gzip Express middleware compatible with both
 * Express `res.send`/`res.json` and Vite's raw `res.writeHead(200, headers)` + `res.end(buf)`.
 * Shrinks JS, JSON, CSS, HTML, and SVG transfers by ~75-85%.
 */
export function createCompressionMiddleware(): express.RequestHandler {
  return function compressionMiddleware(req, res, next) {
    if (req.method === 'HEAD') {
      next();
      return;
    }

    const encoding = selectEncoding(req.headers['accept-encoding']);
    if (!encoding) {
      next();
      return;
    }

    const origWriteHead = res.writeHead.bind(res);
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const origOn = res.on.bind(res);

    let stream: zlib.BrotliCompress | zlib.Gzip | null = null;
    let decided = false;
    let compressing = false;
    let ended = false;
    let deferredStatusCode: number | null = null;
    let deferredStatusMessage: string | undefined;
    let pendingChunks: Buffer[] = [];

    const appendVary = () => {
      if (res.headersSent) return;
      const existing = res.getHeader('Vary');
      if (!existing) {
        res.setHeader('Vary', 'Accept-Encoding');
      } else {
        const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
        if (!/accept-encoding/i.test(str)) {
          res.setHeader('Vary', `${str}, Accept-Encoding`);
        }
      }
    };

    const flushDeferredHead = () => {
      if (deferredStatusCode !== null && !res.headersSent) {
        if (deferredStatusMessage !== undefined) {
          origWriteHead(deferredStatusCode, deferredStatusMessage);
        } else {
          origWriteHead(deferredStatusCode);
        }
      }
      deferredStatusCode = null;
      deferredStatusMessage = undefined;
    };

    const shouldCompressNow = (totalBytesHint: number): boolean => {
      if (res.headersSent) return false;
      const code = deferredStatusCode ?? res.statusCode;
      if (code === 204 || code === 304 || (code >= 100 && code < 200)) return false;
      if (res.getHeader('Content-Encoding')) return false;
      const cc = res.getHeader('Cache-Control');
      if (cc && /no-transform/i.test(String(cc))) return false;
      const ct = res.getHeader('Content-Type');
      if (!isCompressibleContentType(ct)) return false;
      const cl = Number(res.getHeader('Content-Length') ?? 0);
      const effectiveLen = cl > 0 ? cl : totalBytesHint;
      if (effectiveLen > 0 && effectiveLen < MIN_COMPRESS_BYTES) return false;
      return true;
    };

    const startDecision = (isEnd: boolean) => {
      if (decided) return;
      const bufferedLen = pendingChunks.reduce((acc, buf) => acc + buf.length, 0);

      // Wait until we either hit threshold or end() is called
      if (!isEnd && bufferedLen < MIN_COMPRESS_BYTES) {
        return;
      }

      decided = true;
      appendVary();

      if (!shouldCompressNow(bufferedLen)) {
        compressing = false;
        flushDeferredHead();
        for (const buf of pendingChunks) {
          origWrite(buf);
        }
        pendingChunks = [];
        return;
      }

      compressing = true;
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', encoding);
      flushDeferredHead();

      stream =
        encoding === 'br'
          ? zlib.createBrotliCompress({
              params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
              },
            })
          : zlib.createGzip({ level: 6 });

      stream.on('data', (compressedChunk: Buffer) => {
        if (!origWrite(compressedChunk)) {
          stream?.pause();
        }
      });

      stream.on('end', () => {
        if (!ended) {
          ended = true;
          origEnd();
        }
      });

      stream.on('error', () => {
        if (!ended) {
          ended = true;
          origEnd();
        }
      });

      origOn('drain', () => {
        stream?.resume();
      });

      for (const buf of pendingChunks) {
        stream.write(buf);
      }
      pendingChunks = [];
    };

    const toBuffer = (chunk: unknown, enc?: BufferEncoding): Buffer | null => {
      if (chunk === undefined || chunk === null) return null;
      if (Buffer.isBuffer(chunk)) return chunk;
      if (typeof chunk === 'string') return Buffer.from(chunk, enc ?? 'utf8');
      if (chunk instanceof Uint8Array) return Buffer.from(chunk);
      return Buffer.from(String(chunk), 'utf8');
    };

    // Defer writeHead until we know whether the response body should be compressed
    res.writeHead = function patchedWriteHead(
      statusCode: number,
      statusMessageOrHeaders?: string | http.OutgoingHttpHeaders | http.OutgoingHttpHeader[],
      headersArg?: http.OutgoingHttpHeaders | http.OutgoingHttpHeader[],
    ): express.Response {
      if (decided || res.headersSent) {
        return origWriteHead(
          statusCode,
          statusMessageOrHeaders as never,
          headersArg as never,
        ) as unknown as express.Response;
      }

      deferredStatusCode = statusCode;
      res.statusCode = statusCode;

      let headers: http.OutgoingHttpHeaders | http.OutgoingHttpHeader[] | undefined;
      if (typeof statusMessageOrHeaders === 'string') {
        deferredStatusMessage = statusMessageOrHeaders;
        headers = headersArg;
      } else {
        headers = statusMessageOrHeaders;
      }

      if (headers) {
        if (Array.isArray(headers)) {
          for (let i = 0; i + 1 < headers.length; i += 2) {
            const name = String(headers[i]);
            const val = headers[i + 1];
            if (val !== undefined) {
              res.setHeader(name, val as string | number | readonly string[]);
            }
          }
        } else {
          for (const [k, v] of Object.entries(headers)) {
            if (v !== undefined) {
              res.setHeader(k, v);
            }
          }
        }
      }

      return res;
    } as typeof res.writeHead;

    res.write = function patchedWrite(
      chunk: unknown,
      encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
      cb?: (error: Error | null | undefined) => void,
    ): boolean {
      const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
      const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
      const buf = toBuffer(chunk, enc);
      if (!buf) {
        callback?.(null);
        return true;
      }

      if (!decided) {
        pendingChunks.push(buf);
        startDecision(false);
        callback?.(null);
        return true;
      }

      if (compressing && stream) {
        return stream.write(buf, callback as ((error?: Error | null) => void) | undefined);
      }
      return origWrite(buf, callback as ((error?: Error | null) => void) | undefined);
    } as typeof res.write;

    res.end = function patchedEnd(
      chunkOrCb?: unknown,
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): express.Response {
      let chunk: unknown = undefined;
      let enc: BufferEncoding | undefined = undefined;
      let callback: (() => void) | undefined = undefined;

      if (typeof chunkOrCb === 'function') {
        callback = chunkOrCb as () => void;
      } else {
        chunk = chunkOrCb;
        if (typeof encodingOrCb === 'function') {
          callback = encodingOrCb;
        } else {
          enc = encodingOrCb;
          callback = cb;
        }
      }

      const buf = toBuffer(chunk, enc);
      if (buf && !decided) {
        pendingChunks.push(buf);
      }

      if (!decided) {
        startDecision(true);
        if (compressing && stream) {
          if (callback) origOn('finish', callback);
          stream.end();
          return res;
        }
        ended = true;
        return origEnd(callback);
      }

      if (compressing && stream) {
        if (callback) origOn('finish', callback);
        if (buf) stream.write(buf);
        stream.end();
        return res;
      }

      ended = true;
      if (buf) {
        return origEnd(buf, callback);
      }
      return origEnd(callback);
    } as typeof res.end;

    next();
  };
}
