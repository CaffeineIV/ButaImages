import type { MedicalScene } from '../../types/medicalSvg';
import type { Rig, SceneNode } from '../../engine/types';
import { parseSvgToScene } from '../../engine/parseSvgToScene';

const ORANG_SAKIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">
  <g id="Floor">
    <path d="M22,414 L734,418 L786,492 L22,492 Z" fill="#1E211E"/>
    <g stroke="#F1F5F9" stroke-width="2" stroke-linecap="round" opacity="0.88">
      <line x1="94" y1="458" x2="290" y2="458"/>
      <line x1="306" y1="458" x2="508" y2="458"/>
      <line x1="522" y1="458" x2="578" y2="458"/>
      <line x1="106" y1="436" x2="88" y2="472"/>
      <line x1="196" y1="428" x2="182" y2="454"/>
      <line x1="230" y1="460" x2="218" y2="486"/>
      <line x1="366" y1="460" x2="356" y2="486"/>
      <line x1="432" y1="434" x2="432" y2="454"/>
      <line x1="512" y1="438" x2="524" y2="474"/>
    </g>
  </g>

  <g id="Plant">
    <g id="plantLeaves">
      <path d="M84,352 C52,326 16,326 14,302 C12,282 42,276 74,296 C82,301 86,326 88,352 Z" fill="#768670"/>
      <path d="M84,350 C68,314 70,278 58,256 C46,232 48,184 72,180 C98,176 102,208 100,236 C99,264 108,308 100,350 Z" fill="#768670"/>
      <path d="M96,352 C106,312 106,274 118,246 C130,218 158,216 158,242 C158,266 136,294 122,326 C116,338 110,348 104,352 Z" fill="#768670"/>
      <path d="M74,200 C74,244 88,284 91,346" fill="none" stroke="#5A6955" stroke-width="2" stroke-linecap="round"/>
      <path d="M138,240 C128,274 114,308 102,346" fill="none" stroke="#5A6955" stroke-width="2" stroke-linecap="round"/>
      <path d="M32,302 C54,304 72,320 84,344" fill="none" stroke="#5A6955" stroke-width="2" stroke-linecap="round"/>
    </g>
    <g id="plantPot">
      <path d="M56,348 L128,348 C134,348 136,354 136,360 L134,408 C133,426 118,434 92,434 C66,434 52,426 51,408 L50,360 C50,354 52,348 56,348 Z" fill="#C61818"/>
      <path d="M50,362 C64,354 74,370 92,362 C110,354 122,370 136,362" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round"/>
    </g>
  </g>

  <g id="Armchair">
    <path d="M198,274 C198,176 232,124 294,124 C356,124 390,176 390,274 L390,418 L198,418 Z" fill="#949699"/>
    <path d="M192,286 C192,280 202,276 226,276 L362,276 C386,276 396,280 396,286 L396,314 C396,320 388,324 362,324 L226,324 C200,324 192,320 192,314 Z" fill="#F8FAFC"/>
    <path d="M138,256 C138,236 154,224 174,224 C192,224 204,238 204,258 L204,424 L166,424 C148,424 138,412 138,396 Z" fill="#949699"/>
    <path d="M384,258 C384,238 396,224 414,224 C434,224 448,236 448,256 L448,396 C448,412 438,424 420,424 L384,424 Z" fill="#949699"/>
    <rect x="200" y="322" width="188" height="102" fill="#949699"/>
    <g fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.9">
      <path d="M146,386 L146,262 C146,242 158,234 174,234 C188,234 196,246 196,264 L196,286"/>
      <line x1="201" y1="318" x2="201" y2="412"/>
      <path d="M390,286 L390,264 C390,246 400,234 414,234 C430,234 441,242 441,262 L441,386"/>
      <line x1="386" y1="318" x2="386" y2="412"/>
      <path d="M210,350 Q294,354 378,352"/>
    </g>
  </g>

  <g id="Nightstand">
    <rect x="456" y="238" width="154" height="186" rx="14" fill="#949699"/>
    <g stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round">
      <line x1="462" y1="300" x2="602" y2="300"/>
      <line x1="462" y1="360" x2="602" y2="360"/>
    </g>
    <rect x="522" y="266" width="24" height="6" rx="3" fill="#FFFFFF"/>
    <rect x="522" y="326" width="24" height="6" rx="3" fill="#FFFFFF"/>
    <rect x="522" y="386" width="24" height="6" rx="3" fill="#FFFFFF"/>
    <g id="NightstandProps">
      <path d="M460,238 C458,228 464,220 472,222 C478,224 480,232 478,238 Z" fill="#EED4D2"/>
      <path d="M466,236 C466,229 470,226 474,231" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
      <g id="syrupBottle">
        <rect x="490" y="206" width="20" height="32" rx="4" fill="#8E3E3B"/>
        <rect x="495" y="199" width="10" height="8" rx="1.5" fill="#6F2B28"/>
        <rect x="493" y="214" width="14" height="12" rx="2" fill="#FFFFFF"/>
        <line x1="496" y1="219" x2="504" y2="219" stroke="#CBD5E1" stroke-width="1.4"/>
        <line x1="496" y1="223" x2="502" y2="223" stroke="#CBD5E1" stroke-width="1.4"/>
      </g>
      <g id="tissueTop">
        <path d="M532,202 C538,192 542,186 538,180 C548,182 554,192 550,202 Z" fill="#F2D7D5"/>
        <path d="M540,200 C544,194 545,189 543,185" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round"/>
      </g>
      <rect x="514" y="202" width="50" height="36" rx="4" fill="#AE9176"/>
      <ellipse cx="539" cy="221" rx="16" ry="10" fill="#FFFFFF"/>
      <path d="M509,238 C506,228 511,220 520,221 C526,222 528,230 525,238 Z" fill="#FFFFFF"/>
      <rect x="556" y="216" width="8" height="22" rx="3" fill="#5E7160"/>
      <path d="M558,216 L558,208 L544,208" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="560" cy="208" r="2.5" fill="#FFFFFF"/>
      <path d="M565,238 C565,230 570,224 576,226 C581,228 581,234 579,238 Z" fill="#EED4D2"/>
    </g>
  </g>

  <g id="Character">
    <g id="legs">
      <path d="M234,254 L350,254 C362,258 368,274 364,298 L344,412 C340,420 322,422 310,418 C306,416 306,404 306,390 L306,300 L276,300 L282,390 C284,404 282,416 276,418 C264,422 246,420 242,412 L222,298 C218,274 224,258 234,254 Z" fill="#4D2A27"/>
      <path d="M266,264 C272,276 276,290 276,300" fill="none" stroke="#361B19" stroke-width="2" stroke-linecap="round"/>
      <path d="M316,264 C310,276 306,290 306,300" fill="none" stroke="#361B19" stroke-width="2" stroke-linecap="round"/>
      <path d="M254,416 L282,416 L286,436 L252,434 Z" fill="#FFFFFF"/>
      <path d="M306,416 L334,416 L336,434 L302,436 Z" fill="#FFFFFF"/>
      <path d="M236,440 C238,426 250,420 264,424 C274,427 284,436 286,442 C270,446 244,448 236,440 Z" fill="#494C80"/>
      <path d="M352,440 C350,426 338,420 324,424 C314,427 304,436 302,442 C318,446 344,448 352,440 Z" fill="#494C80"/>
    </g>

    <g id="torso">
      <path d="M234,124 L350,124 C368,144 374,218 356,246 C344,264 316,264 294,256 C272,266 238,266 226,246 C214,226 218,148 234,124 Z" fill="#FFFFFF"/>
      <path d="M228,220 C248,202 288,198 332,202 C356,204 366,226 356,244 C344,262 308,260 288,252 C264,262 232,262 224,242 Z" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <path d="M294,254 C316,248 332,236 342,222" fill="none" stroke="#CBD5E1" stroke-width="2" stroke-linecap="round"/>
      <path d="M254,118 C222,120 208,162 200,210 C195,236 208,254 220,248 C234,240 248,214 268,202 C280,196 274,174 266,154 C260,138 258,124 254,118 Z" fill="#B3857B"/>
      <path d="M332,118 C362,120 374,158 374,216 C374,240 368,248 360,240 C348,226 332,220 326,208 C320,194 322,146 326,120 Z" fill="#B3857B"/>
      <path d="M210,194 C224,182 246,180 264,188" fill="none" stroke="#966A61" stroke-width="2" stroke-linecap="round"/>
      <g id="handArm">
        <path d="M244,190 C252,184 268,194 284,206 C288,210 272,220 256,216 C244,212 236,202 240,194 Z" fill="#FAA880"/>
        <path d="M242,196 L258,200 M240,203 L256,207" fill="none" stroke="#DC8560" stroke-width="1.6" stroke-linecap="round"/>
      </g>
    </g>

    <g id="scarfTail">
      <path d="M226,118 C210,126 190,136 184,144 C182,158 188,176 198,176 C214,170 238,154 252,142 C260,134 258,122 246,116 Z" fill="#B25757"/>
      <path d="M195,137 L203,172 M214,130 L220,162" fill="none" stroke="#CF7A7A" stroke-width="3.5" stroke-linecap="round"/>
    </g>

    <g id="scarfNeck">
      <path d="M254,106 C276,110 308,110 328,104 C334,104 338,118 336,128 C334,138 314,142 292,144 C272,146 254,136 250,124 C248,116 250,108 254,106 Z" fill="#B25757"/>
      <path d="M266,108 C262,120 260,130 260,138 M290,111 C288,122 286,134 286,143 M314,108 C316,120 318,132 322,138" fill="none" stroke="#CF7A7A" stroke-width="2.5" stroke-linecap="round"/>
    </g>

    <g id="head">
      <path d="M254,58 C254,32 268,20 292,20 C316,20 328,34 328,60 Z" fill="#695A8E"/>
      <path d="M262,36 C276,30 304,30 318,36" fill="none" stroke="#534675" stroke-width="2" stroke-linecap="round"/>
      <circle cx="264" cy="78" r="8" fill="#FAA880"/>
      <circle cx="318" cy="78" r="8" fill="#FAA880"/>
      <path d="M264,62 C264,46 318,46 318,62 L316,96 C315,108 304,114 291,114 C278,114 267,108 266,96 Z" fill="#FAA880"/>
      <path d="M256,66 C248,58 256,42 272,40 C282,36 302,36 314,42 C328,46 334,62 322,70 C316,64 312,56 304,54 C296,58 286,58 280,54 C272,62 264,66 256,66 Z" fill="#BA784E"/>
      <ellipse id="lCheek" cx="276" cy="88" rx="6.5" ry="4" fill="#E87D6A" opacity="0.55"/>
      <ellipse id="rCheek" cx="306" cy="88" rx="6.5" ry="4" fill="#E87D6A" opacity="0.55"/>
      <path id="lBrow" d="M271,72 Q278,70 284,66" fill="none" stroke="#A65E38" stroke-width="3" stroke-linecap="round"/>
      <path id="rBrow" d="M298,66 Q304,70 311,72" fill="none" stroke="#A65E38" stroke-width="3" stroke-linecap="round"/>
      <circle id="lEye" cx="278" cy="78" r="2.6" fill="#2B1C18"/>
      <circle id="rEye" cx="304" cy="78" r="2.6" fill="#2B1C18"/>
      <path d="M291,76 L287,90 Q291,92 295,90 Z" fill="#DC835E"/>
      <path d="M286,98 Q291,95 296,98" fill="none" stroke="#B75E42" stroke-width="2" stroke-linecap="round"/>
      <g id="thermometer">
        <path d="M292,99 L275,127 C273,131 275,135 279,136 C283,137 286,134 288,130 L297,102 Z" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
        <line x1="292" y1="106" x2="285" y2="118" stroke="#5D7D63" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="281" cy="128" r="3" fill="#C63A3A"/>
      </g>
    </g>
  </g>
