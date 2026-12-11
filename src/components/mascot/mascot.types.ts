/**
 * Reusable 2D Mascot Animation Controller Types
 *
 * Implements the three-category animation architecture (persistent, temporary, reaction)
 * with priorities, interruption rules, FIFO action queues, transition routing, curvy 2D
 * aerial flight (cubic Bezier swoops + Lissajous sky cruising), deterministic Sakuga VFX
 * events, and imperative React ref control.
 */

export type MascotAnimationCategory = 'persistent' | 'temporary' | 'reaction';

export type PersistentAnimationName =
  | 'idle'
  | 'idle-standing'
  | 'walk'
  | 'run'
  | 'float'
  | 'float-front'
  | 'float-curve'
  | 'float-c-stretch'
  | 'yarn-ball'
  | 'stealth'
  | 'sleep';

export type TemporaryActionName =
  | 'jump'
  | 'hop'
  | 'pounce'
  | 'stretch'
  | 'groom'
  | 'roll-over'
  | 'play-yarn'
  | 'walk-pivot'
  | 'run-pivot'
  | 'bat-sway'
  | 'belly-rub';

export type ReactionAnimationName = 'sneeze-shake' | 'startled-jump';

export type MascotAnimationName =
  | PersistentAnimationName
  | TemporaryActionName
  | ReactionAnimationName;

export type MascotVfxEventType =
  | 'jump-takeoff'
  | 'land-impact'
  | 'pounce-impact'
  | 'startled-burst'
  | 'dash-puff'
  | 'skid-stop'
  | 'wall-bounce'
  | 'float-wisp'
  | 'yarn-glint';

export interface MascotVfxEvent {
  type: MascotVfxEventType;
  xPct: number;
  liftPx: number;
  facing: 'right' | 'left';
  vxPx?: number;
  vyPx?: number;
  intensity?: number;
  accent?: boolean;
}

export interface FlightBezierCurve {
  /** Start point (xPct, liftPx) */
  x0: number;
  y0: number;
  /** Cubic Bezier control point 1 */
  cx1: number;
  cy1: number;
  /** Cubic Bezier control point 2 */
  cx2: number;
  cy2: number;
  /** Destination point (xPct, liftPx) */
  x3: number;
  y3: number;
  elapsedMs: number;
  durationMs: number;
}

export interface MascotAnimationDefinition {
  name: MascotAnimationName;
  label: string;
  category: MascotAnimationCategory;
  /** Baked vector clip ID, or 'idle-loader-cat' for the procedural Loader Cat idle */
  clipId: string;
  /** Priority 1 (lowest, idle) .. 5 (highest, startled reaction) */
  priority: number;
  /** Whether a same-or-lower priority command can cut this animation short */
  interruptible: boolean;
  /** Horizontal travel speed in px/sec when active (0 for stationary animations) */
  moveSpeedPx: number;
  /** Gentle hover elevation offset in px (for floating states) */
  hoverLiftPx?: number;
  /** True when finishing this clip naturally flips the mascot's facing direction (e.g., walk-pivot) */
  flipsOnComplete?: boolean;
}

export interface PlayActionOptions {
  /** Enqueue behind the current action instead of preempting immediately */
  queue?: boolean;
  /** Force immediate interruption even if current animation is non-interruptible */
  force?: boolean;
}

export interface MascotTransitionStep {
  clipId: string;
  label: string;
  moveSpeedPx: number;
  /** Optional jump elevation arc flag */
  isJumpArc?: 'takeoff' | 'airborne' | 'landing';
  /** True when finishing this transition step naturally flips horizontal facing (walk/run turnaround pivot) */
  flipsOnComplete?: boolean;
}

export interface MascotControllerState {
  /** Logical animation currently executing (persistent, temporary, or reaction) */
  currentAnimation: MascotAnimationName;
  /** Last persistent animation to automatically return to once temporary/reaction actions finish */
  previousPersistent: PersistentAnimationName;
  /** Pending persistent target when walking through a transition chain */
  pendingPersistent: PersistentAnimationName | null;
  /** Active transition step playing BEFORE entering current/pending animation, if any */
  activeTransition: MascotTransitionStep | null;
  /** Remaining multi-step transition queue (e.g., jump = takeoff -> airborne -> landing) */
  transitionQueue: MascotTransitionStep[];
  /** Pending FIFO action queue requested via queueAction() or playAction(..., { queue: true }) */
  actionQueue: MascotAnimationName[];
  /** Currently displayed clip ID ('idle-loader-cat' or any baked 'cat-*' clip ID) */
  activeClipId: string;
  /** Human-readable status label for HUD/stage */
  statusLabel: string;
  /** 0-based frame index inside activeClipId */
  frameIndex: number;
  /** Fractional frame accumulator [0..1) */
  frameAccum: number;
  /** Horizontal stage coordinate (8..92%) */
  xPct: number;
  /** Optional click-to-move target coordinate (10..90%) */
  targetXPct: number | null;
  /** Optional click-to-fly target lift height (px above floor) */
  targetLiftPx: number | null;
  /** Current horizontal facing direction */
  facing: 'right' | 'left';
  /** Playback speed multiplier (0.25..4) */
  speed: number;
  /** Display scale multiplier (0.5..2.0) */
  scale: number;
  /** Pause toggle */
  paused: boolean;
  /** Current vertical lift offset in px (used for jumping arcs & curvy floating flight) */
  liftPx: number;
  /** Smoothed instantaneous horizontal velocity (px/sec) */
  vxPx: number;
  /** Smoothed instantaneous vertical velocity (px/sec, + upward) */
  vyPx: number;
  /** Smoothed aerial banking / pitch angle in degrees (-16..+16) */
  bankDeg: number;
  /** Active cubic Bezier swoop curve when flying to a clicked sky coordinate */
  flightCurve: FlightBezierCurve | null;
  /** Continuous phase parameter (radians) for organic curvy sky patrol */
  flightPhase: number;
  /** Preferred baseline cruise altitude (px) for organic sky patrol */
  cruiseAltitudePx: number;
  /** Serene post-swoop hover hold timer (ms) so the cat floats gently at clicked sky points before drifting */
  hoverHoldMs: number;
  /** Cooldown accumulator (ms) for rhythmic footstep / flight / yarn VFX */
  vfxCooldownMs: number;
  /** Semantic VFX events emitted on the most recent step/command */
  lastVfxEvents: MascotVfxEvent[];
  /** Elapsed time in ms */
  elapsedMs: number;
}

export interface MascotHandle {
  setAnimation: (name: PersistentAnimationName) => void;
  playAction: (name: TemporaryActionName | ReactionAnimationName, options?: PlayActionOptions) => boolean;
  queueAction: (name: TemporaryActionName | ReactionAnimationName) => void;
  clearQueue: () => void;
  idle: () => void;
  walk: (targetXPct?: number | null) => void;
  run: (targetXPct?: number | null) => void;
  float: () => void;
  stealth: () => void;
  sleep: () => void;
  jump: () => void;
  setSpeed: (speed: number) => void;
  setScale: (scale: number) => void;
  setPosition: (xPct: number) => void;
  flipX: (flipped: boolean) => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  getState: () => MascotControllerState;
}
