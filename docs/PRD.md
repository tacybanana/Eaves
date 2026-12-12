# PRD: Eaves — Solar-Shadow Pedestrian Routing & Urban Heat Intervention Engine

**Product Name:** Eaves  
**Domain:** Smart Infrastructure (Smart Cities & Sustainable Communities)  
**Architecture Model:** Model A — Deterministic Geometry & Routing Engine + AI Urban Intervention Advisor  

---

## 1. Product Summary & Root Problem

* **One-Liner:** A real-time solar-shadow pedestrian navigation map that compares the Fastest Route vs the Shadiest Route, while objectively mapping priority urban shade intervention points.
* **Real-World Problem:** The *Urban Heat Island* (UHI) effect makes walking in cities hazardous for seniors, daily commuters, and outdoor workers. Standard navigation apps (Google Maps, Apple Maps) only optimize for distance or travel time without accounting for direct solar radiation exposure, building shadows, or tree canopy. Meanwhile, urban planners lack sidewalk-segment-level data to identify the most critical points for planting shade trees or installing transit canopies.
* **Two-Way Impact:**
  1. **For Residents (Pedestrians):** Receive the mathematically shadiest walking route for a given time of day, complete with *Shade Coverage (%)* and *Time-vs-Shade Tradeoff* comparisons.
  2. **For Urban Planners:** Aggregating street segments with the highest solar exposure scores automatically produces a priority map for green infrastructure interventions (shade trees, canopies, or *cool pavement*).

---

## 2. Hard Architecture Boundaries (Deterministic vs AI)

The core principle of **Eaves** is **zero hallucination in geometry and routing**:

| Component | Executor | Responsibility |
| :--- | :--- | :--- |
| **Solar Geometry Engine** | **100% Deterministic** (TypeScript + `suncalc`) | Computes solar *azimuth* and *elevation* from `(lat, lng)` coordinates and timestamp. |
| **Shadow Projection Engine** | **100% Deterministic** (TypeScript + `@turf/turf`) | Projects 2D shadow polygons for every building and tree/park canopy onto the street surface. |
| **Weighted Routing Engine** | **100% Deterministic** (TypeScript A* / Dijkstra) | Computes *Fastest Route* vs *Shadiest Route* over a real OSM pedestrian graph using solar exposure weights. |
| **Data Transparency Scorer** | **100% Deterministic** (TypeScript) | Computes the percentage of buildings with verified native height tags (`height`/`building:levels`) vs fallback estimates. |
| **Urban Intervention Advisor** | **LLM (Structured JSON + Zod)** | **Only** reads the highest-exposure street segments computed by the geometry engine (along with nearby facility context such as transit stops/schools) to produce prioritized urban intervention recommendations. **Forbidden from computing routes, distances, or shadows.** |

---

## 3. Data Flow & Deterministic Engine Specification

```text
[1. Input: City Location / 3 Area Presets + Points A -> B + Time Slider (06:00–18:00)]
                 |
                 v
[2. Data Fetcher Layer (Cached + Live Fallback)]
    ├── OpenStreetMap (Overpass API): Footways, Buildings (height/levels), Trees/Parks, POIs
    └── Open-Meteo API: Actual Temperature (°C), Apparent Temperature, UV Index, Cloud Cover (%)
                 |
                 v
[3. Solar & Shadow Compiler (src/lib/solar/)]
    - Compute Sun Azimuth (α) & Altitude (β) via suncalc
    - Shadow length: L = H / tan(β)  (bounded by max clamp at very low β)
    - Project building polygons + tree/park canopy polygons -> Union Shadow Layer
                 |
                 v
[4. Edge Shade Sampler & Weighted Graph Builder (src/lib/routing/)]
    - Subdivide each street segment (edge) into sample points every 5 meters
    - Test points against Shadow Polygons or Tree Canopy -> compute shadeRatio (0.0 – 1.0)
    - Edge Weights:
        cost_fastest = length_m
        cost_shadiest = length_m * (1 + heatPenaltyWeight * (1 - shadeRatio))
                 |
                 v
[5. Dual A* Pathfinding + Metrics Comparator]
    - Output: Fastest GeoJSON vs Shadiest GeoJSON
    - Metrics: Shade Coverage (%), Solar Exposure Index, Time Delta (minutes), Data Confidence (%)
                 |
                 v
[6. AI Urban Intervention Advisor (/api/analyze-corridor)]
    - Input: Top 5 hottest segments (coordinates, length, shadeRatio, UV, nearby POIs)
    - Output: Structured intervention plan (Type: Tree Canopy / Transit Shelter / Pergola)
```

