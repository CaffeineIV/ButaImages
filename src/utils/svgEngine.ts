import type {
  DerivedPaletteTokens,
  MedicalScene,
  PalettePreset,
  SanitizeResult,
  StudioConfig,
  VectorStyleId,
} from '../types/medicalSvg';

import { serializeRiggedSvg } from '../engine/serializeRiggedSvg';

export const PALETTE_PRESETS: PalettePreset[] = [
  { id: 'storyset-purple', name: 'Amico Purple', hex: '#BA68C8', secondaryHex: '#8E24AA' },
  { id: 'cobalt', name: 'Clinical Cobalt', hex: '#2563EB', secondaryHex: '#0EA5E9' },
  { id: 'mint', name: 'Lab Mint', hex: '#10B981', secondaryHex: '#14B8A6' },
  { id: 'coral', name: 'Febrile Coral', hex: '#EF4444', secondaryHex: '#F97316' },
  { id: 'trisomy-gold', name: 'Trisomy Gold', hex: '#D97706', secondaryHex: '#2563EB' },
  { id: 'indigo', name: 'Diagnostic Indigo', hex: '#4F46E5', secondaryHex: '#06B6D4' },
  { id: 'teal', name: 'Surgical Teal', hex: '#0D9488', secondaryHex: '#0284C7' },
];

export const VECTOR_STYLES: Array<{
  id: VectorStyleId;
  label: string;
  reference: string;
  description: string;
}> = [
  {
    id: 'flat-editorial',
    label: 'Flat Editorial',
    reference: 'Rafiki style',
    description: 'Clean geometric fills with soft silhouette backdrops and minimal outlines.',
  },
  {
    id: 'line-art',
    label: 'Line Art',
    reference: 'Bro style',
    description: 'Crisp technical ink strokes over airy white interiors and subtle accent tints.',
  },
  {
    id: 'soft-clinical',
    label: 'Soft Clinical',
    reference: 'Amico style',
    description: 'Balanced warm clinical tones, soft tonal depth, and gentle framing contours.',
  },
  {
    id: 'high-contrast',
    label: 'High Contrast',
    reference: 'Cuate style',
    description: 'Bold flat accent shapes paired with crisp dark ink accents and stark highlights.',
  },
];

export const DEFAULT_STUDIO_CONFIG: StudioConfig = {
  style: 'soft-clinical',
  primaryColor: null,
  backgroundMode: 'detailed',
  showCallouts: true,
  showParticles: true,
  showGrid: false,
  isPlaying: true,
  playMode: 'play',
  intensity: 0.55,
  showRig: false,
  speed: 1,
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return (
      '#' +
      cleaned
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return '#' + cleaned.toUpperCase();
  }
  return '#2563EB';
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex).slice(1);
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w,
  );
}

export function derivePaletteTokens(
  primaryHex: string,
  style: VectorStyleId,
): DerivedPaletteTokens {
  const primary = normalizeHex(primaryHex);
  const primaryDark = mixHex(primary, '#0F172A', 0.36);
  const primaryLight = mixHex(primary, '#FFFFFF', 0.42);
  const primaryTint = mixHex(primary, '#FFFFFF', 0.84);
  const bgShape =
    style === 'line-art'
      ? mixHex(primary, '#FFFFFF', 0.82)
      : style === 'high-contrast'
        ? '#E2E8F0'
        : mixHex(primary, '#F1F5F9', 0.78);
  const bgShapeSoft =
    style === 'line-art'
      ? mixHex(primary, '#FFFFFF', 0.9)
      : '#F1F5F9';

  return {
    primary,
    primaryDark,
    primaryLight,
    primaryTint,
    bgShape,
    bgShapeSoft,
    ink: style === 'high-contrast' ? '#0F172A' : '#1E293B',
    inkMuted: '#64748B',
    surface: '#FFFFFF',
    skin: style === 'line-art' ? '#FFFDF9' : '#F4C7A8',
    skinShadow: style === 'line-art' ? '#E2E8F0' : '#E2A681',
    alert: '#DC2626',
    alertSoft: '#FEE2E2',
    accentWarm: '#F59E0B',
  };
}

