import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  RefreshCw,
  Search,
  Upload,
  Wand2,
  X,
} from './icons';
import type { MedicalScene } from '../types/medicalSvg';
import { loadReferencePackScene } from '../data/references/catalog';
import { Illustration } from '../engine/Illustration';
import {
  DEFAULT_EYELESS_CAT_PALETTE,
  type BakedAnimationClip,
} from '../engine/animationSetBaker';
import {
  applyClipTuningToClip,
  applyClipTuningToSet,
  buildLoaderCatColorOverrides,
  createDefaultClipTuningMap,
  DEFAULT_CLIP_TUNING,
  generateBakedMascotReactComponent,
  IDLE_LOADER_VIEWBOX,
  resolveEffectivePalette,
  type ClipPlaybackTuning,
} from '../engine/runningMascotEngine';
import {
  ACTIONS_SET_SUMMARIES,
  buildLocomotionSetFromMap,
  computeClipByteSize,
  FLOATING_SET_SUMMARIES,
  getCachedMascotClip,
  IDLE_SET_SUMMARIES,
  JUMPING_SET_SUMMARIES,
  loadAllMascotClips,
  loadMascotClip,
  loadMascotClips,
  MASCOT_CLIP_SUMMARIES,
  RUNNING_AND_GAIT_SUMMARIES,
  SLEEPING_SET_SUMMARIES,
  STEALTH_SET_SUMMARIES,
  WALKING_LOOP_CLIP_ID,
  WALKING_SET_SUMMARIES,
  type MascotClipSummary,
} from '../data/mascotSets/catalog';
import { isSupportedRasterFile } from '../utils/imageUploadOptimizer';
import { BakedCatFrameSvg } from './BakedCatFrameSvg';
import { PageBuilderLoaderDemo } from './PageBuilderLoaderDemo';
import { PeekABooEdgeDemo } from './PeekABooEdgeDemo';
import { RunningMascotStage } from './RunningMascotStage';

const BakedClipInspector = lazy(() =>
  import('./BakedClipInspector').then((m) => ({ default: m.BakedClipInspector })),
);

const IDLE_LOADER_ID = 'idle-loader-cat';

type FamilyFilterId =
  | 'all'
  | 'idle'
  | 'walking'
  | 'running'
  | 'jumping'
  | 'floating'
  | 'sleeping'
  | 'stealth'
  | 'actions'
  | 'custom';

interface MascotLabViewProps {
  onImportScene: (scene: MedicalScene, openInStudio: boolean) => void;
  onDownloadFile: (filename: string, content: string, mimeType: string) => void;
  onShowToast: (msg: string) => void;
  onRegisterExport?: (fn: (() => void) | null) => void;
}

function summarizeCustomClip(clip: BakedAnimationClip): MascotClipSummary {
  const heroIdx =
    clip.role === 'loop'
      ? 0
      : clip.role === 'transition-in'
        ? Math.min(16, clip.frames.length - 1)
        : Math.min(11, clip.frames.length - 1);
  return {
    id: clip.id,
    file: clip.id,
    group: 'actions',
    slot: 'custom',
    setId: clip.setId,
    name: clip.name,
    role: clip.role,
    fps: clip.fps,
    frameCount: clip.frames.length,
    frameNumbers: clip.frames.map((f) => f.n),
    viewBox: clip.viewBox,
    palette: clip.palette,
    byteSize: computeClipByteSize(clip),
    heroFrame: clip.frames[heroIdx] ?? clip.frames[0],
  };
}

