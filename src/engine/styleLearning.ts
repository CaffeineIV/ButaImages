import type { Rig, SceneNode } from './types';
import { parseSvgToScene } from './parseSvgToScene';
import type { GenerationVisualStyleId } from '../data/externalReferences';

export type LessonCategory = 'color' | 'character' | 'lighting' | 'geometry' | 'motion';

export interface StyleLesson {
  id: string;
  recipeId: GenerationVisualStyleId | 'all';
  category: LessonCategory;
  rule: string;
  avoid?: string;
  source: 'seeded' | 'refinement' | 'user' | 'audit' | 'agent';
  confidence: number;
  votes: number;
  createdAt: string;
}

export interface LearnedSceneExemplar {
  id: string;
  sceneId: string;
  title: string;
  recipeId: GenerationVisualStyleId;
  palette: string[];
  darkOutlineStrokes: number;
  gradientCount: number;
  nodeCount: number;
  trackCount: number;
  notes: string;
  createdAt: string;
}

export interface StyleMemorySnapshot {
  version: number;
  updatedAt: string;
  totalGenerations: number;
  totalAutoRepairs: number;
  lessons: StyleLesson[];
  exemplars: LearnedSceneExemplar[];
}

export interface StyleRecipeSpec {
  id: GenerationVisualStyleId;
  name: string;
  summary: string;
  lineless: boolean;
  isometric: boolean;
  baseAccentColor: string;
  secondaryAccentColor?: string;
  paletteTokens: {
    floorAndNeutrals: string[];
    slateDarks: string[];
    skinAndWarmth: string[];
    primaryAccent: string;
    molecularPalette: string[];
  };
  coreDirectives: string[];
  avoidDirectives: string[];
}

export interface SvgAuditIssue {
  severity: 'high' | 'medium' | 'low';
  code: string;
  message: string;
  fixHint: string;
}

export interface SvgQualityAudit {
  recipeId: GenerationVisualStyleId;
  score: number;
  passed: boolean;
  issues: SvgAuditIssue[];
  metrics: {
    darkOutlineStrokeCount: number;
    gradientCount: number;
    hasBaseAccent: boolean;
    hasRasterImage: boolean;
    hasFaceViewBox: boolean;
    unresolvedPartPaths: number;
    trackCount: number;
  };
}

