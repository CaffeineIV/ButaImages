import type { Rig, SceneNode } from '../../../engine/types';
import { cloneNode, findNode, group, shape } from '../../../engine/utils';
import sceneJson from './scene.json';

export const feverBedScene = sceneJson as unknown as SceneNode;

const C = 'Character/character-on-the-bed/character';
const c = (s: string) => `${C}/${s}`;

// Extras hidden at frame 0 (pristine original art in frozen mode)
const flushL = cloneNode(findNode(feverBedScene, c('path[13]')), c('flushL'), {
  fill: '#ff5f6d',
});
const flushR = cloneNode(findNode(feverBedScene, c('path[14]')), c('flushR'), {
  fill: '#ff5f6d',
});

const sweat = (id: string, x: number, y: number, s = 1): SceneNode =>
  group(c(id), [
    shape(
      `${c(id)}/drop`,
      'path',
      {
        d: `M${x},${y - 2.6 * s}C${x + 1.2 * s},${y - 0.9 * s} ${x + 1.9 * s},${y + 0.1 * s} ${x + 1.9 * s},${y + 0.9 * s}a${1.9 * s},${1.9 * s} 0 0 1 ${-3.8 * s},0C${x - 1.9 * s},${y + 0.1 * s} ${x - 1.2 * s},${y - 0.9 * s} ${x},${y - 2.6 * s}Z`,
      },
      { fill: '#8fd3f4' },
      [x - 1.9 * s, y - 2.6 * s, x + 1.9 * s, y + 2.8 * s],
    ),
    shape(
      `${c(id)}/shine`,
      'ellipse',
      {
        cx: String(x - 0.6 * s),
        cy: String(y + 0.5 * s),
        rx: String(0.35 * s),
        ry: String(0.7 * s),
      },
      { fill: '#ffffff', opacity: '0.85' },
      [x - 0.95 * s, y - 0.2 * s, x - 0.25 * s, y + 1.2 * s],
    ),
  ]);

