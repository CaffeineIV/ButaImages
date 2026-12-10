import type { PlayMode, Rig, SceneNode } from '../engine/types';

export type VectorStyleId =
  | 'flat-editorial'
  | 'line-art'
  | 'soft-clinical'
  | 'high-contrast';

export type BackgroundMode = 'hidden' | 'simple' | 'detailed';

export type SceneCategory =
  | 'Genetic & Pediatric'
  | 'Patient Care'
  | 'Pathogens & Lab'
  | 'Stickers & UI'
  | 'AI Generated';

export interface PalettePreset {
  id: string;
  name: string;
  hex: string;
  secondaryHex: string;
}

export interface StudioConfig {
  style: VectorStyleId;
  /** null = preserve each scene's native 1:1 original palette; hex string = live remap accent */
  primaryColor: string | null;
  backgroundMode: BackgroundMode;
  showCallouts: boolean;
  showParticles: boolean;
  showGrid: boolean;
  isPlaying: boolean;
  playMode: PlayMode;
  intensity: number; // 0..1 fever/motion driver
  showRig: boolean;
  speed: number; // 0.5 | 1 | 1.5 | 2
}

export interface ClinicalNote {
  label: string;
  detail: string;
}

export interface MedicalScene {
  id: string;
  title: string;
  subtitle: string;
  category: SceneCategory;
  sourceInspiration: string;
  animationType: string;
  icdReference: string;
  clinicalSummary: string;
  representationNotes: string;
  anatomicalNotes: ClinicalNote[];
  viewBox: string;
  /** Optional SceneNode + Rig graph powered by the Storyset rig motion engine */
  rigged?: {
    scene: SceneNode;
    rig: Rig;
  };
  /** Inner SVG markup (layers, defs, shapes) using semantic .mv-* classes and var(--mv-*) tokens */
  svgBody: string;
  /** Scoped keyframe animations specific to this scene */
  sceneCss: string;
  isAiGenerated?: boolean;
  createdAt?: string;
}

export interface DerivedPaletteTokens {
  primary: string;
  primaryDark: string;
  primaryLight: string;
  primaryTint: string;
  bgShape: string;
  bgShapeSoft: string;
  ink: string;
  inkMuted: string;
  surface: string;
  skin: string;
  skinShadow: string;
  alert: string;
  alertSoft: string;
  accentWarm: string;
}

export interface SanitizeResult {
  valid: boolean;
  svg: string;
  innerContent: string;
  viewBox: string;
  extractedCss: string;
  warnings: string[];
}
