import type { SceneNode } from '../../../engine/types';
import { group, shape } from '../../../engine/utils';

/**
 * 1:1 vector SceneNode replication of the attached laughing green bacteria illustration
 * (native 829 × 709 coordinate space, pixel-measured against reference).
 *
 * Palette:
 *   Primary bright microbe green (remappable): #4BE080
 *   Secondary crescent shade green (remappable): #4ACC8A
 *   Highlight mint spots & spike gloss: #9DEDB8
 *   Deep plum cartoon ink, mouth cavity & pupils: #441A36
 *   Golden yellow teeth: #FFC417
 *   Coral-pink tongue: #FF4F7C
 *   Ground shadow: #E4E8EC
 */

export const BACT_GREEN = '#4BE080';
export const BACT_SHADE = '#4ACC8A';
export const BACT_MINT = '#9DEDB8';
export const BACT_INK = '#441A36';
export const BACT_TOOTH = '#FFC417';
export const BACT_TONGUE = '#FF4F7C';
export const BACT_SHADOW = '#E4E8EC';

const MCX = 432;
const MCY = 396.5;
const MR = 172;

const round = (n: number) => +n.toFixed(1);

function pt(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [round(cx + Math.cos(rad) * r), round(cy + Math.sin(rad) * r)];
}

/**
 * Builds one of the 12 rounded lollipop spikes of the main bacteria
 * as a single seamless closed path (stalk + bulb) + outer mint gloss oval.
 */
