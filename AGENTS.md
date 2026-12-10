# AGENTS.md — MedVector Headless Engine Guide

MedVector runs completely **headless** (no browser, no UI, no Lottie player) so coding agents such as **OpenCode**, **Codex**, and **Claude Code** can generate, customize, rig, and export standalone animated `<svg>` files in ~100ms via CLI or HTTP API.

---

## 1. Instant CLI Workflow (Zero Server Needed)

Run directly with `npx tsx scripts/medvector.ts` (or `npm run medvector --`):

```bash
# Discover full machine-readable schema (scenes, presets, curves, CLI & HTTP specs)
npx tsx scripts/medvector.ts schema

# List all 12 built-in + reference animated scenes
npx tsx scripts/medvector.ts list --json

# Inspect all 15 presets and 7 liquid-smooth cubic-bezier curves
npx tsx scripts/medvector.ts presets --json

# Render any built-in or reference scene straight to a standalone animated SVG
# Options: --accent #hex --speed 0.25..4 --fever 0..1 --style soft-clinical|flat-editorial|line-art|high-contrast --bg detailed|simple|hidden --frozen
npx tsx scripts/medvector.ts render pulmonologist-lungs --out public/pulmonologist.svg --json
npx tsx scripts/medvector.ts render nurse-dog-lungs --accent "#38BDF8" --speed 1.15 --out nurse-dog.svg

# Render untouched frame-0 static SVG (for pixel diffs or print)
npx tsx scripts/medvector.ts render laughing-bacteria-rigged --frozen --out bacteria-static.svg

# Compile a vector Lottie JSON file (or stdin via "-") into pure SVG + CSS
npx tsx scripts/medvector.ts compile-lottie path/to/anim.json --title "Heart" --out heart.svg

# Sanitize + auto-rig (or custom-rig) any SVG markup from disk or stdin
cat icon.svg | npx tsx scripts/medvector.ts rig-svg - --rig rig.json --out animated.svg

# One-shot pipe: author SVG + liquid-smooth Rig JSON in a single JSON payload
cat <<'EOF' | npx tsx scripts/medvector.ts compose - --out badge.svg --json
{
  "title": "Breathing Lungs",
  "svgMarkup": "<svg viewBox=\"0 0 200 200\"><g id=\"Lungs\"><ellipse cx=\"75\" cy=\"105\" rx=\"26\" ry=\"42\" fill=\"#FF6332\"/><ellipse cx=\"125\" cy=\"105\" rx=\"26\" ry=\"42\" fill=\"#FF6332\"/></g></svg>",
  "rig": {
    "baseAccentColor": "#FF6332",
    "parts": { "lungs": "Lungs" },
    "animations": [
      { "target": "lungs", "preset": "breathe", "dur": 3.6, "ease": "breathing", "amp": 0.05, "origin": "center" }
    ]
  }
}
EOF
```

---

## 2. Headless HTTP API (`/api/v1/*`)

When the server is running (`npm run dev` on port `3000`):

- `GET /api/v1/schema` — Full machine-readable catalog of scenes, presets, liquid-smooth curves, and API schemas.
- `GET /api/v1/scenes` — List all built-in + reference scenes, presets, and curves.
- `POST /api/v1/render` — Render a scene by ID (`format: "svg"` returns raw `image/svg+xml`, default returns `{ ok, svg, meta, rig }`):
  ```bash
  curl -s -X POST http://localhost:3000/api/v1/render \
    -H 'Content-Type: application/json' \
    -d '{"sceneId":"pulmonologist-lungs","speed":1.0,"format":"svg"}' > pulmonologist.svg
  ```
- `POST /api/v1/compile-lottie` — `{ lottieJson, title?, options?, format? }` -> standalone animated SVG.
- `POST /api/v1/rig-svg` — `{ svgMarkup, rig?, title?, options?, format? }` -> sanitized, animated SVG.

---

## 3. Liquid-Smooth Motion Curves & Presets

Always pass named curves in `AnimSpec.ease` instead of generic `ease-in-out`:

| Curve | CSS Cubic-Bezier | Best Use |
|---|---|---|
| `sine` | `cubic-bezier(0.37, 0, 0.63, 1)` | Continuous hovering, floating, calm idle loops |
| `organic` | `cubic-bezier(0.45, 0.05, 0.55, 0.95)` | Editorial character head nods & posture follow-through |
| `breathing` | `cubic-bezier(0.42, 0, 0.25, 1)` | Physiological 44/56 inhale-exhale torso & lung expansion |
| `pendulum` | `cubic-bezier(0.445, 0.05, 0.55, 0.95)` | Harmonic C1-continuous tail wags, floppy ears, arm sways |
| `elasticSoft` | `cubic-bezier(0.34, 1.32, 0.64, 1)` | Playful subtle buoyancy without harsh bounce |
| `snap` | `cubic-bezier(0.22, 1, 0.36, 1)` | Crisp natural eye blinks & ear twitches |
| `heartbeat` | `cubic-bezier(0.25, 0.1, 0.25, 1)` | Physiological lub-dub cardiac double beat |

Key presets: `breathe`, `float`, `sway`, `wag`, `nod`, `heartbeat`, `sparkle`, `blink`, `pulse`, `drift`, `shiver`, `flash`, `wince`, `grow`, `custom`.

**Important SVG Authoring Rule:** Never put a static SVG `transform="..."` directly on an animated target `<g>` (CSS `@keyframes` overrides `transform`); place any static tilt on an inner child `<g>` instead.
