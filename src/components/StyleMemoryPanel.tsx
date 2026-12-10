import { useCallback, useEffect, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Plus,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { GenerationVisualStyleId } from '../data/externalReferences';
import type { StyleMemorySnapshot } from '../engine/styleLearning';
import type { MedicalScene, StudioConfig } from '../types/medicalSvg';
import { compileStandaloneSvg } from '../utils/svgEngine';

interface StyleMemoryPanelProps {
  activeScene: MedicalScene;
  config: StudioConfig;
  visualStyle: GenerationVisualStyleId;
  refreshSignal: number;
}

export function StyleMemoryPanel({
  activeScene,
  config,
  visualStyle,
  refreshSignal,
}: StyleMemoryPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [memory, setMemory] = useState<StyleMemorySnapshot | null>(null);
  const [ruleInput, setRuleInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMemory = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/style-memory');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.memory) {
        setMemory(data.memory as StyleMemorySnapshot);
      }
    } catch {
      // Non-fatal if server is restarting
    }
  }, []);

  useEffect(() => {
    loadMemory();
  }, [loadMemory, refreshSignal]);

  async function handleTeachRule(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = ruleInput.trim();
    if (trimmed.length < 8) {
      setError('Enter at least 8 characters describing the visual rule.');
      return;
    }
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      const res = await fetch('/api/v1/learn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rule',
          rule: trimmed,
          recipeId: visualStyle,
          sceneTitle: activeScene.title,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not save rule.');
        return;
      }
      if (data?.memory) setMemory(data.memory as StyleMemorySnapshot);
      setRuleInput('');
      setNotice(data?.reinforced ? 'Reinforced existing visual rule.' : 'Learned new visual rule.');
    } catch {
      setError('Could not reach Style Memory service.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleLearnActiveScene() {
    setError(null);
    setNotice(null);
    setIsBusy(true);
    try {
      const svgMarkup = compileStandaloneSvg(activeScene, config, { staticExport: true });
      const res = await fetch('/api/v1/learn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'exemplar',
          sceneId: activeScene.id,
          title: activeScene.title,
          svgMarkup,
          rig: activeScene.rigged?.rig,
          recipeId: visualStyle,
          notes: `Promoted from Studio (${activeScene.sourceInspiration}).`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not learn from active scene.');
        return;
      }
      if (data?.memory) setMemory(data.memory as StyleMemorySnapshot);
      const scoreText =
        typeof data?.audit?.score === 'number' ? ` · quality ${data.audit.score}/100` : '';
      setNotice(`Learned "${activeScene.title}" as reference${scoreText}.`);
    } catch {
      setError('Could not reach Style Memory service.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleUpvote(lessonId: string) {
    try {
      const res = await fetch('/api/v1/learn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upvote', lessonId }),
      });
      const data = await res.json();
      if (res.ok && data?.memory) {
        setMemory(data.memory as StyleMemorySnapshot);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  async function handleDelete(lessonId: string) {
    try {
      const res = await fetch(`/api/v1/style-memory/${encodeURIComponent(lessonId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data?.memory) {
        setMemory(data.memory as StyleMemorySnapshot);
      }
    } catch {
      // Ignore transient network errors
    }
  }

  const ruleCount = memory?.lessons.length ?? 0;
  const exemplarCount = memory?.exemplars.length ?? 0;

  return (
    <div className="pt-3 border-t border-slate-100">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer group"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
          <BookOpen className="w-3.5 h-3.5 text-slate-500" />
          Style Memory
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
          <span>
            {ruleCount} {ruleCount === 1 ? 'rule' : 'rules'} · {exemplarCount}{' '}
            {exemplarCount === 1 ? 'ref' : 'refs'}
          </span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="mt-2.5 space-y-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleLearnActiveScene}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg disabled:opacity-60 transition-colors cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-slate-600" />
            Learn from &ldquo;{activeScene.title}&rdquo;
          </button>

          <form onSubmit={handleTeachRule} className="flex items-center gap-1.5" noValidate>
            <label htmlFor="teach-style-rule" className="sr-only">
              Teach visual style rule
            </label>
            <input
              id="teach-style-rule"
              type="text"
              value={ruleInput}
              onChange={(e) => {
                setRuleInput(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Teach rule (e.g. keep soft coral cheeks)..."
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={isBusy}
              aria-label="Add learned style rule"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add
            </button>
          </form>

          {error && (
            <p role="alert" className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1.5">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1.5">
              {notice}
            </p>
          )}

          {memory && memory.lessons.length > 0 && (
            <ul
              data-testid="style-memory-lessons"
              className="space-y-1.5 max-h-[210px] overflow-y-auto pr-0.5"
            >
              {memory.lessons.map((lesson) => (
                <li
                  key={lesson.id}
                  className="p-2 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {lesson.category}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpvote(lesson.id)}
                        aria-label={`Reinforce rule: ${lesson.rule.slice(0, 40)}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded cursor-pointer"
                      >
                        <ThumbsUp className="w-2.5 h-2.5" />
                        {lesson.votes}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(lesson.id)}
                        aria-label={`Delete rule: ${lesson.rule.slice(0, 40)}`}
                        className="p-0.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-700">{lesson.rule}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