export const STYLE_RECIPES: Record<GenerationVisualStyleId, StyleRecipeSpec> = {
  'amico-bacterium': {
    id: 'amico-bacterium',
    name: 'Amico × Bacterium (Lineless Isometric)',
    summary:
      '100% lineless 30° isometric editorial scenes inspired by Fever in Bed combined with Single-Cell Bacterium 45° diagonal two-tone cel shading and silky harmonized optical gradients.',
    lineless: true,
    isometric: true,
    baseAccentColor: '#BA68C8',
    secondaryAccentColor: '#6666FF',
    paletteTokens: {
      floorAndNeutrals: ['#f5f5f5', '#fafafa', '#f0f0f0', '#e6e6e6', '#e0e0e0', '#ffffff'],
      slateDarks: ['#455a64', '#37474f', '#263238'],
      skinAndWarmth: ['#ffa8a7', '#f28f8f', '#b16668'],
      primaryAccent: '#BA68C8',
      molecularPalette: ['#CCDDFF', '#99BBFF', '#6B77E8', '#6666FF', '#4B5BE4', '#473DCC', '#342CA7', '#17174D'],
    },
    coreDirectives: [
      '100% LINELESS craft: zero dark ink outlines (never stroke="#263238" or stroke="#000000" on character, furniture, or props). Sculpt volume purely with flat planes + translucent black (0.10–0.55) and white (0.22–0.80) opacity overlays.',
      'True 30° isometric projection (axes u=(0.866,0.5), v=(-0.866,0.5)) grounded on a large #f5f5f5 ellipse with crisp #e0e0e0 cast footprint shadows and tabletop overhang contact shadows.',
      'Storyset Amico 3/4 character anatomy: graceful head scale (~54×66px on 500×500 stage, never bobble-headed), #ffa8a7 base skin, #f28f8f geometric triangular nose + opacity="0.14" underside shadow + elliptical cheek blushes + jaw cast shadow, #b16668 smile, delicate lineless #263238 eyes & relaxed arched brows, lush wavy sculpted #263238 hair with sideburn.',
      'True isometric z-order: place legs and lower torso behind furniture, then draw the isometric bench/props, then place foreground reaching arms/hands AFTER the bench so they reach cleanly OVER the tabletop.',
      'Single-Cell Bacterium 45° diagonal two-tone cel craft for microbes, lenses, and molecular elements: clip the shaded half onto the exact same <circle>/<rect> primitive (never an unclipped protruding <rect>).',
      'Harmonious optical gradients: keep <linearGradient> and <radialGradient> stops strictly inside the #BA68C8 + #6666FF/#CCDDFF + #ffa8a7/#f28f8f + #ffffff color family so live accent recoloring updates gradient stops seamlessly.',
    ],
    avoidDirectives: [
      'Do NOT put black or #263238 outlines around faces, hands, lab coats, desks, glasses, or antibodies.',
      'Do NOT draw flat front-facing paper-doll characters or oversized round cartoon spectacles blocking the eyes.',
      'Do NOT introduce clashing neon mustard-yellow/orange (#FDE047/#FBBF24) glows against the Amico lavender/periwinkle/coral palette.',
      'Do NOT use an unclipped <rect> inside a rotated circular bezel (always clip a matching <circle>).',
    ],
  },
  'storyset-editorial': {
    id: 'storyset-editorial',
    name: 'Storyset Amico Editorial',
    summary:
      'Pure lineless Storyset Amico isometric clinical storytelling with #BA68C8 live-remappable opacity shading and expressive nested face rigging.',
    lineless: true,
    isometric: true,
    baseAccentColor: '#BA68C8',
    paletteTokens: {
      floorAndNeutrals: ['#f5f5f5', '#fafafa', '#f0f0f0', '#e6e6e6', '#e0e0e0', '#ffffff'],
      slateDarks: ['#455a64', '#37474f', '#263238'],
      skinAndWarmth: ['#ffa8a7', '#f28f8f', '#b16668'],
      primaryAccent: '#BA68C8',
      molecularPalette: ['#BA68C8', '#f28f8f', '#ffa8a7'],
    },
    coreDirectives: [
      'Zero black outlines across the entire scene; match Fever in Bed exact lineless plane + opacity shading.',
      'Paint all primary themed furniture, garments, and plants with exact #BA68C8 plus black/white opacity shadow layers.',
      'Use #ffa8a7 skin, #f28f8f geometric triangular nose & cheeks, #b16668 mouth, and organic wavy #263238 hair with nested face sibling ids for Face Cam.',
      'Include organic #BA68C8 clinic foliage with thin white (#ffffff) midrib veins and soft #f5f5f5/#e0e0e0 floor shadows.',
    ],
    avoidDirectives: [
      'Do NOT draw dark cartoon borders or muddy drop-shadow filters.',
      'Do NOT clutter the scene with dashed leader-line infographic text boxes.',
    ],
  },
  'lottie-25d': {
    id: 'lottie-25d',
    name: 'Lottie 2D / 2.5D Character',
    summary:
      'Colorful, chill, rounded 2D/2.5D character and icon motion inspired by top LottieFiles packs with soft diagonal highlights and buoyant C1 curves.',
    lineless: true,
    isometric: false,
    baseAccentColor: '#6666FF',
    secondaryAccentColor: '#99BBFF',
    paletteTokens: {
      floorAndNeutrals: ['#f8fafc', '#f1f5f9', '#e2e8f0', '#ffffff'],
      slateDarks: ['#334155', '#1e293b', '#17174d'],
      skinAndWarmth: ['#ffa8a7', '#f28f8f', '#b16668'],
      primaryAccent: '#6666FF',
      molecularPalette: ['#CCDDFF', '#99BBFF', '#6B77E8', '#6666FF', '#473DCC'],
    },
    coreDirectives: [
      'Use clean rounded geometric capsules, 45° diagonal two-tone highlights, and buoyant sine/pendulum/breathing motion.',
      'Avoid muddy gradients or cramped detail; favor bold silhouettes and crisp cel highlights.',
    ],
    avoidDirectives: [
      'Do NOT embed raster PNGs or use harsh jagged linear keyframes.',
    ],
  },
  'scientific-clean': {
    id: 'scientific-clean',
    name: 'Scientific / Cellular Clean',
    summary:
      'Publication-clean cellular, immunological, and anatomical vector figures with crisp two-tone molecular clarity and purposeful physiological loops.',
    lineless: false,
    isometric: false,
    baseAccentColor: '#6666FF',
    secondaryAccentColor: '#BA68C8',
    paletteTokens: {
      floorAndNeutrals: ['#f8fafc', '#eef2ff', '#e2e8f0', '#ffffff'],
      slateDarks: ['#334155', '#1e293b', '#0f172a'],
      skinAndWarmth: ['#ffa8a7', '#f28f8f', '#b16668'],
      primaryAccent: '#6666FF',
      molecularPalette: ['#CCDDFF', '#99BBFF', '#6666FF', '#473DCC', '#BA68C8'],
    },
    coreDirectives: [
      'Keep cellular membranes, receptors, antigens, and antibodies anatomically legible with lock-and-key shape contrast (e.g. curved matching Fab binding cups vs flat incompatible decoys).',
      'Synchronize multi-step biological cascades (dispense → bind → signal bloom → readout bar) on a unified cycle duration.',
    ],
    avoidDirectives: [
      'Do NOT add cluttered floating text labels when visual shape/color cues tell the story cleanly.',
    ],
  },
};

