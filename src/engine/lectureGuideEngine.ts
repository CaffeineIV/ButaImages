/**
 * Pure Deterministic Lecture PDF Companion Engine
 *
 * Orchestrates the Eyeless Cat mascot roaming across an interactive medical lecture PDF
 * (text bullet points + live interactive SVG diagrams):
 *  - Walks along margins or swoops via positive upward cubic Bezier arcs between points
 *  - Uses `cat-idle-pointing` for grounded text points and `cat-floating-pointing` for diagram callouts
 *  - Autonomously relaxes (curled nap, diagonal float stretch, big stretch, grooming, belly rub, yarn play)
 *  - Handles interactive hover perk-up & click reaction bursts with Sakuga VFX cues
 */

import type { PoseHoldZone } from './animationSetBaker';
import { getPoseHoldRateMul } from '../components/mascot/MascotController';

export interface LectureHotspot {
  id: string;
  indexLabel: string;
  title: string;
  category: 'diagram' | 'concept';
  /** Target point on the PDF sheet that the cat points toward (0..100%) */
  targetXPct: number;
  targetYPct: number;
  /** Where the cat stands or hovers next to the target (0..100%) */
  catXPct: number;
  catYPct: number;
  /** Direction the cat faces so its pointing paw aims straight at the target */
  facing: 'right' | 'left';
  /** True for aerial diagram callouts (`cat-floating-pointing`), false for seated text points (`cat-idle-pointing`) */
  preferFloat: boolean;
  /** Concise bite-sized tutor explanation spoken by the cat */
  explanation: string;
  /** Optional formula or clinical metric highlighted in the concept deck */
  formula?: string;
}

export interface LecturePageSpec {
  id: string;
  courseCode: string;
  lectureNumber: string;
  title: string;
  subtitle: string;
  diagramKind: 'alveolus' | 'elisa' | 'custom-notes';
  paramLabel: string;
  paramUnit: string;
  paramMin: number;
  paramMax: number;
  paramDefault: number;
  hotspots: LectureHotspot[];
  customLines?: string[];
}

export type CompanionMode = 'guided' | 'free-roam';

export type CompanionActivity =
  | 'traveling-walk'
  | 'traveling-float'
  | 'explaining-idle'
  | 'explaining-float'
  | 'relax-idle'
  | 'relax-curl-up'
  | 'relax-nap'
  | 'relax-wake'
  | 'relax-stretch'
  | 'relax-groom'
  | 'relax-yarn'
  | 'relax-study'
  | 'react-float-play'
  | 'react-float-stretch'
  | 'react-float-twirl'
  | 'react-belly-rub'
  | 'react-bat-swat'
  | 'react-curious'
  | 'react-purr'
  | 'react-startled';

export interface CompanionBezierTravel {
  x0: number;
  y0: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x3: number;
  y3: number;
  elapsedMs: number;
  durationMs: number;
  aerial: boolean;
}

export interface CompanionVfxPulse {
  type: 'hover-halo' | 'click-burst' | 'float-sparkle' | 'nap-zzz' | 'point-ping' | 'walk-puff';
  xPct: number;
  yPct: number;
  facing: 'left' | 'right';
}

export interface LectureCompanionState {
  pageIndex: number;
  activeHotspotIndex: number;
  mode: CompanionMode;
  autoAdvance: boolean;
  activity: CompanionActivity;
  clipId: string;
  frameIndex: number;
  frameAccum: number;
  /** Cat anchor position on the PDF sheet in percentage (0..100%) */
  xPct: number;
  yPct: number;
  facing: 'right' | 'left';
  /** Active travel path between lecture points or margin relaxation spots */
  travel: CompanionBezierTravel | null;
  /** Destination hotspot index once travel finishes (null when roaming to a relaxation spot) */
  pendingHotspotIndex: number | null;
  /** Activity to enter once travel finishes */
  pendingArrivalActivity: CompanionActivity;
  /** Time spent in the current activity (ms) */
  activityElapsedMs: number;
  /** Duration before auto-advancing or taking an autonomous break (ms) */
  activityDurationMs: number;
  /** Hover state over the cat */
  isHovered: boolean;
  /** Smooth hover spring elevation/scale boost [0..1] */
  hoverEnergy: number;
  /** Reaction cycle counter so repeated clicks produce varied charming responses */
  clickReactionIndex: number;
  /** Short speech bubble text shown near the cat */
  bubbleText: string;
  /** Subtle banking tilt in degrees while swooping across the page */
  bankDeg: number;
  /** Gentle bob offset in px while hovering */
  bobPx: number;
  /** Cooldown for ambient VFX wisps/Zzz */
  vfxTimerMs: number;
  /** Semantic VFX pulses emitted during the latest tick */
  lastVfxPulses: CompanionVfxPulse[];
  /** Total elapsed time (ms) */
  elapsedMs: number;
}

