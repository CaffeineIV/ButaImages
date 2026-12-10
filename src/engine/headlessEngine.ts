import fs from 'node:fs';
import path from 'node:path';
import { BUILT_IN_SCENES } from '../data/scenes';
import {
  loadPureReferenceModule,
  REFERENCE_PACK_CATALOG,
} from '../data/references/catalog';
import {
  compileLottieToMedicalScene,
  type LottieDocument,
} from './compileLottieToRig';
import {
  normalizeRigForScene,
  parseSvgToScene,
  type RawAiRigInput,
} from './parseSvgToScene';
import { MOTION_CURVES } from './presets';
import { serializeRiggedSvg, type SerializeRigOptions } from './serializeRiggedSvg';
import type { PlayMode, PresetName, Rig, SceneNode } from './types';
import type { BackgroundMode, MedicalScene, VectorStyleId } from '../types/medicalSvg';
import {
  buildHeuristicRigForScene,
  detectDominantAccentHex,
  sanitizeExternalSvg,
} from '../../server/referenceProviders';
import { DEFAULT_SEEDED_LESSONS, STYLE_RECIPES } from './styleLearning';

export interface HeadlessSceneSummary {
  id: string;
  title: string;
  source: 'built-in' | 'reference-pack';
  category: string;
  icdReference: string;
  viewBox: string;
  defaultAccent?: string;
  trackCount?: number;
}

export interface HeadlessRenderOptions {
  accentColor?: string | null;
  speed?: number;
  fever?: number;
  vectorStyle?: VectorStyleId;
  backgroundMode?: BackgroundMode;
  mode?: PlayMode;
  extras?: boolean;
  scopeId?: string;
}

export interface HeadlessRenderResult {
  ok: true;
  svg: string;
  meta: {
    id: string;
    title: string;
    viewBox: string;
    bytes: number;
    nodeCount: number;
    trackCount: number;
    mode: PlayMode;
    speed: number;
    fever: number;
    accentColor: string | null;
    vectorStyle: VectorStyleId;
    backgroundMode: BackgroundMode;
  };
  rig: Rig;
}

const VALID_STYLES = new Set<VectorStyleId>(['flat-editorial', 'soft-clinical', 'line-art', 'high-contrast']);
const VALID_BG_MODES = new Set<BackgroundMode>(['detailed', 'simple', 'hidden']);
const VALID_PLAY_MODES = new Set<PlayMode>(['play', 'pause', 'frozen']);
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// Strict static allowlist mapping reference IDs to bundled JSON filenames (prevents path traversal)
const ALLOWLISTED_LOTTIE_FILES: Record<string, string> = {
  'ref-corona-sick': 'corona_virus_sick_160daf5c.json',
  'ref-doctor-welcoming': 'Doctor_welcoming_pacient_95d83891.json',
  'ref-cat-laughing': 'Cat_laughing_loudly._HahahahLOL_emojisticker_animation_226b7bcd.json',
  'ref-loader-cat': 'Loader_cat_f29c67a5.json',
};

