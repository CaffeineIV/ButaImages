import type {
  BakedAnimationClip,
  BakedClipPalette,
  BakedVectorFrame,
} from '../../engine/animationSetBaker';
import type { LocomotionAnimationSet } from './runningSet';
import heroManifestRaw from './heroManifest.json';

export type MascotClipGroup =
  | 'idle'
  | 'walking'
  | 'running'
  | 'gait'
  | 'jumping'
  | 'floating'
  | 'sleeping'
  | 'stealth'
  | 'actions';

export type LocomotionSlot =
  | 'transitionIn'
  | 'loop'
  | 'transitionOut'
  | 'idleToWalking'
  | 'walkingLoop'
  | 'walkingToIdle'
  | 'walkingToRunning'
  | 'runningToWalking'
  | 'idleToJumping'
  | 'jumpingLoop'
  | 'landing'
  | string;

export interface MascotClipSummary {
  id: string;
  file: string;
  group: MascotClipGroup;
  slot: LocomotionSlot;
  setId: string;
  name: string;
  role: BakedAnimationClip['role'];
  fps: number;
  frameCount: number;
  frameNumbers: number[];
  viewBox: string;
  palette: BakedClipPalette;
  byteSize: number;
  heroFrame: BakedVectorFrame;
}

export const MASCOT_CLIP_SUMMARIES = heroManifestRaw as unknown as MascotClipSummary[];

export const IDLE_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'idle');
export const WALKING_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'walking');
export const RUNNING_AND_GAIT_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter(
  (c) => c.group === 'running' || c.group === 'gait',
);
export const JUMPING_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'jumping');
export const FLOATING_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'floating');
export const SLEEPING_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'sleeping');
export const STEALTH_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'stealth');
export const ACTIONS_SET_SUMMARIES = MASCOT_CLIP_SUMMARIES.filter((c) => c.group === 'actions');

export const WALKING_LOOP_CLIP_ID = 'cat-walking-16f';

const CLIP_IMPORTERS: Record<string, () => Promise<{ default: unknown }>> = {
  // Core Locomotion (11 original curated clips)
  'cat-idle-to-walking': () => import('./idleToWalking.json'),
  'cat-walking-16f': () => import('./walking.json'),
  'cat-walking-to-idle': () => import('./walkingToIdle.json'),
  'cat-idle-to-running': () => import('./idleToRunning.json'),
  'cat-running-30fps': () => import('./running.json'),
  'cat-running-to-idle': () => import('./runningToIdle.json'),
  'cat-walking-to-running': () => import('./walkingToRunning.json'),
  'cat-running-to-walking': () => import('./runningToWalking.json'),
  'cat-idle-to-jumping': () => import('./idleToJumping.json'),
  'cat-jumping-cycle': () => import('./jumping.json'),
  'cat-landing': () => import('./landing.json'),

  // Idle family (8 clips)
  'cat-idle-standing': () => import('./idleStanding.json'),
  'cat-idle-pointing': () => import('./idlePointing.json'),
  'cat-head-tilt-curious': () => import('./headTiltCurious.json'),
  'cat-happy-purr': () => import('./happyPurr.json'),
  'cat-idle-bat-sway': () => import('./idleBatSway.json'),
  'cat-idle-belly-rub': () => import('./idleBellyRub.json'),
  'cat-idle-sneeze-shake': () => import('./idleSneezeShake.json'),
  'cat-idle-to-startled-jump': () => import('./idleToStartledJump.json'),

  // Walking & Running extras (4 clips including smooth 180-degree turnaround pivots)
  'cat-walk-pivot': () => import('./walkPivot.json'),
  'cat-run-pivot': () => import('./runPivot.json'),
  'cat-running-to-jumping': () => import('./runningToJumping.json'),
  'cat-running-to-seated-idle': () => import('./runningToSeatedIdle.json'),

  // Jumping & Landing extras (3 new)
  'cat-jumping-to-floating': () => import('./jumpingToFloating.json'),
  'cat-landing-to-walking': () => import('./landingToWalking.json'),
  'cat-landing-to-running': () => import('./landingToRunning.json'),

  // Floating family (16 clips including Float Walk (Front) & Float Walk -> Front Idle transition)
  'cat-idle-to-floating': () => import('./idleToFloating.json'),
  'cat-idle-to-floating-ascent': () => import('./idleToFloatingAscent.json'),
  'cat-idle-to-floating-stretch': () => import('./idleToFloatingStretch.json'),
  'cat-floating': () => import('./floating.json'),
  'cat-walk-front-small': () => import('./walkFrontSmall.json'),
  'cat-floating-loop': () => import('./floatingLoop.json'),
  'cat-float-walk-to-front': () => import('./floatWalkToFront.json'),
  'cat-floating-and-curve': () => import('./floatingAndCurve.json'),
  'cat-floating-c-stretch': () => import('./floatingCStretch.json'),
  'cat-floating-front-stretch': () => import('./floatingFrontStretch.json'),
  'cat-floating-front-play': () => import('./floatingFrontPlay.json'),
  'cat-floating-twirl': () => import('./floatingTwirl.json'),
  'cat-floating-pointing': () => import('./floatingPointing.json'),
  'cat-floating-to-idle': () => import('./floatingToIdle.json'),
  'cat-floating-to-idle-descent': () => import('./floatingToIdleDescent.json'),
  'cat-floating-to-running': () => import('./floatingToRunning.json'),

  // Sleeping family (3 new)
  'cat-curl-up': () => import('./curlUp.json'),
  'cat-curled-nap': () => import('./curledNap.json'),
  'cat-wake-from-nap': () => import('./wakeFromNap.json'),

  // Stealth family (4 new)
  'cat-idle-to-stealth': () => import('./idleToStealth.json'),
  'cat-stealth': () => import('./stealth.json'),
  'cat-stealth-to-idle': () => import('./stealthToIdle.json'),
  'cat-stealth-to-pouncing': () => import('./stealthToPouncing.json'),

  // Actions family (9 clips)
  'cat-grooming': () => import('./grooming.json'),
  'cat-hopping': () => import('./hopping.json'),
  'cat-playing-yarn-ball': () => import('./playingWithYarnBall.json'),
  'cat-cozy-reading': () => import('./cozyReading.json'),
  'cat-pouncing': () => import('./pouncing.json'),
  'cat-rolling-over': () => import('./rollingOver.json'),
  'cat-stretching': () => import('./stretching.json'),
  'cat-happy-happy': () => import('./happyHappy.json'),
  'cat-nya-dance': () => import('./nyaDance.json'),

  // Expressive 60fps Emotes & New Animations
  'cat-crying': () => import('./crying.json'),
  'cat-annoyed': () => import('./annoyed.json'),
  'cat-laughing': () => import('./laughing.json'),
  'cat-confused-meow': () => import('./confusedMeow.json'),
  'cat-page-builder': () => import('./pageBuilder.json'),
  'cat-page-builder-wrench': () => import('./pageBuilderWrench.json'),
  'cat-page-builder-screwdriver': () => import('./pageBuilderScrewdriver.json'),
  'cat-page-builder-saw': () => import('./pageBuilderSaw.json'),
  'cat-celebrate': () => import('./celebrate.json'),
  'cat-dizzy': () => import('./dizzy.json'),
  'cat-sleepy-yawn': () => import('./sleepyYawn.json'),
  'cat-peek-a-boo': () => import('./peekABoo.json'),
  'cat-proud-applause': () => import('./proudApplause.json'),
};

