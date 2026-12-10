import type { MedicalScene } from '../types/medicalSvg';
import {
  compileLottieToMedicalScene,
  type LottieDocument,
} from '../engine/compileLottieToRig';
import {
  isSupportedRasterFile,
  optimizeReferenceImageFile,
} from './imageUploadOptimizer';

export type ParsedUploadedReference =
  | {
      kind: 'lottie-vector';
      name: string;
      compiledScene: MedicalScene;
      trackCount: number;
    }
  | {
      kind: 'lottie-raster';
      name: string;
      lottieJson: LottieDocument;
      previewUrl?: string;
    }
  | {
      kind: 'svg';
      name: string;
      svgMarkup: string;
      previewUrl: string;
    }
  | {
      kind: 'image';
      name: string;
      mimeType: string;
      data: string;
      previewUrl: string;
      originalBytes?: number;
      optimizedBytes?: number;
    }
  | {
      kind: 'error';
      message: string;
    };

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read file text.'));
    reader.readAsText(file);
  });
}

export async function parseUploadedReferenceFile(
  file: File,
  options?: {
    sourceInspiration?: string;
    icdReference?: string;
  },
): Promise<ParsedUploadedReference> {
  const lower = file.name.toLowerCase();

  // 1. Lottie JSON -> Pure-code compilation if vector, or queue for AI vector recreation if raster
  if (lower.endsWith('.json') || file.type === 'application/json') {
    try {
      const text = await readFileAsText(file);
      const parsedJson = JSON.parse(text) as LottieDocument;
      const cleanTitle =
        file.name
          .replace(/\.json$/i, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim() || 'Compiled Vector Animation';

      const compiled = compileLottieToMedicalScene(parsedJson, {
        id: `lottie-${Date.now()}`,
        title: cleanTitle,
        category: 'AI Generated',
        icdReference: options?.icdReference ?? 'Pure-Code Vector Compilation',
        sourceInspiration: options?.sourceInspiration ?? 'Lottie JSON → Pure SVG + CSS',
      });

      if (compiled.ok) {
        return {
          kind: 'lottie-vector',
          name: file.name,
          compiledScene: compiled.scene,
          trackCount: compiled.scene.rigged?.rig.animations.length ?? 0,
        };
      }

      if (compiled.result.isRasterOnly) {
        return {
          kind: 'lottie-raster',
          name: file.name,
          lottieJson: parsedJson,
          previewUrl: compiled.result.primaryRasterDataUrl,
        };
      }

      return {
        kind: 'error',
        message: compiled.result.error || 'Could not parse vector layers from this JSON.',
      };
    } catch {
      return {
        kind: 'error',
        message: 'Invalid JSON file. Upload a Lottie .json, .svg, or PNG/JPEG/WebP image.',
      };
    }
  }

  // 2. Raw SVG vector
  if (lower.endsWith('.svg') || file.type === 'image/svg+xml') {
    try {
      const text = await readFileAsText(file);
      if (!text.includes('<svg')) {
        return {
          kind: 'error',
          message: 'File does not contain valid <svg> markup.',
        };
      }
      return {
        kind: 'svg',
        name: file.name,
        svgMarkup: text,
        previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`,
      };
    } catch {
      return {
        kind: 'error',
        message: 'Could not read SVG file.',
      };
    }
  }

  // 3. Raster image (PNG / JPEG / WebP / GIF / BMP / AVIF) — auto-optimized on client so 2MB+ files never fail
  if (isSupportedRasterFile(file)) {
    try {
      const optimized = await optimizeReferenceImageFile(file);
      return {
        kind: 'image',
        name: optimized.name,
        mimeType: optimized.mimeType,
        data: optimized.data,
        previewUrl: optimized.previewUrl,
        originalBytes: optimized.originalBytes,
        optimizedBytes: optimized.optimizedBytes,
      };
    } catch (err) {
      return {
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not decode image file.',
      };
    }
  }

  return {
    kind: 'error',
    message: 'Unsupported file type. Upload a Lottie .json, .svg, or PNG/JPEG/WebP image.',
  };
}
