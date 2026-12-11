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
    label: 'Floating Flight',
    category: 'persistent',
    clipId: 'cat-floating-loop',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 118,
    hoverLiftPx: 72,
  },
  'float-front': {
    name: 'float-front',
    label: 'Floating (Front)',
    category: 'persistent',
    clipId: 'cat-floating',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 64,
    hoverLiftPx: 64,
  },
  'float-curve': {
    name: 'float-curve',
    label: 'Floating & Curving',
    category: 'persistent',
    clipId: 'cat-floating-and-curve',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 128,
    hoverLiftPx: 78,
  },
  'float-c-stretch': {
    name: 'float-c-stretch',
    label: 'Floating C-Stretch',
    category: 'persistent',
    clipId: 'cat-floating-c-stretch',
    priority: 2,
    interruptible: true,
    moveSpeedPx: 88,
    hoverLiftPx: 84,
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
    label: 'Walk Pivot',
    category: 'temporary',
    clipId: 'cat-walk-pivot',
    priority: 3,
    interruptible: false,
    moveSpeedPx: 36,
    flipsOnComplete: true,
  },
  'run-pivot': {
    name: 'run-pivot',
    label: 'Run Skid Pivot',
    category: 'temporary',
    clipId: 'cat-run-pivot',
    priority: 3,
    interruptible: false,
    moveSpeedPx: 95,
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
};

export const PERSISTENT_ANIMATION_LIST: PersistentAnimationName[] = [
  'idle',
  'walk',
  'run',
  'float',
  'yarn-ball',
  'stealth',
  'sleep',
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
  'walk-pivot',
  'play-yarn',
];

export const REACTION_ANIMATION_LIST: ReactionAnimationName[] = [
  'sneeze-shake',
  'startled-jump',
];

export function isFloatAnimation(name: MascotAnimationName): boolean {
  return (
    name === 'float' ||
    name === 'float-front' ||
    name === 'float-curve' ||
    name === 'float-c-stretch'
  );
}

function isIdleLike(name: PersistentAnimationName): boolean {
  return name === 'idle' || name === 'idle-standing' || name === 'yarn-ball';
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

  // Yarn ball enters/exits cleanly via Idle when coming from moving/sleeping/floating states
  if (to === 'yarn-ball') {
    if (isIdleLike(from)) return [];
    return resolvePersistentTransitionChain(from, 'idle');
  }
  if (from === 'yarn-ball') {
    if (to === 'idle' || to === 'idle-standing') return [];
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
          : isFloatAnimation(fromPersistent)
            ? {
                clipId: 'cat-jumping-to-floating',
                label: 'Jumping to Floating',
                moveSpeedPx: 125,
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

  const def = MASCOT_ANIMATIONS[action];
  const steps: MascotTransitionStep[] = [];
  if (fromPersistent === 'sleep') {
    steps.push({ clipId: 'cat-wake-from-nap', label: 'Wake From Nap', moveSpeedPx: 0 });
  }
  steps.push({
    clipId: def.clipId,
    label: def.label,
    moveSpeedPx: def.moveSpeedPx,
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
  // Curvy flight dynamically blends across loop, curving, and C-stretch aerial clips!
  if (target === 'float') {
    ids.add('cat-floating-loop');
    ids.add('cat-floating-and-curve');
    ids.add('cat-floating-c-stretch');
  }
  // Walking and running automatically play 180-degree turnaround pivots when reversing direction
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