### Handling Technical Gaps (Required in System)
1. **Building Height Transparency (Honest Fallback):** If an OSM building polygon has neither `height` nor `building:levels`, the system applies an explicit fallback height (e.g., `7.0m` / ~2 stories) and marks the building with `heightSource: 'estimated_default'`. The HUD displays the **Data Confidence** metric (e.g., `78% Verified Building Heights`).
2. **Vegetation & Tree Canopy Layer:** Beyond building shadows, the engine must pull OSM tags `natural=tree`, `landuse=forest`, `leisure=park`, and `natural=wood` as shaded zones (*canopy buffer*) so low-rise residential neighborhoods remain accurate.
3. **Resilience Against Overpass API Timeouts:** Provide **3 Area Presets** with locally cached GeoJSON snapshots in `public/presets/` (e.g., *Singapore CBD / Marina*, *Tokyo Shinjuku*, *Manhattan Midtown*) so demos and testing run in milliseconds without *rate-limit* risk, while still offering a *Live OSM Fetch* mode for arbitrary coordinates.
   * *Live OSM Fetch time zone:* `/api/osm-area` returns `timeZone: null` because there is no offline IANA time zone lookup. Clients fall back to the preset or browser time zone, or a longitude-based offset estimate.
4. **Convex Hull Shadow Approximation (Known Limitation):** Building shadows are projected as the convex hull of the base footprint and translated shadow footprint, which guarantees valid single polygons at low cost but overestimates shade for concave footprints (e.g., L- or U-shaped buildings).

---

## 4. Core Data Schemas (`src/types/eaves.ts`)

```typescript
export interface SolarPosition {
  altitudeRad: number;
  azimuthRad: number;
  altitudeDeg: number;
  azimuthDeg: number;
  isDaylight: boolean;
}

export interface WeatherContext {
  temperatureC: number;
  apparentTempC: number;
  uvIndex: number;
  cloudCoverPct: number;
  timestampIso: string;
}

export interface BuildingFeature {
  id: string;
  footprint: GeoJSON.Polygon;
  heightMeters: number;
  heightSource: 'osm_height' | 'osm_levels' | 'estimated_default';
}

export interface ShadeMetrics {
  distanceMeters: number;
  estimatedWalkMinutes: number;
  shadeCoveragePct: number;       // 0 - 100
  buildingShadePct: number;
  canopyShadePct: number;
  solarExposureScore: number;     // Exposure index (0 = full shade, 100 = full sun)
}

export interface RouteComparison {
  fastest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  shadiest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  tradeoff: {
    extraMinutes: number;
    shadeGainPct: number;
    exposureReductionPct: number;
  };
  hotspots: HotspotSegment[];     // Most sun-exposed segments along the route
  computeTimeMs: number;
  dataConfidencePct: number;      // % of buildings with OSM-verified height
}

export interface HotspotSegment {
  edgeId: string;
  streetName: string;
  coordinates: [number, number][];
  lengthMeters: number;
  shadeRatio: number;
  nearbyPois: string[];           // e.g. ["Bus Stop", "Primary School"]
}

export interface UrbanInterventionPlan {
  summary: string;
  interventions: Array<{
    targetStreet: string;
    edgeId: string;
    recommendedType: 'street_trees' | 'transit_canopy' | 'shade_pergola' | 'cool_pavement';
    rationale: string;
    priorityScore: 'HIGH' | 'MEDIUM';
  }>;
}
```

---

## 5. Application Layout (App-First, Zero-Login)

The root URL (`/`) opens directly into the full-viewport interactive map with no login wall or long marketing landing page.

* **Top Bar (48px):** **Eaves** logo | 3 Tabs (`Map Workspace`, `Benchmark & Validation`, `Architecture`) | Area Preset Selector + Live Weather/UV Indicator + GitHub Link.
* **Map Workspace (Full-Bleed Interactive Map + Floating Panels):**
  * **Left Panel (Control & Routing, ~300px):** Select a 1-Click Area Preset, pick Origin/Destination (click map or choose built-in route scenarios), **Heat Avoidance Weight** slider (Balanced vs Maximum Shade), and layer toggles (*Building Shadows*, *Tree Canopy*, *Heat Hotspots*).
  * **Bottom Floating Dock (Time Slider — Primary Interactive Highlight):** Interactive `06:00` – `18:00` time slider with *Play/Pause Timelapse* button. Scrubbing the slider rotates all building shadows in *real time* and recalculates route geometries live.
  * **Right Panel (Comparison & Urban Intervention Advisor, ~340px):** Live **Fastest Route vs Shadiest Route** comparison card (shade percentage, minute delta, *Solar Exposure Score*), **Data Confidence** badge, hottest street *Hotspots* list, and **`Generate Urban Shade Plan`** button (invokes the AI Urban Intervention Advisor).
