# Eaves

**Eaves** is a solar-shadow pedestrian routing and urban heat intervention map. A deterministic geometry and routing engine (`suncalc`, `@turf/turf`, and dual A* pathfinding over OpenStreetMap pedestrian networks) projects building shadows and tree canopy for any time of day, compares the *Fastest Route* against the *Shadiest Route*, and surfaces the most sun-exposed sidewalk segments. An optional Urban Intervention Advisor turns those measured hotspots into structured shade recommendations.

## Key Capabilities

- **App-first, zero-login.** The home page opens straight into the map workspace. No account, no user database.
- **Time-of-day shadow projection.** Scrub the time slider and building shadows are recomputed from the real sun position for the selected date and the area's IANA time zone.
- **Fastest vs Shadiest routing.** Two A* searches on the same pedestrian graph: one minimizes distance, the other adds a tunable heat penalty for unshaded meters. The panel reports shade coverage, extra walking minutes, and exposure reduction.
- **Hotspot detection.** The least-shaded segments of the shadiest route are listed with nearby points of interest (bus stops, schools, and similar).
- **Urban Intervention Advisor.** Sends only the pre-computed hotspot data to an LLM and returns a schema-validated plan (trees, awnings, shade structures) for those segments.
- **Three offline presets.** Manhattan Midtown, Singapore CBD / Marina, and Tokyo Shinjuku ship as local OSM snapshots in `public/presets/`, so the app works when the Overpass API is slow or rate-limited.
- **Data transparency.** Every building carries a `heightSource` (`osm_height`, `osm_levels`, `estimated_default`) and every result shows a *Data Confidence* score: the share of buildings with an OSM-verified height.

## Architecture

Eaves keeps a hard boundary between deterministic computation and language-model output.

```
┌──────────────────────────────────────────────┐      ┌──────────────────────────────────────┐
│ Deterministic Geometry & Routing Engine      │      │ Urban Intervention Advisor (LLM)     │
│ (TypeScript, runs in the browser)            │      │ POST /api/analyze-corridor           │
│                                              │      │                                      │
│ sunPosition.ts     suncalc altitude/azimuth  │      │ Input:  HotspotSegment[] + weather   │
│ shadowProjector.ts footprint -> shadow poly  │ ───▶ │         (Zod-validated request)      │
│ graphBuilder.ts    OSM footways -> graph     │      │ Model:  Gemini (JSON output)         │
│ shadeSampler.ts    5 m samples vs shadow +   │      │ Output: UrbanInterventionPlan        │
│                    canopy polygons           │      │         (Zod-validated response)     │
│ astarRouter.ts     fastest + shadiest A*,    │      │                                      │
│                    hotspots, tradeoff        │      │ Never computes geometry, shade or    │
└──────────────────────────────────────────────┘      │ routes.                              │
                                                      └──────────────────────────────────────┘
```

**Engine (`src/lib/solar`, `src/lib/routing`).**

- Sun position comes from `suncalc` for the area center and the exact UTC instant of the chosen local time.
- Shadow length is `L = min(H / tan(altitude), 4H)`. The clamp keeps low-sun shadows from growing without bound.
- Each shadow polygon is the convex hull of the footprint and the footprint translated by `L` away from the sun's azimuth.
- Each footway edge is sampled every 5 m against the shadow polygons and the vegetation canopy (`natural=tree`, `natural=wood`, `leisure=park`, `landuse=forest`) to get a `shadeRatio`.
- The shadiest route uses the edge cost `length × (1 + w × (1 − shadeRatio))`, with heat penalty weight `w = 2.0` by default.

**Advisor (`src/app/api/analyze-corridor`, `src/lib/ai/interventionPrompt.ts`).**

- The request body and the model's JSON reply are both parsed with Zod schemas.
- A reply that fails validation, or that references an `edgeId` or street not in the request, is rejected with a generic error and never shown.
- The advisor is optional: without `GEMINI_API_KEY` the map, shadows, and routing still work, and the advisor panel explains that it is unavailable.

**Supporting API routes.**

- `/api/weather` proxies Open-Meteo (temperature, UV index, cloud cover). If Open-Meteo is unreachable it falls back to fixed values.
- `/api/osm-area` is a rate-limited, cached Overpass proxy for live area fetches.

## Local Setup

Requires Node.js 20 or newer.

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To use the Urban Intervention Advisor, create an optional `.env.local` (see `.env.example`):

```bash
GEMINI_API_KEY=your-key
# GEMINI_MODEL=gemini-3.5-flash-lite   # optional override
```

The key is read only on the server and never sent to the browser.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type check |
| `npm run verify:shadows` | Check shadow projection on all presets (daylight, direction, valid polygons) |
| `npm run verify:routing` | Check dual A* on all presets (shade gain, and shade changing between 08:00 and 14:00) |
| `npm run verify:osm-area` | Check the live OSM area proxy |
| `npm run benchmark` | Re-measure the 9 benchmark scenarios and check them against `src/data/benchmarkData.ts` |
| `npm run benchmark -- --write` | Re-measure and regenerate `src/data/benchmarkData.ts` |

## Benchmark Summary

Measured by `scripts/run-benchmarks.ts` with the same engine code and timestamp conversion the map workspace uses. Setup:

