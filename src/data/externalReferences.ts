export type ExternalPlatformCategory = 'characters' | 'icons' | 'scientific';

export interface ExternalReferencePlatform {
  id: string;
  name: string;
  url: string;
  defaultSearchUrl: string;
  category: ExternalPlatformCategory;
  categoryLabel: string;
  styleSummary: string;
  formats: string;
  pricingSummary: string;
  bestFor: string;
  intakeTip: string;
  /** Supports inline live search inside MedVector Studio */
  hasLiveInlineSearch?: boolean;
  /** Supports direct Lottie JSON compilation without AI */
  supportsLottieJson?: boolean;
  /** Builds a keyword-targeted external browse URL */
  buildSearchUrl?: (query: string) => string;
}

export type GenerationVisualStyleId =
  | 'amico-bacterium'
  | 'storyset-editorial'
  | 'lottie-25d'
  | 'scientific-clean';

export interface GenerationStylePreset {
  id: GenerationVisualStyleId;
  label: string;
  description: string;
}

export const GENERATION_STYLE_PRESETS: GenerationStylePreset[] = [
  {
    id: 'amico-bacterium',
    label: 'Amico × Bacterium',
    description:
      '100% lineless 30° isometric scenes with Fever in Bed opacity shading and Single-Cell Bacterium 45° two-tone cel craft.',
  },
  {
    id: 'storyset-editorial',
    label: 'Storyset',
    description:
      'Lineless layered clinical scene illustration sculpted with flat planes, opacity shadows, and single-hue live recoloring.',
  },
  {
    id: 'lottie-25d',
    label: 'Lottie 2D/2.5D',
    description:
      'Colorful, chill, professional rounded characters with soft 2.5D depth shading and playful smooth loops.',
  },
  {
    id: 'scientific-clean',
    label: 'Scientific',
    description:
      'Publication-clean cellular, anatomical, or BioRender-inspired figure converted to editable animated SVG.',
  },
];

function slugifyQuery(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
}

