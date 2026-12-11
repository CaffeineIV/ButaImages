import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILTIN_LECTURE_PAGES,
  LECTURE_REQUIRED_CLIP_IDS,
  commandClickCat,
  commandCompanionBreak,
  commandGoToHotspot,
  commandHoverCat,
  createInitialLectureCompanionState,
  isAerialCompanionActivity,
  parseCustomLectureNotes,
  stepLectureCompanion,
  type CompanionActivity,
  type CompanionBreakKind,
  type CompanionMode,
  type LectureCompanionState,
  type LecturePageSpec,
} from '../engine/lectureGuideEngine';
import type { BakedAnimationClip, PoseHoldZone } from '../engine/animationSetBaker';
import { getCachedMascotClip, loadMascotClips } from '../data/mascotSets/catalog';
import { VectorSpriteAtlasCache, drawAtlasFrame } from '../engine/spriteAtlasEngine';
import { SakugaVfxEngine } from '../engine/sakugaVfx';
import { getPoseHoldRateMul } from './mascot/MascotController';
import { Volume2, VolumeX } from './icons';
import { catSfxEngine, mapLectureBreakToSfx } from '../utils/catSfxEngine';

interface FloatingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'sparkle' | 'heart' | 'zzz' | 'ring';
  size: number;
  color: string;
}

interface CompanionUiSnapshot {
  activeHotspotIndex: number;
  activity: CompanionActivity;
  clipId: string;
  mode: CompanionMode;
  autoAdvance: boolean;
  isHovered: boolean;
  bubbleText: string;
  xPct: number;
  yPct: number;
  facing: 'left' | 'right';
}

function toUiSnap(s: LectureCompanionState): CompanionUiSnapshot {
  return {
    activeHotspotIndex: s.activeHotspotIndex,
    activity: s.activity,
    clipId: s.clipId,
    mode: s.mode,
    autoAdvance: s.autoAdvance,
    isHovered: s.isHovered,
    bubbleText: s.bubbleText,
    xPct: Math.round(s.xPct * 2) / 2,
    yPct: Math.round(s.yPct * 2) / 2,
    facing: s.facing,
  };
}

function sameUiSnap(a: CompanionUiSnapshot, b: CompanionUiSnapshot): boolean {
  return (
    a.activeHotspotIndex === b.activeHotspotIndex &&
    a.activity === b.activity &&
    a.clipId === b.clipId &&
    a.mode === b.mode &&
    a.autoAdvance === b.autoAdvance &&
    a.isHovered === b.isHovered &&
    a.bubbleText === b.bubbleText &&
    Math.abs(a.xPct - b.xPct) < 1.2 &&
    Math.abs(a.yPct - b.yPct) < 1.2 &&
    a.facing === b.facing
  );
}

function formatActivityLabel(activity: CompanionActivity): string {
  switch (activity) {
    case 'traveling-walk':
      return 'Walking to point';
    case 'traveling-float':
      return 'Floating to diagram';
    case 'explaining-idle':
      return 'Pointing & explaining';
    case 'explaining-float':
      return 'Hovering & pointing';
    case 'relax-idle':
      return 'Floating idle';
    case 'relax-curl-up':
      return 'Curling up';
    case 'relax-nap':
      return 'Napping on margin';
    case 'relax-wake':
      return 'Waking up';
    case 'relax-stretch':
      return 'Big relief stretch';
    case 'relax-groom':
      return 'Grooming break';
    case 'relax-yarn':
      return 'Playing with yarn';
    case 'relax-study':
      return 'Studying textbook';
    case 'react-float-play':
      return 'Float play cheer';
    case 'react-float-stretch':
      return 'Diagonal float stretch';
    case 'react-float-twirl':
      return 'Zero-G joy twirl';
    case 'react-belly-rub':
      return 'Belly rub purr';
    case 'react-bat-swat':
      return 'Playful paw boop';
    case 'react-curious':
      return 'Curious head tilt';
    case 'react-purr':
      return 'Happy purr & knead';
    case 'react-startled':
      return 'Startled pop-quiz hop';
  }
}

/**
 * Interactive Medical Diagram 1: Alveolar Gas Exchange & Capillary Hemoglobin Loading
 */
