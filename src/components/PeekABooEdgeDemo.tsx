import { memo, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from './icons';
import type { BakedAnimationClip } from '../engine/animationSetBaker';
import { drawAtlasFrame, VectorSpriteAtlasCache } from '../engine/spriteAtlasEngine';
import { getCachedMascotClip, getClipOrPlaceholder } from '../data/mascotSets/catalog';
import { catSfxEngine } from '../utils/catSfxEngine';

interface PeekABooEdgeDemoProps {
  loadedClips: Readonly<Record<string, BakedAnimationClip>>;
  onEnsureClipIds?: (clipIds: string[]) => Promise<void> | void;
  coatColor: string | null;
}

const EDGE_HINTS = [
  {
    title: 'Rapid-click overload Easter egg',
    body: 'Tap the cat 5 times quickly on the Live Stage to trigger the 60fps Dizzy Wobble reaction.',
  },
  {
    title: '60fps smooth cubic curves',
    body: 'Every emote and new clip exports corner-preserving Cubic Beziers with rim-locked cel shading.',
  },
  {
    title: 'Drop-in edge notification cue',
    body: 'Mount the Peek-a-Boo clip flush against any drawer, hint card, or onboarding tooltip.',
  },
] as const;

/**
 * Interactive Peek-a-Boo Edge Hint Demo:
 * The 60fps `cat-peek-a-boo` mascot leans smoothly out from behind the left or right
 * edge of an interactive hint panel with twitching ears to guide the user's eye.
 */
export const PeekABooEdgeDemo = memo(function PeekABooEdgeDemo({
  loadedClips,
  onEnsureClipIds,
  coatColor,
}: PeekABooEdgeDemoProps) {
  const [isVisible, setIsVisible] = useState<boolean>(true);
  const [edge, setEdge] = useState<'left' | 'right'>('left');
  const [hintIdx, setHintIdx] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasCacheRef = useRef<VectorSpriteAtlasCache | null>(null);
  if (!atlasCacheRef.current) atlasCacheRef.current = new VectorSpriteAtlasCache(4);

  const propsRef = useRef({ loadedClips, coatColor, isVisible, edge });
  propsRef.current = { loadedClips, coatColor, isVisible, edge };

  const animRef = useRef({
    frameIdx: 0,
    frameAccum: 0,
    slideT: 0,
  });

  useEffect(() => {
    onEnsureClipIds?.(['cat-peek-a-boo']);
  }, [onEnsureClipIds]);

  const handleTriggerHint = () => {
    onEnsureClipIds?.(['cat-peek-a-boo']);
    catSfxEngine.play('peek');
    animRef.current.frameIdx = 0;
    animRef.current.frameAccum = 0;
    animRef.current.slideT = 0;
    setIsVisible(true);
  };

  const handleNextHint = () => {
    onEnsureClipIds?.(['cat-peek-a-boo']);
    catSfxEngine.play('peek');
    animRef.current.frameIdx = 0;
    animRef.current.frameAccum = 0;
    setHintIdx((prev) => (prev + 1) % EDGE_HINTS.length);
    setIsVisible(true);
  };

  const handleDismiss = () => {
    catSfxEngine.play('click');
    setIsVisible(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 136;
    const h = 118;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(50, Math.max(0, now - lastTime));
      lastTime = now;
      const dtSec = dtMs / 1000;

      const { loadedClips: clips, coatColor: coat, isVisible: visible, edge: curEdge } =
        propsRef.current;
      const anim = animRef.current;

      const targetSlide = visible ? 1 : 0;
      const blend = 1 - Math.exp(-dtMs / 120);
      anim.slideT += (targetSlide - anim.slideT) * blend;

      const clip =
        clips['cat-peek-a-boo'] ??
        getCachedMascotClip('cat-peek-a-boo') ??
        getClipOrPlaceholder('cat-peek-a-boo', clips);

      const ctx = canvas.getContext('2d');
      if (ctx && clip) {
        const fps = Math.max(1, clip.fps || 60);
        const total = Math.max(1, clip.frames.length);
        if (visible || anim.slideT > 0.02) {
          anim.frameAccum += dtSec * fps;
          if (anim.frameAccum >= 1) {
            const steps = Math.floor(anim.frameAccum);
            anim.frameAccum -= steps;
            anim.frameIdx = (anim.frameIdx + steps) % total;
          }
        }

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (anim.slideT > 0.01) {
          const atlas = atlasCacheRef.current!.getOrCompile(clip, {
            logicalCellWidth: 184,
            coatColor: coat,
            includeShadow: false,
            includeProp: true,
            dpr: Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5)),
          });

          const catW = 148;
          const catH = Math.round(catW * (150 / 240));
          // Align viewBox wall seam (x=74) flush against the card border so the cat genuinely leans out from behind the edge
          const hiddenShift = (1 - anim.slideT) * 58;
          const anchorX = curEdge === 'left' ? 28 - hiddenShift : w - 28 + hiddenShift;
          const anchorY = h - 8;

          drawAtlasFrame(ctx, atlas, anim.frameIdx, {
            anchorX,
            anchorY,
            widthPx: catW,
            heightPx: catH,
            flipX: curEdge === 'right',
          });
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const activeHint = EDGE_HINTS[hintIdx];

  return (
    <section
      aria-label="Peek-a-Boo edge hint demo"
      data-testid="peekaboo-demo"
      data-visible={isVisible ? 'true' : 'false'}
      data-edge={edge}
      data-hint-index={hintIdx}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-semibold text-slate-900">Peek-a-Boo Edge Hint</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-500">
            {isVisible ? `Hint ${hintIdx + 1}/${EDGE_HINTS.length} · 60fps` : 'Dismissed'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
            role="group"
            aria-label="Peek edge side"
          >
            {(['left', 'right'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => {
                  setEdge(side);
                  setIsVisible(true);
                  catSfxEngine.play('peek');
                }}
                aria-pressed={edge === side}
                data-testid={`peekaboo-edge-${side}`}
                className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors capitalize cursor-pointer ${
                  edge === side
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {side}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleTriggerHint}
            data-testid="peekaboo-trigger-btn"
            className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Trigger Hint
          </button>
          <button
            type="button"
            onClick={handleNextHint}
            data-testid="peekaboo-next-btn"
            className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Next
          </button>
        </div>
      </div>

      {/* Edge-clipped Hint Panel */}
      <div className="p-4 flex-1 flex items-center bg-white">
        <div
          className={`relative w-full min-h-[152px] rounded-lg border border-slate-200 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] bg-slate-50/40 overflow-hidden flex items-center ${
            edge === 'left' ? 'pl-[124px] pr-4' : 'pl-4 pr-[124px]'
          } py-4 transition-all duration-200`}
        >
          {/* Clipped Edge Cat */}
          <div
            className={`absolute bottom-0 w-[136px] h-[118px] pointer-events-none ${
              edge === 'left' ? 'left-0' : 'right-0'
            }`}
          >
            <canvas
              ref={canvasRef}
              className="w-full h-full block"
              aria-label="Peek-a-Boo cat leaning from panel edge"
            />
          </div>

          {/* Hint Content */}
          {isVisible ? (
            <div className="w-full flex items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span data-testid="peekaboo-hint-title">{activeHint.title}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">{activeHint.body}</p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss hint"
                data-testid="peekaboo-dismiss-btn"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="w-full text-center space-y-1.5">
              <p className="text-xs text-slate-500">
                Hint tucked away. Click <span className="font-medium text-slate-700">Trigger Hint</span> to summon the cat from the {edge} edge.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
