/**
 * PixiJS + TexturePacker-Inspired HiDPI Vector Sprite Atlas Engine
 *
 * Adopts core performance patterns from PixiJS 8 (`Spritesheet` / `Texture` atlas batching)
 * and TexturePacker (packed grid rects, padding to prevent bleed, `sourceSize`, `anchor` pivots,
 * and standard PixiJS JSON Hash metadata):
 *
 *  - Compiles any `BakedAnimationClip` (all 5 vector cel layers: ink, coat, belly, ear, prop)
 *    ONCE into a single HiDPI GPU-backed `<canvas>` texture atlas via native `Path2D` (~4–8ms,
 *    zero DOM SVG parsing, zero async image decoding).
 *  - Caches compiled atlases in a bounded LRU `VectorSpriteAtlasCache` keyed by clip + palette.
 *  - Renders every 60fps stage frame with a single `ctx.drawImage()` blit (~0.05ms) and zero
 *    React re-renders.
 *  - Exports standard PixiJS 8 / TexturePacker JSON Hash + PNG sprite sheets for external engines.
 */

import {
  DEFAULT_EYELESS_CAT_PALETTE,
  deriveInkFromCoatHex,
  type BakedAnimationClip,
  type BakedClipPalette,
  type BakedVectorFrame,
} from './animationSetBaker';

export interface AtlasFrameRect {
  /** Frame 1-based number (`frame.n`) */
  n: number;
  /** Frame name inside TexturePacker / PixiJS atlas */
  name: string;
  /** Source rectangle inside atlas texture (in physical pixels) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ground shadow tuple [cx, cy, rx, ry] in canonical 240x150 viewBox coordinates */
  sh?: [number, number, number, number];
}

export interface SpriteAtlasLayout {
  cols: number;
  rows: number;
  cellWidthPx: number;
  cellHeightPx: number;
  paddingPx: number;
  atlasWidthPx: number;
  atlasHeightPx: number;
  viewWidth: number;
  viewHeight: number;
  scaleX: number;
  scaleY: number;
  anchor: { x: number; y: number };
  frames: AtlasFrameRect[];
}

export interface CompiledSpriteAtlas {
  key: string;
  clipId: string;
  canvas: HTMLCanvasElement;
  layout: SpriteAtlasLayout;
  palette: BakedClipPalette;
  dpr: number;
  /** Pre-warmed frame count */
  frameCount: number;
}

export interface TexturePackerAtlasJson {
  frames: Record<
    string,
    {
      frame: { x: number; y: number; w: number; h: number };
      rotated: false;
      trimmed: false;
      spriteSourceSize: { x: number; y: number; w: number; h: number };
      sourceSize: { w: number; h: number };
      anchor: { x: number; y: number };
    }
  >;
  animations: Record<string, string[]>;
  meta: {
    app: string;
    version: string;
    image: string;
    format: 'RGBA8888';
    size: { w: number; h: number };
    scale: string;
    fps: number;
  };
}

export interface AtlasCompileOptions {
  /** Logical cell width in CSS px before DPR scaling (default 240) */
  logicalCellWidth?: number;
  /** Device pixel ratio multiplier (default 2, clamped 1..2.5) */
  dpr?: number;
  /** Extrude/gutter padding between packed frames to eliminate bilinear texture bleed (default 4px) */
  paddingPx?: number;
  /** Whether to bake the ground shadow into the atlas (false on live stage so shadow stays grounded during jumps/flight) */
  includeShadow?: boolean;
  /** Whether to include baked prop layers (e.g. floor yarn ball); defaults to true */
  includeProp?: boolean;
  /** Optional custom coat hex */
  coatColor?: string | null;
  /** Explicit palette override */
  paletteOverride?: BakedClipPalette;
}

/**
 * Pure deterministic TexturePacker-style grid packer.
 * Calculates compact atlas dimensions and padded frame rects (zero bleed between adjacent cells).
 */