function AlveolusDiagramSvg({
  po2MmHg,
  activeHotspotId,
}: {
  po2MmHg: number;
  activeHotspotId: string;
}) {
  // Approximate Hill equation SaO2% from Alveolar PO2
  const satPct = Math.round((Math.pow(po2MmHg, 2.7) / (Math.pow(po2MmHg, 2.7) + Math.pow(27, 2.7))) * 100);
  const flowOpacity = Math.max(0.35, Math.min(1, (po2MmHg - 40) / 80));
  const oxyColor = po2MmHg < 75 ? '#D97706' : '#0284C7';
  const rbcColor = po2MmHg < 75 ? '#B45309' : '#DC2626';

  return (
    <svg
      viewBox="0 0 640 270"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`Interactive alveolar gas exchange diagram at PO2 ${po2MmHg} mmHg`}
    >
      <defs>
        <linearGradient id="alv-air" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F0F9FF" />
          <stop offset="100%" stopColor="#E0F2FE" />
        </linearGradient>
        <linearGradient id="cap-blood" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#6366F1" stopOpacity="0.22" />
          <stop offset="52%" stopColor="#EC4899" stopOpacity="0.22" />
          <stop offset="100%" stopColor={rbcColor} stopOpacity="0.28" />
        </linearGradient>
      </defs>

      {/* Subtle clinical grid backdrop */}
      <rect x="0" y="0" width="640" height="270" rx="10" fill="#F8FAFC" />
      <g stroke="#E2E8F0" strokeWidth="0.7" opacity="0.6">
        <line x1="0" y1="54" x2="640" y2="54" />
        <line x1="0" y1="108" x2="640" y2="108" />
        <line x1="0" y1="162" x2="640" y2="162" />
        <line x1="0" y1="216" x2="640" y2="216" />
      </g>

      {/* Alveolar Sac (Left/Center-Top) */}
      <path
        d="M 210 22 L 210 56 C 148 64 114 108 124 156 C 134 202 184 226 244 218 C 304 210 340 168 332 118 C 326 82 296 60 258 56 L 258 22 Z"
        fill="url(#alv-air)"
        stroke={activeHotspotId === 'alveolar-sac' ? '#0284C7' : '#64748B'}
        strokeWidth={activeHotspotId === 'alveolar-sac' ? 3 : 2}
      />
      {/* Surfactant inner film */}
      <path
        d="M 218 64 C 162 72 132 112 140 152 C 148 190 190 210 242 204 C 292 198 322 162 316 120 C 310 86 282 68 250 64"
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2.5"
        strokeDasharray="6 5"
      />
      <text x="172" y="106" fontSize="12" fontWeight="700" fill="#0F172A">
        ALVEOLAR LUMEN
      </text>
      <text x="172" y="124" fontSize="11" fontFamily="monospace" fill="#0369A1">
        PAO₂ = {po2MmHg} mmHg
      </text>
      <text x="172" y="140" fontSize="10.5" fontFamily="monospace" fill="#475569">
        PACO₂ = 40 mmHg
      </text>

      {/* Type II Surfactant Cell */}
      <ellipse cx="164" cy="176" rx="18" ry="12" fill="#BAE6FD" stroke="#0284C7" strokeWidth="1.5" />
      <text x="150" y="180" fontSize="8.5" fontWeight="700" fill="#0369A1">
        Type II
      </text>

      {/* Fused 0.5um Blood-Gas Membrane Zone */}
      <rect
        x="336"
        y="92"
        width="26"
        height="112"
        rx="6"
        fill={activeHotspotId === 'diffusion-barrier' ? '#FEF3C7' : '#F1F5F9'}
        stroke={activeHotspotId === 'diffusion-barrier' ? '#D97706' : '#94A3B8'}
        strokeWidth={activeHotspotId === 'diffusion-barrier' ? 2.5 : 1.5}
      />
      <text
        x="349"
        y="150"
        fontSize="9.5"
        fontWeight="700"
        fill="#334155"
        textAnchor="middle"
        transform="rotate(-90 349 150)"
      >
        0.5 µm MEMBRANE
      </text>

      {/* O2 Diffusion Arrows (Alveolus -> Capillary) */}
      <g opacity={flowOpacity}>
        <line x1="306" y1="126" x2="394" y2="126" stroke={oxyColor} strokeWidth="3" strokeLinecap="round" />
        <polygon points="396,126 385,120 385,132" fill={oxyColor} />
        <text x="348" y="116" fontSize="10.5" fontWeight="700" fill={oxyColor} textAnchor="middle">
          O₂ →
        </text>
      </g>

      {/* CO2 Diffusion Arrow (Capillary -> Alveolus) */}
      <g>
        <line x1="396" y1="176" x2="308" y2="176" stroke="#6366F1" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="4 3" />
        <polygon points="304,176 315,170 315,182" fill="#6366F1" />
        <text x="350" y="194" fontSize="10" fontWeight="700" fill="#4F46E5" textAnchor="middle">
          ← CO₂
        </text>
      </g>

      {/* Pulmonary Capillary Tube (Right) */}
      <path
        d="M 382 48 C 430 48 456 78 456 122 L 456 180 C 456 218 486 236 568 236 L 616 236 L 616 196 L 560 196 C 516 196 498 182 498 148 L 498 108 C 498 60 462 18 382 18 Z"
        fill="url(#cap-blood)"
        stroke={activeHotspotId === 'capillary-oxygenation' ? '#DC2626' : '#64748B'}
        strokeWidth={activeHotspotId === 'capillary-oxygenation' ? 2.8 : 1.8}
      />

      {/* Red Blood Cells transitioning from Deoxygenated (indigo-rose) to Oxygenated (crimson) */}
      <g>
        <ellipse cx="436" cy="64" rx="14" ry="8" fill="#6366F1" stroke="#312E81" strokeWidth="1.2" transform="rotate(32 436 64)" />
        <ellipse cx="476" cy="126" rx="14" ry="8" fill="#A855F7" stroke="#581C87" strokeWidth="1.2" transform="rotate(86 476 126)" />
        <ellipse cx="484" cy="182" rx="14" ry="8" fill="#E11D48" stroke="#881337" strokeWidth="1.2" transform="rotate(52 484 182)" />
        <ellipse cx="556" cy="216" rx="15" ry="8.5" fill={rbcColor} stroke="#7F1D1D" strokeWidth="1.2" />
      </g>

      {/* Capillary Labels */}
      <text x="488" y="42" fontSize="10.5" fontWeight="700" fill="#4338CA">
        Venous In (PvO₂ 40)
      </text>
      <text x="518" y="166" fontSize="11" fontWeight="700" fill="#0F172A">
        Arterial Out
      </text>
      <text x="518" y="182" fontSize="10.5" fontFamily="monospace" fill={rbcColor}>
        SaO₂ ≈ {satPct}%
      </text>
    </svg>
  );
}

/**
 * Interactive Medical Diagram 2: Sandwich ELISA Antigen-Antibody Capture & Signal
 */