</svg>`;

const parsed = parseSvgToScene(ORANG_SAKIT_SVG);
const scene: SceneNode = parsed.scene!;

const rig: Rig = {
  title: 'Sick Person in Armchair',
  description: 'Pure-code vector recreation of seated febrile patient with swaying knit scarf, shiver, and bedside remedies.',
  baseAccentColor: '#B25757',
  secondaryAccentColor: '#C61818',
  faceViewBox: '226 16 130 130',
  intensityMode: 'fever',
  parts: {
    character: 'Character',
    torso: 'Character/torso',
    head: 'Character/head',
    scarfTail: 'Character/scarfTail',
    scarfNeck: 'Character/scarfNeck',
    handArm: 'Character/torso/handArm',
    lEye: 'Character/head/lEye',
    rEye: 'Character/head/rEye',
    lBrow: 'Character/head/lBrow',
    rBrow: 'Character/head/rBrow',
    lCheek: 'Character/head/lCheek',
    rCheek: 'Character/head/rCheek',
    thermometer: 'Character/head/thermometer',
    plantLeaves: 'Plant/plantLeaves',
    tissueTop: 'Nightstand/NightstandProps/tissueTop',
  },
  animations: [
    // Original Lottie scarf oscillation (+7deg <-> -5deg, ~0.9-1.05s cycle)
    { target: 'scarfTail', preset: 'sway', amp: 6, dur: 1.05, origin: [248, 122], fever: 0.4 },
    // Subtle febrile shiver & breathing
    { target: 'torso', preset: 'breathe', amp: 0.012, y: -1.4, dur: 3.1, origin: 'bottom', fever: 0.8 },
    { target: 'character', preset: 'shiver', amp: 0.55, dur: 0.42, origin: 'center', fever: 1 },
    { target: 'head', preset: 'sway', amp: 1.8, dur: 4.4, origin: [291, 114], fever: 0.5 },
    { target: 'handArm', preset: 'float', amp: 1.2, dur: 3.1, fever: 0.6 },
    // Facial cues
    { target: 'lEye', preset: 'blink', dur: 4.6, at: [0.88, 0.94] },
    { target: 'rEye', preset: 'blink', dur: 4.6, at: [0.88, 0.94] },
    { target: 'lBrow', preset: 'wince', dur: 5.5, at: [0.45, 0.72], y: 1.2, rot: -5, fever: 0.6 },
    { target: 'rBrow', preset: 'wince', dur: 5.5, at: [0.45, 0.72], y: 1.2, rot: 5, fever: 0.6 },
    { target: 'lCheek', preset: 'pulse', amp: 0.14, opacity: 0.85, dur: 2.4, fever: 0.9 },
    { target: 'rCheek', preset: 'pulse', amp: 0.14, opacity: 0.85, dur: 2.4, fever: 0.9 },
    { target: 'thermometer', preset: 'sway', amp: 2.6, dur: 3.1, origin: [292, 99], fever: 0.7 },
    // Environment
    { target: 'plantLeaves', preset: 'sway', amp: 1.6, dur: 5.4, origin: 'bottom' },
    { target: 'tissueTop', preset: 'sway', amp: 2.4, dur: 3.8, origin: 'bottom' },
  ],
};

export const ORANG_SAKIT_SCENE: MedicalScene = {
  id: 'ref-orang-sakit',
  title: 'Sick Person in Armchair',
  subtitle: 'Pure Vector · 14 tracks',
  category: 'Patient Care',
  sourceInspiration: 'Pure-Code Vector Recreation',
  animationType: 'Part-Rigged · Scarf Sway & Fever Shiver',
  icdReference: 'ICD-10 R50.9 · Febrile Malaise',
  clinicalSummary:
    'Recreated in 100% pure vector code from the seated sick-patient reference, featuring a swaying knit scarf, febrile shivering, blinking eyes, thermometer movement, and bedside remedies.',
  representationNotes: 'Pure editable SVG SceneNode + CSS @keyframes (zero raster PNGs or Lottie player).',
  anatomicalNotes: [
    { label: 'Oral Thermometry', detail: 'Animated oral thermometer tracking mild-to-severe febrile intensity.' },
    { label: 'Chills & Rigor', detail: 'Coordinated torso breathing, shawl huddle, and intensity-linked shivering.' },
    { label: 'Supportive Care', detail: 'Bedside nightstand with tissues, cough syrup, and nasal spray.' },
  ],
  viewBox: '0 0 800 500',
  rigged: { scene, rig },
  svgBody: '',
  sceneCss: '',
  isAiGenerated: true,
};
