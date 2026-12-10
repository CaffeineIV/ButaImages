import type { MedicalScene } from '../../types/medicalSvg';
import {
  antibodyDetectionRig,
  antibodyDetectionScene,
} from '../rigged/antibody-detection';
import { feverBedRig, feverBedScene } from '../rigged/fever-bed/rig';
import { laughingBacteriaRig } from '../rigged/laughing-bacteria/rig';
import { laughingBacteriaScene } from '../rigged/laughing-bacteria/scene';
import { nurseDogLungsRig, nurseDogLungsScene } from '../rigged/nurse-dog-lungs';
import { pulmonologistLungsRig, pulmonologistLungsScene } from '../rigged/pulmonologist-lungs';
import { vaccineVirusRig } from '../rigged/vaccine-virus/rig';
import { vaccineVirusScene } from '../rigged/vaccine-virus/scene';

export const ANTIBODY_DETECTION_SCENE: MedicalScene = {
  id: 'antibody-detection-lab',
  title: 'Antibody Detection (ELISA)',
  subtitle: 'Fever in Bed × Bacterium style · 24-track ELISA rig',
  category: 'Pathogens & Lab',
  sourceInspiration: 'Storyset Amico Isometric × Single-Cell Bacterium · Rigged',
  animationType: 'Part-Rigged · ELISA Binding & Fluorescence',
  icdReference: 'Serology · Indirect ELISA Assay',
  clinicalSummary:
    'Lineless isometric lab scientist pipetting patient serum into an antigen-coated 96-well microplate while a magnified optical lens reveals matching Y-shaped IgG antibodies locking onto two-tone bacterial antigens, non-matching decoys drifting past, and a fluorescent reporter antibody triggering a luminous positive signal on the plate reader.',
  representationNotes:
    '100% lineless pure-code 500×500 vector combining Storyset Amico 30° isometric planes and #BA68C8 opacity shading with Single-Cell Bacterium 45° diagonal two-tone cel capsules; Original mode displays untouched frame 0.',
  anatomicalNotes: [
    {
      label: '1. Antigen-Coated Well & Serum',
      detail: 'Two-tone cel-shaded antigens line the microplate well as the scientist pipettes patient serum droplets in sync.',
    },
    {
      label: '2. Lock-and-Key IgG Capture',
      detail: 'Matching Y-shaped antibodies glide down and bind target antigen epitopes while an unmatched decoy floats away.',
    },
    {
      label: '3. Fluorescent Reporter & Readout',
      detail: 'A secondary reporter antibody locks onto the captured IgG, blooming a luminous coral-violet fluorescence signal and raising the isometric plate reader bar.',
    },
  ],
  viewBox: '0 0 500 500',
  rigged: {
    scene: antibodyDetectionScene,
    rig: antibodyDetectionRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const PULMONOLOGIST_LUNGS_SCENE: MedicalScene = {
  id: 'pulmonologist-lungs',
  title: 'Pulmonologist with Lung Chart',
  subtitle: 'Editorial vector · 9-track liquid-smooth rig',
  category: 'Patient Care',
  sourceInspiration: '1:1 Reference Replication · Rigged',
  animationType: 'Part-Rigged · Breathing Lung Chart',
  icdReference: 'Pulmonology · Respiratory Exam',
  clinicalSummary:
    'Minimalist editorial pulmonologist in a white lab coat and cobalt trousers holding a lung diagnostic clipboard with physiologically breathing coral lungs, gentle head nod, and twinkling golden star.',
  representationNotes:
    '100% pure-code vector paths on 500×500 coordinates with velocity-continuous breathing and pendulum curves; Original mode renders untouched frame 0.',
  anatomicalNotes: [
    {
      label: 'Physiological Lung Chart',
      detail: 'Coral-orange trachea and lung lobes gently expand and contract on a natural 44/56 inhale-exhale breathing curve.',
    },
    {
      label: 'Editorial Posture & Nod',
      detail: 'Torso breathing anchored at waist with soft organic head nod, relaxed right-arm sway, and floating clipboard follow-through.',
    },
    {
      label: 'Accent Badge & Star',
      detail: 'Subtle pulse on the coral chest cross and soft rotating sparkle on the floating golden 5-point star.',
    },
  ],
  viewBox: '0 0 500 500',
  rigged: {
    scene: pulmonologistLungsScene,
    rig: pulmonologistLungsRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const NURSE_DOG_LUNGS_SCENE: MedicalScene = {
  id: 'nurse-dog-lungs',
  title: 'Nurse Dog with Lung Chart',
  subtitle: 'Hand-drawn vector · 11-track liquid-smooth rig',
  category: 'Patient Care',
  sourceInspiration: '1:1 Reference Replication · Rigged',
  animationType: 'Part-Rigged · Tail Wag & Breathing Lungs',
  icdReference: 'Pediatric / Pulmonology Mascot',
  clinicalSummary:
    'Friendly hand-drawn fuzzy brown nurse dog wearing a white medical cap with a coral cross, wagging its tail with a harmonic pendulum curve while holding a sky-blue clipboard displaying breathing pastel-pink lungs.',
  representationNotes:
    '100% pure-code scalloped ink vector paths on 440×560 coordinates; Original mode displays untouched frame 0.',
  anatomicalNotes: [
    {
      label: 'Pendulum Tail & Floppy Ears',
      detail: 'Harmonic sine-crossed tail wag paired with out-of-phase swaying solid-black floppy ears and synced eye blinks.',
    },
    {
      label: 'Breathing Pink Lung Chart',
      detail: 'Outlined pastel-pink trachea and lung lobes gently inflate and relax inside the sky-blue clipboard.',
    },
    {
      label: 'Cohesive Paw & Cap Motion',
      detail: 'Gripping fuzzy right paw moves in lockstep with the floating clipboard while the nurse cap bobs softly above.',
    },
  ],
  viewBox: '0 0 440 560',
  rigged: {
    scene: nurseDogLungsScene,
    rig: nurseDogLungsRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const LAUGHING_BACTERIA_RIGGED_SCENE: MedicalScene = {
  id: 'laughing-bacteria-rigged',
  title: 'Laughing Bacteria',
  subtitle: '1:1 replicated vector · 15-track gentle chuckle rig',
  category: 'Pathogens & Lab',
  sourceInspiration: '1:1 Reference Replication · Rigged',
  animationType: 'Part-Rigged · Calm Liquid Chuckle',
  icdReference: 'Pathogen · Spiked Microbe',
  clinicalSummary:
    'Cartoon green spiked microbe with a calm, liquid-smooth idle chuckle, subtle buoyant bob, soft jaw and tongue movement, warm squinting blink, and slowly drifting satellite microbes.',
  representationNotes:
    '1:1 pixel-measured vector replication on native 829×709 coordinates using velocity-continuous sine curves; Original mode displays untouched frame 0.',
  anatomicalNotes: [
    {
      label: 'Calm Hover & Shadow',
      detail: 'Gentle 4.6s liquid-smooth vertical hover synchronized with subtle ground shadow scaling and soft spike flex.',
    },
    {
      label: 'Soft Jaw, Tongue & Blink',
      detail: 'Subtle amused mouth and tongue bounce paired with warm cheek-squint eyes and a periodic smooth blink.',
    },
    {
      label: 'Orbiting Satellite Microbes',
      detail: 'Two counter-phased satellite microbes drifting serenely with harmonic pendulum sway.',
    },
  ],
  viewBox: '0 0 829 709',
  rigged: {
    scene: laughingBacteriaScene,
    rig: laughingBacteriaRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const VACCINE_VIRUS_RIGGED_SCENE: MedicalScene = {
  id: 'vaccine-virus-response-rigged',
  title: 'Vaccine & Virus Response',
  subtitle: '1:1 replicated vector · 21-track rig',
  category: 'Patient Care',
  sourceInspiration: '1:1 Reference Replication · Rigged',
  animationType: 'Part-Rigged · Viral & Clinician Motion',
  icdReference: 'ICD-10 Z23 · Immunization',
  clinicalSummary:
    'Masked healthcare worker holding a loaded vaccine syringe beside an insulated cold-chain carrier while three spiked respiratory virions orbit a world globe.',
  representationNotes:
    '1:1 pixel-measured vector replication on native 544×601 coordinates; Original mode displays untouched frame 0.',
  anatomicalNotes: [
    {
      label: 'Clinician & Facial Rig',
      detail: 'Synchronized eye blinking behind glasses, calm breathing, subtle head tilt, and articulated syringe lift.',
    },
    {
      label: 'Global Viral Field',
      detail: 'Three 5-spiked virions orbiting, rotating, and pulsing over clipped continental linework.',
    },
    {
      label: 'Cold-Chain & Immunization',
      detail: 'Amber vaccine barrel pulse with animated needle-tip bead and two-tone remappable clinical teal palette.',
    },
  ],
  viewBox: '0 0 544 601',
  rigged: {
    scene: vaccineVirusScene,
    rig: vaccineVirusRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const FEVER_BED_RIGGED_SCENE: MedicalScene = {
  id: 'fever-in-bed-rigged',
  title: 'Fever in Bed',
  subtitle: 'Storyset Amico · Approved reference rig',
  category: 'Patient Care',
  sourceInspiration: 'Storyset · Person with a cold (Amico)',
  animationType: 'Part-Rigged · Fever-Driven',
  icdReference: 'ICD-10 R50.9',
  clinicalSummary:
    'Acute febrile patient resting in bed with synchronized rigor shivering, wincing facial micro-expressions, cheek flushing, diaphoresis, thermometer mercury rise, and drifting respiratory virions.',
  representationNotes:
    '1:1 Storyset SceneNode graph with nested head/face rigging; Original mode renders untouched frame 0.',
  anatomicalNotes: [
    {
      label: 'Head & Micro-Expressions',
      detail: 'Nested head rig synchronizes blinking, brow furrow, wince, and oral thermometer sway.',
    },
    {
      label: 'Autonomic Febrile Response',
      detail: 'Fever slider scales rigors, respiratory rate, malar flushing, and temple diaphoresis.',
    },
    {
      label: 'Environmental & Pathogen Cues',
      detail: 'Rising coffee steam, oscillating mercury column, and floating spiked virions.',
    },
  ],
  viewBox: '0 0 500 500',
  rigged: {
    scene: feverBedScene,
    rig: feverBedRig,
  },
  svgBody: '',
  sceneCss: '',
};

export const BUILT_IN_SCENES: MedicalScene[] = [
  ANTIBODY_DETECTION_SCENE,
  PULMONOLOGIST_LUNGS_SCENE,
  NURSE_DOG_LUNGS_SCENE,
  LAUGHING_BACTERIA_RIGGED_SCENE,
  VACCINE_VIRUS_RIGGED_SCENE,
  FEVER_BED_RIGGED_SCENE,
];

export const AI_PROMPT_SUGGESTIONS: Array<{
  label: string;
  domain: 'Patient Scene' | 'Cellular / Pathogen' | 'Clinical Procedure' | 'Genetic / Diagnostic';
  prompt: string;
}> = [
  {
    label: 'Down Syndrome Pediatric Checkup',
    domain: 'Genetic / Diagnostic',
    prompt:
      'Storyset Amico isometric scene of a joyful child with Down syndrome (Trisomy 21) sitting on a pediatric clinic bench waving beside a clean Chromosome 21 triplet display, with blinking eyes, warm smile breathing, and gentle head sway.',
  },
  {
    label: 'Asthma Inhaler Relief',
    domain: 'Patient Scene',
    prompt:
      'Storyset Amico isometric scene of a seated patient using a metered-dose asthma inhaler with deep chest breathing, blinking eyes, subtle aerosol mist drift, and a bedside spirometry tablet.',
  },
  {
    label: 'Migraine Rest in Dim Room',
    domain: 'Patient Scene',
    prompt:
      'Storyset Amico isometric scene of a patient resting on a sofa with a cool compress on their forehead, flashing headache tension lines, slow blinking, brow wince, and warm herbal tea steam.',
  },
  {
    label: 'Pediatric Ear Examination',
    domain: 'Clinical Procedure',
    prompt:
      'Storyset Amico isometric clinic scene of a pediatrician examining a child with an illuminated otoscope, gentle head tilt, blinking eyes, and subtle floating stethoscope/plant sway.',
  },
];
