/**
 * Client-Side High-Res Sprite Sheet -> Pure-SVG Vector Baker
 *
 * Safely decodes large 2MB-30MB (up to 8K) 5×6 animation sheets using a memory-capped
 * working canvas, slices and vector-bakes all frames non-blockingly into compact Cubic
 * Bezier SVG geometry, and immediately releases all raw raster memory.
 */

import {
  bakeCelCellToVectorFrame,
  buildGridCellBoxes,
  DEFAULT_EYELESS_CAT_PALETTE,
  detectBorderedSheetGrid,
  type BakedAnimationClip,
  type BakedClipRole,
  type BakedVectorFrame,
} from '../engine/animationSetBaker';
import { computeScaledDimensions, decodeImageFile } from './imageUploadOptimizer';

export interface ClientBakeSheetOptions {
  name: string;
  role?: BakedClipRole;
  fps?: number;
  rows?: number;
  cols?: number;
  mirrorAll?: boolean;
  cellTraceWidth?: number;
  smoothness?: number;
  onProgress?: (completedFrames: number, totalFrames: number) => void;
}

const yieldFrame = () => new Promise<void>((resolve) => window.setTimeout(resolve, 0));

/**
 * Decodes an uploaded File (even multi-megabyte 8K JPEG/PNG/WebP), caps working canvas
 * memory safely, bakes all frames into pure SVG vector data without freezing the UI,
 * and releases raw raster buffers immediately.
 */
export async function bakeUploaded8kSheetFile(
  file: File,
  options: ClientBakeSheetOptions,
): Promise<BakedAnimationClip> {
  const decoded = await decodeImageFile(file);
  const workCanvas = document.createElement('canvas');
  const detectCanvas = document.createElement('canvas');
  const cellCanvas = document.createElement('canvas');

  try {
    const natW = decoded.width;
    const natH = decoded.height;
    const rows = options.rows ?? 5;
    const cols = options.cols ?? 6;
    const traceW = options.cellTraceWidth ?? 220;
    const smoothness = options.smoothness ?? 1.05;

    // Cap working sheet canvas to 2600px (still >2x oversampled for 6×220px cells)
    // so 8K/multi-MB uploads never exhaust browser canvas memory
    const workDim = computeScaledDimensions(natW, natH, 2600);
    workCanvas.width = workDim.width;
    workCanvas.height = workDim.height;
    const workCtx = workCanvas.getContext('2d');
    if (!workCtx) throw new Error('Canvas 2D context unavailable.');
    workCtx.drawImage(decoded.source, 0, 0, workDim.width, workDim.height);
    // Release decoded full-res ImageBitmap/img immediately once drawn onto capped workCanvas
    decoded.cleanup();

    // 1. Detect grid on a fast <=1360px preview canvas
    const detectDim = computeScaledDimensions(workDim.width, workDim.height, 1360);
    detectCanvas.width = detectDim.width;
    detectCanvas.height = detectDim.height;
    const detectCtx = detectCanvas.getContext('2d', { willReadFrequently: true });
    if (!detectCtx) throw new Error('Canvas 2D context unavailable.');
    detectCtx.drawImage(workCanvas, 0, 0, detectDim.width, detectDim.height);
    const detectRgba = detectCtx.getImageData(0, 0, detectDim.width, detectDim.height).data;
    const previewGrid = detectBorderedSheetGrid(
      detectRgba,
      detectDim.width,
      detectDim.height,
      rows,
      cols,
    );

    // Release detection buffer immediately
    detectCanvas.width = 0;
    detectCanvas.height = 0;

    // Map grid lines back to capped working canvas coordinates
    const sx = workDim.width / detectDim.width;
    const sy = workDim.height / detectDim.height;
    const fullGrid = {
      rows: previewGrid.rows,
      cols: previewGrid.cols,
      hLines: previewGrid.hLines.map((y) => Math.round(y * sy)),
      vLines: previewGrid.vLines.map((x) => Math.round(x * sx)),
    };

    const insetPx = Math.max(4, Math.round(Math.min(workDim.width, workDim.height) * 0.006));
    const cells = buildGridCellBoxes(fullGrid, insetPx);

    // 2. Crop & downscale each cell individually into a tiny 220px canvas, yielding periodically
    const cellCtx = cellCanvas.getContext('2d', { willReadFrequently: true });
    if (!cellCtx) throw new Error('Canvas 2D context unavailable.');

    const frames: BakedVectorFrame[] = [];
    for (let idx = 0; idx < cells.length; idx++) {
      const cell = cells[idx];
      const traceH = Math.max(24, Math.round((cell.height / Math.max(1, cell.width)) * traceW));
      cellCanvas.width = traceW;
      cellCanvas.height = traceH;
      cellCtx.clearRect(0, 0, traceW, traceH);
      cellCtx.drawImage(
        workCanvas,
        cell.x,
        cell.y,
        cell.width,
        cell.height,
        0,
        0,
        traceW,
        traceH,
      );
      const cellData = cellCtx.getImageData(0, 0, traceW, traceH).data;
      frames.push(
        bakeCelCellToVectorFrame(cellData, traceW, traceH, {
          frameNumber: idx + 1,
          mirrorX: Boolean(options.mirrorAll),
          viewWidth: 240,
          viewHeight: 150,
          smoothness,
          floorBaselineY: 136,
          referenceBaselineRatio: 0.84,
        }),
      );
      options.onProgress?.(idx + 1, cells.length);
      if ((idx + 1) % 3 === 0) {
        await yieldFrame();
      }
    }

    const cleanSlug =
      options.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'custom-set';

    return {
      id: `baked-${cleanSlug}-${Date.now()}`,
      setId: cleanSlug,
      name: options.name,
      role: options.role ?? 'standalone',
      subtitle: `${frames.length}-frame ${options.fps ?? 30}fps pure-SVG baked clip (source discarded)`,
      fps: options.fps ?? 30,
      viewBox: '0 0 240 150',
      viewWidth: 240,
      viewHeight: 150,
      canonicalFacing: 'right',
      moveSpeedPx: options.role === 'loop' ? 210 : 0,
      palette: { ...DEFAULT_EYELESS_CAT_PALETTE },
      sourceInfo: {
        originalWidth: natW,
        originalHeight: natH,
        originalBytes: file.size,
        gridRows: fullGrid.rows,
        gridCols: fullGrid.cols,
      },
      frames,
    };
  } finally {
    decoded.cleanup();
    workCanvas.width = 0;
    workCanvas.height = 0;
    detectCanvas.width = 0;
    detectCanvas.height = 0;
    cellCanvas.width = 0;
    cellCanvas.height = 0;
  }
}
