import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultStyleMemory,
  extractExemplarFromScene,
  extractLessonFromFeedback,
  normalizeRecipeId,
  type LearnedSceneExemplar,
  type LessonCategory,
  type StyleLesson,
  type StyleMemorySnapshot,
} from '../src/engine/styleLearning';
import type { Rig } from '../src/engine/types';
import type { GenerationVisualStyleId } from '../src/data/externalReferences';

const MEMORY_DIR = path.resolve(process.cwd(), 'data');
const MEMORY_FILE = path.join(MEMORY_DIR, 'style-memory.json');
const MAX_LESSONS = 40;
const MAX_EXEMPLARS = 20;

let cachedMemory: StyleMemorySnapshot | null = null;

function ensureDirectory() {
  if (!fs.existsSync(MEMORY_DIR)) {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });
  }
}

function writeSnapshot(snapshot: StyleMemorySnapshot) {
  snapshot.updatedAt = new Date().toISOString();
  cachedMemory = snapshot;
  try {
    ensureDirectory();
    const tmp = `${MEMORY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tmp, MEMORY_FILE);
  } catch {
    // Non-fatal in read-only sandboxes; keep in-memory cache intact
  }
}

export function loadStyleMemory(): StyleMemorySnapshot {
  if (cachedMemory) return cachedMemory;
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const raw = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8')) as Partial<StyleMemorySnapshot>;
      if (raw && Array.isArray(raw.lessons) && raw.lessons.length > 0) {
        cachedMemory = {
          version: typeof raw.version === 'number' ? raw.version : 1,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
          totalGenerations: typeof raw.totalGenerations === 'number' ? raw.totalGenerations : 0,
          totalAutoRepairs: typeof raw.totalAutoRepairs === 'number' ? raw.totalAutoRepairs : 0,
          lessons: raw.lessons,
          exemplars: Array.isArray(raw.exemplars) ? raw.exemplars : [],
        };
        return cachedMemory;
      }
    }
  } catch {
    // Corrupt file falls back cleanly to seeded defaults
  }

  const seeded = createDefaultStyleMemory();
  writeSnapshot(seeded);
  return seeded;
}

export function addOrReinforceLesson(input: {
  rule: string;
  avoid?: string;
  recipeId?: GenerationVisualStyleId | 'all';
  category?: LessonCategory;
  source?: StyleLesson['source'];
  sceneTitle?: string;
}): { memory: StyleMemorySnapshot; lesson: StyleLesson | null; reinforced: boolean } {
  const memory = loadStyleMemory();
  const cleanRule = input.rule.replace(/\s+/g, ' ').trim();
  if (cleanRule.length < 6) {
    return { memory, lesson: null, reinforced: false };
  }

  const normalizedKey = cleanRule.toLowerCase().slice(0, 64);
  const existing = memory.lessons.find(
    (l) => l.rule.toLowerCase().slice(0, 64) === normalizedKey,
  );
  if (existing) {
    existing.votes += 1;
    existing.confidence = Math.min(0.99, Number((existing.confidence + 0.02).toFixed(2)));
    if (input.avoid && !existing.avoid) {
      existing.avoid = input.avoid.slice(0, 140);
    }
    writeSnapshot(memory);
    return { memory, lesson: existing, reinforced: true };
  }

  const extracted = extractLessonFromFeedback(
    cleanRule,
    input.recipeId === 'all' ? 'amico-bacterium' : input.recipeId,
    input.source ?? 'user',
    input.sceneTitle,
  );
  if (!extracted) {
    return { memory, lesson: null, reinforced: false };
  }

  const nextLesson: StyleLesson = {
    ...extracted,
    recipeId: input.recipeId === 'all' ? 'all' : normalizeRecipeId(input.recipeId),
    category: input.category ?? extracted.category,
    avoid: input.avoid?.trim() ? input.avoid.trim().slice(0, 140) : extracted.avoid,
  };

  memory.lessons = [nextLesson, ...memory.lessons].slice(0, MAX_LESSONS);
  writeSnapshot(memory);
  return { memory, lesson: nextLesson, reinforced: false };
}

export function upvoteLesson(lessonId: string): StyleMemorySnapshot {
  const memory = loadStyleMemory();
  const found = memory.lessons.find((l) => l.id === lessonId);
  if (found) {
    found.votes += 1;
    found.confidence = Math.min(0.99, Number((found.confidence + 0.02).toFixed(2)));
    writeSnapshot(memory);
  }
  return memory;
}

export function deleteLesson(lessonId: string): { memory: StyleMemorySnapshot; deleted: boolean } {
  const memory = loadStyleMemory();
  const before = memory.lessons.length;
  memory.lessons = memory.lessons.filter((l) => l.id !== lessonId);
  const deleted = memory.lessons.length < before;
  if (deleted) {
    writeSnapshot(memory);
  }
  return { memory, deleted };
}

export function promoteSceneExemplar(params: {
  sceneId: string;
  title: string;
  svgMarkup: string;
  rig?: Rig;
  recipeId?: GenerationVisualStyleId;
  notes?: string;
}): { memory: StyleMemorySnapshot; exemplar: LearnedSceneExemplar } {
  const memory = loadStyleMemory();
  const exemplar = extractExemplarFromScene(params);
  memory.exemplars = [
    ...memory.exemplars.filter((e) => e.sceneId !== exemplar.sceneId),
    exemplar,
  ].slice(-MAX_EXEMPLARS);
  writeSnapshot(memory);
  return { memory, exemplar };
}

export function recordGenerationMetrics(repaired: boolean): StyleMemorySnapshot {
  const memory = loadStyleMemory();
  memory.totalGenerations += 1;
  if (repaired) memory.totalAutoRepairs += 1;
  writeSnapshot(memory);
  return memory;
}