export const ACTION_CLIP_IDS: Record<
  'walk' | 'run' | 'jump' | 'float' | 'sleep' | 'stealth' | 'patrol',
  string[]
> = {
  walk: [
    'cat-idle-to-walking',
    'cat-walking-16f',
    'cat-walking-to-idle',
    'cat-running-to-walking',
    'cat-walk-pivot',
  ],
  run: [
    'cat-idle-to-running',
    'cat-running-30fps',
    'cat-running-to-idle',
    'cat-walking-to-running',
    'cat-running-to-walking',
    'cat-run-pivot',
  ],
  jump: [
    'cat-idle-to-jumping',
    'cat-running-to-jumping',
    'cat-jumping-cycle',
    'cat-landing',
    'cat-landing-to-walking',
    'cat-landing-to-running',
  ],
  float: [
    'cat-idle-to-floating',
    'cat-floating',
    'cat-walk-front-small',
    'cat-floating-loop',
    'cat-float-walk-to-front',
    'cat-floating-and-curve',
    'cat-floating-c-stretch',
    'cat-floating-front-stretch',
    'cat-floating-front-play',
    'cat-floating-pointing',
    'cat-floating-to-idle',
    'cat-floating-to-running',
    'cat-jumping-to-floating',
  ],
  sleep: ['cat-curl-up', 'cat-curled-nap', 'cat-wake-from-nap'],
  stealth: ['cat-idle-to-stealth', 'cat-stealth', 'cat-stealth-to-idle', 'cat-stealth-to-pouncing'],
  patrol: [
    'cat-idle-to-walking',
    'cat-walking-16f',
    'cat-walking-to-idle',
    'cat-walk-pivot',
    'cat-idle-to-running',
    'cat-running-30fps',
    'cat-running-to-idle',
    'cat-run-pivot',
    'cat-walking-to-running',
    'cat-running-to-walking',
    'cat-idle-to-jumping',
    'cat-jumping-cycle',
    'cat-landing',
  ],
};

const loadedClipCache = new Map<string, BakedAnimationClip>();
const inflightClipLoads = new Map<string, Promise<BakedAnimationClip>>();