function buildStyleRules(
  scopeSelector: string,
  tokens: DerivedPaletteTokens,
  config: StudioConfig,
  staticExport: boolean,
): string {
  const speed = Math.max(0.25, Math.min(4, config.speed || 1));
  const playState = !config.isPlaying || staticExport ? 'paused' : 'running';

  let styleOverrides = '';
  if (config.style === 'flat-editorial') {
    styleOverrides = `
${scopeSelector} .mv-ink-stroke { stroke: var(--mv-ink); stroke-width: 1.25; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-shape-outline { stroke: none; }
${scopeSelector} .mv-fill-primary { fill: var(--mv-primary); }
${scopeSelector} .mv-fill-primary-light { fill: var(--mv-primary-light); }
${scopeSelector} .mv-fill-primary-dark { fill: var(--mv-primary-dark); }
${scopeSelector} .mv-fill-tint { fill: var(--mv-primary-tint); }
${scopeSelector} .mv-fill-surface { fill: var(--mv-surface); stroke: #CBD5E1; stroke-width: 1.1; }
${scopeSelector} .mv-fill-skin { fill: var(--mv-skin); }
${scopeSelector} .mv-fill-skin-shadow { fill: var(--mv-skin-shadow); }
`;
  } else if (config.style === 'line-art') {
    styleOverrides = `
${scopeSelector} .mv-ink-stroke { stroke: var(--mv-ink); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-shape-outline { stroke: var(--mv-ink); stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-fill-primary { fill: var(--mv-primary-light); stroke: var(--mv-ink); stroke-width: 1.75; }
${scopeSelector} .mv-fill-primary-light { fill: var(--mv-surface); stroke: var(--mv-ink); stroke-width: 1.5; }
${scopeSelector} .mv-fill-primary-dark { fill: var(--mv-primary); stroke: var(--mv-ink); stroke-width: 1.75; }
${scopeSelector} .mv-fill-tint { fill: var(--mv-surface); stroke: var(--mv-ink); stroke-width: 1.3; }
${scopeSelector} .mv-fill-surface { fill: var(--mv-surface); stroke: var(--mv-ink); stroke-width: 1.5; }
${scopeSelector} .mv-fill-skin { fill: #FFFFFF; stroke: var(--mv-ink); stroke-width: 1.65; }
${scopeSelector} .mv-fill-skin-shadow { fill: var(--mv-primary-tint); stroke: none; }
`;
  } else if (config.style === 'soft-clinical') {
    styleOverrides = `
${scopeSelector} .mv-ink-stroke { stroke: var(--mv-primary-dark); stroke-width: 1.45; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-shape-outline { stroke: var(--mv-primary-dark); stroke-opacity: 0.25; stroke-width: 1.1; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-fill-primary { fill: var(--mv-primary); }
${scopeSelector} .mv-fill-primary-light { fill: var(--mv-primary-light); }
${scopeSelector} .mv-fill-primary-dark { fill: var(--mv-primary-dark); }
${scopeSelector} .mv-fill-tint { fill: var(--mv-primary-tint); }
${scopeSelector} .mv-fill-surface { fill: var(--mv-surface); stroke: #CBD5E1; stroke-width: 1.1; }
${scopeSelector} .mv-fill-skin { fill: #F6D0B5; }
${scopeSelector} .mv-fill-skin-shadow { fill: #E4AF8D; }
`;
  } else {
    // high-contrast (Cuate-inspired)
    styleOverrides = `
${scopeSelector} .mv-ink-stroke { stroke: #0F172A; stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-shape-outline { stroke: #0F172A; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
${scopeSelector} .mv-fill-primary { fill: var(--mv-primary); stroke: #0F172A; stroke-width: 1.4; }
${scopeSelector} .mv-fill-primary-light { fill: var(--mv-primary-tint); stroke: #0F172A; stroke-width: 1.25; }
${scopeSelector} .mv-fill-primary-dark { fill: #0F172A; }
${scopeSelector} .mv-fill-tint { fill: #F8FAFC; stroke: #0F172A; stroke-width: 1.2; }
${scopeSelector} .mv-fill-surface { fill: #FFFFFF; stroke: #0F172A; stroke-width: 1.4; }
${scopeSelector} .mv-fill-skin { fill: #F3C4A2; stroke: #0F172A; stroke-width: 1.3; }
${scopeSelector} .mv-fill-skin-shadow { fill: #D89A72; }
`;
  }

  const bgRules =
    config.backgroundMode === 'hidden'
      ? `${scopeSelector} .mv-bg-simple, ${scopeSelector} .mv-bg-detailed { display: none; }`
      : config.backgroundMode === 'simple'
        ? `${scopeSelector} .mv-bg-detailed { display: none; } ${scopeSelector} .mv-bg-simple { display: inline; }`
        : `${scopeSelector} .mv-bg-simple, ${scopeSelector} .mv-bg-detailed { display: inline; }`;

  const calloutRules = config.showCallouts
    ? `${scopeSelector} .mv-callouts { opacity: 1; transition: opacity 200ms ease; }`
    : `${scopeSelector} .mv-callouts { display: none; }`;

  const particleRules = config.showParticles
    ? `${scopeSelector} .mv-particles { opacity: 1; }`
    : `${scopeSelector} .mv-particles { display: none; }`;

  const animationControl = staticExport
    ? `${scopeSelector} * { animation: none !important; }`
    : `${scopeSelector} * { animation-play-state: ${playState}; }`;

  return `
${scopeSelector} {
  --mv-primary: ${tokens.primary};
  --mv-primary-dark: ${tokens.primaryDark};
  --mv-primary-light: ${tokens.primaryLight};
  --mv-primary-tint: ${tokens.primaryTint};
  --mv-bg-shape: ${tokens.bgShape};
  --mv-bg-shape-soft: ${tokens.bgShapeSoft};
  --mv-ink: ${tokens.ink};
  --mv-ink-muted: ${tokens.inkMuted};
  --mv-surface: ${tokens.surface};
  --mv-skin: ${tokens.skin};
  --mv-skin-shadow: ${tokens.skinShadow};
  --mv-alert: ${tokens.alert};
  --mv-alert-soft: ${tokens.alertSoft};
  --mv-accent-warm: ${tokens.accentWarm};
  --mv-speed: ${speed};
  font-family: "DM Sans", -apple-system, BlinkMacSystemFont, sans-serif;
}
${styleOverrides}
${scopeSelector} .mv-bg-fill { fill: var(--mv-bg-shape); }
${scopeSelector} .mv-bg-fill-soft { fill: var(--mv-bg-shape-soft); }
${scopeSelector} .mv-ink-fill { fill: var(--mv-ink); }
${scopeSelector} .mv-muted-fill { fill: var(--mv-ink-muted); }
${scopeSelector} .mv-alert-fill { fill: var(--mv-alert); }
${scopeSelector} .mv-alert-soft-fill { fill: var(--mv-alert-soft); }
${scopeSelector} .mv-callout-line { stroke: var(--mv-ink-muted); stroke-width: 1.2; stroke-dasharray: 3 3; fill: none; }
${scopeSelector} .mv-callout-dot { fill: var(--mv-primary); stroke: #FFFFFF; stroke-width: 1.8; }
${scopeSelector} .mv-callout-box { fill: #FFFFFF; stroke: #CBD5E1; stroke-width: 1; }
${scopeSelector} .mv-callout-text { fill: #0F172A; font-size: 10.5px; font-weight: 600; font-family: "DM Sans", sans-serif; }
${scopeSelector} .mv-callout-sub { fill: #64748B; font-size: 9px; font-weight: 500; font-family: "JetBrains Mono", monospace; }
${bgRules}
${calloutRules}
${particleRules}
${animationControl}
`;
}

