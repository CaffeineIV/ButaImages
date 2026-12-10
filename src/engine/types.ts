export interface SceneNode {
  t: string; // SVG element tag
  p: string; // stable node path, e.g. "Character/character-on-the-bed/character/path[8]"
  a?: Record<string, string>; // React-named SVG attributes
  s?: Record<string, string>; // camelCased inline styles
  b?: [number, number, number, number]; // bbox [x0, y0, x1, y1]
  c?: SceneNode[];
}

export type PresetName =
  | 'float'
  | 'drift'
  | 'sway'
  | 'breathe'
  | 'pulse'
  | 'blink'
  | 'shiver'
  | 'flash'
  | 'wince'
  | 'grow'
  | 'wag'
  | 'nod'
  | 'heartbeat'
  | 'sparkle'
  | 'custom';

export type CurveName =
  | 'sine'
  | 'organic'
  | 'breathing'
  | 'pendulum'
  | 'elasticSoft'
  | 'snap'
  | 'heartbeat';

export type Origin =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | [number, number];

export interface AnimSpec {
  target: string;
  preset: PresetName;
  dur?: number;
  delay?: number;
  ease?: string;
  amp?: number;
  origin?: Origin;
  /** How strongly this animation reacts to the intensity/symptom slider (0 = fixed, 1 = full). */
  fever?: number;
  frames?: Record<string, string>;
  at?: [number, number];
  x?: number;
  y?: number;
  rot?: number;
  sx?: number;
  sy?: number;
  opacity?: number;
}

export interface Extra {
  after?: string;
  node: SceneNode;
}

export interface Rig {
  title: string;
  description?: string;
  /** Original primary accent color in the SVG (e.g. "#BA68C8") replaced dynamically by the studio palette picker */
  baseAccentColor?: string;
  /** Optional darker/secondary accent color (e.g. "#67A6A6") derived proportionally when recoloring */
  secondaryAccentColor?: string;
  /** Optional zoomed viewBox for the Face / Detail Cam in Studio */
  faceViewBox?: string;
  /** Label for the intensity slider (e.g. "Fever level" vs "Motion intensity") */
  intensityMode?: 'fever' | 'motion';
  parts: Record<string, string | string[]>;
  animations: AnimSpec[];
  extras?: Extra[];
}

export type PlayMode = 'play' | 'pause' | 'frozen';