function buildMainSpike(index: number, deg: number): SceneNode {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Local (x along spoke, y perpendicular) -> global SVG coords
  const toGlobal = (lx: number, ly: number): [number, number] => [
    round(MCX + lx * cos - ly * sin),
    round(MCY + lx * sin + ly * cos),
  ];

  const baseR = 160;
  const bulbCenterR = 228;
  const bulbR = 23.5;
  const stalkHalfW = 9.2;
  // Exact geometric intersection between y = ±stalkHalfW and bulb circle
  const joinR = bulbCenterR - Math.sqrt(bulbR * bulbR - stalkHalfW * stalkHalfW);

  const [bx1, by1] = toGlobal(baseR, -stalkHalfW);
  const [jx1, jy1] = toGlobal(joinR, -stalkHalfW);
  const [jx2, jy2] = toGlobal(joinR, stalkHalfW);
  const [bx2, by2] = toGlobal(baseR, stalkHalfW);

  const d = `M${bx1},${by1} L${jx1},${jy1} A${bulbR},${bulbR} 0 1 1 ${jx2},${jy2} L${bx2},${by2} Z`;

  const [tipX, tipY] = toGlobal(bulbCenterR + bulbR, 0);
  const [hlX, hlY] = toGlobal(bulbCenterR + 9.5, 0);

  const minX = Math.min(bx1, bx2, tipX - bulbR);
  const maxX = Math.max(bx1, bx2, tipX + bulbR);
  const minY = Math.min(by1, by2, tipY - bulbR);
  const maxY = Math.max(by1, by2, tipY + bulbR);

  return group(`Bacteria/spikes/s${index}`, [
    shape(
      `Bacteria/spikes/s${index}/stem`,
      'path',
      { d },
      {
        fill: BACT_GREEN,
        stroke: BACT_INK,
        strokeWidth: '6.5',
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      [minX, minY, maxX, maxY],
    ),
    shape(
      `Bacteria/spikes/s${index}/gloss`,
      'ellipse',
      {
        cx: String(hlX),
        cy: String(hlY),
        rx: '4.2',
        ry: '7.8',
        transform: `rotate(${round(deg)} ${hlX} ${hlY})`,
      },
      { fill: BACT_MINT },
      [hlX - 8, hlY - 8, hlX + 8, hlY + 8],
    ),
  ]);
}

interface SatSpot {
  x: number;
  y: number;
  r: number;
  fill: string;
}

function buildSatellite(
  id: string,
  clipId: string,
  cx: number,
  cy: number,
  bodyR: number,
  pinOuterR: number,
  pinKnobR: number,
  pinStrokeW: number,
  bodyStrokeW: number,
  startDeg: number,
  shadeOffset: [number, number],
  spots: SatSpot[],
): SceneNode {
  const pins: SceneNode[] = [];
  for (let i = 0; i < 12; i++) {
    const deg = startDeg + i * 30;
    const [x1, y1] = pt(cx, cy, bodyR - 2, deg);
    const [x2, y2] = pt(cx, cy, pinOuterR, deg);
    pins.push(
      shape(
        `${id}/pins/l${i}`,
        'line',
        { x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2) },
        { stroke: BACT_INK, strokeWidth: String(pinStrokeW), strokeLinecap: 'round' },
        [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
      ),
    );
    pins.push(
      shape(
        `${id}/pins/k${i}`,
        'circle',
        { cx: String(x2), cy: String(y2), r: String(pinKnobR) },
        { fill: BACT_INK },
        [x2 - pinKnobR, y2 - pinKnobR, x2 + pinKnobR, y2 + pinKnobR],
      ),
    );
  }

  const outerPad = bodyR + 8;
  const sx = round(cx + shadeOffset[0]);
  const sy = round(cy + shadeOffset[1]);
  const sr = round(bodyR - 1);
  // Even-odd crescent ring clipped to the satellite circle
  const crescentD = [
    `M${round(cx - outerPad)},${round(cy - outerPad)}`,
    `H${round(cx + outerPad)}`,
    `V${round(cy + outerPad)}`,
    `H${round(cx - outerPad)} Z`,
    `M${round(sx + sr)},${sy}`,
    `A${sr},${sr} 0 1 0 ${round(sx - sr)},${sy}`,
    `A${sr},${sr} 0 1 0 ${round(sx + sr)},${sy} Z`,
  ].join(' ');

  return group(id, [
    group(`${id}/pins`, pins),
    shape(
      `${id}/fill`,
      'circle',
      { cx: String(cx), cy: String(cy), r: String(bodyR) },
      { fill: BACT_GREEN },
      [cx - bodyR, cy - bodyR, cx + bodyR, cy + bodyR],
    ),
    {
      t: 'g',
      p: `${id}/inner`,
      a: { clipPath: `url(#${clipId})` },
      b: [cx - bodyR, cy - bodyR, cx + bodyR, cy + bodyR],
      c: [
        shape(
          `${id}/inner/shade`,
          'path',
          { d: crescentD, fillRule: 'evenodd' },
          { fill: BACT_SHADE },
          [cx - bodyR, cy - bodyR, cx + bodyR, cy + bodyR],
        ),
        ...spots.map((sp, i) =>
          shape(
            `${id}/inner/spot${i}`,
            'circle',
            { cx: String(sp.x), cy: String(sp.y), r: String(sp.r) },
            { fill: sp.fill },
            [sp.x - sp.r, sp.y - sp.r, sp.x + sp.r, sp.y + sp.r],
          ),
        ),
      ],
    },
    shape(
      `${id}/stroke`,
      'circle',
      { cx: String(cx), cy: String(cy), r: String(bodyR) },
      { fill: 'none', stroke: BACT_INK, strokeWidth: String(bodyStrokeW) },
      [cx - bodyR, cy - bodyR, cx + bodyR, cy + bodyR],
    ),
  ]);
}

// Shared exact clip contours for eyes, mouth, and body shading
const LEYE_D =
  'M376,304 L461,355 C449,380 416,390 388,376 C366,363 363,328 376,304 Z';
const REYE_D =
  'M461,355 L498,325 C514,343 516,366 501,374 C487,382 470,372 461,355 Z';
const MOUTH_D =
  'M314,386 C340,374 374,386 410,404 C444,419 478,423 504,405 C524,391 544,395 552,414 C559,441 546,484 514,505 C470,530 392,526 344,492 C305,464 295,409 314,386 Z';

// Main body bottom-right crescent shade (evenodd cutout shifted up-left by -17, -16)
const BODY_SHADE_D = [
  `M${MCX - MR - 20},${MCY - MR - 20} H${MCX + MR + 20} V${MCY + MR + 20} H${MCX - MR - 20} Z`,
  `M${MCX - 17 + (MR - 3)},${MCY - 16}`,
  `A${MR - 3},${MR - 3} 0 1 0 ${MCX - 17 - (MR - 3)},${MCY - 16}`,
  `A${MR - 3},${MR - 3} 0 1 0 ${MCX - 17 + (MR - 3)},${MCY - 16} Z`,
].join(' ');

export const laughingBacteriaScene: SceneNode = {
  t: 'svg',
  p: '',
  a: { viewBox: '0 0 829 709' },
  b: [0, 0, 829, 709],
  c: [
    // ---- DEFS: exact clip paths for body shade, eyes, mouth, and satellites ----
    {
      t: 'defs',
      p: 'defs',
      c: [
        {
          t: 'clipPath',
          p: 'defs/bodyClip',
          a: { id: 'bact-body-clip' },
          c: [
            shape(
              'defs/bodyClip/c',
              'circle',
              { cx: String(MCX), cy: String(MCY), r: String(MR - 2) },
              {},
              [MCX - MR, MCY - MR, MCX + MR, MCY + MR],
            ),
          ],
        },
        {
          t: 'clipPath',
          p: 'defs/lEyeClip',
          a: { id: 'bact-leye-clip' },
          c: [shape('defs/lEyeClip/p', 'path', { d: LEYE_D }, {}, [365, 304, 461, 386])],
        },
        {
          t: 'clipPath',
          p: 'defs/rEyeClip',
          a: { id: 'bact-reye-clip' },
          c: [shape('defs/rEyeClip/p', 'path', { d: REYE_D }, {}, [461, 323, 516, 378])],
        },
        {
          t: 'clipPath',
          p: 'defs/mouthClip',
          a: { id: 'bact-mouth-clip' },
          c: [shape('defs/mouthClip/p', 'path', { d: MOUTH_D }, {}, [298, 376, 560, 528])],
        },
        {
          t: 'clipPath',
          p: 'defs/sat1Clip',
          a: { id: 'bact-sat1-clip' },
          c: [
            shape(
              'defs/sat1Clip/c',
              'circle',
              { cx: '677.4', cy: '96.5', r: '38' },
              {},
              [639.4, 58.5, 715.4, 134.5],
            ),
          ],
        },
        {
          t: 'clipPath',
          p: 'defs/sat2Clip',
          a: { id: 'bact-sat2-clip' },
          c: [
            shape(
              'defs/sat2Clip/c',
              'circle',
              { cx: '136.5', cy: '610', r: '24' },
              {},
              [112.5, 586, 160.5, 634],
            ),
          ],
        },
      ],
    },

    // ---- 1. FLOOR SHADOW ----
    group('Shadow', [
      shape(
        'Shadow/oval',
        'ellipse',
        { cx: '431.5', cy: '680.5', rx: '173.5', ry: '18.5' },
        { fill: BACT_SHADOW },
        [258, 662, 605, 699],
      ),
    ]),

    // ---- 2. SATELLITE MICROBES ----
    buildSatellite(
      'SatTopRight',
      'bact-sat1-clip',
      677.4,
      96.5,
      39,
      58,
      5.2,
      3.6,
      4.8,
      5,
      [-7, -7],
      [
        { x: 661, y: 115, r: 8, fill: BACT_MINT },
        { x: 669, y: 91, r: 3, fill: BACT_MINT },
        { x: 687, y: 91, r: 5, fill: BACT_SHADE },
      ],
    ),
    buildSatellite(
      'SatBottomLeft',
      'bact-sat2-clip',
      136.5,
      610,
      25,
      38,
      3.8,
      2.8,
      4.2,
      0,
      [-5, -5],
      [
        { x: 127.5, y: 623.5, r: 5, fill: BACT_MINT },
        { x: 131, y: 606.5, r: 2, fill: BACT_MINT },
        { x: 143, y: 607, r: 3.5, fill: BACT_SHADE },
      ],
    ),

    // ---- 3. MAIN LAUGHING BACTERIA ----
    group('Bacteria', [
      // 3a. 12 radial lollipop spikes behind the body outline
      group(
        'Bacteria/spikes',
        Array.from({ length: 12 }, (_, k) => buildMainSpike(k, 0.9 + k * 30)),
      ),

      // 3b. Main circular body, crescent shade & 6 mint spots
      group('Bacteria/body', [
        shape(
          'Bacteria/body/fill',
          'circle',
          { cx: String(MCX), cy: String(MCY), r: String(MR) },
          { fill: BACT_GREEN },
          [MCX - MR, MCY - MR, MCX + MR, MCY + MR],
        ),
        {
          t: 'g',
          p: 'Bacteria/body/inner',
          a: { clipPath: 'url(#bact-body-clip)' },
          b: [MCX - MR, MCY - MR, MCX + MR, MCY + MR],
          c: [
            shape(
              'Bacteria/body/inner/shade',
              'path',
              { d: BODY_SHADE_D, fillRule: 'evenodd' },
              { fill: BACT_SHADE },
              [MCX - MR, MCY - MR, MCX + MR, MCY + MR],
            ),
            shape(
              'Bacteria/body/inner/spot0',
              'circle',
              { cx: '424.6', cy: '264.3', r: '13.5' },
              { fill: BACT_MINT },
              [411.1, 250.8, 438.1, 277.8],
            ),
            shape(
              'Bacteria/body/inner/spot1',
              'circle',
              { cx: '506.8', cy: '269.4', r: '13.5' },
              { fill: BACT_MINT },
              [493.3, 255.9, 520.3, 282.9],
            ),
            shape(
              'Bacteria/body/inner/spot2',
              'circle',
              { cx: '368.9', cy: '278.4', r: '8.5' },
              { fill: BACT_MINT },
              [360.4, 269.9, 377.4, 286.9],
            ),
            shape(
              'Bacteria/body/inner/spot3',
              'circle',
              { cx: '472.7', cy: '297.1', r: '4.2' },
              { fill: BACT_MINT },
              [468.5, 292.9, 476.9, 301.3],
            ),
            shape(
              'Bacteria/body/inner/spot4',
              'circle',
              { cx: '321.6', cy: '335.7', r: '9' },
              { fill: BACT_MINT },
              [312.6, 326.7, 330.6, 344.7],
            ),
            shape(
              'Bacteria/body/inner/spot5',
              'circle',
              { cx: '553.4', cy: '347.6', r: '4.2' },
              { fill: BACT_MINT },
              [549.2, 343.4, 557.6, 351.8],
            ),
          ],
        },
        shape(
          'Bacteria/body/stroke',
          'circle',
          { cx: String(MCX), cy: String(MCY), r: String(MR) },
          { fill: 'none', stroke: BACT_INK, strokeWidth: '6.5' },
          [MCX - MR, MCY - MR, MCX + MR, MCY + MR],
        ),
      ]),

      // 3c. Expressive Face (mouth, teeth, tongue, eyes & pupils)
      group('Bacteria/face', [
        // Wide open laughing mouth
        group('Bacteria/face/mouth', [
          shape(
            'Bacteria/face/mouth/cavity',
            'path',
            { d: MOUTH_D },
            { fill: BACT_INK },
            [298, 376, 560, 528],
          ),
          {
            t: 'g',
            p: 'Bacteria/face/mouth/inner',
            a: { clipPath: 'url(#bact-mouth-clip)' },
            b: [298, 376, 560, 528],
            c: [
              // Pink heart-lobed tongue
              group('Bacteria/face/mouth/inner/tongue', [
                shape(
                  'Bacteria/face/mouth/inner/tongue/shape',
                  'path',
                  {
                    d: 'M324,485 C336,445 385,436 410,466 C432,456 468,468 475,516 L465,536 L325,530 Z',
                  },
                  { fill: BACT_TONGUE },
                  [324, 444, 475, 528],
                ),
              ]),
              // 4 golden yellow crooked teeth hanging from upper lip
              group('Bacteria/face/mouth/inner/teeth', [
                shape(
                  'Bacteria/face/mouth/inner/teeth/t1',
                  'path',
                  {
                    d: 'M343,378 L382,388 C380,405 370,412 357,410 C346,408 342,395 343,378 Z',
                  },
                  { fill: BACT_TOOTH },
                  [343, 378, 382, 411],
                ),
                shape(
                  'Bacteria/face/mouth/inner/teeth/t2',
                  'path',
                  {
                    d: 'M385,394 L421,405 C419,422 409,430 397,427 C387,424 384,410 385,394 Z',
                  },
                  { fill: BACT_TOOTH },
                  [385, 394, 421, 428],
                ),
                shape(
                  'Bacteria/face/mouth/inner/teeth/t3',
                  'path',
                  {
                    d: 'M486,406 L512,397 C512,421 505,434 497,433 C489,432 486,419 486,406 Z',
                  },
                  { fill: BACT_TOOTH },
                  [486, 397, 512, 433],
                ),
                shape(
                  'Bacteria/face/mouth/inner/teeth/t4',
                  'path',
                  {
                    d: 'M516,396 L536,394 C535,413 529,423 523,422 C518,421 516,409 516,396 Z',
                  },
                  { fill: BACT_TOOTH },
                  [516, 394, 536, 422],
                ),
              ]),
            ],
          },
          shape(
            'Bacteria/face/mouth/outline',
            'path',
            { d: MOUTH_D },
            {
              fill: 'none',
              stroke: BACT_INK,
              strokeWidth: '6.5',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
            [298, 376, 560, 528],
          ),
        ]),

        // Left eye (larger angry/mischievous slanted eye)
        group('Bacteria/face/lEye', [
          shape(
            'Bacteria/face/lEye/bg',
            'path',
            { d: LEYE_D },
            { fill: '#FFFFFF' },
            [365, 304, 461, 386],
          ),
          {
            t: 'g',
            p: 'Bacteria/face/lEye/inner',
            a: { clipPath: 'url(#bact-leye-clip)' },
            b: [365, 304, 461, 386],
            c: [
              // Subtle cool sclera crescent shadow at lower lid
              shape(
                'Bacteria/face/lEye/inner/shadow',
                'path',
                {
                  d: 'M360,342 C376,374 422,380 462,350 L465,392 L358,392 Z',
                },
                { fill: '#ECEFF2' },
                [360, 342, 465, 392],
              ),
              // Dark plum pupil tucked under diagonal brow ridge
              group('Bacteria/face/lEye/inner/pupil', [
                shape(
                  'Bacteria/face/lEye/inner/pupil/dot',
                  'ellipse',
                  { cx: '418', cy: '333', rx: '24', ry: '23' },
                  { fill: BACT_INK },
                  [394, 310, 442, 356],
                ),
              ]),
            ],
          },
          shape(
            'Bacteria/face/lEye/stroke',
            'path',
            { d: LEYE_D },
            {
              fill: 'none',
              stroke: BACT_INK,
              strokeWidth: '6.2',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
            [365, 304, 461, 386],
          ),
        ]),

        // Right eye (smaller inward-angled eye)
        group('Bacteria/face/rEye', [
          shape(
            'Bacteria/face/rEye/bg',
            'path',
            { d: REYE_D },
            { fill: '#FFFFFF' },
            [461, 323, 516, 378],
          ),
          {
            t: 'g',
            p: 'Bacteria/face/rEye/inner',
            a: { clipPath: 'url(#bact-reye-clip)' },
            b: [461, 323, 516, 378],
            c: [
              group('Bacteria/face/rEye/inner/pupil', [
                shape(
                  'Bacteria/face/rEye/inner/pupil/dot',
                  'ellipse',
                  { cx: '475', cy: '350', rx: '14.5', ry: '17' },
                  { fill: BACT_INK },
                  [460.5, 333, 489.5, 367],
                ),
              ]),
            ],
          },
          shape(
            'Bacteria/face/rEye/stroke',
            'path',
            { d: REYE_D },
            {
              fill: 'none',
              stroke: BACT_INK,
              strokeWidth: '6.2',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            },
            [461, 323, 516, 378],
          ),
        ]),
      ]),
    ]),
  ],
};
