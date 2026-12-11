export { Mascot } from './Mascot';
export type { MascotProps } from './Mascot';
export {
  controllerClearQueue,
  controllerPlayAction,
  controllerQueueAction,
  controllerSetAnimation,
  createInitialMascotControllerState,
  stepMascotController,
} from './MascotController';
export type { StepControllerOptions } from './MascotController';
export {
  getRequiredClipIdsForCommand,
  IDLE_LOADER_CLIP_ID,
  MASCOT_ANIMATIONS,
  PERSISTENT_ANIMATION_LIST,
  REACTION_ANIMATION_LIST,
  resolveActionClipChain,
  resolvePersistentTransitionChain,
  TEMPORARY_ACTION_LIST,
} from './mascot.config';
export type {
  MascotAnimationCategory,
  MascotAnimationDefinition,
  MascotAnimationName,
  MascotControllerState,
  MascotHandle,
  MascotTransitionStep,
  PersistentAnimationName,
  PlayActionOptions,
  ReactionAnimationName,
  TemporaryActionName,
} from './mascot.types';