function ElisaDiagramSvg({
  antigenLoad,
  activeHotspotId,
}: {
  antigenLoad: number;
  activeHotspotId: string;
}) {
  const complexes = antigenLoad < 25 ? 1 : antigenLoad < 65 ? 2 : 3;
  const absorbance = Math.min(2.4, (antigenLoad / 50) * 1.15).toFixed(2);
  const signalColor = antigenLoad >= 85 ? '#D97706' : '#0284C7';

  return (
    <svg
      viewBox="0 0 640 270"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={`Interactive sandwich ELISA assay diagram at antigen concentration ${antigenLoad} ng/mL`}
    >
      <rect x="0" y="0" width="640" height="270" rx="10" fill="#F8FAFC" />

      {/* Microplate Well Floor */}
      <path
        d="M 76 58 L 76 226 C 76 236 84 242 94 242 L 546 242 C 556 242 564 236 564 226 L 564 58"
        fill="#FFFFFF"
        stroke="#94A3B8"
        strokeWidth="2.5"
      />
      <rect
        x="82"
        y="224"
        width="476"
        height="14"
        rx="4"
        fill={activeHotspotId === 'capture-antibody' ? '#DBEAFE' : '#E2E8F0'}
      />
      <text x="320" y="258" fontSize="10.5" fontWeight="700" fill="#475569" textAnchor="middle">
        POLYSTYRENE MICROPLATE WELL · CAPTURE SURFACE
      </text>

      {/* Render 3 Capture Antibody Positions (1..3 bound based on antigenLoad slider) */}
      {[185, 320, 455].map((cx, idx) => {
        const isBound = idx < complexes;
        return (
          <g key={cx}>
            {/* Capture Antibody (Y-shaped) */}
            <path
              d={`M ${cx} 224 L ${cx} 192 M ${cx} 192 L ${cx - 18} 170 M ${cx} 192 L ${cx + 18} 170`}
              fill="none"
              stroke={activeHotspotId === 'capture-antibody' ? '#0284C7' : '#334155'}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {isBound && (
              <>
                {/* Captured Target Antigen */}
                <circle
                  cx={cx}
                  cy={158}
                  r="14"
                  fill="#F97316"
                  stroke={activeHotspotId === 'antigen-sandwich' ? '#9A3412' : '#C2410C'}
                  strokeWidth={activeHotspotId === 'antigen-sandwich' ? 3 : 1.8}
                />
                <text x={cx} y={162} fontSize="9.5" fontWeight="700" fill="#FFFFFF" textAnchor="middle">
                  Ag
                </text>

                {/* Detection Antibody (inverted Y on top) */}
                <path
                  d={`M ${cx - 16} 144 L ${cx} 124 L ${cx + 16} 144 M ${cx} 124 L ${cx} 96`}
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth="4"
                  strokeLinecap="round"
                />

                {/* HRP Enzyme Badge */}
                <circle
                  cx={cx}
                  cy={84}
                  r="12"
                  fill={signalColor}
                  stroke={activeHotspotId === 'substrate-signal' ? '#0F172A' : '#FFFFFF'}
                  strokeWidth="2"
                />
                <text x={cx} y={87} fontSize="8" fontWeight="700" fill="#FFFFFF" textAnchor="middle">
                  HRP
                </text>

                {/* Chromogenic Signal Rays */}
                <g stroke={signalColor} strokeWidth="2" strokeLinecap="round" opacity="0.8">
                  <line x1={cx} y1="64" x2={cx} y2="52" />
                  <line x1={cx - 16} y1="70" x2={cx - 24} y2="62" />
                  <line x1={cx + 16} y1="70" x2={cx + 24} y2="62" />
                </g>
              </>
            )}
          </g>
        );
      })}

      {/* Assay Readout Box */}
      <rect x="448" y="18" width="174" height="54" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
      <text x="460" y="38" fontSize="10" fontWeight="700" fill="#475569">
        SPECTROPHOTOMETER
      </text>
      <text x="460" y="58" fontSize="12" fontFamily="monospace" fontWeight="700" fill={signalColor}>
        A₄₅₀ = {absorbance} OD
      </text>
    </svg>
  );
}

