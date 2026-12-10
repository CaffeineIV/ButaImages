import type { Rig, SceneNode } from '../../../engine/types';
import { group, shape } from '../../../engine/utils';

export const DOG_FUR = '#8D5428';
export const DOG_INK = '#111111';
export const DOG_BLUE = '#49A9F6';
export const DOG_PINK = '#F6B6C9';
export const DOG_RED = '#E3523B';
export const DOG_WHITE = '#FFFFFF';

const INK_STROKE: Record<string, string> = {
  stroke: DOG_INK,
  strokeWidth: '5.5',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

/**
 * 1:1 Pure-code hand-drawn vector illustration: Nurse Dog with Lung Chart.
 * Charming fuzzy chocolate-brown standing dog with organic scalloped black ink fur linework,
 * crisp white nurse cap with coral-red cross, floppy solid-black ears, wagging tail,
 * and sky-blue clipboard displaying breathing pastel-pink lungs.
 */
export const nurseDogLungsScene: SceneNode = {
  t: 'svg',
  p: '',
  a: { viewBox: '0 0 440 560' },
  b: [0, 0, 440, 560],
  c: [
    // Subtle soft ground shadow
    group('Floor', [
      shape(
        'Floor/shadow',
        'ellipse',
        { cx: '205', cy: '509', rx: '86', ry: '10' },
        { fill: DOG_INK, opacity: '0.07' },
        [119, 499, 291, 519],
      ),
    ]),

    // Main Nurse Dog character
    group('Character', [
      // Wagging brown tail peeking from lower right behind body
      group('Character/tail', [
        shape(
          'Character/tail/shape',
          'path',
          {
            d: 'M262,424 C284,421 313,421 315,431 C317,441 290,446 262,444 Z',
          },
          { fill: DOG_FUR, ...INK_STROKE },
          [262, 421, 316, 445],
        ),
      ]),

      // Left fuzzy brown arm extending gently down-left
      group('Character/leftArm', [
        shape(
          'Character/leftArm/shape',
          'path',
          {
            d: 'M146,276 C133,280 119,290 109,302 C101,307 95,317 95,326 C87,333 90,342 98,345 C101,353 111,357 120,351 C130,351 141,346 149,336 Z',
          },
          { fill: DOG_FUR, ...INK_STROKE },
          [90, 276, 149, 355],
        ),
      ]),

      // Breathing fuzzy brown body, head, floppy ears, face, nurse cap & clipboard
      group('Character/body', [
        // Left floppy solid-black ear
        group('Character/body/earL', [
          shape(
            'Character/body/earL/shape',
            'path',
            {
              d: 'M165,93 C151,92 140,100 133,113 C124,129 110,130 101,146 C93,160 100,175 116,174 C131,173 141,158 148,144 C153,134 159,122 167,114 Z',
            },
            { fill: DOG_INK },
            [96, 92, 167, 174],
          ),
        ]),

        // Right floppy solid-black ear
        group('Character/body/earR', [
          shape(
            'Character/body/earR/shape',
            'path',
            {
              d: 'M257,100 C273,98 286,108 292,124 C298,140 314,149 321,164 C326,178 317,192 301,190 C286,188 279,170 274,154 C269,140 264,124 256,115 Z',
            },
            { fill: DOG_INK },
            [256, 99, 323, 191],
          ),
        ]),

        // Fluffy brown standing body + head + stumpy paw-legs with scalloped hand-drawn ink outline
        shape(
          'Character/body/furSilhouette',
          'path',
          {
            d: [
              'M167,104 C193,108 228,110 256,105',
              'C262,116 266,128 264,137',
              'C270,145 270,157 266,164',
              'C272,174 268,187 265,196',
              'C270,206 268,220 264,230',
              'L263,360',
              'C269,372 269,386 265,397',
              'C271,410 269,424 266,436',
              'C271,449 268,465 264,475',
              'C264,487 259,498 250,502',
              'C244,507 236,506 231,502',
              'C223,508 212,506 208,496',
              'C202,484 200,464 199,446',
              'L195,446',
              'C194,464 192,486 184,498',
              'C177,507 166,507 159,502',
              'C151,507 141,505 137,497',
              'C132,487 130,473 132,462',
              'C126,450 128,434 132,422',
              'C125,408 128,393 133,381',
              'C128,368 132,354 137,344',
              'C132,331 135,317 139,306',
              'C134,294 137,280 142,270',
              'C138,257 141,244 145,235',
              'C140,224 143,212 147,204',
              'C141,192 144,179 148,171',
              'C144,160 148,148 153,140',
              'C151,126 157,113 167,104 Z',
            ].join(' '),
          },
          { fill: DOG_FUR, ...INK_STROKE },
          [127, 104, 272, 507],
        ),

        // Cute horizontal crotch seam between the two stumpy fuzzy legs
        shape(
          'Character/body/legSeam',
          'path',
          { d: 'M184,446 L210,446' },
          { fill: 'none', ...INK_STROKE },
          [184, 446, 210, 446],
        ),

        // Face features (dot eyes, plump black nose, gentle fuzzy muzzle line)
        group('Character/body/face', [
          shape(
            'Character/body/face/lEye',
            'ellipse',
            { cx: '183', cy: '146', rx: '4.5', ry: '4.2' },
            { fill: DOG_INK },
            [178.5, 141.8, 187.5, 150.2],
          ),
          shape(
            'Character/body/face/rEye',
            'ellipse',
            { cx: '235', cy: '150', rx: '4.5', ry: '4.2' },
            { fill: DOG_INK },
            [230.5, 145.8, 239.5, 154.2],
          ),
          // Plump solid-black oval nose
          shape(
            'Character/body/face/nose',
            'path',
            {
              d: 'M182,167 C185,154 202,151 215,154 C228,157 235,168 231,176 C225,184 206,184 194,181 C184,179 180,173 182,167 Z',
            },
            { fill: DOG_INK },
            [181, 152, 233, 183],
          ),
          // Organic hand-drawn fuzzy jowl / chin contour
          shape(
            'Character/body/face/muzzle',
            'path',
            {
              d: 'M161,163 C156,170 154,180 158,187 C157,196 164,202 174,203 C181,210 190,213 200,213 M254,170 C252,178 255,187 251,193 C248,199 242,202 236,204',
            },
            {
              fill: 'none',
              stroke: DOG_INK,
              strokeWidth: '4.8',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
            [155, 163, 255, 213],
          ),
        ]),

        // White nurse cap with coral-red medical cross
        group('Character/body/nurseCap', [
          shape(
            'Character/body/nurseCap/brim',
            'path',
            {
              d: 'M161,81 C188,58 232,60 258,80 C257,94 254,104 248,111 C223,115 191,114 168,108 C163,101 161,91 161,81 Z',
            },
            { fill: DOG_WHITE, ...INK_STROKE },
            [161, 61, 258, 114],
          ),
          shape(
            'Character/body/nurseCap/cross',
            'path',
            {
              d: 'M203,76 L216,76 L216,84 L227,84 L227,95 L216,95 L216,103 L203,103 L203,95 L192,95 L192,84 L203,84 Z',
            },
            {
              fill: DOG_RED,
              stroke: DOG_INK,
              strokeWidth: '4.2',
              strokeLinejoin: 'round',
            },
            [192, 76, 227, 103],
          ),
        ]),

        // Sky-blue clipboard + pastel pink lungs + gripping fuzzy right paw
        group('Character/body/clipboardGroup', [
          // Slightly tilted clipboard (-3.2deg static inner tilt)
          {
            t: 'g',
            p: 'Character/body/clipboardGroup/board',
            a: { transform: 'rotate(-3.2 240 288)' },
            b: [172, 196, 308, 370],
            c: [
              // Sky-blue board
              shape(
                'Character/body/clipboardGroup/board/frame',
                'rect',
                { x: '172', y: '214', width: '136', height: '156', rx: '2' },
                { fill: DOG_BLUE, ...INK_STROKE },
                [172, 214, 308, 370],
              ),
              // Crisp white chart paper
              shape(
                'Character/body/clipboardGroup/board/paper',
                'rect',
                { x: '185', y: '217', width: '110', height: '130', rx: '1' },
                {
                  fill: DOG_WHITE,
                  stroke: DOG_INK,
                  strokeWidth: '4.6',
                  strokeLinejoin: 'round',
                },
                [185, 217, 295, 347],
              ),
              // Solid-black rounded clip at top
              shape(
                'Character/body/clipboardGroup/board/clip',
                'path',
                {
                  d: 'M197,208 L217,208 C219,195 247,195 250,207 L277,207 C279,207 280,224 277,225 L197,227 C194,227 194,208 197,208 Z',
                },
                { fill: DOG_INK },
                [194, 196, 280, 227],
              ),
              // Animated breathing pastel-pink lungs diagram
              group('Character/body/clipboardGroup/board/lungs', [
                // Trachea & split bronchi
                shape(
                  'Character/body/clipboardGroup/board/lungs/trachea',
                  'path',
                  {
                    d: 'M234,238 L244,238 L244,254 L256,264 L251,270 L240,260 L229,270 L224,264 L235,254 Z',
                  },
                  {
                    fill: DOG_PINK,
                    stroke: DOG_INK,
                    strokeWidth: '4.2',
                    strokeLinejoin: 'round',
                  },
                  [224, 238, 256, 270],
                ),
                // Left pastel-pink lung lobe
                shape(
                  'Character/body/clipboardGroup/board/lungs/lobeL',
                  'path',
                  {
                    d: 'M228,257 C216,257 205,274 201,291 C198,303 206,309 218,306 C228,303 236,294 236,277 C236,266 233,257 228,257 Z',
                  },
                  {
                    fill: DOG_PINK,
                    stroke: DOG_INK,
                    strokeWidth: '4.2',
                    strokeLinejoin: 'round',
                  },
                  [200, 257, 236, 307],
                ),
                // Right pastel-pink lung lobe
                shape(
                  'Character/body/clipboardGroup/board/lungs/lobeR',
                  'path',
                  {
                    d: 'M252,257 C264,257 276,274 281,290 C285,302 276,308 264,305 C254,302 246,293 246,277 C246,266 248,257 252,257 Z',
                  },
                  {
                    fill: DOG_PINK,
                    stroke: DOG_INK,
                    strokeWidth: '4.2',
                    strokeLinejoin: 'round',
                  },
                  [246, 257, 282, 306],
                ),
              ]),
              // 3 hand-drawn black horizontal chart lines
              shape(
                'Character/body/clipboardGroup/board/lines',
                'path',
                {
                  d: 'M208,318 L249,317 M208,327 L250,326 M208,336 L284,335',
                },
                {
                  fill: 'none',
                  stroke: DOG_INK,
                  strokeWidth: '4.1',
                  strokeLinecap: 'round',
                },
                [208, 317, 284, 336],
              ),
            ],
          },

          // Fluffy brown right paw gripping the right edge of the clipboard
          shape(
            'Character/body/clipboardGroup/paw',
            'path',
            {
              d: 'M293,254 C302,249 313,253 317,255 C328,254 333,263 330,271 C337,276 336,288 330,294 C328,303 317,306 308,302 C298,302 292,296 292,289 C284,284 285,274 290,270 C285,264 287,257 293,254 Z',
            },
            { fill: DOG_FUR, ...INK_STROKE },
            [285, 251, 336, 304],
          ),
        ]),
      ]),
    ]),
  ],
};

/**
 * Liquid-smooth animation rig for Nurse Dog with Lung Chart.
 * Features a joyful pendulum tail wag, soft out-of-phase floppy ear bobs, natural double-blink,
 * physiological breathing torso + pastel-pink lungs, and gentle floating clipboard & nurse cap.
 */
export const nurseDogLungsRig: Rig = {
  title: 'Nurse Dog with Lung Chart',
  description: 'Hand-drawn fuzzy nurse dog with wagging tail, floppy ears, and breathing pink lung chart',
  baseAccentColor: DOG_BLUE,
  secondaryAccentColor: DOG_PINK,
  faceViewBox: '96 54 246 218',
  intensityMode: 'motion',
  parts: {
    floor: 'Floor/shadow',
    tail: 'Character/tail',
    leftArm: 'Character/leftArm',
    body: 'Character/body',
    earL: 'Character/body/earL',
    earR: 'Character/body/earR',
    lEye: 'Character/body/face/lEye',
    rEye: 'Character/body/face/rEye',
    nurseCap: 'Character/body/nurseCap',
    clipboardGroup: 'Character/body/clipboardGroup',
    lungs: 'Character/body/clipboardGroup/board/lungs',
  },
  animations: [
    // 1. Happy liquid-smooth pendulum tail wag!
    {
      target: 'tail',
      preset: 'wag',
      dur: 1.35,
      ease: 'pendulum',
      amp: 11.5,
      y: -1.2,
      origin: [264, 434],
      fever: 0.9,
    },
    // 2. Gentle standing body breathing anchored at feet
    {
      target: 'body',
      preset: 'breathe',
      dur: 3.8,
      ease: 'breathing',
      amp: 0.011,
      sx: 0.7,
      sy: 1.15,
      origin: [204, 502],
      fever: 0.55,
    },
    // 3. Soft shadow pulse synced to body breath
    {
      target: 'floor',
      preset: 'breathe',
      dur: 3.8,
      ease: 'breathing',
      amp: 0.024,
      sx: 1,
      sy: 0.35,
      origin: 'center',
      fever: 0.4,
    },
    // 4. Floppy black ears gently sway out of phase with harmonic pendulum curve
    {
      target: 'earL',
      preset: 'sway',
      dur: 3.6,
      delay: -0.4,
      ease: 'pendulum',
      amp: 4.2,
      origin: [160, 102],
      fever: 0.75,
    },
    {
      target: 'earR',
      preset: 'sway',
      dur: 3.6,
      delay: -2.0,
      ease: 'pendulum',
      amp: 4.4,
      origin: [260, 108],
      fever: 0.75,
    },
    // 5. Left fuzzy arm swings softly at side
    {
      target: 'leftArm',
      preset: 'sway',
      dur: 4.0,
      delay: -0.9,
      ease: 'pendulum',
      amp: 3.4,
      origin: [144, 286],
      fever: 0.65,
    },
    // 6. Nurse cap sits buoyantly on the head
    {
      target: 'nurseCap',
      preset: 'float',
      dur: 3.8,
      delay: -0.25,
      ease: 'sine',
      amp: 1.5,
      origin: [210, 96],
      fever: 0.5,
    },
    // 7. Cute synced eye blinks
    {
      target: 'lEye',
      preset: 'blink',
      dur: 4.6,
      at: [0.87, 0.93],
      ease: 'snap',
      origin: [183, 146],
    },
    {
      target: 'rEye',
      preset: 'blink',
      dur: 4.6,
      at: [0.87, 0.93],
      ease: 'snap',
      origin: [235, 150],
    },
    // 8. Clipboard + gripping right paw glide gently
    {
      target: 'clipboardGroup',
      preset: 'float',
      dur: 3.8,
      delay: -0.5,
      ease: 'sine',
      amp: 2.2,
      origin: [240, 288],
      fever: 0.6,
    },
    // 9. Pastel-pink lungs on the chart breathe softly in & out!
    {
      target: 'lungs',
      preset: 'breathe',
      dur: 3.4,
      ease: 'breathing',
      amp: 0.052,
      sx: 1.15,
      sy: 0.95,
      origin: [241, 274],
      fever: 0.85,
    },
  ],
};
