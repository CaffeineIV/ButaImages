import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Check, Play, RotateCcw } from './icons';
import type { BakedAnimationClip } from '../engine/animationSetBaker';
import { drawAtlasFrame, VectorSpriteAtlasCache } from '../engine/spriteAtlasEngine';
import { getCachedMascotClip, getClipOrPlaceholder } from '../data/mascotSets/catalog';
import { catSfxEngine } from '../utils/catSfxEngine';

interface PageBuilderLoaderDemoProps {
  loadedClips: Readonly<Record<string, BakedAnimationClip>>;
  onEnsureClipIds?: (clipIds: string[]) => Promise<void> | void;
  coatColor: string | null;
  hideShadow: boolean;
}

const DEMO_BLOCKS = [
  {
    id: 'metrics',
    title: 'Layout',
    metric: '99.4%',
    anchorPct: 16,
    clipId: 'cat-page-builder',
    toolLabel: 'Hammering',
  },
  {
    id: 'api',
    title: 'API Sync',
    metric: '18 ms',
    anchorPct: 39,
    clipId: 'cat-page-builder-wrench',
    toolLabel: 'Wrenching',
  },
  {
    id: 'feed',
    title: 'Components',
    metric: '24 nodes',
    anchorPct: 62,
    clipId: 'cat-page-builder-screwdriver',
    toolLabel: 'Screwing',
  },
  {
    id: 'summary',
    title: 'Polish',
    metric: 'Ready',
    anchorPct: 84,
    clipId: 'cat-page-builder-saw',
    toolLabel: 'Sawing',
  },
] as const;

const BUILDER_CLIP_IDS = [
  'cat-page-builder',
  'cat-page-builder-wrench',
  'cat-page-builder-screwdriver',
  'cat-page-builder-saw',
  'cat-proud-applause',
];

type LoaderPhase = 'building' | 'complete';

/**
 * Interactive Page-Builder Live Loader Demo:
 * Cycles seamlessly across all 4 Nano Banana 3 builder animations (Hammering, Wrenching,
 * Screwdriver, Sawing) as the cat trots beneath each skeleton block and assembles it,
 * before celebrating with `cat-proud-applause` once loading completes.
 */
