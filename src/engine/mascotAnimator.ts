/**
 * Traced Vector -> Studio MedicalScene Adapter
 *
 * Wraps any traced or baked SVG frame into a MedVector `MedicalScene`
 * so it can be edited, recolored, and exported inside Studio.
 */

import type { MedicalScene } from '../types/medicalSvg';
import { parseSvgToScene } from './parseSvgToScene';

export function buildMedicalSceneFromTracedVector(params: {
  id: string;
  title: string;
  subtitle: string;
  svgMarkup: string;
  primaryHex: string;
  sourceLabel?: string;
}): MedicalScene | null {
  const parsed = parseSvgToScene(params.svgMarkup);
  if (!parsed.valid || !parsed.scene) return null;

  return {
    id: params.id,
    title: params.title,
    subtitle: params.subtitle,
    category: 'Stickers & UI',
    sourceInspiration: params.sourceLabel ?? 'Algorithmic Vector Tracer',
    animationType: 'Pure Traced Vector · 1:1 Silhouette',
    icdReference: 'Mascot Vector · Traced',
    clinicalSummary:
      'Algorithmically vector-traced from raster artwork with corner-preserving Cubic Bezier curves and zero AI redraw distortion.',
    representationNotes:
      'Exact contour-traced multi-layer vector geometry preserving original ears, snout, tail curve, and markings.',
    anatomicalNotes: [
      { label: 'Exact Silhouette Trace', detail: `Traced cleanly into ${parsed.viewBox} Cubic Bezier paths.` },
      { label: 'Zero External Runtime', detail: '100% standalone pure SVG + CSS keyframes.' },
    ],
    viewBox: parsed.viewBox,
    rigged: {
      scene: parsed.scene,
      rig: {
        title: params.title,
        baseAccentColor: params.primaryHex || '#363D52',
        intensityMode: 'motion',
        parts: { body: 'primary-body', shadow: 'ground-shadow' },
        animations: [
          {
            target: 'body',
            preset: 'breathe',
            dur: 3.2,
            ease: 'breathing',
            amp: 0.03,
            origin: 'bottom',
          },
        ],
      },
    },
    svgBody: '',
    sceneCss: '',
    isAiGenerated: true,
    createdAt: new Date().toISOString(),
  };
}
