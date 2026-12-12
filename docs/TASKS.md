# TASKS.md — Eaves Execution Task Board (Structured by Phase)

Use this file together with `docs/PRD.md` and `docs/DESIGN.md`. Complete one task per session and check it off only after verification passes (`npx tsc --noEmit` + functional tests).

---

## Phase 0: Repository Setup & Project Foundation

- [x] Initialize Next.js project (App Router, TypeScript, Tailwind CSS) and install core dependencies: `maplibre-gl`, `@turf/turf`, `suncalc`, `@types/suncalc`, `zod`, `lucide-react`, `@google/genai`.
- [ ] Setup `dev` & `main` branches: `dev` created and pushed to `origin/dev`; `main` has no commits yet (to be decided).
- [x] Copy complete data type contracts into `src/types/eaves.ts`.
- [x] Apply design system and CSS variables from `docs/DESIGN.md` to `src/app/globals.css` and `src/app/layout.tsx` (load sans & mono fonts).
- [x] Phase 0 scaffold commits on `dev`:
  - `e3fcfeb` — `chore(fe): init next.js app router with typescript and tailwind`
  - `fb80747` — `chore(deps): add maplibre-gl, turf, suncalc, zod, lucide-react and genai`
  - `f8d06b4` — `style(fe): apply eaves design tokens, globals.css and font setup`
  - `e6c96dc` — `chore(be): add core eaves type contracts`

---

## Phase 1: OSM Preset Data & Shadow Geometry Engine (Deterministic)

*Branch: `exp/shadow-projection` (from `dev`) -> squash merge into `dev`*

- [ ] Build `src/lib/osm/osmParser.ts`:
  - [ ] Extract buildings by parsing `height`, `building:levels` (`levels * 3.5m`), and explicit `7.0m` fallback (`estimated_default`).
  - [ ] Extract vegetation/canopy layer (`natural=tree` with 4m radius buffer, `leisure=park`, `landuse=forest`).
  - [ ] Extract pedestrian street network (`footway`, `pedestrian`, `residential`, `path`, `living_street`) and nearby POIs (transit stops, schools, parks).
  - [ ] Compute `dataConfidencePct` (Data Confidence metric).
- [ ] Prepare 3 clean GeoJSON preset files in `public/presets/` (e.g., `singapore-cbd.json`, `tokyo-shinjuku.json`, `manhattan-midtown.json`) for instant demos without Overpass timeout risk.
- [ ] Build `src/lib/solar/sunPosition.ts` using `suncalc` (returning complete `SolarPosition` + `isDaylight` flag).
- [ ] Build `src/lib/solar/shadowProjector.ts`:
  - [ ] Compute shadow offset vector from `heightMeters`, `azimuthRad`, and `altitudeRad` with a safe *clamp* for low solar angles.
  - [ ] Construct 2D shadow polygon per building (convex hull / extruded shadow footprint from base footprint) using `@turf/turf`.
- [ ] **Phase 1 Verification:** Test on 1 preset at `09:00`, `12:00`, and `16:00`; confirm shadow polygons are valid, point opposite the solar azimuth, and compute in under 150ms.

---

## Phase 2: Street Graph, Shade Sampler & Dual A* Router

*Branch: `exp/astar-shade-routing` (from `dev`) -> squash merge into `dev`*

- [ ] Build `src/lib/routing/graphBuilder.ts` to convert OSM street networks into a *node-edge* graph with accurate Haversine distances and user coordinate *snapping* to the nearest node.
- [ ] Build `src/lib/routing/shadeSampler.ts`:
  - [ ] Subdivide each edge into sample points every 5 meters.
  - [ ] Test point containment in building shadow polygons and tree canopy polygons (optimize with *bounding box pre-check* to stay fast in the browser).
  - [ ] Return `shadeRatio`, `buildingShadeRatio`, and `canopyShadeRatio` per edge.
