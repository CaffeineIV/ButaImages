import type { AnimSpec, Rig, SceneNode } from '../src/engine/types';

export interface ReferenceSearchItem {
  id: string;
  provider: string;
  title: string;
  style?: string;
  previewUrl: string;
  svgUrl: string;
  pageUrl?: string;
  tags: string[];
}

export interface ReferenceProviderDescriptor {
  id: string;
  label: string;
  homepage: string;
  styles: string[];
}

export interface ReferenceProvider {
  descriptor: ReferenceProviderDescriptor;
  search(query: string, options?: { style?: string; limit?: number }): Promise<ReferenceSearchItem[]>;
}

const ALLOWED_FETCH_HOSTS = new Set(['storyset.com', 'stories.freepiklabs.com']);
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 4_500;
const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export function validateAllowedReferenceUrl(
  rawUrl: string,
  allowedHosts: ReadonlySet<string> = ALLOWED_FETCH_HOSTS,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid reference URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS reference URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Reference URL credentials are not allowed.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!allowedHosts.has(host)) {
    throw new Error(`Reference host "${host}" is not in the allowlist.`);
  }
  return parsed;
}

export function sanitizeExternalSvg(rawSvg: string): string {
  return rawSvg
    .replace(
      /<(script|foreignObject|iframe|object|embed|audio|video)\b[\s\S]*?<\/\1>/gi,
      '',
    )
    .replace(/<(script|foreignObject|iframe|object|embed|audio|video)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*["']\s*(?:javascript:|data:text\/html)[^"']*["']/gi, '');
}

async function safeFetchText(
  rawUrl: string,
  allowedHosts: ReadonlySet<string>,
): Promise<string> {
  const url = validateAllowedReferenceUrl(rawUrl, allowedHosts);
  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,image/svg+xml,application/xhtml+xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  // Follow at most 1 safe redirect to an allowlisted HTTPS host
  if (response.status >= 300 && response.status < 400) {
    const loc = response.headers.get('location');
    if (!loc) throw new Error(`Unexpected redirect (${response.status}).`);
    const nextUrl = new URL(loc, url);
    validateAllowedReferenceUrl(nextUrl.toString(), allowedHosts);
    const second = await fetch(nextUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,image/svg+xml,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
    });
    if (!second.ok) {
      throw new Error(`Reference server returned HTTP ${second.status}.`);
    }
    return readBoundedText(second);
  }

  if (!response.ok) {
    throw new Error(`Reference server returned HTTP ${response.status}.`);
  }
  return readBoundedText(response);
}

async function readBoundedText(response: Response): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_RESPONSE_BYTES) {
    throw new Error('Reference file exceeds maximum allowed size (5 MB).');
  }
  const buf = Buffer.from(await response.arrayBuffer());
  if (buf.byteLength > MAX_RESPONSE_BYTES) {
    throw new Error('Reference file exceeds maximum allowed size (5 MB).');
  }
  return buf.toString('utf8');
}

function unescapeNuxtUrl(s: string): string {
  return s.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
}

function humanizeSlug(slug: string): string {
  const base = slug.split('/')[0] ?? slug;
  return base
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function parseStorysetSearchHtml(html: string): ReferenceSearchItem[] {
  const items: ReferenceSearchItem[] = [];
  const seen = new Set<string>();
  const regex =
    /id:(\d+),src:"(https:\\u002F\\u002Fstories\.freepiklabs\.com[^"]+\.svg)",preview:"([^"]+)",preview_no_bg:"([^"]+)",url:"([^"]+)",slug:"([^"]+)"/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const [, idNum, rawSrc, rawPreview, rawPreviewNoBg, rawUrl, rawSlug] = match;
    const svgUrl = unescapeNuxtUrl(rawSrc);
    const previewUrl = unescapeNuxtUrl(rawPreviewNoBg || rawPreview);
    const pageUrl = unescapeNuxtUrl(rawUrl);
    const slug = unescapeNuxtUrl(rawSlug);

    if (seen.has(svgUrl)) continue;
    seen.add(svgUrl);

    try {
      validateAllowedReferenceUrl(svgUrl, new Set(['stories.freepiklabs.com']));
      validateAllowedReferenceUrl(previewUrl, new Set(['stories.freepiklabs.com']));
    } catch {
      continue;
    }

    const parts = slug.split('/');
    const style = parts[1] ? parts[1].toLowerCase() : 'amico';
    const title = humanizeSlug(parts[0] || slug);
    items.push({
      id: `storyset-${idNum}`,
      provider: 'storyset',
      title,
      style,
      previewUrl,
      svgUrl,
      pageUrl,
      tags: [style, ...title.toLowerCase().split(/\s+/).filter(Boolean)],
    });
  }
  return items;
}