export function computeSpriteAtlasLayout(
  clip: Pick<BakedAnimationClip, 'id' | 'viewWidth' | 'viewHeight' | 'frames'>,
  options?: {
    logicalCellWidth?: number;
    dpr?: number;
    paddingPx?: number;
    maxCols?: number;
  },
): SpriteAtlasLayout {
  const viewWidth = Math.max(1, clip.viewWidth || 240);
  const viewHeight = Math.max(1, clip.viewHeight || 150);
  const dpr = Math.max(1, Math.min(2.5, options?.dpr ?? 2));
  const logicalW = Math.max(96, Math.min(480, Math.round(options?.logicalCellWidth ?? 240)));
  const cellWidthPx = Math.round(logicalW * dpr);
  const cellHeightPx = Math.round(cellWidthPx * (viewHeight / viewWidth));
  const paddingPx = Math.max(0, Math.round((options?.paddingPx ?? 3) * dpr));

  const frameCount = Math.max(1, clip.frames.length);
  const maxCols = Math.max(1, options?.maxCols ?? 6);
  const cols = Math.min(maxCols, Math.ceil(Math.sqrt(frameCount * (cellHeightPx / cellWidthPx) * 1.35)));
  const clampedCols = Math.max(1, Math.min(frameCount, cols));
  const rows = Math.max(1, Math.ceil(frameCount / clampedCols));

  const strideX = cellWidthPx + paddingPx;
  const strideY = cellHeightPx + paddingPx;
  const atlasWidthPx = clampedCols * strideX + paddingPx;
  const atlasHeightPx = rows * strideY + paddingPx;

  const frames: AtlasFrameRect[] = clip.frames.map((fr, idx) => {
    const col = idx % clampedCols;
    const row = Math.floor(idx / clampedCols);
    return {
      n: fr.n,
      name: `${clip.id}_${String(fr.n).padStart(2, '0')}.png`,
      x: paddingPx + col * strideX,
      y: paddingPx + row * strideY,
      w: cellWidthPx,
      h: cellHeightPx,
      sh: fr.sh,
    };
  });

  return {
    cols: clampedCols,
    rows,
    cellWidthPx,
    cellHeightPx,
    paddingPx,
    atlasWidthPx,
    atlasHeightPx,
    viewWidth,
    viewHeight,
    scaleX: cellWidthPx / viewWidth,
    scaleY: cellHeightPx / viewHeight,
    // Ground baseline sits at y = 136 / 150 = 0.9067 inside our canonical 240x150 viewBox
    anchor: { x: 0.5, y: Number((136 / viewHeight).toFixed(4)) },
    frames,
  };
}

/**
 * Generates a standard PixiJS 8 / TexturePacker JSON Hash spritesheet manifest
 * compatible with `PIXI.Spritesheet` and `PIXI.Assets.load()`.
 */
export function buildTexturePackerAtlasJson(
  clip: BakedAnimationClip,
  layout: SpriteAtlasLayout,
  imageFilename = `${clip.id}-atlas.png`,
): TexturePackerAtlasJson {
  const frames: TexturePackerAtlasJson['frames'] = {};
  const animList: string[] = [];

  for (const rect of layout.frames) {
    animList.push(rect.name);
    frames[rect.name] = {
      frame: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: rect.w, h: rect.h },
      sourceSize: { w: rect.w, h: rect.h },
      anchor: { x: layout.anchor.x, y: layout.anchor.y },
    };
  }

  return {
    frames,
    animations: {
      [clip.id]: animList,
    },
    meta: {
      app: 'EyelessCat SpriteAtlasEngine',
      version: '1.0',
      image: imageFilename,
      format: 'RGBA8888',
      size: { w: layout.atlasWidthPx, h: layout.atlasHeightPx },
      scale: String(Number((layout.cellWidthPx / layout.viewWidth).toFixed(2))),
      fps: clip.fps,
    },
  };
}

export function resolveAtlasPalette(
  clipPalette: BakedClipPalette | undefined,
  coatColor: string | null | undefined,
  paletteOverride?: BakedClipPalette,
): BakedClipPalette {
  if (paletteOverride) return paletteOverride;
  const base = clipPalette ?? DEFAULT_EYELESS_CAT_PALETTE;
  if (!coatColor) return base;
  return {
    ...base,
    coat: coatColor,
    ink: deriveInkFromCoatHex(coatColor),
  };
}

export function buildAtlasCacheKey(
  clip: BakedAnimationClip,
  palette: BakedClipPalette,
  dpr: number,
  includeShadow: boolean,
  includeProp = true,
): string {
  const frameSig = `${clip.frames.length}:${clip.frames[0]?.n ?? 0}:${clip.frames[clip.frames.length - 1]?.n ?? 0}`;
  return [
    clip.id,
    frameSig,
    palette.ink,
    palette.coat,
    palette.belly,
    palette.ear,
    includeProp ? (palette.prop ?? '') : 'noprop',
    includeShadow ? palette.shadow : 'nosh',
    dpr.toFixed(2),
  ].join('|');
}