- [ ] Build `src/lib/routing/astarRouter.ts`:
  - [ ] Run A* for the Fastest Route (`fastest`, pure distance weight).
  - [ ] Run A* for the Shadiest Route (`shadiest`, weight `length * (1 + heatPenaltyWeight * (1 - shadeRatio))`).
  - [ ] Compute complete `RouteComparison` (`ShadeMetrics`, `tradeoff`, `computeTimeMs`).
  - [ ] Extract top 5 most sun-exposed `HotspotSegment[]` along the route.
- [ ] **Phase 2 Verification:** Run A -> B route tests on a preset at `10:00` vs `15:00`; confirm the Shadiest Route achieves higher `shadeCoveragePct` than the Fastest Route and measure routing time clearly.

---

## Phase 3: Live API Proxies & AI Urban Intervention Advisor

*Branch: `dev`*

- [ ] Build `src/app/api/weather/route.ts` to fetch actual temperature, *apparent temperature*, UV Index, and *cloud cover* from the Open-Meteo API (with clean default fallback when offline).
- [ ] Build `src/app/api/osm-area/route.ts` to support *Live OSM Fetch* outside the 3 area presets (radius safely capped to prevent timeouts).
- [ ] Build `src/lib/ai/interventionPrompt.ts` (strict system prompt + Zod schema for `UrbanInterventionPlan`).
- [ ] Build `src/app/api/analyze-corridor/route.ts` accepting `HotspotSegment[]` + `WeatherContext` and returning structured Urban Intervention Advisor recommendations.
- [ ] **Phase 3 Verification:** Test `/api/analyze-corridor` with a real hotspot payload; confirm output passes Zod validation and references the exact `edgeId` and street names supplied.

---

## Phase 4: Interactive MapLibre Map & Workspace UI

*Branch: `exp/maplibre-layers` (from `dev`) -> squash merge into `dev`*

- [ ] Build `TopNav.tsx` (**Eaves** logo, 3 tabs: `Map Workspace`, `Benchmark & Validation`, `Architecture`, live UV/temperature indicator, GitHub link).
- [ ] Build `EavesMap.tsx` with MapLibre GL JS following the layer order in `docs/DESIGN.md`:
  - [ ] Tree/park canopy layer, building shadow polygon layer (reactive to time of day), 2.5D building extrusions, `Fastest Route` line (dashed orange), `Shadiest Route` line (solid green), and `Hotspots` highlight (red).
  - [ ] Map click interaction to move Origin (A) and Destination (B) points.
- [ ] Build `TimeSliderDock.tsx` (`06:00`–`18:00` slider, Play/Pause timelapse button, solar angle telemetry readout `AZ / ALT`, keyboard shortcuts `Space` and left/right arrows).
- [ ] Build `ControlPanel.tsx` (3 1-Click Area Preset buttons, *Heat Avoidance Weight* slider, layer toggles).
- [ ] Build `ComparisonPanel.tsx` (Fastest Route vs Shadiest Route comparison card, `Data Confidence %` badge, hotspot list, **`Generate Urban Shade Plan`** button with AI recommendation cards).
- [ ] **Phase 4 Verification:** Scrub the Time Slider live; confirm shadows rotate smoothly, routes update automatically when shaded corridors shift, and zero console errors occur.

---

## Phase 5: Benchmark & Architecture Tabs, & Production Release

*Branch: `dev` -> `main` (Tag `v1.0.0`)*

- [ ] Run real measurements across all 3 area presets at 3 different times (9 test scenarios total, including at least 1 honest case where *shade gain* = 0% or both routes are identical) and store results in `src/data/benchmarkData.ts`.
- [ ] Build `BenchmarkView.tsx` (metrics table for projection latency, A* latency, *shade gain*, *Data Confidence*, and a **`Load Scenario on Map`** button on each row).
- [ ] Build `ArchitectureView.tsx` (diagram separating the Deterministic Geometry Engine vs Urban Intervention Advisor, shadow projection formula, and honest limitations regarding OSM building height tag coverage).
- [ ] Test the entire application in an *Incognito* window (zero-login flow, all presets, Urban Intervention Advisor, keyboard navigation).
- [ ] Merge `dev` into `main`, deploy to Vercel Production, and create tag `v1.0.0`.
- [ ] Complete `README.md` (architecture, local setup, benchmark table, and OSM/Open-Meteo data sources).
