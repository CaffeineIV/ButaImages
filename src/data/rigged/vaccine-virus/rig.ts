import type { Rig, SceneNode } from '../../../engine/types';
import { shape } from '../../../engine/utils';

// Subtle vaccine droplet extra at the needle tip (hidden at frame 0 so Original is 100% 1:1)
const vaccineDrop: SceneNode = shape(
  'Character/rightArm/syringe/drop',
  'path',
  {
    d: 'M228,225 C229.6,227.5 230.6,228.8 230.6,230 A2.6,2.6 0 0 1 225.4,230 C225.4,228.8 226.4,227.5 228,225 Z',
  },
  { fill: '#FCC330', stroke: '#0A0A0A', strokeWidth: '1.1' },
  [225.4, 225, 230.6, 232.6],
);

export const vaccineVirusRig: Rig = {
  title: 'Vaccine & Virus Response',
  description: '1:1 rigged clinical immunization & global pathogen scene',
  baseAccentColor: '#B9D8DA',
  secondaryAccentColor: '#67A6A6',
  faceViewBox: '72 134 118 118',
  intensityMode: 'motion',

  parts: {
    person: 'Character',
    head: [
      'Character/face',
      'Character/hair',
      'Character/ear',
      'Character/lBrow',
      'Character/rBrow',
      'Character/glasses',
      'Character/lEye',
      'Character/rEye',
      'Character/mask',
    ],
    lEye: 'Character/lEye',
    rEye: 'Character/rEye',
    lBrow: 'Character/lBrow',
    rBrow: 'Character/rBrow',
    mask: 'Character/mask',
    rightArm: 'Character/rightArm',
    syringe: 'Character/rightArm/syringe',
    syringeLiquid: 'Character/rightArm/syringe/liquid',
    vaccineDrop: 'Character/rightArm/syringe/drop',
    globe: 'Globe',
    continents: 'Globe/continents',
    virus1: 'Virus1',
    virus2: 'Virus2',
    virus3: 'Virus3',
    coolerHandle: 'Cooler/handle',
  },

  extras: [
    { after: 'Character/rightArm/syringe/needle', node: vaccineDrop },
  ],

  animations: [
    // Calm clinician breathing
    {
      target: 'person',
      preset: 'breathe',
      amp: 0.007,
      y: -0.8,
      origin: [128, 362],
      dur: 3.6,
      fever: 0.5,
    },
    // Attentive head tilt observing the syringe and viral pathogens
    {
      target: 'head',
      preset: 'sway',
      amp: 1.8,
      origin: [124, 243],
      dur: 5.8,
      fever: 0.6,
    },
    // Natural synchronized eye blinking behind glasses
    { target: 'lEye', preset: 'blink', dur: 4.6, at: [0.88, 0.94] },
    { target: 'rEye', preset: 'blink', dur: 4.6, at: [0.88, 0.94] },
    // Subtle focused brow micro-motion
    { target: 'lBrow', preset: 'float', amp: 0.6, dur: 4.2, fever: 0.5 },
    { target: 'rBrow', preset: 'float', amp: 0.6, dur: 4.2, delay: 0.15, fever: 0.5 },
    // Gentle mask breathing flex
    { target: 'mask', preset: 'breathe', amp: 0.014, sx: 1.01, sy: 1.02, dur: 3.6, fever: 0.5 },
    // Articulated right arm & syringe steady inspection lift
    {
      target: 'rightArm',
      preset: 'sway',
      amp: 2.3,
      origin: [166, 296],
      dur: 4.4,
      fever: 0.6,
    },
    // Subtle liquid level pulse inside syringe barrel
    {
      target: 'syringeLiquid',
      preset: 'grow',
      amp: 0.05,
      origin: 'bottom',
      dur: 3.8,
      fever: 0.7,
    },
    // Tiny amber vaccine drop forming gently at needle tip (hidden at frame 0)
    {
      target: 'vaccineDrop',
      preset: 'custom',
      dur: 4.4,
      delay: 0.8,
      ease: 'ease-in-out',
      fever: 0.8,
      frames: {
        '0%': 'transform:translate(0px,3px) scale(0.2);opacity:0',
        '25%': 'transform:translate(0px,0px) scale(1);opacity:0.95',
        '65%': 'transform:translate(0px,-1px) scale(1.05);opacity:0.95',
        '100%': 'transform:translate(0px,-5px) scale(0.4);opacity:0',
      },
    },

    // Global sphere calm buoyant hover
    { target: 'globe', preset: 'float', amp: 2.6, dur: 5.4, fever: 0.5 },
    { target: 'continents', preset: 'sway', amp: 1.2, origin: [332, 141], dur: 8.5, fever: 0.4 },

    // Three coral viruses orbiting, rotating, and pulsing around the globe
    { target: 'virus1', preset: 'float', amp: 3.8, dur: 3.6, delay: 0, fever: 0.9 },
    { target: 'virus1', preset: 'sway', amp: 7.5, origin: [258.5, 130.5], dur: 6.4, fever: 0.8 },
    { target: 'virus1', preset: 'pulse', amp: 0.045, opacity: 1, origin: [258.5, 130.5], dur: 2.8, fever: 0.8 },

    { target: 'virus2', preset: 'float', amp: 3.4, dur: 4.1, delay: 0.7, fever: 0.9 },
    { target: 'virus2', preset: 'sway', amp: 8.5, origin: [397.5, 91.5], dur: 7.2, delay: 0.4, fever: 0.8 },
    { target: 'virus2', preset: 'pulse', amp: 0.05, opacity: 1, origin: [397.5, 91.5], dur: 3.1, delay: 0.5, fever: 0.8 },

    { target: 'virus3', preset: 'float', amp: 4.0, dur: 3.9, delay: 1.3, fever: 0.9 },
    { target: 'virus3', preset: 'sway', amp: 7.0, origin: [351.5, 193.5], dur: 6.8, delay: 0.9, fever: 0.8 },
    { target: 'virus3', preset: 'pulse', amp: 0.045, opacity: 1, origin: [351.5, 193.5], dur: 2.9, delay: 1.1, fever: 0.8 },
  ],
};