export const EXTERNAL_REFERENCE_PLATFORMS: ExternalReferencePlatform[] = [
  {
    id: 'lottiefiles',
    name: 'LottieFiles',
    url: 'https://lottiefiles.com',
    defaultSearchUrl: 'https://lottiefiles.com/free-animations/doctor',
    category: 'characters',
    categoryLabel: 'Characters & Motion',
    styleSummary: 'Colorful, chill 2D & 2.5D animated characters, scenes, and icons',
    formats: 'Lottie JSON · dotLottie · SVG · GIF',
    pricingSummary: 'Free tier + Pro packs · Lottie Simple License',
    bestFor:
      'Expressive medical case characters in a warm, colorful 2D/2.5D Lottie style ready to compile or emulate.',
    intakeTip: 'Download Lottie JSON or preview image → drop above to compile or recreate in pure SVG',
    supportsLottieJson: true,
    buildSearchUrl: (q) => {
      const slug = slugifyQuery(q);
      return slug
        ? `https://lottiefiles.com/free-animations/${encodeURIComponent(slug)}`
        : 'https://lottiefiles.com';
    },
  },
  {
    id: 'storyset',
    name: 'Storyset',
    url: 'https://storyset.com/search?q=doctor',
    defaultSearchUrl: 'https://storyset.com/search?q=doctor',
    category: 'characters',
    categoryLabel: 'Characters & Motion',
    styleSummary: 'Customizable multi-layer scene illustrations (Amico, Bro, Rafiki, Pana, Cuate)',
    formats: 'SVG · PNG · Online Animator',
    pricingSummary: 'Free to customize & download (attribution)',
    bestFor:
      'Patient care scenes with clean separated character, prop, and background vector groups.',
    intakeTip: 'Search live right below for 1-click SVG import & auto-rigging into Studio',
    hasLiveInlineSearch: true,
    buildSearchUrl: (q) => {
      const clean = q.trim();
      return clean
        ? `https://storyset.com/search?q=${encodeURIComponent(clean)}`
        : 'https://storyset.com/search?q=doctor';
    },
  },
  {
    id: 'iconscout',
    name: 'IconScout',
    url: 'https://iconscout.com/all-assets/medical',
    defaultSearchUrl: 'https://iconscout.com/all-assets/medical',
    category: 'characters',
    categoryLabel: 'Characters & Motion',
    styleSummary: '15M+ assets including 1.6M+ Lottie animations, 3D glTF, and medical SVG packs',
    formats: 'Lottie JSON · SVG · 3D glTF · PNG · REST API',
    pricingSummary: 'Free & Pro plans · Commercial license',
    bestFor:
      'Consistent 2D, 2.5D, and 3D medical character sets, hospital icons, and multi-pose kits.',
    intakeTip: 'Download Lottie JSON, SVG, or 3D/2.5D PNG → drop above to animate in Studio',
    supportsLottieJson: true,
    buildSearchUrl: (q) => {
      const slug = slugifyQuery(q);
      return slug
        ? `https://iconscout.com/all-assets/${encodeURIComponent(slug)}`
        : 'https://iconscout.com/all-assets/medical';
    },
  },
  {
    id: 'creattie',
    name: 'Creattie',
    url: 'https://creattie.com/all-items/heart?type=all&orderBy=order&page=1',
    defaultSearchUrl: 'https://creattie.com/all-items/heart?type=all&orderBy=order&page=1',
    category: 'characters',
    categoryLabel: 'Characters & Motion',
    styleSummary: 'Curated Lottie animations and illustrations with cohesive art direction',
    formats: 'Lottie JSON · GIF · MP4',
    pricingSummary: 'Free filter inside collections · Commercial, no attribution (Pro $19.99/mo)',
    bestFor:
      'Polished animated heart, wellness, and clinical illustrations with unified color palettes.',
    intakeTip: 'Grab a Lottie JSON or preview screenshot → drop above to generate & rig',
    supportsLottieJson: true,
    buildSearchUrl: (q) => {
      const slug = slugifyQuery(q);
      return slug
        ? `https://creattie.com/all-items/${encodeURIComponent(slug)}?type=all&orderBy=order&page=1`
        : 'https://creattie.com/all-items/heart?type=all&orderBy=order&page=1';
    },
  },
  {
    id: 'lottielab',
    name: 'Lottielab Templates',
    url: 'https://www.lottielab.com/templates',
    defaultSearchUrl: 'https://www.lottielab.com/templates',
    category: 'characters',
    categoryLabel: 'Characters & Motion',
    styleSummary: 'Motion-first browser editor & free motion graphics templates hub',
    formats: 'Lottie JSON · SVG · GIF · MP4',
    pricingSummary: 'Free templates hub (GIF/MP4 free; Pro required for Lottie editor export)',
    bestFor:
      'Non-stock animated illustrations, icons, logos, mockups, and showreel templates.',
    intakeTip: 'Export template JSON/SVG or capture a frame → drop above to convert & edit',
    supportsLottieJson: true,
    buildSearchUrl: () => 'https://www.lottielab.com/templates',
  },
  {
    id: 'useanimations',
    name: 'useAnimations',
    url: 'https://useanimations.com/#icons',
    defaultSearchUrl: 'https://useanimations.com/#icons',
    category: 'icons',
    categoryLabel: 'UI Micro-Icons',
    styleSummary: 'Opinionated UI micro-interactions with reduced-motion guidance',
    formats: 'Lottie JSON · Static SVG · React · shadcn',
    pricingSummary: '300 free icons · MIT license (commercial, no attribution)',
    bestFor:
      'Clean non-character UI feedback loops: loaders, checkmarks, alerts, menus, and toggles.',
    intakeTip: 'Download Lottie JSON → instant pure-code SVG + CSS compilation with zero runtime',
    supportsLottieJson: true,
    buildSearchUrl: () => 'https://useanimations.com/#icons',
  },
  {
    id: 'finsweet-lottieflow',
    name: 'Finsweet Lottieflow',
    url: 'https://finsweet.com/lottieflow/category/search',
    defaultSearchUrl: 'https://finsweet.com/lottieflow/category/search',
    category: 'icons',
    categoryLabel: 'UI Micro-Icons',
    styleSummary: '100% free open-source Lottie icon library across 21 UI categories',
    formats: 'Lottie JSON (custom hex color + ease-y / linear easing)',
    pricingSummary: 'Free open-source license (free account to download)',
    bestFor:
      'Lightweight UI micro-animations (Search, Loading, Success, Arrows, Countdown, Menu, 404).',
    intakeTip: 'Customize hex & download JSON → drop above to compile into standalone SVG',
    supportsLottieJson: true,
    buildSearchUrl: () => 'https://finsweet.com/lottieflow/category/search',
  },
  {
    id: 'biorender',
    name: 'BioRender',
    url: 'https://www.biorender.com/',
    defaultSearchUrl: 'https://www.biorender.com/',
    category: 'scientific',
    categoryLabel: 'Scientific Diagrams',
    styleSummary: 'Publication-grade scientific, biological & medical figure library + official MCP',
    formats: 'PNG · JPEG · PDF (Premium) · No native animation or SVG illustration export',
    pricingSummary: 'Basic $0 (3 figures, 72 DPI watermark) · Academic $35/mo · Commercial $95/mo',
    bestFor:
      'Medically accurate cellular, anatomical, and pathway references to recreate as animated vectors.',
    intakeTip: 'Export or screenshot static figure PNG → drop above to vectorize & animate via AI',
    supportsLottieJson: false,
    buildSearchUrl: () => 'https://www.biorender.com/',
  },
];

export function buildPlatformSearchUrl(
  platform: ExternalReferencePlatform,
  query: string,
): string {
  if (platform.buildSearchUrl) {
    return platform.buildSearchUrl(query);
  }
  return platform.defaultSearchUrl;
}

export function filterExternalPlatforms(
  platforms: ExternalReferencePlatform[],
  category: 'all' | ExternalPlatformCategory,
): ExternalReferencePlatform[] {
  if (category === 'all') return platforms;
  return platforms.filter((p) => p.category === category);
}
