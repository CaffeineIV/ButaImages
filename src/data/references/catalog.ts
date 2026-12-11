import type { MedicalScene, SceneCategory } from '../../types/medicalSvg';
import type { LottieDocument } from '../../engine/compileLottieToRig';

export interface ReferencePackEntry {
  id: string;
  provider: 'reference-pack';
  title: string;
  category: SceneCategory;
  icdReference: string;
  clinicalSummary: string;
  tags: string[];
  accentHex: string;
  secondaryHex: string;
  badge: string;
  /** 'vector-lottie' compiles on demand from /assets/aistudio/*.json; 'pure-module' dynamically imports a code-split TS module */
  loaderKind: 'vector-lottie' | 'pure-module';
  assetPath?: string;
}

/**
 * Lightweight metadata-only catalog for the 7 attached references.
 * Zero heavy SVG geometry or Lottie JSON is bundled into the initial app chunk!
 * Every entry is compiled or code-split loaded ONLY when the user selects it.
 */
export const REFERENCE_PACK_CATALOG: ReferencePackEntry[] = [
  {
    id: 'ref-corona-sick',
    provider: 'reference-pack',
    title: 'Sick Character Sneezing',
    category: 'Patient Care',
    icdReference: 'ICD-10 J06.9 · Upper Respiratory',
    clinicalSummary:
      'Pure-code SVG compilation of the sneezing patient vector animation with burst droplets, brow furrow, sweat drop, and hand recoil.',
    tags: ['sick', 'corona', 'virus', 'sneeze', 'fever', 'cough', 'cold', 'flu'],
    accentHex: '#4E74F9',
    secondaryHex: '#FF7069',
    badge: 'Pure Vector Compiler',
    loaderKind: 'vector-lottie',
    assetPath: '/assets/aistudio/corona_virus_sick_160daf5c.json',
  },
  {
    id: 'ref-doctor-welcoming',
    provider: 'reference-pack',
    title: 'Doctor Welcoming Patient',
    category: 'Patient Care',
    icdReference: 'Clinical Consultation · Greeting',
    clinicalSummary:
      'Pure-code SVG compilation preserving the doctor’s full articulated IK waving arm kinematics, glasses, white lab coat, and patient chart folder.',
    tags: ['doctor', 'patient', 'clinic', 'hospital', 'welcome', 'medical', 'wave'],
    accentHex: '#3B82F6',
    secondaryHex: '#1E3A8A',
    badge: 'Pure Vector Compiler',
    loaderKind: 'vector-lottie',
    assetPath: '/assets/aistudio/Doctor_welcoming_pacient_95d83891.json',
  },
  {
    id: 'ref-orang-sakit',
    provider: 'reference-pack',
    title: 'Sick Person in Armchair',
    category: 'Patient Care',
    icdReference: 'ICD-10 R50.9 · Febrile Malaise',
    clinicalSummary:
      'Pure-code vector recreation of the seated sick patient with swaying knit scarf, oral thermometer, chills, and bedside cold remedies.',
    tags: ['sick', 'orang sakit', 'fever', 'cold', 'chair', 'thermometer', 'patient'],
    accentHex: '#B25757',
    secondaryHex: '#695A8E',
    badge: 'Pure Code Recreation',
    loaderKind: 'pure-module',
  },
  {
    id: 'ref-bacterium-cell',
    provider: 'reference-pack',
    title: 'Single-Cell Bacterium',
    category: 'Pathogens & Lab',
    icdReference: 'Prokaryotic Bacillus · Single Cell',
    clinicalSummary:
      'Pure-code vector recreation of the single-cell bacterium with outer capsule, waving flagellum, oscillating pili, and floating organelles.',
    tags: ['bacteria', 'bacterium', 'cell', 'microbe', 'organism', 'pathogen', 'lab'],
    accentHex: '#6668F5',
    secondaryHex: '#8DB4FA',
    badge: 'Pure Code Recreation',
    loaderKind: 'pure-module',
  },
  {
    id: 'ref-drink-medicine',
    provider: 'reference-pack',
    title: 'Taking Medicine',
    category: 'Patient Care',
    icdReference: 'Medication Adherence · Oral Dose',
    clinicalSummary:
      'Pure-code vector recreation of the patient raising a two-tone capsule to take oral medication alongside a glass of water.',
    tags: ['medicine', 'pill', 'drink', 'capsule', 'patient', 'treatment', 'dose'],
    accentHex: '#54A2FF',
    secondaryHex: '#FF6E99',
    badge: 'Pure Code Recreation',
    loaderKind: 'pure-module',
  },
  {
    id: 'ref-cat-laughing',
    provider: 'reference-pack',
    title: 'Laughing Tabby Cat',
    category: 'Stickers & UI',
    icdReference: 'Pediatric Sticker · Expressive',
    clinicalSummary:
      'Pure-code SVG compilation unrolling the repeating precomp into a compact, zero-player CSS animation with waving paws and laughing jaw.',
    tags: ['cat', 'laugh', 'laughing', 'lol', 'happy', 'sticker', 'pediatric'],
    accentHex: '#F59E0B',
    secondaryHex: '#FB7185',
    badge: 'Pure Vector Compiler',
    loaderKind: 'vector-lottie',
    assetPath: '/assets/aistudio/Cat_laughing_loudly._HahahahLOL_emojisticker_animation_226b7bcd.json',
  },
  {
    id: 'ref-loader-cat',
    provider: 'reference-pack',
    title: 'Minimal Loader Cat',
    category: 'Stickers & UI',
    icdReference: 'UI Micro-Interaction · Companion',
    clinicalSummary:
      'Pure-code SVG compilation of the minimalist seated cat with twitching ears and wagging tail over soft ground shadow.',
    tags: ['cat', 'loader', 'minimal', 'pet', 'ear', 'tail', 'waiting'],
    accentHex: '#334155',
    secondaryHex: '#64748B',
    badge: 'Pure Vector Compiler',
    loaderKind: 'vector-lottie',
    assetPath: '/assets/aistudio/Loader_cat_f29c67a5.json',
  },
];

