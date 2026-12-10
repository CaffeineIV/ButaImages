import type { MedicalScene } from '../../types/medicalSvg';
import type { Rig, SceneNode } from '../../engine/types';
import { parseSvgToScene } from '../../engine/parseSvgToScene';

const DRINK_MEDICINE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
  <g id="Backdrop">
    <rect x="0" y="0" width="500" height="500" fill="#F8FAFC"/>
    <circle cx="250" cy="264" r="192" fill="#EEF4FC" opacity="0.72"/>
  </g>

  <g id="Character">
    <g id="torso">
      <path d="M114,458 C100,400 104,284 128,242 C142,216 178,200 228,198 C278,196 320,210 342,226 L342,418 L292,458 C236,470 156,472 114,458 Z" fill="#A5B1C8"/>
      <path d="M142,232 C164,238 172,306 168,392 C168,402 184,394 226,396" fill="none" stroke="#4D5E8B" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M338,230 L342,320" fill="none" stroke="#4D5E8B" stroke-width="3.2" stroke-linecap="round"/>

      <g id="scarf">
        <path d="M188,186 C192,174 202,172 212,180 C236,198 268,194 282,184 C290,178 298,186 296,196 C306,204 302,226 286,238 C298,288 308,358 304,424 L198,414 C210,360 214,296 208,242 C188,232 178,208 188,186 Z" fill="#CEE7FF"/>
        <path d="M200,200 C222,226 266,226 288,196" fill="none" stroke="#54A2FF" stroke-width="3" stroke-linecap="round"/>
        <path d="M234,212 C246,214 260,210 272,204" fill="none" stroke="#54A2FF" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M234,254 L238,342" fill="none" stroke="#54A2FF" stroke-width="2.8" stroke-linecap="round"/>
        <g id="scarfFringe" stroke="#B8CEE6" stroke-width="3.2" stroke-linecap="round">
          <line x1="202" y1="382" x2="198" y2="404"/>
          <line x1="210" y1="384" x2="207" y2="406"/>
          <line x1="218" y1="385" x2="215" y2="407"/>
          <line x1="226" y1="386" x2="224" y2="408"/>
          <line x1="234" y1="387" x2="232" y2="409"/>
        </g>
      </g>

      <g id="waterGlass">
        <path d="M326,356 L386,356 L378,432 C376,438 336,438 334,432 Z" fill="#EBF3FD"/>
        <ellipse cx="356" cy="356" rx="30" ry="7" fill="#F4F8FE"/>
        <path id="waterFill" d="M332,380 L380,380 L375,428 C373,432 339,432 337,428 Z" fill="#8AC4FF"/>
        <ellipse cx="356" cy="380" rx="24" ry="5.5" fill="#B5DAFF"/>
        <path d="M338,364 L350,364" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
      </g>

      <g id="leftHand">
        <path d="M286,418 C306,416 320,402 330,392 C336,386 346,392 340,400 L386,392 C394,392 396,404 386,408 C394,412 394,422 384,426 C388,434 380,444 364,448 C338,454 306,456 286,454 Z" fill="#FFB196"/>
      </g>
      <path d="M114,418 C168,402 238,406 292,414 L292,462 C226,472 152,474 114,458 Z" fill="#A5B1C8"/>
    </g>

    <g id="head">
      <path d="M206,158 L272,158 L276,192 C254,200 226,196 206,184 Z" fill="#FFB196"/>
      <path d="M234,180 C250,186 264,186 274,182 L275,190 C258,195 242,190 234,180 Z" fill="#F18D72"/>
      <path d="M206,96 C206,62 294,62 296,104 C298,144 288,184 252,186 C218,188 206,164 206,136 Z" fill="#FFB196"/>
      <circle cx="198" cy="134" r="14" fill="#FFB196"/>
      <path d="M193,134 Q198,132 203,138" fill="none" stroke="#E08B70" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M188,124 C174,104 176,72 196,52 C216,32 256,28 282,46 C294,54 302,64 314,68 C308,74 302,76 298,78 C306,90 306,106 296,114 C294,94 282,78 262,80 C244,82 224,84 212,78 C204,92 202,110 208,124 C198,118 192,120 188,124 Z" fill="#223354"/>
      <path d="M192,48 L194,38 M188,54 L182,56" stroke="#223354" stroke-width="2" stroke-linecap="round"/>
      <path d="M234,58 C254,64 276,60 290,74" fill="none" stroke="#17243D" stroke-width="2.2" stroke-linecap="round"/>
      <path id="lBrow" d="M226,104 Q234,100 242,100" fill="none" stroke="#223354" stroke-width="3.2" stroke-linecap="round"/>
      <path id="rBrow" d="M264,99 Q272,98 280,101" fill="none" stroke="#223354" stroke-width="3.2" stroke-linecap="round"/>
      <circle id="lEye" cx="235" cy="114" r="3.4" fill="#223354"/>
      <circle id="rEye" cx="272" cy="110" r="3.4" fill="#223354"/>
      <path d="M254,104 L261,126 C262,130 258,133 252,132" fill="none" stroke="#E5896E" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse id="mouth" cx="256" cy="150" rx="10" ry="6.5" transform="rotate(-7 256 150)" fill="#C9645A"/>
    </g>

    <g id="medicineArm">
      <path d="M312,262 C336,246 376,260 404,288 C428,312 440,348 430,378 C416,400 364,394 316,368 C294,352 292,282 312,262 Z" fill="#A5B1C8"/>
      <path d="M388,348 L352,226 L402,212 L438,346 C440,368 424,386 402,386 Z" fill="#A5B1C8"/>
      <path d="M384,330 L398,344 M384,330 L389,348" fill="none" stroke="#4D5E8B" stroke-width="3.2" stroke-linecap="round"/>
      <g id="pillHand">
        <path d="M358,224 L344,186 C324,182 308,176 294,174 C288,173 288,164 296,162 L326,160 C318,150 318,136 330,130 C320,126 306,134 294,142 C288,144 284,136 292,128 C306,114 328,112 346,120 C366,128 378,154 386,184 L394,214 Z" fill="#FFB196"/>
        <path d="M332,132 C328,144 334,158 346,164 M346,136 C344,146 350,152 356,154 M346,172 C356,174 364,180 368,188" fill="none" stroke="#E5896E" stroke-width="2.4" stroke-linecap="round"/>
        <g id="capsule" transform="translate(296 154) rotate(24)">
          <rect x="-7" y="-14" width="14" height="28" rx="7" fill="#2C82F6"/>
          <path d="M-7,0 L7,0 L7,7 A7,7 0 0,1 -7,7 Z" fill="#FF6E99"/>
          <line x1="-3" y1="-9" x2="-3" y2="-3" stroke="#93C5FD" stroke-width="2" stroke-linecap="round"/>
        </g>
      </g>
    </g>
  </g>
