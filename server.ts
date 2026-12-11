import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { normalizeRigForScene, parseSvgToScene } from './src/engine/parseSvgToScene';
import {
  compileLottieToMedicalScene,
  type LottieDocument,
} from './src/engine/compileLottieToRig';
import {
  buildHeuristicRigForScene,
  detectDominantAccentHex,
  fetchAllowlistedStorysetSvg,
  getReferenceProvider,
  REFERENCE_PROVIDERS,
  sanitizeExternalSvg,
} from './server/referenceProviders';
import type { Rig, SceneNode } from './src/engine/types';
import type { MedicalScene, SceneCategory } from './src/types/medicalSvg';
import {
  compileLottieHeadless,
  getAgentSchema,
  listAllHeadlessScenes,
  PRESET_CATALOG,
  renderHeadlessScene,
  rigSvgHeadless,
  type HeadlessRenderOptions,
  type HeadlessRenderResult,
} from './src/engine/headlessEngine';
import { MOTION_CURVES } from './src/engine/presets';
import type { RawAiRigInput } from './src/engine/parseSvgToScene';
import {
  auditGeneratedSvg,
  buildAdaptiveSystemInstruction,
  normalizeRecipeId,
  STYLE_RECIPES,
  type LessonCategory,
} from './src/engine/styleLearning';
import {
  addOrReinforceLesson,
  deleteLesson,
  loadStyleMemory,
  promoteSceneExemplar,
  recordGenerationMetrics,
  upvoteLesson,
} from './server/styleMemoryStore';
import { createCompressionMiddleware } from './server/compression';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

function createAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ttsApiKey = process.env.GEMINI_API_KEY;
const ttsAi = ttsApiKey
  ? new GoogleGenAI({
      apiKey: ttsApiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const CAT_SFX_PROMPTS: Record<string, { text: string; style: string; voice: 'Zephyr' | 'Kore' | 'Puck' }> = {
  chirrup: {
    text: '<breath> mrrp?',
    style: 'Ultra-soft, warm, tiny kitten greeting trill, whispered and delicate, under 0.4 seconds',
    voice: 'Zephyr',
  },
  purr: {
    text: 'prrrrr... mmm...',
    style: 'Very soft, low, cozy purring murmur, calm gentle ASMR warmth',
    voice: 'Zephyr',
  },
  curious: {
    text: 'mrrp? hmm?',
    style: 'Soft, light inquisitive kitten chirp with gentle upward inflection',
    voice: 'Zephyr',
  },
  book: {
    text: '<breath> mmm.',
    style: 'Tiny cozy content study sigh, ultra quiet and calm',
    voice: 'Kore',
  },
  float: {
    text: '<breath> ooh~',
    style: 'Airy, dreamy, weightless tiny soft chime sigh',
    voice: 'Zephyr',
  },
  hop: {
    text: 'hup!',
    style: 'Tiny playful soft breathy hop sound, light and delicate',
    voice: 'Puck',
  },
  stretch: {
    text: '<breath> mmm-ah~',
    style: 'Soft, cozy relaxed yawn-stretch sigh',
    voice: 'Zephyr',
  },
  nap: {
    text: '<breath> zzz...',
    style: 'Barely audible sleepy sigh, peaceful and gentle',
    voice: 'Kore',
  },
  yarn: {
    text: 'mew!',
    style: 'Tiny soft playful mew pop, light pastel SaaS micro-interaction',
    voice: 'Zephyr',
  },
  startled: {
    text: '<gasp> meep!',
    style: 'Tiny cute soft surprised mini-meep, never loud',
    voice: 'Zephyr',
  },
  click: {
    text: 'pip.',
    style: 'Ultra-short crisp subtle soft vocal tick under 0.2 seconds',
    voice: 'Zephyr',
  },
  crying: {
    text: 'mewww... <sniffle> mrrw...',
    style: 'Soft, delicate sad little kitten sob mew, empathetic and gentle, never grating',
    voice: 'Zephyr',
  },
  annoyed: {
    text: 'mrrrrgh! hmph.',
    style: 'Short playful grumpy kitten huff-chirr, annoyed yet soft and charming',
    voice: 'Puck',
  },
  laughing: {
    text: 'mew-ha-ha! mrr-hehe!',
    style: 'Bubbly playful chuckling kitten giggle trill, bright and expressive',
    voice: 'Zephyr',
  },
  confused: {
    text: 'mrrp? brrr-ew?',
    style: 'Curious questioning upturned kitten warble with puzzled inflection',
    voice: 'Zephyr',
  },
  happy: {
    text: 'happy, happy, mew!',
    style: 'Cheerful bouncy upbeat tiny happy chime vocalization, warm and bright',
    voice: 'Zephyr',
  },
  nya: {
    text: 'nya~ nya~!',
    style: 'Playful crisp rhythmic two-beat nya dance vocalization, light and joyful',
    voice: 'Zephyr',
  },
  'meow-soft': {
    text: 'meow~',
    style: 'Clean natural warm soft normal cat meow, under 0.6 seconds',
    voice: 'Zephyr',
  },
  'meow-roll': {
    text: 'meowrgh!',
    style: 'Expressive trilled rolled normal cat meowrgh greeting, warm and clear',
    voice: 'Puck',
  },
};
const catSfxWavCache = new Map<string, string>();

function listSemanticPaths(scene: SceneNode, maxPaths = 60): string[] {
  const paths: string[] = [];
  const walk = (n: SceneNode, depth: number) => {
    if (paths.length >= maxPaths) return;
    if (depth >= 1 && depth <= 3 && n.p && n.t !== 'defs' && n.t !== 'style') {
      paths.push(n.p);
    }
    if (depth < 3 && n.c) {
      for (const child of n.c) walk(child, depth + 1);
    }
  };
  walk(scene, 0);
  return paths;
}

function parseGeminiPartsArray(rawParts: unknown): Record<string, string | string[]> {
  const partsDict: Record<string, string | string[]> = {};
  if (!Array.isArray(rawParts)) return partsDict;
  for (const entry of rawParts as Array<{ name?: string; paths?: string[] }>) {
    if (entry?.name && Array.isArray(entry.paths) && entry.paths.length > 0) {
      partsDict[entry.name] = entry.paths.length === 1 ? entry.paths[0] : entry.paths;
    }
  }
  return partsDict;
}

function buildGeminiRigSchema(options?: {
  includeAccentFields?: boolean;
  includeFullAnimFields?: boolean;
  required?: string[];
}) {
  const animProps: Record<string, unknown> = {
    target: { type: Type.STRING },
    preset: { type: Type.STRING },
    dur: { type: Type.NUMBER },
    delay: { type: Type.NUMBER },
    ease: { type: Type.STRING },
    amp: { type: Type.NUMBER },
    fever: { type: Type.NUMBER },
    origin: { type: Type.STRING },
    x: { type: Type.NUMBER },
    y: { type: Type.NUMBER },
    rot: { type: Type.NUMBER },
  };
  if (options?.includeFullAnimFields) {
    animProps.sx = { type: Type.NUMBER };
    animProps.sy = { type: Type.NUMBER };
    animProps.opacity = { type: Type.NUMBER };
    animProps.at = { type: Type.ARRAY, items: { type: Type.NUMBER } };
  }

  const rigProps: Record<string, unknown> = {
    intensityMode: { type: Type.STRING, description: '"fever" or "motion".' },
    parts: {
      type: Type.ARRAY,
      description: 'Named rig parts mapping a part name to one or more SVG node paths/ids.',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          paths: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['name', 'paths'],
      },
    },
    animations: {
      type: Type.ARRAY,
      description: 'Coordinated motion tracks referencing part names.',
      items: {
        type: Type.OBJECT,
        properties: animProps,
        required: ['target', 'preset'],
      },
    },
  };

  if (options?.includeAccentFields) {
    rigProps.baseAccentColor = {
      type: Type.STRING,
      description: 'Primary remappable accent hex (e.g. "#BA68C8" or the reference image primary accent).',
    };
    rigProps.secondaryAccentColor = {
      type: Type.STRING,
      description: 'Optional secondary darker accent hex when replicating a two-tone reference image.',
    };
    rigProps.faceViewBox = {
      type: Type.STRING,
      description: 'Tight square viewBox "x y size size" centered on the patient face for Face Cam.',
    };
  }

  return {
    type: Type.OBJECT,
    properties: rigProps,
    required: options?.required ?? ['parts', 'animations'],
  };
}

function buildRiggedSceneEnvelope(params: {
  id: string;
  title: string;
  subtitle: string;
  category: SceneCategory;
  sourceInspiration: string;
  animationType: string;
  icdReference: string;
  clinicalSummary: string;
  representationNotes: string;
  anatomicalNotes: MedicalScene['anatomicalNotes'];
  viewBox: string;
  scene: SceneNode;
  rig: Rig;
}): MedicalScene {
  return {
    id: params.id,
    title: params.title,
    subtitle: params.subtitle,
    category: params.category,
    sourceInspiration: params.sourceInspiration,
    animationType: params.animationType,
    icdReference: params.icdReference,
    clinicalSummary: params.clinicalSummary,
    representationNotes: params.representationNotes,
    anatomicalNotes: params.anatomicalNotes,
    viewBox: params.viewBox,
    rigged: { scene: params.scene, rig: params.rig },
    svgBody: '',
    sceneCss: '',
    isAiGenerated: true,
    createdAt: new Date().toISOString(),
  };
}

function sendHeadlessRenderResponse(
  res: express.Response,
  result: HeadlessRenderResult,
  format: unknown,
) {
  if (format === 'svg') {
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(result.svg);
    return;
  }
  res.json(result);
}

async function generateRigForExistingSvg(
  scene: SceneNode,
  title: string,
  sourceLabel: string,
  motionNotes?: string,
) {
  const fallbackRig = buildHeuristicRigForScene(scene, title, `${sourceLabel} · Auto-rigged`);
  const hasCustomNotes = Boolean(motionNotes && motionNotes.trim().length > 0);
  // Instant deterministic rigging for 1-click Storyset/SVG imports (<1s response);
  // invoke Gemini only when custom motion instructions are supplied or heuristic found <2 tracks.
  if (!hasCustomNotes && fallbackRig.animations.length >= 2) {
    return fallbackRig;
  }

  const ai = createAiClient();
  if (!ai) {
    return fallbackRig;
  }

  const availablePaths = listSemanticPaths(scene, 65);
  if (availablePaths.length === 0) {
    return fallbackRig;
  }

  try {
    const aiPromise = ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `You are rigging an existing 1:1 SVG illustration titled "${title}" (${sourceLabel}) into lively, natural, liquid-smooth Storyset-grade CSS motion.
ONLY reference node paths from this exact list (never invent new SVG markup):
${availablePaths.join('\n')}

User motion notes: ${motionNotes || 'Add natural, subtle editorial looping motion (breathing on characters, gentle sway/nod on head/plants/hair/limbs, soft float/sparkle on bubbles/icons/props). Keep background/floor static.'}

Return a JSON rig object using presets: breathe, sway, wag, nod, float, heartbeat, sparkle, blink, wince, pulse, shiver, drift, flash, grow. Named ease curves: sine, breathing, pendulum, organic, heartbeat, snap.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: buildGeminiRigSchema({ required: ['parts', 'animations'] }),
      },
    });

    const response = await Promise.race([
      aiPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AI rig timeout')), 8000),
      ),
    ]);

    const parsed = JSON.parse((response.text ?? '').trim()) as Record<string, unknown>;
    const normalized = normalizeRigForScene(
      scene,
      {
        baseAccentColor: detectDominantAccentHex(scene),
        intensityMode: parsed.intensityMode === 'fever' ? 'fever' : 'motion',
        parts: parseGeminiPartsArray(parsed.parts),
        animations: Array.isArray(parsed.animations)
          ? (parsed.animations as Array<Record<string, unknown>>)
          : [],
      },
      title,
      sourceLabel,
    );

    return normalized.animations.length > 0 ? normalized : fallbackRig;
  } catch {
    return fallbackRig;
  }
}

const VALID_LESSON_CATEGORIES = new Set<LessonCategory>([
  'color',
  'character',
  'lighting',
  'geometry',
  'motion',
]);

async function startServer() {
  const app = express();
  app.use(createCompressionMiddleware());
  app.use(express.json({ limit: '25mb' }));

  // Cache static JSON/vector assets under /assets/ to speed up repeat loads
  app.use('/assets', (_req, res, next) => {
    res.setHeader('Cache-Control', isProd ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const memory = loadStyleMemory();
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
      learnedLessons: memory.lessons.length,
      learnedExemplars: memory.exemplars.length,
    });
  });

  app.post('/api/generate-svg', async (req, res) => {
    try {
      const { prompt, domain, refineContext, referenceImage, visualStyle } = req.body ?? {};
      const trimmedPrompt = typeof prompt === 'string' ? prompt.trim() : '';
      const hasRefImage = Boolean(
        referenceImage &&
          typeof referenceImage.data === 'string' &&
          referenceImage.data.length > 50 &&
          typeof referenceImage.mimeType === 'string' &&
          /^image\/(png|jpeg|webp)$/i.test(referenceImage.mimeType),
      );

      if (!hasRefImage && trimmedPrompt.length < 6) {
        res.status(400).json({
          error: 'Describe the scene in at least 6 characters or upload a reference image.',
        });
        return;
      }

      const ai = createAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets to enable generation.',
        });
        return;
      }

      const safeDomain =
        typeof domain === 'string' && domain.trim() ? domain.trim() : 'Patient Scene';
      const recipeId = normalizeRecipeId(visualStyle);
      const recipe = STYLE_RECIPES[recipeId];

      // Continuously learn from user refinement critiques before generating
      let learnedFromRefinement = false;
      if (refineContext && typeof refineContext === 'object' && trimmedPrompt.length >= 10) {
        const learned = addOrReinforceLesson({
          rule: trimmedPrompt,
          recipeId,
          source: 'refinement',
          sceneTitle: typeof refineContext.title === 'string' ? refineContext.title : undefined,
        });
        learnedFromRefinement = Boolean(learned.lesson);
      }

      const memory = loadStyleMemory();
      const systemInstruction = buildAdaptiveSystemInstruction(recipeId, memory);

      const styleDirection = `VISUAL STYLE RECIPE: ${recipe.name} — ${recipe.summary}`;

      const refinementBlock =
        refineContext && typeof refineContext === 'object'
          ? `\n\nREFINEMENT MODE — Evolve and improve this existing rigged scene while preserving clean SceneNode + Rig architecture:\nTitle: ${String(refineContext.title || '')}\nPrevious Clinical Summary: ${String(refineContext.clinicalSummary || '')}\nUser Refinement Request: ${trimmedPrompt}`
          : `\n\nNEW RIGGED SCENE PROMPT: ${trimmedPrompt}`;

      const userMessage = hasRefImage
        ? `REPLICATE & VECTORIZE THIS ATTACHED REFERENCE IMAGE AS PURE SVG FIRST, THEN ANIMATE IT WITH A PART RIG.
${styleDirection}
1. Match the composition, character silhouette, proportions, facial expression, and key props of the attached reference as a pristine static Frame-0 <svg viewBox="0 0 500 500"> (or matching aspect ratio viewBox).
2. Set rig.baseAccentColor to the primary accent hex and rig.secondaryAccentColor (if present) to its secondary accent hex so live palette recoloring works cleanly while Frame 0 stays color-faithful.
3. Give every animatable feature an explicit id (e.g. Character, hair, face, lEye, rEye, lBrow, rBrow, armR, Props) and rig 12-22 natural, smooth looping motion tracks + a tight faceViewBox centered on the character's face when a character is present.
Additional notes: ${trimmedPrompt || 'Preserve high fidelity at Frame 0 and add calm, lifelike looping motion.'}`
        : `Create an animated medical/character vector illustration and declarative part rig.
${styleDirection}
Clinical Domain: ${safeDomain}${refinementBlock}

Requirements:
- Static Frame-0 <svg viewBox="0 0 500 500"> with rich layered geometry, explicit ids on all anatomical/face/prop parts, and zero <style> tags inside the SVG markup.
- Complete declarative rig (parts + 12-20 coordinated animations + tight faceViewBox centered on the character's face).`;

      const contents = hasRefImage
        ? [
            {
              inlineData: {
                data: String(referenceImage.data),
                mimeType: String(referenceImage.mimeType),
              },
            },
            userMessage,
          ]
        : userMessage;

      const generateResponseSchema = {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Concise illustration title (2-6 words).',
          },
          icdReference: {
            type: Type.STRING,
            description: 'Relevant ICD-10 or clinical reference code.',
          },
          clinicalSummary: {
            type: Type.STRING,
            description: 'Concise 1-2 sentence medically accurate description of the scene.',
          },
          anatomicalNotes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['label', 'detail'],
            },
            description: '3 concise clinical markers illustrated in the scene.',
          },
          svgMarkup: {
            type: Type.STRING,
            description: `Pristine static Frame-0 <svg viewBox="0 0 500 500">...</svg> with semantic <g id> and shape ids, using ${recipe.baseAccentColor} as the remappable base accent. No <style> or animations inside SVG.`,
          },
          rig: buildGeminiRigSchema({
            includeAccentFields: true,
            includeFullAnimFields: true,
            required: ['baseAccentColor', 'faceViewBox', 'intensityMode', 'parts', 'animations'],
          }),
        },
        required: [
          'title',
          'icdReference',
          'clinicalSummary',
          'anatomicalNotes',
          'svgMarkup',
          'rig',
        ],
      };

      const callModel = async (callContents: unknown) =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: callContents as Parameters<typeof ai.models.generateContent>[0]['contents'],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: generateResponseSchema,
          },
        });

      const parseCandidate = (raw: string) => {
        const parsedJson = JSON.parse(raw) as Record<string, unknown>;
        const svgMarkup = String(parsedJson.svgMarkup ?? '');
        const svgParsed = parseSvgToScene(svgMarkup);
        if (!svgParsed.valid || !svgParsed.scene) {
          return { ok: false as const, warnings: svgParsed.warnings };
        }
        const rawRigObj = (parsedJson.rig ?? {}) as Record<string, unknown>;
        const candidateTitle = String(parsedJson.title || 'Generated Clinical Scene');
        const normalizedRig = normalizeRigForScene(
          svgParsed.scene,
          {
            baseAccentColor:
              typeof rawRigObj.baseAccentColor === 'string'
                ? rawRigObj.baseAccentColor
                : recipe.baseAccentColor,
            secondaryAccentColor:
              typeof rawRigObj.secondaryAccentColor === 'string'
                ? rawRigObj.secondaryAccentColor
                : recipe.secondaryAccentColor,
            faceViewBox:
              typeof rawRigObj.faceViewBox === 'string' ? rawRigObj.faceViewBox : undefined,
            intensityMode: rawRigObj.intensityMode === 'fever' ? 'fever' : 'motion',
            parts: parseGeminiPartsArray(rawRigObj.parts),
            animations: Array.isArray(rawRigObj.animations)
              ? (rawRigObj.animations as Array<Record<string, unknown>>)
              : [],
          },
          candidateTitle,
          `AI Rigged · ${safeDomain}`,
        );
        const audit = auditGeneratedSvg(svgMarkup, normalizedRig, recipeId, memory.lessons);
        return {
          ok: true as const,
          parsedJson,
          svgMarkup,
          sceneNode: svgParsed.scene,
          viewBox: svgParsed.viewBox,
          warnings: svgParsed.warnings,
          title: candidateTitle,
          normalizedRig,
          audit,
        };
      };

      const response = await callModel(contents);
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'The AI model returned an empty response. Please retry.',
        });
        return;
      }

      let candidate: ReturnType<typeof parseCandidate>;
      try {
        candidate = parseCandidate(rawText);
      } catch {
        res.status(502).json({
          error: 'Could not parse generated JSON. Please retry.',
        });
        return;
      }

      if (!candidate.ok) {
        res.status(502).json({
          error: 'Generated SVG did not contain valid vector geometry. Please retry.',
          warnings: candidate.warnings,
        });
        return;
      }

      // Automatic self-critique & 1-pass repair when quality audit flags defects (<85 or high severity)
      let repaired = false;
      if (!candidate.audit.passed && candidate.audit.issues.length > 0) {
        try {
          const issuesSummary = candidate.audit.issues
            .map((iss, idx) => `${idx + 1}. [${iss.severity.toUpperCase()}] ${iss.message} -> FIX: ${iss.fixHint}`)
            .join('\n');
          const repairPrompt = `SELF-CRITIQUE REPAIR PASS for "${candidate.title}" (Quality score: ${candidate.audit.score}/100).
Fix EVERY audit issue below while keeping the scene rich, anatomically accurate, and faithfully rigged:
${issuesSummary}

Original SVG to repair:
${candidate.svgMarkup.slice(0, 18000)}

Return the complete improved JSON with corrected svgMarkup and rig.`;
          const repairRes = await callModel(repairPrompt);
          const repairRaw = (repairRes.text ?? '').trim();
          if (repairRaw) {
            const repairedCandidate = parseCandidate(repairRaw);
            if (repairedCandidate.ok && repairedCandidate.audit.score >= candidate.audit.score) {
              candidate = repairedCandidate;
              repaired = true;
            }
          }
        } catch {
          // Keep initial valid candidate if repair pass fails
        }
      }

      recordGenerationMetrics(repaired);

      // Automatically promote high-scoring (95+) verified generations into style memory exemplars
      if (candidate.audit.score >= 95) {
        promoteSceneExemplar({
          sceneId: `ai-${Date.now()}`,
          title: candidate.title,
          svgMarkup: candidate.svgMarkup,
          rig: candidate.normalizedRig,
          recipeId,
          notes: `Auto-promoted high-craft generation (audit ${candidate.audit.score}/100${repaired ? ', self-repaired' : ''}).`,
        });
      }

      const scene = buildRiggedSceneEnvelope({
        id: `ai-${Date.now()}`,
        title: candidate.title,
        subtitle: `Rigged · ${candidate.normalizedRig.animations.length} tracks`,
        category: 'AI Generated',
        sourceInspiration: `${recipe.name} · ${safeDomain}`,
        animationType: `Part-Rigged · ${candidate.normalizedRig.animations.length} tracks`,
        icdReference: String(candidate.parsedJson.icdReference || 'Clinical Scene'),
        clinicalSummary: String(candidate.parsedJson.clinicalSummary || ''),
        representationNotes: `Generated with ${recipe.name} adaptive style memory (quality ${candidate.audit.score}/100).`,
        anatomicalNotes: Array.isArray(candidate.parsedJson.anatomicalNotes)
          ? candidate.parsedJson.anatomicalNotes
              .slice(0, 4)
              .map((item: Record<string, unknown>) => ({
                label: String(item?.label || 'Clinical Detail'),
                detail: String(item?.detail || ''),
              }))
          : [],
        viewBox: candidate.viewBox,
        scene: candidate.sceneNode,
        rig: candidate.normalizedRig,
      });

      res.json({
        scene,
        warnings: candidate.warnings,
        audit: candidate.audit,
        repaired,
        learnedFromRefinement,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while generating scene.';
      const status =
        message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      res.status(status).json({
        error:
          status === 403
            ? 'Gemini API key was rejected. Verify your key in Settings > Secrets.'
            : status === 429
              ? 'API quota exceeded. Please wait a moment and retry.'
              : message,
      });
    }
  });

  // Pluggable external reference providers metadata
  app.get('/api/references/providers', (_req, res) => {
    res.json({
      providers: REFERENCE_PROVIDERS.map((p) => p.descriptor),
    });
  });

  // Lightweight reference search (returns metadata + lazy PNG previews only; never bulk-downloads SVGs)
  app.get('/api/references/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const providerId =
        typeof req.query.provider === 'string' && req.query.provider.trim()
          ? req.query.provider.trim().toLowerCase()
          : 'storyset';
      const style = typeof req.query.style === 'string' ? req.query.style : 'all';
      const limit = Number(req.query.limit) || 18;

      const provider = getReferenceProvider(providerId);
      if (!provider) {
        res.status(400).json({ error: `Unknown reference provider "${providerId}".` });
        return;
      }

      const items = await provider.search(q, { style, limit });
      res.json({
        provider: provider.descriptor.id,
        query: q,
        items,
      });
    } catch {
      res.json({
        provider:
          typeof req.query.provider === 'string' && req.query.provider.trim()
            ? req.query.provider.trim().toLowerCase()
            : 'storyset',
        query: typeof req.query.q === 'string' ? req.query.q : '',
        items: [],
        unavailableReason:
          'Live Storyset search is unavailable in this environment. Open any reference site above or drop a Lottie JSON, SVG, or image directly.',
      });
    }
  });

  // On-demand single Storyset SVG import (strictly allowlisted host + sanitized SVG + 1:1 parse + auto-rig)
  app.post('/api/references/import-storyset', async (req, res) => {
    try {
      const { svgUrl, title, style, motionNotes } = req.body ?? {};
      if (typeof svgUrl !== 'string' || !svgUrl.trim()) {
        res.status(400).json({ error: 'Missing svgUrl.' });
        return;
      }
      const cleanTitle =
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 80)
          : 'Storyset Vector';
      const cleanStyle =
        typeof style === 'string' && style.trim() ? style.trim().toLowerCase() : 'amico';

      const svgText = await fetchAllowlistedStorysetSvg(svgUrl.trim());
      const parsed = parseSvgToScene(svgText);
      if (!parsed.valid || !parsed.scene) {
        res.status(422).json({ error: 'Could not parse vector shapes from Storyset SVG.' });
        return;
      }

      const rig = await generateRigForExistingSvg(
        parsed.scene,
        cleanTitle,
        `Storyset ${cleanStyle}`,
        typeof motionNotes === 'string' ? motionNotes : undefined,
      );

      const idSlug = cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);

      const scene = buildRiggedSceneEnvelope({
        id: `storyset-${idSlug || 'vector'}-${cleanStyle}`,
        title: cleanTitle,
        subtitle: `Storyset ${cleanStyle} · ${rig.animations.length} tracks`,
        category: 'Patient Care',
        sourceInspiration: `Storyset · ${cleanStyle}`,
        animationType: `Pure CSS Rig · ${rig.animations.length} tracks`,
        icdReference: `Storyset · ${cleanStyle.toUpperCase()}`,
        clinicalSummary: `Imported 1:1 on demand from Storyset (${cleanStyle}) and rigged in pure editable SVG + CSS @keyframes.`,
        representationNotes: '1:1 parsed Storyset Frame-0 SVG + declarative CSS motion rig.',
        anatomicalNotes: [
          { label: '1:1 Frame-0 Geometry', detail: `Parsed cleanly into ${parsed.viewBox} vector nodes.` },
          { label: 'Pure CSS Rig', detail: `${rig.animations.length} looping tracks with zero external animation runtime.` },
          { label: 'Live Recoloring', detail: `Base accent ${rig.baseAccentColor || '#BA68C8'} remaps dynamically.` },
        ],
        viewBox: parsed.viewBox,
        scene: parsed.scene,
        rig,
      });

      res.json({ scene });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not import Storyset SVG.';
      const status = msg.includes('allowlist') || msg.includes('HTTPS') ? 400 : 502;
      res.status(status).json({ error: msg });
    }
  });

  // Raw SVG file upload -> 1:1 parse + auto-rig
  app.post('/api/references/import-svg', async (req, res) => {
    try {
      const { svgMarkup, title, motionNotes } = req.body ?? {};
      if (typeof svgMarkup !== 'string' || !svgMarkup.includes('<svg')) {
        res.status(400).json({ error: 'Provide valid SVG markup.' });
        return;
      }
      const cleanTitle =
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 80)
          : 'Imported Vector';
      const sanitized = sanitizeExternalSvg(svgMarkup);
      const parsed = parseSvgToScene(sanitized);
      if (!parsed.valid || !parsed.scene) {
        res.status(422).json({ error: 'Uploaded SVG contains no valid vector geometry.' });
        return;
      }

      const rig = await generateRigForExistingSvg(
        parsed.scene,
        cleanTitle,
        'Imported SVG',
        typeof motionNotes === 'string' ? motionNotes : undefined,
      );

      const scene = buildRiggedSceneEnvelope({
        id: `svg-${Date.now()}`,
        title: cleanTitle,
        subtitle: `Imported SVG · ${rig.animations.length} tracks`,
        category: 'AI Generated',
        sourceInspiration: 'Uploaded SVG · 1:1 Rig',
        animationType: `Pure CSS Rig · ${rig.animations.length} tracks`,
        icdReference: 'Uploaded SVG',
        clinicalSummary: `Imported 1:1 from raw SVG and rigged with ${rig.animations.length} pure CSS motion tracks.`,
        representationNotes: '1:1 parsed SVG SceneNode + declarative CSS rig.',
        anatomicalNotes: [
          { label: '1:1 Vector Import', detail: `Preserves original ${parsed.viewBox} paths and fills.` },
          { label: 'Pure CSS Motion', detail: `${rig.animations.length} animated tracks without external runtimes.` },
        ],
        viewBox: parsed.viewBox,
        scene: parsed.scene,
        rig,
      });

      res.json({ scene });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not import SVG.',
      });
    }
  });

  // Lottie JSON -> Pure-Code SVG + CSS compiler (with Gemini vector recreation fallback for raster-only Lotties)
  app.post('/api/references/recreate-lottie', async (req, res) => {
    try {
      const { lottieJson, title, motionNotes } = req.body ?? {};
      if (!lottieJson || typeof lottieJson !== 'object') {
        res.status(400).json({ error: 'Provide a valid Lottie JSON object.' });
        return;
      }

      const doc = lottieJson as LottieDocument;
      const cleanTitle =
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 80)
          : doc.nm || 'Compiled Vector Animation';

      const compiled = compileLottieToMedicalScene(doc, {
        id: `lottie-${Date.now()}`,
        title: cleanTitle,
        category: 'AI Generated',
        icdReference: 'Pure-Code Vector Compilation',
        sourceInspiration: 'Lottie JSON → Pure SVG + CSS',
      });

      if (compiled.ok) {
        res.json({ scene: compiled.scene, mode: 'compiled' });
        return;
      }

      // Raster-embedded Lottie: recreate in pure vector code via Gemini (zero PNGs or Lottie player!)
      if (compiled.result.isRasterOnly && compiled.result.primaryRasterDataUrl) {
        const ai = createAiClient();
        if (!ai) {
          res.status(422).json({
            error:
              'This Lottie file only contains raster PNG images (no vector paths). Configure GEMINI_API_KEY to recreate raster Lotties into pure vector code.',
          });
          return;
        }

        const dataUrl = compiled.result.primaryRasterDataUrl;
        const mimeMatch = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(dataUrl);
        if (!mimeMatch) {
          res.status(422).json({ error: 'Unsupported embedded raster format inside Lottie JSON.' });
          return;
        }
        const [, mimeType, base64Data] = mimeMatch;
        const motionHints = (compiled.result.layerMotionSummary ?? [])
          .map(
            (l) =>
              `- ${l.layerName}: animated [${l.animatedProps.join(', ') || 'static'}]${
                l.rotationRange ? ` rot ${l.rotationRange[0]}°..${l.rotationRange[1]}°` : ''
              }`,
          )
          .join('\n');

        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: [
            { inlineData: { data: base64Data, mimeType } },
            `RECREATE THIS RASTER LOTTIE ARTWORK IN 100% PURE VECTOR SVG CODE + PART RIG (ZERO RASTER IMAGES, ZERO LOTTIE PLAYER).
Title: ${cleanTitle}
Original Lottie layer motion cues:
${motionHints}
Additional notes: ${typeof motionNotes === 'string' && motionNotes.trim() ? motionNotes.trim() : 'Match the original composition, colors, and motion cues faithfully in crisp editable SVG paths.'}`,
          ],
          config: {
            systemInstruction: buildAdaptiveSystemInstruction('lottie-25d', loadStyleMemory()),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                icdReference: { type: Type.STRING },
                clinicalSummary: { type: Type.STRING },
                svgMarkup: { type: Type.STRING },
                rig: buildGeminiRigSchema({
                  includeAccentFields: true,
                  required: ['baseAccentColor', 'parts', 'animations'],
                }),
              },
              required: ['title', 'svgMarkup', 'rig'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '').trim()) as Record<string, unknown>;
        const svgParsed = parseSvgToScene(String(parsed.svgMarkup ?? ''));
        if (!svgParsed.valid || !svgParsed.scene) {
          res.status(502).json({ error: 'Could not vectorize raster Lottie cleanly. Please retry.' });
          return;
        }
        const rawRigObj = (parsed.rig ?? {}) as Record<string, unknown>;
        const rig = normalizeRigForScene(
          svgParsed.scene,
          {
            baseAccentColor:
              typeof rawRigObj.baseAccentColor === 'string'
                ? rawRigObj.baseAccentColor
                : detectDominantAccentHex(svgParsed.scene),
            faceViewBox:
              typeof rawRigObj.faceViewBox === 'string' ? rawRigObj.faceViewBox : undefined,
            intensityMode: rawRigObj.intensityMode === 'fever' ? 'fever' : 'motion',
            parts: parseGeminiPartsArray(rawRigObj.parts),
            animations: Array.isArray(rawRigObj.animations)
              ? (rawRigObj.animations as Array<Record<string, unknown>>)
              : [],
          },
          String(parsed.title || cleanTitle),
          'Recreated in Pure Vector Code',
        );

        res.json({
          mode: 'recreated',
          scene: buildRiggedSceneEnvelope({
            id: `recreated-${Date.now()}`,
            title: String(parsed.title || cleanTitle),
            subtitle: `Pure Vector · ${rig.animations.length} tracks`,
            category: 'AI Generated',
            sourceInspiration: 'Raster Lottie → Pure Vector Code',
            animationType: `Pure CSS Rig · ${rig.animations.length} tracks`,
            icdReference: String(parsed.icdReference || 'Vector Recreation'),
            clinicalSummary: String(
              parsed.clinicalSummary ||
                'Recreated from raster Lottie layers into 100% pure editable SVG + CSS code.',
            ),
            representationNotes: 'Pure vector recreation without Lottie player or embedded PNGs.',
            anatomicalNotes: [],
            viewBox: svgParsed.viewBox,
            scene: svgParsed.scene,
            rig,
          }),
        });
        return;
      }

      res.status(422).json({
        error: compiled.result.error || 'Could not compile Lottie JSON.',
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unexpected error compiling Lottie JSON.',
      });
    }
  });

  // ── Headless Agent REST API (/api/v1/*) for OpenCode, Codex, Claude Code ──
  app.get('/api/v1/schema', (_req, res) => {
    res.json(getAgentSchema());
  });

  app.get('/api/v1/scenes', (_req, res) => {
    res.json({
      ok: true,
      scenes: listAllHeadlessScenes(),
      curves: MOTION_CURVES,
      presets: PRESET_CATALOG,
    });
  });

  app.post('/api/v1/render', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const sceneId = typeof body.sceneId === 'string' ? body.sceneId.trim() : '';
      if (!sceneId || sceneId.length > 80 || !/^[a-z0-9-]+$/i.test(sceneId)) {
        res.status(400).json({ ok: false, error: 'Invalid or missing "sceneId".' });
        return;
      }

      const options: HeadlessRenderOptions = {
        accentColor: typeof body.accentColor === 'string' ? body.accentColor : null,
        speed: typeof body.speed === 'number' ? body.speed : undefined,
        fever: typeof body.fever === 'number' ? body.fever : undefined,
        vectorStyle:
          typeof body.vectorStyle === 'string'
            ? (body.vectorStyle as HeadlessRenderOptions['vectorStyle'])
            : undefined,
        backgroundMode:
          typeof body.backgroundMode === 'string'
            ? (body.backgroundMode as HeadlessRenderOptions['backgroundMode'])
            : undefined,
        mode:
          typeof body.mode === 'string'
            ? (body.mode as HeadlessRenderOptions['mode'])
            : undefined,
        extras: typeof body.extras === 'boolean' ? body.extras : undefined,
      };

      const result = await renderHeadlessScene(sceneId, options, __dirname);
      sendHeadlessRenderResponse(res, result, body.format);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Render failed.';
      const status = /unknown scene id/i.test(message) ? 404 : 400;
      res.status(status).json({ ok: false, error: message });
    }
  });

  app.post('/api/v1/compile-lottie', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!body.lottieJson || typeof body.lottieJson !== 'object' || Array.isArray(body.lottieJson)) {
        res.status(400).json({ ok: false, error: 'Expected a "lottieJson" object in request body.' });
        return;
      }
      const options =
        body.options && typeof body.options === 'object' && !Array.isArray(body.options)
          ? (body.options as HeadlessRenderOptions)
          : {};
      const title = typeof body.title === 'string' ? body.title.slice(0, 120) : undefined;
      const result = compileLottieHeadless(body.lottieJson as LottieDocument, {
        ...options,
        title,
      });
      sendHeadlessRenderResponse(res, result, body.format);
    } catch (err: unknown) {
      res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Lottie compilation failed.',
      });
    }
  });

  app.post('/api/v1/rig-svg', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (typeof body.svgMarkup !== 'string' || !body.svgMarkup.trim()) {
        res.status(400).json({ ok: false, error: 'Expected a non-empty "svgMarkup" string.' });
        return;
      }
      if (body.svgMarkup.length > 2_000_000) {
        res.status(413).json({ ok: false, error: 'svgMarkup exceeds 2MB limit.' });
        return;
      }
      const options =
        body.options && typeof body.options === 'object' && !Array.isArray(body.options)
          ? (body.options as HeadlessRenderOptions)
          : {};
      const rig =
        body.rig && typeof body.rig === 'object' && !Array.isArray(body.rig)
          ? (body.rig as RawAiRigInput)
          : undefined;
      const title = typeof body.title === 'string' ? body.title.slice(0, 120) : undefined;

      const result = rigSvgHeadless(body.svgMarkup, {
        ...options,
        title,
        rig,
      });
      sendHeadlessRenderResponse(res, result, body.format);
    } catch (err: unknown) {
      res.status(422).json({
        ok: false,
        error: err instanceof Error ? err.message : 'SVG rigging failed.',
      });
    }
  });

  // ── Continuous Visual Learning & Style Memory REST API ──
  app.get('/api/v1/style-memory', (_req, res) => {
    res.json({
      ok: true,
      recipes: STYLE_RECIPES,
      memory: loadStyleMemory(),
    });
  });

  app.post('/api/v1/learn', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const action = typeof body.action === 'string' ? body.action.trim() : 'rule';

      if (action === 'upvote') {
        const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
        if (!lessonId) {
          res.status(400).json({ ok: false, error: 'Missing "lessonId".' });
          return;
        }
        const memory = upvoteLesson(lessonId);
        res.json({ ok: true, memory });
        return;
      }

      if (action === 'exemplar') {
        const sceneId = typeof body.sceneId === 'string' ? body.sceneId.trim() : '';
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        const svgMarkup = typeof body.svgMarkup === 'string' ? body.svgMarkup : '';
        if (!sceneId || !title || !svgMarkup.includes('<svg')) {
          res.status(400).json({
            ok: false,
            error: 'Provide valid "sceneId", "title", and "svgMarkup" to learn an exemplar.',
          });
          return;
        }
        if (svgMarkup.length > 2_000_000) {
          res.status(413).json({ ok: false, error: 'svgMarkup exceeds 2MB limit.' });
          return;
        }
        const recipeId = normalizeRecipeId(body.recipeId);
        const rig =
          body.rig && typeof body.rig === 'object' && !Array.isArray(body.rig)
            ? (body.rig as Rig)
            : undefined;
        const notes = typeof body.notes === 'string' ? body.notes.slice(0, 260) : undefined;
        const { memory, exemplar } = promoteSceneExemplar({
          sceneId: sceneId.slice(0, 80),
          title: title.slice(0, 100),
          svgMarkup,
          rig,
          recipeId,
          notes,
        });
        const audit = auditGeneratedSvg(svgMarkup, rig, recipeId, memory.lessons);
        res.json({ ok: true, exemplar, audit, memory });
        return;
      }

      const rule = typeof body.rule === 'string' ? body.rule.trim() : '';
      if (rule.length < 8) {
        res.status(400).json({
          ok: false,
          error: 'Describe a visual rule in at least 8 characters.',
        });
        return;
      }
      const rawCategory = typeof body.category === 'string' ? body.category.trim() : undefined;
      const category =
        rawCategory && VALID_LESSON_CATEGORIES.has(rawCategory as LessonCategory)
          ? (rawCategory as LessonCategory)
          : undefined;
      const recipeId =
        body.recipeId === 'all' ? 'all' : normalizeRecipeId(body.recipeId);
      const source =
        body.source === 'agent' || body.source === 'refinement' || body.source === 'audit'
          ? body.source
          : 'user';

      const { memory, lesson, reinforced } = addOrReinforceLesson({
        rule,
        avoid: typeof body.avoid === 'string' ? body.avoid : undefined,
        recipeId,
        category,
        source,
        sceneTitle: typeof body.sceneTitle === 'string' ? body.sceneTitle : undefined,
      });

      res.json({ ok: true, lesson, reinforced, memory });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not update style memory.',
      });
    }
  });

  app.delete('/api/v1/style-memory/:id', (req, res) => {
    const lessonId = String(req.params.id || '').trim();
    if (!lessonId) {
      res.status(400).json({ ok: false, error: 'Missing lesson id.' });
      return;
    }
    const { memory, deleted } = deleteLesson(lessonId);
    res.json({ ok: true, deleted, memory });
  });

  app.post('/api/v1/audit', (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const svgMarkup = typeof body.svgMarkup === 'string' ? body.svgMarkup : '';
      if (!svgMarkup.includes('<svg')) {
        res.status(400).json({ ok: false, error: 'Expected valid "svgMarkup".' });
        return;
      }
      if (svgMarkup.length > 2_000_000) {
        res.status(413).json({ ok: false, error: 'svgMarkup exceeds 2MB limit.' });
        return;
      }
      const rig =
        body.rig && typeof body.rig === 'object' && !Array.isArray(body.rig)
          ? (body.rig as Rig)
          : undefined;
      const recipeId = normalizeRecipeId(body.recipeId);
      const memory = loadStyleMemory();
      const audit = auditGeneratedSvg(svgMarkup, rig, recipeId, memory.lessons);
      res.json({ ok: true, audit });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Audit failed.',
      });
    }
  });

  app.post('/api/v1/cat-sfx/generate', async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
    const promptSpec = CAT_SFX_PROMPTS[kind];
    if (!promptSpec) {
      res.status(400).json({ ok: false, error: 'Unsupported cat SFX kind.' });
      return;
    }

    const activeTts =
      ttsAi ??
      (process.env.GEMINI_API_KEY
        ? new GoogleGenAI({
            apiKey: process.env.GEMINI_API_KEY,
            apiVersion: 'v1beta',
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          })
        : null);

    if (!activeTts) {
      res.status(503).json({
        ok: false,
        error: 'GEMINI_API_KEY is not configured in environment secrets.',
      });
      return;
    }

    const cachedWav = catSfxWavCache.get(kind);
    if (cachedWav) {
      res.json({ ok: true, kind, mimeType: 'audio/wav', base64Wav: cachedWav, cached: true });
      return;
    }

    try {
      const response = await activeTts.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: promptSpec.text,
                speechMetadata: { style: promptSpec.style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: promptSpec.voice },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ ok: false, error: 'Gemini audio model returned no audio clip.' });
        return;
      }

      catSfxWavCache.set(kind, base64Audio);
      res.json({
        ok: true,
        kind,
        mimeType: 'audio/wav',
        base64Wav: base64Audio,
        cached: false,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to generate cat audio SFX.',
      });
    }
  });

  // Convert oversized or malformed JSON request errors into clean JSON responses
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const errObj = err as { type?: string; status?: number; message?: string } | null;
    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        ok: false,
        error: 'Uploaded payload exceeds the 25MB server limit. Try a smaller image.',
      });
      return;
    }
    if (errObj?.status === 400 && err instanceof SyntaxError) {
      res.status(400).json({ ok: false, error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        etag: true,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedVector Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
