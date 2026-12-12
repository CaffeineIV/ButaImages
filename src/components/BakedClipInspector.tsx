import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Pause,
  Play,
  Wand2,
} from './icons';
import type { BakedAnimationClip } from '../engine/animationSetBaker';
import {
  getEnabledFrames,
  type ClipPlaybackTuning,
} from '../engine/runningMascotEngine';
import { computeClipByteSize } from '../data/mascotSets/catalog';
import { exportClipAsPixiAtlas } from '../engine/spriteAtlasEngine';
import { BakedCatFrameSvg } from './BakedCatFrameSvg';
import { getPoseHoldRateMul } from './mascot/MascotController';

const COAT_SWATCHES: Array<{ label: string; hex: string | null; preview: string }> = [
  { label: 'Original', hex: null, preview: '#3B4254' },
  { label: 'Midnight', hex: '#1E293B', preview: '#1E293B' },
  { label: 'Ginger', hex: '#C25E24', preview: '#C25E24' },
  { label: 'Cobalt', hex: '#2563EB', preview: '#2563EB' },
  { label: 'Plum', hex: '#5B3A70', preview: '#5B3A70' },
];

const INSPECTOR_SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/**
 * Isolated inspector player — owns its own playback tick so the contact sheet
 * below never re-renders while looping. Plays only enabled frames while allowing
 * scrubbing across every frame (including disabled ones).
 */
