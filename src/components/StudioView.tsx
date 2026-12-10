import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { PlayMode } from '../engine/types';
import type {
  BackgroundMode,
  MedicalScene,
  StudioConfig,
  VectorStyleId,
} from '../types/medicalSvg';
import {
  compileStandaloneSvg,
  generateLottieStyleSpec,
  generateReactComponentCode,
  VECTOR_STYLES,
} from '../utils/svgEngine';
import { AI_PROMPT_SUGGESTIONS } from '../data/scenes';
import {
  GENERATION_STYLE_PRESETS,
  type GenerationVisualStyleId,
} from '../data/externalReferences';
import type { LottieDocument } from '../engine/compileLottieToRig';
import { parseUploadedReferenceFile } from '../utils/referenceFileParser';
import { parseApiResponseJson } from '../utils/imageUploadOptimizer';
import { AccentPalettePicker } from './AccentPalettePicker';
import { StyleMemoryPanel } from './StyleMemoryPanel';
import { SvgStage } from './SvgStage';

interface StudioViewProps {
  scenes: MedicalScene[];
  activeScene: MedicalScene;
  config: StudioConfig;
  rightTab: 'ai' | 'code';
  onRightTabChange: (tab: 'ai' | 'code') => void;
  onConfigChange: (patch: Partial<StudioConfig>) => void;
  onSelectScene: (sceneId: string) => void;
  onDeleteAiScene: (sceneId: string) => void;
  onBackToGallery: () => void;
  onSceneGenerated: (scene: MedicalScene) => void;
  onDownloadFile: (filename: string, content: string, mimeType: string) => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];
const ZOOM_OPTIONS = [75, 100, 125];
const DOMAIN_OPTIONS = [
  'Patient Scene',
  'Genetic / Diagnostic',
  'Cellular / Pathogen',
  'Clinical Procedure',
] as const;