interface CacheEntry {
  items: ReferenceSearchItem[];
  expiresAt: number;
}

const searchCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 60;

function getCached(key: string): ReferenceSearchItem[] | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return entry.items;
}

function setCached(key: string, items: ReferenceSearchItem[]): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest) searchCache.delete(oldest);
  }
  searchCache.set(key, { items, expiresAt: Date.now() + CACHE_TTL_MS });
}

const storysetProvider: ReferenceProvider = {
  descriptor: {
    id: 'storyset',
    label: 'Storyset',
    homepage: 'https://storyset.com',
    styles: ['amico', 'bro', 'rafiki', 'pana', 'cuate'],
  },
  async search(query, options) {
    const cleaned = query
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .slice(0, 60);
    const style = options?.style && options.style !== 'all' ? options.style.toLowerCase() : 'all';
    const limit = Math.max(1, Math.min(48, options?.limit ?? 24));

    const cacheKey = `storyset:${cleaned || 'fever'}`;
    let rawItems = getCached(cacheKey);
    if (!rawItems) {
      const targetUrl = cleaned
        ? `https://storyset.com/search?q=${encodeURIComponent(cleaned)}`
        : 'https://storyset.com/fever';
      const html = await safeFetchText(targetUrl, new Set(['storyset.com']));
      rawItems = parseStorysetSearchHtml(html);

      // If multi-word search yielded few hits, try the first keyword slug (e.g. storyset.com/fever)
      if (rawItems.length === 0 && cleaned) {
        const firstWord = cleaned.split(/\s+/)[0];
        if (firstWord && /^[a-z0-9-]+$/.test(firstWord)) {
          try {
            const slugHtml = await safeFetchText(
              `https://storyset.com/${encodeURIComponent(firstWord)}`,
              new Set(['storyset.com']),
            );
            rawItems = parseStorysetSearchHtml(slugHtml);
          } catch {
            // Keep empty list
          }
        }
      }
      setCached(cacheKey, rawItems);
    }

    const filtered =
      style === 'all' ? rawItems : rawItems.filter((item) => item.style === style);
    return filtered.slice(0, limit);
  },
};

/**
 * Pluggable Reference Provider Registry.
 * Add new external vector sites (e.g. BioIcons, OpenMoji, Creattie) here
 * without changing search routes or gallery loading.
 */
export const REFERENCE_PROVIDERS: ReferenceProvider[] = [storysetProvider];

export function getReferenceProvider(id: string): ReferenceProvider | undefined {
  return REFERENCE_PROVIDERS.find((p) => p.descriptor.id === id);
}

export async function fetchAllowlistedStorysetSvg(svgUrl: string): Promise<string> {
  const raw = await safeFetchText(svgUrl, new Set(['stories.freepiklabs.com']));
  const sanitized = sanitizeExternalSvg(raw);
  if (!sanitized.includes('<svg')) {
    throw new Error('Fetched resource is not a valid SVG document.');
  }
  return sanitized;
}

/**
 * Detect dominant saturated hex fill in a SceneNode tree for live palette recoloring.
 */
