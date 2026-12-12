'use client';

import {
  ArrowRight,
  Binary,
  Box,
  Cpu,
  Database,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trees,
} from 'lucide-react';
import { BENCHMARK_SCENARIOS } from '@/data/benchmarkData';

const totalLatencies = BENCHMARK_SCENARIOS.map((s) => s.totalLatencyMs);
const LATENCY_RANGE = `${Math.floor(Math.min(...totalLatencies))}–${Math.ceil(
  Math.max(...totalLatencies)
)} ms`;

interface PipelineStage {
  step: string;
  modulePath: string;
  title: string;
  detail: string;
}

const DETERMINISTIC_STAGES: PipelineStage[] = [
  {
    step: '01',
    modulePath: 'src/lib/solar/sunPosition.ts',
    title: 'Solar Position (suncalc)',
    detail:
      'Computes deterministic solar altitude and North-clockwise azimuth for the area center and exact UTC instant.',
  },
  {
    step: '02',
    modulePath: 'src/lib/solar/shadowProjector.ts',
    title: '2D Shadow Projection (Turf)',
    detail:
      'Translates each building footprint opposite the solar azimuth by clamped shadow length and builds a valid convex-hull polygon.',
  },
  {
    step: '03',
    modulePath: 'src/lib/routing/shadeSampler.ts',
    title: '5 m Edge Shade Sampler + Canopy',
    detail:
      'Subdivides each footway edge every 5 m and tests containment against spatial-grid-indexed building shadows and OSM canopy polygons.',
  },
  {
    step: '04',
    modulePath: 'src/lib/routing/astarRouter.ts',
    title: 'Dual A* Router & Hotspot Extractor',
    detail:
      'Runs Fastest and Shadiest A* searches over the pedestrian graph, computes RouteComparison, and extracts the top 5 exposed HotspotSegments.',
  },
];

const LIMITATION_CARDS = [
  {
    title: 'OSM Building Height Tag Coverage',
    badge: 'osm_height · osm_levels · estimated_default',
    Icon: Box,
    body: 'Every building carries an explicit heightSource. Explicit height tags resolve first (osm_height), followed by building:levels × 3.5 m (osm_levels). Unannotated footprints fall back to 7.0 m (~2 stories, estimated_default), which underestimates shadows in unmapped high-rise blocks and lowers Data Confidence %.',
  },
  {
    title: 'Convex Hull Shadow Approximation',
    badge: 'Concave Footprint Tradeoff',
    Icon: Binary,
    body: 'Each shadow is computed as convex(base, translatedTip). This guarantees a single valid polygon per building in milliseconds, but overestimates shade inside recessed L- or U-shaped courtyards. Terrain slope, roof pitches, and building-to-building occlusion are not modeled.',
  },
  {
    title: 'Vegetation & Canopy Buffers',
    badge: 'natural=tree 4.0 m · parks · forests',
    Icon: Trees,
    body: 'Low-rise streets rely on vegetation shade from natural=tree points (4.0 m radius buffer), leisure=park, landuse=forest, and natural=wood. Canopy polygons are treated as binary shade zones independent of tree height, seasonal foliage, or solar altitude.',
  },
  {
    title: 'Overpass Resilience & Time Zone Fallback',
    badge: '3 Local Presets · /api/osm-area',
    Icon: Database,
    body: 'Manhattan, Singapore, and Tokyo ship as local GeoJSON snapshots in public/presets/ with explicit IANA time zones for instant offline execution. Live /api/osm-area fetches enforce a capped radius, sliding-window rate limit, concurrency cap, and 5 min cache, and return timeZone: null (clients fall back to browser time zone or longitude estimate).',
  },
];