function scopeSceneCss(sceneCss: string, scopeSelector: string): string {
  if (!sceneCss.trim()) return '';
  return sceneCss.replace(/\.mv-root\b/g, scopeSelector);
}

export function compileStandaloneSvg(
  scene: MedicalScene,
  config: StudioConfig,
  options?: { staticExport?: boolean; scopeId?: string; viewBoxOverride?: string },
): string {
  const staticExport = options?.staticExport ?? false;

  if (scene.rigged) {
    const mode = staticExport
      ? 'frozen'
      : config.playMode === 'frozen'
        ? 'frozen'
        : config.isPlaying && config.playMode !== 'pause'
          ? 'play'
          : 'pause';
    return serializeRiggedSvg(scene.rigged.scene, scene.rigged.rig, {
      fever: config.intensity,
      speed: config.speed,
      accentColor: config.primaryColor,
      vectorStyle: config.style,
      backgroundMode: config.backgroundMode,
      mode,
      extras: config.showParticles,
      viewBox: options?.viewBoxOverride,
      scopeId: options?.scopeId ?? 'mv',
    });
  }

  const scopeClass = options?.scopeId ? `mv-scope-${options.scopeId}` : 'mv-root';
  const scopeSelector = `.${scopeClass}`;
  const tokens = derivePaletteTokens(config.primaryColor ?? '#BA68C8', config.style);
  const baseCss = buildStyleRules(scopeSelector, tokens, config, staticExport);
  const scopedAnimations = staticExport ? '' : scopeSceneCss(scene.sceneCss, scopeSelector);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${options?.viewBoxOverride ?? scene.viewBox}" role="img" aria-label="${escapeXmlAttr(scene.title)}" class="${scopeClass} w-full h-full block" data-scene-id="${escapeXmlAttr(scene.id)}" data-style="${config.style}" data-playing="${String(config.isPlaying && !staticExport)}">
  <title>${escapeXmlText(scene.title)}</title>
  <desc>${escapeXmlText(scene.clinicalSummary)}</desc>
  <style><![CDATA[${baseCss}\n${scopedAnimations}]]></style>
  ${scene.svgBody}
</svg>`;
}

function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlText(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function sanitizeSvgMarkup(rawSvg: string): SanitizeResult {
  const warnings: string[] = [];
  if (!rawSvg || typeof rawSvg !== 'string') {
    return {
      valid: false,
      svg: '',
      innerContent: '',
      viewBox: '0 0 640 480',
      extractedCss: '',
      warnings: ['Empty SVG input'],
    };
  }

  let cleaned = rawSvg.trim();

  // Extract the first <svg ...>...</svg> block if surrounded by markdown fences or prose
  const svgMatch = cleaned.match(/<svg[\s\S]*?<\/svg>/i);
  if (!svgMatch) {
    return {
      valid: false,
      svg: '',
      innerContent: '',
      viewBox: '0 0 640 480',
      extractedCss: '',
      warnings: ['No <svg> root element found'],
    };
  }
  cleaned = svgMatch[0];

  // Remove dangerous elements completely
  const dangerousTags = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'audio', 'video'];
  for (const tag of dangerousTags) {
    const regex = new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>|<${tag}\\b[^>]*\\/?>`, 'gi');
    if (regex.test(cleaned)) {
      warnings.push(`Removed disallowed <${tag}> tag`);
      cleaned = cleaned.replace(regex, '');
    }
  }

  // Remove inline event handlers (onclick, onload, onmouseover, etc.)
  if (/\son[a-z]+\s*=/i.test(cleaned)) {
    warnings.push('Removed inline event handler attributes');
    cleaned = cleaned.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }

  // Neutralize javascript: or data:text/html URIs in href/xlink:href
  if (/(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|data:text\/html)/i.test(cleaned)) {
    warnings.push('Removed unsafe URI in href attribute');
    cleaned = cleaned.replace(
      /(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:text\/html)[^"]*"|'\s*(?:javascript:|data:text\/html)[^']*')/gi,
      'href="#"',
    );
  }

  // Extract viewBox
  const openTagMatch = cleaned.match(/^<svg\b([^>]*)>/i);
  const openAttrs = openTagMatch?.[1] ?? '';
  const viewBoxMatch = openAttrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  const viewBox = viewBoxMatch ? viewBoxMatch[1].trim() : '0 0 640 480';

  // Extract inner content
  let innerContent = cleaned
    .replace(/^<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .trim();

  // Extract and sanitize embedded <style> blocks
  let extractedCss = '';
  innerContent = innerContent.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, cssBody: string) => {
    const safeCss = cssBody
      .replace(/<!\[CDATA\[|\]\]>/g, '')
      .replace(/@import[^;]*;/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/url\s*\(\s*["']?\s*javascript:[^)]*\)/gi, '');
    extractedCss += '\n' + safeCss.trim();
    return '';
  }).trim();

  const normalizedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${innerContent}</svg>`;

  return {
    valid: innerContent.length > 20,
    svg: normalizedSvg,
    innerContent,
    viewBox,
    extractedCss: extractedCss.trim(),
    warnings,
  };
}

export function generateReactComponentCode(
  scene: MedicalScene,
  config: StudioConfig,
): string {
  const componentName =
    scene.title
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join('')
      .replace(/^[0-9]/, 'Scene$&') + 'Illustration';

  const standaloneSvg = compileStandaloneSvg(scene, config, { staticExport: false });

  return `import React from 'react';

/**
 * ${scene.title}
 * Clinical reference: ${scene.icdReference}
 * Generated by MedVector Studio (${config.style}, ${config.primaryColor})
 */
export function ${componentName}({ className = 'w-full h-auto' }: { className?: string }) {
  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: SVG_SOURCE }}
    />
  );
}