const virus = (id: string, x: number, y: number, r: number): SceneNode => {
  const spikes: SceneNode[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x1 = x + Math.cos(a) * r;
    const y1 = y + Math.sin(a) * r;
    const x2 = x + Math.cos(a) * (r + r * 0.55);
    const y2 = y + Math.sin(a) * (r + r * 0.55);
    spikes.push(
      shape(
        `${id}/sp${i}`,
        'path',
        { d: `M${x1.toFixed(2)},${y1.toFixed(2)}L${x2.toFixed(2)},${y2.toFixed(2)}` },
        {
          stroke: '#BA68C8',
          strokeWidth: String(r * 0.2),
          strokeLinecap: 'round',
          fill: 'none',
        },
        [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
      ),
      shape(
        `${id}/kn${i}`,
        'circle',
        { cx: x2.toFixed(2), cy: y2.toFixed(2), r: String(r * 0.17) },
        { fill: '#BA68C8' },
        [x2 - r * 0.17, y2 - r * 0.17, x2 + r * 0.17, y2 + r * 0.17],
      ),
    );
  }
  return group(id, [
    ...spikes,
    shape(
      `${id}/body`,
      'circle',
      { cx: String(x), cy: String(y), r: String(r) },
      { fill: '#f28f8f' },
      [x - r, y - r, x + r, y + r],
    ),
    shape(
      `${id}/dot1`,
      'circle',
      {
        cx: String(x - r * 0.3),
        cy: String(y - r * 0.3),
        r: String(r * 0.22),
      },
      { fill: '#ffa8a7' },
      [x - r * 0.52, y - r * 0.52, x - r * 0.08, y - r * 0.08],
    ),
    shape(
      `${id}/dot2`,
      'circle',
      {
        cx: String(x + r * 0.35),
        cy: String(y + r * 0.3),
        r: String(r * 0.16),
      },
      { fill: '#b16668' },
      [x + r * 0.19, y + r * 0.14, x + r * 0.51, y + r * 0.46],
    ),
  ]);
};

const virusFloat = (
  target: string,
  delay: number,
  dx: number,
): Rig['animations'] => [
  {
    target,
    preset: 'custom',
    dur: 9,
    delay,
    ease: 'ease-in-out',
    fever: 0.6,
    frames: {
      '0%': 'transform:translate(0px,8px);opacity:0',
      '18%': 'opacity:.95',
      '50%': `transform:translate(${dx}px,-4px)`,
      '82%': 'opacity:.95',
      '100%': `transform:translate(${dx * 2}px,-16px);opacity:0`,
    },
  },
  {
    target: `${target}-spin`,
    preset: 'custom',
    dur: 16,
    ease: 'linear',
    frames: {
      '0%': 'transform:rotate(0deg)',
      '100%': 'transform:rotate(360deg)',
    },
  },
];

function wrapSpin(id: string, inner: SceneNode): SceneNode {
  return group(id, [inner]);
}

export const feverBedRig: Rig = {
  title: 'Fever in Bed',
  description: 'Storyset Amico · Person with a cold (rigged)',
  baseAccentColor: '#BA68C8',
  faceViewBox: '160 104 84 84',
  intensityMode: 'fever',

  parts: {
    person: C,
    head: [
      c('path[5]'),
      c('path[6]'),
      c('path[7]'),
      c('path[8]'),
      c('path[9]'),
      c('path[10]'),
      c('path[11]'),
      c('polygon'),
      c('path[12]'),
      c('path[13]'),
      c('path[14]'),
      c('flushL'),
      c('flushR'),
      c('path[15]'),
      c('path[16]'),
      c('path[17]'),
      c('sweat'),
    ],
    hair: c('path[5]'),
    rEye: c('path[8]'),
    lEye: c('path[9]'),
    rBrow: c('path[10]'),
    lBrow: c('path[11]'),
    nose: [c('polygon'), c('path[12]')],
    lCheek: c('path[13]'),
    rCheek: c('path[14]'),
    flushL: c('flushL'),
    flushR: c('flushR'),
    mouth: [c('path[15]'), c('path[16]')],
    thermometer: c('Thermometer'),
    sweat: c('sweat'),
    chills: c('shaking-chills'),
    chill1: c('shaking-chills/path[0]'),
    chill2: c('shaking-chills/path[1]'),
    chill3: c('shaking-chills/path[2]'),
    pain1: c('Pain/polygon[0]'),
    pain2: c('Pain/polygon[1]'),
    pain3: c('Pain/polygon[2]'),
    tissueInHand: [
      c('Arm/path[0]'),
      c('Arm/path[1]'),
      c('Arm/path[2]'),
      c('Arm/path[3]'),
    ],
    steam: [
      'Nightstand/nightstand/Coffee/path[6]',
      'Nightstand/nightstand/Coffee/path[7]',
    ],
    sign: 'speech-bubble',
    mercury: 'speech-bubble/speech-bubble/thermometer/path[1]',
    tissueSheet: [
      'Tissues/disposable-tissue-box/path[2]',
      'Tissues/disposable-tissue-box/path[3]',
      'Tissues/disposable-tissue-box/path[4]',
    ],
    plants: 'Plants',
    virus1: 'extra/virus1',
    'virus1-spin': 'extra/virus1/spin',
    virus2: 'extra/virus2',
    'virus2-spin': 'extra/virus2/spin',
    virus3: 'extra/virus3',
    'virus3-spin': 'extra/virus3/spin',
  },

  extras: [
    { after: c('path[14]'), node: flushL },
    { after: c('flushL'), node: flushR },
    { after: c('path[17]'), node: sweat('sweat', 208.4, 131.6, 1) },
    { node: wrapSpin('extra/virus1', virus('extra/virus1/spin', 388, 112, 6.5)) },
    { node: wrapSpin('extra/virus2', virus('extra/virus2/spin', 436, 178, 4.6)) },
    { node: wrapSpin('extra/virus3', virus('extra/virus3/spin', 366, 168, 3.6)) },
  ],

  animations: [
    {
      target: 'person',
      preset: 'breathe',
      amp: 0.007,
      y: -0.8,
      origin: [195, 275],
      dur: 3.2,
      fever: 0.8,
    },
    {
      target: 'person',
      preset: 'shiver',
      amp: 0.3,
      rot: 0.25,
      dur: 0.42,
      fever: 1,
    },

    ...(['head', 'thermometer'] as const).flatMap(
      (target): Rig['animations'] => [
        {
          target,
          preset: 'sway',
          amp: 1.2,
          origin: [196, 176],
          dur: 6.5,
          fever: 0.5,
        },
        { target, preset: 'float', amp: 0.7, dur: 3.2, fever: 0.5 },
      ],
    ),
    {
      target: 'hair',
      preset: 'sway',
      amp: 0.9,
      origin: [195, 126],
      dur: 4.3,
      delay: 0.4,
    },

    { target: 'lEye', preset: 'blink', dur: 4.8, fever: 0.3 },
    { target: 'rEye', preset: 'blink', dur: 4.8, fever: 0.3 },
    {
      target: 'lEye',
      preset: 'wince',
      dur: 6,
      at: [0.52, 0.72],
      sy: 0.35,
      fever: 0.4,
    },
    {
      target: 'rEye',
      preset: 'wince',
      dur: 6,
      at: [0.52, 0.72],
      sy: 0.35,
      fever: 0.4,
    },

    { target: 'lBrow', preset: 'float', amp: 0.45, dur: 3.6 },
    { target: 'rBrow', preset: 'float', amp: 0.45, dur: 3.6, delay: 0.3 },
    {
      target: 'lBrow',
      preset: 'wince',
      dur: 6,
      at: [0.5, 0.74],
      y: 0.9,
      rot: -9,
      fever: 0.6,
    },
    {
      target: 'rBrow',
      preset: 'wince',
      dur: 6,
      at: [0.5, 0.74],
      y: 0.9,
      rot: 9,
      fever: 0.6,
    },

    {
      target: 'nose',
      preset: 'wince',
      dur: 6,
      at: [0.28, 0.34],
      y: 0.4,
      sy: 0.93,
      origin: 'bottom',
    },
    {
      target: 'mouth',
      preset: 'breathe',
      amp: 0.14,
      sx: 0.5,
      sy: 1,
      dur: 3.2,
      fever: 0.8,
    },
    {
      target: 'mouth',
      preset: 'wince',
      dur: 6,
      at: [0.5, 0.74],
      sy: 0.8,
      sx: 1.12,
      fever: 0.4,
    },
    {
      target: 'thermometer',
      preset: 'sway',
      amp: 1.6,
      origin: [208, 157],
      dur: 4.2,
      fever: 0.4,
    },
    {
      target: 'lCheek',
      preset: 'pulse',
      amp: 0.07,
      opacity: 1,
      dur: 3.2,
      fever: 0.8,
    },
    {
      target: 'rCheek',
      preset: 'pulse',
      amp: 0.07,
      opacity: 1,
      dur: 3.2,
      fever: 0.8,
    },
    ...(['flushL', 'flushR'] as const).map((target) => ({
      target,
      preset: 'custom' as const,
      dur: 3.2,
      fever: 1,
      frames: {
        '0%': 'opacity:0;transform:none',
        '50%': 'opacity:.7;transform:scale(1.1)',
        '100%': 'opacity:0;transform:none',
      },
    })),
    {
      target: 'sweat',
      preset: 'custom',
      dur: 4.6,
      delay: 1.2,
      ease: 'ease-in',
      fever: 1,
      frames: {
        '0%': 'transform:translate(0px,-1px) scale(.4);opacity:0',
        '12%': 'transform:translate(0px,0px) scale(1);opacity:.95',
        '60%': 'transform:translate(1px,2px);opacity:.95',
        '100%': 'transform:translate(2px,10px);opacity:0',
      },
    },

    { target: 'pain1', preset: 'flash', dur: 1.3, fever: 0.5 },
    { target: 'pain2', preset: 'flash', dur: 1.3, delay: 0.45, fever: 0.5 },
    { target: 'pain3', preset: 'flash', dur: 1.3, delay: 0.9, fever: 0.5 },
    { target: 'chill1', preset: 'shiver', amp: 1.1, rot: 2, dur: 0.38, fever: 1 },
    {
      target: 'chill2',
      preset: 'shiver',
      amp: 1.1,
      rot: 2,
      dur: 0.33,
      delay: 0.1,
      fever: 1,
    },
    {
      target: 'chill3',
      preset: 'shiver',
      amp: 1.1,
      rot: 2,
      dur: 0.36,
      delay: 0.2,
      fever: 1,
    },
    {
      target: 'tissueInHand',
      preset: 'sway',
      amp: 3,
      origin: 'top-left',
      dur: 4,
      fever: 0.4,
    },

    { target: 'steam', preset: 'drift', amp: 5, opacity: 0.35, dur: 3.2 },
    { target: 'sign', preset: 'float', amp: 1.6, dur: 3.4 },
    {
      target: 'mercury',
      preset: 'grow',
      amp: 0.07,
      origin: 'bottom',
      dur: 3.4,
      fever: 1,
    },
    { target: 'tissueSheet', preset: 'sway', amp: 2.6, origin: 'bottom', dur: 3.1 },
    { target: 'plants', preset: 'sway', amp: 1.4, origin: 'bottom', dur: 6 },

    ...virusFloat('virus1', 0.8, 6),
    ...virusFloat('virus2', 3.2, -5),
    ...virusFloat('virus3', 5.5, 4),
  ],
};
