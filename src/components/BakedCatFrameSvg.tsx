import { memo } from 'react';
import {
  deriveInkFromCoatHex,
  deriveShadeFromCoatHex,
  type BakedClipPalette,
  type BakedVectorFrame,
} from '../engine/animationSetBaker';

interface BakedCatFrameSvgProps {
  frame: BakedVectorFrame | undefined;
  viewBox: string;
  palette: BakedClipPalette;
  coatColor?: string | null;
  hideShadow?: boolean;
  flipX?: boolean;
  className?: string;
}

/**
 * Ultra-fast pure-SVG renderer for a baked Ink-First Cel vector frame (with optional locked shade).
 * Zero raster images, infinite sharpness at any scale, instant coat recoloring.
 */
export const BakedCatFrameSvg = memo(function BakedCatFrameSvg({
  frame,
  viewBox,
  palette,
  coatColor,
  hideShadow = false,
  flipX = false,
  className,
}: BakedCatFrameSvgProps) {
  if (!frame) return null;

  const coatFill = coatColor || palette.coat;
  const inkFill = coatColor ? deriveInkFromCoatHex(coatColor) : palette.ink;
  const shadeFill = coatColor
    ? deriveShadeFromCoatHex(coatColor)
    : (palette.shade ?? deriveShadeFromCoatHex(coatFill));

  return (
    <svg
      viewBox={viewBox}
      fill="none"
      className={className}
      style={flipX ? { transform: 'scaleX(-1)' } : undefined}
      aria-hidden="true"
    >
      {frame.sh && !hideShadow && (
        <ellipse
          cx={frame.sh[0]}
          cy={frame.sh[1]}
          rx={frame.sh[2]}
          ry={frame.sh[3]}
          fill={palette.shadow}
          opacity={0.62}
        />
      )}
      {frame.ink && <path d={frame.ink} fill={inkFill} fillRule="evenodd" />}
      {frame.coat && <path d={frame.coat} fill={coatFill} fillRule="evenodd" />}
      {frame.shade && <path d={frame.shade} fill={shadeFill} fillRule="evenodd" />}
      {frame.belly && <path d={frame.belly} fill={palette.belly} fillRule="evenodd" />}
      {frame.ear && <path d={frame.ear} fill={palette.ear} fillRule="evenodd" />}
      {frame.prop && (
        <path d={frame.prop} fill={palette.prop || '#C8704B'} fillRule="evenodd" />
      )}
    </svg>
  );
});
