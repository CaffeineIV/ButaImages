/**
 * Soft, tactile SaaS audio micro-SFX engine for the Eyeless Cat mascot.
 *
 * Plays subtle, low-gain (~-16dB) filtered acoustic & warm purr sounds instantaneously via
 * Web Audio API on user interaction, and upgrades individual vocal cues with real 24kHz
 * Gemini Flash TTS WAV clips when `/api/v1/cat-sfx/generate` is backed by `GEMINI_API_KEY`.
 */

export const CAT_SFX_KINDS = [
  'chirrup',
  'purr',
  'book',
  'curious',
  'float',
  'hop',
  'stretch',
  'nap',
  'yarn',
  'startled',
  'click',
  'crying',
  'annoyed',
  'laughing',
  'confused',
  'happy',
  'nya',
  'meow-soft',
  'meow-roll',
  'mallet-tap',
  'celebrate',
  'dizzy',
  'yawn',
  'peek',
  'applause',
] as const;

export type CatSfxKind = (typeof CAT_SFX_KINDS)[number];

export const CAT_SFX_STORAGE_KEY = 'medvector.catSfxEnabled';

export function isCatSfxKind(value: unknown): value is CatSfxKind {
  return typeof value === 'string' && (CAT_SFX_KINDS as readonly string[]).includes(value);
}

/** Pure mapping from mascot stage animation/action name to subtle SFX cue. */
export function mapMascotActionToSfx(action: string): CatSfxKind {
  switch (action) {
    case 'purr':
    case 'belly-rub':
    case 'groom':
      return 'purr';
    case 'studying':
    case 'study':
      return 'book';
    case 'curious':
      return 'curious';
    case 'crying':
      return 'crying';
    case 'annoyed':
      return 'annoyed';
    case 'laughing':
      return 'laughing';
    case 'confused':
      return 'confused';
    case 'happy-happy':
      return 'happy';
    case 'nya-dance':
      return 'nya';
    case 'page-builder':
      return 'mallet-tap';
    case 'celebrate':
      return 'celebrate';
    case 'dizzy':
      return 'dizzy';
    case 'sleepy-yawn':
      return 'yawn';
    case 'peek-a-boo':
      return 'peek';
    case 'proud-applause':
      return 'applause';
    case 'float':
    case 'float-front':
    case 'float-walk-front':
    case 'float-leap':
    case 'float-stretch':
    case 'float-front-stretch':
    case 'float-front-play':
    case 'float-twirl':
    case 'float-pointing':
      return 'float';
    case 'jump':
    case 'hop':
    case 'pounce':
      return 'hop';
    case 'stretch':
    case 'roll-over':
      return 'stretch';
    case 'sleep':
      return 'nap';
    case 'yarn-ball':
    case 'bat-sway':
      return 'yarn';
    case 'sneeze-shake':
    case 'startled-jump':
      return 'startled';
    case 'idle':
    case 'walk':
    case 'run':
    case 'stealth':
    case 'pointing':
    case 'walk-pivot':
    default:
      return 'chirrup';
  }
}

/** Pure mapping from Lecture Guide companion break/activity kind to subtle SFX cue. */
export function mapLectureBreakToSfx(kind: string): CatSfxKind {
  switch (kind) {
    case 'purr':
    case 'groom':
      return 'purr';
    case 'study':
      return 'book';
    case 'curious':
      return 'curious';
    case 'float-play':
      return 'float';
    case 'stretch':
      return 'stretch';
    case 'nap':
      return 'nap';
    case 'yarn':
      return 'yarn';
    case 'point':
    default:
      return 'chirrup';
  }
}

/** Pure anti-spam throttle predicate so hover/scrub interactions never overlap loudly. */
export function shouldThrottleSfx(
  lastPlayedMs: number,
  nowMs: number,
  minGapMs = 110,
): boolean {
  if (!Number.isFinite(lastPlayedMs) || lastPlayedMs <= 0) return false;
  return nowMs - lastPlayedMs < minGapMs;
}