export function ArchitectureView() {
  return (
    <section
      aria-label="System architecture"
      className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
        {/* Header */}
        <header className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <Layers aria-hidden="true" className="h-4 w-4" />
                <h1 className="text-base font-semibold tracking-tight">
                  Architecture &amp; Deterministic Boundary
                </h1>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                Eaves enforces a strict separation between spatial calculation
                and language-model interpretation. Solar geometry, shadow
                polygons, edge sampling, and A* pathfinding execute
                deterministically in TypeScript; the Urban Intervention Advisor
                is strictly read-only on pre-computed hotspot telemetry.
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
              <ShieldCheck
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[var(--color-shade-route)]"
              />
              <span>Zero LLM Geometry or Routing</span>
            </span>
          </div>
        </header>

        {/* Two-Zone Pipeline Diagram */}
        <section
          aria-label="Two-zone processing pipeline"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          {/* Zone 1: Deterministic Geometry & Routing Engine */}
          <div className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-crisp)] pb-3">
              <div className="flex items-center gap-2">
                <Cpu
                  aria-hidden="true"
                  className="h-4 w-4 text-[var(--color-shade-route)]"
                />
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                  Zone 1 · Deterministic Geometry &amp; Routing Engine (100%
                  TypeScript)
                </h2>
              </div>
              <span className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--color-shade-soft)] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">
                Client-Side · {LATENCY_RANGE} measured
              </span>
            </div>

            <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {DETERMINISTIC_STAGES.map((stage, index) => (
                <li
                  key={stage.step}
                  className="relative flex flex-col justify-between rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-telemetry rounded bg-[var(--text-primary)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--bg-panel-solid)]">
                        STEP {stage.step}
                      </span>
                      {index < DETERMINISTIC_STAGES.length - 1 && (
                        <ArrowRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5 text-[var(--text-muted)]"
                        />
                      )}
                    </div>
                    <h3 className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                      {stage.title}
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {stage.detail}
                    </p>
                  </div>
                  <code className="font-telemetry mt-2.5 block truncate border-t border-[var(--border-crisp)] pt-2 text-[10px] text-[var(--text-muted)]">
                    {stage.modulePath}
                  </code>
                </li>
              ))}
            </ol>
          </div>

          {/* Zone 2: Urban Intervention Advisor */}
          <div className="flex flex-col justify-between rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-5 lg:col-span-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-crisp)] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles
                    aria-hidden="true"
                    className="h-4 w-4 text-[var(--color-heat-route)]"
                  />
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                    Zone 2 · Urban Intervention Advisor
                  </h2>
                </div>
                <span className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--color-heat-soft)] px-2 py-0.5 text-[11px] font-semibold text-[#C2410C]">
                  Read-Only Advisory
                </span>
              </div>

              <div className="mt-4 flex flex-col gap-3 text-xs">
                <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3">
                  <div className="font-semibold text-[var(--text-primary)]">
                    Validated Input Contract
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Accepts only pre-computed{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      HotspotSegment[]
                    </code>{' '}
                    (max <span className="font-telemetry">20</span>) and{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      WeatherContext
                    </code>{' '}
                    via{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      POST /api/analyze-corridor
                    </code>
                    .
                  </p>
                </div>

                <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3">
                  <div className="font-semibold text-[var(--text-primary)]">
                    Strict Zod &amp; Reference Guard
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Every intervention must match a supplied{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      edgeId
                    </code>{' '}
                    and{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      streetName
                    </code>{' '}
                    verbatim. Unknown IDs or mismatched names are rejected
                    server-side.
                  </p>
                </div>

                <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                    <ShieldAlert
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-[var(--color-hotspot)]"
                    />
                    <span>Zero Geometry Authority</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Cannot compute routes, distances, or shadows. If{' '}
                    <code className="font-telemetry text-[var(--text-primary)]">
                      GEMINI_API_KEY
                    </code>{' '}
                    is unset, returns{' '}
                    <span className="font-telemetry font-semibold">503</span>{' '}
                    while the map engine remains fully operational.
                  </p>
                </div>
              </div>
            </div>

            <code className="font-telemetry mt-4 block break-words border-t border-[var(--border-crisp)] pt-2.5 text-[10px] text-[var(--text-muted)]">
              src/app/api/analyze-corridor/route.ts ·
              src/lib/ai/interventionPrompt.ts
            </code>
          </div>
        </section>

        {/* Core Mathematical Equations */}
        <section
          aria-label="Core deterministic equations"
          className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-5"
        >
          <h2 className="border-b border-[var(--border-crisp)] pb-3 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            Core Equations &amp; Scoring Formulas
          </h2>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                1. Clamped Shadow Projection
              </div>
              <pre className="font-telemetry mt-2 overflow-x-auto rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
                {`L = min(H / tan(altitudeRad), H * 4)
bearing = (azimuthDeg + 180) % 360`}
              </pre>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Caps horizontal shadow length at{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  4 × H
                </span>{' '}
                when solar altitude approaches the horizon, preventing unbounded
                polygons.
              </p>
            </div>

            <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                2. Dual A* Edge Cost Functions
              </div>
              <pre className="font-telemetry mt-2 overflow-x-auto rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
                {`cost_fastest  = length_m
cost_shadiest = length_m * (1 + w * (1 - shadeRatio))`}
              </pre>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Default heat penalty weight{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  w = 2.0
                </span>{' '}
                (tunable{' '}
                <span className="font-telemetry">0.00x–5.00x</span>), walking
                speed{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  1.3 m/s
                </span>
                .
              </p>
            </div>

            <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-canvas)] p-3.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                3. Data Confidence Metric
              </div>
              <pre className="font-telemetry mt-2 overflow-x-auto rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
                {`confidencePct =
  round((verifiedBuildings / totalBuildings) * 100, 1)`}
              </pre>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Counts buildings with{' '}
                <code className="font-telemetry text-[var(--text-primary)]">
                  osm_height
                </code>{' '}
                or{' '}
                <code className="font-telemetry text-[var(--text-primary)]">
                  osm_levels
                </code>{' '}
                excluding{' '}
                <code className="font-telemetry text-[var(--text-primary)]">
                  estimated_default
                </code>{' '}
                (<span className="font-telemetry">7.0 m</span>).
              </p>
            </div>
          </div>
        </section>

        {/* Honest Engineering Limitations & Data Transparency */}
        <section aria-label="Engineering limitations and data transparency">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
              Honest Engineering Limitations &amp; Data Transparency
            </h2>
            <span className="font-telemetry text-[11px] text-[var(--text-secondary)]">
              4 documented constraints
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {LIMITATION_CARDS.map(({ title, badge, Icon, body }) => (
              <article
                key={title}
                className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                    <Icon
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-[var(--color-solar-accent)]"
                    />
                    <h3>{title}</h3>
                  </div>
                  <span className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {badge}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {body}
                </p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