const SVG_SOURCE = ${JSON.stringify(standaloneSvg)};
`;
}

export function generateLottieStyleSpec(
  scene: MedicalScene,
  config: StudioConfig,
): string {
  const tokens = derivePaletteTokens(config.primaryColor ?? scene.rigged?.rig.baseAccentColor ?? '#BA68C8', config.style);
  const spec = {
    schema: 'medvector-animation-spec/v1',
    name: scene.title,
    id: scene.id,
    clinicalReference: scene.icdReference,
    frameRate: 60,
    dimensions: {
      viewBox: scene.viewBox,
      width: 640,
      height: 480,
    },
    playback: {
      isPlaying: config.isPlaying,
      speedMultiplier: config.speed,
      animationType: scene.animationType,
    },
    styleProfile: {
      preset: config.style,
      palette: tokens,
    },
    layers: [
      { id: 'background-simple', visible: config.backgroundMode !== 'hidden' },
      { id: 'background-detailed', visible: config.backgroundMode === 'detailed' },
      { id: 'primary-subject', visible: true },
      { id: 'motion-particles', visible: config.showParticles },
      { id: 'clinical-callouts', visible: config.showCallouts },
    ],
    clinicalNotes: scene.anatomicalNotes,
  };

  return JSON.stringify(spec, null, 2);
}
