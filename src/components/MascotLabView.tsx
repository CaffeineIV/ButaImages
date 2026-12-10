import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  RefreshCw,
  Upload,
  Wand2,
} from 'lucide-react';
import type { MedicalScene } from '../types/medicalSvg';
import { loadReferencePackScene } from '../data/references/catalog';
import { Illustration } from '../engine/Illustration';
import { serializeRiggedSvg } from '../engine/serializeRiggedSvg';
import {
  buildStandaloneBakedClipSvg,
  type BakedAnimationClip,
} from '../engine/animationSetBaker';
import {
  applyClipTuningToClip,
  applyClipTuningToSet,
  buildLoaderCatColorOverrides,
  createDefaultClipTuningMap,
  DEFAULT_CLIP_TUNING,
  generateBakedMascotReactComponent,
  IDLE_LOADER_PALETTE,
  IDLE_LOADER_VIEWBOX,
  resolveEffectivePalette,
  type ClipPlaybackTuning,
} from '../engine/runningMascotEngine';
import { buildMedicalSceneFromTracedVector } from '../engine/mascotAnimator';
import {
  ALL_LOCOMOTION_CLIPS,
  computeClipByteSize,
  GAIT_TRANSITION_CLIPS,
  JUMPING_SET_CLIPS,
  RUNNING_ANIMATION_SET,
  RUNNING_SET_CLIPS,
  WALKING_LOOP_CLIP,
  WALKING_SET_CLIPS,
} from '../data/mascotSets/runningSet';
import { isSupportedRasterFile } from '../utils/imageUploadOptimizer';
import { BakedCatFrameSvg } from './BakedCatFrameSvg';
import { RunningMascotStage } from './RunningMascotStage';
import { BakedClipInspector } from './BakedClipInspector';

const IDLE_LOADER_ID = 'idle-loader-cat';

interface MascotLabViewProps {
  onImportScene: (scene: MedicalScene, openInStudio: boolean) => void;
  onDownloadFile: (filename: string, content: string, mimeType: string) => void;
  onShowToast: (msg: string) => void;
  onRegisterExport?: (fn: (() => void) | null) => void;
}