export function readCatSfxPreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(CAT_SFX_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeCatSfxPreference(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CAT_SFX_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

class CatSfxEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled: boolean = readCatSfxPreference();
  private lastPlayedByKind = new Map<CatSfxKind, number>();
  private geminiBuffers = new Map<CatSfxKind, AudioBuffer>();
  private geminiUnavailable = false;
  private geminiHealthChecked = false;
  private inFlightGemini = new Set<CatSfxKind>();
  private listeners = new Set<(enabled: boolean) => void>();

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    writeCatSfxPreference(next);
    for (const cb of this.listeners) cb(next);
  }

  toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    if (next) {
      this.play('click');
    }
    return next;
  }

  subscribe(cb: (enabled: boolean) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2600;
      filter.Q.value = 0.55;

      const master = this.ctx.createGain();
      master.gain.value = 0.16;

      filter.connect(master);
      master.connect(this.ctx.destination);
      this.filterNode = filter;
      this.masterGain = master;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink/brown weighted noise for soft purr murmur & page rustle
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 0.14));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Attempts optional background hydration from `/api/v1/cat-sfx/generate`
   * when `GEMINI_API_KEY` is configured on the server; silently keeps synthesized
   * SaaS audio when unavailable.
   */
  async prefetchGeminiSfx(kind: CatSfxKind): Promise<boolean> {
    if (this.geminiUnavailable || this.geminiBuffers.has(kind) || this.inFlightGemini.has(kind)) {
      return this.geminiBuffers.has(kind);
    }
    const ctx = this.ensureContext();
    if (!ctx) return false;

    this.inFlightGemini.add(kind);
    try {
      if (!this.geminiHealthChecked) {
        this.geminiHealthChecked = true;
        const healthRes = await fetch('/api/health');
        if (healthRes.ok) {
          const health = (await healthRes.json()) as { aiConfigured?: boolean };
          if (!health.aiConfigured) {
            this.geminiUnavailable = true;
            return false;
          }
        }
      }
      if (this.geminiUnavailable) return false;

      const res = await fetch('/api/v1/cat-sfx/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind }),
      });
      if (!res.ok) {
        if (res.status === 503) {
          this.geminiUnavailable = true;
        }
        return false;
      }
      const payload = (await res.json()) as { ok?: boolean; base64Wav?: string };
      if (!payload.ok || !payload.base64Wav) return false;
      const bin = atob(payload.base64Wav);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const audioBuf = await ctx.decodeAudioData(bytes.buffer.slice(0));
      this.geminiBuffers.set(kind, audioBuf);
      return true;
    } catch {
      return false;
    } finally {
      this.inFlightGemini.delete(kind);
    }
  }

  play(kind: CatSfxKind): void {
    if (!this.enabled) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayedByKind.get(kind) ?? 0;
    const gap = kind === 'purr' ? 280 : 110;
    if (shouldThrottleSfx(prev, nowMs, gap)) return;
    this.lastPlayedByKind.set(kind, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || !this.filterNode) return;

    const cachedWav = this.geminiBuffers.get(kind);
    if (cachedWav) {
      const src = ctx.createBufferSource();
      src.buffer = cachedWav;
      const g = ctx.createGain();
      g.gain.value = 0.55;
      src.connect(g);
      g.connect(this.filterNode);
      src.start();
      return;
    }

    const t0 = ctx.currentTime + 0.004;
    this.synthesizeSoftSaasSfx(ctx, this.filterNode, kind, t0);
  }

  private playSoftTone(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      type: OscillatorType;
      freqStart: number;
      freqEnd?: number;
      startTime: number;
      attackSec: number;
      durSec: number;
      peakGain: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freqStart, opts.startTime);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(24, opts.freqEnd),
        opts.startTime + opts.durSec * 0.72,
      );
    }

    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + opts.attackSec);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.durSec);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.durSec + 0.02);
  }

  private synthesizeSoftSaasSfx(
    ctx: AudioContext,
    dest: AudioNode,
    kind: CatSfxKind,
    t0: number,
  ): void {
    switch (kind) {
      case 'chirrup': {
        // Warm pastel marimba-like feline greeting glide (C6 -> E6)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 783.99,
          startTime: t0,
          attackSec: 0.012,
          durSec: 0.14,
          peakGain: 0.24,
        });
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 1174.66,
          freqEnd: 1318.51,
          startTime: t0 + 0.014,
          attackSec: 0.01,
          durSec: 0.1,
          peakGain: 0.06,
        });
        break;
      }

      case 'purr': {
        // Cozy 26Hz amplitude-modulated warm throat purr + gentle filtered purr breath
        const dur = 0.44;
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const env = ctx.createGain();
        const lp = ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(104, t0);
        osc.frequency.linearRampToValueAtTime(96, t0 + dur);

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(26, t0);
        lfoGain.gain.setValueAtTime(0.11, t0);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(340, t0);

        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(0.24, t0 + 0.08);
        env.gain.linearRampToValueAtTime(0.2, t0 + dur * 0.65);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

        lfo.connect(lfoGain);
        lfoGain.connect(env.gain);
        osc.connect(lp);
        lp.connect(env);
        env.connect(dest);

        osc.start(t0);
        lfo.start(t0);
        osc.stop(t0 + dur + 0.02);
        lfo.stop(t0 + dur + 0.02);

        // Soft breathy velvet noise underneath
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(240, t0);
        bp.Q.setValueAtTime(1.4, t0);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, t0);
        nGain.gain.linearRampToValueAtTime(0.14, t0 + 0.08);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
        noise.start(t0);
        noise.stop(t0 + dur + 0.02);
        break;
      }

      case 'book': {
        // Subtle felt page flutter + cozy warm wood-chime note
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1450, t0);
        bp.Q.setValueAtTime(1.8, t0);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, t0);
        nGain.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
        noise.start(t0);
        noise.stop(t0 + 0.11);

        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 659.25,
          startTime: t0 + 0.025,
          attackSec: 0.01,
          durSec: 0.14,
          peakGain: 0.16,
        });
        break;
      }

      case 'curious': {
        // Delicate inquisitive two-note lift (G5 -> D6)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 659.25,
          startTime: t0,
          attackSec: 0.01,
          durSec: 0.09,
          peakGain: 0.18,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 880,
          freqEnd: 987.77,
          startTime: t0 + 0.065,
          attackSec: 0.012,
          durSec: 0.15,
          peakGain: 0.21,
        });
        break;
      }

      case 'float': {
        // Airy zero-gravity harmonic shimmer
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 523.25,
          freqEnd: 659.25,
          startTime: t0,
          attackSec: 0.035,
          durSec: 0.26,
          peakGain: 0.15,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 987.77,
          freqEnd: 1174.66,
          startTime: t0 + 0.03,
          attackSec: 0.04,
          durSec: 0.28,
          peakGain: 0.11,
        });
        break;
      }

      case 'hop': {
        // Tactile soft wooden hop detent
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 240,
          freqEnd: 460,
          startTime: t0,
          attackSec: 0.006,
          durSec: 0.085,
          peakGain: 0.26,
        });
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 130,
          freqEnd: 80,
          startTime: t0 + 0.04,
          attackSec: 0.008,
          durSec: 0.09,
          peakGain: 0.16,
        });
        break;
      }

      case 'stretch': {
        // Gentle warm ascending-then-settling relief chord
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 392,
          freqEnd: 523.25,
          startTime: t0,
          attackSec: 0.03,
          durSec: 0.28,
          peakGain: 0.17,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 659.25,
          startTime: t0 + 0.05,
          attackSec: 0.03,
          durSec: 0.26,
          peakGain: 0.12,
        });
        break;
      }

      case 'nap': {
        // Soft warm muted lull fifth
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 293.66,
          freqEnd: 261.63,
          startTime: t0,
          attackSec: 0.04,
          durSec: 0.32,
          peakGain: 0.15,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 440,
          freqEnd: 392,
          startTime: t0 + 0.02,
          attackSec: 0.04,
          durSec: 0.3,
          peakGain: 0.09,
        });
        break;
      }

      case 'yarn': {
        // Playful two-tap light marimba bounce
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 698.46,
          freqEnd: 783.99,
          startTime: t0,
          attackSec: 0.008,
          durSec: 0.09,
          peakGain: 0.2,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 932.33,
          freqEnd: 1046.5,
          startTime: t0 + 0.075,
          attackSec: 0.008,
          durSec: 0.1,
          peakGain: 0.14,
        });
        break;
      }

      case 'startled': {
        // Soft quick surprised mini-mew pop (gentle ceiling!)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 520,
          freqEnd: 980,
          startTime: t0,
          attackSec: 0.006,
          durSec: 0.095,
          peakGain: 0.21,
        });
        break;
      }

      case 'crying': {
        // Gentle descending trembling feline sob mew (E5 -> C5 -> B4)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 659.25,
          freqEnd: 493.88,
          startTime: t0,
          attackSec: 0.025,
          durSec: 0.24,
          peakGain: 0.19,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 415.3,
          startTime: t0 + 0.19,
          attackSec: 0.03,
          durSec: 0.28,
          peakGain: 0.16,
        });
        break;
      }

      case 'annoyed': {
        // Low-mid grumpy puff chirr + brief filtered huff noise
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 280,
          freqEnd: 175,
          startTime: t0,
          attackSec: 0.012,
          durSec: 0.18,
          peakGain: 0.22,
        });
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1100, t0);
        bp.Q.setValueAtTime(1.5, t0);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, t0);
        nGain.gain.linearRampToValueAtTime(0.14, t0 + 0.015);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(dest);
        noise.start(t0);
        noise.stop(t0 + 0.14);
        break;
      }

      case 'laughing': {
        // Bubbly ascending-bouncing chuckle arpeggio (C5 -> E5 -> G5 -> A5)
        const notes = [523.25, 659.25, 783.99, 880];
        notes.forEach((freq, idx) => {
          this.playSoftTone(ctx, dest, {
            type: 'sine',
            freqStart: freq,
            freqEnd: freq * 1.08,
            startTime: t0 + idx * 0.075,
            attackSec: 0.008,
            durSec: 0.08,
            peakGain: 0.18,
          });
        });
        break;
      }

      case 'confused': {
        // Rising questioning trill "mrrp?" (D5 -> A5)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 880,
          startTime: t0,
          attackSec: 0.014,
          durSec: 0.19,
          peakGain: 0.2,
        });
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 880,
          freqEnd: 1108.73,
          startTime: t0 + 0.11,
          attackSec: 0.01,
          durSec: 0.12,
          peakGain: 0.1,
        });
        break;
      }

      case 'happy': {
        // Bright bouncy three-note happy-happy triad (C5 -> E5 -> G5 -> C6)
        const triad = [523.25, 659.25, 783.99, 1046.5];
        triad.forEach((freq, idx) => {
          this.playSoftTone(ctx, dest, {
            type: 'sine',
            freqStart: freq,
            startTime: t0 + idx * 0.07,
            attackSec: 0.008,
            durSec: 0.11,
            peakGain: 0.19,
          });
        });
        break;
      }

      case 'nya': {
        // Playful two-syllable "nya~ nya~" upward cadence
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 698.46,
          freqEnd: 987.77,
          startTime: t0,
          attackSec: 0.01,
          durSec: 0.11,
          peakGain: 0.2,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 783.99,
          freqEnd: 1174.66,
          startTime: t0 + 0.14,
          attackSec: 0.01,
          durSec: 0.13,
          peakGain: 0.19,
        });
        break;
      }

      case 'meow-soft': {
        // Gentle classic soft cat meow (A5 -> F5 warm contour)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 783.99,
          freqEnd: 622.25,
          startTime: t0,
          attackSec: 0.02,
          durSec: 0.26,
          peakGain: 0.22,
        });
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 392,
          freqEnd: 311.13,
          startTime: t0 + 0.015,
          attackSec: 0.025,
          durSec: 0.24,
          peakGain: 0.09,
        });
        break;
      }

      case 'meow-roll': {
        // Expressive low rolled trilled "meowrgh" greeting (D4 -> G4 -> C4)
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 293.66,
          freqEnd: 392,
          startTime: t0,
          attackSec: 0.018,
          durSec: 0.14,
          peakGain: 0.21,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 349.23,
          startTime: t0 + 0.09,
          attackSec: 0.02,
          durSec: 0.24,
          peakGain: 0.19,
        });
        break;
      }

      case 'mallet-tap': {
        // Tactile warm wooden mallet tap (short percussive pop + bright wood chime)
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 320,
          freqEnd: 165,
          startTime: t0,
          attackSec: 0.004,
          durSec: 0.065,
          peakGain: 0.25,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 880,
          freqEnd: 660,
          startTime: t0 + 0.008,
          attackSec: 0.005,
          durSec: 0.055,
          peakGain: 0.12,
        });
        break;
      }

      case 'celebrate': {
        // Sparkling upward milestone fanfare (C5 -> E5 -> G5 -> B5 -> C6)
        const fanfare = [523.25, 659.25, 783.99, 987.77, 1046.5];
        fanfare.forEach((freq, idx) => {
          this.playSoftTone(ctx, dest, {
            type: 'sine',
            freqStart: freq,
            startTime: t0 + idx * 0.055,
            attackSec: 0.008,
            durSec: 0.13,
            peakGain: idx === fanfare.length - 1 ? 0.22 : 0.16,
          });
        });
        break;
      }

      case 'dizzy': {
        // Playful soft wobbling sine spiral (G5 -> E5 -> F5 -> D5)
        const wobble = [783.99, 659.25, 698.46, 587.33];
        wobble.forEach((freq, idx) => {
          this.playSoftTone(ctx, dest, {
            type: 'sine',
            freqStart: freq,
            freqEnd: freq * 0.92,
            startTime: t0 + idx * 0.07,
            attackSec: 0.012,
            durSec: 0.09,
            peakGain: 0.16,
          });
        });
        break;
      }

      case 'yawn': {
        // Soft descending cozy stretch sigh (E5 -> B4 -> G4)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 587.33,
          freqEnd: 349.23,
          startTime: t0,
          attackSec: 0.045,
          durSec: 0.36,
          peakGain: 0.17,
        });
        this.playSoftTone(ctx, dest, {
          type: 'triangle',
          freqStart: 392,
          freqEnd: 261.63,
          startTime: t0 + 0.05,
          attackSec: 0.045,
          durSec: 0.32,
          peakGain: 0.08,
        });
        break;
      }

      case 'peek': {
        // Quick playful peek-a-boo double-chirp (F5 -> C6)
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 698.46,
          freqEnd: 880,
          startTime: t0,
          attackSec: 0.008,
          durSec: 0.08,
          peakGain: 0.18,
        });
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 987.77,
          freqEnd: 1174.66,
          startTime: t0 + 0.075,
          attackSec: 0.008,
          durSec: 0.11,
          peakGain: 0.19,
        });
        break;
      }

      case 'applause': {
        // Gentle rhythmic three-clap soft paw pat + warm satisfied chime
        for (let c = 0; c < 3; c++) {
          const noise = ctx.createBufferSource();
          noise.buffer = this.getNoiseBuffer(ctx);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1600 + c * 140, t0 + c * 0.095);
          bp.Q.setValueAtTime(1.6, t0 + c * 0.095);
          const nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.0001, t0 + c * 0.095);
          nGain.gain.linearRampToValueAtTime(0.2, t0 + c * 0.095 + 0.01);
          nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + c * 0.095 + 0.065);
          noise.connect(bp);
          bp.connect(nGain);
          nGain.connect(dest);
          noise.start(t0 + c * 0.095);
          noise.stop(t0 + c * 0.095 + 0.08);
        }
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 659.25,
          freqEnd: 783.99,
          startTime: t0 + 0.04,
          attackSec: 0.012,
          durSec: 0.16,
          peakGain: 0.14,
        });
        break;
      }

      case 'click':
      default: {
        // Minimal Linear-grade subtle UI detent tick
        this.playSoftTone(ctx, dest, {
          type: 'sine',
          freqStart: 760,
          freqEnd: 480,
          startTime: t0,
          attackSec: 0.004,
          durSec: 0.045,
          peakGain: 0.16,
        });
        break;
      }
    }
  }
}

export const catSfxEngine = new CatSfxEngine();