export function StudioView({
  scenes,
  activeScene,
  config,
  rightTab,
  onRightTabChange,
  onConfigChange,
  onSelectScene,
  onDeleteAiScene,
  onBackToGallery,
  onSceneGenerated,
  onDownloadFile,
}: StudioViewProps) {
  const [codeFormat, setCodeFormat] = useState<'animated-svg' | 'static-svg' | 'react' | 'json'>(
    'animated-svg',
  );
  const [zoom, setZoom] = useState<number>(100);
  const [copiedCode, setCopiedCode] = useState(false);
  const [runKey, setRunKey] = useState(0);

  // AI Generator state
  const [prompt, setPrompt] = useState('');
  const [domain, setDomain] = useState<(typeof DOMAIN_OPTIONS)[number]>('Genetic / Diagnostic');
  const [visualStyle, setVisualStyle] = useState<GenerationVisualStyleId>('amico-bacterium');
  const [memoryRefreshKey, setMemoryRefreshKey] = useState(0);
  const [generationMode, setGenerationMode] = useState<'new' | 'refine'>('new');
  const [referenceImage, setReferenceImage] = useState<{
    name: string;
    mimeType: string;
    data: string;
    previewUrl: string;
  } | null>(null);
  const [uploadedVectorFile, setUploadedVectorFile] = useState<
    | { kind: 'svg'; name: string; svgMarkup: string }
    | { kind: 'lottie'; name: string; lottieJson: LottieDocument; isRasterOnly: boolean }
    | null
  >(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const rig = activeScene.rigged?.rig;
  const isFeverRig = rig?.intensityMode === 'fever';
  const tempC = (37 + config.intensity * 4).toFixed(1);
  const feverLabel =
    config.intensity < 0.25
      ? 'mild'
      : config.intensity < 0.6
        ? 'moderate'
        : config.intensity < 0.85
          ? 'high'
          : 'severe';

  const exportedCode = useMemo(() => {
    if (rightTab !== 'code') return '';
    if (codeFormat === 'animated-svg') {
      return compileStandaloneSvg(activeScene, config, { staticExport: false });
    }
    if (codeFormat === 'static-svg') {
      return compileStandaloneSvg(activeScene, config, { staticExport: true });
    }
    if (codeFormat === 'react') {
      return generateReactComponentCode(activeScene, config);
    }
    return generateLottieStyleSpec(activeScene, config);
  }, [activeScene, config, codeFormat, rightTab]);

  function handleSetPlayMode(nextMode: PlayMode) {
    onConfigChange({
      playMode: nextMode,
      isPlaying: nextMode === 'play',
    });
  }

  function handleReplay() {
    handleSetPlayMode('play');
    setRunKey((k) => k + 1);
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(exportedCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  }

  function handleDownloadCurrentFormat() {
    const slug = activeScene.id.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    if (codeFormat === 'animated-svg') {
      onDownloadFile(`${slug}-animated.svg`, exportedCode, 'image/svg+xml;charset=utf-8');
    } else if (codeFormat === 'static-svg') {
      onDownloadFile(`${slug}-static.svg`, exportedCode, 'image/svg+xml;charset=utf-8');
    } else if (codeFormat === 'react') {
      onDownloadFile(`${slug}.tsx`, exportedCode, 'text/plain;charset=utf-8');
    } else {
      onDownloadFile(`${slug}-spec.json`, exportedCode, 'application/json;charset=utf-8');
    }
  }

  async function handleReferenceFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const parsed = await parseUploadedReferenceFile(file, {
      sourceInspiration: 'Lottie JSON → Pure SVG + CSS',
      icdReference: 'Pure-Code Vector Compilation',
    });

    if (parsed.kind === 'error') {
      setFormError(parsed.message);
      return;
    }

    if (parsed.kind === 'lottie-vector') {
      onSceneGenerated(parsed.compiledScene);
      setStatusNotice(`Compiled "${parsed.compiledScene.title}" directly into pure SVG + CSS.`);
      setReferenceImage(null);
      setUploadedVectorFile(null);
      setFormError(null);
      return;
    }

    if (parsed.kind === 'lottie-raster') {
      setReferenceImage(null);
      setUploadedVectorFile({
        kind: 'lottie',
        name: parsed.name,
        lottieJson: parsed.lottieJson,
        isRasterOnly: true,
      });
      setStatusNotice(
        'Raster-embedded Lottie detected. Click "Recreate in Pure Code" to vectorize & animate it.',
      );
      setFormError(null);
      return;
    }

    if (parsed.kind === 'svg') {
      setReferenceImage(null);
      setUploadedVectorFile({ kind: 'svg', name: parsed.name, svgMarkup: parsed.svgMarkup });
      setFormError(null);
      setStatusNotice(null);
      return;
    }

    setUploadedVectorFile(null);
    setReferenceImage({
      name: parsed.name,
      mimeType: parsed.mimeType,
      data: parsed.data,
      previewUrl: parsed.previewUrl,
    });
    setFormError(null);
  }

  async function handleGenerateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!referenceImage && !uploadedVectorFile && trimmed.length < 6) {
      setFormError('Describe the scene in at least 6 characters or upload a Lottie, SVG, or image.');
      return;
    }

    setFormError(null);
    setStatusNotice(null);
    setIsGenerating(true);

    try {
      let endpoint = '/api/generate-svg';
      let requestBody: Record<string, unknown>;

      if (uploadedVectorFile?.kind === 'svg') {
        endpoint = '/api/references/import-svg';
        requestBody = {
          svgMarkup: uploadedVectorFile.svgMarkup,
          title: uploadedVectorFile.name.replace(/\.svg$/i, '').replace(/[_-]+/g, ' ').trim(),
          motionNotes: trimmed || undefined,
        };
      } else if (uploadedVectorFile?.kind === 'lottie') {
        endpoint = '/api/references/recreate-lottie';
        requestBody = {
          lottieJson: uploadedVectorFile.lottieJson,
          title: uploadedVectorFile.name.replace(/\.json$/i, '').replace(/[_-]+/g, ' ').trim(),
          motionNotes: trimmed || undefined,
        };
      } else {
        requestBody = {
          prompt:
            trimmed ||
            'Replicate this reference illustration 1:1 as clean static Frame-0 vector art and animate its anatomical and environmental parts naturally.',
          domain,
          visualStyle,
          style: config.style,
          referenceImage: referenceImage
            ? { data: referenceImage.data, mimeType: referenceImage.mimeType }
            : undefined,
          refineContext:
            generationMode === 'refine'
              ? {
                  title: activeScene.title,
                  clinicalSummary: activeScene.clinicalSummary,
                }
              : undefined,
        };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      const result = await parseApiResponseJson<{
        scene?: MedicalScene;
        audit?: { score?: number };
        repaired?: boolean;
        error?: string;
      }>(response);
      if (!result.ok || !result.data) {
        setFormError(result.errorMessage || 'Could not generate illustration.');
        return;
      }

      const payload = result.data;
      if (payload.scene) {
        onSceneGenerated(payload.scene);
        const auditNote =
          typeof payload.audit?.score === 'number'
            ? ` · craft ${payload.audit.score}/100${payload.repaired ? ' (auto-polished)' : ''}`
            : '';
        setStatusNotice(`Saved "${payload.scene.title}"${auditNote}.`);
        setPrompt('');
        setReferenceImage(null);
        setUploadedVectorFile(null);
        setMemoryRefreshKey((k) => k + 1);
      }
    } catch {
      setFormError('Network error reaching the SVG generator.');
    } finally {
      setIsGenerating(false);
    }
  }

  const vbParts = activeScene.viewBox.trim().split(/\s+/).map(Number);
  const vbW = vbParts.length === 4 && vbParts[2] > 0 ? vbParts[2] : 500;
  const vbH = vbParts.length === 4 && vbParts[3] > 0 ? vbParts[3] : 500;
  const stageMaxWidth = vbW / vbH < 0.95 ? 460 : vbW / vbH <= 1.05 ? 520 : 640;

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
      {/* Compact Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToGallery}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Gallery
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 truncate">{activeScene.title}</h1>
            <p className="text-[11px] text-slate-500 font-mono truncate">
              {activeScene.icdReference} · {activeScene.sourceInspiration}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onDownloadFile(
                `${activeScene.id}-animated.svg`,
                compileStandaloneSvg(activeScene, config, { staticExport: false }),
                'image/svg+xml;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Animated SVG
          </button>
          <button
            type="button"
            onClick={() =>
              onDownloadFile(
                `${activeScene.id}-static.svg`,
                compileStandaloneSvg(activeScene, config, { staticExport: true }),
                'image/svg+xml;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Static SVG
          </button>
        </div>
      </div>

      {/* 3-Column Workbench */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)] xl:grid-cols-[276px_minmax(0,1fr)_348px] gap-5 items-start">
        {/* LEFT CONTROL RAIL */}
        <aside
          aria-label="Scene and rig controls"
          className="order-2 lg:order-1 bg-white border border-slate-200 rounded-xl p-4 space-y-5"
        >
          {/* Scene Switcher */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="scene-select" className="text-xs font-semibold text-slate-900">
                Scene
              </label>
              {activeScene.isAiGenerated && (
                <button
                  type="button"
                  onClick={() => onDeleteAiScene(activeScene.id)}
                  aria-label={`Delete ${activeScene.title}`}
                  className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              )}
            </div>
            <select
              id="scene-select"
              value={activeScene.id}
              onChange={(e) => onSelectScene(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
            >
              {scenes.map((scene) => (
                <option key={scene.id} value={scene.id}>
                  {scene.title}
                </option>
              ))}
            </select>
          </div>

          {/* Rigged Motion & Face Cam Controls */}
          {rig && (
            <>
              <hr className="border-slate-100" />
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">Rig Transport</span>
                  <button
                    type="button"
                    onClick={handleReplay}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Replay
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['frozen', 'Original'],
                      ['play', 'Animate'],
                      ['pause', 'Pause'],
                    ] as const
                  ).map(([modeId, label]) => {
                    const active = config.playMode === modeId;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        onClick={() => handleSetPlayMode(modeId)}
                        className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Fever / Motion Intensity Slider */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <label htmlFor="rig-intensity" className="font-medium text-slate-700">
                      {isFeverRig ? 'Fever' : 'Intensity'}
                    </label>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {isFeverRig
                        ? `${tempC}°C · ${feverLabel}`
                        : `${Math.round(config.intensity * 100)}%`}
                    </span>
                  </div>
                  <input
                    id="rig-intensity"
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={config.intensity}
                    onChange={(e) => onConfigChange({ intensity: parseFloat(e.target.value) })}
                    className="w-full accent-slate-900 cursor-pointer"
                  />
                </div>

                <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                  <span>Show rig boxes</span>
                  <input
                    type="checkbox"
                    checked={config.showRig}
                    onChange={(e) => onConfigChange({ showRig: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>

                {/* Synchronized Face Cam */}
                {rig.faceViewBox && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Face Cam
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {Object.keys(rig.parts).length} parts
                      </span>
                    </div>
                    <div
                      data-testid="studio-face-cam"
                      className="rounded-lg border border-slate-200 bg-[#FAF9FC] overflow-hidden aspect-square w-full max-w-[180px] mx-auto"
                    >
                      <SvgStage
                        scene={activeScene}
                        config={config}
                        viewBoxOverride={rig.faceViewBox}
                        runKey={runKey}
                        className="w-full h-full"
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <hr className="border-slate-100" />

          {/* Accent Color */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-900">Accent</p>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {config.primaryColor ? config.primaryColor.toUpperCase() : 'Original'}
              </span>
            </div>
            <AccentPalettePicker
              value={config.primaryColor}
              onChange={(primaryColor) => onConfigChange({ primaryColor })}
              originalLabel="Orig"
              fallbackHex={rig?.baseAccentColor ?? '#BA68C8'}
              customInputLabel="Custom studio accent color"
              wrap
            />
          </div>

          <hr className="border-slate-100" />

          {/* Vector Style */}
          <div>
            <p className="text-xs font-semibold text-slate-900 mb-2">Style</p>
            <div className="grid grid-cols-2 gap-1.5">
              {VECTOR_STYLES.map((styleOpt) => {
                const selected = config.style === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => onConfigChange({ style: styleOpt.id as VectorStyleId })}
                    className={`px-2.5 py-1.5 text-left rounded-lg border text-xs transition-colors cursor-pointer truncate ${
                      selected
                        ? 'bg-slate-900 border-slate-900 text-white font-medium'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {styleOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background & Layers */}
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 mb-1.5">Background</p>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['hidden', 'simple', 'detailed'] as BackgroundMode[]).map((mode) => {
                  const active = config.backgroundMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onConfigChange({ backgroundMode: mode })}
                      className={`py-1 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              {!rig && (
                <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                  <span>Callouts</span>
                  <input
                    type="checkbox"
                    checked={config.showCallouts}
                    onChange={(e) => onConfigChange({ showCallouts: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>
              )}
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>{rig ? 'Animated extras' : 'Particles'}</span>
                <input
                  type="checkbox"
                  checked={config.showParticles}
                  onChange={(e) => onConfigChange({ showParticles: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                <span>Grid</span>
                <input
                  type="checkbox"
                  checked={config.showGrid}
                  onChange={(e) => onConfigChange({ showGrid: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Speed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-900">Speed</p>
              {!rig && (
                <button
                  type="button"
                  onClick={() => handleSetPlayMode(config.isPlaying ? 'pause' : 'play')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  {config.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {config.isPlaying ? 'Pause' : 'Play'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {SPEED_OPTIONS.map((spd) => {
                const active = config.speed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onConfigChange({ speed: spd })}
                    className={`py-1 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* CENTER STAGE */}
        <section className="order-1 lg:order-2 space-y-5 min-w-0">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Artboard Toolbar */}
            <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-500 font-mono tabular-nums">
                <span>
                  {vbW} × {vbH}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {config.playMode === 'frozen'
                    ? 'Original frame'
                    : config.isPlaying
                      ? `${config.speed}x`
                      : 'Paused'}
                </span>
                {rig && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{rig.animations.length} tracks</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {ZOOM_OPTIONS.map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoom(z)}
                    className={`px-2 py-0.5 text-xs font-mono tabular-nums rounded transition-colors cursor-pointer ${
                      zoom === z
                        ? 'bg-white text-slate-900 font-medium shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {z}%
                  </button>
                ))}
              </div>
            </div>

            {/* Canvas Viewport */}
            <div
              className={`relative flex items-center justify-center p-4 sm:p-6 overflow-auto min-h-[380px] sm:min-h-[480px] ${
                config.showGrid ? 'mv-stage-grid bg-slate-50/70' : 'bg-white'
              }`}
            >
              <div
                className="w-full transition-transform duration-200 origin-center"
                style={{ maxWidth: `${stageMaxWidth}px`, transform: `scale(${zoom / 100})` }}
              >
                <SvgStage
                  scene={activeScene}
                  config={config}
                  runKey={runKey}
                  className="w-full"
                  testId="studio-main-stage"
                />
              </div>
            </div>
          </div>

          {/* Concise Clinical Notes */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-slate-100">
              <h2 className="text-xs font-semibold text-slate-900">Clinical Notes</h2>
              <span className="text-[11px] font-mono text-slate-500">{activeScene.icdReference}</span>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
              {activeScene.clinicalSummary}
            </p>

            {activeScene.anatomicalNotes.length > 0 && (
              <dl className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {activeScene.anatomicalNotes.map((note, idx) => (
                  <div key={`${note.label}-${idx}`}>
                    <dt className="text-xs font-semibold text-slate-900">{note.label}</dt>
                    <dd className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                      {note.detail}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>

        {/* RIGHT INSPECTOR: AI GENERATOR & CODE */}
        <aside className="order-3 bg-white border border-slate-200 rounded-xl overflow-hidden lg:col-span-2 xl:col-span-1">
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 p-1 gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'ai'}
              onClick={() => onRightTabChange('ai')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                rightTab === 'ai'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Generator
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'code'}
              onClick={() => onRightTabChange('code')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                rightTab === 'code'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              SVG Code
            </button>
          </div>

          {rightTab === 'ai' ? (
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setGenerationMode('new')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    generationMode === 'new'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  New Scene
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationMode('refine')}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    generationMode === 'refine'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Refine Active
                </button>
              </div>

              <form onSubmit={handleGenerateSubmit} className="space-y-3" noValidate>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ai-domain" className="block text-xs font-medium text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      id="ai-domain"
                      value={domain}
                      onChange={(e) =>
                        setDomain(e.target.value as (typeof DOMAIN_OPTIONS)[number])
                      }
                      className="w-full px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                    >
                      {DOMAIN_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-visual-style" className="block text-xs font-medium text-slate-700 mb-1">
                      Style Recipe
                    </label>
                    <select
                      id="ai-visual-style"
                      value={visualStyle}
                      onChange={(e) =>
                        setVisualStyle(e.target.value as GenerationVisualStyleId)
                      }
                      className="w-full px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-500"
                    >
                      {GENERATION_STYLE_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-slate-700">
                      Reference (Lottie JSON / SVG / Image)
                    </span>
                    {(referenceImage || uploadedVectorFile) && (
                      <button
                        type="button"
                        onClick={() => {
                          setReferenceImage(null);
                          setUploadedVectorFile(null);
                        }}
                        className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        Clear
                      </button>
                    )}
                  </div>
                  {referenceImage ? (
                    <div className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-slate-50">
                      <img
                        src={referenceImage.previewUrl}
                        alt="Reference preview"
                        className="w-11 h-11 rounded object-contain bg-white border border-slate-200 shrink-0"
                      />
                      <span className="text-[11px] text-slate-700 truncate flex-1">
                        {referenceImage.name}
                      </span>
                    </div>
                  ) : uploadedVectorFile ? (
                    <div className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50">
                      <FileJson className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-slate-800 truncate">
                          {uploadedVectorFile.name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {uploadedVectorFile.kind === 'svg'
                            ? 'Raw SVG · 1:1 parse & auto-rig'
                            : 'Raster Lottie · recreate in pure vector code'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 px-3 py-2 text-xs text-slate-600 bg-slate-50 border border-dashed border-slate-300 rounded-lg hover:bg-slate-100 hover:border-slate-400 transition-colors cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Upload Lottie .json, .svg, or image</span>
                      <input
                        type="file"
                        accept=".json,application/json,.svg,image/svg+xml,image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
                        onChange={handleReferenceFileSelect}
                        className="sr-only"
                      />
                    </label>
                  )}
                </div>

                <div>
                  <label htmlFor="ai-prompt" className="block text-xs font-medium text-slate-700 mb-1">
                    {generationMode === 'refine'
                      ? `Refine "${activeScene.title}"`
                      : referenceImage
                        ? 'Motion / Replication Notes (optional)'
                        : 'Prompt'}
                  </label>
                  <textarea
                    id="ai-prompt"
                    rows={3}
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder={
                      referenceImage
                        ? 'Optional notes on which parts to animate...'
                        : generationMode === 'refine'
                          ? 'Describe anatomical edits or motion changes...'
                          : 'Describe the medical scene, patient, or pathogen...'
                    }
                    className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 resize-y"
                  />
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="p-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
                  >
                    {formError}
                  </div>
                )}

                {statusNotice && (
                  <div
                    role="status"
                    className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
                  >
                    {statusNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isGenerating}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Generating...
                    </>
                  ) : uploadedVectorFile ? (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      {uploadedVectorFile.kind === 'svg'
                        ? 'Import & Rig SVG'
                        : 'Recreate in Pure Code'}
                    </>
                  ) : generationMode === 'refine' ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refine Scene
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate SVG
                    </>
                  )}
                </button>
              </form>

              <StyleMemoryPanel
                activeScene={activeScene}
                config={config}
                visualStyle={visualStyle}
                refreshSignal={memoryRefreshKey}
              />

              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-900 mb-2">Presets</p>
                <div className="space-y-1.5">
                  {AI_PROMPT_SUGGESTIONS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setGenerationMode('new');
                        setDomain(item.domain);
                        setPrompt(item.prompt);
                        setFormError(null);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-medium text-slate-900">{item.label}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">Export</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCurrentFormat}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                  >
                    {codeFormat === 'json' ? (
                      <FileJson className="w-3.5 h-3.5" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Save
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['animated-svg', 'Animated SVG'],
                    ['static-svg', 'Static SVG'],
                    ['react', 'React TSX'],
                    ['json', 'Motion Spec'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCodeFormat(id)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      codeFormat === id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <pre
                data-testid="svg-code-preview"
                className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-auto max-h-[420px] whitespace-pre-wrap break-all"
              >
                {exportedCode}
              </pre>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {(new Blob([exportedCode]).size / 1024).toFixed(1)} KB
              </p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
