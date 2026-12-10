import type { SceneNode } from '../../../engine/types';
import { group, shape } from '../../../engine/utils';

/**
 * 1:1 vector SceneNode replication of the attached vaccine & viral response illustration
 * (native 544 × 601 coordinate space, pixel-measured against reference).
 *
 * Palette:
 *   Primary soft teal accent (remappable): #B9D8DA
 *   Secondary deep teal accent (remappable): #67A6A6
 *   Coral red viruses: #FF604B
 *   Amber vaccine liquid: #FCC330
 *   Ink linework & hair: #0A0A0A
 */

const INK = '#0A0A0A';
const TEAL_LIGHT = '#B9D8DA';
const TEAL_DARK = '#67A6A6';
const VIRUS_RED = '#FF604B';
const SYRINGE_YELLOW = '#FCC330';

const inkLine = (w = 2.2): Record<string, string> => ({
  fill: 'none',
  stroke: INK,
  strokeWidth: String(w),
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

const inkFill = (fill: string, w = 2.2): Record<string, string> => ({
  fill,
  stroke: INK,
  strokeWidth: String(w),
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

interface SpikeSpec {
  x: number;
  y: number;
  r: number;
}

function buildVirus(id: string, cx: number, cy: number, r: number, spikes: SpikeSpec[]): SceneNode {
  const stalkNodes: SceneNode[] = spikes.map((sp, i) =>
    shape(
      `${id}/stalk[${i}]`,
      'line',
      { x1: String(cx), y1: String(cy), x2: String(sp.x), y2: String(sp.y) },
      inkLine(2.1),
      [Math.min(cx, sp.x), Math.min(cy, sp.y), Math.max(cx, sp.x), Math.max(cy, sp.y)],
    ),
  );
  const knobNodes: SceneNode[] = spikes.map((sp, i) =>
    shape(
      `${id}/knob[${i}]`,
      'circle',
      { cx: String(sp.x), cy: String(sp.y), r: String(sp.r) },
      { fill: VIRUS_RED },
      [sp.x - sp.r, sp.y - sp.r, sp.x + sp.r, sp.y + sp.r],
    ),
  );
  const coreNode = shape(
    `${id}/core`,
    'circle',
    { cx: String(cx), cy: String(cy), r: String(r) },
    { fill: VIRUS_RED },
    [cx - r, cy - r, cx + r, cy + r],
  );
  return group(id, [...stalkNodes, coreNode, ...knobNodes]);
}

export const vaccineVirusScene: SceneNode = {
  t: 'svg',
  p: '',
  a: { viewBox: '0 0 544 601' },
  c: [
    // ClipPath for globe continents so lines terminate cleanly on the circular perimeter
    {
      t: 'defs',
      p: 'defs',
      c: [
        {
          t: 'clipPath',
          p: 'defs/globeClip',
          a: { id: 'globe-clip' },
          c: [
            shape(
              'defs/globeClip/circle',
              'circle',
              { cx: '332', cy: '141', r: '81.5' },
              {},
              [250.5, 59.5, 413.5, 222.5],
            ),
          ],
        },
      ],
    },

    // ---- 1. WORLD GLOBE & CONTINENT LINEWORK ----
    group('Globe', [
      shape(
        'Globe/sphere',
        'circle',
        { cx: '332', cy: '141', r: '81.5' },
        { fill: TEAL_LIGHT },
        [250.5, 59.5, 413.5, 222.5],
      ),
      {
        t: 'g',
        p: 'Globe/continents',
        a: { clipPath: 'url(#globe-clip)' },
        b: [250.5, 59.5, 413.5, 222.5],
        c: [
          // Top central island (Greenland)
          shape(
            'Globe/continents/island',
            'path',
            {
              d: 'M316,74 C326,73 331,80 328,91 C325,101 317,106 310,102 C304,98 306,82 311,76 C313,74 314,74 316,74 Z',
            },
            inkLine(2.1),
            [305, 73, 330, 105],
          ),
          // Left landmass (Americas)
          shape(
            'Globe/continents/west1',
            'path',
            {
              d: 'M278,79 C292,83 301,88 299,98 C297,105 291,107 293,111 C295,115 307,108 307,118 C307,127 294,129 288,136 C283,142 287,153 295,163 C304,174 303,184 294,193 C286,201 278,208 273,215',
            },
            inkLine(2.1),
            [273, 79, 307, 215],
          ),
          // Far-left coastal arcs
          shape(
            'Globe/continents/west2',
            'path',
            { d: 'M264,92 C271,95 272,102 267,109' },
            inkLine(2.1),
            [264, 92, 272, 109],
          ),
          shape(
            'Globe/continents/west3',
            'path',
            { d: 'M270,152 C271,164 275,176 269,192' },
            inkLine(2.1),
            [269, 152, 275, 192],
          ),
          // Right intricate landmass (Eurasia)
          shape(
            'Globe/continents/east1',
            'path',
            {
              d: 'M382,81 C372,88 366,89 356,87 C344,85 333,91 334,97 C335,103 347,103 353,109 C357,113 351,119 340,122 C328,125 320,132 325,137 C330,141 348,130 351,137 C353,143 346,148 350,150 C354,152 365,134 369,138 C372,141 360,153 364,157 C368,161 380,155 384,162 C387,168 389,173 398,171 C405,170 411,168 416,166',
            },
            inkLine(2.1),
            [321, 81, 416, 173],
          ),
          // Bottom-center landmass (Africa / South)
          shape(
            'Globe/continents/south',
            'path',
            {
              d: 'M313,224 C317,214 316,204 313,193 C310,180 310,162 317,157 C324,152 337,156 351,160 C363,163 375,163 381,171 C387,179 384,193 374,205',
            },
            inkLine(2.1),
            [310, 154, 386, 224],
          ),
        ],
      },
    ]),

    // ---- 2. THREE CORAL VIRIONS (exact measured cores & 5 stalks each) ----
    buildVirus('Virus1', 258.5, 130.5, 21.5, [
      { x: 220.5, y: 95.5, r: 6.5 },
      { x: 228, y: 160.5, r: 3.8 },
      { x: 282, y: 172, r: 6.5 },
      { x: 307.5, y: 137.5, r: 3.5 },
      { x: 297, y: 94, r: 4.0 },
    ]),
    buildVirus('Virus2', 397.5, 91.5, 19.5, [
      { x: 383.5, y: 41.5, r: 6.5 },
      { x: 350.5, y: 70.5, r: 3.5 },
      { x: 355, y: 113.5, r: 3.8 },
      { x: 425, y: 134.5, r: 6.3 },
      { x: 427.5, y: 73, r: 4.3 },
    ]),
    buildVirus('Virus3', 351.5, 193.5, 20.5, [
      { x: 330.5, y: 160, r: 3.8 },
      { x: 304.5, y: 208.5, r: 6.5 },
      { x: 331.5, y: 241, r: 4.3 },
      { x: 377, y: 238, r: 4.0 },
      { x: 395.5, y: 164.5, r: 6.5 },
    ]),

    // ---- 3. VACCINE COOLER / CARRY BOX (Bottom Right) ----
    group('Cooler', [
      // Wire handle
      shape(
        'Cooler/handle',
        'path',
        {
          d: 'M317,344 C316,328 315,313 317,309 C319,305 344,304 371,304 C398,304 423,305 426,309 C428,313 426,328 425,342',
        },
        inkLine(2.2),
        [315, 304, 428, 344],
      ),
      // Soft light-gray recessed top lip
      shape(
        'Cooler/top',
        'polygon',
        { points: '286,344 334,340 449,343 451,346 324,350' },
        { fill: '#EDEAEE' },
        [286, 340, 451, 350],
      ),
      // Left darker teal shaded side panel
      shape(
        'Cooler/side',
        'path',
        {
          d: 'M286,344 L324,349 L343,543 L292,540 C287,510 285,425 286,344 Z',
        },
        { fill: TEAL_DARK },
        [285, 344, 343, 543],
      ),
      // Front light teal panel
      shape(
        'Cooler/front',
        'path',
        {
          d: 'M324,349 L451,345 C455,415 454,485 451,539 L343,543 Z',
        },
        { fill: TEAL_LIGHT },
        [324, 345, 455, 543],
      ),
    ]),

    // ---- 4. HEALTHCARE WORKER WITH SYRINGE (Left) ----
    group('Character', [
      // Ankles
      shape(
        'Character/ankleL',
        'path',
        { d: 'M86,518 L86,535 L107,535 L107,518 Z' },
        inkFill('#FFFFFF', 2.0),
        [86, 518, 107, 535],
      ),
      shape(
        'Character/ankleR',
        'path',
        { d: 'M162,516 L167,533 L186,527 L181,511 Z' },
        inkFill('#FFFFFF', 2.0),
        [162, 511, 186, 533],
      ),

      // Two-tone sneakers (black body + white rounded toe cap)
      group('Character/shoes', [
        // Left shoe white toe cap
        shape(
          'Character/shoes/toeL',
          'path',
          { d: 'M118,536 C135,538 140,545 137,550 C134,552 124,552 117,551 Z' },
          inkFill('#FFFFFF', 2.1),
          [117, 536, 139, 552],
        ),
        // Left shoe black quarter
        shape(
          'Character/shoes/bodyL',
          'path',
          { d: 'M84,534 L101,534 L108,528 L120,536 L118,551 L83,551 Z' },
          inkFill(INK, 2.0),
          [83, 528, 120, 551],
        ),
        // Right shoe white toe cap
        shape(
          'Character/shoes/toeR',
          'path',
          { d: 'M198,525 C215,523 222,528 220,534 C218,538 210,540 202,541 Z' },
          inkFill('#FFFFFF', 2.1),
          [198, 523, 221, 541],
        ),
        // Right shoe black quarter
        shape(
          'Character/shoes/bodyR',
          'path',
          { d: 'M165,533 L182,527 L186,521 L200,525 L203,540 L167,549 Z' },
          inkFill(INK, 2.0),
          [165, 521, 203, 549],
        ),
      ]),

      // White clinical trousers
      group('Character/pants', [
        shape(
          'Character/pants/legs',
          'path',
          {
            d: 'M78,361 L78,518 L113,518 L120,388 L154,519 L187,510 L154,361 Z',
          },
          { fill: '#FFFFFF' },
          [78, 361, 187, 519],
        ),
        shape(
          'Character/pants/outline',
          'path',
          {
            d: 'M78,362 L78,518 L113,518 L120,388 L154,519 L187,510 L154,362',
          },
          inkLine(2.2),
          [78, 362, 187, 519],
        ),
        // Subtle fly fold mark
        shape(
          'Character/pants/fly',
          'path',
          { d: 'M118,376 L126,374' },
          inkLine(2.0),
          [118, 374, 126, 376],
        ),
      ]),

      // Right forearm + glove + syringe (articulated group so arm + syringe lift gently together)
      group('Character/rightArm', [
        shape(
          'Character/rightArm/forearm',
          'path',
          {
            d: 'M163,316 L174,340 C179,345 188,344 195,336 L214,310 L198,297 L185,313 L177,302 Z',
          },
          inkFill('#FFFFFF', 2.2),
          [163, 297, 214, 345],
        ),
        // Syringe (drawn behind thumb/forefinger overlap)
        group('Character/rightArm/syringe', [
          // Needle tip
          shape(
            'Character/rightArm/syringe/needle',
            'line',
            { x1: '228', y1: '232', x2: '228', y2: '246' },
            inkLine(2.1),
            [228, 232, 228, 246],
          ),
          // Barrel yellow vaccine fill
          shape(
            'Character/rightArm/syringe/liquid',
            'path',
            { d: 'M222,254 L233,254 L232,282 L221,282 Z' },
            { fill: SYRINGE_YELLOW },
            [221, 254, 233, 282],
          ),
          // Syringe body + cone outline
          shape(
            'Character/rightArm/syringe/body',
            'path',
            { d: 'M228,246 L222,254 L221,282 L232,282 L233,254 Z' },
            inkLine(2.0),
            [221, 246, 233, 282],
          ),
          // Finger flange & plunger stem
          shape(
            'Character/rightArm/syringe/flange',
            'line',
            { x1: '216', y1: '282', x2: '236', y2: '282' },
            inkLine(2.0),
            [216, 282, 236, 282],
          ),
          shape(
            'Character/rightArm/syringe/plunger',
            'line',
            { x1: '226', y1: '282', x2: '226', y2: '290' },
            inkLine(2.0),
            [226, 282, 226, 290],
          ),
        ]),
        // Right dark teal glove gripping syringe
        shape(
          'Character/rightArm/glove',
          'path',
          {
            d: 'M195,297 L203,281 C206,274 211,272 214,276 C215,279 214,284 212,287 L218,271 C221,267 224,269 223,275 L220,285 L228,286 C232,287 232,293 227,295 L221,299 L213,311 Z',
          },
          inkFill(TEAL_DARK, 2.1),
          [195, 268, 232, 311],
        ),
        // Little curved finger crease over syringe flange
        shape(
          'Character/rightArm/fingerCrease',
          'path',
          { d: 'M218,290 C223,289 227,291 228,294' },
          inkLine(1.8),
          [218, 289, 228, 294],
        ),
      ]),

      // Left bent arm resting on hip
      group('Character/leftArm', [
        shape(
          'Character/leftArm/forearm',
          'path',
          {
            d: 'M43,294 L27,315 C24,321 26,327 32,331 L57,348 L70,330 L54,317 L61,307 Z',
          },
          inkFill('#FFFFFF', 2.2),
          [24, 294, 70, 348],
        ),
      ]),

      // Light teal scrub shirt (flat editorial fill + minimal ink seams like the original)
      shape(
        'Character/shirt',
        'path',
        {
          d: 'M98,248 C81,250 67,258 55,270 L39,289 L64,312 L74,302 L74,362 L159,362 L159,303 L168,318 L190,295 C180,275 166,258 144,249 Z',
        },
        { fill: TEAL_LIGHT },
        [39, 248, 190, 362],
      ),
      // Shirt ink seams (underarm, side seam, center placket)
      shape(
        'Character/shirtSeamL',
        'path',
        { d: 'M84,290 L64,313' },
        inkLine(2.1),
        [64, 290, 84, 313],
      ),
      shape(
        'Character/shirtSeamR',
        'path',
        { d: 'M158,303 L158,361' },
        inkLine(2.1),
        [158, 303, 158, 361],
      ),
      shape(
        'Character/placket',
        'path',
        { d: 'M128,265 L127,324' },
        inkLine(2.1),
        [127, 265, 128, 324],
      ),

      // Left dark teal glove drawn ABOVE shirt hip for exact z-order
      shape(
        'Character/leftGlove',
        'path',
        {
          d: 'M69,329 L88,342 C96,346 105,351 104,355 C103,358 95,355 90,353 L98,359 C101,363 97,366 92,363 L85,358 L91,365 C93,368 89,370 85,367 L74,358 L57,347 Z',
        },
        inkFill(TEAL_DARK, 2.1),
        [57, 329, 105, 370],
      ),

      // Neck & rounded scrub collar flaps
      shape(
        'Character/neck',
        'path',
        { d: 'M109,237 L109,254 C114,262 125,266 134,262 L135,243 Z' },
        inkFill('#FFFFFF', 2.1),
        [109, 237, 135, 265],
      ),
      shape(
        'Character/collarL',
        'path',
        {
          d: 'M105,261 C97,256 96,246 102,243 C109,240 120,251 128,263 C122,265 117,265 112,264',
        },
        inkFill(TEAL_LIGHT, 2.1),
        [97, 242, 128, 265],
      ),
      shape(
        'Character/collarR',
        'path',
        {
          d: 'M128,263 C133,253 134,244 139,244 C145,244 146,253 140,260 C136,264 132,265 128,263 Z',
        },
        inkFill(TEAL_LIGHT, 2.1),
        [128, 244, 145, 265],
      ),

      // ---- HEAD SIBLINGS (grouped via rig.parts.head for natural pivot around neck) ----
      // White face & cheek silhouette
      shape(
        'Character/face',
        'path',
        {
          d: 'M102,165 C106,154 166,154 174,174 C178,187 177,211 171,226 C163,241 135,244 114,235 C101,229 94,218 93,205 C92,192 98,175 102,165 Z',
        },
        inkFill('#FFFFFF', 2.1),
        [93, 155, 178, 243],
      ),
      // Solid black hair silhouette matching exact forehead wave & swept crown
      shape(
        'Character/hair',
        'path',
        {
          d: 'M87,148 C96,141 118,139 141,142 C164,145 178,155 179,172 C179,181 176,188 174,191 C173,183 170,175 162,174 C155,173 151,176 146,172 C140,168 131,171 124,175 C117,179 112,186 107,196 C103,202 100,196 96,196 C90,196 89,204 93,212 C96,216 99,218 97,223 C90,218 82,206 80,191 C78,176 80,162 88,155 L87,148 Z',
        },
        inkFill(INK, 1.8),
        [79, 139, 179, 223],
      ),
      // Ear contour over hair recess
      shape(
        'Character/ear',
        'path',
        { d: 'M103,197 C94,193 88,200 92,209 C95,214 100,217 104,216' },
        inkFill('#FFFFFF', 2.0),
        [89, 194, 104, 217],
      ),
      // Subtle eyebrows
      shape(
        'Character/lBrow',
        'path',
        { d: 'M133,184 Q138,183 142,184' },
        inkLine(2.0),
        [133, 183, 142, 184],
      ),
      shape(
        'Character/rBrow',
        'path',
        { d: 'M166,186 Q170,186 174,188' },
        inkLine(2.0),
        [166, 186, 174, 188],
      ),
      // Round glasses frame
      group('Character/glasses', [
        shape(
          'Character/glasses/arm',
          'line',
          { x1: '107', y1: '196', x2: '125', y2: '198' },
          inkLine(2.0),
          [107, 196, 125, 198],
        ),
        shape(
          'Character/glasses/lensL',
          'circle',
          { cx: '136', cy: '198', r: '10.5' },
          inkFill('#FFFFFF', 2.0),
          [125.5, 187.5, 146.5, 208.5],
        ),
        shape(
          'Character/glasses/bridge',
          'line',
          { x1: '146.5', y1: '199', x2: '160.5', y2: '200' },
          inkLine(2.0),
          [146.5, 199, 160.5, 200],
        ),
        shape(
          'Character/glasses/lensR',
          'ellipse',
          { cx: '169', cy: '201', rx: '8.5', ry: '9.5' },
          inkFill('#FFFFFF', 2.0),
          [160.5, 191.5, 177.5, 210.5],
        ),
      ]),
      // Eyes (pupils inside round lenses)
      shape(
        'Character/lEye',
        'circle',
        { cx: '137.5', cy: '200.5', r: '2.8' },
        { fill: INK },
        [134.7, 197.7, 140.3, 203.3],
      ),
      shape(
        'Character/rEye',
        'circle',
        { cx: '170.5', cy: '202.5', r: '2.8' },
        { fill: INK },
        [167.7, 199.7, 173.3, 205.3],
      ),
      // Medical face mask (drawn over lower face/nose)
      group('Character/mask', [
        shape(
          'Character/mask/body',
          'path',
          {
            d: 'M109,207 C124,213 149,216 174,214 C174,227 167,237 154,241 C138,245 118,241 105,233 C98,228 96,222 96,217 Z',
          },
          inkFill(TEAL_LIGHT, 2.2),
          [96, 207, 174, 243],
        ),
        shape(
          'Character/mask/strap',
          'path',
          { d: 'M96,217 L109,207' },
          inkLine(2.0),
          [96, 207, 109, 217],
        ),
      ]),
    ]),
  ],
};