export function MascotLabView({
  onImportScene,
  onDownloadFile,
  onShowToast,
  onRegisterExport,
}: MascotLabViewProps) {
  const [loaderCatScene, setLoaderCatScene] = useState<MedicalScene | null>(null);
  const [loadedClips, setLoadedClips] = useState<Record<string, BakedAnimationClip>>(() => {
    const initial: Record<string, BakedAnimationClip> = {};
    for (const s of MASCOT_CLIP_SUMMARIES) {
      const cached = getCachedMascotClip(s.id);
      if (cached) initial[s.id] = cached;
    }
    return initial;
  });
  const [customBakedClips, setCustomBakedClips] = useState<BakedAnimationClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>(WALKING_LOOP_CLIP_ID);
  const [stagePreviewClipId, setStagePreviewClipId] = useState<string | null>(null);
  const [activeFamily, setActiveFamily] = useState<FamilyFilterId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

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

  const mergeLoadedClips = useCallback((clips: Record<string, BakedAnimationClip>) => {
    setLoadedClips((prev) => {
      let changed = false;
      for (const id of Object.keys(clips)) {
        if (prev[id] !== clips[id]) {
          changed = true;
          break;
        }
      }
      return changed ? { ...prev, ...clips } : prev;
    });
  }, []);

  // Load Idle Loader Cat (28KB) on mount
  useEffect(() => {
    let cancelled = false;
    loadReferencePackScene('ref-loader-cat')
      .then((scene) => {
        if (!cancelled) setLoaderCatScene(scene);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Load whichever clip is currently selected in Inspector or Stage preview on demand
  useEffect(() => {
    let cancelled = false;
    const idsToLoad: string[] = [];
    if (
      selectedClipId &&
      selectedClipId !== IDLE_LOADER_ID &&
      !loadedClips[selectedClipId] &&
      !customBakedClips.some((c) => c.id === selectedClipId)
    ) {
      idsToLoad.push(selectedClipId);
    }
    if (
      stagePreviewClipId &&
      stagePreviewClipId !== IDLE_LOADER_ID &&
      !loadedClips[stagePreviewClipId] &&
      !customBakedClips.some((c) => c.id === stagePreviewClipId)
    ) {
      idsToLoad.push(stagePreviewClipId);
    }
    if (idsToLoad.length === 0) return;

    loadMascotClips(idsToLoad)
      .then((clips) => {
        if (!cancelled) mergeLoadedClips(clips);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedClipId, stagePreviewClipId, loadedClips, customBakedClips, mergeLoadedClips]);

  // Eagerly prefetch ALL interactive stage clips (actions, reactions, locomotion, floating, sleep, stealth)
  // in fast background slices right after mount so clicking ANY action responds instantaneously (0ms)!
  useEffect(() => {
    let cancelled = false;
    const batches: string[][] = [
      // Batch 1: Most-clicked quick actions & reactions
      [
        'cat-stretching',
        'cat-grooming',
        'cat-rolling-over',
        'cat-idle-bat-sway',
        'cat-idle-belly-rub',
        'cat-idle-pointing',
        'cat-head-tilt-curious',
        'cat-happy-purr',
        'cat-cozy-reading',
        'cat-hopping',
        'cat-pouncing',
        'cat-idle-sneeze-shake',
        'cat-idle-to-startled-jump',
        'cat-crying',
        'cat-annoyed',
        'cat-laughing',
        'cat-confused-meow',
        'cat-happy-happy',
        'cat-nya-dance',
        'cat-page-builder',
        'cat-page-builder-wrench',
        'cat-page-builder-screwdriver',
        'cat-page-builder-saw',
        'cat-celebrate',
        'cat-dizzy',
        'cat-sleepy-yawn',
        'cat-peek-a-boo',
        'cat-proud-applause',
      ],
      // Batch 2: Full jump & landing pipeline
      [
        'cat-idle-to-jumping',
        'cat-running-to-jumping',
        'cat-jumping-cycle',
        'cat-landing',
        'cat-landing-to-walking',
        'cat-landing-to-running',
      ],
      // Batch 3: Walk, Run, Pivots & Yarn Ball
      [
        'cat-idle-to-walking',
        'cat-walking-to-idle',
        'cat-walk-pivot',
        'cat-idle-to-running',
        'cat-running-30fps',
        'cat-running-to-idle',
        'cat-run-pivot',
        'cat-walking-to-running',
        'cat-running-to-walking',
        'cat-playing-yarn-ball',
      ],
      // Batch 4: All Floating sub-states & transitions (including Float Walk (Front), Float Walk->Front Idle, Front Stretch, Front Play & Pointing)
      [
        'cat-idle-to-floating',
        'cat-floating',
        'cat-walk-front-small',
        'cat-floating-loop',
        'cat-float-walk-to-front',
        'cat-floating-and-curve',
        'cat-floating-c-stretch',
        'cat-floating-front-stretch',
        'cat-floating-front-play',
        'cat-floating-twirl',
        'cat-floating-pointing',
        'cat-floating-to-idle',
        'cat-floating-to-idle-descent',
        'cat-floating-to-running',
        'cat-jumping-to-floating',
      ],
      // Batch 5: Stealth & Sleep families
      [
        'cat-idle-to-stealth',
        'cat-stealth',
        'cat-stealth-to-idle',
        'cat-stealth-to-pouncing',
        'cat-curl-up',
        'cat-curled-nap',
        'cat-wake-from-nap',
      ],
    ];
    let batchIdx = 0;
    let timerId = 0;

    const runNextBatch = () => {
      if (cancelled || batchIdx >= batches.length) return;
      const ids = batches[batchIdx++].filter((id) => !getCachedMascotClip(id));
      if (ids.length === 0) {
        timerId = window.setTimeout(runNextBatch, 24);
        return;
      }
      loadMascotClips(ids)
        .then((clips) => {
          if (!cancelled) mergeLoadedClips(clips);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled && batchIdx < batches.length) {
            timerId = window.setTimeout(runNextBatch, 45);
          }
        });
    };

    timerId = window.setTimeout(runNextBatch, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [mergeLoadedClips]);

  const handleEnsureClipIds = useCallback(
    async (clipIds: string[]) => {
      const missing = clipIds.filter((id) => !getCachedMascotClip(id));
      if (missing.length === 0) return;
      const loaded = await loadMascotClips(missing);
      mergeLoadedClips(loaded);
    },
    [mergeLoadedClips],
  );

  const customClipMap = useMemo(() => {
    const map: Record<string, BakedAnimationClip> = {};
    for (const c of customBakedClips) map[c.id] = c;
    return map;
  }, [customBakedClips]);

  const customSummaries = useMemo(
    () => customBakedClips.map(summarizeCustomClip),
    [customBakedClips],
  );

  const allStageClips = useMemo(
    () => ({ ...loadedClips, ...customClipMap }),
    [loadedClips, customClipMap],
  );

  const isIdleSelected = selectedClipId === IDLE_LOADER_ID;
  const selectedBakedClip = useMemo(() => {
    if (isIdleSelected) return null;
    return loadedClips[selectedClipId] ?? customClipMap[selectedClipId] ?? null;
  }, [isIdleSelected, loadedClips, customClipMap, selectedClipId]);

  const selectedClipSummary = useMemo(() => {
    if (isIdleSelected) return null;
    return (
      MASCOT_CLIP_SUMMARIES.find((s) => s.id === selectedClipId) ??
      (customClipMap[selectedClipId] ? summarizeCustomClip(customClipMap[selectedClipId]) : null)
    );
  }, [isIdleSelected, selectedClipId, customClipMap]);

  const stagePreviewClip = useMemo(() => {
    if (!stagePreviewClipId || stagePreviewClipId === IDLE_LOADER_ID) return null;
    const raw = loadedClips[stagePreviewClipId] ?? customClipMap[stagePreviewClipId] ?? null;
    return raw ? applyClipTuningToClip(raw, clipTuningMap[raw.id]) : null;
  }, [loadedClips, customClipMap, stagePreviewClipId, clipTuningMap]);

  const idleColorOverrides = useMemo(
    () =>
      buildLoaderCatColorOverrides(
        resolveEffectivePalette(DEFAULT_EYELESS_CAT_PALETTE, coatColor),
        hideShadow,
      ),
    [coatColor, hideShadow],
  );

  const totalClipsCount = MASCOT_CLIP_SUMMARIES.length + customBakedClips.length + 1;

  const familyTabs = useMemo(() => {
    const tabs: Array<{ id: FamilyFilterId; label: string; count: number }> = [
      { id: 'all', label: 'All', count: totalClipsCount },
      { id: 'idle', label: 'Idle', count: IDLE_SET_SUMMARIES.length + 1 },
      { id: 'walking', label: 'Walking', count: WALKING_SET_SUMMARIES.length },
      { id: 'running', label: 'Running', count: RUNNING_AND_GAIT_SUMMARIES.length },
      { id: 'jumping', label: 'Jumping', count: JUMPING_SET_SUMMARIES.length },
      { id: 'floating', label: 'Floating', count: FLOATING_SET_SUMMARIES.length },
      { id: 'sleeping', label: 'Sleeping', count: SLEEPING_SET_SUMMARIES.length },
      { id: 'stealth', label: 'Stealth', count: STEALTH_SET_SUMMARIES.length },
      { id: 'actions', label: 'Actions', count: ACTIONS_SET_SUMMARIES.length },
    ];
    if (customSummaries.length > 0) {
      tabs.push({ id: 'custom', label: 'Custom', count: customSummaries.length });
    }
    return tabs;
  }, [totalClipsCount, customSummaries.length]);

  const familySections = useMemo(() => {
    const sections: Array<{
      id: FamilyFilterId;
      title: string;
      includeLoaderCat?: boolean;
      items: MascotClipSummary[];
    }> = [
      {
        id: 'idle',
        title: 'Idle & Expressive Reactions',
        includeLoaderCat: true,
        items: IDLE_SET_SUMMARIES,
      },
      { id: 'walking', title: 'Walking & Pivot', items: WALKING_SET_SUMMARIES },
      { id: 'running', title: 'Running & Gait Shifts', items: RUNNING_AND_GAIT_SUMMARIES },
      { id: 'jumping', title: 'Jumping & Landing', items: JUMPING_SET_SUMMARIES },
      { id: 'floating', title: 'Floating & Flight', items: FLOATING_SET_SUMMARIES },
      { id: 'sleeping', title: 'Sleeping & Nap', items: SLEEPING_SET_SUMMARIES },
      { id: 'stealth', title: 'Stealth & Stalking', items: STEALTH_SET_SUMMARIES },
      { id: 'actions', title: 'Playful Actions', items: ACTIONS_SET_SUMMARIES },
    ];
    if (customSummaries.length > 0) {
      sections.unshift({ id: 'custom', title: 'Custom Baked Sheets', items: customSummaries });
    }
    return sections;
  }, [customSummaries]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    const visibleByTab =
      activeFamily === 'all'
        ? familySections
        : familySections.filter((sec) => sec.id === activeFamily);

    if (!normalizedQuery) return visibleByTab;

    return visibleByTab
      .map((sec) => {
        const loaderMatches =
          Boolean(sec.includeLoaderCat) &&
          ('idle (loader cat) resting procedural'.includes(normalizedQuery));
        const items = sec.items.filter(
          (item) =>
            item.name.toLowerCase().includes(normalizedQuery) ||
            item.id.toLowerCase().includes(normalizedQuery) ||
            item.group.toLowerCase().includes(normalizedQuery),
        );
        return { ...sec, includeLoaderCat: loaderMatches, items };
      })
      .filter((sec) => sec.includeLoaderCat || sec.items.length > 0);
  }, [activeFamily, familySections, normalizedQuery]);

  const handleExportLoaderCatSvg = useCallback(
    async (dirOverride?: 'left' | 'right') => {
      if (!loaderCatScene?.rigged) return;
      const dir = dirOverride ?? exportFacing;
      const { serializeRiggedSvg } = await import('../engine/serializeRiggedSvg');
      const svg = serializeRiggedSvg(loaderCatScene.rigged.scene, loaderCatScene.rigged.rig, {
        accentColor: null,
        viewBox: IDLE_LOADER_VIEWBOX,
        flipX: dir === 'right',
      });
      onDownloadFile(`idle-loader-cat-${dir}.svg`, svg, 'image/svg+xml;charset=utf-8');
    },
    [loaderCatScene, exportFacing, onDownloadFile],
  );

  const handleExportActiveSvg = useCallback(async () => {
    if (isIdleSelected) {
      await handleExportLoaderCatSvg();
      return;
    }
    const clip =
      selectedBakedClip ??
      (selectedClipId && selectedClipId !== IDLE_LOADER_ID
        ? await loadMascotClip(selectedClipId)
        : null);
    if (!clip) return;
    const { buildStandaloneBakedClipSvg } = await import('../engine/animationSetBaker');
    const tuning = clipTuningMap[clip.id];
    const tunedClip = applyClipTuningToClip(clip, tuning);
    const svg = buildStandaloneBakedClipSvg(clip, {
      coatColor,
      hideShadow,
      flipX: exportFacing === 'left',
      speedMultiplier: tunedClip.fps / Math.max(1, clip.fps),
      useLoopRangeOnly: Boolean(clip.loopRange),
      disabledFrames: tuning?.disabledFrames,
    });
    onDownloadFile(
      `${clip.id}-${exportFacing}-${tunedClip.fps}fps-${tunedClip.frames.length}f.svg`,
      svg,
      'image/svg+xml;charset=utf-8',
    );
  }, [
    isIdleSelected,
    handleExportLoaderCatSvg,
    selectedBakedClip,
    selectedClipId,
    clipTuningMap,
    coatColor,
    hideShadow,
    exportFacing,
    onDownloadFile,
  ]);

  useEffect(() => {
    if (!onRegisterExport) return;
    onRegisterExport(() => {
      void handleExportActiveSvg();
    });
    return () => onRegisterExport(null);
  }, [onRegisterExport, handleExportActiveSvg]);

  const handleExportReactPack = useCallback(async () => {
    const allClips = await loadAllMascotClips();
    mergeLoadedClips(allClips);
    const fullSet = applyClipTuningToSet(buildLocomotionSetFromMap(allClips), clipTuningMap);
    const tsx = generateBakedMascotReactComponent(fullSet, {
      coatColor,
      hideShadow,
    });
    onDownloadFile('EyelessCatMascot.tsx', tsx, 'text/typescript;charset=utf-8');
  }, [clipTuningMap, coatColor, hideShadow, mergeLoadedClips, onDownloadFile]);

  const handleUpload8kSheets = async (files: FileList | File[]) => {
    setUploadError(null);
    const list = Array.from(files);
    if (list.length === 0) return;

    const validFiles = list.filter((f) => isSupportedRasterFile(f));
    if (validFiles.length === 0) {
      setUploadError(
        'Upload PNG, JPEG, WebP, GIF, or AVIF animation sheets (supports multi-file & 2MB–30MB images).',
      );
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
    const { serializeRiggedSvg } = await import('../engine/serializeRiggedSvg');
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

  const handleOpenBakedFrameInStudio = async (
    clip: BakedAnimationClip,
    frameIdx: number,
    svgMarkup: string,
  ) => {
    const { buildMedicalSceneFromTracedVector } = await import('../engine/mascotAnimator');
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

  const renderLoaderCatCard = () => (
    <button
      key={IDLE_LOADER_ID}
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
  );

  const renderBakedCard = (summary: MascotClipSummary) => {
    const isSelected = !isIdleSelected && selectedClipId === summary.id;
    const tuning = clipTuningMap[summary.id];
    const disabledSet = tuning?.disabledFrames?.length ? new Set(tuning.disabledFrames) : null;
    const enabledCount = disabledSet
      ? Math.max(1, summary.frameNumbers.filter((n) => !disabledSet.has(n)).length)
      : summary.frameCount;
    const baseFps = tuning?.baseFps ?? summary.fps;
    const effectiveFps = Math.max(
      4,
      Math.min(96, Math.round(baseFps * (tuning?.speedMultiplier ?? 1))),
    );
    const hasDisabled = enabledCount < summary.frameCount;

    return (
      <button
        key={summary.id}
        type="button"
        onClick={() => {
          setSelectedClipId(summary.id);
          setStagePreviewClipId(summary.id);
        }}
        aria-pressed={isSelected}
        data-testid={`set-card-${summary.id}`}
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
            frame={summary.heroFrame}
            viewBox={summary.viewBox}
            palette={summary.palette}
            coatColor={coatColor}
            hideShadow={hideShadow}
            flipX={exportFacing === 'left'}
            className="w-full h-full"
          />
        </div>
        <div className="min-w-0 flex items-baseline justify-between gap-2">
          <div className="text-xs font-semibold truncate">{summary.name}</div>
          <div
            className={`text-[11px] font-mono tabular-nums shrink-0 ${
              isSelected ? 'text-slate-300' : 'text-slate-400'
            }`}
          >
            {hasDisabled ? `${enabledCount}/${summary.frameCount}f` : `${summary.frameCount}f`} ·{' '}
            {effectiveFps}fps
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
      {/* Compact Header Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <h1 className="text-sm font-bold text-slate-900">Eyeless Cat Animations</h1>
          <span className="text-xs font-mono tabular-nums text-slate-400" data-testid="total-clips-count">
            {totalClipsCount} clips
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.avif"
            className="hidden"
            aria-label="Upload sprite sheet"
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
            onClick={() => void handleExportReactPack()}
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

      {/* SECTION 1: LIVE INTERACTIVE MASCOT CONTROLLER STAGE */}
      <RunningMascotStage
        loadedClips={allStageClips}
        clipTuningMap={clipTuningMap}
        loaderCatScene={loaderCatScene}
        previewClip={stagePreviewClip}
        previewLoaderIdle={stagePreviewClipId === IDLE_LOADER_ID}
        onExitClipPreview={() => setStagePreviewClipId(null)}
        onEnsureClipIds={handleEnsureClipIds}
        coatColor={coatColor}
        hideShadow={hideShadow}
        facing={exportFacing}
        transitionSpeedMultiplier={transitionSpeedMultiplier}
        onTransitionSpeedMultiplierChange={setTransitionSpeedMultiplier}
      />

      {/* SECTION 1B: CONTEXTUAL INTERACTIVE DEMOS (PAGE-BUILDER LOADER & PEEK-A-BOO EDGE HINT) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <PageBuilderLoaderDemo
          loadedClips={allStageClips}
          onEnsureClipIds={handleEnsureClipIds}
          coatColor={coatColor}
          hideShadow={hideShadow}
        />
        <PeekABooEdgeDemo
          loadedClips={allStageClips}
          onEnsureClipIds={handleEnsureClipIds}
          coatColor={coatColor}
        />
      </div>

      {/* SECTION 2: FILTERABLE ANIMATION LIBRARY */}
      <section aria-label="Animation clip library" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0"
            role="tablist"
            aria-label="Filter animations by family"
          >
            {familyTabs.map((tab) => {
              const active = activeFamily === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`family-tab-${tab.id}`}
                  onClick={() => setActiveFamily(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-56 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${totalClipsCount} clips...`}
              aria-label="Search animation clips"
              data-testid="clip-search-input"
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {filteredSections.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No animation clips match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="space-y-5">
            {filteredSections.map((section) => {
              const sectionCount = section.items.length + (section.includeLoaderCat ? 1 : 0);
              return (
                <div key={section.id} className="space-y-2.5" data-testid={`family-section-${section.id}`}>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {section.title}
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {sectionCount}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {section.includeLoaderCat && renderLoaderCatCard()}
                    {section.items.map(renderBakedCard)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 3: CLIP INSPECTOR */}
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
                onClick={() => void handleExportLoaderCatSvg('right')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Right SVG
              </button>
              <button
                type="button"
                onClick={() => void handleExportLoaderCatSvg('left')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Left SVG
              </button>
              <button
                type="button"
                onClick={() => void handleCopyIdleSvg()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                {copiedIdleSvg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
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
        <Suspense
          fallback={
            <section
              aria-label="Loading animation inspector"
              className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-400"
            >
              Loading clip inspector...
            </section>
          }
        >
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
            onOpenFrameInStudio={(clip, frameIdx, svgMarkup) => {
              void handleOpenBakedFrameInStudio(clip, frameIdx, svgMarkup);
            }}
            onExportReactPack={() => {
              void handleExportReactPack();
            }}
          />
        </Suspense>
      ) : selectedClipSummary ? (
        <section
          aria-label="Loading animation inspector"
          className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-20 h-14 rounded-lg bg-slate-50 p-1.5 flex items-center justify-center">
              <BakedCatFrameSvg
                frame={selectedClipSummary.heroFrame}
                viewBox={selectedClipSummary.viewBox}
                palette={selectedClipSummary.palette}
                coatColor={coatColor}
                hideShadow={hideShadow}
                flipX={exportFacing === 'left'}
                className="w-full h-full"
              />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">{selectedClipSummary.name}</div>
              <div className="text-xs text-slate-500">
                Loading {selectedClipSummary.frameCount} vector frames...
              </div>
            </div>
          </div>
          <RefreshCw className="w-4 h-4 text-slate-400 animate-spin" />
        </section>
      ) : null}
    </main>
  );
}