export const LectureGuideView = memo(function LectureGuideView() {
  const [pages, setPages] = useState<LecturePageSpec[]>(() => [...BUILTIN_LECTURE_PAGES]);
  const [pageIdx, setPageIdx] = useState(0);
  const currentPage = pages[pageIdx] ?? pages[0];
  const [paramValue, setParamValue] = useState<number>(currentPage.paramDefault);

  const [loadedClips, setLoadedClips] = useState<Record<string, BakedAnimationClip>>(() => {
    const map: Record<string, BakedAnimationClip> = {};
    for (const id of LECTURE_REQUIRED_CLIP_IDS) {
      const cached = getCachedMascotClip(id);
      if (cached) map[id] = cached;
    }
    return map;
  });

  const companionRef = useRef<LectureCompanionState>(
    createInitialLectureCompanionState(BUILTIN_LECTURE_PAGES),
  );
  const [uiSnap, setUiSnap] = useState<CompanionUiSnapshot>(() => toUiSnap(companionRef.current));
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [sfxEnabled, setSfxEnabled] = useState(() => catSfxEngine.isEnabled());

  useEffect(() => catSfxEngine.subscribe(setSfxEnabled), []);

  const pdfDeskRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitBtnRef = useRef<HTMLButtonElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const atlasCacheRef = useRef<VectorSpriteAtlasCache | null>(null);
  const vfxRef = useRef<SakugaVfxEngine | null>(null);
  const particlesRef = useRef<FloatingParticle[]>([]);
  const stageSizeRef = useRef({ width: 720, height: 780 });

  if (!atlasCacheRef.current) atlasCacheRef.current = new VectorSpriteAtlasCache(24);
  if (!vfxRef.current) vfxRef.current = new SakugaVfxEngine();

  // Eagerly load all Lecture Guide companion clips on mount
  useEffect(() => {
    let cancelled = false;
    loadMascotClips(LECTURE_REQUIRED_CLIP_IDS)
      .then((clips) => {
        if (!cancelled) {
          setLoadedClips((prev) => ({ ...prev, ...clips }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const clipMeta = useMemo(() => {
    const out: Record<string, { frameCount: number; fps: number; poseHolds?: PoseHoldZone[] }> = {};
    for (const [id, clip] of Object.entries(loadedClips)) {
      out[id] = { frameCount: clip.frames.length, fps: clip.fps, poseHolds: clip.poseHolds };
    }
    return out;
  }, [loadedClips]);

  const latestRef = useRef({ currentPage, loadedClips, clipMeta });
  latestRef.current = { currentPage, loadedClips, clipMeta };

  const syncUi = useCallback((next: LectureCompanionState) => {
    const snap = toUiSnap(next);
    setUiSnap((prev) => (sameUiSnap(prev, snap) ? prev : snap));
  }, []);

  // Spawn lightweight custom sparkles / hearts / Zzz / hover rings directly on the overlay canvas
  const emitParticles = useCallback(
    (
      type: 'hover-halo' | 'click-burst' | 'float-sparkle' | 'nap-zzz' | 'point-ping' | 'walk-puff',
      x: number,
      y: number,
      facing: 'left' | 'right',
    ) => {
      const list = particlesRef.current;
      const vfx = vfxRef.current;
      if (type === 'click-burst') {
        vfx?.triggerFloatLeapRecoil(x, y - 22);
        for (let i = 0; i < 10; i++) {
          const ang = (Math.PI * 2 * i) / 10 + (i % 2) * 0.2;
          const spd = 45 + (i % 3) * 28;
          list.push({
            x,
            y: y - 28,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 18,
            life: 0,
            maxLife: 0.72,
            kind: i % 3 === 0 ? 'heart' : 'sparkle',
            size: i % 3 === 0 ? 7.5 : 5.5,
            color: i % 2 === 0 ? '#6366F1' : '#38BDF8',
          });
        }
        list.push({
          x,
          y: y - 26,
          vx: 0,
          vy: 0,
          life: 0,
          maxLife: 0.48,
          kind: 'ring',
          size: 16,
          color: '#6366F1',
        });
      } else if (type === 'hover-halo') {
        for (let i = 0; i < 4; i++) {
          const ang = (Math.PI * 2 * i) / 4 + performance.now() * 0.002;
          list.push({
            x: x + Math.cos(ang) * 26,
            y: y - 34 + Math.sin(ang) * 18,
            vx: Math.cos(ang) * 14,
            vy: -22 - i * 4,
            life: 0,
            maxLife: 0.62,
            kind: 'sparkle',
            size: 4.5,
            color: '#818CF8',
          });
        }
      } else if (type === 'float-sparkle') {
        const dir = facing === 'right' ? 1 : -1;
        vfx?.triggerFloatCloud(x - dir * 16, y - 20, dir * 34, 0, true);
        list.push({
          x: x - dir * 18,
          y: y - 24,
          vx: -dir * 16,
          vy: -12,
          life: 0,
          maxLife: 0.55,
          kind: 'sparkle',
          size: 4.2,
          color: '#38BDF8',
        });
      } else if (type === 'nap-zzz') {
        list.push({
          x: x + 12,
          y: y - 42,
          vx: 10,
          vy: -22,
          life: 0,
          maxLife: 1.45,
          kind: 'zzz',
          size: 11,
          color: '#64748B',
        });
      } else if (type === 'point-ping') {
        list.push({
          x,
          y,
          vx: 0,
          vy: 0,
          life: 0,
          maxLife: 0.6,
          kind: 'ring',
          size: 12,
          color: '#0284C7',
        });
      } else if (type === 'walk-puff') {
        const dir = facing === 'right' ? 1 : -1;
        vfx?.triggerDashPuff(x, y, dir, false);
      }
      if (list.length > 72) {
        list.splice(0, list.length - 72);
      }
    },
    [],
  );

  // Keep canvas sized cleanly to the PDF document surface
  useEffect(() => {
    const el = pdfDeskRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    const resize = () => {
      const w = Math.max(320, Math.round(el.clientWidth));
      const h = Math.max(460, Math.round(el.clientHeight));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      stageSizeRef.current = { width: w, height: h };
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Main 60fps companion animation & VFX canvas loop (zero React re-renders per frame!)
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.min(64, Math.max(0, now - lastTs));
      lastTs = now;
      const dtSec = dtMs / 1000;

      const { currentPage: page, loadedClips: clips, clipMeta: meta } = latestRef.current;
      const { width: W, height: H } = stageSizeRef.current;

      const next = stepLectureCompanion(companionRef.current, dtMs, page, meta);
      companionRef.current = next;
      syncUi(next);

      for (const pulse of next.lastVfxPulses) {
        emitParticles(pulse.type, (pulse.xPct / 100) * W, (pulse.yPct / 100) * H, pulse.facing);
      }

      const vfx = vfxRef.current;
      vfx?.step(dtSec);

      // Update custom floating particles
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dtSec;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
      }

      // Render canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const dpr = canvas.width / Math.max(1, W);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        const catX = (next.xPct / 100) * W;
        const catY = (next.yPct / 100) * H + next.bobPx;
        const isAerial = isAerialCompanionActivity(next.activity);

        // 1. Subtle pointer guide beam from cat toward the active lecture hotspot when pointing
        const activeSpot = page.hotspots[next.activeHotspotIndex];
        if (
          activeSpot &&
          (next.activity === 'explaining-idle' || next.activity === 'explaining-float')
        ) {
          const tx = (activeSpot.targetXPct / 100) * W;
          const ty = (activeSpot.targetYPct / 100) * H;
          const pawX = catX + (next.facing === 'right' ? 32 : -32);
          const pawY = catY - 38;
          ctx.save();
          ctx.setLineDash([4, 5]);
          ctx.strokeStyle = 'rgba(2, 132, 199, 0.42)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(pawX, pawY);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.restore();
        }

        // 2. Soft radiant hover halo when user hovers the Eyeless Cat!
        if (next.hoverEnergy > 0.02) {
          ctx.save();
          const pulseScale = 1 + Math.sin(now * 0.009) * 0.06;
          const r = 46 * pulseScale * next.hoverEnergy;
          const grad = ctx.createRadialGradient(catX, catY - 36, 6, catX, catY - 36, r);
          grad.addColorStop(0, `rgba(99, 102, 241, ${0.22 * next.hoverEnergy})`);
          grad.addColorStop(1, 'rgba(99, 102, 241, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(catX, catY - 36, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 3. Soft contact shadow (gentle oval directly under paws when grounded, softer smaller when hovering)
        ctx.save();
        ctx.fillStyle = isAerial ? 'rgba(99, 102, 241, 0.12)' : 'rgba(15, 23, 42, 0.11)';
        ctx.beginPath();
        ctx.ellipse(
          catX,
          catY + (isAerial ? 10 : 1),
          isAerial ? 26 : 34,
          isAerial ? 5.5 : 7,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();

        // 4. Draw Sakuga background VFX behind cat
        vfx?.draw(ctx, 'back');

        // 5. Blit HiDPI pure-vector Eyeless Cat sprite frame
        const clip = clips[next.clipId] ?? clips['cat-floating'] ?? clips['cat-idle-pointing'];
        if (clip && atlasCacheRef.current) {
          const atlas = atlasCacheRef.current.getOrCompile(clip, {
            logicalCellWidth: 164,
            coatColor: null,
            includeShadow: false,
            includeProp: true,
            dpr: Math.max(1, Math.min(1.5, window.devicePixelRatio || 1.5)),
          });
          const catW = 118;
          const catH = Math.round(catW * (150 / 240));
          const hoverBoost = 1 + next.hoverEnergy * 0.09;
          const holdRate = getPoseHoldRateMul(clip, next.frameIndex);
          const sighWave = holdRate < 0.78 ? Math.sin(now * 0.0042) : 0;
          const sighStretchX = holdRate < 0.78 ? 1 + (1 - holdRate) * 0.045 * (0.55 + 0.45 * sighWave) : 1;
          const sighStretchY = holdRate < 0.78 ? 1 + (1 - holdRate) * 0.032 * (0.5 + 0.5 * sighWave) : 1;
          const scaleX = (vfx?.scaleXSpring.v ?? 1) * hoverBoost * sighStretchX;
          const scaleY = (vfx?.scaleYSpring.v ?? 1) * (1 + next.hoverEnergy * 0.06) * sighStretchY;
          drawAtlasFrame(ctx, atlas, next.frameIndex, {
            anchorX: catX,
            anchorY: catY,
            widthPx: catW,
            heightPx: catH,
            flipX: next.facing === 'left',
            rotationDeg: next.bankDeg,
            scaleX,
            scaleY,
            alpha: 1,
          });
        }

        vfx?.draw(ctx, 'front');

        // 6. Render foreground sparkles, hearts, Zzz, and expanding rings
        for (const p of particles) {
          const u = p.life / p.maxLife;
          const alpha = 1 - u;
          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          if (p.kind === 'ring') {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2.2 * (1 - u * 0.6);
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size + u * 34, 0, Math.PI * 2);
            ctx.stroke();
          } else if (p.kind === 'sparkle') {
            ctx.fillStyle = p.color;
            ctx.translate(p.x, p.y);
            ctx.beginPath();
            const s = p.size * (1 - u * 0.3);
            ctx.moveTo(0, -s);
            ctx.quadraticCurveTo(0, 0, s, 0);
            ctx.quadraticCurveTo(0, 0, 0, s);
            ctx.quadraticCurveTo(0, 0, -s, 0);
            ctx.quadraticCurveTo(0, 0, 0, -s);
            ctx.fill();
          } else if (p.kind === 'heart') {
            ctx.fillStyle = '#EC4899';
            ctx.translate(p.x, p.y);
            const s = p.size * 0.55;
            ctx.beginPath();
            ctx.moveTo(0, s);
            ctx.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.8, -s * 1.5, 0, -s * 0.5);
            ctx.bezierCurveTo(s * 0.8, -s * 1.5, s * 1.6, -s * 0.2, 0, s);
            ctx.fill();
          } else if (p.kind === 'zzz') {
            ctx.fillStyle = p.color;
            ctx.font = `700 ${Math.round(p.size + u * 4)}px sans-serif`;
            ctx.fillText('z', p.x, p.y);
          }
          ctx.restore();
        }

        // 7. Position accessible interactive hit button & speech bubble directly via transform (0 React rerenders!)
        if (hitBtnRef.current) {
          hitBtnRef.current.style.transform = `translate3d(${Math.round(catX - 48)}px, ${Math.round(catY - 76)}px, 0)`;
        }
        if (bubbleRef.current) {
          const bw = bubbleRef.current.offsetWidth || 228;
          const bh = bubbleRef.current.offsetHeight || 84;
          const rawLeft = next.facing === 'right' ? catX - 24 : catX - bw + 24;
          const clampedLeft = Math.max(12, Math.min(W - bw - 12, rawLeft));
          const aboveTop = catY - 82 - bh;
          const clampedTop =
            aboveTop >= 12
              ? aboveTop
              : Math.min(H - bh - 12, catY + 16);
          bubbleRef.current.style.transform = `translate3d(${Math.round(clampedLeft)}px, ${Math.round(clampedTop)}px, 0)`;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [emitParticles, syncUi]);

  const handleSelectPage = useCallback(
    (idx: number) => {
      const nextPage = pages[idx];
      if (!nextPage) return;
      setPageIdx(idx);
      setParamValue(nextPage.paramDefault);
      const nextState = commandGoToHotspot(
        { ...companionRef.current, pageIndex: idx },
        nextPage,
        0,
      );
      companionRef.current = nextState;
      syncUi(nextState);
    },
    [pages, syncUi],
  );

  const handleSelectHotspot = useCallback(
    (idx: number) => {
      catSfxEngine.play('chirrup');
      const nextState = commandGoToHotspot(
        { ...companionRef.current, mode: 'guided' },
        currentPage,
        idx,
      );
      companionRef.current = nextState;
      syncUi(nextState);
    },
    [currentPage, syncUi],
  );

  const handleStepPoint = useCallback(
    (delta: number) => {
      const len = Math.max(1, currentPage.hotspots.length);
      const nextIdx = (companionRef.current.activeHotspotIndex + delta + len) % len;
      handleSelectHotspot(nextIdx);
    },
    [currentPage.hotspots.length, handleSelectHotspot],
  );

  const handleModeChange = useCallback(
    (mode: CompanionMode) => {
      catSfxEngine.play('click');
      const next: LectureCompanionState = {
        ...companionRef.current,
        mode,
        autoAdvance: mode === 'guided' ? true : companionRef.current.autoAdvance,
      };
      companionRef.current =
        mode === 'free-roam' ? commandCompanionBreak(next, 'nap') : commandGoToHotspot(next, currentPage, next.activeHotspotIndex);
      syncUi(companionRef.current);
    },
    [currentPage, syncUi],
  );

  const handleToggleAutoAdvance = useCallback(() => {
    catSfxEngine.play('click');
    const next: LectureCompanionState = {
      ...companionRef.current,
      autoAdvance: !companionRef.current.autoAdvance,
    };
    companionRef.current = next;
    syncUi(next);
  }, [syncUi]);

  const handleBreak = useCallback(
    (kind: CompanionBreakKind) => {
      const cue = mapLectureBreakToSfx(kind);
      catSfxEngine.play(cue);
      void catSfxEngine.prefetchGeminiSfx(cue);
      const next = commandCompanionBreak(companionRef.current, kind);
      companionRef.current = next;
      syncUi(next);
    },
    [syncUi],
  );

  const handleHoverCat = useCallback(
    (hovered: boolean) => {
      const next = commandHoverCat(companionRef.current, hovered);
      companionRef.current = next;
      syncUi(next);
    },
    [syncUi],
  );

  const handleClickCat = useCallback(() => {
    const next = commandClickCat(companionRef.current);
    companionRef.current = next;
    syncUi(next);
    const cue =
      next.activity === 'react-purr' || next.activity === 'react-belly-rub'
        ? 'purr'
        : next.activity === 'react-curious'
          ? 'curious'
          : next.activity === 'react-startled'
            ? 'startled'
            : next.activity === 'react-float-play' ||
                next.activity === 'react-float-stretch' ||
                next.activity === 'react-float-twirl'
              ? 'float'
              : 'chirrup';
    catSfxEngine.play(cue);
    void catSfxEngine.prefetchGeminiSfx(cue);
  }, [syncUi]);

  const handleUploadNotes = useCallback(
    async (file: File) => {
      try {
        let text = '';
        if (file.name.toLowerCase().endsWith('.pdf')) {
          const buf = await file.arrayBuffer();
          const decoded = new TextDecoder('latin1').decode(buf);
          // Lightweight printable sentence extraction for simple PDFs
          const extracted = (decoded.match(/\(([A-Za-z0-9 ,.;:()/%-]{12,140})\)/g) ?? [])
            .map((s) => s.slice(1, -1))
            .join('\n');
          text =
            extracted.length > 40
              ? extracted
              : `Loaded PDF: ${file.name}\nKey diagram structure and clinical mechanisms highlighted for study review.\nClick any point to guide the Eyeless Cat tutor across your uploaded lecture notes.`;
        } else {
          text = await file.text();
        }
        const customPage = parseCustomLectureNotes(file.name, text);
        setPages((prev) => {
          const nextPages = [...prev, customPage];
          const newIdx = nextPages.length - 1;
          setPageIdx(newIdx);
          setParamValue(customPage.paramDefault);
          const nextState = commandGoToHotspot(
            { ...companionRef.current, pageIndex: newIdx },
            customPage,
            0,
          );
          companionRef.current = nextState;
          syncUi(nextState);
          return nextPages;
        });
        setUploadNotice(`Loaded "${file.name}" as interactive lecture sheet`);
        window.setTimeout(() => setUploadNotice(null), 3200);
      } catch {
        setUploadNotice('Could not read file — try a .txt, .md, or text-based .pdf lecture file.');
      }
    },
    [syncUi],
  );

  const activeHotspot =
    currentPage.hotspots[uiSnap.activeHotspotIndex] ?? currentPage.hotspots[0];

  // Explicit dual-coded status label per education guidelines (never color-only!)
  const paramStatus =
    currentPage.diagramKind === 'alveolus'
      ? paramValue < 75
        ? { symbol: '▼', text: 'HYPOXEMIC', color: 'text-amber-700 bg-amber-50 border-amber-200' }
        : { symbol: '●', text: 'NOMINAL', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' }
      : currentPage.diagramKind === 'elisa'
        ? paramValue >= 85
          ? { symbol: '▲', text: 'HIGH TITER', color: 'text-amber-700 bg-amber-50 border-amber-200' }
          : { symbol: '●', text: 'LINEAR RANGE', color: 'text-sky-700 bg-sky-50 border-sky-200' }
        : { symbol: '●', text: 'ACTIVE', color: 'text-indigo-700 bg-indigo-50 border-indigo-200' };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-4">
      {/* Compact Lecture Header & Page Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 leading-tight">
            Interactive Lecture PDF Guide
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Click any diagram callout or bullet point — hover or click the Eyeless Cat for interactive study-break reactions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Lecture PDF pages"
            className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/80"
          >
            {pages.map((pg, idx) => (
              <button
                key={pg.id}
                type="button"
                role="tab"
                aria-selected={idx === pageIdx}
                data-testid={`lecture-page-tab-${idx}`}
                onClick={() => handleSelectPage(idx)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  idx === pageIdx
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Page {idx + 1}: {pg.courseCode}
              </button>
            ))}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadNotes(f);
              e.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Upload PDF / Notes
          </button>
        </div>
      </div>

      {uploadNotice && (
        <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-[12px] font-medium text-indigo-800">
          {uploadNotice}
        </div>
      )}

      {/* Two-Zone Balanced Educational Layout: 68% Interactive PDF Sheet | 32% Concept & Companion Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT ZONE: PDF Document Sheet + Live Roaming Eyeless Cat Canvas Overlay */}
        <section
          aria-label="Interactive lecture PDF document"
          className="lg:col-span-8 rounded-2xl bg-slate-200/65 p-3 sm:p-5 border border-slate-200/90"
        >
          <div
            ref={pdfDeskRef}
            data-testid="lecture-pdf-sheet"
            data-activity={uiSnap.activity}
            data-clip-id={uiSnap.clipId}
            className="relative bg-white rounded-xl border border-slate-200 shadow-sm min-h-[700px] sm:min-h-[740px] px-6 sm:px-10 py-7 overflow-hidden select-none"
          >
            {/* PDF Academic Masthead */}
            <header className="flex items-baseline justify-between border-b border-slate-200 pb-3.5 mb-5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                  {currentPage.courseCode} · {currentPage.lectureNumber}
                </div>
                <h2 className="text-[20px] sm:text-[22px] font-semibold text-slate-900 tracking-tight mt-0.5">
                  {currentPage.title}
                </h2>
                <p className="text-[12.5px] text-slate-500 mt-0.5">{currentPage.subtitle}</p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                p. {pageIdx + 1} / {pages.length}
              </span>
            </header>

            {/* Interactive Medical Diagram Figure Box */}
            {currentPage.diagramKind !== 'custom-notes' ? (
              <figure className="relative rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 mb-6">
                <div className="flex items-center justify-between mb-2 px-1">
                  <figcaption className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Figure {pageIdx + 1}.1 — Interactive Physiological Diagram
                  </figcaption>
                  <span className="text-[11px] font-mono text-slate-500">
                    {currentPage.paramLabel}: {paramValue} {currentPage.paramUnit}
                  </span>
                </div>

                {currentPage.diagramKind === 'alveolus' ? (
                  <AlveolusDiagramSvg
                    po2MmHg={paramValue}
                    activeHotspotId={activeHotspot?.id ?? ''}
                  />
                ) : (
                  <ElisaDiagramSvg
                    antigenLoad={paramValue}
                    activeHotspotId={activeHotspot?.id ?? ''}
                  />
                )}
              </figure>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 mb-6">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 mb-2">
                  Extracted Key Points
                </div>
                <p className="text-[12.5px] text-slate-600">
                  Click any numbered note below to have the Eyeless Cat walk or float over and explain it.
                </p>
              </div>
            )}

            {/* Structured Lecture Clinical Notes & Bullet Points */}
            <div className="space-y-3 pl-20 sm:pl-24 pr-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Key Exam Concepts &amp; Clinical Notes
              </div>
              {currentPage.hotspots
                .filter((h) => h.category === 'concept' || currentPage.diagramKind === 'custom-notes')
                .map((spot) => {
                  const idx = currentPage.hotspots.findIndex((h) => h.id === spot.id);
                  const isActive = idx === uiSnap.activeHotspotIndex;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      data-testid={`lecture-note-${spot.id}`}
                      onClick={() => handleSelectHotspot(idx)}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-sky-50/75 border-sky-300'
                          : 'bg-white border-slate-200/80 hover:border-slate-300 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-semibold text-slate-900">
                          <span className="font-mono text-sky-700 mr-2">{spot.indexLabel}</span>
                          {spot.title}
                        </span>
                        {spot.formula && (
                          <span className="text-[11px] font-mono text-slate-600 shrink-0">
                            {spot.formula}
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-slate-600 leading-relaxed mt-1">
                        {spot.explanation}
                      </p>
                    </button>
                  );
                })}
            </div>

            {/* Interactive Diagram Callout Pins positioned directly over the PDF Sheet */}
            {currentPage.hotspots
              .filter((h) => h.category === 'diagram')
              .map((spot) => {
                const idx = currentPage.hotspots.findIndex((h) => h.id === spot.id);
                const isActive = idx === uiSnap.activeHotspotIndex;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    data-testid={`lecture-pin-${spot.id}`}
                    onClick={() => handleSelectHotspot(idx)}
                    style={{
                      left: `${spot.targetXPct}%`,
                      top: `${spot.targetYPct}%`,
                    }}
                    title={`Point ${spot.indexLabel}: ${spot.title}`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full text-[11px] font-mono font-bold flex items-center justify-center border-2 transition-transform cursor-pointer ${
                      isActive
                        ? 'bg-sky-600 text-white border-white shadow-md scale-110'
                        : 'bg-white/95 text-slate-800 border-sky-500 hover:scale-110 shadow-xs'
                    }`}
                  >
                    {spot.indexLabel}
                  </button>
                );
              })}

            {/* Hardware-Accelerated 60fps HiDPI Canvas Companion & Sakuga VFX Layer */}
            <canvas
              ref={canvasRef}
              data-testid="lecture-companion-canvas"
              className="absolute inset-0 w-full h-full pointer-events-none z-20 block"
            />

            {/* Compact Tutor Speech Bubble anchored cleanly near the cat */}
            <div
              ref={bubbleRef}
              data-testid="lecture-cat-bubble"
              className="absolute top-0 left-0 z-30 w-[228px] pointer-events-none will-change-transform"
            >
              <div className="rounded-xl bg-slate-900/92 text-white px-3 py-2 text-[11.5px] leading-snug shadow-lg border border-slate-700/80">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-sky-300 mb-0.5">
                  <span>{formatActivityLabel(uiSnap.activity)}</span>
                  {uiSnap.isHovered && <span className="text-indigo-300">Click me!</span>}
                </div>
                <p>{uiSnap.bubbleText}</p>
              </div>
            </div>

            {/* Interactive Hover & Click Hit Target directly over the Eyeless Cat */}
            <button
              ref={hitBtnRef}
              type="button"
              data-testid="lecture-cat-interactive"
              aria-label={`Interact with Eyeless Cat tutor (${formatActivityLabel(uiSnap.activity)})`}
              onMouseEnter={() => handleHoverCat(true)}
              onMouseLeave={() => handleHoverCat(false)}
              onFocus={() => handleHoverCat(true)}
              onBlur={() => handleHoverCat(false)}
              onClick={handleClickCat}
              className="absolute top-0 left-0 z-30 w-24 h-20 rounded-full bg-transparent cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            />
          </div>
        </section>

        {/* RIGHT ZONE: Concept Narration, Interactive Diagram Parameter & Study-Buddy Controls */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Active Point Concept Deck */}
          <div className="rounded-xl bg-white border border-slate-200/90 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Point {activeHotspot?.indexLabel} of {String(currentPage.hotspots.length).padStart(2, '0')}
              </span>
              <span className="text-[11px] font-medium text-sky-700">
                {activeHotspot?.category === 'diagram' ? 'Diagram Callout' : 'Lecture Note'}
              </span>
            </div>

            <div>
              <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">
                {activeHotspot?.title}
              </h3>
              <p className="text-[13px] text-slate-600 leading-relaxed mt-1.5">
                {activeHotspot?.explanation}
              </p>
              {activeHotspot?.formula && (
                <div className="mt-2.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 font-mono text-[12px] text-slate-800">
                  {activeHotspot.formula}
                </div>
              )}
            </div>

            {/* Step-by-Step Guided Playback Bar */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                data-testid="lecture-prev-point-btn"
                onClick={() => handleStepPoint(-1)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                data-testid="lecture-toggle-tour-btn"
                onClick={handleToggleAutoAdvance}
                className={`flex-1 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  uiSnap.autoAdvance
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-sky-600 text-white hover:bg-sky-700'
                }`}
              >
                {uiSnap.autoAdvance ? 'Pause Auto-Guide' : 'Resume Auto-Guide'}
              </button>
              <button
                type="button"
                data-testid="lecture-next-point-btn"
                onClick={() => handleStepPoint(1)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>

          {/* Interactive Diagram Parameter Control */}
          <div className="rounded-xl bg-white border border-slate-200/90 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="lecture-diagram-param"
                className="text-[12px] font-semibold text-slate-800"
              >
                {currentPage.paramLabel}:{' '}
                <span className="font-mono text-sky-700">
                  {paramValue} {currentPage.paramUnit}
                </span>
              </label>
              <span
                className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${paramStatus.color}`}
              >
                {paramStatus.symbol} {paramStatus.text}
              </span>
            </div>
            <input
              id="lecture-diagram-param"
              type="range"
              min={currentPage.paramMin}
              max={currentPage.paramMax}
              value={paramValue}
              onChange={(e) => setParamValue(Number(e.target.value))}
              className="w-full accent-sky-600 cursor-pointer"
            />
            <div className="flex justify-between text-[10.5px] font-mono text-slate-400">
              <span>
                {currentPage.paramMin} {currentPage.paramUnit}
              </span>
              <span>
                {currentPage.paramMax} {currentPage.paramUnit}
              </span>
            </div>
          </div>

          {/* Eyeless Cat Study-Buddy Controls */}
          <div className="rounded-xl bg-white border border-slate-200/90 p-4 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                  Cat Companion
                </h3>
                <button
                  type="button"
                  data-testid="lecture-sfx-toggle"
                  aria-pressed={sfxEnabled}
                  onClick={() => catSfxEngine.toggle()}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    sfxEnabled
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-500 border-slate-200 hover:text-slate-900'
                  }`}
                >
                  {sfxEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  SFX {sfxEnabled ? 'On' : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-2 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
                <button
                  type="button"
                  data-testid="lecture-mode-guided"
                  onClick={() => handleModeChange('guided')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    uiSnap.mode === 'guided'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Teaching
                </button>
                <button
                  type="button"
                  data-testid="lecture-mode-freeroam"
                  onClick={() => handleModeChange('free-roam')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    uiSnap.mode === 'free-roam'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Relax &amp; Play
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="lecture-cmd-point"
                onClick={() => handleSelectHotspot(uiSnap.activeHotspotIndex)}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-sky-50 hover:border-sky-200 cursor-pointer"
              >
                Point Here
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-nap"
                onClick={() => handleBreak('nap')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer"
              >
                Nap on Page
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-stretch"
                onClick={() => handleBreak('stretch')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer"
              >
                Big Stretch
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-float-play"
                onClick={() => handleBreak('float-play')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer"
              >
                Float Play
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-groom"
                onClick={() => handleBreak('groom')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer"
              >
                Groom
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-yarn"
                onClick={() => handleBreak('yarn')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer"
              >
                Play Yarn
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-study"
                onClick={() => handleBreak('study')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-200 cursor-pointer"
              >
                Study Book
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-curious"
                onClick={() => handleBreak('curious')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-sky-50 hover:border-sky-200 cursor-pointer"
              >
                Curious
              </button>
              <button
                type="button"
                data-testid="lecture-cmd-purr"
                onClick={() => handleBreak('purr')}
                className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium bg-slate-50 border border-slate-200 text-slate-700 hover:bg-rose-50 hover:border-rose-200 cursor-pointer"
              >
                Happy Purr
              </button>
            </div>
          </div>

          {/* Clickable Lecture Outline */}
          <div className="rounded-xl bg-white border border-slate-200/90 p-4 space-y-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-slate-500">
              Page Outline ({currentPage.hotspots.length} Points)
            </h3>
            <div className="divide-y divide-slate-100">
              {currentPage.hotspots.map((spot, idx) => {
                const isActive = idx === uiSnap.activeHotspotIndex;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    onClick={() => handleSelectHotspot(idx)}
                    className={`w-full text-left py-2 px-2 rounded-md flex items-center justify-between gap-2 text-[12.5px] transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-sky-50 text-sky-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono text-[11px] text-sky-600 mr-2">
                        {spot.indexLabel}
                      </span>
                      {spot.title}
                    </span>
                    <span className="text-[10.5px] text-slate-400 shrink-0">
                      {spot.preferFloat ? 'Float' : 'Seated'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
});