export const BUILTIN_LECTURE_PAGES: readonly LecturePageSpec[] = [
  {
    id: 'respiratory-gas-exchange',
    courseCode: 'MED-204',
    lectureNumber: 'Lecture 07',
    title: 'Alveolar Gas Exchange & Ventilation–Perfusion',
    subtitle: 'Diffusion kinetics across the blood–gas barrier and Bohr-shift oxygen delivery',
    diagramKind: 'alveolus',
    paramLabel: 'Alveolar PO₂',
    paramUnit: 'mmHg',
    paramMin: 55,
    paramMax: 135,
    paramDefault: 104,
    hotspots: [
      {
        id: 'alveolar-sac',
        indexLabel: '01',
        title: 'Type I Alveolar Wall & Surfactant Film',
        category: 'diagram',
        targetXPct: 36,
        targetYPct: 34,
        catXPct: 16,
        catYPct: 36,
        facing: 'right',
        preferFloat: true,
        explanation:
          'Type II pneumocytes secrete surfactant here, slashing surface tension so thin Type I sacs stay open for rapid diffusion.',
        formula: 'P = 2T / r  (Law of Laplace)',
      },
      {
        id: 'diffusion-barrier',
        indexLabel: '02',
        title: '0.5 µm Blood–Gas Diffusion Membrane',
        category: 'diagram',
        targetXPct: 56,
        targetYPct: 45,
        catXPct: 79,
        catYPct: 46,
        facing: 'left',
        preferFloat: true,
        explanation:
          'O₂ crosses into capillary RBCs while CO₂ exits 20× more solubly across this ultra-thin fused basement membrane.',
        formula: 'V_gas = (A / T) · D · (P₁ − P₂)',
      },
      {
        id: 'capillary-oxygenation',
        indexLabel: '03',
        title: 'Pulmonary Capillary Hemoglobin Loading',
        category: 'diagram',
        targetXPct: 67,
        targetYPct: 56,
        catXPct: 84,
        catYPct: 58,
        facing: 'left',
        preferFloat: true,
        explanation:
          'Within 0.25 seconds of transit, deoxygenated venous blood (40 mmHg) equilibrates to arterial PO₂ ≈ 100 mmHg.',
        formula: 'Hb + 4 O₂ ⇌ Hb(O₂)₄  (SaO₂ ≈ 98%)',
      },
      {
        id: 'ficks-law-note',
        indexLabel: '04',
        title: 'Clinical Takeaway: Edema Thickens T',
        category: 'concept',
        targetXPct: 34,
        targetYPct: 75,
        catXPct: 10,
        catYPct: 79,
        facing: 'right',
        preferFloat: false,
        explanation:
          'Interstitial pulmonary edema doubles barrier thickness T, slowing O₂ diffusion first during exercise before CO₂ rises.',
        formula: 'DLCO ↓ when barrier T ↑',
      },
      {
        id: 'vq-matching-note',
        indexLabel: '05',
        title: 'Hypoxic Pulmonary Vasoconstriction',
        category: 'concept',
        targetXPct: 36,
        targetYPct: 89,
        catXPct: 10,
        catYPct: 92,
        facing: 'right',
        preferFloat: false,
        explanation:
          'Poorly ventilated alveoli constrict local arterioles, redirecting capillary blood toward well-oxygenated lung units.',
        formula: 'Optimal V/Q ≈ 0.8',
      },
    ],
  },
  {
    id: 'humoral-elisa-assay',
    courseCode: 'MED-310',
    lectureNumber: 'Lecture 12',
    title: 'Humoral Immunity & Sandwich ELISA Kinetics',
    subtitle: 'High-affinity IgG epitope capture, enzyme amplification, and diagnostic thresholds',
    diagramKind: 'elisa',
    paramLabel: 'Antigen Load',
    paramUnit: 'ng/mL',
    paramMin: 5,
    paramMax: 120,
    paramDefault: 48,
    hotspots: [
      {
        id: 'capture-antibody',
        indexLabel: '01',
        title: 'Immobilized Capture IgG Well Floor',
        category: 'diagram',
        targetXPct: 34,
        targetYPct: 53,
        catXPct: 15,
        catYPct: 54,
        facing: 'right',
        preferFloat: true,
        explanation:
          'Monoclonal capture antibodies coat the polystyrene well, anchoring only the target viral antigen through its Fab groove.',
        formula: 'K_d = [Ab][Ag] / [Ab·Ag]',
      },
      {
        id: 'antigen-sandwich',
        indexLabel: '02',
        title: 'Dual-Epitope Sandwich Complex',
        category: 'diagram',
        targetXPct: 52,
        targetYPct: 41,
        catXPct: 76,
        catYPct: 42,
        facing: 'left',
        preferFloat: true,
        explanation:
          'A second HRP-conjugated detection antibody binds a distinct epitope on the captured antigen, locking specificity.',
        formula: 'Specificity > 99.2% (2 epitopes)',
      },
      {
        id: 'substrate-signal',
        indexLabel: '03',
        title: 'HRP Enzymatic Colorimetric Readout',
        category: 'diagram',
        targetXPct: 89,
        targetYPct: 28,
        catXPct: 82,
        catYPct: 38,
        facing: 'right',
        preferFloat: true,
        explanation:
          'Each HRP enzyme converts thousands of TMB substrate molecules into blue-gold chromogen measurable at 450 nm.',
        formula: 'A₄₅₀ ∝ [HRP·Ab·Ag]  (Beer–Lambert)',
      },
      {
        id: 'affinity-maturation',
        indexLabel: '04',
        title: 'Germinal Center Affinity Maturation',
        category: 'concept',
        targetXPct: 34,
        targetYPct: 77,
        catXPct: 10,
        catYPct: 80,
        facing: 'right',
        preferFloat: false,
        explanation:
          'Somatic hypermutation in B-cell dark zones refines Fab loops so secondary IgG responses bind 100× tighter than IgM.',
        formula: 'IgM (early) → IgG (high affinity)',
      },
      {
        id: 'hook-effect',
        indexLabel: '05',
        title: 'High-Dose Hook Effect Precaution',
        category: 'concept',
        targetXPct: 36,
        targetYPct: 90,
        catXPct: 10,
        catYPct: 93,
        facing: 'right',
        preferFloat: false,
        explanation:
          'Extreme excess antigen can saturate capture and detection antibodies separately—serial dilution reveals the true titer.',
        formula: 'Dilute 1:10 if signal plateaus',
      },
    ],
  },
];