export function detectDominantAccentHex(root: SceneNode): string {
  const counts = new Map<string, number>();
  const walk = (n: SceneNode) => {
    const candidates = [n.a?.fill, n.s?.fill];
    for (const val of candidates) {
      if (!val || !/^#[0-9a-f]{6}$/i.test(val)) continue;
      const hex = val.toUpperCase();
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 40 || min > 220 || max - min < 42) continue;
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    n.c?.forEach(walk);
  };
  walk(root);

  let best = '#BA68C8';
  let bestCount = 0;
  for (const [hex, count] of counts.entries()) {
    if (count > bestCount) {
      bestCount = count;
      best = hex;
    }
  }
  return best;
}

/**
 * Deterministic fallback rig builder for imported Storyset / raw SVGs.
 * Inspects top-level & second-level semantic <g> layers (e.g. freepik--Character--inject-1,
 * freepik--Plant, freepik--speech-bubble, freepik--Device, etc.) and assigns natural,
 * restrained motion presets so imported SVGs animate immediately even without AI calls.
 */
export function buildHeuristicRigForScene(
  scene: SceneNode,
  title: string,
  description?: string,
): Rig {
  const baseAccentColor = detectDominantAccentHex(scene);
  const parts: Record<string, string | string[]> = {};
  const animations: AnimSpec[] = [];

  const candidates: Array<{ node: SceneNode; depth: number }> = [];
  const collect = (n: SceneNode, depth: number) => {
    if (depth >= 1 && depth <= 2 && n.t === 'g' && n.p) {
      candidates.push({ node: n, depth });
    }
    if (depth < 2 && n.c) {
      for (const child of n.c) collect(child, depth + 1);
    }
  };
  collect(scene, 0);

  // Prefer depth-1 semantic layers (Storyset's freepik--* layer structure), or depth-2 if only 1 wrapper exists
  const topGroups = (scene.c ?? []).filter((c) => c.t === 'g' && c.p);
  const layerList =
    topGroups.length >= 2
      ? topGroups
      : candidates.filter((c) => c.depth === 2).map((c) => c.node);

  const usedTargets = new Set<string>();
  let idx = 0;

  for (const layer of layerList) {
    const rawName = layer.p.toLowerCase();
    // Skip static floor/background layers
    if (
      /background|bg-simple|bg-detailed|floor|shadow|wall|ground|frame/.test(rawName) &&
      !/character|plant|bubble|icon|virus|cloud|device/.test(rawName)
    ) {
      continue;
    }

    const partKey = `layer_${idx++}_${layer.p.split('/').pop()?.replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'part'}`;
    if (usedTargets.has(layer.p)) continue;
    usedTargets.add(layer.p);

    if (/character|person|doctor|patient|woman|man|boy|girl|nurse|human|body/.test(rawName)) {
      parts[partKey] = layer.p;
      animations.push({
        target: partKey,
        preset: 'breathe',
        amp: 0.012,
        y: -1.4,
        dur: 3.4,
        origin: 'bottom',
      });
    } else if (/plant|leaf|leaves|foliage|tree|flower|hair|curtain/.test(rawName)) {
      parts[partKey] = layer.p;
      animations.push({
        target: partKey,
        preset: 'sway',
        amp: 2.2,
        dur: 4.8,
        origin: 'bottom',
      });
    } else if (/bubble|speech|cloud|virus|microbe|bacteria|icon|star|sparkle|heart|steam|smoke|symbol/.test(rawName)) {
      parts[partKey] = layer.p;
      animations.push({
        target: partKey,
        preset: 'float',
        amp: 4.5,
        dur: 3.6 + (idx % 3) * 0.5,
        delay: (idx % 4) * 0.25,
      });
    } else if (/screen|device|monitor|chart|card|window|clock|thermometer|pill|medicine|bottle|syringe/.test(rawName)) {
      parts[partKey] = layer.p;
      animations.push({
        target: partKey,
        preset: 'float',
        amp: 2.0,
        dur: 4.2,
        delay: (idx % 3) * 0.3,
      });
    } else if (animations.length < 6) {
      parts[partKey] = layer.p;
      animations.push({
        target: partKey,
        preset: idx % 2 === 0 ? 'float' : 'breathe',
        amp: idx % 2 === 0 ? 2.2 : 0.01,
        dur: 4.0 + (idx % 3) * 0.6,
        origin: 'center',
      });
    }
  }

  // Fallback if SVG had flat ungrouped shapes
  if (animations.length === 0 && scene.c && scene.c.length > 0) {
    const fallbackNodes = scene.c
      .filter((c) => c.t !== 'defs' && c.t !== 'style' && c.p)
      .slice(0, 4);
    fallbackNodes.forEach((node, i) => {
      const k = `part_${i}`;
      parts[k] = node.p;
      animations.push({
        target: k,
        preset: i === 0 ? 'breathe' : 'float',
        amp: i === 0 ? 0.012 : 2.5,
        dur: 3.6 + i * 0.4,
        origin: 'center',
      });
    });
  }

  return {
    title,
    description: description || 'Auto-rigged Storyset / SVG illustration with pure-CSS motion.',
    baseAccentColor,
    intensityMode: 'motion',
    parts,
    animations,
  };
}