export const PRESET_CATALOG: Array<{
  name: PresetName;
  defaultCurve: string;
  summary: string;
  params: string[];
}> = [
  { name: 'float', defaultCurve: 'sine', summary: 'Smooth vertical hovering glide', params: ['amp', 'x', 'dur', 'delay', 'ease'] },
  { name: 'drift', defaultCurve: 'sine', summary: 'Rising vapor/mist with gentle fade & expansion', params: ['amp', 'x', 'opacity', 'dur', 'ease'] },
  { name: 'sway', defaultCurve: 'pendulum', summary: 'C1-continuous harmonic pendulum rotation', params: ['amp', 'x', 'y', 'origin', 'dur', 'ease'] },
  { name: 'wag', defaultCurve: 'pendulum', summary: 'Lively asymmetric tail/ear/hand wag with harmonic crossings', params: ['amp', 'x', 'y', 'origin', 'dur', 'ease'] },
  { name: 'nod', defaultCurve: 'organic', summary: 'Gentle head nod combining micro-rotation and vertical dip', params: ['amp', 'y', 'origin', 'dur', 'ease'] },
  { name: 'breathe', defaultCurve: 'breathing', summary: 'Physiological 44/56 inhale-exhale expansion', params: ['amp', 'sx', 'sy', 'y', 'origin', 'dur', 'ease'] },
  { name: 'pulse', defaultCurve: 'sine', summary: 'Soft radial scale and opacity emphasis', params: ['amp', 'opacity', 'origin', 'dur', 'ease'] },
  { name: 'heartbeat', defaultCurve: 'heartbeat', summary: 'Physiological systolic/diastolic lub-dub double beat', params: ['amp', 'origin', 'dur', 'ease'] },
  { name: 'sparkle', defaultCurve: 'sine', summary: 'Twinkling float with subtle rotation & scale shimmer', params: ['amp', 'rot', 'y', 'opacity', 'origin', 'dur'] },
  { name: 'blink', defaultCurve: 'snap', summary: 'Natural rapid eyelid closure near cycle end', params: ['amp', 'at', 'y', 'origin', 'dur'] },
  { name: 'shiver', defaultCurve: 'sine', summary: 'Rapid clinical rigor micro-tremor', params: ['amp', 'rot', 'dur', 'fever'] },
  { name: 'flash', defaultCurve: 'steps(1, end)', summary: 'Crisp intermittent alert highlight', params: ['amp', 'opacity', 'dur'] },
  { name: 'wince', defaultCurve: 'organic', summary: 'Timed facial squint/grimace expression window', params: ['at', 'x', 'y', 'rot', 'sx', 'sy', 'dur'] },
  { name: 'grow', defaultCurve: 'sine', summary: 'Vertical bar/mercury column oscillation', params: ['amp', 'origin', 'dur'] },
  { name: 'custom', defaultCurve: 'sine', summary: 'Explicit CSS percentage keyframe map', params: ['frames', 'dur', 'delay', 'ease', 'origin'] },
];

export function sanitizeRenderOptions(input: HeadlessRenderOptions = {}): Required<
  Pick<SerializeRigOptions, 'speed' | 'fever' | 'vectorStyle' | 'backgroundMode' | 'mode' | 'extras' | 'scopeId'>
> & { accentColor: string | null } {
  const speed =
    typeof input.speed === 'number' && Number.isFinite(input.speed)
      ? Math.max(0.25, Math.min(4, input.speed))
      : 1;
  const fever =
    typeof input.fever === 'number' && Number.isFinite(input.fever)
      ? Math.max(0, Math.min(1, input.fever))
      : 0.5;
  const vectorStyle: VectorStyleId =
    input.vectorStyle && VALID_STYLES.has(input.vectorStyle)
      ? input.vectorStyle
      : 'soft-clinical';
  const backgroundMode: BackgroundMode =
    input.backgroundMode && VALID_BG_MODES.has(input.backgroundMode)
      ? input.backgroundMode
      : 'detailed';
  const mode: PlayMode =
    input.mode && VALID_PLAY_MODES.has(input.mode) ? input.mode : 'play';
  const accentColor =
    typeof input.accentColor === 'string' && HEX_COLOR_RE.test(input.accentColor.trim())
      ? input.accentColor.trim()
      : null;
  const extras = input.extras !== false;
  const scopeId =
    typeof input.scopeId === 'string' && input.scopeId.trim()
      ? input.scopeId.trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'mv'
      : 'mv';

  return { speed, fever, vectorStyle, backgroundMode, mode, accentColor, extras, scopeId };
}

function countSceneNodes(node: SceneNode): number {
  let total = 1;
  if (node.c) {
    for (const child of node.c) total += countSceneNodes(child);
  }
  return total;
}

export function listAllHeadlessScenes(): HeadlessSceneSummary[] {
  const builtIns: HeadlessSceneSummary[] = BUILT_IN_SCENES.map((s) => ({
    id: s.id,
    title: s.title,
    source: 'built-in',
    category: s.category,
    icdReference: s.icdReference,
    viewBox: s.viewBox,
    defaultAccent: s.rigged?.rig.baseAccentColor,
    trackCount: s.rigged?.rig.animations.length,
  }));

  const refs: HeadlessSceneSummary[] = REFERENCE_PACK_CATALOG.map((r) => ({
    id: r.id,
    title: r.title,
    source: 'reference-pack',
    category: r.category,
    icdReference: r.icdReference,
    viewBox: 'auto',
    defaultAccent: r.accentHex,
  }));

  return [...builtIns, ...refs];
}

const headlessSceneCache = new Map<string, MedicalScene>();