const sceneCache = new Map<string, MedicalScene>();

export async function loadPureReferenceModule(id: string): Promise<MedicalScene> {
  if (id === 'ref-orang-sakit') {
    const mod = await import('./orangSakit');
    return mod.ORANG_SAKIT_SCENE;
  }
  if (id === 'ref-bacterium-cell') {
    const mod = await import('./bacteriumCell');
    return mod.BACTERIUM_CELL_SCENE;
  }
  if (id === 'ref-drink-medicine') {
    const mod = await import('./drinkMedicine');
    return mod.DRINK_MEDICINE_SCENE;
  }
  throw new Error(`No pure-code module mapped for "${id}".`);
}

export async function loadReferencePackScene(id: string): Promise<MedicalScene> {
  const cached = sceneCache.get(id);
  if (cached) return cached;

  const entry = REFERENCE_PACK_CATALOG.find((item) => item.id === id);
  if (!entry) {
    throw new Error(`Unknown reference entry: ${id}`);
  }

  let loaded: MedicalScene;

  if (entry.loaderKind === 'pure-module') {
    loaded = await loadPureReferenceModule(id);
  } else {
    if (!entry.assetPath) {
      throw new Error(`Missing asset path for ${id}`);
    }
    const [resp, { compileLottieToMedicalScene }] = await Promise.all([
      fetch(entry.assetPath),
      import('../../engine/compileLottieToRig'),
    ]);
    if (!resp.ok) {
      throw new Error(`Could not load vector reference (${resp.status})`);
    }
    const doc = (await resp.json()) as LottieDocument;
    const compiled = compileLottieToMedicalScene(doc, {
      id: entry.id,
      title: entry.title,
      category: entry.category,
      icdReference: entry.icdReference,
      clinicalSummary: entry.clinicalSummary,
      sourceInspiration: 'Pure-Code Vector Compiler',
    });
    if (!compiled.ok) {
      throw new Error(compiled.result.error || 'Vector compilation failed');
    }
    loaded = compiled.scene;
  }

  sceneCache.set(id, loaded);
  return loaded;
}
