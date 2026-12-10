#!/usr/bin/env tsx
/**
 * MedVector Headless CLI — fast zero-UI animated SVG generator for coding agents
 * (OpenCode, Codex, Claude Code) and automated pipelines.
 *
 * Usage:
 *   npx tsx scripts/medvector.ts list [--json]
 *   npx tsx scripts/medvector.ts presets [--json]
 *   npx tsx scripts/medvector.ts schema
 *   npx tsx scripts/medvector.ts render <scene-id> [--accent #hex] [--speed 1] [--fever 0.5] [--style ...] [--bg ...] [--frozen] [--out file.svg] [--json]
 *   npx tsx scripts/medvector.ts compile-lottie <file.json | -> [--title "..."] [--out file.svg] [--json]
 *   npx tsx scripts/medvector.ts rig-svg <file.svg | -> [--rig rig.json] [--title "..."] [--out file.svg] [--json]
 *   npx tsx scripts/medvector.ts compose <spec.json | -> [--out file.svg] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  compileLottieHeadless,
  getAgentSchema,
  listAllHeadlessScenes,
  PRESET_CATALOG,
  renderHeadlessScene,
  rigSvgHeadless,
  type HeadlessRenderOptions,
  type HeadlessRenderResult,
} from '../src/engine/headlessEngine';
import { MOTION_CURVES } from '../src/engine/presets';
import type { LottieDocument } from '../src/engine/compileLottieToRig';
import type { RawAiRigInput } from '../src/engine/parseSvgToScene';
import type { BackgroundMode, VectorStyleId } from '../src/types/medicalSvg';

interface ParsedArgs {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const [command = 'help', ...rest] = argv;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 0) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = rest[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(token);
    }
  }
  return { command, positional, flags };
}

function readTextInput(source: string): string {
  if (source === '-') {
    return fs.readFileSync(0, 'utf8');
  }
  return fs.readFileSync(path.resolve(source), 'utf8');
}

function extractRenderOptions(flags: Record<string, string | boolean>): HeadlessRenderOptions {
  const opts: HeadlessRenderOptions = {};
  if (typeof flags.accent === 'string') opts.accentColor = flags.accent;
  if (typeof flags.speed === 'string') opts.speed = Number(flags.speed);
  if (typeof flags.fever === 'string') opts.fever = Number(flags.fever);
  if (typeof flags.style === 'string') opts.vectorStyle = flags.style as VectorStyleId;
  if (typeof flags.bg === 'string') opts.backgroundMode = flags.bg as BackgroundMode;
  if (flags.frozen === true) opts.mode = 'frozen';
  else if (flags.pause === true) opts.mode = 'pause';
  else if (typeof flags.mode === 'string') opts.mode = flags.mode as HeadlessRenderOptions['mode'];
  if (typeof flags.scope === 'string') opts.scopeId = flags.scope;
  return opts;
}

function emitResult(result: HeadlessRenderResult, flags: Record<string, string | boolean>) {
  const outPath = typeof flags.out === 'string' ? path.resolve(flags.out) : null;
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, result.svg, 'utf8');
  }

  if (flags.json === true) {
    const payload = outPath
      ? { ok: true, outPath, meta: result.meta }
      : { ok: true, meta: result.meta, svg: result.svg };
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  if (outPath) {
    process.stdout.write(
      `Wrote ${result.meta.bytes} bytes (${result.meta.trackCount} tracks, ${result.meta.nodeCount} nodes) -> ${outPath}\n`,
    );
  } else {
    process.stdout.write(result.svg);
    if (!result.svg.endsWith('\n')) process.stdout.write('\n');
  }
}

function printHelp() {
  process.stdout.write(
    [
      'MedVector Headless CLI (pure-code SVG + CSS animation engine)',
      '',
      'Commands:',
      '  list [--json]                                  List all built-in & reference scenes',
      '  presets [--json]                               List all 15 animation presets & 7 liquid-smooth curves',
      '  schema                                         Print full machine-readable agent JSON schema',
      '  render <scene-id> [options]                    Render a built-in/reference scene to standalone animated SVG',
      '  compile-lottie <file.json | -> [options]       Compile vector Lottie JSON to standalone animated SVG',
      '  rig-svg <file.svg | -> [--rig rig.json]        Sanitize, parse & animate any SVG markup',
      '  compose <spec.json | -> [options]              One-shot JSON { title, svgMarkup, rig, options } -> SVG',
      '',
      'Render Options:',
      '  --accent #RRGGBB    Remap primary accent color',
      '  --speed <0.25..4>   Playback speed multiplier (default: 1)',
      '  --fever <0..1>      Motion/symptom intensity (default: 0.5)',
      '  --style <id>        soft-clinical | flat-editorial | line-art | high-contrast',
      '  --bg <mode>         detailed | simple | hidden',
      '  --frozen            Output untouched frame-0 static SVG',
      '  --out <file.svg>    Write SVG to disk instead of stdout',
      '  --json              Emit machine-readable JSON metadata/output',
      '',
    ].join('\n'),
  );
}

async function main() {
  const { command, positional, flags } = parseCliArgs(process.argv.slice(2));

  switch (command) {
    case 'help':
    case '--help':
    case '-h': {
      printHelp();
      return;
    }

    case 'schema': {
      process.stdout.write(`${JSON.stringify(getAgentSchema(), null, 2)}\n`);
      return;
    }

    case 'list': {
      const scenes = listAllHeadlessScenes();
      if (flags.json === true) {
        process.stdout.write(`${JSON.stringify({ ok: true, count: scenes.length, scenes }, null, 2)}\n`);
      } else {
        for (const s of scenes) {
          process.stdout.write(
            `${s.id.padEnd(32)} ${s.source.padEnd(15)} ${s.category.padEnd(16)} ${s.title}\n`,
          );
        }
      }
      return;
    }

    case 'presets': {
      if (flags.json === true) {
        process.stdout.write(
          `${JSON.stringify({ ok: true, curves: MOTION_CURVES, presets: PRESET_CATALOG }, null, 2)}\n`,
        );
      } else {
        process.stdout.write('Liquid-Smooth Curves:\n');
        for (const [name, bezier] of Object.entries(MOTION_CURVES)) {
          process.stdout.write(`  ${name.padEnd(14)} ${bezier}\n`);
        }
        process.stdout.write('\nAnimation Presets:\n');
        for (const p of PRESET_CATALOG) {
          process.stdout.write(`  ${p.name.padEnd(14)} [${p.defaultCurve.padEnd(13)}] ${p.summary}\n`);
        }
      }
      return;
    }

    case 'render': {
      const sceneId = positional[0];
      if (!sceneId) {
        throw new Error('Missing <scene-id>. Run "list" to see available scene IDs.');
      }
      const result = await renderHeadlessScene(sceneId, extractRenderOptions(flags));
      emitResult(result, flags);
      return;
    }

    case 'compile-lottie': {
      const input = positional[0];
      if (!input) {
        throw new Error('Missing <file.json | -> argument.');
      }
      const raw = readTextInput(input);
      const doc = JSON.parse(raw) as LottieDocument;
      const result = compileLottieHeadless(doc, {
        ...extractRenderOptions(flags),
        title: typeof flags.title === 'string' ? flags.title : undefined,
      });
      emitResult(result, flags);
      return;
    }

    case 'rig-svg': {
      const input = positional[0];
      if (!input) {
        throw new Error('Missing <file.svg | -> argument.');
      }
      const svgMarkup = readTextInput(input);
      let rig: RawAiRigInput | undefined;
      if (typeof flags.rig === 'string') {
        rig = JSON.parse(readTextInput(flags.rig)) as RawAiRigInput;
      }
      const result = rigSvgHeadless(svgMarkup, {
        ...extractRenderOptions(flags),
        title: typeof flags.title === 'string' ? flags.title : undefined,
        rig,
      });
      emitResult(result, flags);
      return;
    }

    case 'compose': {
      const input = positional[0];
      if (!input) {
        throw new Error('Missing <spec.json | -> argument.');
      }
      const spec = JSON.parse(readTextInput(input)) as {
        id?: string;
        title?: string;
        svgMarkup?: string;
        rig?: RawAiRigInput;
        options?: HeadlessRenderOptions;
      };
      if (!spec.svgMarkup) {
        throw new Error('compose spec JSON requires an "svgMarkup" field.');
      }
      const result = rigSvgHeadless(spec.svgMarkup, {
        ...spec.options,
        ...extractRenderOptions(flags),
        id: spec.id,
        title: typeof flags.title === 'string' ? flags.title : spec.title,
        rig: spec.rig,
      });
      emitResult(result, flags);
      return;
    }

    default:
      throw new Error(`Unknown command "${command}". Run with --help for usage.`);
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
});