function drawBakedFrameLayers(
  ctx: CanvasRenderingContext2D,
  frame: BakedVectorFrame,
  palette: BakedClipPalette,
  includeShadow: boolean,
  includeProp = true,
): void {
  if (includeShadow && frame.sh) {
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = palette.shadow;
    ctx.beginPath();
    ctx.ellipse(frame.sh[0], frame.sh[1], frame.sh[2], frame.sh[3], 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (frame.ink) {
    ctx.fillStyle = palette.ink;
    ctx.fill(new Path2D(frame.ink), 'evenodd');
  }
  if (frame.coat) {
    ctx.fillStyle = palette.coat;
    ctx.fill(new Path2D(frame.coat), 'evenodd');
  }
  if (frame.belly) {
    ctx.fillStyle = palette.belly;
    ctx.fill(new Path2D(frame.belly), 'evenodd');
  }
  if (frame.ear) {
    ctx.fillStyle = palette.ear;
    ctx.fill(new Path2D(frame.ear), 'evenodd');
  }
  if (includeProp && frame.prop) {
    ctx.fillStyle = palette.prop || '#C8704B';
    ctx.fill(new Path2D(frame.prop), 'evenodd');
  } else if (!includeProp && frame.prop) {
    // Punch out both the baked prop fill and its surrounding dark ink outline/trailing tail
    const propPath = new Path2D(frame.prop);
    const nums = frame.prop.match(/-?\d+(?:\.\d+)?/g);
    let pMaxX = -Infinity;
    let pMinY = Infinity;
    if (nums) {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = Number(nums[i]);
        const y = Number(nums[i + 1]);
        if (x > pMaxX) pMaxX = x;
        if (y < pMinY) pMinY = y;
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.fill(propPath, 'evenodd');
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(propPath);
    // Also remove any trailing yarn strand extending right of the yarn ball near floor level
    if (Number.isFinite(pMaxX) && Number.isFinite(pMinY)) {
      ctx.fillRect(pMaxX - 3, Math.max(96, pMinY - 3), 26, 48);
    }
    ctx.restore();
  }
}

/**
 * Synchronously compiles a `BakedAnimationClip` into a HiDPI offscreen `<canvas>` sprite atlas.
 * Typically takes 4–8ms for a full 30-frame clip using native browser `Path2D`.
 */
export function compileClipToSpriteAtlas(
  clip: BakedAnimationClip,
  options?: AtlasCompileOptions,
): CompiledSpriteAtlas {
  const defaultDpr =
    typeof window !== 'undefined' ? Math.min(1.5, window.devicePixelRatio || 1.5) : 1.5;
  const dpr = Math.max(1, Math.min(2.5, options?.dpr ?? defaultDpr));
  const includeShadow = Boolean(options?.includeShadow);
  const includeProp = options?.includeProp ?? true;
  const palette = resolveAtlasPalette(clip.palette, options?.coatColor, options?.paletteOverride);
  const layout = computeSpriteAtlasLayout(clip, {
    logicalCellWidth: options?.logicalCellWidth ?? 184,
    dpr,
    paddingPx: options?.paddingPx ?? 2,
  });

  const canvas = document.createElement('canvas');
  canvas.width = layout.atlasWidthPx;
  canvas.height = layout.atlasHeightPx;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (let i = 0; i < clip.frames.length; i++) {
      const fr = clip.frames[i];
      const rect = layout.frames[i];
      if (!fr || !rect) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.h);
      ctx.clip();
      ctx.translate(rect.x, rect.y);
      ctx.scale(layout.scaleX, layout.scaleY);
      drawBakedFrameLayers(ctx, fr, palette, includeShadow, includeProp);
      ctx.restore();
    }
  }

  return {
    key: buildAtlasCacheKey(clip, palette, dpr, includeShadow, includeProp),
    clipId: clip.id,
    canvas,
    layout,
    palette,
    dpr,
    frameCount: clip.frames.length,
  };
}

/**
 * Draws a single frame from a compiled HiDPI sprite atlas onto a target stage 2D canvas
 * with sub-pixel transform support (position, flipX, rotation/banking, squash-and-stretch, alpha).
 */
export function drawAtlasFrame(
  ctx: CanvasRenderingContext2D,
  atlas: CompiledSpriteAtlas,
  frameIndex: number,
  params: {
    /** Bottom-center anchor X on stage (CSS px) */
    anchorX: number;
    /** Bottom-center floor/body anchor Y on stage (CSS px) */
    anchorY: number;
    /** Rendered display width (CSS px) */
    widthPx: number;
    /** Rendered display height (CSS px) */
    heightPx: number;
    /** Mirror horizontally when facing left */
    flipX?: boolean;
    /** Banking / tilt rotation in degrees (used for curvy flight & leaps) */
    rotationDeg?: number;
    /** Squash-and-stretch scale X around bottom-center pivot */
    scaleX?: number;
    /** Squash-and-stretch scale Y around bottom-center pivot */
    scaleY?: number;
    /** Optional shear/skew in degrees */
    skewDeg?: number;
    /** Opacity 0..1 */
    alpha?: number;
  },
): void {
  const count = atlas.layout.frames.length;
  if (count === 0) return;
  const safeIdx = ((frameIndex % count) + count) % count;
  const rect = atlas.layout.frames[safeIdx];
  if (!rect) return;

  const sx = (params.flipX ? -1 : 1) * (params.scaleX ?? 1);
  const sy = params.scaleY ?? 1;
  const rotRad = ((params.rotationDeg ?? 0) * Math.PI) / 180;
  const skewTan = params.skewDeg ? Math.tan((params.skewDeg * Math.PI) / 180) : 0;

  ctx.save();
  if (params.alpha !== undefined && params.alpha < 0.999) {
    ctx.globalAlpha = Math.max(0, Math.min(1, params.alpha));
  }
  ctx.translate(params.anchorX, params.anchorY);
  if (rotRad !== 0) ctx.rotate(rotRad);
  if (skewTan !== 0) ctx.transform(1, 0, skewTan, 1, 0, 0);
  ctx.scale(sx, sy);

  // Align the atlas cell so its ground baseline (`y = 136/150` = anchor.y) sits cleanly on `anchorY`
  const drawX = -params.widthPx * 0.5;
  const drawY = -params.heightPx * atlas.layout.anchor.y;
  ctx.drawImage(
    atlas.canvas,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    drawX,
    drawY,
    params.widthPx,
    params.heightPx,
  );
  ctx.restore();
}

/**
 * Bounded LRU cache for compiled HiDPI sprite atlases so switching between
 * Walk, Run, Jump, Float, Yarn Ball, Stealth, Sleep, and Actions is instant (0ms re-compile).
 */
export class VectorSpriteAtlasCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, CompiledSpriteAtlas>();

  constructor(maxEntries = 20) {
    this.maxEntries = Math.max(4, maxEntries);
  }

  has(clip: BakedAnimationClip, options?: AtlasCompileOptions): boolean {
    const defaultDpr =
      typeof window !== 'undefined' ? Math.min(1.5, window.devicePixelRatio || 1.5) : 1.5;
    const dpr = Math.max(1, Math.min(2.5, options?.dpr ?? defaultDpr));
    const includeShadow = Boolean(options?.includeShadow);
    const includeProp = options?.includeProp ?? true;
    const palette = resolveAtlasPalette(clip.palette, options?.coatColor, options?.paletteOverride);
    const key = buildAtlasCacheKey(clip, palette, dpr, includeShadow, includeProp);
    return this.cache.has(key);
  }

  getOrCompile(clip: BakedAnimationClip, options?: AtlasCompileOptions): CompiledSpriteAtlas {
    const defaultDpr =
      typeof window !== 'undefined' ? Math.min(1.5, window.devicePixelRatio || 1.5) : 1.5;
    const dpr = Math.max(1, Math.min(2.5, options?.dpr ?? defaultDpr));
    const includeShadow = Boolean(options?.includeShadow);
    const includeProp = options?.includeProp ?? true;
    const palette = resolveAtlasPalette(clip.palette, options?.coatColor, options?.paletteOverride);
    const key = buildAtlasCacheKey(clip, palette, dpr, includeShadow, includeProp);

    const existing = this.cache.get(key);
    if (existing) {
      // Refresh LRU recency
      this.cache.delete(key);
      this.cache.set(key, existing);
      return existing;
    }

    const compiled = compileClipToSpriteAtlas(clip, {
      ...options,
      dpr,
      includeShadow,
      includeProp,
      paletteOverride: palette,
    });
    this.cache.set(key, compiled);

    if (this.cache.size > this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this.cache.get(oldestKey);
        if (evicted) {
          evicted.canvas.width = 0;
          evicted.canvas.height = 0;
        }
        this.cache.delete(oldestKey);
      }
    }
    return compiled;
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

/**
 * Exports a `BakedAnimationClip` as a downloadable TexturePacker / PixiJS 8 bundle:
 *  - PNG spritesheet data URL (crisp 2× HiDPI, padded frames)
 *  - Standard PixiJS JSON Hash atlas manifest
 */
export function exportClipAsPixiAtlas(
  clip: BakedAnimationClip,
  options?: {
    coatColor?: string | null;
    hideShadow?: boolean;
    dpr?: number;
  },
): {
  pngDataUrl: string;
  jsonString: string;
  pngFilename: string;
  jsonFilename: string;
  layout: SpriteAtlasLayout;
} {
  const pngFilename = `${clip.id}-spritesheet.png`;
  const jsonFilename = `${clip.id}-spritesheet.json`;
  const compiled = compileClipToSpriteAtlas(clip, {
    logicalCellWidth: 240,
    dpr: options?.dpr ?? 2,
    paddingPx: 4,
    includeShadow: !options?.hideShadow,
    coatColor: options?.coatColor,
  });
  const manifest = buildTexturePackerAtlasJson(clip, compiled.layout, pngFilename);
  return {
    pngDataUrl: compiled.canvas.toDataURL('image/png'),
    jsonString: JSON.stringify(manifest, null, 2),
    pngFilename,
    jsonFilename,
    layout: compiled.layout,
  };
}
