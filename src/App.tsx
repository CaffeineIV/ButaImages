import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MedicalScene, StudioConfig } from './types/medicalSvg';
import {
  loadReferencePackScene,
  REFERENCE_PACK_CATALOG,
} from './data/references/catalog';
import { MascotLabView } from './components/MascotLabView';

const LectureGuideView = lazy(() =>
  import('./components/LectureGuideView').then((m) => ({ default: m.LectureGuideView })),
);
const GalleryView = lazy(() =>
  import('./components/GalleryView').then((m) => ({ default: m.GalleryView })),
);
const ReferencesView = lazy(() =>
  import('./components/ReferencesView').then((m) => ({ default: m.ReferencesView })),
);
const StudioView = lazy(() =>
  import('./components/StudioView').then((m) => ({ default: m.StudioView })),
);

const INITIAL_STUDIO_CONFIG: StudioConfig = {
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

const STORAGE_KEY_AI_SCENES = 'medvector.riggedAiScenes.v2';
const BUILTIN_JSON_IDS = new Set(REFERENCE_PACK_CATALOG.map((entry) => entry.id));

type ActiveRoute = 'mascot' | 'lecture' | 'gallery' | 'references' | 'studio';

function loadSavedAiScenes(): MedicalScene[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_AI_SCENES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MedicalScene =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            !BUILTIN_JSON_IDS.has(item.id) &&
            item.rigged?.scene &&
            item.rigged?.rig,
        ),
    );
  } catch {
    return [];
  }
}

function RouteFallback() {
  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-12 flex items-center justify-center">
      <div className="text-xs font-medium text-slate-400">Loading workspace...</div>
    </div>
  );
}