export function getCachedMascotClip(id: string): BakedAnimationClip | undefined {
  return loadedClipCache.get(id);
}

export function hasMascotClipImporter(id: string): boolean {
  return Boolean(CLIP_IMPORTERS[id]);
}

export async function loadMascotClip(id: string): Promise<BakedAnimationClip> {
  const cached = loadedClipCache.get(id);
  if (cached) return cached;

  const existing = inflightClipLoads.get(id);
  if (existing) return existing;

  const importer = CLIP_IMPORTERS[id];
  if (!importer) {
    throw new Error(`Unknown mascot clip id: ${id}`);
  }

  const promise = importer()
    .then((mod) => {
      const clip = mod.default as BakedAnimationClip;
      loadedClipCache.set(id, clip);
      inflightClipLoads.delete(id);
      return clip;
    })
    .catch((err) => {
      inflightClipLoads.delete(id);
      throw err;
    });

  inflightClipLoads.set(id, promise);
  return promise;
}

export async function loadMascotClips(
  ids: readonly string[],
): Promise<Record<string, BakedAnimationClip>> {
  const uniqueIds = Array.from(new Set(ids)).filter((id) => Boolean(CLIP_IMPORTERS[id]));
  const clips = await Promise.all(uniqueIds.map((id) => loadMascotClip(id)));
  const out: Record<string, BakedAnimationClip> = {};
  for (const clip of clips) {
    out[clip.id] = clip;
  }
  return out;
}

export async function loadAllMascotClips(): Promise<Record<string, BakedAnimationClip>> {
  return loadMascotClips(MASCOT_CLIP_SUMMARIES.map((c) => c.id));
}

/**
 * Creates a lightweight 1-frame placeholder clip from the hero manifest for any slot
 * whose full JSON has not been fetched yet, ensuring the state machine and type contract
 * never receive undefined while clips hydrate asynchronously.
 */
function buildPlaceholderClip(summary: MascotClipSummary): BakedAnimationClip {
  return {
    id: summary.id,
    setId: summary.setId,
    name: summary.name,
    role: summary.role,
    subtitle: summary.name,
    fps: summary.fps,
    viewBox: summary.viewBox,
    viewWidth: 240,
    viewHeight: 150,
    canonicalFacing: 'right',
    moveSpeedPx:
      summary.group === 'running'
        ? 210
        : summary.group === 'jumping'
          ? 160
          : summary.group === 'stealth'
            ? 58
            : summary.group === 'floating'
              ? 65
              : 96,
    palette: summary.palette,
    sourceInfo: {
      originalWidth: 240,
      originalHeight: 150,
      originalBytes: summary.byteSize,
      gridRows: 1,
      gridCols: 1,
    },
    frames: [summary.heroFrame],
  };
}

const PLACEHOLDER_BY_ID: Readonly<Record<string, BakedAnimationClip>> = Object.fromEntries(
  MASCOT_CLIP_SUMMARIES.map((s) => [s.id, buildPlaceholderClip(s)]),
);

export function getClipOrPlaceholder(
  id: string,
  loaded: Readonly<Record<string, BakedAnimationClip>>,
): BakedAnimationClip | undefined {
  return loaded[id] ?? PLACEHOLDER_BY_ID[id];
}

export function buildLocomotionSetFromMap(
  loaded: Readonly<Record<string, BakedAnimationClip>>,
): LocomotionAnimationSet {
  const pick = (id: string): BakedAnimationClip => loaded[id] ?? PLACEHOLDER_BY_ID[id];
  return {
    id: 'locomotion',
    name: 'Locomotion Set',
    description:
      'Baked pure-SVG Idle, Walking, Running, Jumping, Floating, Sleeping, Stealth, and Action animation sets.',
    fps: 24,
    transitionIn: pick('cat-idle-to-running'),
    loop: pick('cat-running-30fps'),
    transitionOut: pick('cat-running-to-idle'),
    idleToWalking: pick('cat-idle-to-walking'),
    walkingLoop: pick('cat-walking-16f'),
    walkingToIdle: pick('cat-walking-to-idle'),
    walkingToRunning: pick('cat-walking-to-running'),
    runningToWalking: pick('cat-running-to-walking'),
    idleToJumping: pick('cat-idle-to-jumping'),
    jumpingLoop: pick('cat-jumping-cycle'),
    landing: pick('cat-landing'),
  };
}

export function computeClipByteSize(clip: BakedAnimationClip): number {
  let bytes = 0;
  for (const f of clip.frames) {
    bytes +=
      f.ink.length +
      f.coat.length +
      (f.shade?.length ?? 0) +
      (f.belly?.length ?? 0) +
      (f.ear?.length ?? 0) +
      (f.prop?.length ?? 0) +
      28;
  }
  return bytes;
}