export async function loadHeadlessSceneById(
  id: string,
  workspaceRoot = process.cwd(),
): Promise<MedicalScene> {
  const cleanId = id.trim();
  const builtIn = BUILT_IN_SCENES.find((s) => s.id === cleanId);
  if (builtIn) return builtIn;

  const cached = headlessSceneCache.get(cleanId);
  if (cached) return cached;

  const refEntry = REFERENCE_PACK_CATALOG.find((r) => r.id === cleanId);
  if (!refEntry) {
    throw new Error(`Unknown scene ID "${cleanId}". Run "list" to inspect available scene IDs.`);
  }

  let loaded: MedicalScene;
  if (refEntry.loaderKind === 'pure-module') {
    loaded = await loadPureReferenceModule(cleanId);
  } else {
    const filename = ALLOWLISTED_LOTTIE_FILES[cleanId];
    if (!filename) {
      throw new Error(`No allowlisted Lottie file mapped for "${cleanId}".`);
    }
    const absPath = path.resolve(workspaceRoot, 'public', 'assets', 'aistudio', filename);
    const rawJson = fs.readFileSync(absPath, 'utf8');
    const doc = JSON.parse(rawJson) as LottieDocument;
    const compiled = compileLottieToMedicalScene(doc, {
      id: refEntry.id,
      title: refEntry.title,
      category: refEntry.category,
      icdReference: refEntry.icdReference,
      clinicalSummary: refEntry.clinicalSummary,
      sourceInspiration: 'Pure-Code Vector Compiler',
    });
    if (!compiled.ok) {
      throw new Error(compiled.result.error || `Failed to compile "${cleanId}".`);
    }
    loaded = compiled.scene;
  }

  headlessSceneCache.set(cleanId, loaded);
  return loaded;
}

export function serializeSceneToHeadlessResult(
  id: string,
  scene: SceneNode,
  rig: Rig,
  viewBox: string,
  options?: HeadlessRenderOptions,
): HeadlessRenderResult {
  const opts = sanitizeRenderOptions(options);
  const svg = serializeRiggedSvg(scene, rig, {
    ...opts,
    viewBox,
  });
  return {
    ok: true,
    svg,
    meta: {
      id,
      title: rig.title,
      viewBox,
      bytes: Buffer.byteLength(svg, 'utf8'),
      nodeCount: countSceneNodes(scene),
      trackCount: rig.animations.length,
      mode: opts.mode,
      speed: opts.speed,
      fever: opts.fever,
      accentColor: opts.accentColor,
      vectorStyle: opts.vectorStyle,
      backgroundMode: opts.backgroundMode,
    },
    rig,
  };
}

export async function renderHeadlessScene(
  id: string,
  options?: HeadlessRenderOptions,
  workspaceRoot = process.cwd(),
): Promise<HeadlessRenderResult> {
  const medScene = await loadHeadlessSceneById(id, workspaceRoot);
  if (!medScene.rigged) {
    throw new Error(`Scene "${id}" does not contain a rigged SceneNode graph.`);
  }
  return serializeSceneToHeadlessResult(
    medScene.id,
    medScene.rigged.scene,
    medScene.rigged.rig,
    medScene.viewBox,
    options,
  );
}

export function compileLottieHeadless(
  doc: LottieDocument,
  options?: HeadlessRenderOptions & { title?: string; id?: string },
): HeadlessRenderResult {
  const title = options?.title?.trim() || 'Compiled Lottie Vector';
  const id = options?.id?.trim() || 'compiled-lottie';
  const compiled = compileLottieToMedicalScene(doc, {
    id,
    title,
    category: 'AI Generated',
    sourceInspiration: 'Headless Lottie Compiler',
  });
  if (!compiled.ok) {
    throw new Error(compiled.result.error || 'Could not compile Lottie JSON into pure SVG.');
  }
  if (!compiled.scene.rigged) {
    throw new Error('Compiled Lottie scene did not produce a rigged SceneNode graph.');
  }
  return serializeSceneToHeadlessResult(
    compiled.scene.id,
    compiled.scene.rigged.scene,
    compiled.scene.rigged.rig,
    compiled.scene.viewBox,
    options,
  );
}