export function MascotLabView({
  onImportScene,
  onDownloadFile,
  onShowToast,
  onRegisterExport,
}: MascotLabViewProps) {
  const [loaderCatScene, setLoaderCatScene] = useState<MedicalScene | null>(null);
  const [customBakedClips, setCustomBakedClips] = useState<BakedAnimationClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>(WALKING_LOOP_CLIP.id);
  const [stagePreviewClipId, setStagePreviewClipId] = useState<string | null>(null);

  const [coatColor, setCoatColor] = useState<string | null>(null);
  const [hideShadow, setHideShadow] = useState<boolean>(false);
  const [exportFacing, setExportFacing] = useState<'left' | 'right'>('right');
  const [clipTuningMap, setClipTuningMap] = useState<Record<string, ClipPlaybackTuning>>(() =>
    createDefaultClipTuningMap(),
  );
  const [transitionSpeedMultiplier, setTransitionSpeedMultiplier] = useState<number>(1);

  const [isBakingUpload, setIsBakingUpload] = useState<boolean>(false);
  const [bakeProgressLabel, setBakeProgressLabel] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedIdleSvg, setCopiedIdleSvg] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadReferencePackScene('ref-loader-cat')
      .then((scene) => {
        if (!cancelled) setLoaderCatScene(scene);
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allBakedClips = useMemo(
    () => [...ALL_LOCOMOTION_CLIPS, ...customBakedClips],
    [customBakedClips],
  );

  const tunedAnimationSet = useMemo(
    () => applyClipTuningToSet(RUNNING_ANIMATION_SET, clipTuningMap),
    [clipTuningMap],
  );

  const runningAndGaitClips = useMemo(
    () => [...RUNNING_SET_CLIPS, ...GAIT_TRANSITION_CLIPS, ...customBakedClips],
    [customBakedClips],
  );

  const isIdleSelected = selectedClipId === IDLE_LOADER_ID;
  const selectedBakedClip = useMemo(
    () =>
      isIdleSelected
        ? null
        : allBakedClips.find((c) => c.id === selectedClipId) ?? WALKING_LOOP_CLIP,
    [allBakedClips, selectedClipId, isIdleSelected],
  );

  const stagePreviewClip = useMemo(() => {
    if (!stagePreviewClipId || stagePreviewClipId === IDLE_LOADER_ID) return null;
    const raw = allBakedClips.find((c) => c.id === stagePreviewClipId) ?? null;
    return raw ? applyClipTuningToClip(raw, clipTuningMap[raw.id]) : null;
  }, [allBakedClips, stagePreviewClipId, clipTuningMap]);

  const idleColorOverrides = useMemo(
    () =>
      coatColor || hideShadow
        ? buildLoaderCatColorOverrides(
            resolveEffectivePalette(IDLE_LOADER_PALETTE, coatColor),
            hideShadow,
          )
        : null,
    [coatColor, hideShadow],
  );

  const handleExportLoaderCatSvg = useCallback(
    (dirOverride?: 'left' | 'right') => {
      if (!loaderCatScene?.rigged) return;
      const dir = dirOverride ?? exportFacing;
      // Loader Cat natively faces left, so mirror horizontally when exporting facing right
      const svg = serializeRiggedSvg(loaderCatScene.rigged.scene, loaderCatScene.rigged.rig, {
        accentColor: null,
        viewBox: IDLE_LOADER_VIEWBOX,
        flipX: dir === 'right',
      });
      onDownloadFile(`idle-loader-cat-${dir}.svg`, svg, 'image/svg+xml;charset=utf-8');
    },
    [loaderCatScene, exportFacing, onDownloadFile],
  );

  const handleExportActiveSvg = useCallback(() => {
    if (isIdleSelected) {
      handleExportLoaderCatSvg();
      return;
    }
    if (!selectedBakedClip) return;
    const tuning = clipTuningMap[selectedBakedClip.id];
    const tunedClip = applyClipTuningToClip(selectedBakedClip, tuning);
    const svg = buildStandaloneBakedClipSvg(selectedBakedClip, {
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
      speedMultiplier: tunedClip.fps / Math.max(1, selectedBakedClip.fps),
      useLoopRangeOnly: Boolean(selectedBakedClip.loopRange),
      disabledFrames: tuning?.disabledFrames,
    });
    onDownloadFile(
      `${selectedBakedClip.id}-${exportFacing}-${tunedClip.fps}fps-${tunedClip.frames.length}f.svg`,
      svg,
      'image/svg+xml;charset=utf-8',
    );
  }, [
    isIdleSelected,
    handleExportLoaderCatSvg,
    selectedBakedClip,
    clipTuningMap,
    coatColor,
    hideShadow,
    exportFacing,
    onDownloadFile,
  ]);

  useEffect(() => {
    if (!onRegisterExport) return;
    onRegisterExport(handleExportActiveSvg);
    return () => onRegisterExport(null);
  }, [onRegisterExport, handleExportActiveSvg]);

  const handleExportReactPack = useCallback(() => {
    const tsx = generateBakedMascotReactComponent(tunedAnimationSet, {
      coatColor,
      hideShadow,
    });
    onDownloadFile('EyelessCatMascot.tsx', tsx, 'text/typescript;charset=utf-8');
  }, [tunedAnimationSet, coatColor, hideShadow, onDownloadFile]);

  const handleUpload8kSheets = async (files: FileList | File[]) => {
    setUploadError(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const validFiles = list.filter((f) => isSupportedRasterFile(f));
    if (validFiles.length === 0) {
      setUploadError('Upload PNG, JPEG, WebP, GIF, or AVIF animation sheets (supports multi-file & 2MB–30MB images).');
      return;
    }

    setIsBakingUpload(true);
    try {
      const { bakeUploaded8kSheetFile } = await import('../utils/clientSheetBaker');
      const newlyBaked: BakedAnimationClip[] = [];
      const errors: string[] = [];

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const cleanName =
          file.name
            .replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim() || `Baked Sheet ${i + 1}`;
        setBakeProgressLabel(
          validFiles.length > 1 ? `Baking ${i + 1}/${validFiles.length}...` : 'Baking 0/30f...',
        );
        try {
          const baked = await bakeUploaded8kSheetFile(file, {
            name: cleanName,
            fps: 24,
            rows: 5,
            cols: 6,
            onProgress: (done, total) => {
              setBakeProgressLabel(
                validFiles.length > 1
                  ? `Baking ${i + 1}/${validFiles.length} (${done}/${total}f)`
                  : `Baking ${done}/${total}f...`,
              );
            },
          });
          newlyBaked.push(baked);
        } catch (err) {
          errors.push(
            `${file.name || `Image ${i + 1}`}: ${err instanceof Error ? err.message : 'Could not decode image.'}`,
          );
        }
      }

      if (newlyBaked.length > 0) {
        setCustomBakedClips((prev) => [...newlyBaked.reverse(), ...prev]);
        const newest = newlyBaked[newlyBaked.length - 1];
        setSelectedClipId(newest.id);
        setStagePreviewClipId(newest.id);
        const totalKb = (
          newlyBaked.reduce((sum, clip) => sum + computeClipByteSize(clip), 0) / 1024
        ).toFixed(1);
        onShowToast(
          newlyBaked.length === 1
            ? `Baked "${newest.name}" (${newest.frames.length}f · ${totalKb} KB)`
            : `Baked ${newlyBaked.length} sheets (${totalKb} KB total)`,
        );
      }
      if (errors.length > 0) {
        setUploadError(errors.join(' · '));
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not bake uploaded sheet.');
    } finally {
      setIsBakingUpload(false);
      setBakeProgressLabel(null);
    }
  };

  const handleCopyIdleSvg = async () => {
    if (!loaderCatScene?.rigged) return;
    const svg = serializeRiggedSvg(loaderCatScene.rigged.scene, loaderCatScene.rigged.rig, {
      accentColor: null,
      viewBox: IDLE_LOADER_VIEWBOX,
      flipX: exportFacing === 'right',
    });
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedIdleSvg(true);
      onShowToast(`Copied Idle (${exportFacing}) SVG`);
      window.setTimeout(() => setCopiedIdleSvg(false), 1800);
    } catch {
      onShowToast('Clipboard unavailable');
    }
  };

  const handleOpenBakedFrameInStudio = (
    clip: BakedAnimationClip,
    frameIdx: number,
    svgMarkup: string,
  ) => {
    const scene = buildMedicalSceneFromTracedVector({
      id: `baked-${clip.id}-f${frameIdx + 1}-${Date.now()}`,
      title: `${clip.name} (F${String(frameIdx + 1).padStart(2, '0')})`,
      subtitle: 'Mascot Lab',
      svgMarkup,
      primaryHex: coatColor || clip.palette.coat,
      sourceLabel: 'Mascot Lab',
    });
    if (!scene) {
      onShowToast('Could not open frame in Studio.');
      return;
    }
    onImportScene(scene, true);
  };

  const renderBakedCard = (clip: BakedAnimationClip) => {
    const isSelected = !isIdleSelected && selectedBakedClip?.id === clip.id;
    const tuning = clipTuningMap[clip.id];
    const tunedClip = applyClipTuningToClip(clip, tuning);
    const hasDisabled = tunedClip.frames.length < clip.frames.length;
    const heroFrameIdx =
      clip.id === 'cat-jumping-cycle'
        ? Math.min(10, clip.frames.length - 1)
        : clip.id === 'cat-idle-to-jumping'
          ? Math.min(25, clip.frames.length - 1)
          : clip.role === 'loop'
            ? 0
            : clip.role === 'transition-in'
              ? Math.min(16, clip.frames.length - 1)
              : Math.min(11, clip.frames.length - 1);
    const previewFrame = clip.frames[heroFrameIdx] ?? clip.frames[0];

    return (
      <button
        key={clip.id}
        type="button"
        onClick={() => {
          setSelectedClipId(clip.id);
          setStagePreviewClipId(clip.id);
        }}
        aria-pressed={isSelected}
        data-testid={`set-card-${clip.id}`}
        className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
          isSelected
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
        }`}
      >
        <div
          className={`h-22 rounded-lg flex items-center justify-center p-2 ${
            isSelected ? 'bg-white/95' : 'bg-slate-50'
          }`}
        >
          <BakedCatFrameSvg
            frame={previewFrame}
            viewBox={clip.viewBox}
            palette={clip.palette}
            coatColor={coatColor}
            hideShadow={hideShadow}
            flipX={exportFacing === 'left'}
            className="w-full h-full"
          />
        </div>
        <div className="min-w-0 flex items-baseline justify-between gap-2">
          <div className="text-xs font-semibold truncate">{clip.name}</div>
          <div
            className={`text-[11px] font-mono tabular-nums shrink-0 ${
              isSelected ? 'text-slate-300' : 'text-slate-400'
            }`}
          >
            {hasDisabled ? `${tunedClip.frames.length}/${clip.frames.length}f` : `${clip.frames.length}f`} · {tunedClip.fps}fps
          </div>
        </div>
      </button>
    );
  };

  return (
    <main
      className={`max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5 transition-colors ${
        isDragOver ? 'bg-blue-50/50' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
          handleUpload8kSheets(e.dataTransfer.files);
        }
      }}
    >
      {/* Compact Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <h1 className="text-sm font-bold text-slate-900">Locomotion Sets</h1>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {allBakedClips.length + 1} clips
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
            className="hidden"
            aria-label="Upload 8K 5x6 sheet"
            onChange={(e) => {
              if (e.target.files?.length) {
                handleUpload8kSheets(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isBakingUpload}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              isDragOver
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'text-slate-700 bg-white border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isBakingUpload ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {bakeProgressLabel ?? 'Bake Sheet(s)'}
          </button>

          <button
            type="button"
            onClick={handleExportReactPack}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            Export Pack (.tsx)
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg"
        >
          {uploadError}
        </div>
      )}

      {/* SECTION 1: LIVE STAGE */}
          <RunningMascotStage
            animationSet={tunedAnimationSet}
            loaderCatScene={loaderCatScene}
            previewClip={stagePreviewClip}
            previewLoaderIdle={stagePreviewClipId === IDLE_LOADER_ID}
            onExitClipPreview={() => setStagePreviewClipId(null)}
            coatColor={coatColor}
            hideShadow={hideShadow}
            facing={exportFacing}
            onFacingChange={setExportFacing}
            transitionSpeedMultiplier={transitionSpeedMultiplier}
            onTransitionSpeedMultiplierChange={setTransitionSpeedMultiplier}
          />

          {/* SECTION 2: IDLE & WALKING SET */}
          <section aria-label="Idle and walking animation set" className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Idle & Walking
            </h2>

            <div
              data-testid="walking-set-clips-grid"
              className="grid grid-cols-2 lg:grid-cols-4 gap-3"
            >
              {/* Idle (Loader Cat) */}
              <button
                type="button"
                onClick={() => {
                  setSelectedClipId(IDLE_LOADER_ID);
                  setStagePreviewClipId(IDLE_LOADER_ID);
                }}
                aria-pressed={isIdleSelected}
                data-testid="set-card-idle-loader"
                className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isIdleSelected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div
                  className={`h-22 rounded-lg flex items-center justify-center p-2 ${
                    isIdleSelected ? 'bg-white/95' : 'bg-slate-50'
                  }`}
                >
                  {loaderCatScene?.rigged ? (
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{
                        transform: exportFacing === 'right' ? 'scaleX(-1)' : 'scaleX(1)',
                        transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    >
                      <Illustration
                        scene={loaderCatScene.rigged.scene}
                        rig={loaderCatScene.rigged.rig}
                        mode="frozen"
                        accentColor={null}
                        colorOverrides={idleColorOverrides}
                        viewBox={IDLE_LOADER_VIEWBOX}
                        className="w-full h-full overflow-visible"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Loading...</span>
                  )}
                </div>
                <div className="min-w-0 flex items-baseline justify-between gap-2">
                  <div className="text-xs font-semibold truncate">Idle (Loader Cat)</div>
                  <div
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      isIdleSelected ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    25fps
                  </div>
                </div>
              </button>

              {WALKING_SET_CLIPS.map(renderBakedCard)}
            </div>
          </section>

          {/* SECTION 3: RUNNING & GAIT SHIFTS */}
          <section aria-label="Running and gait transitions" className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Running & Transitions
            </h2>

            <div
              data-testid="running-set-clips-grid"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3"
            >
              {runningAndGaitClips.map(renderBakedCard)}
            </div>
          </section>

          {/* SECTION 4: JUMPING & LANDING */}
          <section aria-label="Jumping and landing animation set" className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Jumping & Landing
            </h2>

            <div
              data-testid="jumping-set-clips-grid"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              {JUMPING_SET_CLIPS.map(renderBakedCard)}
            </div>
          </section>

          {/* SECTION 5: INSPECTOR */}
          {isIdleSelected && loaderCatScene?.rigged ? (
            <section
              aria-label="Idle Loader Cat inspector"
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
            >
              <div
                className="lg:col-span-6 aspect-[16/10] rounded-xl border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] bg-white flex items-center justify-center p-6"
                data-facing={exportFacing}
              >
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    transform: exportFacing === 'right' ? 'scaleX(-1)' : 'scaleX(1)',
                    transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <Illustration
                    scene={loaderCatScene.rigged.scene}
                    rig={loaderCatScene.rigged.rig}
                    mode="play"
                    accentColor={null}
                    colorOverrides={idleColorOverrides}
                    viewBox={IDLE_LOADER_VIEWBOX}
                    className="w-full h-full overflow-visible"
                  />
                </div>
              </div>
              <div className="lg:col-span-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-bold text-slate-900">Idle (Loader Cat)</h2>
                  <div
                    className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
                    role="group"
                    aria-label="Idle animation direction"
                  >
                    <button
                      type="button"
                      onClick={() => setExportFacing('left')}
                      aria-pressed={exportFacing === 'left'}
                      data-testid="idle-inspector-facing-left"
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
                      onClick={() => setExportFacing('right')}
                      aria-pressed={exportFacing === 'right'}
                      data-testid="idle-inspector-facing-right"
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
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportLoaderCatSvg('right')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Right SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportLoaderCatSvg('left')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Left SVG
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyIdleSvg}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    {copiedIdleSvg ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedIdleSvg ? 'Copied' : 'Copy SVG'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onImportScene(loaderCatScene, true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Open in Studio
                  </button>
                </div>
              </div>
            </section>
          ) : selectedBakedClip ? (
            <BakedClipInspector
              clip={selectedBakedClip}
              tuning={
                clipTuningMap[selectedBakedClip.id] ?? {
                  disabledFrames: [],
                  speedMultiplier: 1,
                }
              }
              defaultTuning={DEFAULT_CLIP_TUNING[selectedBakedClip.id]}
              onTuningChange={(next) =>
                setClipTuningMap((prev) => ({
                  ...prev,
                  [selectedBakedClip.id]: next,
                }))
              }
              coatColor={coatColor}
              onCoatColorChange={setCoatColor}
              hideShadow={hideShadow}
              onHideShadowChange={setHideShadow}
              exportFacing={exportFacing}
              onExportFacingChange={setExportFacing}
              onDownloadFile={onDownloadFile}
              onShowToast={onShowToast}
              onOpenFrameInStudio={handleOpenBakedFrameInStudio}
              onExportReactPack={handleExportReactPack}
            />
          ) : null}
    </main>
  );
}