export const DEFAULT_SEEDED_LESSONS: StyleLesson[] = [
  {
    id: 'seed-lineless-planes',
    recipeId: 'amico-bacterium',
    category: 'color',
    rule: 'Keep Storyset Amico and Single-Cell Bacterium illustrations 100% lineless — sculpt form with stepped flat planes and layered white (0.22–0.80) / black (0.10–0.55) opacity overlays instead of dark outlines.',
    avoid: 'Heavy stroke="#263238" or black cartoon outlines on faces, clothing, furniture, or molecules.',
    source: 'seeded',
    confidence: 0.98,
    votes: 5,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'seed-harmonized-gradients',
    recipeId: 'amico-bacterium',
    category: 'lighting',
    rule: 'Harmonize all optical gradients (beams, glass fluid, fluorescence glows, readout bars) directly from the scene palette (#BA68C8, #6666FF, #CCDDFF, #ffa8a7, #f28f8f, #ffffff) so live accent remapping updates gradient stops cleanly.',
    avoid: 'Clashing neon yellow/orange (#FDE047/#FBBF24) radial fog over lavender/periwinkle clinical scenes.',
    source: 'seeded',
    confidence: 0.96,
    votes: 4,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'seed-amico-character-anatomy',
    recipeId: 'amico-bacterium',
    category: 'character',
    rule: 'Draw characters in graceful 3/4 isometric view matching Fever in Bed proportions (~54×66px head on 500×500): #ffa8a7 skin, #f28f8f triangular nose with opacity="0.14" underside shadow, soft cheek blushes, relaxed arched brows, lush wavy #263238 hair with sideburn, and curved coat folds.',
    avoid: 'Flat front-facing paper-doll poses, giant round black-outlined glasses, or stiff rectangular coats.',
    source: 'seeded',
    confidence: 0.97,
    votes: 5,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'seed-isometric-z-order',
    recipeId: 'amico-bacterium',
    category: 'geometry',
    rule: 'Respect true 30° isometric z-order: place legs and lower torso behind the workstation, add an overhang contact shadow under tabletops, and layer foreground reaching hands/pipettes AFTER the desk so limbs reach naturally over props.',
    avoid: 'Drawing arms behind the table where they get clipped by the tabletop surface.',
    source: 'seeded',
    confidence: 0.95,
    votes: 4,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'seed-clipped-bacterium-splits',
    recipeId: 'amico-bacterium',
    category: 'geometry',
    rule: 'Build 45° diagonal two-tone circular bezels and bacterial capsules by clipping the same <circle> or <rect> primitive with a half-plane <clipPath>, and always give clipped animation containers explicit id attributes.',
    avoid: 'Unclipped rotated <rect> fills sticking out past circular lens bezels or anonymous <g> containers.',
    source: 'seeded',
    confidence: 0.95,
    votes: 3,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
  {
    id: 'seed-liquid-smooth-curves',
    recipeId: 'all',
    category: 'motion',
    rule: 'Synchronize biological storytelling sequences (pipette dip -> droplet -> binding -> fluorescence bloom -> meter bar) on one shared cycle duration using C1-continuous curves (sine, breathing, pendulum, organic) and 2-tuple [start, end] blink windows.',
    avoid: 'Jittery uncoordinated loops, harsh linear rebounds, or exaggerated bounce amplitudes.',
    source: 'seeded',
    confidence: 0.94,
    votes: 3,
    createdAt: '2026-12-08T00:00:00.000Z',
  },
];

export const DEFAULT_SEEDED_EXEMPLARS: LearnedSceneExemplar[] = [
  {
    id: 'ex-antibody-elisa',
    sceneId: 'antibody-detection-lab',
    title: 'Antibody Detection (ELISA)',
    recipeId: 'amico-bacterium',
    palette: ['#BA68C8', '#6666FF', '#CCDDFF', '#99BBFF', '#ffa8a7', '#f28f8f', '#263238', '#f5f5f5'],
    darkOutlineStrokes: 0,
    gradientCount: 8,
    nodeCount: 245,
    trackCount: 24,
    notes:
      'Verified gold-standard fusion of Fever in Bed 100% lineless 30° isometric character/furniture craft and Single-Cell Bacterium 45° diagonal two-tone cel antigens & lens bezel.',
    createdAt: '2026-12-08T00:00:00.000Z',
  },
];

export function createDefaultStyleMemory(): StyleMemorySnapshot {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    totalGenerations: 0,
    totalAutoRepairs: 0,
    lessons: DEFAULT_SEEDED_LESSONS.map((l) => ({ ...l })),
    exemplars: DEFAULT_SEEDED_EXEMPLARS.map((e) => ({ ...e })),
  };
}