* **Benchmark & Validation Tab:** Performance table across 3 different city districts at 3 different times (09:00, 12:30, 16:00) showing shadow projection latency (ms), A* routing latency (ms), *shade gain* percentage, *Data Confidence*, plus 1 honest edge case where the Shadiest Route and Fastest Route are identical (e.g., solar zenith or no alternative corridor).

---

## 6. Tech Stack & Folder Structure

* **Framework:** Next.js (App Router) + React + TypeScript
* **Styling:** Tailwind CSS + Lucide Icons
* **Map & Geometry:** MapLibre GL JS (`maplibre-gl`) + `@turf/turf` + `suncalc`
* **AI & Schema:** Gemini API (Structured JSON Output) + `zod`
* **Data Sources:** OpenStreetMap (Overpass API) + Open-Meteo API
* **Deploy:** Vercel (`main` -> Production, `dev` -> Preview)

```text
Eaves/
├── public/
│   └── presets/                 # OSM GeoJSON snapshots for 3 cities (zero-timeout demo)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── osm-area/route.ts         # Overpass API proxy & normalizer
│   │   │   ├── weather/route.ts          # Open-Meteo proxy (UV, temp, cloud)
│   │   │   └── analyze-corridor/route.ts # AI Urban Intervention Advisor (Zod)
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx             # App-First Map Workspace
│   ├── components/
│   │   ├── layout/TopNav.tsx
│   │   ├── map/
│   │   │   ├── EavesMap.tsx              # MapLibre GL Canvas + Shadow & Route Layers
│   │   │   ├── TimeSliderDock.tsx        # 06:00-18:00 Slider + Timelapse
│   │   │   ├── ControlPanel.tsx          # Preset, Route A/B, Layer Toggles
│   │   │   └── ComparisonPanel.tsx       # Metrics, Data Confidence, AI Advisor
│   │   ├── benchmark/BenchmarkView.tsx
│   │   └── architecture/ArchitectureView.tsx
│   ├── lib/
│   │   ├── solar/
│   │   │   ├── sunPosition.ts            # Deterministic suncalc wrapper
│   │   │   └── shadowProjector.ts        # 2D shadow polygon projection (Turf)
│   │   ├── routing/
│   │   │   ├── graphBuilder.ts           # Convert OSM footways -> Adjacency Graph
│   │   │   ├── shadeSampler.ts           # 5m point sampling against shadows & canopy
│   │   │   └── astarRouter.ts            # Dual A* (Fastest vs Shadiest) + Hotspot Detector
│   │   ├── osm/
│   │   │   └── osmParser.ts              # Parse height/levels + fallback + canopy extractor
│   │   └── ai/
│   │       └── interventionPrompt.ts     # Strict prompt + Zod schema for Urban Intervention Advisor
│   ├── data/benchmarkData.ts
│   └── types/eaves.ts
├── docs/
│   ├── DESIGN.md
│   ├── PRD.md
│   └── TASKS.md
└── README.md
```

---

## 7. Git & Branching Strategy (3-Layer Lean Solo Git)

1. **`main` (Production):** Connected to Vercel Production. Never push unverified code directly to `main`. Only accept merges from `dev` after passing `npx tsc --noEmit`, `npm run build`, and visual map verification.
2. **`dev` (Integration / Staging):** Daily working branch. Automatically receives a Vercel Preview URL.
3. **`exp/<experiment-name>` (Experiment Branches):** Branched from `dev` for higher-risk technical modules:
   * `exp/shadow-projection` (verify polygon shadow projection accuracy & speed in Turf.js)
   * `exp/astar-shade-routing` (verify OSM street graph performance & A* weights in the browser)
   * `exp/maplibre-layers` (verify 3D building extrusions + shadow polygons + slider animation)
   * Once verified, *squash merge* into `dev`.

### Commit Convention
Use **Conventional Commits** with the format `<type>(<scope>): <summary>`:

* **Types:** `feat`, `fix`, `chore`, `refactor`, `perf`, `test`, `docs`, `style`, `build`
* **Scopes:**
  * `fe` (UI, components, map rendering)
  * `be` (API routes, OSM/weather proxy, types, data)
  * `geo` (solar, shadow and routing engine)
  * `ai` (Urban Advisor, prompts, Zod schema)
  * `ci` (CI/CD, Vercel)
  * `qa` (tests, benchmark, verification)
  * `deps` (dependencies)
  * `docs` (documentation)
* **Examples:**
  * `feat(geo): add suncalc sun position wrapper`
  * `feat(ai): add urban advisor zod schema`
  * `test(qa): verify shadow direction at 09:00 and 16:00`
  * `ci(ci): add typecheck and build workflow`
  * `docs(docs): update architecture notes`

```bash
git checkout -b dev
git push -u origin dev
```
