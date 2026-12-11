import { useMemo, useState } from 'react';
import { Check, Code2, Compass, Download, Pause, Play, Search, Sparkles, Wand2 } from './icons';
import type {
  MedicalScene,
  StudioConfig,
  VectorStyleId,
} from '../types/medicalSvg';
import type { ReferencePackEntry } from '../data/references/catalog';
import { VECTOR_STYLES } from '../utils/svgEngine';
import { AccentPalettePicker } from './AccentPalettePicker';
import { SvgStage } from './SvgStage';

interface GalleryViewProps {
  scenes: MedicalScene[];
  pendingEntries: ReferencePackEntry[];
  config: StudioConfig;
  onConfigChange: (patch: Partial<StudioConfig>) => void;
  onSelectScene: (sceneId: string) => void;
  onDownloadScene: (scene: MedicalScene) => void;
  onCopyScene: (scene: MedicalScene) => Promise<void>;
  onOpenReferences: () => void;
  onOpenAiGenerator: () => void;
}

const FILTER_TABS = [
  'All',
  'Patient Care',
  'Pathogens & Lab',
  'Stickers & UI',
  'Custom & Imported',
] as const;
type FilterTab = (typeof FILTER_TABS)[number];

export function GalleryView({
  scenes,
  pendingEntries,
  config,
  onConfigChange,
  onSelectScene,
  onDownloadScene,
  onCopyScene,
  onOpenReferences,
  onOpenAiGenerator,
}: GalleryViewProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredScenes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scenes.filter((scene) => {
      const matchesTab =
        activeTab === 'All' ||
        (activeTab === 'Custom & Imported'
          ? Boolean(scene.isAiGenerated)
          : scene.category === activeTab);
      const matchesSearch =
        !q ||
        scene.title.toLowerCase().includes(q) ||
        scene.icdReference.toLowerCase().includes(q) ||
        scene.category.toLowerCase().includes(q) ||
        scene.clinicalSummary.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [scenes, activeTab, searchQuery]);

  async function handleCopy(scene: MedicalScene) {
    await onCopyScene(scene);
    setCopiedId(scene.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === scene.id ? null : prev));
    }, 1800);
  }

  function handleTogglePlayAll() {
    const nextPlaying = !config.isPlaying;
    onConfigChange({
      isPlaying: nextPlaying,
      playMode: nextPlaying ? 'play' : 'pause',
    });
  }

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5">
      {/* Compact Global Controls Toolbar */}
      <section
        aria-label="Vector style and filter controls"
        className="pb-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-slate-200"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg"
            role="group"
            aria-label="Illustration style"
          >
            {VECTOR_STYLES.map((styleOpt) => {
              const isActive = config.style === styleOpt.id;
              return (
                <button
                  key={styleOpt.id}
                  type="button"
                  onClick={() => onConfigChange({ style: styleOpt.id as VectorStyleId })}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {styleOpt.label}
                </button>
              );
            })}
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" aria-hidden="true" />

          {/* Accent Swatches */}
          <AccentPalettePicker
            value={config.primaryColor}
            onChange={(primaryColor) => onConfigChange({ primaryColor })}
            originalLabel="Original"
            customInputLabel="Custom accent color"
          />
        </div>

        {/* Right: Search + Transport + Workflow CTAs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter gallery..."
              aria-label="Search illustrations"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>

          <button
            type="button"
            onClick={handleTogglePlayAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {config.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {config.isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={onOpenReferences}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            Find Reference
          </button>

          <button
            type="button"
            onClick={onOpenAiGenerator}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Generate
          </button>
        </div>
      </section>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
          role="tablist"
          aria-label="Scene filter"
        >
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab;
            const count =
              tab === 'All'
                ? scenes.length + pendingEntries.length
                : tab === 'Custom & Imported'
                  ? scenes.filter((s) => Boolean(s.isAiGenerated)).length
                  : scenes.filter((s) => s.category === tab).length +
                    pendingEntries.filter((e) => e.category === tab).length;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
                <span className="font-mono tabular-nums text-slate-400 ml-1">{count}</span>
              </button>
            );
          })}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={config.showRig}
            onChange={(e) => onConfigChange({ showRig: e.target.checked })}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          Show rig
        </label>
      </div>

      {/* Vector Grid */}
      {filteredScenes.length === 0 && pendingEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center my-4">
          <p className="text-sm font-medium text-slate-800">No matching scenes</p>
          <p className="mt-1 text-xs text-slate-500">
            Browse external reference sites to import or generate a new animated vector.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('All');
                setSearchQuery('');
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={onOpenReferences}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Browse References
            </button>
          </div>
        </div>
      ) : (
        <div
          data-testid="gallery-grid"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-1"
        >
          {filteredScenes.map((scene) => {
            const isCopied = copiedId === scene.id;
            return (
              <article
                key={scene.id}
                className="group bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-300 transition-colors flex flex-col [content-visibility:auto] [contain-intrinsic-size:auto_320px]"
              >
                <div className="relative bg-white aspect-[4/3] overflow-hidden border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => onSelectScene(scene.id)}
                    aria-label={`Open ${scene.title} in Studio`}
                    className="absolute inset-0 p-3 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <SvgStage
                      scene={scene}
                      config={config}
                      className="w-full h-full flex items-center justify-center"
                      testId={`gallery-svg-${scene.id}`}
                    />
                  </button>

                  {/* Storyset-style Vertical Action Stack */}
                  <div className="absolute top-3 right-3 flex flex-col gap-1.5 opacity-85 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => onSelectScene(scene.id)}
                      aria-label={`Edit ${scene.title}`}
                      title="Edit in Studio"
                      className="w-8 h-8 rounded-lg bg-slate-900/90 text-white hover:bg-slate-900 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadScene(scene)}
                      aria-label={`Download ${scene.title} SVG`}
                      title="Download SVG"
                      className="w-8 h-8 rounded-lg bg-blue-600/95 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(scene)}
                      aria-label={`Copy ${scene.title} SVG`}
                      title="Copy SVG"
                      className="w-8 h-8 rounded-lg bg-white/95 text-slate-700 border border-slate-200 hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Code2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Minimal Card Footer */}
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      <button
                        type="button"
                        onClick={() => onSelectScene(scene.id)}
                        className="text-left hover:text-blue-600 transition-colors cursor-pointer"
                      >
                        {scene.title}
                      </button>
                    </h2>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0">
                      <span className="truncate">{scene.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono shrink-0">{scene.icdReference}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectScene(scene.id)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </article>
            );
          })}
          {pendingEntries
            .filter(
              (entry) =>
                activeTab === 'All' ||
                (activeTab !== 'Custom & Imported' && entry.category === activeTab),
            )
            .map((entry) => (
              <article
                key={entry.id}
                aria-label={`Loading ${entry.title}`}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col animate-pulse"
              >
                <div className="bg-slate-50 aspect-[4/3] border-b border-slate-100" />
                <div className="px-4 py-3 space-y-1.5">
                  <div className="h-3.5 w-2/3 bg-slate-200 rounded" />
                  <div className="h-2.5 w-1/2 bg-slate-100 rounded" />
                </div>
              </article>
            ))}
        </div>
      )}
    </main>
  );
}