export const PageBuilderLoaderDemo = memo(function PageBuilderLoaderDemo({
  loadedClips,
  onEnsureClipIds,
  coatColor,
  hideShadow,
}: PageBuilderLoaderDemoProps) {
  const [phase, setPhase] = useState<LoaderPhase>('building');
  const [builtCount, setBuiltCount] = useState<number>(0);
  const [activeBlockIdx, setActiveBlockIdx] = useState<number>(0);
  const [autoLoop, setAutoLoop] = useState<boolean>(true);
  const [runNonce, setRunNonce] = useState<number>(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasCacheRef = useRef<VectorSpriteAtlasCache | null>(null);
  if (!atlasCacheRef.current) atlasCacheRef.current = new VectorSpriteAtlasCache(10);

  const propsRef = useRef({ loadedClips, coatColor, hideShadow, autoLoop });
  propsRef.current = { loadedClips, coatColor, hideShadow, autoLoop };

  const simRef = useRef({
    phase: 'building' as LoaderPhase,
    xPct: 16,
    facing: 'right' as 'right' | 'left',
    targetIdx: 0,
    builtCount: 0,
    cyclesOnCurrent: 0,
    prevFrameIdx: -1,
    frameAccum: 0,
    frameIdx: 0,
    completeHoldMs: 0,
  });

  useEffect(() => {
    onEnsureClipIds?.(BUILDER_CLIP_IDS);
  }, [onEnsureClipIds]);

  const restartSimulation = useCallback(
    (playSfx = true) => {
      onEnsureClipIds?.(BUILDER_CLIP_IDS);
      simRef.current = {
        phase: 'building',
        xPct: DEMO_BLOCKS[0].anchorPct,
        facing: 'right',
        targetIdx: 0,
        builtCount: 0,
        cyclesOnCurrent: 0,
        prevFrameIdx: -1,
        frameAccum: 0,
        frameIdx: 0,
        completeHoldMs: 0,
      };
      setPhase('building');
      setBuiltCount(0);
      setActiveBlockIdx(0);
      setRunNonce((n) => n + 1);
      if (playSfx) catSfxEngine.play('mallet-tap');
    },
    [onEnsureClipIds],
  );

  // Resize HiDPI canvas cleanly
  useEffect(() => {
    const stageEl = stageRef.current;
    const canvasEl = canvasRef.current;
    if (!stageEl || !canvasEl) return;

    const resize = () => {
      const w = Math.max(240, Math.round(stageEl.clientWidth));
      const h = Math.max(110, Math.round(stageEl.clientHeight));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
        canvasEl.width = Math.round(w * dpr);
        canvasEl.height = Math.round(h * dpr);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, []);

  // 60fps rAF loop driving multi-tool page assembly and completion applause
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(50, Math.max(0, now - lastTime));
      lastTime = now;
      const dtSec = dtMs / 1000;

      const { loadedClips: clips, coatColor: coat, hideShadow: noShadow, autoLoop: loop } =
        propsRef.current;
      const sim = simRef.current;

      const currentBlock = DEMO_BLOCKS[Math.min(sim.targetIdx, DEMO_BLOCKS.length - 1)];
      const desiredClipId = sim.phase === 'building' ? currentBlock.clipId : 'cat-proud-applause';
      const activeClip =
        clips[desiredClipId] ??
        getCachedMascotClip(desiredClipId) ??
        getClipOrPlaceholder(desiredClipId, clips);

      const fps = Math.max(1, activeClip?.fps ?? 60);
      const totalFrames = Math.max(1, activeClip?.frames.length ?? 60);

      sim.frameAccum += dtSec * fps;
      if (sim.frameAccum >= 1) {
        const steps = Math.floor(sim.frameAccum);
        sim.frameAccum -= steps;
        sim.frameIdx = (sim.frameIdx + steps) % totalFrames;
      }

      if (sim.phase === 'building') {
        const stopPct = currentBlock.anchorPct;
        const dx = stopPct - sim.xPct;

        if (Math.abs(dx) > 1.0) {
          const stepPct = Math.min(Math.abs(dx), dtSec * 36);
          sim.xPct += Math.sign(dx) * stepPct;
          sim.facing = dx >= 0 ? 'right' : 'left';
        } else {
          sim.xPct = stopPct;
          sim.facing = 'right';
          // Detect completion of a full work cycle near the end of the 60f tool loop
          const wrapped = sim.prevFrameIdx > Math.floor(totalFrames * 0.72) && sim.frameIdx < 12;
          if (wrapped) {
            sim.cyclesOnCurrent += 1;
            if (sim.cyclesOnCurrent >= 1) {
              const nextBuilt = Math.min(DEMO_BLOCKS.length, sim.builtCount + 1);
              sim.builtCount = nextBuilt;
              sim.cyclesOnCurrent = 0;
              setBuiltCount(nextBuilt);
              if (nextBuilt >= DEMO_BLOCKS.length) {
                sim.phase = 'complete';
                sim.frameIdx = 0;
                sim.frameAccum = 0;
                sim.completeHoldMs = 0;
                setPhase('complete');
                setActiveBlockIdx(DEMO_BLOCKS.length - 1);
              } else {
                sim.targetIdx = nextBuilt;
                sim.frameIdx = 0;
                sim.frameAccum = 0;
                setActiveBlockIdx(nextBuilt);
              }
            }
          }
        }
      } else {
        sim.completeHoldMs += dtMs;
        if (loop && sim.completeHoldMs >= 2600) {
          sim.phase = 'building';
          sim.xPct = DEMO_BLOCKS[0].anchorPct;
          sim.facing = 'right';
          sim.targetIdx = 0;
          sim.builtCount = 0;
          sim.cyclesOnCurrent = 0;
          sim.frameIdx = 0;
          sim.frameAccum = 0;
          sim.completeHoldMs = 0;
          setPhase('building');
          setBuiltCount(0);
          setActiveBlockIdx(0);
        }
      }

      sim.prevFrameIdx = sim.frameIdx;

      // Render mascot onto HiDPI canvas
      const canvas = canvasRef.current;
      const stageEl = stageRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && stageEl && ctx && activeClip) {
        const w = Math.max(240, stageEl.clientWidth);
        const h = Math.max(110, stageEl.clientHeight);
        const dpr = canvas.width / Math.max(1, w);
        const groundY = h - 12;
        const catW = 120;
        const catH = Math.round(catW * (150 / 240));
        const anchorX = (sim.xPct / 100) * w;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Floor line
        ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
        ctx.fillRect(0, groundY, w, 1);

        // Subtle shadow
        if (!noShadow) {
          ctx.save();
          ctx.globalAlpha = 0.48;
          ctx.fillStyle = '#B8C0D6';
          ctx.beginPath();
          ctx.ellipse(anchorX, groundY + 1, 24, 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const atlas = atlasCacheRef.current!.getOrCompile(activeClip, {
          logicalCellWidth: 180,
          coatColor: coat,
          includeShadow: false,
          includeProp: true,
          dpr: Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5)),
        });

        drawAtlasFrame(ctx, atlas, sim.frameIdx, {
          anchorX,
          anchorY: groundY,
          widthPx: catW,
          heightPx: catH,
          flipX: sim.facing === 'left',
        });

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [runNonce]);

  const activeTool =
    DEMO_BLOCKS[Math.min(activeBlockIdx, DEMO_BLOCKS.length - 1)]?.toolLabel ?? 'Hammering';

  return (
    <section
      aria-label="Page-Builder live loader demo"
      data-testid="page-builder-demo"
      data-phase={phase}
      data-built-count={builtCount}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-semibold text-slate-900">Page-Builder Loader</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span
            className="font-mono tabular-nums text-slate-500"
            data-testid="page-builder-status"
          >
            {phase === 'complete'
              ? '4/4 assembled · 60fps'
              : `${activeTool} ${Math.min(DEMO_BLOCKS.length, builtCount + 1)}/4 · 60fps`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => restartSimulation(true)}
            data-testid="page-builder-simulate-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {phase === 'complete' ? (
              <RotateCcw className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            Simulate Load
          </button>
          <button
            type="button"
            onClick={() => setAutoLoop((v) => !v)}
            aria-pressed={autoLoop}
            data-testid="page-builder-autoloop-btn"
            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              autoLoop
                ? 'border-slate-900 bg-slate-100 text-slate-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            Auto-Loop
          </button>
        </div>
      </div>

      {/* Assembling UI Cards + Multi-Tool Builder Cat */}
      <div className="p-4 flex flex-col gap-3 flex-1 justify-between bg-white">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {DEMO_BLOCKS.map((block, idx) => {
            const isBuilt = idx < builtCount;
            const isTarget = phase === 'building' && idx === activeBlockIdx;
            return (
              <div
                key={block.id}
                data-testid={`builder-block-${block.id}`}
                data-built={isBuilt ? 'true' : 'false'}
                className={`rounded-lg border p-2 transition-all duration-300 ${
                  isBuilt
                    ? 'border-slate-200 bg-slate-50/70'
                    : isTarget
                      ? 'border-orange-300 bg-orange-50/30'
                      : 'border-dashed border-slate-200 bg-slate-50/40'
                }`}
              >
                {isBuilt ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-slate-800 truncate">
                        {block.title}
                      </span>
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                    </div>
                    <div className="text-xs font-mono tabular-nums font-bold text-slate-900">
                      {block.metric}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-0.5">
                    <div className="h-2.5 w-12 rounded bg-slate-200/80 animate-pulse" />
                    <div className="h-3.5 w-14 rounded bg-slate-200/60 animate-pulse" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div
          ref={stageRef}
          className="relative h-[110px] w-full rounded-lg bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] bg-slate-50/40 overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label="Page builder cat assembling UI blocks with varied tools"
          />
        </div>
      </div>
    </section>
  );
});