export function rigSvgHeadless(
  svgMarkup: string,
  options?: HeadlessRenderOptions & {
    title?: string;
    id?: string;
    rig?: RawAiRigInput;
  },
): HeadlessRenderResult {
  if (!svgMarkup || typeof svgMarkup !== 'string') {
    throw new Error('svgMarkup must be a non-empty SVG string.');
  }
  if (svgMarkup.length > 2_000_000) {
    throw new Error('svgMarkup exceeds the 2MB limit.');
  }

  const sanitized = sanitizeExternalSvg(svgMarkup);
  const parsed = parseSvgToScene(sanitized);
  if (!parsed.valid || !parsed.scene) {
    throw new Error(parsed.warnings.join('; ') || 'Could not parse SVG markup into a SceneNode graph.');
  }

  const title = options?.title?.trim() || 'Rigged Vector Illustration';
  const id = options?.id?.trim() || 'rigged-svg';

  const hasExplicitRig =
    options?.rig &&
    typeof options.rig === 'object' &&
    Array.isArray(options.rig.animations) &&
    options.rig.animations.length > 0;

  const rig: Rig = hasExplicitRig
    ? normalizeRigForScene(
        parsed.scene,
        {
          ...options.rig,
          baseAccentColor:
            options.rig?.baseAccentColor || detectDominantAccentHex(parsed.scene),
        },
        title,
        'Headless Custom Rig',
      )
    : buildHeuristicRigForScene(parsed.scene, title, 'Headless Auto-Rigged');

  return serializeSceneToHeadlessResult(id, parsed.scene, rig, parsed.viewBox, options);
}

export function getAgentSchema() {
  return {
    name: 'medvector-headless',
    version: '1.0.0',
    description:
      'Zero-UI pure-code SVG + CSS animation engine for coding agents (OpenCode, Codex, Claude Code). Outputs standalone animated SVG files with zero external runtime or raster dependencies.',
    cli: {
      command: 'npx tsx scripts/medvector.ts',
      npmScript: 'npm run medvector --',
      subcommands: [
        'list [--json]',
        'presets [--json]',
        'schema',
        'render <scene-id> [--accent #hex] [--speed 1.0] [--fever 0.5] [--style soft-clinical|flat-editorial|line-art|high-contrast] [--bg detailed|simple|hidden] [--frozen] [--out file.svg] [--json]',
        'compile-lottie <file.json | -> [--title "..."] [--speed 1.0] [--accent #hex] [--frozen] [--out file.svg] [--json]',
        'rig-svg <file.svg | -> [--rig rig.json] [--title "..."] [--speed 1.0] [--accent #hex] [--frozen] [--out file.svg] [--json]',
        'compose <spec.json | -> [--out file.svg] [--json]',
      ],
    },
    httpApi: {
      baseUrl: '/api/v1',
      endpoints: [
        { method: 'GET', path: '/api/v1/schema', description: 'Machine-readable tool, curve, preset, and scene schema' },
        { method: 'GET', path: '/api/v1/scenes', description: 'List all built-in and reference scenes, presets, and motion curves' },
        { method: 'POST', path: '/api/v1/render', body: '{ sceneId, accentColor?, speed?, fever?, vectorStyle?, backgroundMode?, mode?, format?: "json"|"svg" }' },
        { method: 'POST', path: '/api/v1/compile-lottie', body: '{ lottieJson, title?, options?, format?: "json"|"svg" }' },
        { method: 'POST', path: '/api/v1/rig-svg', body: '{ svgMarkup, rig?, title?, options?, format?: "json"|"svg" }' },
        { method: 'GET', path: '/api/v1/style-memory', description: 'Inspect learned visual craft rules, verified exemplars, and active style recipes' },
        { method: 'POST', path: '/api/v1/learn', body: '{ action: "rule"|"upvote"|"exemplar", rule?, avoid?, recipeId?, lessonId?, sceneId?, title?, svgMarkup?, rig? }' },
        { method: 'DELETE', path: '/api/v1/style-memory/:id', description: 'Remove a learned visual rule from persistent style memory' },
        { method: 'POST', path: '/api/v1/audit', body: '{ svgMarkup, rig?, recipeId? }' },
      ],
    },
    styleRecipes: STYLE_RECIPES,
    defaultLessons: DEFAULT_SEEDED_LESSONS,
    curves: MOTION_CURVES,
    presets: PRESET_CATALOG,
    scenes: listAllHeadlessScenes(),
  };
}