- Reference date `2026-06-21`, converted through each preset's IANA time zone.
- Each preset's default origin and destination, heat penalty weight `2.0`.
- One warm-up run, then the mean of 3 timed runs per scenario.
- Node.js v22.20.0 on win32/x64.

Latencies depend on the machine. Every other column is deterministic and is re-checked by `npm run benchmark`.

| Preset | Local time | Sun alt / az (°) | Projection (ms) | A* (ms) | Total (ms) | Fastest shade | Shadiest shade | Shade gain | Extra min | Data confidence |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Singapore CBD / Marina | 09:00 | 26.5 / 64.3 | 7.75 | 1.26 | 11.76 | 61.4% | 61.4% | **0.0%** ¹ | 0.00 | 80.2% |
| Singapore CBD / Marina | 12:30 | 66.2 / 21.0 | 5.17 | 0.87 | 7.53 | 44.7% | 44.7% | **0.0%** ¹ | 0.00 | 80.2% |
| Singapore CBD / Marina | 16:00 | 42.5 / 301.3 | 3.61 | 0.45 | 6.10 | 71.1% | 72.0% | +0.9% | 0.00 | 80.2% |
| Tokyo Shinjuku | 09:00 | 52.8 / 97.9 | 6.21 | 1.79 | 12.34 | 47.5% | 56.6% | +9.1% | 0.55 | 63.9% |
| Tokyo Shinjuku | 12:30 | 74.1 / 222.9 | 6.70 | 2.08 | 13.89 | 31.2% | 41.0% | +9.8% | 0.63 | 63.9% |
| Tokyo Shinjuku | 16:00 | 33.8 / 276.3 | 5.43 | 2.61 | 12.20 | 49.4% | 77.9% | +28.5% | 1.04 | 63.9% |
| Manhattan Midtown | 09:00 | 37.8 / 90.2 | 6.11 | 2.49 | 15.46 | 64.9% | 85.7% | +20.8% | 0.54 | 81.2% |
| Manhattan Midtown | 12:30 | 71.7 / 159.3 | 5.91 | 3.25 | 15.84 | 29.6% | 65.4% | +35.8% | 1.26 | 81.2% |
| Manhattan Midtown | 16:00 | 48.3 / 259.8 | 6.87 | 1.89 | 14.92 | 71.7% | 96.3% | +24.6% | 0.69 | 81.2% |

Azimuth is in degrees clockwise from north. *Projection* is shadow polygon projection. *A\** covers both searches plus hotspot detection. *Total* adds edge shade sampling to both. Building the graph is excluded because it runs once per preset load.

¹ **Honest edge case.** In Singapore at 09:00 and 12:30 the shadiest route is identical to the fastest route. With a 2.0× heat penalty, no detour on this short CBD corridor scores lower than the direct path, so shade gain is 0%. These rows are kept as measured, not tuned away. At 16:00 the router finds a slightly different variant with +0.9% shade at no measurable extra walking time.

## Known Limitations

- **Building height coverage.** OSM `height` and `building:levels` tags are incomplete. Missing heights fall back to `estimated_default` = 7.0 m (about 2 stories), which underestimates shadows from taller buildings with no height tag. The Data Confidence column shows how much of each preset relies on real tags (63.9% to 81.2% here).
- **Convex hull shadows.** The convex hull of the base and translated footprints overestimates shade for L-shaped, U-shaped, and courtyard buildings. Terrain, roof shapes, overhangs, arcades, and building-to-building occlusion are not modeled.
- **Canopy is binary.** Trees and parks count as full shade regardless of season, crown density, or sun angle.
- **Live OSM areas have no time zone.** `/api/osm-area` returns `timeZone: null` because there is no offline IANA lookup. Callers have to fall back to a preset or browser time zone, or an offset estimated from longitude, so local times for live areas can be off near time zone borders or across DST changes. The shipped presets carry an explicit IANA time zone and are not affected.
- **Static presets.** The snapshots reflect OSM at the time they were fetched and do not include later edits.

## Data Sources & Attribution

- **OpenStreetMap** via the **Overpass API**: buildings, footways, canopy, and points of interest. © OpenStreetMap contributors, licensed under the [ODbL](https://opendatacommons.org/licenses/odbl/).
- **Open-Meteo**: temperature, UV index, and cloud cover ([open-meteo.com](https://open-meteo.com/), CC BY 4.0).
- **CARTO Positron** basemap: © [CARTO](https://carto.com/attributions), map data © OpenStreetMap contributors.
- **suncalc**: solar position. **@turf/turf**: geometry operations.

## Stack

Next.js (App Router), React, TypeScript, Tailwind CSS v4, Lucide icons, MapLibre GL JS, `@turf/turf`, `suncalc`, `@google/genai`, `zod`.

## Contributing

- Branches: `dev` is the integration branch, `exp/*` holds short-lived experiments, and `main` is production. Never push directly to `main`.
- Commits follow `<type>(<scope>): <summary>`. Scopes: `fe`, `be`, `geo`, `ai`, `ci`, `qa`, `deps`, `docs`.
- Before every commit, run `npx tsc --noEmit`, `npm run lint`, and `npm run build`.

## Documentation

- [docs/PRD.md](./docs/PRD.md): product requirements, the deterministic vs LLM boundary, data schemas
- [docs/DESIGN.md](./docs/DESIGN.md): visual design system, MapLibre layer order, `globals.css` tokens
- [docs/TASKS.md](./docs/TASKS.md): phased task board and verification checklist