export const LECTURE_REQUIRED_CLIP_IDS: readonly string[] = [
  'cat-walking-16f',
  'cat-walk-pivot',
  'cat-idle-pointing',
  'cat-floating',
  'cat-floating-loop',
  'cat-floating-and-curve',
  'cat-floating-pointing',
  'cat-floating-front-play',
  'cat-floating-front-stretch',
  'cat-floating-twirl',
  'cat-curl-up',
  'cat-curled-nap',
  'cat-wake-from-nap',
  'cat-stretching',
  'cat-grooming',
  'cat-idle-belly-rub',
  'cat-idle-bat-sway',
  'cat-playing-yarn-ball',
  'cat-idle-to-startled-jump',
  'cat-head-tilt-curious',
  'cat-happy-purr',
  'cat-cozy-reading',
];

type FloatingClickStep =
  | {
      kind: 'reaction';
      activity: CompanionActivity;
      clipId: string;
      durationMs: number;
      bubble: string;
    }
  | {
      kind: 'fly-away';
      bubble: string;
    };

const FLOATING_CLICK_REACTIONS: ReadonlyArray<FloatingClickStep> = [
  {
    kind: 'reaction',
    activity: 'react-float-twirl',
    clipId: 'cat-floating-twirl',
    durationMs: 2400,
    bubble: 'Wheee! Zero-gravity loop-de-loop!',
  },
  {
    kind: 'fly-away',
    bubble: 'Hehe! Catch me on the other side of the diagram!',
  },
  {
    kind: 'reaction',
    activity: 'react-float-play',
    clipId: 'cat-floating-front-play',
    durationMs: 2600,
    bubble: 'Yay! Quick zero-G brain-boost cheer!',
  },
  {
    kind: 'reaction',
    activity: 'react-float-stretch',
    clipId: 'cat-floating-front-stretch',
    durationMs: 3800,
    bubble: 'Biiig zero-gravity stretch—relax your shoulders too!',
  },
  {
    kind: 'fly-away',
    bubble: 'Zoom! Swooping across the page!',
  },
];

