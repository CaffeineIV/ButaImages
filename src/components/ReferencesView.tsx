import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  ExternalLink,
  FileCode2,
  FileJson,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { MedicalScene } from '../types/medicalSvg';
import {
  parseUploadedReferenceFile,
  type ParsedUploadedReference,
} from '../utils/referenceFileParser';
import { parseApiResponseJson } from '../utils/imageUploadOptimizer';
import { buildMedicalSceneFromTracedVector } from '../engine/mascotAnimator';
import {
  buildPlatformSearchUrl,
  EXTERNAL_REFERENCE_PLATFORMS,
  filterExternalPlatforms,
  GENERATION_STYLE_PRESETS,
  type ExternalPlatformCategory,
  type GenerationVisualStyleId,
} from '../data/externalReferences';

interface StorysetSearchItem {
  id: string;
  provider: string;
  title: string;
  style?: string;
  previewUrl: string;
  svgUrl: string;
  pageUrl?: string;
  tags: string[];
}

interface ReferencesViewProps {
  onImportScene: (scene: MedicalScene, openInStudio: boolean) => void;
}

type StagedReference = Exclude<ParsedUploadedReference, { kind: 'error' }>;

const STORYSET_STYLES = ['all', 'amico', 'bro', 'rafiki', 'pana', 'cuate'] as const;
const QUICK_QUERIES = ['doctor', 'fever', 'heart', 'bacteria', 'medicine', 'patient', 'vaccine', 'sick'];

const PLATFORM_CATEGORY_TABS: Array<{ id: 'all' | ExternalPlatformCategory; label: string }> = [
  { id: 'all', label: 'All Sites' },
  { id: 'characters', label: 'Characters & Motion' },
  { id: 'icons', label: 'UI Micro-Icons' },
  { id: 'scientific', label: 'Scientific Diagrams' },
];

