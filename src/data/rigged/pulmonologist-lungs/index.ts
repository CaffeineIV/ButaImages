import type { Rig, SceneNode } from '../../../engine/types';
import { group, shape } from '../../../engine/utils';

export const PULMO_INK = '#1D2A44';
export const PULMO_PANTS = '#2965FF';
export const PULMO_CORAL = '#FF6332';
export const PULMO_GOLD = '#F6C821';
export const PULMO_WHITE = '#FFFFFF';

const STROKE_MAIN: Record<string, string> = {
  stroke: PULMO_INK,
  strokeWidth: '5.2',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

/**
 * 1:1 Pure-code editorial vector illustration: Pulmonologist with Lung Chart.
 * Clean thick-ink editorial linework, dark-navy wavy hair, white lab coat with coral + badge,
 * cobalt blue trousers, chunky cloud-sole sneakers, tilted clipboard with breathing coral lungs,
 * and floating golden star.
 */
export const pulmonologistLungsScene: SceneNode = {
  t: 'svg',
  p: '',
  a: { viewBox: '0 0 500 500' },
  b: [0, 0, 500, 500],
  c: [
    // Subtle studio floor shadow for visual grounding
    group('Floor', [
      shape(
        'Floor/shadow',
        'ellipse',
        { cx: '248', cy: '458', rx: '96', ry: '10' },
        { fill: '#1D2A44', opacity: '0.07' },
        [152, 448, 344, 468],
      ),
    ]),

    // Main standing pulmonologist
    group('Character', [
      // Trousers & chunky sneakers (anchored firmly to the floor)
      group('Character/legs', [
        // Left chunky sneaker (viewer's left)
        group('Character/legs/shoeL', [
          // Dark navy thick undulating cloud sole
          shape(
            'Character/legs/shoeL/sole',
            'path',
            {
              d: 'M165,416 C153,424 159,444 185,445 C199,446 206,440 214,441 C226,444 238,438 237,424 L234,405 L199,396 Z',
            },
            { fill: PULMO_INK },
            [156, 396, 238, 445],
          ),
          // Crisp white rounded sneaker upper
          shape(
            'Character/legs/shoeL/upper',
            'path',
            {
              d: 'M203,388 C198,397 194,401 182,403 C168,406 164,418 175,425 C187,432 204,427 215,431 C224,434 233,430 234,418 L236,401 Z',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [166, 388, 236, 433],
          ),
          // Small dark navy sock/ankle gap inside cuff
          shape(
            'Character/legs/shoeL/ankle',
            'path',
            {
              d: 'M222,396 C220,406 225,414 234,408 L235,399 Z',
            },
            { fill: PULMO_INK },
            [220, 396, 235, 412],
          ),
        ]),

        // Right chunky sneaker (viewer's right)
        group('Character/legs/shoeR', [
          // Thick dark navy wavy sole
          shape(
            'Character/legs/shoeR/sole',
            'path',
            {
              d: 'M243,432 C233,441 240,459 264,458 C278,458 286,449 296,450 C310,451 321,440 315,424 L308,402 L273,400 Z',
            },
            { fill: PULMO_INK },
            [235, 400, 318, 458],
          ),
          // Crisp white rounded sneaker upper
          shape(
            'Character/legs/shoeR/upper',
            'path',
            {
              d: 'M274,395 C271,406 266,412 256,416 C243,421 241,435 254,441 C267,447 281,436 293,438 C305,440 314,432 311,419 L307,399 Z',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [243, 395, 313, 444],
          ),
          // Small dark navy ankle cuff notch
          shape(
            'Character/legs/shoeR/ankle',
            'path',
            {
              d: 'M293,399 C292,409 298,416 306,409 L307,400 Z',
            },
            { fill: PULMO_INK },
            [292, 399, 307, 414],
          ),
        ]),

        // Vibrant cobalt-blue trousers
        shape(
          'Character/legs/pants',
          'path',
          {
            d: 'M234,284 L200,387 L245,404 L267,290 L267,396 L313,402 L305,284 Z',
          },
          { fill: PULMO_PANTS, ...STROKE_MAIN },
          [200, 284, 313, 404],
        ),
      ]),

      // Breathing upper body (lab coat, V-neck undershirt, coral cross, tucked right arm)
      group('Character/torso', [
        // Inner white undershirt with crisp V-neck
        shape(
          'Character/torso/shirt',
          'path',
          {
            d: 'M252,159 L268,173 L288,157 L294,288 L234,288 Z',
          },
          { fill: PULMO_WHITE, ...STROKE_MAIN },
          [234, 157, 294, 288],
        ),

        // Left lab coat panel (behind clipboard)
        shape(
          'Character/torso/coatL',
          'path',
          {
            d: 'M257,159 C235,160 227,168 224,185 L210,322 L243,328 L257,159 Z',
          },
          { fill: PULMO_WHITE, ...STROKE_MAIN },
          [210, 159, 257, 328],
        ),

        // Right lab coat body panel
        shape(
          'Character/torso/coatR',
          'path',
          {
            d: 'M288,157 C308,162 320,174 328,195 L322,321 L282,324 L288,157 Z',
          },
          { fill: PULMO_WHITE, ...STROKE_MAIN },
          [282, 157, 328, 324],
        ),

        // Small coral-orange medical + badge on left chest
        shape(
          'Character/torso/crossBadge',
          'path',
          {
            d: 'M296,209 L296,226 M288,217.5 L304,217.5',
          },
          {
            fill: 'none',
            stroke: PULMO_CORAL,
            strokeWidth: '5.4',
            strokeLinecap: 'butt',
          },
          [288, 209, 304, 226],
        ),

        // Right bent arm & hand resting across waist
        group('Character/torso/rightArm', [
          // Outer bent sleeve curving to elbow and folding inward
          shape(
            'Character/torso/rightArm/sleeve',
            'path',
            {
              d: 'M288,157 C315,165 340,192 356,227 C362,240 355,250 340,253 L294,257 L294,226 L321,226 L300,194',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [288, 157, 360, 257],
          ),
          // Inner sleeve crease separating forearm from chest
          shape(
            'Character/torso/rightArm/crease',
            'path',
            { d: 'M321,226 L333,242' },
            { fill: 'none', ...STROKE_MAIN },
            [321, 226, 333, 242],
          ),
          // Cute rounded white hand resting beside cuff
          shape(
            'Character/torso/rightArm/hand',
            'path',
            {
              d: 'M294,227 C281,225 275,234 278,244 C281,252 288,255 294,254 Z',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [277, 226, 294, 255],
          ),
        ]),

        // Tilted navy clipboard with breathing coral-orange lungs & gripping left hand
        group('Character/torso/clipboard', [
          // Static -12.5deg tilt wrapper (keeps outer animated group transform pure)
          {
            t: 'g',
            p: 'Character/torso/clipboard/tilted',
            a: { transform: 'rotate(-12.5 204 238)' },
            b: [162, 175, 246, 293],
            c: [
              // Dark-navy clipboard backing frame
              shape(
                'Character/torso/clipboard/tilted/frame',
                'rect',
                { x: '162', y: '185', width: '84', height: '108', rx: '4' },
                { fill: PULMO_INK, ...STROKE_MAIN },
                [162, 185, 246, 293],
              ),
              // Crisp white chart sheet
              shape(
                'Character/torso/clipboard/tilted/paper',
                'rect',
                { x: '170', y: '194', width: '68', height: '90', rx: '1.5' },
                { fill: PULMO_WHITE },
                [170, 194, 238, 284],
              ),
              // Golden-yellow metal clipboard clip
              shape(
                'Character/torso/clipboard/tilted/clip',
                'path',
                {
                  d: 'M186,195 L222,195 C224,195 225,189 221,187 L213,186 C213,178 209,175 204,175 C199,175 195,178 195,186 L187,187 C183,189 184,195 186,195 Z',
                },
                { fill: PULMO_GOLD, ...STROKE_MAIN },
                [184, 175, 224, 195],
              ),
              // Animated breathing coral-orange lungs icon
              group('Character/torso/clipboard/tilted/lungs', [
                // Trachea & split bronchi
                shape(
                  'Character/torso/clipboard/tilted/lungs/trachea',
                  'path',
                  {
                    d: 'M204,204 L204,217 M204,216 L195,222 M204,216 L213,222',
                  },
                  {
                    fill: 'none',
                    stroke: PULMO_CORAL,
                    strokeWidth: '3.6',
                    strokeLinecap: 'round',
                    strokeLinejoin: 'round',
                  },
                  [195, 204, 213, 222],
                ),
                // Left lung lobe
                shape(
                  'Character/torso/clipboard/tilted/lungs/lobeL',
                  'path',
                  {
                    d: 'M200,218 C191,217 183,226 181,236 C179,245 184,250 190,248 C196,246 199,238 200,228 Z',
                  },
                  { fill: PULMO_CORAL },
                  [180, 218, 200, 249],
                ),
                // Right lung lobe
                shape(
                  'Character/torso/clipboard/tilted/lungs/lobeR',
                  'path',
                  {
                    d: 'M208,218 C217,217 225,226 227,236 C229,245 224,250 218,248 C212,246 209,238 208,228 Z',
                  },
                  { fill: PULMO_CORAL },
                  [208, 218, 228, 249],
                ),
              ]),
              // 3 clean horizontal dark-navy report lines
              shape(
                'Character/torso/clipboard/tilted/lines',
                'path',
                {
                  d: 'M179,257 L229,257 M179,266 L229,266 M179,275 L229,275',
                },
                {
                  fill: 'none',
                  stroke: PULMO_INK,
                  strokeWidth: '4.2',
                  strokeLinecap: 'round',
                },
                [179, 257, 229, 275],
              ),
            ],
          },

          // Rounded white left hand gripping the left edge of the clipboard
          shape(
            'Character/torso/clipboard/handL',
            'path',
            {
              d: 'M166,227 C153,227 149,239 156,247 C160,251 166,251 171,247 Z',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [151, 227, 171, 251],
          ),
        ]),

        // Head & wavy dark-navy hair (nods gently from neck pivot)
        group('Character/torso/head', [
          // Back/outer fluffy wavy dark-navy hair silhouette
          shape(
            'Character/torso/head/hairBack',
            'path',
            {
              d: 'M257,72 C264,62 287,64 298,77 C303,80 310,79 313,81 C312,87 308,89 304,91 C310,95 316,99 315,103 C313,113 308,119 302,123 C304,128 304,132 303,134 L240,134 C240,127 238,122 237,118 C229,118 224,115 223,111 C226,109 229,108 231,106 C226,105 223,102 223,98 C231,96 235,90 239,81 C243,72 251,69 257,72 Z',
            },
            { fill: PULMO_INK },
            [223, 63, 316, 134],
          ),
          // Clean minimalist blank white oval face
          shape(
            'Character/torso/head/face',
            'path',
            {
              d: 'M243,104 C251,103 256,99 259,95 C266,103 280,108 294,109 C297,125 289,141 267,142 C247,142 238,127 243,104 Z',
            },
            { fill: PULMO_WHITE, ...STROKE_MAIN },
            [240, 95, 296, 142],
          ),
        ]),
      ]),
    ]),

    // Floating plump golden 5-point star on the lower right
    group('Star', [
      shape(
        'Star/shape',
        'path',
        {
          d: 'M345,326 C347,325 349,329 351,330 C354,331 357,331 357,334 C357,336 354,338 354,340 C354,343 355,346 352,347 C350,348 348,345 345,346 C343,346 341,349 339,348 C337,346 338,343 337,341 C336,338 333,337 334,334 C335,332 338,332 340,330 C342,329 343,326 345,326 Z',
        },
        { fill: PULMO_GOLD },
        [334, 326, 357, 348],
      ),
    ]),
  ],
};

/**
 * Liquid-smooth animation rig for the Pulmonologist with Lung Chart.
 * Uses physiological breathing curves for torso & chart lungs, harmonic pendulum sways
 * for head and arm, and a twinkling float for the floating golden star.
 */
export const pulmonologistLungsRig: Rig = {
  title: 'Pulmonologist with Lung Chart',
  description: 'Editorial doctor with breathing lung chart, gentle nod, and floating golden star',
  baseAccentColor: PULMO_PANTS,
  secondaryAccentColor: PULMO_CORAL,
  faceViewBox: '146 58 214 246',
  intensityMode: 'motion',
  parts: {
    floor: 'Floor/shadow',
    torso: 'Character/torso',
    head: 'Character/torso/head',
    rightArm: 'Character/torso/rightArm',
    clipboard: 'Character/torso/clipboard',
    lungs: 'Character/torso/clipboard/tilted/lungs',
    crossBadge: 'Character/torso/crossBadge',
    star: 'Star',
  },
  animations: [
    // 1. Calm physiological chest breathing from waist pivot
    {
      target: 'torso',
      preset: 'breathe',
      dur: 4.4,
      ease: 'breathing',
      amp: 0.011,
      sx: 0.6,
      sy: 1.15,
      y: -1.4,
      origin: [268, 286],
      fever: 0.55,
    },
    // 2. Ground shadow breathes subtly in phase
    {
      target: 'floor',
      preset: 'breathe',
      dur: 4.4,
      ease: 'breathing',
      amp: 0.025,
      sx: 1,
      sy: 0.4,
      origin: 'center',
      fever: 0.4,
    },
    // 3. Gentle editorial head nod from neck pivot
    {
      target: 'head',
      preset: 'nod',
      dur: 5.4,
      delay: -0.7,
      ease: 'organic',
      amp: 2.1,
      y: 1.2,
      origin: [267, 144],
      fever: 0.65,
    },
    // 4. Right bent arm subtle relaxed sway
    {
      target: 'rightArm',
      preset: 'sway',
      dur: 4.8,
      delay: -1.1,
      ease: 'pendulum',
      amp: 1.6,
      origin: [294, 168],
      fever: 0.55,
    },
    // 5. Clipboard floats gently with soft tilt follow-through
    {
      target: 'clipboard',
      preset: 'float',
      dur: 4.4,
      delay: -0.45,
      ease: 'sine',
      amp: 2.6,
      x: 0.8,
      origin: [204, 240],
      fever: 0.65,
    },
    {
      target: 'clipboard',
      preset: 'sway',
      dur: 6.2,
      delay: -1.6,
      ease: 'pendulum',
      amp: 1.2,
      origin: [204, 240],
      fever: 0.5,
    },
    // 6. Coral-orange lungs on the chart softly inhale and exhale!
    {
      target: 'lungs',
      preset: 'breathe',
      dur: 3.6,
      ease: 'breathing',
      amp: 0.052,
      sx: 1.15,
      sy: 0.95,
      origin: [204, 224],
      fever: 0.85,
    },
    // 7. Subtle reassuring pulse on the coral chest cross badge
    {
      target: 'crossBadge',
      preset: 'pulse',
      dur: 3.6,
      delay: -0.3,
      ease: 'sine',
      amp: 0.05,
      opacity: 0.88,
      origin: [296, 217.5],
      fever: 0.5,
    },
    // 8. Floating golden star twinkles & glides softly
    {
      target: 'star',
      preset: 'sparkle',
      dur: 4.0,
      delay: -0.9,
      ease: 'sine',
      amp: 0.11,
      rot: 10,
      y: -4.5,
      opacity: 0.86,
      origin: [345, 337],
      fever: 0.75,
    },
  ],
};
