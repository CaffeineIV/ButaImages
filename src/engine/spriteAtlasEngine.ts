/**
 * PixiJS + TexturePacker-Inspired Multi-Page HiDPI Vector Sprite Atlas Engine
 *
 * Adopts core performance patterns from PixiJS 8 (`Spritesheet` / `Texture` atlas batching)
 * and TexturePacker (packed grid rects, padding to prevent bleed, `sourceSize`, `anchor` pivots,
 * and standard PixiJS JSON Hash metadata):
 *
 *  - Compiles any `BakedAnimationClip` (all 6 vector cel layers: ink, coat, shade, belly, ear, prop)
 *    ONCE into bounded multi-page HiDPI `<canvas>` textures (`<= 2048x2048` per page so 60fps clips
 *    never hit GPU/SwiftShader texture limits or render blank in headless capture).
 *  - Includes a direct `Path2D` fallback if any atlas page canvas is evicted or zero-sized.
 *  - Caches compiled atlases in a bounded LRU `VectorSpriteAtlasCache` keyed by clip + frame
 *    signature + full palette (including rim-locked `shade`).
 */

import {
  DEFAULT_EYELESS_CAT_PALETTE,
  deriveInkFromCoatHex,
  deriveShadeFromCoatHex,
  type BakedAnimationClip,
  type BakedClipPalette,
  type BakedVectorFrame,
} from './animationSetBaker';

export const MAX_ATLAS_PAGE_DIM_PX = 2048;

export interface AtlasFrameRect {
  /** Frame 1-based number (`frame.n`) */
  n: number;
  /** Frame name inside TexturePacker / PixiJS atlas */
  name: string;
  /** 0-based page index inside `CompiledSpriteAtlas.pages` */
  pageIndex: number;
  /** Source rectangle inside its page texture (in physical pixels) */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ground shadow tuple [cx, cy, rx, ry] in canonical 240x150 viewBox coordinates */
  sh?: [number, number, number, number];
}

export interface SpriteAtlasPageSpec {
  pageIndex: number;
  widthPx: number;
  heightPx: number;
  rows: number;
}