</svg>`;

const parsed = parseSvgToScene(DRINK_MEDICINE_SVG);
const scene: SceneNode = parsed.scene!;

const rig: Rig = {
  title: 'Taking Medicine',
  description: 'Pure-code vector recreation of patient raising an oral capsule to take medicine with a glass of water.',
  baseAccentColor: '#54A2FF',
  secondaryAccentColor: '#CEE7FF',
  faceViewBox: '176 34 148 148',
  intensityMode: 'motion',
  parts: {
    torso: 'Character/torso',
    head: 'Character/head',
    lEye: 'Character/head/lEye',
    rEye: 'Character/head/rEye',
    lBrow: 'Character/head/lBrow',
    rBrow: 'Character/head/rBrow',
    mouth: 'Character/head/mouth',
    medicineArm: 'Character/medicineArm',
    capsule: 'Character/medicineArm/pillHand/capsule',
    waterFill: 'Character/torso/waterGlass/waterFill',
    scarfFringe: 'Character/torso/scarf/scarfFringe',
  },
  animations: [
    // Exact 2.0s cycle from Drink_the_Medicine_34334af0.json: arm lifts capsule cleanly to mouth at 50%
    {
      target: 'medicineArm',
      preset: 'custom',
      dur: 2.0,
      ease: 'ease-in-out',
      origin: [364, 344],
      frames: {
        '0%': 'transform:none',
        '50%': 'transform:translate(2px,-11px) rotate(-11deg)',
        '100%': 'transform:none',
      },
    },
    { target: 'capsule', preset: 'pulse', amp: 0.06, dur: 2.0, origin: 'center' },
    // Mouth opens ONLY as the capsule reaches the mouth (25% -> 50% -> 75%)
    {
      target: 'mouth',
      preset: 'custom',
      dur: 2.0,
      ease: 'ease-in-out',
      origin: 'center',
      frames: {
        '0%': 'transform:scale(1,0.12)',
        '25%': 'transform:scale(1,0.12)',
        '50%': 'transform:scale(1,1)',
        '75%': 'transform:scale(1,0.12)',
        '100%': 'transform:scale(1,0.12)',
      },
    },
    { target: 'head', preset: 'sway', amp: 2, dur: 2.0, origin: [242, 184] },
    { target: 'lEye', preset: 'blink', dur: 4.4, at: [0.88, 0.94] },
    { target: 'rEye', preset: 'blink', dur: 4.4, at: [0.88, 0.94] },
    { target: 'lBrow', preset: 'float', amp: 0.8, dur: 2.0 },
    { target: 'rBrow', preset: 'float', amp: 0.8, dur: 2.0 },
    { target: 'torso', preset: 'breathe', amp: 0.01, y: -1, dur: 3.4, origin: 'bottom' },
    { target: 'waterFill', preset: 'breathe', amp: 0.025, y: -1, dur: 2.8, origin: 'bottom' },
    { target: 'scarfFringe', preset: 'sway', amp: 3, dur: 3.6, origin: 'top' },
  ],
};

export const DRINK_MEDICINE_SCENE: MedicalScene = {
  id: 'ref-drink-medicine',
  title: 'Taking Medicine',
  subtitle: 'Pure Vector · 11 tracks',
  category: 'Patient Care',
  sourceInspiration: 'Pure-Code Vector Recreation',
  animationType: 'Part-Rigged · Oral Medication & Hydration',
  icdReference: 'Medication Adherence · Oral Dose',
  clinicalSummary:
    'Recreated in 100% pure vector code from the taking-medicine reference, animating the arm raising a two-tone oral capsule synchronized with mouth opening, eye blink, and water glass.',
  representationNotes: 'Pure editable SVG SceneNode + CSS @keyframes (zero raster PNGs or Lottie player).',
  anatomicalNotes: [
    { label: 'Oral Capsule Administration', detail: 'Coordinated elbow pivot bringing the capsule toward the open mouth.' },
    { label: 'Hydration Pairing', detail: 'Supportive water glass held ready in the contralateral hand.' },
    { label: 'Editable Vector Layers', detail: 'Scarf, capsule, skin, and sweater are fully recolorable standalone SVG shapes.' },
  ],
  viewBox: '0 0 500 500',
  rigged: { scene, rig },
  svgBody: '',
  sceneCss: '',
  isAiGenerated: true,
};
