import type { BakedAnimationClip, BakedAnimationSet } from '../../engine/animationSetBaker';
import idleToRunningRaw from './idleToRunning.json';
import runningRaw from './running.json';
import runningToIdleRaw from './runningToIdle.json';
import idleToWalkingRaw from './idleToWalking.json';
import walkingRaw from './walking.json';
import walkingToIdleRaw from './walkingToIdle.json';
import walkingToRunningRaw from './walkingToRunning.json';
import runningToWalkingRaw from './runningToWalking.json';
import idleToJumpingRaw from './idleToJumping.json';
import jumpingRaw from './jumping.json';
import landingRaw from './landing.json';

export const IDLE_TO_RUNNING_CLIP = idleToRunningRaw as unknown as BakedAnimationClip;
export const RUNNING_LOOP_CLIP = runningRaw as unknown as BakedAnimationClip;
export const RUNNING_TO_IDLE_CLIP = runningToIdleRaw as unknown as BakedAnimationClip;

export const IDLE_TO_WALKING_CLIP = idleToWalkingRaw as unknown as BakedAnimationClip;
export const WALKING_LOOP_CLIP = walkingRaw as unknown as BakedAnimationClip;
export const WALKING_TO_IDLE_CLIP = walkingToIdleRaw as unknown as BakedAnimationClip;
export const WALKING_TO_RUNNING_CLIP = walkingToRunningRaw as unknown as BakedAnimationClip;
export const RUNNING_TO_WALKING_CLIP = runningToWalkingRaw as unknown as BakedAnimationClip;

export const IDLE_TO_JUMPING_CLIP = idleToJumpingRaw as unknown as BakedAnimationClip;
export const JUMPING_LOOP_CLIP = jumpingRaw as unknown as BakedAnimationClip;
export const LANDING_CLIP = landingRaw as unknown as BakedAnimationClip;

export interface LocomotionAnimationSet extends BakedAnimationSet {
  idleToWalking?: BakedAnimationClip;
  walkingLoop?: BakedAnimationClip;
  walkingToIdle?: BakedAnimationClip;
  walkingToRunning?: BakedAnimationClip;
  runningToWalking?: BakedAnimationClip;
  idleToJumping?: BakedAnimationClip;
  jumpingLoop?: BakedAnimationClip;
  landing?: BakedAnimationClip;
}

export const RUNNING_ANIMATION_SET: LocomotionAnimationSet = {
  id: 'locomotion',
  name: 'Locomotion Set',
  description: 'Baked pure-SVG Idle, Walking, Running, and Jumping animation sets (Right & Left).',
  fps: 24,
  transitionIn: IDLE_TO_RUNNING_CLIP,
  loop: RUNNING_LOOP_CLIP,
  transitionOut: RUNNING_TO_IDLE_CLIP,
  idleToWalking: IDLE_TO_WALKING_CLIP,
  walkingLoop: WALKING_LOOP_CLIP,
  walkingToIdle: WALKING_TO_IDLE_CLIP,
  walkingToRunning: WALKING_TO_RUNNING_CLIP,
  runningToWalking: RUNNING_TO_WALKING_CLIP,
  idleToJumping: IDLE_TO_JUMPING_CLIP,
  jumpingLoop: JUMPING_LOOP_CLIP,
  landing: LANDING_CLIP,
};

export const WALKING_SET_CLIPS: BakedAnimationClip[] = [
  IDLE_TO_WALKING_CLIP,
  WALKING_LOOP_CLIP,
  WALKING_TO_IDLE_CLIP,
];

export const RUNNING_SET_CLIPS: BakedAnimationClip[] = [
  IDLE_TO_RUNNING_CLIP,
  RUNNING_LOOP_CLIP,
  RUNNING_TO_IDLE_CLIP,
];

export const GAIT_TRANSITION_CLIPS: BakedAnimationClip[] = [
  WALKING_TO_RUNNING_CLIP,
  RUNNING_TO_WALKING_CLIP,
];

export const JUMPING_SET_CLIPS: BakedAnimationClip[] = [
  IDLE_TO_JUMPING_CLIP,
  JUMPING_LOOP_CLIP,
  LANDING_CLIP,
];

export const ALL_LOCOMOTION_CLIPS: BakedAnimationClip[] = [
  ...WALKING_SET_CLIPS,
  ...RUNNING_SET_CLIPS,
  ...GAIT_TRANSITION_CLIPS,
  ...JUMPING_SET_CLIPS,
];

export function computeClipByteSize(clip: BakedAnimationClip): number {
  let bytes = 0;
  for (const f of clip.frames) {
    bytes += f.ink.length + f.coat.length + (f.belly?.length ?? 0) + (f.ear?.length ?? 0) + 28;
  }
  return bytes;
}
