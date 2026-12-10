import type { Rig } from '../../../engine/types';
import { BACT_GREEN, BACT_SHADE } from './scene';

/**
 * Calm, liquid-smooth chuckle rig for the 1:1 Laughing Bacteria scene.
 *
 * Uses velocity-continuous sine & breathing curves over a relaxed 4.6s cadence:
 * soft buoyant bob, subtle cheek-squint smile, gentle jaw & tongue chuckle,
 * and slow orbiting satellite microbes—with zero side burst lines.
 *
 * Frame 0 (`Original` mode) stays 100% untouched 1:1 reference artwork.
 */

export const laughingBacteriaRig: Rig = {
  title: 'Laughing Bacteria',
  baseAccentColor: BACT_GREEN,
  secondaryAccentColor: BACT_SHADE,
  faceViewBox: '282 288 296 254',
  intensityMode: 'motion',
  parts: {
    shadow: 'Shadow',
    satTopRight: 'SatTopRight',
    satBottomLeft: 'SatBottomLeft',
    bacteria: 'Bacteria',
    spikes: 'Bacteria/spikes',
    body: 'Bacteria/body',
    face: 'Bacteria/face',
    mouth: 'Bacteria/face/mouth',
    tongue: 'Bacteria/face/mouth/inner/tongue',
    teeth: 'Bacteria/face/mouth/inner/teeth',
    lEye: 'Bacteria/face/lEye',
    lPupil: 'Bacteria/face/lEye/inner/pupil',
    rEye: 'Bacteria/face/rEye',
    rPupil: 'Bacteria/face/rEye/inner/pupil',
  },
  animations: [
    // 1. Gentle, liquid-smooth idle chuckle bob (tiny vertical lift + whisper-soft tilt)
    {
      target: 'bacteria',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [432, 560],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(0px, -4.5px) rotate(-0.9deg) scale(0.992, 1.011)',
        '44%': 'transform:translate(0px, 1.5px) rotate(0.4deg) scale(1.008, 0.993)',
        '66%': 'transform:translate(0.8px, -5.5px) rotate(1.05deg) scale(0.99, 1.013)',
        '86%': 'transform:translate(0px, 1px) rotate(-0.3deg) scale(1.005, 0.996)',
        '100%': 'transform:none',
      },
    },

    // 2. Ground shadow breathes gently in sync with the soft hover
    {
      target: 'shadow',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [431.5, 680.5],
      frames: {
        '0%': 'transform:none;opacity:1',
        '22%': 'transform:scale(0.965, 0.97);opacity:0.91',
        '44%': 'transform:scale(1.01, 1.008);opacity:1',
        '66%': 'transform:scale(0.955, 0.962);opacity:0.89',
        '86%': 'transform:scale(1.006, 1.004);opacity:1',
        '100%': 'transform:none;opacity:1',
      },
    },

    // 3. Radial spikes flex softly with breathing cadence
    {
      target: 'spikes',
      preset: 'custom',
      dur: 4.6,
      ease: 'breathing',
      origin: [432, 396.5],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:scale(1.014, 1.014) rotate(0.7deg)',
        '44%': 'transform:scale(0.994, 0.994) rotate(-0.4deg)',
        '66%': 'transform:scale(1.016, 1.016) rotate(-0.8deg)',
        '86%': 'transform:scale(0.996, 0.996) rotate(0.3deg)',
        '100%': 'transform:none',
      },
    },

    // 4. Subtle face follow-through
    {
      target: 'face',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [432, 410],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(-0.5px, -1.8px) rotate(-0.6deg)',
        '44%': 'transform:translate(0px, 0.8px) rotate(0.3deg)',
        '66%': 'transform:translate(0.7px, -2.2px) rotate(0.7deg)',
        '86%': 'transform:translate(0px, 0.5px)',
        '100%': 'transform:none',
      },
    },

    // 5. Soft amused jaw chuckle (controlled, friendly motion)
    {
      target: 'mouth',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [430, 412],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:scale(1.022, 1.05)',
        '44%': 'transform:scale(0.99, 0.96)',
        '66%': 'transform:scale(1.026, 1.06)',
        '86%': 'transform:scale(0.994, 0.975)',
        '100%': 'transform:none',
      },
    },

    // 6. Gentle tongue bounce inside the mouth
    {
      target: 'tongue',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [400, 505],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(-0.5px, -1.8px) scale(1.02, 1.035)',
        '44%': 'transform:translate(0.5px, 1px) scale(0.99, 0.985)',
        '66%': 'transform:translate(0.8px, -2.2px) scale(1.025, 1.045)',
        '86%': 'transform:translate(0px, 0.6px)',
        '100%': 'transform:none',
      },
    },

    // 7. Barely-there teeth settle
    {
      target: 'teeth',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [435, 396],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(0px, -0.8px)',
        '44%': 'transform:translate(0px, 0.6px)',
        '66%': 'transform:translate(0px, -1px)',
        '100%': 'transform:none',
      },
    },

    // 8. Left eye soft amused squint + smooth periodic blink
    {
      target: 'lEye',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [414, 344],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(0px, -1.8px) scale(1.015, 0.93)',
        '44%': 'transform:none',
        '66%': 'transform:translate(0px, -2.2px) scale(1.018, 0.91)',
        '86%': 'transform:none',
        '89.5%': 'transform:scale(1.02, 0.14)',
        '93%': 'transform:none',
        '100%': 'transform:none',
      },
    },

    // 9. Right eye synced soft squint + smooth periodic blink
    {
      target: 'rEye',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [488, 352],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(0px, -1.8px) scale(1.015, 0.92)',
        '44%': 'transform:none',
        '66%': 'transform:translate(0px, -2.2px) scale(1.02, 0.9)',
        '86%': 'transform:none',
        '89.5%': 'transform:scale(1.02, 0.14)',
        '93%': 'transform:none',
        '100%': 'transform:none',
      },
    },

    // 10. Relaxed, subtle pupil glance
    {
      target: 'lPupil',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [418, 333],
      frames: {
        '0%': 'transform:none',
        '25%': 'transform:translate(-1.4px, -1px)',
        '65%': 'transform:translate(1.6px, -1.2px)',
        '100%': 'transform:none',
      },
    },
    {
      target: 'rPupil',
      preset: 'custom',
      dur: 4.6,
      ease: 'sine',
      origin: [475, 350],
      frames: {
        '0%': 'transform:none',
        '25%': 'transform:translate(-1.2px, -1px)',
        '65%': 'transform:translate(1.4px, -1px)',
        '100%': 'transform:none',
      },
    },

    // 11. Top-right satellite microbe drifting slowly and smoothly
    {
      target: 'satTopRight',
      preset: 'float',
      dur: 5.4,
      delay: -0.6,
      ease: 'sine',
      amp: 4.5,
      x: 1.5,
      fever: 0.6,
    },
    {
      target: 'satTopRight',
      preset: 'sway',
      dur: 6.2,
      ease: 'pendulum',
      amp: 4.5,
      origin: [677.4, 96.5],
      fever: 0.5,
    },

    // 12. Bottom-left satellite microbe counter-phase calm drift
    {
      target: 'satBottomLeft',
      preset: 'float',
      dur: 5.8,
      delay: -2.6,
      ease: 'sine',
      amp: 4,
      x: -1.2,
      fever: 0.6,
    },
    {
      target: 'satBottomLeft',
      preset: 'sway',
      dur: 6.6,
      delay: -1.4,
      ease: 'pendulum',
      amp: 5.5,
      origin: [136.5, 610],
      fever: 0.5,
    },
  ],
};
