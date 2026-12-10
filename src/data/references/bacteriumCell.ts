import type { MedicalScene } from '../../types/medicalSvg';
import type { Rig, SceneNode } from '../../engine/types';
import { parseSvgToScene } from '../../engine/parseSvgToScene';

/**
 * 1:1 pure-code vector reconstruction of Bacterium__Single_cell_organism_6b97408f.json
 * (21 layers, exact hex palette #6666FF / #473DCC / #CCDDFF / #99BBFF / #6B77E8 / #4B5BE4 / #342CA7 / #17174D,
 * exact diagonal two-tone split, S-curve flagellum, 11 radiating pili, and 3 floating organelles).
 */
const BACTERIUM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 195 470 470">
  <defs>
    <clipPath id="bacCapsuleClip">
      <rect x="-148" y="-62" width="296" height="124" rx="62"/>
    </clipPath>
    <clipPath id="bacLowerHalf">
      <rect x="-200" y="0" width="400" height="200"/>
    </clipPath>
    <clipPath id="bacNucleusClip">
      <circle cx="0" cy="0" r="25"/>
    </clipPath>
    <clipPath id="bacTopPilusClip">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5"/>
    </clipPath>
  </defs>

  <g id="Pili">
    <!-- L18 (image_17) upper-left middle pilus -->
    <g id="pilus18" transform="translate(251.8 332.4)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#99BBFF"/>
    </g>
    <!-- L17 (image_16) lower-right middle pilus -->
    <g id="pilus17" transform="translate(382 461)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#6B77E8"/>
    </g>
    <!-- L16 + L5 (image_15 + image_4) top-right tip pilus with diagonal two-tone split -->
    <g id="pilus16" transform="translate(429.5 284)">
      <g transform="rotate(-45)">
        <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" fill="#99BBFF"/>
        <rect x="-30" y="0" width="60" height="14" fill="#6B77E8" clip-path="url(#bacTopPilusClip)"/>
      </g>
    </g>
    <!-- L15 (image_14) right-lower pilus -->
    <g id="pilus15" transform="translate(433.1 409.8)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#6B77E8"/>
    </g>
    <!-- L14 (image_13) upper-left-top pilus -->
    <g id="pilus14" transform="translate(303.8 280.6)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#99BBFF"/>
    </g>
    <!-- L13 (image_12) lower-left-top pilus -->
    <g id="pilus13" transform="translate(199.8 384.4)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#99BBFF"/>
    </g>
    <!-- L12 (image_11) bottom-right pilus -->
    <g id="pilus12" transform="translate(330.9 512.1)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" transform="rotate(45)" fill="#6B77E8"/>
    </g>
    <!-- L11 (image_10) bottom vertical pilus -->
    <g id="pilus11" transform="translate(265 541.3)">
      <rect x="-10.5" y="-27.5" width="21" height="55" rx="10.5" fill="#6B77E8"/>
    </g>
    <!-- L10 (image_9) top vertical pilus -->
    <g id="pilus10" transform="translate(370.1 258.1)">
      <rect x="-10.5" y="-27.5" width="21" height="55" rx="10.5" fill="#99BBFF"/>
    </g>
    <!-- L9 (image_8) right horizontal pilus -->
    <g id="pilus9" transform="translate(456.5 345.9)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" fill="#6B77E8"/>
    </g>
    <!-- L8 (image_7) left horizontal pilus -->
    <g id="pilus8" transform="translate(173 450.6)">
      <rect x="-27.5" y="-10.5" width="55" height="21" rx="10.5" fill="#99BBFF"/>
    </g>
  </g>

  <g id="CellBody">
    <!-- L19 (image_18) wavy S-curve flagellum attached at bottom-left pole (213.4, 502.5) -->
    <g id="flagellum">
      <path d="M214,502 C202,520 184,522 171,510 C157,497 132,502 124,526 C117,548 142,562 140,582 C139,595 130,604 123,609" fill="none" stroke="#4B5BE4" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
    </g>

    <!-- L21 + L20 (image_20 + image_19) diagonal capsule body with crisp two-tone diagonal split -->
    <g id="capsuleFill" transform="translate(315 400) rotate(-45)">
      <rect x="-148" y="-62" width="296" height="124" rx="62" fill="#6666FF"/>
      <rect x="-160" y="0" width="320" height="80" fill="#473DCC" clip-path="url(#bacCapsuleClip)"/>
    </g>

    <!-- L4 + L3 (image_3 + image_2) outer capsule membrane border with matching two-tone diagonal split -->
    <g id="capsuleRim" transform="translate(315 400) rotate(-45)">
      <rect x="-148" y="-62" width="296" height="124" rx="62" fill="none" stroke="#CCDDFF" stroke-width="22"/>
      <rect x="-148" y="-62" width="296" height="124" rx="62" fill="none" stroke="#99BBFF" stroke-width="22" clip-path="url(#bacLowerHalf)"/>
    </g>
  </g>

  <g id="Organelles">
    <!-- L7 (image_6) small midnight-navy organelle dot -->
    <g id="organelleDark" transform="translate(267.2 476.2)">
      <circle cx="0" cy="0" r="11" fill="#17174D"/>
    </g>

    <!-- L6 (image_5) small indigo organelle dot -->
    <g id="organelleMid" transform="translate(256.4 430.9)">
      <circle cx="0" cy="0" r="11" fill="#342CA7"/>
    </g>

    <!-- L2 + L1 (image_1 + image_0) large nucleoid with diagonal shadow half -->
    <g id="nucleus" transform="translate(359.3 356.1)">
      <g transform="rotate(-45)">
        <circle cx="0" cy="0" r="25" fill="#342CA7"/>
        <rect x="-28" y="0" width="56" height="28" fill="#17174D" clip-path="url(#bacNucleusClip)"/>
      </g>
    </g>
  </g>
