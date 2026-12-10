/**
 * Browser Canvas Adapter for Algorithmic Vector Tracing
 *
 * Loads any local asset URL, data URL, or uploaded image onto an offscreen canvas,
 * extracts RGBA pixels, and runs the pure TypeScript vector tracer.
 */

import {
  traceRgbaToVector,
  type TraceOptions,
  type TracedVectorFrame,
} from '../engine/vectorTracer';

export interface LoadedRasterImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

/**
 * Loads an image from a URL or data URL onto an offscreen canvas (capped at maxDim
 * to keep tracing fast and memory-safe even on large multi-megabyte photos).
 */
export function loadRasterFromUrl(url: string, maxDim = 1200): Promise<LoadedRasterImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('Could not initialize 2D canvas context.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      canvas.width = 0;
      canvas.height = 0;
      resolve({ width, height, rgba: imageData.data });
    };
    img.onerror = () => reject(new Error(`Could not load image from ${url}`));
    img.src = url;
  });
}

/**
 * Traces a single raster image (URL or data URL) directly into a crisp multi-layer
 * Cubic Bezier SVG frame (used by ReferencesView "Exact Vector Trace" mode).
 */
export async function traceSingleImageUrl(
  url: string,
  options: TraceOptions = {},
): Promise<TracedVectorFrame> {
  const loaded = await loadRasterFromUrl(url, 420);
  return traceRgbaToVector(loaded.rgba, loaded.width, loaded.height, {
    colorCount: options.colorCount ?? 4,
    smoothness: options.smoothness ?? 0.9,
    bgTolerance: options.bgTolerance ?? 26,
    minSpeckleArea: options.minSpeckleArea ?? 8,
    stripGroundShadow: options.stripGroundShadow ?? false,
    padding: 8,
  });
}