const InspectorPreviewPlayer = memo(function InspectorPreviewPlayer({
  clip,
  disabledSet,
  effectiveFps,
  isLooping,
  useLoopRange,
  selectedFrameIdx,
  coatColor,
  hideShadow,
  exportFacing,
  onToggleLooping,
  onScrubFrame,
  onToggleSelectedFrame,
  canDisableSelected,
}: {
  clip: BakedAnimationClip;
  disabledSet: ReadonlySet<number>;
  effectiveFps: number;
  isLooping: boolean;
  useLoopRange: boolean;
  selectedFrameIdx: number;
  coatColor: string | null;
  hideShadow: boolean;
  exportFacing: 'left' | 'right';
  onToggleLooping: () => void;
  onScrubFrame: (idx: number) => void;
  onToggleSelectedFrame: () => void;
  canDisableSelected: boolean;
}) {
  const [playSlot, setPlaySlot] = useState(0);
  const [isInViewport, setIsInViewport] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsInViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setIsInViewport(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '0px', threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const playableIndices = useMemo(() => {
    const [startIdx, endIdx] =
      useLoopRange && clip.loopRange
        ? clip.loopRange
        : [0, clip.frames.length - 1];
    const indices: number[] = [];
    for (let i = startIdx; i <= endIdx && i < clip.frames.length; i++) {
      if (!disabledSet.has(clip.frames[i].n)) {
        indices.push(i);
      }
    }
    return indices.length > 0 ? indices : [0];
  }, [clip, disabledSet, useLoopRange]);

  useEffect(() => {
    setPlaySlot(0);
  }, [clip.id, playableIndices.length]);

  const playSlotRef = useRef(0);
  playSlotRef.current = playSlot;

  useEffect(() => {
    if (!isLooping || !isInViewport || playableIndices.length <= 1) return;
    let rafId = 0;
    let lastTime = performance.now();
    let accumFrames = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.08, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      const curSlot = playSlotRef.current % playableIndices.length;
      const currentFrameIdx = playableIndices[curSlot] ?? 0;
      const holdMul = getPoseHoldRateMul(clip, currentFrameIdx);
      const stepRate = Math.max(1, effectiveFps * holdMul);
      accumFrames += dtSec * stepRate;
      if (accumFrames >= 1) {
        const steps = Math.floor(accumFrames);
        accumFrames -= steps;
        const nextSlot = (curSlot + steps) % playableIndices.length;
        playSlotRef.current = nextSlot;
        setPlaySlot(nextSlot);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isLooping, isInViewport, playableIndices, clip, effectiveFps]);

  const shownIdx = isLooping
    ? (playableIndices[playSlot % playableIndices.length] ?? 0)
    : selectedFrameIdx;
  const activeFrame = clip.frames[shownIdx] ?? clip.frames[0];
  const isShownDisabled = activeFrame ? disabledSet.has(activeFrame.n) : false;

  return (
    <>
      <div
        ref={previewContainerRef}
        data-testid="baked-svg-inspector-preview"
        data-facing={exportFacing}
        className="relative aspect-[16/9] rounded-xl border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] bg-white flex items-center justify-center p-6 overflow-hidden [contain:layout_paint]"
      >
        <div className={isShownDisabled ? 'w-full h-full max-w-[380px] opacity-40' : 'w-full h-full max-w-[380px]'}>
          <BakedCatFrameSvg
            frame={activeFrame}
            viewBox={clip.viewBox}
            palette={clip.palette}
            coatColor={coatColor}
            hideShadow={hideShadow}
            flipX={exportFacing === 'left'}
            className="w-full h-full"
          />
        </div>
        <div className="absolute top-3 left-3 text-[11px] font-mono tabular-nums text-slate-500">
          F{String(activeFrame?.n ?? 1).padStart(2, '0')}/{clip.frames.length} ·{' '}
          {effectiveFps}fps · {exportFacing === 'right' ? 'Right' : 'Left'}
          {isShownDisabled ? ' · Disabled' : ''}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleLooping}
          aria-label={isLooping ? 'Pause frame inspector' : 'Play frame inspector'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isLooping ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {isLooping ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          aria-label={`Scrub frames of ${clip.name}`}
          min={0}
          max={Math.max(0, clip.frames.length - 1)}
          step={1}
          value={shownIdx}
          onChange={(e) => onScrubFrame(Number(e.target.value))}
          className="flex-1 min-w-[120px] accent-slate-900 cursor-pointer"
        />
        <span className="text-xs font-mono tabular-nums text-slate-500 w-12 text-right">
          {String(shownIdx + 1).padStart(2, '0')}/{clip.frames.length}
        </span>
        {!isLooping && activeFrame && (
          <button
            type="button"
            disabled={!isShownDisabled && !canDisableSelected}
            onClick={onToggleSelectedFrame}
            data-testid="inspector-toggle-selected-frame"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isShownDisabled
                ? 'border-blue-600 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isShownDisabled ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            {isShownDisabled ? `Enable F${String(activeFrame.n).padStart(2, '0')}` : `Skip F${String(activeFrame.n).padStart(2, '0')}`}
          </button>
        )}
      </div>
    </>
  );
});

const BakedContactSheetGrid = memo(function BakedContactSheetGrid({
  clip,
  disabledSet,
  enabledCount,
  selectedFrameIdx,
  isLooping,
  useLoopRange,
  coatColor,
  hideShadow,
  exportFacing,
  onSelectFrame,
  onToggleFrameDisabled,
}: {
  clip: BakedAnimationClip;
  disabledSet: ReadonlySet<number>;
  enabledCount: number;
  selectedFrameIdx: number;
  isLooping: boolean;
  useLoopRange: boolean;
  coatColor: string | null;
  hideShadow: boolean;
  exportFacing: 'left' | 'right';
  onSelectFrame: (idx: number) => void;
  onToggleFrameDisabled: (frameNumber: number) => void;
}) {
  const gridColsClass =
    clip.frames.length <= 16 ? 'grid-cols-4 sm:grid-cols-4' : 'grid-cols-5 sm:grid-cols-6';

  return (
    <div
      data-testid="baked-contact-sheet-grid"
      className={`grid ${gridColsClass} gap-1.5 [contain:layout_paint] [content-visibility:auto] [contain-intrinsic-size:auto_260px]`}
    >
      {clip.frames.map((frame, idx) => {
        const isCurrent = !isLooping && idx === selectedFrameIdx;
        const isDisabled = disabledSet.has(frame.n);
        const canDisable = isDisabled || enabledCount > 1;
        const inLoopBand =
          clip.loopRange && idx >= clip.loopRange[0] && idx <= clip.loopRange[1];
        return (
          <div
            key={frame.n}
            data-frame-disabled={isDisabled ? 'true' : 'false'}
            className={`group relative rounded-lg border aspect-[16/10] transition-colors ${
              isCurrent
                ? 'border-blue-600 bg-blue-50/50'
                : isDisabled
                  ? 'border-dashed border-slate-200 bg-slate-100/70'
                  : inLoopBand && useLoopRange
                    ? 'border-slate-300 bg-white hover:border-slate-400'
                    : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectFrame(idx)}
              aria-label={`Inspect ${clip.name} frame ${frame.n}${isDisabled ? ' (disabled)' : ''}`}
              aria-pressed={isCurrent}
              className={`w-full h-full p-1 flex items-center justify-center cursor-pointer ${
                isDisabled ? 'opacity-30' : ''
              }`}
            >
              <span
                className={`absolute top-0.5 left-1 text-[9px] font-mono tabular-nums ${
                  isDisabled ? 'text-slate-400 line-through' : 'text-slate-400'
                }`}
              >
                {String(frame.n).padStart(2, '0')}
              </span>
              <BakedCatFrameSvg
                frame={frame}
                viewBox={clip.viewBox}
                palette={clip.palette}
                coatColor={coatColor}
                hideShadow={hideShadow}
                flipX={exportFacing === 'left'}
                className="w-full h-full"
              />
            </button>
            <button
              type="button"
              disabled={!canDisable}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFrameDisabled(frame.n);
              }}
              aria-label={isDisabled ? `Enable frame ${frame.n}` : `Disable frame ${frame.n}`}
              aria-pressed={!isDisabled}
              data-testid={`toggle-frame-${frame.n}`}
              title={isDisabled ? `Re-enable frame ${frame.n}` : `Disable frame ${frame.n} (SVG preserved)`}
              className={`absolute top-0.5 right-0.5 px-1 py-0.5 rounded text-[8px] font-mono font-semibold leading-none transition-opacity cursor-pointer disabled:opacity-30 ${
                isDisabled
                  ? 'bg-slate-200 text-slate-600 opacity-100 hover:bg-blue-600 hover:text-white'
                  : 'bg-white/90 text-slate-500 border border-slate-200/80 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-900 hover:text-white'
              }`}
            >
              {isDisabled ? 'OFF' : 'ON'}
            </button>
          </div>
        );
      })}
    </div>
  );
});

interface BakedClipInspectorProps {
  clip: BakedAnimationClip;
  tuning: ClipPlaybackTuning;
  defaultTuning?: ClipPlaybackTuning;
  onTuningChange: (next: ClipPlaybackTuning) => void;
  coatColor: string | null;
  onCoatColorChange: (hex: string | null) => void;
  hideShadow: boolean;
  onHideShadowChange: (next: boolean) => void;
  exportFacing: 'left' | 'right';
  onExportFacingChange: (facing: 'left' | 'right') => void;
  onDownloadFile: (filename: string, content: string, mimeType: string) => void;
  onShowToast: (msg: string) => void;
  onOpenFrameInStudio: (clip: BakedAnimationClip, frameIdx: number, svgMarkup: string) => void;
  onExportReactPack: () => void;
}

export function BakedClipInspector({
  clip,
  tuning,
  defaultTuning,
  onTuningChange,
  coatColor,
  onCoatColorChange,
  hideShadow,
  onHideShadowChange,
  exportFacing,
  onExportFacingChange,
  onDownloadFile,
  onShowToast,
  onOpenFrameInStudio,
  onExportReactPack,
}: BakedClipInspectorProps) {
  const [isLooping, setIsLooping] = useState(true);
  const [useLoopRange, setUseLoopRange] = useState(false);
  const [selectedFrameIdx, setSelectedFrameIdx] = useState<number>(0);
  const [copiedSvg, setCopiedSvg] = useState(false);

  useEffect(() => {
    setSelectedFrameIdx(0);
    setUseLoopRange(false);
  }, [clip.id]);

  const disabledSet = useMemo(() => new Set(tuning.disabledFrames), [tuning.disabledFrames]);
  const enabledFrames = useMemo(
    () => getEnabledFrames(clip, tuning.disabledFrames),
    [clip, tuning.disabledFrames],
  );
  const baseFps = tuning.baseFps ?? clip.fps;
  const effectiveFps = Math.max(4, Math.min(96, Math.round(baseFps * tuning.speedMultiplier)));
  const activeDurationMs = Math.round((enabledFrames.length / Math.max(1, effectiveFps)) * 1000);
  const bakedKb = (computeClipByteSize(clip) / 1024).toFixed(1);

  const toggleFrameDisabled = (frameNumber: number) => {
    const next = new Set(tuning.disabledFrames);
    if (next.has(frameNumber)) {
      next.delete(frameNumber);
    } else {
      if (enabledFrames.length <= 1) return;
      next.add(frameNumber);
    }
    onTuningChange({
      ...tuning,
      disabledFrames: Array.from(next).sort((a, b) => a - b),
    });
  };

  const applyEverySecondPreset = () => {
    const disabled: number[] = [];
    for (let i = 1; i < clip.frames.length - 1; i += 2) {
      disabled.push(clip.frames[i].n);
    }
    onTuningChange({
      ...tuning,
      disabledFrames: disabled,
    });
  };

  const applyCuratedPreset = () => {
    onTuningChange({
      ...tuning,
      disabledFrames: defaultTuning ? [...defaultTuning.disabledFrames] : [],
      baseFps: defaultTuning?.baseFps ?? tuning.baseFps,
    });
  };

  const applyAllFramesPreset = () => {
    onTuningChange({
      ...tuning,
      disabledFrames: [],
    });
  };

  const exportSpeedMultiplier = (baseFps / Math.max(1, clip.fps)) * tuning.speedMultiplier;

  const handleExportAnimatedSvg = async () => {
    const { buildStandaloneBakedClipSvg } = await import('../engine/animationSetBaker');
    const svg = buildStandaloneBakedClipSvg(clip, {
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
      speedMultiplier: exportSpeedMultiplier,
      useLoopRangeOnly: useLoopRange && Boolean(clip.loopRange),
      disabledFrames: tuning.disabledFrames,
    });
    onDownloadFile(
      `${clip.id}-${exportFacing}-${effectiveFps}fps-${enabledFrames.length}f.svg`,
      svg,
      'image/svg+xml;charset=utf-8',
    );
  };

  const handleCopySvg = async () => {
    const { buildStandaloneBakedClipSvg } = await import('../engine/animationSetBaker');
    const svg = buildStandaloneBakedClipSvg(clip, {
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
      speedMultiplier: exportSpeedMultiplier,
      useLoopRangeOnly: useLoopRange && Boolean(clip.loopRange),
      disabledFrames: tuning.disabledFrames,
    });
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedSvg(true);
      onShowToast(`Copied ${clip.name} (${enabledFrames.length}f · ${exportFacing}) SVG`);
      window.setTimeout(() => setCopiedSvg(false), 1800);
    } catch {
      onShowToast('Clipboard unavailable');
    }
  };

  const handleSendToStudio = async () => {
    const { renderBakedFrameToSvgString } = await import('../engine/animationSetBaker');
    const svgMarkup = renderBakedFrameToSvgString(clip, selectedFrameIdx, {
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
    });
    onOpenFrameInStudio(clip, selectedFrameIdx, svgMarkup);
  };

  const handleExportPixiAtlas = () => {
    const bundle = exportClipAsPixiAtlas(clip, {
      coatColor,
      hideShadow,
      dpr: 2,
    });
    onDownloadFile(bundle.jsonFilename, bundle.jsonString, 'application/json;charset=utf-8');
    // Trigger PNG sprite sheet download right alongside the PixiJS JSON Hash manifest
    const a = document.createElement('a');
    a.href = bundle.pngDataUrl;
    a.download = bundle.pngFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onShowToast(
      `Exported PixiJS Atlas (${bundle.layout.atlasWidthPx}×${bundle.layout.atlasHeightPx}px · ${clip.frames.length}f)`,
    );
  };

  const handleExportVectorSheet = async (resolution: '4k' | '8k') => {
    const { exportClipAsVectorSpriteSheetSvg } = await import('../engine/animationSetBaker');
    const svg = exportClipAsVectorSpriteSheetSvg(clip, {
      resolution,
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
      disabledFrames: tuning.disabledFrames,
    });
    const dims = resolution === '8k' ? '7680x4320' : '3840x2160';
    onDownloadFile(
      `${clip.id}-${resolution}-${dims}-${enabledFrames.length}f-sheet.svg`,
      svg,
      'image/svg+xml;charset=utf-8',
    );
    onShowToast(
      `Exported ${resolution.toUpperCase()} (${dims}) sheet · ${enabledFrames.length}f`,
    );
  };

  const hasDisabled = tuning.disabledFrames.length > 0;
  const hasCuratedDefault = Boolean(defaultTuning && defaultTuning.disabledFrames.length > 0);
  const sheetHeading = hasDisabled
    ? `Frames · ${enabledFrames.length}/${clip.frames.length} active`
    : `Frames (${clip.frames.length}f)`;

  return (
    <section
      aria-label="Animation inspector"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
    >
      {/* Left 7 cols: Preview + Contact Sheet */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">{clip.name}</h2>
            <div className="text-xs font-mono tabular-nums text-slate-500">
              {bakedKb} KB · {hasDisabled ? `${enabledFrames.length}/${clip.frames.length}f` : `${clip.frames.length}f`} · {effectiveFps}fps · {activeDurationMs}ms
            </div>
          </div>

          <InspectorPreviewPlayer
            clip={clip}
            disabledSet={disabledSet}
            effectiveFps={effectiveFps}
            isLooping={isLooping}
            useLoopRange={useLoopRange}
            selectedFrameIdx={selectedFrameIdx}
            coatColor={coatColor}
            hideShadow={hideShadow}
            exportFacing={exportFacing}
            onToggleLooping={() => setIsLooping((v) => !v)}
            onScrubFrame={(idx) => {
              setIsLooping(false);
              setSelectedFrameIdx(idx);
            }}
            onToggleSelectedFrame={() => {
              const f = clip.frames[selectedFrameIdx];
              if (f) toggleFrameDisabled(f.n);
            }}
            canDisableSelected={enabledFrames.length > 1}
          />
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900" data-testid="inspector-active-frames-label">
              {sheetHeading}
            </div>
            <div className="inline-flex items-center gap-1" role="group" aria-label="Frame reduction presets">
              {hasCuratedDefault && (
                <button
                  type="button"
                  onClick={applyCuratedPreset}
                  data-testid="preset-frames-curated"
                  className="px-2 py-1 text-[10px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Curated
                </button>
              )}
              <button
                type="button"
                onClick={applyEverySecondPreset}
                data-testid="preset-frames-half"
                className="px-2 py-1 text-[10px] font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Every 2nd
              </button>
              <button
                type="button"
                onClick={applyAllFramesPreset}
                data-testid="preset-frames-all"
                className={`px-2 py-1 text-[10px] font-medium rounded-md border transition-colors cursor-pointer ${
                  !hasDisabled
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                All {clip.frames.length}
              </button>
            </div>
          </div>

          <BakedContactSheetGrid
            clip={clip}
            disabledSet={disabledSet}
            enabledCount={enabledFrames.length}
            selectedFrameIdx={selectedFrameIdx}
            isLooping={isLooping}
            useLoopRange={useLoopRange}
            coatColor={coatColor}
            hideShadow={hideShadow}
            exportFacing={exportFacing}
            onSelectFrame={(idx) => {
              setIsLooping(false);
              setSelectedFrameIdx(idx);
            }}
            onToggleFrameDisabled={toggleFrameDisabled}
          />
        </div>
      </div>

      {/* Right 5 cols: Controls & Exports */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
        <div className="space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Controls</h2>
          </div>

          {/* Direction (Right / Left Mirror) */}
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-slate-900">Direction</div>
            <div
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Animation direction"
            >
              <button
                type="button"
                onClick={() => onExportFacingChange('left')}
                aria-pressed={exportFacing === 'left'}
                data-testid="inspector-facing-left"
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  exportFacing === 'left'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Left
              </button>
              <button
                type="button"
                onClick={() => onExportFacingChange('right')}
                aria-pressed={exportFacing === 'right'}
                data-testid="inspector-facing-right"
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  exportFacing === 'right'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Right
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">Clip Speed</span>
              <span className="font-mono tabular-nums text-slate-600" data-testid="inspector-speed-readout">
                {effectiveFps} fps ({tuning.speedMultiplier}× · {activeDurationMs}ms)
              </span>
            </div>
            <div
              className="grid grid-cols-6 gap-1 p-1 bg-slate-100 rounded-lg"
              role="group"
              aria-label="Inspector playback speed"
            >
              {INSPECTOR_SPEED_OPTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onTuningChange({ ...tuning, speedMultiplier: s })}
                  aria-pressed={tuning.speedMultiplier === s}
                  data-testid={`inspector-speed-${s}`}
                  className={`py-1.5 text-[11px] font-mono tabular-nums font-medium rounded-md transition-colors cursor-pointer ${
                    tuning.speedMultiplier === s
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>

          {clip.loopRange && (
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-3">
              <div className="text-xs font-semibold text-slate-900">Loop Range</div>
              <button
                type="button"
                role="switch"
                aria-checked={useLoopRange}
                onClick={() => setUseLoopRange((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  useLoopRange
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {useLoopRange ? 'Stride Only' : `All ${enabledFrames.length}`}
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-3">
            <div className="text-xs font-semibold text-slate-900">Ground Shadow</div>
            <button
              type="button"
              role="switch"
              aria-checked={!hideShadow}
              onClick={() => onHideShadowChange(!hideShadow)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !hideShadow
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {hideShadow ? 'Hidden' : 'Visible'}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-900 mb-2">Coat Color</div>
            <div className="flex flex-wrap items-center gap-2">
              {COAT_SWATCHES.map((sw) => {
                const active = coatColor === sw.hex;
                return (
                  <button
                    key={sw.label}
                    type="button"
                    onClick={() => onCoatColorChange(sw.hex)}
                    aria-label={`Set coat color to ${sw.label}`}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: sw.preview }}
                    />
                    {sw.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            onClick={handleExportAnimatedSvg}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export {clip.name} SVG ({enabledFrames.length}f · {exportFacing === 'right' ? 'Right' : 'Left'})
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopySvg}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              {copiedSvg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSvg ? 'Copied' : 'Copy SVG'}
            </button>
            <button
              type="button"
              onClick={handleSendToStudio}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Open in Studio
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleExportVectorSheet('4k')}
              data-testid="inspector-export-4k-sheet"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              4K Sheet (.svg)
            </button>
            <button
              type="button"
              onClick={() => handleExportVectorSheet('8k')}
              data-testid="inspector-export-8k-sheet"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              8K Sheet (.svg)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportPixiAtlas}
              data-testid="inspector-export-pixi-atlas"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PixiJS Atlas
            </button>
            <button
              type="button"
              onClick={onExportReactPack}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              Pack (.tsx)
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