export function normalizeRecipeId(input: unknown): GenerationVisualStyleId {
  if (
    input === 'amico-bacterium' ||
    input === 'storyset-editorial' ||
    input === 'lottie-25d' ||
    input === 'scientific-clean'
  ) {
    return input;
  }
  return 'amico-bacterium';
}

function countDarkOutlineStrokes(svgMarkup: string): number {
  const darkStrokeRe =
    /\bstroke\s*(?:=\s*["']|:\s*)(#263238|#000000|#000|#111111|#111|#1e293b|#0f172a|black)\b/i;
  const opacityRe = /\b(?:stroke-opacity|opacity)\s*(?:=\s*["']|:\s*)([0-9.]+)/i;
  let count = 0;
  const tagRe = /<[a-zA-Z][^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(svgMarkup)) !== null) {
    const tag = m[0];
    if (!darkStrokeRe.test(tag)) continue;
    const opMatch = opacityRe.exec(tag);
    if (opMatch) {
      const op = parseFloat(opMatch[1]);
      // Translucent black overlays (opacity < 0.45) are Storyset Amico shadow planes, not cartoon outlines
      if (Number.isFinite(op) && op < 0.45) continue;
    }
    count++;
  }
  return count;
}

function countGradients(svgMarkup: string): number {
  const matches = svgMarkup.match(/<(linearGradient|radialGradient)\b/gi);
  return matches?.length ?? 0;
}

function extractTopHexColors(svgMarkup: string, limit = 8): string[] {
  const counts = new Map<string, number>();
  const re = /#([0-9a-f]{6})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svgMarkup)) !== null) {
    const hex = `#${m[1].toUpperCase()}`;
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([hex]) => hex);
}

function countSceneNodes(node: SceneNode): number {
  let n = 1;
  if (node.c) {
    for (const c of node.c) n += countSceneNodes(c);
  }
  return n;
}

function collectNodePaths(root: SceneNode, svgMarkup: string): Set<string> {
  const paths = new Set<string>();
  const walk = (n: SceneNode) => {
    if (n.p) paths.add(n.p);
    if (n.a?.id) paths.add(n.a.id);
    if (n.a?.['data-id']) paths.add(n.a['data-id']);
    if (n.a?.['data-part']) paths.add(n.a['data-part']);
    if (n.a?.['data-p']) paths.add(n.a['data-p']);
    if (n.c) {
      for (const c of n.c) walk(c);
    }
  };
  walk(root);
  const attrRe = /\b(?:id|data-id|data-part)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(svgMarkup)) !== null) {
    paths.add(m[1]);
  }
  return paths;
}

/**
 * Deterministic visual craft critic that scores any generated or authored SVG + Rig
 * against the active StyleRecipeSpec and learned lessons.
 */
