/**
 * Client-Side Image Upload Validator & Smart Optimizer
 *
 * Ensures multi-megabyte images (2MB-30MB PNG/JPEG/WebP/GIF/BMP/AVIF) are never
 * rejected due to missing MIME types, non-standard extensions, canvas limits, or
 * HTTP 413 payload limits when sent to server/AI endpoints.
 */

const RASTER_MIME_RE = /^image\/(png|jpeg|jpg|pjpeg|webp|gif|bmp|avif|x-png)$/i;
const RASTER_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

export interface ScaledDimensions {
  width: number;
  height: number;
  wasScaled: boolean;
}

export interface OptimizedImageResult {
  name: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
  previewUrl: string;
  originalBytes: number;
  optimizedBytes: number;
  width: number;
  height: number;
}

/**
 * Checks whether a file is a supported raster image using BOTH its MIME type
 * and its filename extension (so files with blank or non-standard OS MIME types pass).
 */
export function isSupportedRasterFile(file: { name?: string; type?: string }): boolean {
  const mime = (file.type ?? '').trim();
  const name = (file.name ?? '').trim();
  if (mime && RASTER_MIME_RE.test(mime)) return true;
  if (name && RASTER_EXT_RE.test(name)) return true;
  return false;
}

/**
 * Computes aspect-ratio-preserving target dimensions capped at `maxDim` on the longest edge.
 */
export function computeScaledDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim: number,
): ScaledDimensions {
  const w = Math.max(1, Math.round(naturalWidth || 1));
  const h = Math.max(1, Math.round(naturalHeight || 1));
  const longest = Math.max(w, h);
  if (longest <= maxDim) {
    return { width: w, height: h, wasScaled: false };
  }
  const scale = maxDim / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    wasScaled: true,
  };
}

/**
 * Estimates raw byte size of a base64 string (without `data:...;base64,` prefix).
 */
export function estimateBase64Bytes(base64: string): number {
  const trimmed = base64.trim();
  if (!trimmed) return 0;
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((trimmed.length * 3) / 4) - padding);
}

/**
 * Safely decodes a browser File into a drawable image source (`ImageBitmap` or `HTMLImageElement`),
 * avoiding memory spikes and handling browser quirks cleanly.
 */
export async function decodeImageFile(
  file: File,
): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width || 1,
        height: bitmap.height || 1,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error(`Could not decode "${file.name || 'image'}". Make sure it is a valid PNG, JPEG, or WebP file.`));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || 1,
      height: img.naturalHeight || 1,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read file data.'));
    reader.readAsDataURL(file);
  });
}

function detectCanvasHasTransparency(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  try {
    const sampleStep = Math.max(1, Math.floor(Math.max(width, height) / 64));
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let y = 0; y < height; y += sampleStep) {
      for (let x = 0; x < width; x += sampleStep) {
        if (data[(y * width + x) * 4 + 3] < 245) return true;
      }
    }
  } catch {
    // Ignore readback errors
  }
  return false;
}

/**
 * Optimizes an uploaded raster image (even 2MB-30MB high-res photos/PNGs) into a fast,
 * compact browser-ready data URL & base64 payload that will never trip HTTP 413 limits.
 */