export default function App() {
  const [aiScenes, setAiScenes] = useState<MedicalScene[]>(() => loadSavedAiScenes());
  const [builtInScenes, setBuiltInScenes] = useState<MedicalScene[]>([]);
  const [jsonGalleryScenes, setJsonGalleryScenes] = useState<MedicalScene[]>([]);
  const [loadingJsonIds, setLoadingJsonIds] = useState<Set<string>>(
    () => new Set(REFERENCE_PACK_CATALOG.map((e) => e.id)),
  );
  const [route, setRoute] = useState<ActiveRoute>('mascot');
  const [studioRightTab, setStudioRightTab] = useState<'ai' | 'code'>('ai');
  const [selectedSceneId, setSelectedSceneId] = useState<string>('fever-bed-rigged');
  const [config, setConfig] = useState<StudioConfig>(INITIAL_STUDIO_CONFIG);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const mascotExportRef = useRef<(() => void) | null>(null);
  const libraryHydratedRef = useRef(false);

  const handleRegisterMascotExport = useCallback((fn: (() => void) | null) => {
    mascotExportRef.current = fn;
  }, []);

  // Reset scroll position when switching primary views
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  // Hydrate built-in medical scenes & reference pack ONLY when user opens Gallery or Studio
  useEffect(() => {
    if (route !== 'gallery' && route !== 'studio') return;
    if (libraryHydratedRef.current) return;
    libraryHydratedRef.current = true;

    let cancelled = false;

    async function hydrateSceneLibrary() {
      // Load built-in scenes immediately without blocking on reference Lottie compilation
      import('./data/scenes')
        .then((scenesMod) => {
          if (cancelled) return;
          setBuiltInScenes(scenesMod.BUILT_IN_SCENES);
          setSelectedSceneId((curr) => curr || scenesMod.BUILT_IN_SCENES[0]?.id || 'fever-bed-rigged');
        })
        .catch(() => {});

      // Progressively hydrate each reference scene as soon as it resolves
      for (const entry of REFERENCE_PACK_CATALOG) {
        loadReferencePackScene(entry.id)
          .then((scene) => {
            if (cancelled) return;
            const normalized = { ...scene, isAiGenerated: false };
            setJsonGalleryScenes((prev) =>
              prev.some((s) => s.id === normalized.id) ? prev : [...prev, normalized],
            );
          })
          .catch(() => {})
          .finally(() => {
            if (cancelled) return;
            setLoadingJsonIds((prev) => {
              if (!prev.has(entry.id)) return prev;
              const next = new Set(prev);
              next.delete(entry.id);
              return next;
            });
          });
      }
    }

    hydrateSceneLibrary();
    return () => {
      cancelled = true;
    };
  }, [route]);

  const allScenes = useMemo(
    () => [...aiScenes, ...builtInScenes, ...jsonGalleryScenes],
    [aiScenes, builtInScenes, jsonGalleryScenes],
  );

  const pendingJsonEntries = useMemo(
    () => REFERENCE_PACK_CATALOG.filter((entry) => loadingJsonIds.has(entry.id)),
    [loadingJsonIds],
  );

  const activeScene = useMemo(
    () => allScenes.find((s) => s.id === selectedSceneId) ?? allScenes[0] ?? null,
    [allScenes, selectedSceneId],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_AI_SCENES, JSON.stringify(aiScenes));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [aiScenes]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const handleConfigChange = useCallback((patch: Partial<StudioConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleDownloadFile = useCallback(
    (filename: string, content: string, mimeType: string) => {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${filename}`);
    },
    [showToast],
  );

  const handleDownloadScene = useCallback(
    async (scene: MedicalScene) => {
      const { compileStandaloneSvg } = await import('./utils/svgEngine');
      const svg = compileStandaloneSvg(scene, config, { staticExport: false });
      handleDownloadFile(`${scene.id}-animated.svg`, svg, 'image/svg+xml;charset=utf-8');
    },
    [config, handleDownloadFile],
  );

  const handleCopyScene = useCallback(
    async (scene: MedicalScene) => {
      const { compileStandaloneSvg } = await import('./utils/svgEngine');
      const svg = compileStandaloneSvg(scene, config, { staticExport: false });
      try {
        await navigator.clipboard.writeText(svg);
        showToast(`Copied SVG code for ${scene.title}`);
      } catch {
        showToast('Clipboard access unavailable in this browser context');
      }
    },
    [config, showToast],
  );

  const handleOpenSceneInStudio = useCallback((sceneId: string, rightTab: 'ai' | 'code' = 'code') => {
    setSelectedSceneId(sceneId);
    setStudioRightTab(rightTab);
    setRoute('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSceneGenerated = useCallback(
    (newScene: MedicalScene) => {
      setAiScenes((prev) => [newScene, ...prev.filter((s) => s.id !== newScene.id)]);
      setSelectedSceneId(newScene.id);
      showToast(`Saved "${newScene.title}" to Gallery`);
    },
    [showToast],
  );

  const handleImportReferenceScene = useCallback(
    (newScene: MedicalScene, openInStudio: boolean) => {
      setAiScenes((prev) => [newScene, ...prev.filter((s) => s.id !== newScene.id)]);
      setSelectedSceneId(newScene.id);
      if (openInStudio) {
        setStudioRightTab('code');
        setRoute('studio');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast(`Opened "${newScene.title}" in Studio`);
      } else {
        showToast(`Added "${newScene.title}" to Gallery`);
      }
    },
    [showToast],
  );

  const handleDeleteAiScene = useCallback(
    (sceneId: string) => {
      setAiScenes((prev) => prev.filter((s) => s.id !== sceneId));
      if (selectedSceneId === sceneId) {
        setSelectedSceneId(builtInScenes[0]?.id ?? 'fever-bed-rigged');
      }
      showToast('Removed scene from library');
    },
    [builtInScenes, selectedSceneId, showToast],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 on desktop, clean 2-row reflow on mobile */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2 sm:py-0 sm:h-15 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-1.5 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setRoute('mascot')}
            className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            MedVector Studio
          </button>

          {/* Zone 2: Clean single-line text nav links (5 links max) */}
          <nav
            aria-label="Primary navigation"
            className="order-3 sm:order-none w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 sm:gap-6 text-[11px] sm:text-sm font-medium border-t sm:border-t-0 border-slate-100 pt-1.5 sm:pt-0"
          >
            <button
              type="button"
              data-testid="nav-tab-mascot"
              onClick={() => setRoute('mascot')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === 'mascot'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Mascot Lab
            </button>
            <button
              type="button"
              data-testid="nav-tab-lecture"
              onClick={() => setRoute('lecture')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === 'lecture'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Lecture Guide
            </button>
            <button
              type="button"
              data-testid="nav-tab-gallery"
              onClick={() => setRoute('gallery')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === 'gallery'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Gallery
            </button>
            <button
              type="button"
              data-testid="nav-tab-references"
              onClick={() => setRoute('references')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === 'references'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              References
            </button>
            <button
              type="button"
              data-testid="nav-tab-studio"
              onClick={() => {
                setStudioRightTab('code');
                setRoute('studio');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                route === 'studio'
                  ? 'border-blue-600 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Studio
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                if (route === 'mascot' && mascotExportRef.current) {
                  mascotExportRef.current();
                } else if (activeScene) {
                  handleDownloadScene(activeScene);
                }
              }}
              className="px-3 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export SVG
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        <Suspense fallback={<RouteFallback />}>
          {route === 'mascot' ? (
            <MascotLabView
              onImportScene={handleImportReferenceScene}
              onDownloadFile={handleDownloadFile}
              onShowToast={showToast}
              onRegisterExport={handleRegisterMascotExport}
            />
          ) : route === 'lecture' ? (
            <LectureGuideView />
          ) : route === 'gallery' ? (
            <GalleryView
              scenes={allScenes}
              pendingEntries={pendingJsonEntries}
              config={config}
              onConfigChange={handleConfigChange}
              onSelectScene={(id) => handleOpenSceneInStudio(id, 'code')}
              onDownloadScene={handleDownloadScene}
              onCopyScene={handleCopyScene}
              onOpenReferences={() => setRoute('references')}
              onOpenAiGenerator={() =>
                handleOpenSceneInStudio(activeScene?.id ?? 'fever-bed-rigged', 'ai')
              }
            />
          ) : route === 'references' ? (
            <ReferencesView onImportScene={handleImportReferenceScene} />
          ) : activeScene ? (
            <StudioView
              scenes={allScenes}
              activeScene={activeScene}
              config={config}
              rightTab={studioRightTab}
              onRightTabChange={setStudioRightTab}
              onConfigChange={handleConfigChange}
              onSelectScene={(id) => setSelectedSceneId(id)}
              onDeleteAiScene={handleDeleteAiScene}
              onBackToGallery={() => setRoute('gallery')}
              onSceneGenerated={handleSceneGenerated}
              onDownloadFile={handleDownloadFile}
            />
          ) : (
            <RouteFallback />
          )}
        </Suspense>
      </div>

      {/* Subtle Transient Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