export interface SpriteAtlasLayout {
  cols: number;
  rows: number;
  rowsPerPage: number;
  pageCount: number;
  maxPageDimPx: number;
  pages: SpriteAtlasPageSpec[];
  cellWidthPx: number;
  cellHeightPx: number;
  paddingPx: number;
  /** Page 0 width (kept for compatibility with single-page consumers) */
  atlasWidthPx: number;
  /** Page 0 height (kept for compatibility with single-page consumers) */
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
  /** Page 0 canvas (backwards-compatible alias for `pages[0]`) */
  canvas: HTMLCanvasElement;
  /** Bounded multi-page canvases, each guaranteed <= maxPageDimPx on both axes */
  pages: HTMLCanvasElement[];
  layout: SpriteAtlasLayout;
  palette: BakedClipPalette;
  dpr: number;
  /** Pre-warmed frame count */
  frameCount: number;
  /** Original frames retained for zero-blank direct Path2D fallback */
  frames: readonly BakedVectorFrame[];
  includeShadow: boolean;
  includeProp: boolean;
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
  /** Logical cell width in CSS px before DPR scaling (default 184) */
  logicalCellWidth?: number;
  /** Device pixel ratio multiplier (default 1.5, clamped 1..2.5) */
  dpr?: number;
  /** Extrude/gutter padding between packed frames to eliminate bilinear texture bleed (default 2px) */
  paddingPx?: number;
  /** Maximum width/height per atlas canvas page (default 2048px) */
  maxPageDimPx?: number;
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
 * Pure deterministic TexturePacker-style multi-page grid packer.
 * Keeps every canvas page strictly <= `maxPageDimPx` (default 2048px) so 60–96 frame 60fps
 * animations never hit WebGL/2D texture ceilings or blank out in headless software rendering.
 */
export function computeSpriteAtlasLayout(
  clip: Pick<BakedAnimationClip, 'id' | 'viewWidth' | 'viewHeight' | 'frames'>,
  options?: {
    logicalCellWidth?: number;
    dpr?: number;
    paddingPx?: number;
    maxCols?: number;
    maxPageDimPx?: number;
  },
): SpriteAtlasLayout {
  const viewWidth = Math.max(1, clip.viewWidth || 240);
  const viewHeight = Math.max(1, clip.viewHeight || 150);
  const dpr = Math.max(1, Math.min(2.5, options?.dpr ?? 2));
  const maxPageDimPx = Math.max(512, Math.round(options?.maxPageDimPx ?? MAX_ATLAS_PAGE_DIM_PX));
  const logicalW = Math.max(96, Math.min(480, Math.round(options?.logicalCellWidth ?? 240)));
  const cellWidthPx = Math.min(maxPageDimPx - 8, Math.round(logicalW * dpr));
  const cellHeightPx = Math.min(
    maxPageDimPx - 8,
    Math.round(cellWidthPx * (viewHeight / viewWidth)),
  );
  const paddingPx = Math.max(0, Math.round((options?.paddingPx ?? 3) * dpr));

  const strideX = cellWidthPx + paddingPx;
  const strideY = cellHeightPx + paddingPx;
  const maxFitCols = Math.max(1, Math.floor((maxPageDimPx - paddingPx) / strideX));
  const maxFitRows = Math.max(1, Math.floor((maxPageDimPx - paddingPx) / strideY));

  const frameCount = Math.max(1, clip.frames.length);
  const requestedMaxCols = Math.max(1, options?.maxCols ?? maxFitCols);
  const idealCols = Math.ceil(Math.sqrt(frameCount * (cellHeightPx / cellWidthPx) * 1.35));
  const clampedCols = Math.max(1, Math.min(frameCount, requestedMaxCols, maxFitCols, idealCols));
  const totalRows = Math.max(1, Math.ceil(frameCount / clampedCols));
  const rowsPerPage = Math.max(1, Math.min(totalRows, maxFitRows));
  const pageCount = Math.max(1, Math.ceil(totalRows / rowsPerPage));

  const pages: SpriteAtlasPageSpec[] = [];
  for (let p = 0; p < pageCount; p++) {
    const startRow = p * rowsPerPage;
    const pageRows = Math.max(1, Math.min(rowsPerPage, totalRows - startRow));
    const pageFrames = Math.min(
      clampedCols,
      Math.max(1, frameCount - startRow * clampedCols),
    );
    const pageCols = pageRows > 1 ? clampedCols : pageFrames;
    pages.push({
      pageIndex: p,
      widthPx: pageCols * strideX + paddingPx,
      heightPx: pageRows * strideY + paddingPx,
      rows: pageRows,
    });
  }

  const frames: AtlasFrameRect[] = clip.frames.map((fr, idx) => {
    const col = idx % clampedCols;
    const globalRow = Math.floor(idx / clampedCols);
    const pageIndex = Math.floor(globalRow / rowsPerPage);
    const localRow = globalRow % rowsPerPage;
    return {
      n: fr.n,
      name: `${clip.id}_${String(fr.n).padStart(2, '0')}.png`,
      pageIndex,
      x: paddingPx + col * strideX,
      y: paddingPx + localRow * strideY,
      w: cellWidthPx,
      h: cellHeightPx,
      sh: fr.sh,
    };
  });

  return {
    cols: clampedCols,
    rows: totalRows,
    rowsPerPage,
    pageCount,
    maxPageDimPx,
    pages,
    cellWidthPx,
    cellHeightPx,
    paddingPx,
    atlasWidthPx: pages[0]?.widthPx ?? strideX + paddingPx,
    atlasHeightPx: pages[0]?.heightPx ?? strideY + paddingPx,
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
      version: '2.0',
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
  if (!coatColor) {
    return {
      ...base,
      shade: base.shade ?? deriveShadeFromCoatHex(base.coat),
    };
  }
  return {
    ...base,
    coat: coatColor,
    shade: deriveShadeFromCoatHex(coatColor),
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
  const first = clip.frames[0];
  const last = clip.frames[clip.frames.length - 1];
  const frameSig = [
    clip.frames.length,
    first?.n ?? 0,
    last?.n ?? 0,
    first?.ink.length ?? 0,
    last?.ink.length ?? 0,
    first?.shade?.length ?? 0,
  ].join(':');
  return [
    clip.id,
    frameSig,
    palette.ink,
    palette.coat,
    palette.shade ?? deriveShadeFromCoatHex(palette.coat),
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
  if (frame.shade) {
    ctx.fillStyle = palette.shade ?? deriveShadeFromCoatHex(palette.coat);
    ctx.fill(new Path2D(frame.shade), 'evenodd');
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
 * Synchronously compiles a `BakedAnimationClip` into one or more bounded HiDPI `<canvas>`
 * sprite atlas pages (`<= 2048x2048` each) using native browser `Path2D`.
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
    maxPageDimPx: options?.maxPageDimPx ?? MAX_ATLAS_PAGE_DIM_PX,
  });

  const pages: HTMLCanvasElement[] = layout.pages.map((spec) => {
    const c = document.createElement('canvas');
    c.width = spec.widthPx;
    c.height = spec.heightPx;
    return c;
  });

  const contexts = pages.map((p) => {
    const ctx = p.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }
    return ctx;
  });

  for (let i = 0; i < clip.frames.length; i++) {
    const fr = clip.frames[i];
    const rect = layout.frames[i];
    if (!fr || !rect) continue;
    const ctx = contexts[rect.pageIndex];
    if (!ctx) continue;

    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.translate(rect.x, rect.y);
    ctx.scale(layout.scaleX, layout.scaleY);
    drawBakedFrameLayers(ctx, fr, palette, includeShadow, includeProp);
    ctx.restore();
  }

  return {
    key: buildAtlasCacheKey(clip, palette, dpr, includeShadow, includeProp),
    clipId: clip.id,
    canvas: pages[0],
    pages,
    layout,
    palette,
    dpr,
    frameCount: clip.frames.length,
    frames: clip.frames,
    includeShadow,
    includeProp,
  };
}

/**
 * Draws a single frame from a compiled multi-page HiDPI sprite atlas onto a target stage 2D canvas
 * with sub-pixel transform support and automatic direct `Path2D` fallback so frames never render blank.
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
  const pageCanvas = atlas.pages[rect.pageIndex] ?? atlas.canvas;

  if (pageCanvas && pageCanvas.width > 0 && pageCanvas.height > 0) {
    ctx.drawImage(
      pageCanvas,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      drawX,
      drawY,
      params.widthPx,
      params.heightPx,
    );
  } else {
    // Guaranteed zero-blank fallback directly via Path2D
    const fallbackFrame = atlas.frames[safeIdx];
    if (fallbackFrame) {
      ctx.translate(drawX, drawY);
      ctx.scale(
        params.widthPx / atlas.layout.viewWidth,
        params.heightPx / atlas.layout.viewHeight,
      );
      drawBakedFrameLayers(
        ctx,
        fallbackFrame,
        atlas.palette,
        atlas.includeShadow,
        atlas.includeProp,
      );
    }
  }
  ctx.restore();
}

/**
 * Bounded LRU cache for compiled HiDPI multi-page sprite atlases so switching between
 * Walk, Run, Jump, Float, Yarn Ball, Stealth, Sleep, Page-Builder, and Reactions is instant.
 */
export class VectorSpriteAtlasCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<string, CompiledSpriteAtlas>();

  constructor(maxEntries = 28) {
    this.maxEntries = Math.max(6, maxEntries);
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
          for (const p of evicted.pages) {
            p.width = 0;
            p.height = 0;
          }
        }
        this.cache.delete(oldestKey);
      }
    }
    return compiled;
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      for (const p of entry.pages) {
        p.width = 0;
        p.height = 0;
      }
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
    maxPageDimPx: 4096,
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