</svg>`;

const parsed = parseSvgToScene(BACTERIUM_SVG);
const scene: SceneNode = parsed.scene!;

const rig: Rig = {
  title: 'Single-Cell Bacterium',
  description:
    '1:1 pure-code vector reconstruction of the single-cell bacterium reference with exact diagonal two-tone shading, waving flagellum, 11 oscillating pili, and drifting internal organelles.',
  baseAccentColor: '#6666FF',
  secondaryAccentColor: '#99BBFF',
  faceViewBox: '160 250 310 310',
  intensityMode: 'motion',
  parts: {
    cellBody: 'CellBody',
    flagellum: 'CellBody/flagellum',
    nucleus: 'Organelles/nucleus',
    organelleMid: 'Organelles/organelleMid',
    organelleDark: 'Organelles/organelleDark',
    pilus8: 'Pili/pilus8',
    pilus9: 'Pili/pilus9',
    pilus10: 'Pili/pilus10',
    pilus11: 'Pili/pilus11',
    pilus12: 'Pili/pilus12',
    pilus13: 'Pili/pilus13',
    pilus14: 'Pili/pilus14',
    pilus15: 'Pili/pilus15',
    pilus16: 'Pili/pilus16',
    pilus17: 'Pili/pilus17',
    pilus18: 'Pili/pilus18',
  },
  animations: [
    // L4 main body gentle drift (0 -> +3,-5 -> 0 over 5.0s)
    {
      target: 'cellBody',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [315, 400],
      frames: {
        '0%': 'transform:none',
        '39%': 'transform:translate(3px,-5px)',
        '100%': 'transform:none',
      },
    },
    // L19 flagellum wagging from bottom-left pole (213.4, 502.5): 0 -> +6.94deg -> -7.14deg -> 0
    {
      target: 'flagellum',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [213.4, 502.5],
      frames: {
        '0%': 'transform:none',
        '25.3%': 'transform:rotate(6.94deg)',
        '70.3%': 'transform:rotate(-7.14deg)',
        '100%': 'transform:none',
      },
    },
    // L2+L1 large nucleoid drift
    {
      target: 'nucleus',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [359.3, 356.1],
      frames: {
        '0%': 'transform:none',
        '25.7%': 'transform:translate(7.8px,-8.5px)',
        '60.7%': 'transform:translate(-4.3px,3.1px)',
        '100%': 'transform:none',
      },
    },
    // L6 small indigo organelle drift
    {
      target: 'organelleMid',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [256.4, 430.9],
      frames: {
        '0%': 'transform:none',
        '22.3%': 'transform:translate(6px,-21px)',
        '42.3%': 'transform:translate(-4px,-11px)',
        '65.7%': 'transform:translate(6px,-8px)',
        '100%': 'transform:none',
      },
    },
    // L7 small dark-navy organelle drift
    {
      target: 'organelleDark',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [267.2, 476.2],
      frames: {
        '0%': 'transform:none',
        '22%': 'transform:translate(7px,-7px)',
        '37.3%': 'transform:translate(17px,3px)',
        '60.7%': 'transform:translate(27px,-7px)',
        '81.3%': 'transform:translate(7px,-11px)',
        '100%': 'transform:none',
      },
    },
    // L8 left horizontal pilus
    {
      target: 'pilus8',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [173, 450.6],
      frames: {
        '0%': 'transform:none',
        '17%': 'transform:translate(-3.2px,-3.6px) rotate(-9.79deg)',
        '47.3%': 'transform:translate(-9px,-10px) rotate(4.2deg)',
        '65.3%': 'transform:translate(-5.8px,-6.5px) rotate(12.94deg)',
        '100%': 'transform:none',
      },
    },
    // L9 right horizontal pilus
    {
      target: 'pilus9',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [456.5, 345.9],
      frames: {
        '0%': 'transform:none',
        '27.7%': 'transform:translate(4.9px,-2.9px) rotate(-13.01deg)',
        '48%': 'transform:translate(8.5px,-5px) rotate(-1.5deg)',
        '75.3%': 'transform:translate(4px,-2.4px) rotate(14.14deg)',
        '100%': 'transform:none',
      },
    },
    // L10 top vertical pilus
    {
      target: 'pilus10',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [370.1, 258.1],
      frames: {
        '0%': 'transform:none',
        '31.3%': 'transform:translate(-5.8px,-7.1px) rotate(9.03deg)',
        '46.3%': 'transform:translate(-8.5px,-10.5px) rotate(1deg)',
        '71%': 'transform:translate(-4.6px,-5.7px) rotate(-12.1deg)',
        '100%': 'transform:none',
      },
    },
    // L11 bottom vertical pilus
    {
      target: 'pilus11',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [265, 541.3],
      frames: {
        '0%': 'transform:none',
        '51.7%': 'transform:translate(5px,0px)',
        '100%': 'transform:none',
      },
    },
    // L12 bottom-right pilus
    {
      target: 'pilus12',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [330.9, 512.1],
      frames: {
        '0%': 'transform:none',
        '49.3%': 'transform:translate(10.5px,0px)',
        '100%': 'transform:none',
      },
    },
    // L13 lower-left-top pilus
    {
      target: 'pilus13',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [199.8, 384.4],
      frames: {
        '0%': 'transform:none',
        '50.7%': 'transform:translate(0px,-15px)',
        '100%': 'transform:none',
      },
    },
    // L14 upper-left-top pilus
    {
      target: 'pilus14',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [303.8, 280.6],
      frames: {
        '0%': 'transform:none',
        '29%': 'transform:translate(-2.3px,-3.5px) rotate(-8.19deg)',
        '49.7%': 'transform:translate(-4px,-6px) rotate(2.8deg)',
        '68.7%': 'transform:translate(-2.5px,-3.7px) rotate(12.95deg)',
        '100%': 'transform:none',
      },
    },
    // L15 right-lower pilus
    {
      target: 'pilus15',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [433.1, 409.8],
      frames: {
        '0%': 'transform:none',
        '29.7%': 'transform:translate(1.5px,6.1px) rotate(9.76deg)',
        '48.3%': 'transform:translate(2.5px,10px) rotate(-5.5deg)',
        '65%': 'transform:translate(1.7px,6.8px) rotate(-19.03deg)',
        '100%': 'transform:none',
      },
    },
    // L16+L5 top-right tip pilus
    {
      target: 'pilus16',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [429.5, 284],
      frames: {
        '0%': 'transform:none',
        '26%': 'transform:translate(4px,-5.3px) rotate(-11.09deg)',
        '41.7%': 'transform:translate(6.4px,-8.5px) rotate(-0.8deg)',
        '64.3%': 'transform:translate(3.9px,-5.2px) rotate(13.96deg)',
        '100%': 'transform:none',
      },
    },
    // L17 lower-right middle pilus
    {
      target: 'pilus17',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [382, 461],
      frames: {
        '0%': 'transform:none',
        '26%': 'transform:translate(-2.7px,7.3px) rotate(-11.47deg)',
        '53.3%': 'transform:translate(-5.5px,15px) rotate(4.4deg)',
        '67%': 'transform:translate(-3.9px,10.6px) rotate(12.36deg)',
        '100%': 'transform:none',
      },
    },
    // L18 upper-left middle pilus
    {
      target: 'pilus18',
      preset: 'custom',
      dur: 5,
      ease: 'ease-in-out',
      origin: [251.8, 332.4],
      frames: {
        '0%': 'transform:none',
        '23%': 'transform:translate(-1.7px,-8.5px) rotate(-17.87deg)',
        '47.3%': 'transform:translate(-3.5px,-17.5px) rotate(3.2deg)',
        '76%': 'transform:translate(-1.6px,-8px) rotate(28.1deg)',
        '100%': 'transform:none',
      },
    },
  ],
};

export const BACTERIUM_CELL_SCENE: MedicalScene = {
  id: 'ref-bacterium-cell',
  title: 'Single-Cell Bacterium',
  subtitle: 'Pure Vector · 16 tracks',
  category: 'Pathogens & Lab',
  sourceInspiration: 'Pure-Code Vector Recreation',
  animationType: 'Part-Rigged · Prokaryotic Motility',
  icdReference: 'Prokaryotic Bacillus · Single Cell',
  clinicalSummary:
    '1:1 pure-code vector reconstruction of the single-cell bacterium reference with exact diagonal two-tone capsule shading, S-curve flagellum, 11 oscillating pili, and drifting intracellular organelles.',
  representationNotes: 'Pure editable SVG SceneNode + CSS @keyframes (zero raster PNGs or Lottie player).',
  anatomicalNotes: [
    {
      label: 'Two-Tone Capsule & Rim',
      detail: '45° bacillus envelope with split-lit cell wall (#CCDDFF/#99BBFF) and cytoplasm (#6666FF/#473DCC).',
    },
    {
      label: 'Motile Flagellum & 11 Pili',
      detail: 'Pole-anchored S-curve flagellum oscillating ±7° alongside 11 independently bobbing fimbriae.',
    },
    {
      label: 'Intracellular Organelles',
      detail: 'Split-shaded nucleoid and two cytoplasmic granules drifting along exact reference trajectories.',
    },
  ],
  viewBox: '60 195 470 470',
  rigged: { scene, rig },
  svgBody: '',
  sceneCss: '',
  isAiGenerated: false,
};