export function ReferencesView({ onImportScene }: ReferencesViewProps) {
  // Reference Intake Workbench state (Step 2 -> Step 3)
  const [stagedRef, setStagedRef] = useState<StagedReference | null>(null);
  const [imageConversionMode, setImageConversionMode] = useState<'trace' | 'ai'>('trace');
  const [visualStyle, setVisualStyle] = useState<GenerationVisualStyleId>('lottie-25d');
  const [motionNotes, setMotionNotes] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isGeneratingRef, setIsGeneratingRef] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);
  const [intakeNotice, setIntakeNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // External Directory + Live Storyset Search state (Step 1)
  const [platformCategory, setPlatformCategory] = useState<'all' | ExternalPlatformCategory>('all');
  const [styleFilter, setStyleFilter] = useState<(typeof STORYSET_STYLES)[number]>('all');
  const [queryInput, setQueryInput] = useState('doctor');
  const [activeQuery, setActiveQuery] = useState('doctor');

  const [storysetItems, setStorysetItems] = useState<StorysetSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [storysetImportError, setStorysetImportError] = useState<string | null>(null);

  const visiblePlatforms = useMemo(
    () => filterExternalPlatforms(EXTERNAL_REFERENCE_PLATFORMS, platformCategory),
    [platformCategory],
  );

  const activeStylePreset = useMemo(
    () => GENERATION_STYLE_PRESETS.find((p) => p.id === visualStyle) ?? GENERATION_STYLE_PRESETS[0],
    [visualStyle],
  );

  const stageFile = useCallback(async (file: File) => {
    setIntakeError(null);
    setIntakeNotice(null);

    const parsed = await parseUploadedReferenceFile(file, {
      icdReference: 'Lottie JSON → Pure SVG + CSS',
      sourceInspiration: 'External Reference · Lottie JSON',
    });

    if (parsed.kind === 'error') {
      setIntakeError(parsed.message);
      return;
    }

    setStagedRef(parsed);
    if (parsed.kind === 'lottie-vector') {
      setIntakeNotice(
        `Pure vector Lottie detected (${parsed.trackCount} animated tracks). Ready for instant Studio compilation.`,
      );
    } else if (parsed.kind === 'lottie-raster') {
      setIntakeNotice(
        'Raster-embedded Lottie detected. Click "Generate Vector & Animate" to recreate it in pure editable SVG.',
      );
    } else if (parsed.kind === 'svg') {
      setIntakeNotice(
        'SVG ready. Click "Import, Rig & Open in Studio" to parse and animate its layers.',
      );
    } else {
      const sizeNote =
        parsed.originalBytes && parsed.optimizedBytes && parsed.optimizedBytes < parsed.originalBytes
          ? ` (optimized from ${(parsed.originalBytes / (1024 * 1024)).toFixed(1)} MB to ${Math.round(parsed.optimizedBytes / 1024)} KB)`
          : '';
      setIntakeNotice(
        `Reference image ready${sizeNote}. Use Exact Vector Trace for 1:1 silhouette fidelity, or switch to AI Recreation to restyle.`,
      );
    }
  }, []);

  // Support Ctrl/Cmd+V screenshot pasting right into the References page
  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            stageFile(file);
            return;
          }
        }
      }
    }
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [stageFile]);

  async function handleProcessStagedReference(openInStudio: boolean) {
    if (!stagedRef) {
      setIntakeError('Drop or select a reference file (.json, .svg, or image) first.');
      return;
    }

    setIntakeError(null);

    // Pure-vector Lottie compiles synchronously with zero server round-trip
    if (stagedRef.kind === 'lottie-vector') {
      onImportScene(stagedRef.compiledScene, openInStudio);
      setStagedRef(null);
      setMotionNotes('');
      setIntakeNotice(null);
      return;
    }

    // Instant algorithmic vector tracing for raster images (1:1 silhouette fidelity, zero LLM distortion)
    if (stagedRef.kind === 'image' && imageConversionMode === 'trace') {
      setIsGeneratingRef(true);
      try {
        const cleanName = stagedRef.name
          .replace(/\.(png|jpe?g|webp)$/i, '')
          .replace(/[_-]+/g, ' ')
          .trim();
        const { traceSingleImageUrl } = await import('../utils/canvasTracer');
        const traced = await traceSingleImageUrl(stagedRef.previewUrl, {
          colorCount: 4,
          smoothness: 0.85,
        });
        const scene = buildMedicalSceneFromTracedVector({
          id: `traced-img-${Date.now()}`,
          title: cleanName || 'Traced Vector',
          subtitle: `Exact Trace · ${traced.pathCount} paths`,
          svgMarkup: traced.svgMarkup,
          primaryHex: traced.layers.find((l) => l.isPrimaryBody)?.fill ?? '#363D52',
          sourceLabel: 'Algorithmic Vector Trace',
        });
        if (!scene) {
          setIntakeError('Could not trace vector contours from this image.');
          return;
        }
        onImportScene(scene, openInStudio);
        setStagedRef(null);
        setMotionNotes('');
        setIntakeNotice(null);
        return;
      } catch {
        setIntakeError('Could not trace the uploaded image.');
        return;
      } finally {
        setIsGeneratingRef(false);
      }
    }

    setIsGeneratingRef(true);
    try {
      const cleanName = stagedRef.name
        .replace(/\.(json|svg|png|jpe?g|webp)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();
      const notes = motionNotes.trim();

      let endpoint = '/api/generate-svg';
      let body: Record<string, unknown>;

      if (stagedRef.kind === 'svg') {
        endpoint = '/api/references/import-svg';
        body = {
          svgMarkup: stagedRef.svgMarkup,
          title: cleanName || 'Imported SVG',
          motionNotes: notes || undefined,
        };
      } else if (stagedRef.kind === 'lottie-raster') {
        endpoint = '/api/references/recreate-lottie';
        body = {
          lottieJson: stagedRef.lottieJson,
          title: cleanName || 'Recreated Lottie',
          motionNotes: notes || undefined,
          visualStyle,
        };
      } else {
        body = {
          prompt:
            notes ||
            `Recreate this reference image as a crisp, colorful, animated vector illustration in ${activeStylePreset.label} style with natural looping character and prop motion.`,
          domain: visualStyle === 'scientific-clean' ? 'Cellular / Pathogen' : 'Patient Scene',
          visualStyle,
          referenceImage: {
            data: stagedRef.data,
            mimeType: stagedRef.mimeType,
          },
        };
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await parseApiResponseJson<{ scene?: MedicalScene; error?: string }>(resp);
      if (!result.ok || !result.data?.scene) {
        setIntakeError(
          result.errorMessage || 'Could not convert reference into an animated vector.',
        );
        return;
      }

      onImportScene(result.data.scene, openInStudio);
      setStagedRef(null);
      setMotionNotes('');
      setIntakeNotice(null);
    } catch {
      setIntakeError('Network error while generating vector from reference.');
    } finally {
      setIsGeneratingRef(false);
    }
  }

  const runStorysetSearch = useCallback(async (q: string, style: string) => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const params = new URLSearchParams({
        q: q.trim() || 'doctor',
        provider: 'storyset',
        style,
        limit: '18',
      });
      const resp = await fetch(`/api/references/search?${params.toString()}`);
      const data = await resp.json();
      if (!resp.ok) {
        setSearchError(data.error || 'Could not reach Storyset search.');
        setStorysetItems([]);
        return;
      }
      setSearchError(typeof data.unavailableReason === 'string' ? data.unavailableReason : null);
      setStorysetItems(Array.isArray(data.items) ? data.items : []);
    } catch {
      setSearchError('Network error searching Storyset.');
      setStorysetItems([]);
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    runStorysetSearch(activeQuery, styleFilter);
  }, [activeQuery, styleFilter, runStorysetSearch]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setActiveQuery(queryInput.trim() || 'doctor');
  }

  async function handleSelectStorysetItem(item: StorysetSearchItem, openInStudio: boolean) {
    setBusyItemId(item.id);
    setStorysetImportError(null);
    try {
      const resp = await fetch('/api/references/import-storyset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          svgUrl: item.svgUrl,
          title: item.title,
          style: item.style,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.scene) {
        setStorysetImportError(data.error || 'Could not import Storyset vector.');
        return;
      }
      onImportScene(data.scene as MedicalScene, openInStudio);
    } catch {
      setStorysetImportError('Network error importing Storyset vector.');
    } finally {
      setBusyItemId(null);
    }
  }

  const primaryActionLabel = useMemo(() => {
    if (isGeneratingRef) return imageConversionMode === 'trace' ? 'Tracing Vector...' : 'Generating & Rigging...';
    if (!stagedRef) return 'Trace or Generate Vector';
    if (stagedRef.kind === 'lottie-vector') return 'Compile & Open in Studio';
    if (stagedRef.kind === 'svg') return 'Import, Rig & Open in Studio';
    if (stagedRef.kind === 'image' && imageConversionMode === 'trace') {
      return 'Exact Vector Trace & Open in Studio';
    }
    return 'Generate Vector & Animate';
  }, [isGeneratingRef, stagedRef, imageConversionMode]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-8">
      {/* STEP 1 -> 2 -> 3 WORKFLOW INTAKE WORKBENCH */}
      <section
        aria-label="Reference to animated vector intake"
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1 max-w-2xl">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Reference to Animated Vector
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Find a character, icon, or clinical figure on any reference site below, then drop its
              file or screenshot here to generate an animated pure-code SVG and edit it in Studio.
            </p>
          </div>

          <ol
            aria-label="Workflow steps"
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 shrink-0"
          >
            <li className="font-medium text-slate-700">01. Pick reference</li>
            <li aria-hidden="true">/</li>
            <li className="font-medium text-slate-700">02. Drop file or image</li>
            <li aria-hidden="true">/</li>
            <li className="font-medium text-slate-900">03. Generate &amp; edit in Studio</li>
          </ol>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left: Dropzone / File & Image Preview */}
          <div className="lg:col-span-6 flex flex-col">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json,.svg,image/svg+xml,image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) stageFile(file);
                e.target.value = '';
              }}
              aria-label="Upload reference file or image"
              className="sr-only"
            />

            {stagedRef ? (
              <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {stagedRef.kind === 'image' ||
                    stagedRef.kind === 'svg' ||
                    (stagedRef.kind === 'lottie-raster' && stagedRef.previewUrl) ? (
                      <img
                        src={stagedRef.previewUrl}
                        alt={stagedRef.name}
                        className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        <FileJson className="w-6 h-6 text-blue-600" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {stagedRef.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {stagedRef.kind === 'lottie-vector'
                          ? 'Vector Lottie JSON · Instant pure-code SVG + CSS compile'
                          : stagedRef.kind === 'lottie-raster'
                            ? 'Raster Lottie JSON · AI pure-vector recreation'
                            : stagedRef.kind === 'svg'
                              ? 'SVG Vector · 1:1 layer parse & auto-rig'
                              : 'Reference Image · AI vectorization & character rigging'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setStagedRef(null);
                      setIntakeNotice(null);
                      setIntakeError(null);
                    }}
                    aria-label="Remove staged reference"
                    className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/60 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {intakeNotice && (
                  <p className="text-xs text-slate-600 leading-relaxed pt-2 border-t border-slate-200/70">
                    {intakeNotice}
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) stageFile(file);
                }}
                className={`flex-1 min-h-[156px] rounded-xl border-2 border-dashed p-5 flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/50'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/70 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center gap-2 text-slate-500 mb-2">
                  <Upload className="w-4 h-4" />
                  <FileJson className="w-4 h-4" />
                  <FileCode2 className="w-4 h-4" />
                  <ImagePlus className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-slate-900">
                  Drop a Lottie .json, .svg, or reference image
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Click to browse or press Ctrl+V to paste a screenshot from LottieFiles, BioRender,
                  or IconScout
                </span>
              </button>
            )}
          </div>

          {/* Right: Style Target + Motion Notes + Generate Actions */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-3.5">
            <div className="space-y-3">
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1.5">
                  <span className="text-xs font-semibold text-slate-900">Image Conversion Mode</span>
                  <span className="text-[11px] text-slate-500">
                    For PNG, JPEG &amp; WebP uploads
                  </span>
                </div>
                <div
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
                  role="group"
                  aria-label="Image conversion mode"
                >
                  <button
                    type="button"
                    onClick={() => setImageConversionMode('trace')}
                    className={`px-2 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      imageConversionMode === 'trace'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Exact Vector Trace (Instant)
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageConversionMode('ai')}
                    className={`px-2 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      imageConversionMode === 'ai'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    AI Vector Recreation
                  </button>
                </div>
              </div>

              {imageConversionMode === 'ai' && (
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-1 mb-1.5">
                    <span className="text-xs font-semibold text-slate-900">Target Vector Style</span>
                    <span className="text-[11px] text-slate-500">
                      For AI redraw &amp; raster Lotties
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
                    role="group"
                    aria-label="Target vector style"
                  >
                    {GENERATION_STYLE_PRESETS.map((preset) => {
                      const active = visualStyle === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setVisualStyle(preset.id)}
                          className={`px-2 py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                    {activeStylePreset.description}
                  </p>
                </div>
              )}

              <div>
                <label
                  htmlFor="reference-motion-notes"
                  className="block text-xs font-semibold text-slate-900 mb-1"
                >
                  Animation &amp; character notes (optional)
                </label>
                <input
                  id="reference-motion-notes"
                  type="text"
                  value={motionNotes}
                  onChange={(e) => setMotionNotes(e.target.value)}
                  placeholder="e.g. gentle breathing, blinking eyes, friendly wave, floating heart icon..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {intakeError && (
              <div
                role="alert"
                className="px-3 py-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
              >
                {intakeError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isGeneratingRef}
                onClick={() => handleProcessStagedReference(true)}
                className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {isGeneratingRef ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {primaryActionLabel}
              </button>

              {stagedRef && (
                <button
                  type="button"
                  disabled={isGeneratingRef}
                  onClick={() => handleProcessStagedReference(false)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save to Gallery
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* EXTERNAL REFERENCE WEBSITES DIRECTORY (8 CURATED PLATFORMS) */}
      <section aria-label="External reference websites directory" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-bold text-slate-900">
              Reference Websites ({visiblePlatforms.length})
            </h2>
            <p className="text-xs text-slate-500">
              Browse characters, Lottie loops, UI micro-icons, and scientific diagrams — search
              updates both external links and live Storyset results below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
              role="tablist"
              aria-label="Filter reference websites by category"
            >
              {PLATFORM_CATEGORY_TABS.map((tab) => {
                const active = platformCategory === tab.id;
                const count =
                  tab.id === 'all'
                    ? EXTERNAL_REFERENCE_PLATFORMS.length
                    : EXTERNAL_REFERENCE_PLATFORMS.filter((p) => p.category === tab.id).length;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPlatformCategory(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                    <span className="font-mono tabular-nums text-slate-400 ml-1">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Shared Keyword Search Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 max-w-md">
            <label className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search keyword across sites (e.g. doctor, heart, bacteria)..."
                aria-label="Search external reference websites"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </label>
            <button
              type="submit"
              disabled={isSearching}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSearching ? 'Searching...' : 'Search'}
            </button>
          </form>

          <div className="flex items-center gap-1.5 flex-wrap">
            {QUICK_QUERIES.map((kw) => {
              const active = activeQuery.toLowerCase() === kw;
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    setQueryInput(kw);
                    setActiveQuery(kw);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors capitalize cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {kw}
                </button>
              );
            })}
          </div>
        </div>

        {/* 8-Site Directory Grid */}
        <div
          data-testid="external-platforms-grid"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          {visiblePlatforms.map((platform) => {
            const targetUrl = buildPlatformSearchUrl(platform, activeQuery);
            return (
              <article
                key={platform.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3.5 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{platform.name}</h3>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {platform.categoryLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {platform.bestFor}
                    </p>
                  </div>

                  <dl className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px]">
                    <div>
                      <dt className="inline font-semibold text-slate-700">Formats: </dt>
                      <dd className="inline text-slate-500">{platform.formats}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-slate-700">Access: </dt>
                      <dd className="inline text-slate-500">{platform.pricingSummary}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-slate-700">Flow: </dt>
                      <dd className="inline text-slate-500">{platform.intakeTip}</dd>
                    </div>
                  </dl>
                </div>

                <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100">
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>
                      {platform.id === 'lottiefiles' ||
                      platform.id === 'storyset' ||
                      platform.id === 'iconscout' ||
                      platform.id === 'creattie'
                        ? `Browse “${activeQuery}”`
                        : `Open ${platform.name}`}
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>

                  {platform.hasLiveInlineSearch && (
                    <a
                      href="#live-storyset-search"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>Live</span>
                      <ArrowDown className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* LIVE INLINE STORYSET SEARCH */}
      <section
        id="live-storyset-search"
        aria-label="Storyset live reference search"
        className="space-y-3.5 pt-2 border-t border-slate-200"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-bold text-slate-900">
              Live Storyset Search · &ldquo;{activeQuery}&rdquo;
              {storysetItems.length > 0 ? (
                <span className="font-mono tabular-nums text-slate-400 ml-1.5">
                  {storysetItems.length}
                </span>
              ) : null}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] text-slate-500 hidden sm:inline">
              1-click fetch, auto-rig &amp; open in Studio
            </span>
            <div
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Storyset style filter"
            >
              {STORYSET_STYLES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStyleFilter(st)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md capitalize transition-colors cursor-pointer ${
                    styleFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {storysetImportError && (
          <div
            role="alert"
            className="px-3 py-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
          >
            {storysetImportError}
          </div>
        )}

        {searchError && (
          <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
            {searchError}
          </div>
        )}

        {isSearching ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 animate-pulse"
              >
                <div className="aspect-square bg-slate-100 rounded-lg" />
                <div className="h-3 bg-slate-100 rounded w-3/4" />
                <div className="h-7 bg-slate-100 rounded-lg" />
              </div>
            ))}
          </div>
        ) : storysetItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No Storyset vectors matched &ldquo;{activeQuery}&rdquo;
            {styleFilter !== 'all' ? ` in ${styleFilter} style` : ''}. Try another keyword or switch
            style to All.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
            {storysetItems.map((item) => {
              const isBusy = busyItemId === item.id;
              return (
                <article
                  key={item.id}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
                >
                  <div className="relative aspect-square bg-slate-50 p-3 flex items-center justify-center overflow-hidden">
                    <img
                      src={item.previewUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                    {item.pageUrl && (
                      <a
                        href={item.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open on Storyset"
                        aria-label={`Open ${item.title} on Storyset`}
                        className="absolute top-2 right-2 p-1 rounded-md bg-white/90 text-slate-500 hover:text-slate-900 border border-slate-200 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="p-2.5 flex flex-col gap-2 flex-1 justify-between border-t border-slate-100">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-slate-900 truncate">
                        {item.title}
                      </h3>
                      <p className="text-[10px] font-mono text-slate-500 capitalize">
                        storyset · {item.style}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={Boolean(busyItemId)}
                        onClick={() => handleSelectStorysetItem(item, true)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Importing...
                          </>
                        ) : (
                          <>
                            <ArrowUpRight className="w-3 h-3" />
                            Animate
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyItemId)}
                        onClick={() => handleSelectStorysetItem(item, false)}
                        title="Import & add to Gallery"
                        aria-label={`Add ${item.title} to Gallery`}
                        className="px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