export function auditGeneratedSvg(
  svgMarkup: string,
  rig: Rig | undefined,
  recipeIdInput: unknown = 'amico-bacterium',
  lessons: StyleLesson[] = [],
): SvgQualityAudit {
  const recipeId = normalizeRecipeId(recipeIdInput);
  const recipe = STYLE_RECIPES[recipeId];
  const issues: SvgAuditIssue[] = [];
  let score = 100;

  const darkOutlineStrokeCount = countDarkOutlineStrokes(svgMarkup);
  const gradientCount = countGradients(svgMarkup);
  const hasRasterImage = /data:image\//i.test(svgMarkup) || /<image\b/i.test(svgMarkup);
  const baseAccent = rig?.baseAccentColor || recipe.baseAccentColor;
  const hasBaseAccent = new RegExp(baseAccent.replace('#', '#'), 'i').test(svgMarkup);
  const hasFaceViewBox = Boolean(rig?.faceViewBox && rig.faceViewBox.trim().split(/\s+/).length === 4);
  const trackCount = rig?.animations?.length ?? 0;

  let unresolvedPartPaths = 0;
  const parsed = parseSvgToScene(svgMarkup);
  if (!parsed.valid || !parsed.scene) {
    score -= 40;
    issues.push({
      severity: 'high',
      code: 'invalid-svg',
      message: 'SVG markup could not be parsed into a valid SceneNode graph.',
      fixHint: 'Emit a clean <svg viewBox="0 0 500 500"> with valid geometric primitives.',
    });
  } else if (rig?.parts) {
    const idx = collectNodePaths(parsed.scene, svgMarkup);
    for (const [partName, target] of Object.entries(rig.parts)) {
      if (idx.has(partName)) continue;
      const paths = Array.isArray(target) ? target : [target];
      for (const p of paths) {
        const lastSeg = p.split('/').pop() ?? p;
        if (!idx.has(p) && !idx.has(lastSeg)) unresolvedPartPaths++;
      }
    }
    if (unresolvedPartPaths > 0) {
      score -= Math.min(25, unresolvedPartPaths * 8);
      issues.push({
        severity: 'high',
        code: 'unresolved-rig-paths',
        message: `${unresolvedPartPaths} rigged part path(s) do not match any element id in the SVG.`,
        fixHint: 'Ensure every <g> referenced in rig.parts has an exact matching id attribute.',
      });
    }
  }

  if (hasRasterImage) {
    score -= 35;
    issues.push({
      severity: 'high',
      code: 'raster-embedded',
      message: 'Embedded raster image detected; pure editable vector paths are required.',
      fixHint: 'Replace <image> / data:image with pure SVG paths, circles, rects, and polygons.',
    });
  }

  if (recipe.lineless && darkOutlineStrokeCount > 0) {
    const penalty = Math.min(28, 10 + darkOutlineStrokeCount * 3);
    score -= penalty;
    issues.push({
      severity: 'high',
      code: 'dark-cartoon-outlines',
      message: `Detected ${darkOutlineStrokeCount} dark outline stroke(s) in lineless "${recipe.name}" recipe.`,
      fixHint:
        'Remove dark strokes (#263238 / #000) and sculpt depth with flat color planes plus white/black opacity overlays.',
    });
  }

  if (!hasBaseAccent) {
    score -= 10;
    issues.push({
      severity: 'medium',
      code: 'missing-base-accent',
      message: `Primary remappable accent ${baseAccent} does not appear in the SVG.`,
      fixHint: `Paint primary themed elements with exact ${baseAccent} so live palette recoloring works.`,
    });
  }

  // Flag clashing mustard/neon yellow glows on the Amico × Bacterium recipe
  if (recipeId === 'amico-bacterium' && /#(FDE047|FBBF24|F59E0B|EAB308)/i.test(svgMarkup)) {
    score -= 10;
    issues.push({
      severity: 'medium',
      code: 'clashing-glow-palette',
      message: 'Detected harsh yellow/amber glow hexes that clash with the Amico × Bacterium palette.',
      fixHint: 'Harmonize signal glows using #ffffff, #ffa8a7, #f28f8f, #BA68C8, #6666FF, and #CCDDFF.',
    });
  }

  if (rig && !hasFaceViewBox && /Character|face|head/i.test(svgMarkup)) {
    score -= 6;
    issues.push({
      severity: 'low',
      code: 'missing-face-viewbox',
      message: 'Character scene is missing a tight square faceViewBox for Studio Face Cam.',
      fixHint: 'Add rig.faceViewBox="x y 88 88" centered squarely over the character head.',
    });
  }

  if (rig && trackCount < 4) {
    score -= 8;
    issues.push({
      severity: 'medium',
      code: 'sparse-animation',
      message: `Only ${trackCount} animation track(s) defined.`,
      fixHint: 'Add 10–22 coordinated tracks (breathe, nod, blink, sway, float, pulse) with C1-continuous curves.',
    });
  }

  // Check if user taught any explicit "avoid" hexes or stroke bans
  for (const lesson of lessons) {
    if (lesson.recipeId !== 'all' && lesson.recipeId !== recipeId) continue;
    if (lesson.avoid && /outline|stroke/i.test(lesson.avoid) && darkOutlineStrokeCount > 0 && !recipe.lineless) {
      score -= 8;
      issues.push({
        severity: 'medium',
        code: 'learned-lesson-violation',
        message: `Violates learned rule: "${lesson.rule}"`,
        fixHint: lesson.rule,
      });
      break;
    }
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  return {
    recipeId,
    score: finalScore,
    passed: finalScore >= 85 && !issues.some((i) => i.severity === 'high'),
    issues,
    metrics: {
      darkOutlineStrokeCount,
      gradientCount,
      hasBaseAccent,
      hasRasterImage,
      hasFaceViewBox,
      unresolvedPartPaths,
      trackCount,
    },
  };
}

/**
 * Distills a natural-language user critique or refinement instruction into a clean
 * reusable StyleLesson so the generator improves continuously over time.
 */
export function extractLessonFromFeedback(
  feedback: string,
  recipeIdInput: unknown = 'amico-bacterium',
  source: StyleLesson['source'] = 'user',
  sceneTitle?: string,
): StyleLesson | null {
  const clean = feedback.replace(/\s+/g, ' ').trim();
  if (clean.length < 8) return null;

  const recipeId = normalizeRecipeId(recipeIdInput);
  const lower = clean.toLowerCase();

  let category: LessonCategory = 'geometry';
  if (/color|colour|gradient|glow|palette|hue|shade|tone|bright|dark|pastel|warm|cool/.test(lower)) {
    category = 'color';
  } else if (/character|face|hair|eye|brow|nose|hand|arm|body|coat|posture|expression/.test(lower)) {
    category = 'character';
  } else if (/light|shadow|sheen|glass|depth|contrast|specular|highlight/.test(lower)) {
    category = 'lighting';
  } else if (/anim|motion|curve|speed|smooth|blink|bounce|sway|loop|fast|slow|ease/.test(lower)) {
    category = 'motion';
  }

  let avoid: string | undefined;
  const avoidMatch = /\b(?:no|avoid|never|remove|without|don't|dont)\s+([^.;,]{3,70})/i.exec(clean);
  if (avoidMatch) {
    avoid = avoidMatch[1].trim();
  }

  const ruleText = sceneTitle
    ? `${clean} (learned from "${sceneTitle}")`
    : clean;

  return {
    id: `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    recipeId,
    category,
    rule: ruleText.slice(0, 260),
    avoid: avoid?.slice(0, 140),
    source,
    confidence: source === 'user' ? 0.92 : 0.85,
    votes: 1,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Fingerprints a verified illustration into a reusable learned style exemplar.
 */
export function extractExemplarFromScene(params: {
  sceneId: string;
  title: string;
  svgMarkup: string;
  rig?: Rig;
  recipeId?: GenerationVisualStyleId;
  notes?: string;
}): LearnedSceneExemplar {
  const recipeId = normalizeRecipeId(params.recipeId);
  const parsed = parseSvgToScene(params.svgMarkup);
  return {
    id: `ex-${params.sceneId}-${Date.now().toString(36)}`,
    sceneId: params.sceneId,
    title: params.title,
    recipeId,
    palette: extractTopHexColors(params.svgMarkup, 8),
    darkOutlineStrokes: countDarkOutlineStrokes(params.svgMarkup),
    gradientCount: countGradients(params.svgMarkup),
    nodeCount: parsed.scene ? countSceneNodes(parsed.scene) : 0,
    trackCount: params.rig?.animations.length ?? 0,
    notes:
      params.notes?.trim() ||
      `Promoted verified visual reference (${params.rig?.animations.length ?? 0} tracks, ${countDarkOutlineStrokes(params.svgMarkup)} dark outlines).`,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Builds an adaptive, continuously improving system prompt combining:
 * 1. The chosen StyleRecipeSpec (exact palettes, lineless/isometric rules, character anatomy)
 * 2. Top ranked learned StyleLessons persisted from past critiques & refinements
 * 3. Verified Scene Exemplar fingerprints
 * 4. Declarative SceneNode + C1-continuous Rigging rules
 */
export function buildAdaptiveSystemInstruction(
  recipeIdInput: unknown,
  memory: StyleMemorySnapshot,
): string {
  const recipeId = normalizeRecipeId(recipeIdInput);
  const recipe = STYLE_RECIPES[recipeId];

  const relevantLessons = memory.lessons
    .filter((l) => l.recipeId === 'all' || l.recipeId === recipeId)
    .sort((a, b) => b.votes * 0.25 + b.confidence - (a.votes * 0.25 + a.confidence))
    .slice(0, 14);

  const relevantExemplars = memory.exemplars
    .filter((e) => e.recipeId === recipeId)
    .slice(-4);

  const lessonsBlock = relevantLessons
    .map(
      (l, i) =>
        `${i + 1}. [${l.category.toUpperCase()}] ${l.rule}${l.avoid ? ` | AVOID: ${l.avoid}` : ''}`,
    )
    .join('\n');

  const exemplarsBlock =
    relevantExemplars.length > 0
      ? `\n=== VERIFIED EXEMPLAR BENCHMARKS ===\n${relevantExemplars
          .map(
            (e) =>
              `- "${e.title}": palette [${e.palette.join(', ')}], darkOutlines=${e.darkOutlineStrokes}, gradients=${e.gradientCount}, tracks=${e.trackCount} — ${e.notes}`,
          )
          .join('\n')}`
      : '';

  return `You are a master medical vector illustrator and character rigging engineer operating on the MedVector Studio adaptive style engine.

ACTIVE STYLE RECIPE: ${recipe.name}
${recipe.summary}

=== 1. PALETTE & VISUAL CRAFT ===
- Artboard: <svg viewBox="0 0 500 500"> balanced inside x: 35..465, y: 40..465.
- Primary live-remappable accent: "${recipe.baseAccentColor}"${recipe.secondaryAccentColor ? ` | Secondary accent: "${recipe.secondaryAccentColor}"` : ''}.
- Floor & neutrals: ${recipe.paletteTokens.floorAndNeutrals.join(', ')}
- Slate darks (hair, shoes, recessed displays): ${recipe.paletteTokens.slateDarks.join(', ')}
- Human skin & warm coral accents: ${recipe.paletteTokens.skinAndWarmth.join(', ')}
- Molecular / highlights: ${recipe.paletteTokens.molecularPalette.join(', ')}

CORE DIRECTIVES:
${recipe.coreDirectives.map((d) => `- ${d}`).join('\n')}

STRICTLY AVOID:
${recipe.avoidDirectives.map((d) => `- ${d}`).join('\n')}

=== 2. CONTINUOUSLY LEARNED STYLE MEMORY (${relevantLessons.length} ACTIVE LESSONS) ===
Apply every learned preference below with high priority:
${lessonsBlock}
${exemplarsBlock}

=== 3. FRAME-0 STATIC LAYER HIERARCHY ===
- NEVER put <style>, @keyframes, CSS animations, <script>, or raster <image>/data:image inside svgMarkup.
- Use explicit semantic ids on every layer & animated container: <g id="Floor">, <g id="Shadows">, <g id="Plants">, <g id="Character"> (with sibling ids hairBack, face, hair, lCheek, rCheek, lEye, rEye, lBrow, rBrow, nose, mouth), furniture/equipment groups, foreground limbs AFTER desks/benches, and explicit id on any clipped sub-group.

=== 4. DECLARATIVE PART RIGGING (LIQUID-SMOOTH C1 CURVES) ===
- Return a "rig" JSON object referencing exact node paths/ids from your svgMarkup.
- Presets: breathe, sway, wag, nod, float, heartbeat, sparkle, blink (use 2-tuple at: [0.88, 0.94]), wince, pulse, shiver, drift, flash, grow, custom.
- Named C1 curves: sine, breathing, pendulum, organic, heartbeat, snap.
- Set baseAccentColor="${recipe.baseAccentColor}"${recipe.secondaryAccentColor ? `, secondaryAccentColor="${recipe.secondaryAccentColor}"` : ''}, and always provide a tight square faceViewBox centered on the character head when a character is present.`;
}