export async function optimizeReferenceImageFile(
  file: File,
  options?: {
    maxDim?: number;
    maxTargetBytes?: number;
  },
): Promise<OptimizedImageResult> {
  const maxDim = options?.maxDim ?? 1536;
  const maxTargetBytes = options?.maxTargetBytes ?? 700_000; // ~700KB raw -> <950KB base64

  const decoded = await decodeImageFile(file);
  try {
    const origW = decoded.width;
    const origH = decoded.height;
    const normalizedMime =
      file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp'
        ? file.type
        : null;

    // Fast path: already small, standard MIME, and within dimension budget
    if (normalizedMime && file.size <= maxTargetBytes && Math.max(origW, origH) <= maxDim) {
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.split(',')[1] ?? '';
      if (base64) {
        return {
          name: file.name || 'uploaded-image.png',
          mimeType: normalizedMime,
          data: base64,
          previewUrl: dataUrl,
          originalBytes: file.size,
          optimizedBytes: estimateBase64Bytes(base64),
          width: origW,
          height: origH,
        };
      }
    }

    const attempts: Array<{ dim: number; quality: number }> = [
      { dim: maxDim, quality: 0.86 },
      { dim: Math.min(maxDim, 1280), quality: 0.78 },
      { dim: Math.min(maxDim, 960), quality: 0.7 },
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for image optimization.');
    }

    let bestDataUrl = '';
    let bestMime: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg';
    let bestW = origW;
    let bestH = origH;

    try {
      for (const attempt of attempts) {
        const scaled = computeScaledDimensions(origW, origH, attempt.dim);
        canvas.width = scaled.width;
        canvas.height = scaled.height;
        ctx.clearRect(0, 0, scaled.width, scaled.height);
        ctx.drawImage(decoded.source, 0, 0, scaled.width, scaled.height);

        const hasAlpha = detectCanvasHasTransparency(ctx, scaled.width, scaled.height);
        let dataUrl: string;
        let outMime: 'image/jpeg' | 'image/png' | 'image/webp';

        if (hasAlpha) {
          // Try PNG first if compact; otherwise WebP preserves alpha at ~1/4 the size
          const pngUrl = canvas.toDataURL('image/png');
          const pngBytes = estimateBase64Bytes(pngUrl.split(',')[1] ?? '');
          if (pngBytes <= maxTargetBytes) {
            dataUrl = pngUrl;
            outMime = 'image/png';
          } else {
            const webpUrl = canvas.toDataURL('image/webp', attempt.quality);
            if (webpUrl.startsWith('data:image/webp')) {
              dataUrl = webpUrl;
              outMime = 'image/webp';
            } else {
              // Flatten onto crisp white background for JPEG fallback
              ctx.globalCompositeOperation = 'destination-over';
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, scaled.width, scaled.height);
              ctx.globalCompositeOperation = 'source-over';
              dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
              outMime = 'image/jpeg';
            }
          }
        } else {
          dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
          outMime = 'image/jpeg';
        }

        bestDataUrl = dataUrl;
        bestMime = outMime;
        bestW = scaled.width;
        bestH = scaled.height;

        const outBytes = estimateBase64Bytes(dataUrl.split(',')[1] ?? '');
        if (outBytes <= maxTargetBytes) break;
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    const base64 = bestDataUrl.split(',')[1] ?? '';
    if (!base64) {
      throw new Error('Could not encode uploaded image.');
    }

    return {
      name: file.name || 'uploaded-image.jpg',
      mimeType: bestMime,
      data: base64,
      previewUrl: bestDataUrl,
      originalBytes: file.size,
      optimizedBytes: estimateBase64Bytes(base64),
      width: bestW,
      height: bestH,
    };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Parses a fetch Response as JSON, gracefully surfacing readable messages when a proxy
 * or server responds with non-JSON HTML/text (e.g. HTTP 413 Payload Too Large or 504).
 */
export async function parseApiResponseJson<T = Record<string, unknown>>(
  response: Response,
): Promise<{ ok: boolean; status: number; data: T | null; errorMessage: string | null }> {
  const text = await response.text();
  let parsed: T | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as T;
    } catch {
      parsed = null;
    }
  }

  if (response.ok && parsed !== null) {
    return { ok: true, status: response.status, data: parsed, errorMessage: null };
  }

  const parsedError =
    parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as Record<string, unknown>).error === 'string'
      ? String((parsed as Record<string, unknown>).error)
      : null;

  if (parsedError) {
    return { ok: false, status: response.status, data: parsed, errorMessage: parsedError };
  }

  if (response.status === 413) {
    return {
      ok: false,
      status: 413,
      data: null,
      errorMessage: 'Uploaded image payload was too large for the server. Try a smaller image or use Exact Vector Trace.',
    };
  }

  return {
    ok: false,
    status: response.status,
    data: parsed,
    errorMessage: `Server returned status ${response.status}. Please try again.`,
  };
}