const GROUNDED_CLICK_REACTIONS: ReadonlyArray<{
  activity: CompanionActivity;
  clipId: string;
  durationMs: number;
  bubble: string;
}> = [
  {
    activity: 'react-purr',
    clipId: 'cat-happy-purr',
    durationMs: 3200,
    bubble: 'Purrrr~ Happy paw biscuits while we master this concept!',
  },
  {
    activity: 'react-curious',
    clipId: 'cat-head-tilt-curious',
    durationMs: 3000,
    bubble: 'Hmm? Wait—look closely at how that mechanism connects!',
  },
  {
    activity: 'react-belly-rub',
    clipId: 'cat-idle-belly-rub',
    durationMs: 3400,
    bubble: 'Purrr~ Belly rub unlocked! Ready to keep studying?',
  },
  {
    activity: 'react-bat-swat',
    clipId: 'cat-idle-bat-sway',
    durationMs: 2400,
    bubble: 'Boop! Pay extra close attention to this exam point!',
  },
  {
    activity: 'react-startled',
    clipId: 'cat-idle-to-startled-jump',
    durationMs: 1600,
    bubble: 'Eep! Pop quiz energy—let’s nail this note!',
  },
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function activityToClipId(activity: CompanionActivity): string {
  switch (activity) {
    case 'traveling-walk':
      return 'cat-walking-16f';
    case 'traveling-float':
      return 'cat-floating-and-curve';
    case 'explaining-idle':
      return 'cat-idle-pointing';
    case 'explaining-float':
      return 'cat-floating-pointing';
    case 'relax-idle':
      return 'cat-floating';
    case 'relax-curl-up':
      return 'cat-curl-up';
    case 'relax-nap':
      return 'cat-curled-nap';
    case 'relax-wake':
      return 'cat-wake-from-nap';
    case 'relax-stretch':
      return 'cat-stretching';
    case 'relax-groom':
      return 'cat-grooming';
    case 'relax-yarn':
      return 'cat-playing-yarn-ball';
    case 'relax-study':
      return 'cat-cozy-reading';
    case 'react-float-play':
      return 'cat-floating-front-play';
    case 'react-float-stretch':
      return 'cat-floating-front-stretch';
    case 'react-float-twirl':
      return 'cat-floating-twirl';
    case 'react-belly-rub':
      return 'cat-idle-belly-rub';
    case 'react-bat-swat':
      return 'cat-idle-bat-sway';
    case 'react-curious':
      return 'cat-head-tilt-curious';
    case 'react-purr':
      return 'cat-happy-purr';
    case 'react-startled':
      return 'cat-idle-to-startled-jump';
  }
}

export function isAerialCompanionActivity(activity: CompanionActivity): boolean {
  return (
    activity === 'traveling-float' ||
    activity === 'explaining-float' ||
    activity === 'relax-idle' ||
    activity === 'react-float-play' ||
    activity === 'react-float-stretch' ||
    activity === 'react-float-twirl'
  );
}

/**
 * Builds a positive upward arching Bezier travel path between two points on the PDF page.
 * Notice in screen/PDF percentage coordinates, UPWARD means smaller Y!
 */
export function buildCompanionBezierTravel(
  x0: number,
  y0: number,
  x3: number,
  y3: number,
  aerial: boolean,
): CompanionBezierTravel {
  const dx = x3 - x0;
  const dy = y3 - y0;
  const dist = Math.hypot(dx, dy);

  // Positive upward rainbow arch (negative Y delta in screen/PDF coordinates)
  const archUpPct = aerial ? clamp(10 + dist * 0.28, 10, 22) : clamp(2 + dist * 0.06, 2, 6);
  const cx1 = clamp(x0 + dx * 0.3, 8, 92);
  const cy1 = clamp(y0 + dy * 0.25 - archUpPct, 10, 94);
  const cx2 = clamp(x0 + dx * 0.72, 8, 92);
  const cy2 = clamp(y0 + dy * 0.75 - archUpPct * 0.85, 10, 94);

  const durationMs = aerial
    ? clamp(Math.round(620 + dist * 13), 650, 1450)
    : clamp(Math.round(540 + dist * 15), 580, 1550);

  return {
    x0,
    y0,
    cx1,
    cy1,
    cx2,
    cy2,
    x3: clamp(x3, 10, 90),
    y3: clamp(y3, 14, 94),
    elapsedMs: 0,
    durationMs,
    aerial,
  };
}

export function evaluateCompanionBezier(
  travel: CompanionBezierTravel,
  uRaw: number,
): { xPct: number; yPct: number; dx: number; dy: number } {
  const u = clamp(uRaw, 0, 1);
  // Smooth S-curve easing for elastic departure & soft arrival
  const e = u * u * (3 - 2 * u);
  const inv = 1 - e;
  const inv2 = inv * inv;
  const e2 = e * e;

  const xPct =
    inv2 * inv * travel.x0 +
    3 * inv2 * e * travel.cx1 +
    3 * inv * e2 * travel.cx2 +
    e2 * e * travel.x3;
  const yPct =
    inv2 * inv * travel.y0 +
    3 * inv2 * e * travel.cy1 +
    3 * inv * e2 * travel.cy2 +
    e2 * e * travel.y3;

  const dx =
    3 * inv2 * (travel.cx1 - travel.x0) +
    6 * inv * e * (travel.cx2 - travel.cx1) +
    3 * e2 * (travel.x3 - travel.cx2);
  const dy =
    3 * inv2 * (travel.cy1 - travel.y0) +
    6 * inv * e * (travel.cy2 - travel.cy1) +
    3 * e2 * (travel.y3 - travel.cy2);

  return { xPct, yPct, dx, dy };
}

export function createInitialLectureCompanionState(
  pages: readonly LecturePageSpec[] = BUILTIN_LECTURE_PAGES,
): LectureCompanionState {
  const firstPage = pages[0];
  const firstSpot = firstPage.hotspots[0];
  const initialActivity: CompanionActivity = firstSpot.preferFloat
    ? 'explaining-float'
    : 'explaining-idle';

  return {
    pageIndex: 0,
    activeHotspotIndex: 0,
    mode: 'guided',
    autoAdvance: true,
    activity: initialActivity,
    clipId: activityToClipId(initialActivity),
    frameIndex: 0,
    frameAccum: 0,
    xPct: firstSpot.catXPct,
    yPct: firstSpot.catYPct,
    facing: firstSpot.facing,
    travel: null,
    pendingHotspotIndex: null,
    pendingArrivalActivity: initialActivity,
    activityElapsedMs: 0,
    activityDurationMs: 6500,
    isHovered: false,
    hoverEnergy: 0,
    clickReactionIndex: 0,
    bubbleText: firstSpot.explanation,
    bankDeg: 0,
    bobPx: 0,
    vfxTimerMs: 0,
    lastVfxPulses: [],
    elapsedMs: 0,
  };
}

/**
 * Commands the cat to travel smoothly to a specific lecture point and point/explain it.
 */
export function commandGoToHotspot(
  state: LectureCompanionState,
  page: LecturePageSpec,
  hotspotIndex: number,
): LectureCompanionState {
  const clampedIdx = clamp(hotspotIndex, 0, Math.max(0, page.hotspots.length - 1));
  const spot = page.hotspots[clampedIdx];
  if (!spot) return state;

  const dist = Math.hypot(spot.catXPct - state.xPct, spot.catYPct - state.yPct);
  const arrivalActivity: CompanionActivity = spot.preferFloat
    ? 'explaining-float'
    : 'explaining-idle';

  // If already right next to the target, immediately switch into pointing!
  if (dist < 4) {
    return {
      ...state,
      activeHotspotIndex: clampedIdx,
      activity: arrivalActivity,
      clipId: activityToClipId(arrivalActivity),
      frameIndex: 0,
      frameAccum: 0,
      xPct: spot.catXPct,
      yPct: spot.catYPct,
      facing: spot.facing,
      travel: null,
      pendingHotspotIndex: null,
      pendingArrivalActivity: arrivalActivity,
      activityElapsedMs: 0,
      activityDurationMs: 6800,
      bubbleText: spot.explanation,
      bankDeg: 0,
      lastVfxPulses: [
        { type: 'point-ping', xPct: spot.targetXPct, yPct: spot.targetYPct, facing: spot.facing },
      ],
    };
  }

  // Float smoothly along an upward arc if heading to/from an aerial diagram point or big vertical jump!
  const needsAerial =
    spot.preferFloat ||
    isAerialCompanionActivity(state.activity) ||
    Math.abs(spot.catYPct - state.yPct) > 14;
  const travel = buildCompanionBezierTravel(
    state.xPct,
    state.yPct,
    spot.catXPct,
    spot.catYPct,
    needsAerial,
  );
  const travelActivity: CompanionActivity = needsAerial ? 'traveling-float' : 'traveling-walk';
  const travelFacing: 'right' | 'left' = spot.catXPct >= state.xPct ? 'right' : 'left';

  return {
    ...state,
    activeHotspotIndex: clampedIdx,
    activity: travelActivity,
    clipId: activityToClipId(travelActivity),
    frameIndex: 0,
    frameAccum: 0,
    facing: travelFacing,
    travel,
    pendingHotspotIndex: clampedIdx,
    pendingArrivalActivity: arrivalActivity,
    activityElapsedMs: 0,
    activityDurationMs: travel.durationMs,
    bubbleText: `Heading to ${spot.indexLabel}: ${spot.title}...`,
    lastVfxPulses: [
      {
        type: needsAerial ? 'float-sparkle' : 'walk-puff',
        xPct: state.xPct,
        yPct: state.yPct,
        facing: travelFacing,
      },
    ],
  };
}

/**
 * Triggers a cozy study-buddy break (nap on margin, stretch, groom, or yarn play).
 */
export type CompanionBreakKind =
  | 'nap'
  | 'stretch'
  | 'groom'
  | 'yarn'
  | 'float-play'
  | 'study'
  | 'curious'
  | 'purr';

export function commandCompanionBreak(
  state: LectureCompanionState,
  kind: CompanionBreakKind,
): LectureCompanionState {
  if (kind === 'nap') {
    // Walk or swoop down to the cozy bottom-right page margin before curling up
    const napX = 83;
    const napY = 91;
    const dist = Math.hypot(napX - state.xPct, napY - state.yPct);
    if (dist > 6) {
      const aerial = state.yPct < 78 || isAerialCompanionActivity(state.activity);
      const travel = buildCompanionBezierTravel(state.xPct, state.yPct, napX, napY, aerial);
      const travelAct: CompanionActivity = aerial ? 'traveling-float' : 'traveling-walk';
      return {
        ...state,
        activity: travelAct,
        clipId: activityToClipId(travelAct),
        frameIndex: 0,
        frameAccum: 0,
        facing: napX >= state.xPct ? 'right' : 'left',
        travel,
        pendingHotspotIndex: null,
        pendingArrivalActivity: 'relax-curl-up',
        activityElapsedMs: 0,
        activityDurationMs: travel.durationMs,
        bubbleText: 'Finding a cozy page margin for a quick catnap...',
        lastVfxPulses: [
          { type: 'float-sparkle', xPct: state.xPct, yPct: state.yPct, facing: state.facing },
        ],
      };
    }
    return {
      ...state,
      activity: 'relax-curl-up',
      clipId: activityToClipId('relax-curl-up'),
      frameIndex: 0,
      frameAccum: 0,
      travel: null,
      activityElapsedMs: 0,
      activityDurationMs: 1250,
      bubbleText: 'Curling up on the margin... Zzz',
      lastVfxPulses: [{ type: 'nap-zzz', xPct: state.xPct, yPct: state.yPct, facing: state.facing }],
    };
  }

  const map: Record<
    Exclude<CompanionBreakKind, 'nap'>,
    { act: CompanionActivity; dur: number; msg: string }
  > = {
    stretch: {
      act: isAerialCompanionActivity(state.activity) ? 'react-float-stretch' : 'relax-stretch',
      dur: 5800,
      msg: 'Ahhhh~ Deep relieving back-arch & front-bow stretch!',
    },
    groom: {
      act: 'relax-groom',
      dur: 3400,
      msg: 'Tidy paws make tidy lecture notes~',
    },
    yarn: {
      act: 'relax-yarn',
      dur: 3800,
      msg: 'Quick yarn-ball break while you review the diagram!',
    },
    'float-play': {
      act: 'react-float-play',
      dur: 3000,
      msg: 'Woohoo! You’re crushing this lecture!',
    },
    study: {
      act: 'relax-study',
      dur: 6800,
      msg: 'Flipping through the textbook together—let’s lock in these key details!',
    },
    curious: {
      act: 'react-curious',
      dur: 3400,
      msg: 'Hmm~ Head tilt! Why does that physiological curve shift right there?',
    },
    purr: {
      act: 'react-purr',
      dur: 3800,
      msg: 'Purrrr~ Cozy paw biscuits for awesome focus!',
    },
  };
  const chosen = map[kind];
  return {
    ...state,
    activity: chosen.act,
    clipId: activityToClipId(chosen.act),
    frameIndex: 0,
    frameAccum: 0,
    travel: null,
    activityElapsedMs: 0,
    activityDurationMs: chosen.dur,
    bubbleText: chosen.msg,
    lastVfxPulses: [
      { type: 'click-burst', xPct: state.xPct, yPct: state.yPct, facing: state.facing },
    ],
  };
}

/**
 * Interactive hover over the cat: perks him up with a luminous halo & sparkles.
 */
export function commandHoverCat(
  state: LectureCompanionState,
  hovered: boolean,
): LectureCompanionState {
  if (state.isHovered === hovered) return state;
  return {
    ...state,
    isHovered: hovered,
    lastVfxPulses: hovered
      ? [{ type: 'hover-halo', xPct: state.xPct, yPct: state.yPct, facing: state.facing }]
      : [],
  };
}

/**
 * Interactive click on the cat:
 * - While floating/aerial: triggers ONLY floating reactions (Zero-G Twirl, Float Play, Float Stretch)
 *   OR playfully darts/runs away across the top of the lecture sheet along a positive upward arc!
 * - While grounded: triggers ONLY grounded reactions (Purr, Curious, Belly Rub, Bat Swat, Startled).
 */
export function commandClickCat(state: LectureCompanionState): LectureCompanionState {
  if (isAerialCompanionActivity(state.activity)) {
    const step =
      FLOATING_CLICK_REACTIONS[state.clickReactionIndex % FLOATING_CLICK_REACTIONS.length];
    if (step.kind === 'fly-away') {
      const goRight = state.xPct < 50;
      const destX = goRight ? 82 : 16;
      const destY = clamp(state.yPct < 38 ? 48 : 30, 22, 58);
      const travel = buildCompanionBezierTravel(state.xPct, state.yPct, destX, destY, true);
      const travelFacing: 'right' | 'left' = destX >= state.xPct ? 'right' : 'left';
      return {
        ...state,
        activity: 'traveling-float',
        clipId: activityToClipId('traveling-float'),
        frameIndex: 0,
        frameAccum: 0,
        facing: travelFacing,
        travel,
        pendingHotspotIndex: null,
        pendingArrivalActivity: 'relax-idle',
        activityElapsedMs: 0,
        activityDurationMs: travel.durationMs,
        clickReactionIndex: state.clickReactionIndex + 1,
        bubbleText: step.bubble,
        hoverEnergy: 1,
        lastVfxPulses: [
          { type: 'click-burst', xPct: state.xPct, yPct: state.yPct, facing: travelFacing },
          { type: 'float-sparkle', xPct: state.xPct, yPct: state.yPct, facing: travelFacing },
        ],
      };
    }
    return {
      ...state,
      activity: step.activity,
      clipId: step.clipId,
      frameIndex: 0,
      frameAccum: 0,
      travel: null,
      activityElapsedMs: 0,
      activityDurationMs: step.durationMs,
      clickReactionIndex: state.clickReactionIndex + 1,
      bubbleText: step.bubble,
      hoverEnergy: 1,
      lastVfxPulses: [
        { type: 'click-burst', xPct: state.xPct, yPct: state.yPct, facing: state.facing },
      ],
    };
  }

  const reaction =
    GROUNDED_CLICK_REACTIONS[state.clickReactionIndex % GROUNDED_CLICK_REACTIONS.length];
  return {
    ...state,
    activity: reaction.activity,
    clipId: reaction.clipId,
    frameIndex: 0,
    frameAccum: 0,
    travel: null,
    activityElapsedMs: 0,
    activityDurationMs: reaction.durationMs,
    clickReactionIndex: state.clickReactionIndex + 1,
    bubbleText: reaction.bubble,
    hoverEnergy: 1,
    lastVfxPulses: [
      { type: 'click-burst', xPct: state.xPct, yPct: state.yPct, facing: state.facing },
    ],
  };
}

/**
 * Parses uploaded user lecture notes (.txt / .md / extracted text) into a live LecturePageSpec
 * with interactive hotspots down the page so the cat can walk and explain them!
 */
export function parseCustomLectureNotes(
  filename: string,
  rawText: string,
): LecturePageSpec {
  const cleanTitle = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Lecture Notes';
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•#\d.)\s]+/, '').trim())
    .filter((l) => l.length >= 10)
    .slice(0, 6);

  const fallbackLines =
    lines.length > 0
      ? lines
      : [
          'Key concept overview extracted from your uploaded lecture document.',
          'Review highlighted terminology and connect mechanisms to clinical outcomes.',
          'Click any bullet point on this page to have the Eyeless Cat point and explain it.',
        ];

  const hotspots: LectureHotspot[] = fallbackLines.map((line, i) => {
    const yPct = Math.round(24 + i * (64 / Math.max(1, fallbackLines.length - 1 || 1)));
    const preferFloat = i < 2;
    return {
      id: `custom-pt-${i + 1}`,
      indexLabel: String(i + 1).padStart(2, '0'),
      title: line.length > 44 ? `${line.slice(0, 42).trim()}...` : line,
      category: preferFloat ? 'diagram' : 'concept',
      targetXPct: 36,
      targetYPct: clamp(yPct, 22, 90),
      catXPct: i % 2 === 0 ? 14 : 83,
      catYPct: clamp(yPct + 2, 22, 92),
      facing: i % 2 === 0 ? 'right' : 'left',
      preferFloat,
      explanation: line,
    };
  });

  return {
    id: `custom-${Date.now()}`,
    courseCode: 'CUSTOM',
    lectureNumber: 'Uploaded Sheet',
    title: cleanTitle,
    subtitle: 'Interactive companion walkthrough generated from your uploaded notes',
    diagramKind: 'custom-notes',
    paramLabel: 'Focus Pace',
    paramUnit: '%',
    paramMin: 50,
    paramMax: 150,
    paramDefault: 100,
    hotspots,
    customLines: fallbackLines,
  };
}

/**
 * Pure deterministic tick advancing companion position, Bezier flight, frame animation,
 * hover spring, autonomous study-buddy breaks, and Sakuga VFX pulses.
 */
export function stepLectureCompanion(
  state: LectureCompanionState,
  dtMs: number,
  page: LecturePageSpec,
  clipMeta: Readonly<Record<string, { frameCount: number; fps: number; poseHolds?: PoseHoldZone[] }>>,
): LectureCompanionState {
  const safeDt = clamp(dtMs, 0, 100);
  if (safeDt <= 0) return state;

  const dtSec = safeDt / 1000;
  const nextElapsedMs = state.elapsedMs + safeDt;
  const pulses: CompanionVfxPulse[] = [];

  // Smooth hover energy spring (0..1)
  const targetHover = state.isHovered ? 1 : 0;
  const hoverEnergy = state.hoverEnergy + (targetHover - state.hoverEnergy) * Math.min(1, dtSec * 12);

  // Advance animation frames for the active clip (honoring relieving poseHolds slowdown!)
  const meta = clipMeta[state.clipId] ?? { frameCount: 12, fps: 12 };
  const totalFrames = Math.max(1, meta.frameCount);
  const fps = Math.max(4, meta.fps);
  const holdRateMul = meta.poseHolds
    ? getPoseHoldRateMul({ poseHolds: meta.poseHolds } as { poseHolds?: PoseHoldZone[] } as never, state.frameIndex)
    : 1;
  const accum = state.frameAccum + dtSec * fps * holdRateMul;
  const whole = Math.floor(accum);
  const nextAccum = accum - whole;
  const nextFrameIndex =
    state.activity === 'relax-curl-up' || state.activity === 'relax-wake'
      ? Math.min(totalFrames - 1, state.frameIndex + whole)
      : (state.frameIndex + whole) % totalFrames;

  let xPct = state.xPct;
  let yPct = state.yPct;
  let facing = state.facing;
  let bankDeg = state.bankDeg;
  let vfxTimerMs = state.vfxTimerMs + safeDt;
  const bobPx = isAerialCompanionActivity(state.activity)
    ? Math.sin(nextElapsedMs * 0.0032) * 5.5
    : 0;

  // 1. Active Bezier Travel between points
  if (state.travel) {
    const nextTravelElapsed = state.travel.elapsedMs + safeDt;
    const u = clamp(nextTravelElapsed / Math.max(1, state.travel.durationMs), 0, 1);
    const pos = evaluateCompanionBezier(state.travel, u);
    xPct = pos.xPct;
    yPct = pos.yPct;
    if (Math.abs(pos.dx) > 0.5) {
      facing = pos.dx >= 0 ? 'right' : 'left';
    }
    bankDeg = state.travel.aerial ? clamp((pos.dy / Math.max(15, Math.abs(pos.dx) + 20)) * 18, -14, 14) : 0;

    if (vfxTimerMs >= (state.travel.aerial ? 210 : 320)) {
      vfxTimerMs = 0;
      pulses.push({
        type: state.travel.aerial ? 'float-sparkle' : 'walk-puff',
        xPct,
        yPct,
        facing,
      });
    }

    if (u >= 1) {
      const arrivalAct = state.pendingArrivalActivity;
      const targetSpot =
        state.pendingHotspotIndex !== null ? page.hotspots[state.pendingHotspotIndex] : null;
      const activeSpot = page.hotspots[state.activeHotspotIndex] ?? null;
      const finalFacing: 'right' | 'left' = targetSpot
        ? targetSpot.facing
        : arrivalAct === 'explaining-float' || arrivalAct === 'explaining-idle'
          ? activeSpot
            ? activeSpot.targetXPct >= state.travel.x3
              ? 'right'
              : 'left'
            : facing
          : arrivalAct === 'relax-idle'
            ? state.travel.x3 >= 50
              ? 'left'
              : 'right'
            : facing;
      const arrivalDuration =
        arrivalAct === 'relax-curl-up'
          ? 1250
          : arrivalAct === 'explaining-float' || arrivalAct === 'explaining-idle'
            ? 6800
            : 3600;

      if (targetSpot) {
        pulses.push({
          type: 'point-ping',
          xPct: targetSpot.targetXPct,
          yPct: targetSpot.targetYPct,
          facing: finalFacing,
        });
      }

      return {
        ...state,
        activity: arrivalAct,
        clipId: activityToClipId(arrivalAct),
        frameIndex: 0,
        frameAccum: 0,
        xPct: state.travel.x3,
        yPct: state.travel.y3,
        facing: finalFacing,
        travel: null,
        pendingHotspotIndex: null,
        activityElapsedMs: 0,
        activityDurationMs: arrivalDuration,
        hoverEnergy,
        bubbleText:
          targetSpot?.explanation ??
          (arrivalAct === 'relax-curl-up' ? 'Curling up on the margin... Zzz' : state.bubbleText),
        bankDeg: 0,
        bobPx,
        vfxTimerMs: 0,
        lastVfxPulses: pulses,
        elapsedMs: nextElapsedMs,
      };
    }

    return {
      ...state,
      frameIndex: nextFrameIndex,
      frameAccum: nextAccum,
      xPct,
      yPct,
      facing,
      travel: { ...state.travel, elapsedMs: nextTravelElapsed },
      activityElapsedMs: state.activityElapsedMs + safeDt,
      hoverEnergy,
      bankDeg,
      bobPx,
      vfxTimerMs,
      lastVfxPulses: pulses,
      elapsedMs: nextElapsedMs,
    };
  }

  // 2. Stationary explaining, relaxing, or reaction state
  const nextActElapsed = state.activityElapsedMs + safeDt;
  bankDeg = state.bankDeg * Math.max(0, 1 - dtSec * 8);

  if (state.activity === 'relax-nap' && vfxTimerMs >= 1150) {
    vfxTimerMs = 0;
    pulses.push({ type: 'nap-zzz', xPct, yPct, facing });
  } else if (state.isHovered && vfxTimerMs >= 650) {
    vfxTimerMs = 0;
    pulses.push({ type: 'hover-halo', xPct, yPct, facing });
  }

  // Curl-up -> Curled Nap transition
  if (state.activity === 'relax-curl-up' && nextActElapsed >= state.activityDurationMs) {
    return {
      ...state,
      activity: 'relax-nap',
      clipId: activityToClipId('relax-nap'),
      frameIndex: 0,
      frameAccum: 0,
      activityElapsedMs: 0,
      activityDurationMs: 6500,
      hoverEnergy,
      bubbleText: 'Zzz... Click me or pick any point when you’re ready!',
      bankDeg: 0,
      bobPx: 0,
      vfxTimerMs: 0,
      lastVfxPulses: [{ type: 'nap-zzz', xPct, yPct, facing }],
      elapsedMs: nextElapsedMs,
    };
  }

  // Wake -> return to active hotspot
  if (state.activity === 'relax-wake' && nextActElapsed >= state.activityDurationMs) {
    const resumed = commandGoToHotspot(
      { ...state, hoverEnergy, elapsedMs: nextElapsedMs },
      page,
      state.activeHotspotIndex,
    );
    return resumed;
  }

  // After a click reaction or relaxation break finishes
  if (
    state.activity !== 'explaining-idle' &&
    state.activity !== 'explaining-float' &&
    state.activity !== 'relax-nap' &&
    nextActElapsed >= state.activityDurationMs
  ) {
    if (state.mode === 'free-roam') {
      // Cycle organically through cozy free-roam activities (study -> stretch -> yarn -> purr -> groom -> nap)
      const nextBreakCycle: CompanionBreakKind[] = [
        'study',
        'stretch',
        'yarn',
        'purr',
        'groom',
        'nap',
      ];
      const nextKind = nextBreakCycle[Math.floor(nextElapsedMs / 3500) % nextBreakCycle.length];
      return commandCompanionBreak(
        { ...state, hoverEnergy, elapsedMs: nextElapsedMs },
        nextKind,
      );
    }
    // In Guided mode, return smoothly to explaining the active hotspot!
    const spot = page.hotspots[state.activeHotspotIndex];
    if (spot) {
      return commandGoToHotspot(
        { ...state, hoverEnergy, elapsedMs: nextElapsedMs },
        page,
        state.activeHotspotIndex,
      );
    }
  }

  // Auto-advance in Guided mode when explaining finishes (paused while hovering so user can pet him!)
  if (
    state.mode === 'guided' &&
    state.autoAdvance &&
    !state.isHovered &&
    (state.activity === 'explaining-idle' || state.activity === 'explaining-float') &&
    nextActElapsed >= state.activityDurationMs
  ) {
    const nextIdx = (state.activeHotspotIndex + 1) % Math.max(1, page.hotspots.length);
    // After finishing the final point on the page, take a charming short stretch or nap break before looping!
    if (nextIdx === 0 && page.hotspots.length > 1) {
      return commandCompanionBreak(
        {
          ...state,
          activeHotspotIndex: 0,
          hoverEnergy,
          elapsedMs: nextElapsedMs,
        },
        state.clickReactionIndex % 2 === 0 ? 'stretch' : 'nap',
      );
    }
    return commandGoToHotspot(
      { ...state, hoverEnergy, elapsedMs: nextElapsedMs },
      page,
      nextIdx,
    );
  }

  return {
    ...state,
    frameIndex: nextFrameIndex,
    frameAccum: nextAccum,
    xPct,
    yPct,
    facing,
    activityElapsedMs: nextActElapsed,
    hoverEnergy,
    bankDeg,
    bobPx,
    vfxTimerMs,
    lastVfxPulses: pulses,
    elapsedMs: nextElapsedMs,
  };
}
