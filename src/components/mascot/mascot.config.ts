import type {
  MascotAnimationDefinition,
  MascotAnimationName,
  MascotTransitionStep,
  PersistentAnimationName,
  ReactionAnimationName,
  TemporaryActionName,
} from './mascot.types';

export const IDLE_LOADER_CLIP_ID = 'idle-loader-cat';

export const MASCOT_ANIMATIONS: Readonly<Record<MascotAnimationName, MascotAnimationDefinition>> = {
  // ── PERSISTENT STATES (loop continuously until switched) ──
  idle: {
    name: 'idle',
    label: 'Idle (Loader Cat)',
    category: 'persistent',
    clipId: IDLE_LOADER_CLIP_ID,
    priority: 1,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'idle-standing': {
    name: 'idle-standing',
    label: 'Idle Standing',
    category: 'persistent',
    clipId: 'cat-idle-standing',
    priority: 1,
    interruptible: true,
    moveSpeedPx: 0,
  },
  pointing: {
    name: 'pointing',
    label: 'Pointing Loop',
    category: 'persistent',
    clipId: 'cat-idle-pointing',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
  },
  walk: {
    name: 'walk',
    label: 'Walking',
    category: 'persistent',
    clipId: 'cat-walking-16f',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 98,
  },
  run: {
    name: 'run',
    label: 'Running',
    category: 'persistent',
    clipId: 'cat-running-30fps',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 245,
  },
  float: {
    name: 'float',
    label: 'Floating Walk',
    category: 'persistent',
    clipId: 'cat-floating-loop',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 92,
    hoverLiftPx: 74,
  },
  'float-front': {
    name: 'float-front',
    label: 'Idle Floating (Front)',
    category: 'persistent',
    clipId: 'cat-floating',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'float-walk-front': {
    name: 'float-walk-front',
    label: 'Float Walk (Front)',
    category: 'persistent',
    clipId: 'cat-walk-front-small',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 68,
    hoverLiftPx: 76,
  },
  'float-pointing': {
    name: 'float-pointing',
    label: 'Float Pointing Loop',
    category: 'persistent',
    clipId: 'cat-floating-pointing',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'float-curve': {
    name: 'float-curve',
    label: 'Floating Leap',
    category: 'persistent',
    clipId: 'cat-floating-and-curve',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 145,
    hoverLiftPx: 80,
  },
  'float-c-stretch': {
    name: 'float-c-stretch',
    label: 'Floating Stretch',
    category: 'persistent',
    clipId: 'cat-floating-c-stretch',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'yarn-ball': {
    name: 'yarn-ball',
    label: 'Yarn Ball Loop',
    category: 'persistent',
    clipId: 'cat-playing-yarn-ball',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
  },
  studying: {
    name: 'studying',
    label: 'Cozy Studying',
    category: 'persistent',
    clipId: 'cat-cozy-reading',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
  },
  stealth: {
    name: 'stealth',
    label: 'Stealth Prowl',
    category: 'persistent',
    clipId: 'cat-stealth',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 62,
  },
  sleep: {
    name: 'sleep',
    label: 'Curled Nap',
    category: 'persistent',
    clipId: 'cat-curled-nap',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'page-builder': {
    name: 'page-builder',
    label: 'Page Builder',
    category: 'persistent',
    clipId: 'cat-page-builder',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 88,
  },

  // ── TEMPORARY ONE-SHOT ACTIONS (return automatically to previous persistent state) ──
  jump: {
    name: 'jump',
    label: 'Jumping',
    category: 'temporary',
    clipId: 'cat-jumping-cycle',
    priority: 3,
    interruptible: false,
    moveSpeedPx: 325,
  },
  hop: {
    name: 'hop',
    label: 'Playful Hopping',
    category: 'temporary',
    clipId: 'cat-hopping',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 105,
  },
  pounce: {
    name: 'pounce',
    label: 'Pouncing',
    category: 'temporary',
    clipId: 'cat-pouncing',
    priority: 4,
    interruptible: false,
    moveSpeedPx: 125,
  },
  stretch: {
    name: 'stretch',
    label: 'Big Stretch',
    category: 'temporary',
    clipId: 'cat-stretching',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  groom: {
    name: 'groom',
    label: 'Grooming',
    category: 'temporary',
    clipId: 'cat-grooming',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'roll-over': {
    name: 'roll-over',
    label: 'Rolling Over',
    category: 'temporary',
    clipId: 'cat-rolling-over',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'play-yarn': {
    name: 'play-yarn',
    label: 'Playing with Yarn Ball',
    category: 'temporary',
    clipId: 'cat-playing-yarn-ball',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'walk-pivot': {
    name: 'walk-pivot',
    label: 'Walk C-Pivot',
    category: 'temporary',
    clipId: 'cat-walk-pivot',
    priority: 3,
    interruptible: false,
    moveSpeedPx: 42,
    flipsOnComplete: true,
  },
  'run-pivot': {
    name: 'run-pivot',
    label: 'Run C-Pivot',
    category: 'temporary',
    clipId: 'cat-run-pivot',
    priority: 3,
    interruptible: false,
    moveSpeedPx: 108,
    flipsOnComplete: true,
  },
  'bat-sway': {
    name: 'bat-sway',
    label: 'Bat Swat',
    category: 'temporary',
    clipId: 'cat-idle-bat-sway',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'belly-rub': {
    name: 'belly-rub',
    label: 'Belly Rub',
    category: 'temporary',
    clipId: 'cat-idle-belly-rub',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  curious: {
    name: 'curious',
    label: 'Curious Head Tilt',
    category: 'temporary',
    clipId: 'cat-head-tilt-curious',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  purr: {
    name: 'purr',
    label: 'Happy Purr & Knead',
    category: 'temporary',
    clipId: 'cat-happy-purr',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  study: {
    name: 'study',
    label: 'Cozy Studying',
    category: 'temporary',
    clipId: 'cat-cozy-reading',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'float-leap': {
    name: 'float-leap',
    label: 'Floating Leap',
    category: 'temporary',
    clipId: 'cat-floating-and-curve',
    priority: 4,
    interruptible: false,
    moveSpeedPx: 185,
    hoverLiftPx: 78,
  },
  'float-stretch': {
    name: 'float-stretch',
    label: 'Floating Stretch',
    category: 'temporary',
    clipId: 'cat-floating-c-stretch',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'float-front-stretch': {
    name: 'float-front-stretch',
    label: 'Float Stretch (Front)',
    category: 'temporary',
    clipId: 'cat-floating-front-stretch',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'float-front-play': {
    name: 'float-front-play',
    label: 'Float Play (Front)',
    category: 'temporary',
    clipId: 'cat-floating-front-play',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  'float-twirl': {
    name: 'float-twirl',
    label: 'Float Twirl (Joy)',
    category: 'temporary',
    clipId: 'cat-floating-twirl',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 78,
  },
  'idle-point': {
    name: 'idle-point',
    label: 'Idle Pointing',
    category: 'temporary',
    clipId: 'cat-idle-pointing',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'float-point': {
    name: 'float-point',
    label: 'Float Pointing',
    category: 'temporary',
    clipId: 'cat-floating-pointing',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
    hoverLiftPx: 76,
  },
  laughing: {
    name: 'laughing',
    label: 'Laughing Hard',
    category: 'temporary',
    clipId: 'cat-laughing',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  confused: {
    name: 'confused',
    label: 'Confused Meow',
    category: 'temporary',
    clipId: 'cat-confused-meow',
    priority: 3,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'happy-happy': {
    name: 'happy-happy',
    label: 'Happy Happy Bounce',
    category: 'temporary',
    clipId: 'cat-happy-happy',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'nya-dance': {
    name: 'nya-dance',
    label: 'Nya Cat Dance',
    category: 'temporary',
    clipId: 'cat-nya-dance',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },

  // ── REACTIONS (higher priority expressive bursts that return to previous persistent state) ──
  'sneeze-shake': {
    name: 'sneeze-shake',
    label: 'Sneeze & Shake',
    category: 'reaction',
    clipId: 'cat-idle-sneeze-shake',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'startled-jump': {
    name: 'startled-jump',
    label: 'Startled Jump',
    category: 'reaction',
    clipId: 'cat-idle-to-startled-jump',
    priority: 5,
    interruptible: false,
    moveSpeedPx: 34,
  },
  crying: {
    name: 'crying',
    label: 'Crying Sad Sob',
    category: 'reaction',
    clipId: 'cat-crying',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  annoyed: {
    name: 'annoyed',
    label: 'Annoyed Grumpy Puff',
    category: 'reaction',
    clipId: 'cat-annoyed',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  celebrate: {
    name: 'celebrate',
    label: 'Celebration Cheer',
    category: 'reaction',
    clipId: 'cat-celebrate',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  dizzy: {
    name: 'dizzy',
    label: 'Dizzy Wobble',
    category: 'reaction',
    clipId: 'cat-dizzy',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'sleepy-yawn': {
    name: 'sleepy-yawn',
    label: 'Sleepy Yawn & Stretch',
    category: 'reaction',
    clipId: 'cat-sleepy-yawn',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'peek-a-boo': {
    name: 'peek-a-boo',
    label: 'Peek-a-Boo Edge Curious',
    category: 'reaction',
    clipId: 'cat-peek-a-boo',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
  'proud-applause': {
    name: 'proud-applause',
    label: 'Proud Applause',
    category: 'reaction',
    clipId: 'cat-proud-applause',
    priority: 4,
    interruptible: true,
    moveSpeedPx: 0,
  },
};

export const PERSISTENT_ANIMATION_LIST: PersistentAnimationName[] = [
  'idle',
  'pointing',
  'walk',
  'run',
  'float',
  'yarn-ball',
  'studying',
  'stealth',
  'sleep',
  'page-builder',
];

export const TEMPORARY_ACTION_LIST: TemporaryActionName[] = [
  'jump',
  'pounce',
  'stretch',
  'groom',
  'roll-over',
  'hop',
  'bat-sway',
  'belly-rub',
  'curious',
  'purr',
  'study',
  'walk-pivot',
  'play-yarn',
  'float-leap',
  'float-stretch',
  'float-front-stretch',
  'float-front-play',
  'float-twirl',
  'idle-point',
  'float-point',
  'laughing',
  'confused',
  'happy-happy',
  'nya-dance',
];

export const REACTION_ANIMATION_LIST: ReactionAnimationName[] = [
  'sneeze-shake',
  'startled-jump',
  'crying',
  'annoyed',
  'celebrate',
  'dizzy',
  'sleepy-yawn',
  'peek-a-boo',
  'proud-applause',
];

export function isFloatAnimation(name: MascotAnimationName): boolean {
  return (
    name === 'float' ||
    name === 'float-front' ||
    name === 'float-walk-front' ||
    name === 'float-pointing' ||
    name === 'float-curve' ||
    name === 'float-c-stretch' ||
    name === 'float-leap' ||
    name === 'float-stretch' ||
    name === 'float-front-stretch' ||
    name === 'float-front-play' ||
    name === 'float-twirl' ||
    name === 'float-point'
  );
}

function isIdleLike(name: PersistentAnimationName): boolean {
  return (
    name === 'idle' ||
    name === 'idle-standing' ||
    name === 'pointing' ||
    name === 'yarn-ball' ||
    name === 'studying'
  );
}

/**
 * Resolves the exact transition clip chain when moving from one persistent state to another.
 * Uses every baked transition sheet in CaffeineIV/myC4t!
 */
export function resolvePersistentTransitionChain(
  from: PersistentAnimationName,
  to: PersistentAnimationName,
): MascotTransitionStep[] {
  if (from === to) return [];

  // Smooth aerial turn between side Floating Walk / Leap and front-facing Float Idle / Float Walk (Front) / Float Pointing!
  if (
    (from === 'float' || from === 'float-curve') &&
    (to === 'float-front' || to === 'float-walk-front' || to === 'float-pointing')
  ) {
    return [
      {
        clipId: 'cat-float-walk-to-front',
        label: 'Float Walk to Front Idle',
        moveSpeedPx: 22,
      },
    ];
  }
  if (
    (from === 'float-front' || from === 'float-walk-front' || from === 'float-pointing') &&
    (to === 'float' || to === 'float-curve')
  ) {
    return [
      {
        clipId: 'cat-float-walk-to-front',
        label: 'Front Idle to Float Walk',
        moveSpeedPx: 22,
        reverse: true,
        startFrameIndex: 11,
      },
    ];
  }

  // Switching between other floating persistent states (e.g. float-front <-> float-walk-front) is instant & airborne
  if (isFloatAnimation(from) && isFloatAnimation(to)) return [];

  // Yarn ball & Page Builder enter/exit cleanly via Idle when coming from moving/sleeping/floating states
  if (to === 'yarn-ball' || to === 'page-builder') {
    if (isIdleLike(from) || from === 'walk') return [];
    return resolvePersistentTransitionChain(from, 'idle');
  }
  if (from === 'yarn-ball' || from === 'page-builder') {
    if (to === 'idle' || to === 'idle-standing' || to === 'walk') return [];
    return resolvePersistentTransitionChain('idle', to);
  }

  // Direct locomotion & posture transitions
  if (isIdleLike(from) && to === 'walk') {
    return [{ clipId: 'cat-idle-to-walking', label: 'Idle to Walking', moveSpeedPx: 55 }];
  }
  if (from === 'walk' && isIdleLike(to)) {
    return [{ clipId: 'cat-walking-to-idle', label: 'Walking to Idle', moveSpeedPx: 45 }];
  }
  if (isIdleLike(from) && to === 'run') {
    return [{ clipId: 'cat-idle-to-running', label: 'Idle to Running', moveSpeedPx: 145 }];
  }
  if (from === 'run' && isIdleLike(to)) {
    return [{ clipId: 'cat-running-to-idle', label: 'Running to Idle', moveSpeedPx: 85 }];
  }
  if (from === 'walk' && to === 'run') {
    return [{ clipId: 'cat-walking-to-running', label: 'Walking to Running', moveSpeedPx: 170 }];
  }
  if (from === 'run' && to === 'walk') {
    return [{ clipId: 'cat-running-to-walking', label: 'Running to Walking', moveSpeedPx: 145 }];
  }

  // Floating transitions
  if (isIdleLike(from) && to === 'float-c-stretch') {
    return [
      {
        clipId: 'cat-idle-to-floating-stretch',
        label: 'Idle to Float C-Stretch',
        moveSpeedPx: 0,
      },
    ];
  }
  if (isIdleLike(from) && isFloatAnimation(to)) {
    return [{ clipId: 'cat-idle-to-floating', label: 'Idle to Floating', moveSpeedPx: 0 }];
  }
  if (isFloatAnimation(from) && isIdleLike(to)) {
    return [{ clipId: 'cat-floating-to-idle', label: 'Floating to Idle', moveSpeedPx: 0 }];
  }
  if (isFloatAnimation(from) && to === 'run') {
    return [{ clipId: 'cat-floating-to-running', label: 'Floating to Running', moveSpeedPx: 195 }];
  }
  if (isFloatAnimation(from) && to === 'walk') {
    return [
      { clipId: 'cat-floating-to-idle-descent', label: 'Floating Descent', moveSpeedPx: 0 },
      { clipId: 'cat-idle-to-walking', label: 'Idle to Walking', moveSpeedPx: 55 },
    ];
  }

  // Sleeping transitions
  if (isIdleLike(from) && to === 'sleep') {
    return [{ clipId: 'cat-curl-up', label: 'Curl Up', moveSpeedPx: 0 }];
  }
  if (from === 'sleep' && isIdleLike(to)) {
    return [{ clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 }];
  }
  if (from === 'sleep') {
    return [
      { clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 },
      ...resolvePersistentTransitionChain('idle', to),
    ];
  }
  if (to === 'sleep') {
    return [
      ...resolvePersistentTransitionChain(from, 'idle'),
      { clipId: 'cat-curl-up', label: 'Curl Up', moveSpeedPx: 0 },
    ];
  }

  // Stealth transitions
  if (isIdleLike(from) && to === 'stealth') {
    return [{ clipId: 'cat-idle-to-stealth', label: 'Idle to Stealth', moveSpeedPx: 35 }];
  }
  if (from === 'stealth' && isIdleLike(to)) {
    return [{ clipId: 'cat-stealth-to-idle', label: 'Stealth to Idle', moveSpeedPx: 0 }];
  }
  if (from === 'stealth' && to === 'run') {
    return [{ clipId: 'cat-stealth-to-pouncing', label: 'Stealth to Pounce', moveSpeedPx: 145 }];
  }
  if (from === 'stealth') {
    return [
      { clipId: 'cat-stealth-to-idle', label: 'Stealth to Idle', moveSpeedPx: 0 },
      ...resolvePersistentTransitionChain('idle', to),
    ];
  }
  if (to === 'stealth') {
    return [
      ...resolvePersistentTransitionChain(from, 'idle'),
      { clipId: 'cat-idle-to-stealth', label: 'Idle to Stealth', moveSpeedPx: 35 },
    ];
  }

  // Walk/Run -> Float via jumping-to-floating
  if ((from === 'walk' || from === 'run') && isFloatAnimation(to)) {
    return [
      { clipId: 'cat-jumping-to-floating', label: 'Jumping to Floating', moveSpeedPx: 125 },
    ];
  }

  return [];
}

/**
 * Resolves the exact clip chain for a temporary action or reaction given the current persistent state.
 */
export function resolveActionClipChain(
  action: TemporaryActionName | ReactionAnimationName,
  fromPersistent: PersistentAnimationName,
): MascotTransitionStep[] {
  // Contextual aerial actions when already floating!
  if (action === 'stretch' && isFloatAnimation(fromPersistent)) {
    if (fromPersistent === 'float-front' || fromPersistent === 'float-walk-front') {
      return [
        {
          clipId: 'cat-floating-front-stretch',
          label: 'Float Stretch (Front)',
          moveSpeedPx: 0,
          repeatSection: { startFrac: 0.25, endFrac: 0.66, count: 2, pingPong: true },
        },
      ];
    }
    return [
      {
        clipId: 'cat-floating-c-stretch',
        label: 'Floating Stretch',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.18, endFrac: 0.62, count: 2, pingPong: true },
      },
    ];
  }

  if (
    action === 'float-stretch' ||
    action === 'float-front-stretch' ||
    action === 'float-front-play' ||
    action === 'float-twirl' ||
    action === 'float-point'
  ) {
    const steps: MascotTransitionStep[] = [];
    if (!isFloatAnimation(fromPersistent)) {
      if (fromPersistent === 'sleep') {
        steps.push({ clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 });
      }
      steps.push(
        fromPersistent === 'walk' || fromPersistent === 'run'
          ? { clipId: 'cat-jumping-to-floating', label: 'Jumping to Floating', moveSpeedPx: 125 }
          : { clipId: 'cat-idle-to-floating', label: 'Idle to Floating', moveSpeedPx: 0 },
      );
    }
    if (action === 'float-front-stretch') {
      steps.push({
        clipId: 'cat-floating-front-stretch',
        label: 'Float Stretch (Front)',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.30, endFrac: 0.64, count: 2, pingPong: true },
      });
    } else if (action === 'float-front-play') {
      steps.push({
        clipId: 'cat-floating-front-play',
        label: 'Float Play (Front)',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.18, endFrac: 0.68, count: 2, pingPong: true },
      });
    } else if (action === 'float-twirl') {
      steps.push({
        clipId: 'cat-floating-twirl',
        label: 'Float Twirl (Joy)',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.14, endFrac: 0.82, count: 1, pingPong: false },
      });
    } else if (action === 'float-point') {
      steps.push({
        clipId: 'cat-floating-pointing',
        label: 'Float Pointing Loop',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.0, endFrac: 1.0, count: 4, pingPong: false },
      });
    } else {
      steps.push({
        clipId: 'cat-floating-c-stretch',
        label: 'Floating Stretch',
        moveSpeedPx: 0,
        repeatSection: { startFrac: 0.18, endFrac: 0.62, count: 2, pingPong: true },
      });
    }
    return steps;
  }

  if (action === 'float-leap' || (action === 'jump' && isFloatAnimation(fromPersistent))) {
    const steps: MascotTransitionStep[] = [];
    if (!isFloatAnimation(fromPersistent)) {
      if (fromPersistent === 'sleep') {
        steps.push({ clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 });
      }
      steps.push(
        fromPersistent === 'walk' || fromPersistent === 'run'
          ? { clipId: 'cat-jumping-to-floating', label: 'Jumping to Floating', moveSpeedPx: 125 }
          : { clipId: 'cat-idle-to-floating', label: 'Idle to Floating', moveSpeedPx: 0 },
      );
    }
    steps.push({
      clipId: 'cat-floating-and-curve',
      label: 'Floating Leap',
      moveSpeedPx: 185,
    });
    return steps;
  }

  if (action === 'jump') {
    const takeoff: MascotTransitionStep =
      fromPersistent === 'run'
        ? {
            clipId: 'cat-running-to-jumping',
            label: 'Running to Jumping',
            moveSpeedPx: 265,
            isJumpArc: 'takeoff',
          }
        : {
            clipId: 'cat-idle-to-jumping',
            label: 'Idle to Jumping',
            moveSpeedPx: 185,
            isJumpArc: 'takeoff',
          };
    const airborne: MascotTransitionStep = {
      clipId: 'cat-jumping-cycle',
      label: 'Jumping',
      moveSpeedPx: 325,
      isJumpArc: 'airborne',
    };
    const landing: MascotTransitionStep =
      fromPersistent === 'run'
        ? {
            clipId: 'cat-landing-to-running',
            label: 'Landing to Running',
            moveSpeedPx: 220,
            isJumpArc: 'landing',
          }
        : fromPersistent === 'walk'
          ? {
              clipId: 'cat-landing-to-walking',
              label: 'Landing to Walking',
              moveSpeedPx: 98,
              isJumpArc: 'landing',
            }
          : {
              clipId: 'cat-landing',
              label: 'Landing',
              moveSpeedPx: 150,
              isJumpArc: 'landing',
            };
    return [takeoff, airborne, landing];
  }

  if (action === 'pounce' && fromPersistent === 'stealth') {
    return [
      {
        clipId: 'cat-stealth-to-pouncing',
        label: 'Stealth to Pounce',
        moveSpeedPx: 150,
      },
    ];
  }

  const ELONGATED_ACTION_REPEATS: Partial<
    Record<TemporaryActionName | ReactionAnimationName, MascotTransitionStep['repeatSection']>
  > = {
    // Deep relieving stretch: combined with clip poseHolds (High-Arch F7..F10 + Front-Bow F15..F19) for soothing linger!
    stretch: { startFrac: 0.20, endFrac: 0.80, count: 1, pingPong: true },
    groom: { startFrac: 0.14, endFrac: 0.84, count: 3, pingPong: false },
    // Strictly loop ONLY the full belly-up rolling frames (idx 6..9 of 12f), keeping crouch (idx 3..5) in intro and getting-up (idx 10..11) ONCE at the end!
    'roll-over': { startFrac: 0.55, endFrac: 0.82, count: 4, pingPong: true },
    'bat-sway': { startFrac: 0.08, endFrac: 0.86, count: 3, pingPong: false },
    // Strictly loop ONLY the 16f seamless silky-tail belly-up wiggle frames (idx 5..20 of 26f), playing roll-up (idx 21..25) ONCE at the end!
    'belly-rub': { startFrac: 0.21, endFrac: 0.81, count: 2, pingPong: false },
    'play-yarn': { startFrac: 0.10, endFrac: 0.88, count: 2, pingPong: false },
    // Long-lasting sustainable pointing & expressive loops!
    'idle-point': { startFrac: 0.0, endFrac: 1.0, count: 4, pingPong: false },
    curious: { startFrac: 0.0, endFrac: 1.0, count: 3, pingPong: false },
    purr: { startFrac: 0.0, endFrac: 1.0, count: 4, pingPong: false },
    study: { startFrac: 0.0, endFrac: 1.0, count: 3, pingPong: false },
    // Expressive Nano Banana 3 reactions: enter cleanly once, sustain the expressive peak, then settle once (~2.7s-3.3s total)
    crying: { startFrac: 0.28, endFrac: 0.76, count: 2, pingPong: false },
    annoyed: { startFrac: 0.28, endFrac: 0.76, count: 2, pingPong: false },
    laughing: { startFrac: 0.25, endFrac: 0.74, count: 2, pingPong: false },
    confused: { startFrac: 0.28, endFrac: 0.74, count: 2, pingPong: false },
    'happy-happy': { startFrac: 0.0, endFrac: 1.0, count: 2, pingPong: false },
    'nya-dance': { startFrac: 0.0, endFrac: 1.0, count: 2, pingPong: false },
    celebrate: { startFrac: 0.22, endFrac: 0.76, count: 2, pingPong: false },
    dizzy: { startFrac: 0.18, endFrac: 0.80, count: 2, pingPong: false },
    'sleepy-yawn': { startFrac: 0.34, endFrac: 0.68, count: 1, pingPong: true },
    'peek-a-boo': { startFrac: 0.30, endFrac: 0.78, count: 2, pingPong: false },
    'proud-applause': { startFrac: 0.22, endFrac: 0.80, count: 2, pingPong: false },
  };

  const def = MASCOT_ANIMATIONS[action];
  const steps: MascotTransitionStep[] = [];
  if (fromPersistent === 'sleep') {
    steps.push({ clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 });
  }
  steps.push({
    clipId: def.clipId,
    label: def.label,
    moveSpeedPx: def.moveSpeedPx,
    flipsOnComplete: def.flipsOnComplete,
    repeatSection: ELONGATED_ACTION_REPEATS[action],
  });
  return steps;
}

/**
 * Returns all clip IDs required to smoothly execute a persistent animation or action
 * from the current persistent state, enabling instant lazy prefetching.
 */
export function getRequiredClipIdsForCommand(
  target: MascotAnimationName,
  fromPersistent: PersistentAnimationName,
): string[] {
  const def = MASCOT_ANIMATIONS[target];
  const ids = new Set<string>();
  if (def.clipId !== IDLE_LOADER_CLIP_ID) {
    ids.add(def.clipId);
  }
  // Floating dynamically blends across front idle, front float walk, floating walk, float-walk->front turn, elastic leap, mid-air stretches, play & pointing!
  if (isFloatAnimation(target) || isFloatAnimation(fromPersistent)) {
    ids.add('cat-floating');
    ids.add('cat-walk-front-small');
    ids.add('cat-floating-loop');
    ids.add('cat-float-walk-to-front');
    ids.add('cat-floating-and-curve');
    ids.add('cat-floating-c-stretch');
    ids.add('cat-floating-front-stretch');
    ids.add('cat-floating-front-play');
    ids.add('cat-floating-pointing');
  }
  // Walking and running automatically play 180-degree C-curve turnaround pivots when reversing direction
  if (target === 'walk') {
    ids.add('cat-walk-pivot');
  } else if (target === 'run') {
    ids.add('cat-run-pivot');
  }
  if (def.category === 'persistent') {
    const chain = resolvePersistentTransitionChain(fromPersistent, target as PersistentAnimationName);
    for (const step of chain) ids.add(step.clipId);
  } else {
    const chain = resolveActionClipChain(
      target as TemporaryActionName | ReactionAnimationName,
      fromPersistent,
    );
    for (const step of chain) ids.add(step.clipId);
  }
  return Array.from(ids);
}
