# Eaves

**Eaves** is a solar-shadow pedestrian routing and urban heat intervention map. Using a deterministic geometry and routing engine (`suncalc`, `@turf/turf`, and dual A* pathfinding over OpenStreetMap pedestrian networks), it projects real-time building shadows and tree canopies to compare the *Fastest Route* against the *Shadiest Route* across the day, while surfacing exposed sidewalk hotspots for structured AI-assisted urban shade recommendations.

## Stack

- **Framework:** Next.js (App Router), React, TypeScript
- **Styling & Icons:** Tailwind CSS v4, Lucide Icons (`lucide-react`)
- **Map & Geometry:** MapLibre GL JS (`maplibre-gl`), `@turf/turf`, `suncalc`
- **AI & Validation:** Gemini API (`@google/genai`), `zod`
- **Data Sources:** OpenStreetMap (Overpass API + local presets), Open-Meteo API

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

> **Environment note:** `GEMINI_API_KEY` will be required starting in Phase 3 for the `/api/analyze-corridor` Urban Intervention Advisor endpoint.

## Scripts

- `npm run dev` — Start the Next.js development server
- `npm run build` — Create an optimized production build
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint checks

## Branch Strategy & Commit Convention

- `dev` — Daily integration and staging branch
- `exp/*` — Short-lived experiment branches (squash-merged back into `dev`)
- `main` — Production branch

All commits follow the scoped Conventional Commits format (`<type>(<scope>): <summary>`) defined in [AGENTS.md](./AGENTS.md).

## Documentation

- [PRD.md](./PRD.md) — Product requirements, deterministic vs AI boundaries, data schemas, and architecture
- [DESIGN.md](./DESIGN.md) — Visual design system, MapLibre layer order, and `globals.css` tokens
- [TASKS.md](./TASKS.md) — Phased execution task board and verification checklist
- [AGENTS.md](./AGENTS.md) — Coding agent guardrails, commit rules, and verification gates
