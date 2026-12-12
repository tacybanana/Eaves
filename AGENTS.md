# AGENTS.md — Coding Agent Contract for Eaves

This document defines mandatory rules for all AI coding agents (Claude Code, Cursor, Windsurf, Codex, etc.) working on the **Eaves** repository.

---

## 1. Mandatory Skills (`ponytail` & `karpathy`)

Before planning, writing, or refactoring any code in this repository, agents **MUST** load and follow these two skills:

1. **Skill `ponytail`**
   * Activate and apply all conventions, workflows, and quality standards defined in the user's local `ponytail` skill in this workspace.
2. **Skill `karpathy` (Karpathy Coding Guidelines)**
   * **Think Before Coding:** State assumptions explicitly before writing code. If there is any ambiguity in coordinate projections, meters vs degrees, or GeoJSON structure, state and clarify it—never guess silently.
   * **Simplicity First:** Write the cleanest, most minimal code to complete the active task in `TASKS.md`. Do not *over-engineer* or add abstractions outside `PRD.md`.
   * **Surgical Changes:** Touch only files and functions relevant to the active task. Do not modify unrelated stable code.
   * **Goal-Driven Execution:** Convert every task into objective verification criteria (`npx tsc --noEmit`, `npm run build`, mathematical shadow projection checks, or A* route verification on a preset). Never declare done before verification has been run and passed.

---

## 2. Hard Architecture Rules (Non-Negotiable)

1. **Never Use LLMs for Geometry, Shadows, or Routing:**
   * Solar angle calculation (`src/lib/solar/sunPosition.ts`), shadow polygon projection (`src/lib/solar/shadowProjector.ts`), shade sampling (`src/lib/routing/shadeSampler.ts`), and the A* router (`src/lib/routing/astarRouter.ts`) **must be 100% deterministic** in TypeScript.
   * An LLM may only be called in `src/app/api/analyze-corridor/route.ts` to translate pre-computed `HotspotSegment[]` engine data into a Zod-validated `UrbanInterventionPlan` for the Urban Intervention Advisor.
2. **Building Height Transparency & Canopy Layer:**
   * Every building must carry a `heightSource` property (`osm_height`, `osm_levels`, or `estimated_default`).
   * Never omit the vegetation/tree canopy layer (`natural=tree`, `leisure=park`, `landuse=forest`) when computing `shadeRatio`.
3. **Clamp Shadow Length at Low Solar Altitudes:**
   * When `altitudeDeg < 5°`, `tan(altitudeRad)` approaches zero and shadow length can explode toward infinity. You must enforce a *max shadow length clamp* (e.g., `Math.min(H / Math.tan(alt), H * 4)`) so polygons do not degrade performance or cover the entire map.
4. **App-First, Zero-Login:**
   * The home page (`/`) must render `EavesMap` and the workspace panels directly with no login, no user database, and no long marketing page.
5. **Anti-Timeout Local Presets:**
   * Ensure all 3 area presets in `public/presets/` run smoothly even when the Overpass API is slow or *rate-limited*.

---

## 3. Design & UI Standards

* Strictly follow `DESIGN.md` and use CSS variables from `src/app/globals.css`.
* Apply the `.font-telemetry` class to all coordinate numbers, solar angles, shade percentages, minute durations, and millisecond latencies.
* Ensure all primary controls (Time Slider, Preset Selector, Layer Toggles) are fully keyboard-operable.

---

## 4. Git Workflow & Verification Gates

* **Working Branch:** Do all feature work on `dev` or `exp/<experiment-name>`. **Never push directly to `main`.**
* **Commit Convention (`<type>(<scope>): <summary>`):**
  * **Types:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`, `style`, `build`
  * **Scopes:** `fe` (UI, components, map rendering), `be` (API routes, OSM/weather proxy, types, data), `geo` (solar, shadow and routing engine), `ai` (Urban Advisor, prompts, Zod schema), `ci` (CI/CD, Vercel), `qa` (tests, benchmark, verification), `deps` (dependencies), `docs` (documentation)
  * **Examples:**
    * `feat(geo): add suncalc sun position wrapper`
    * `feat(ai): add urban advisor zod schema`
    * `test(qa): verify shadow direction at 09:00 and 16:00`
    * `ci(ci): add typecheck and build workflow`
    * `docs(docs): update architecture notes`
* **Mandatory Pre-Commit Verification:**
  1. `npx tsc --noEmit` (0 TypeScript errors).
  2. `npm run build` (Next.js production build succeeds).
  3. For changes in `solar/` or `routing/`: verify that scrubbing the hour from `08:00` to `14:00` actually changes shadow polygon direction and changes `shadeCoveragePct` on at least 1 preset route.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
