'use client';

import {
  ArrowUpRight,
  BarChart3,
  Clock,
  Info,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  BENCHMARK_METADATA,
  BENCHMARK_SCENARIOS,
  type BenchmarkScenario,
} from '@/data/benchmarkData';

interface BenchmarkViewProps {
  onLoadScenario: (scenario: BenchmarkScenario) => void;
}

function formatMsRange(values: number[]): string {
  if (values.length === 0) return '--';
  const min = Math.min(...values);
  const max = Math.max(...values);
  return `${min.toFixed(2)}–${max.toFixed(2)} ms`;
}

export function BenchmarkView({ onLoadScenario }: BenchmarkViewProps) {
  const projRange = formatMsRange(
    BENCHMARK_SCENARIOS.map((s) => s.projectionLatencyMs)
  );
  const routingRange = formatMsRange(
    BENCHMARK_SCENARIOS.map((s) => s.routingLatencyMs)
  );
  const totalRange = formatMsRange(
    BENCHMARK_SCENARIOS.map((s) => s.totalLatencyMs)
  );

  const peakScenario = BENCHMARK_SCENARIOS.reduce<BenchmarkScenario | null>(
    (best, current) =>
      !best || current.shadeGainPct > best.shadeGainPct ? current : best,
    null
  );

  const identicalCases = BENCHMARK_SCENARIOS.filter((s) => s.isIdenticalRoute);

  return (
    <section
      aria-label="Benchmark and validation"
      className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 sm:px-6"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
        {/* Header & Reproducible Metadata */}
        <header className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <BarChart3 aria-hidden="true" className="h-4 w-4" />
                <h1 className="text-base font-semibold tracking-tight">
                  Benchmark &amp; Validation
                </h1>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                Measured performance and shade-routing tradeoffs across{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  3
                </span>{' '}
                OpenStreetMap urban districts at{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  09:00
                </span>
                ,{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  12:30
                </span>
                , and{' '}
                <span className="font-telemetry font-medium text-[var(--text-primary)]">
                  16:00
                </span>{' '}
                local time. Load any scenario directly onto the map to inspect
                the projected shadows and A* paths.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--text-primary)]">
                <span className="text-[var(--text-secondary)]">Date</span>
                <span className="font-telemetry font-semibold">
                  {BENCHMARK_METADATA.referenceDateIso}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--text-primary)]">
                <span className="text-[var(--text-secondary)]">
                  Heat Weight
                </span>
                <span className="font-telemetry font-semibold">
                  {BENCHMARK_METADATA.heatPenaltyWeight.toFixed(2)}x
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[var(--text-primary)]">
                <Terminal
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                />
                <code className="font-telemetry text-[11px] font-medium">
                  npm run benchmark
                </code>
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-start gap-2 border-t border-[var(--border-crisp)] pt-3 text-xs text-[var(--text-secondary)]">
            <Info
              aria-hidden="true"
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
            />
            <p className="leading-relaxed">
              <span className="font-medium text-[var(--text-primary)]">
                Reproducible runner (
                <code className="font-telemetry text-[11px]">
                  scripts/run-benchmarks.ts
                </code>
                ):
              </span>{' '}
              {BENCHMARK_METADATA.runtimeNote}
            </p>
          </div>
        </header>

        {/* Compact KPI Summary Strip */}
        <div
          aria-label="Benchmark summary metrics"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Measured Scenarios
            </div>
            <div className="font-telemetry mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
              {BENCHMARK_METADATA.scenarioCount}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              <span className="font-telemetry">3</span> cities ×{' '}
              <span className="font-telemetry">3</span> solar timestamps
            </div>
          </div>

          <div className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Engine Latency Range
            </div>
            <div className="font-telemetry mt-1.5 text-lg font-bold text-[var(--text-primary)]">
              {totalRange}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              Proj <span className="font-telemetry">{projRange}</span> · A*{' '}
              <span className="font-telemetry">{routingRange}</span>
            </div>
          </div>

          <div className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Peak Shade Gain
            </div>
            <div className="font-telemetry mt-1.5 text-2xl font-bold text-[#047857]">
              +{peakScenario ? peakScenario.shadeGainPct.toFixed(1) : '0.0'}%
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              {peakScenario
                ? `${peakScenario.presetName} at ${peakScenario.localTime}`
                : '--'}
            </div>
          </div>

          <div className="rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Honest Identical-Route Cases
            </div>
            <div className="font-telemetry mt-1.5 text-2xl font-bold text-[var(--text-primary)]">
              {identicalCases.length}
            </div>
            <div className="mt-1 text-xs text-[var(--text-secondary)]">
              <span className="font-telemetry">0.0%</span> shade gain where
              direct path is optimal
            </div>
          </div>
        </div>

        {/* Scrollable Scenario Metrics Table */}
        <div className="overflow-hidden rounded-md border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-4 py-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
              Cross-City Scenario Matrix
            </h2>
            <span className="font-telemetry text-[11px] font-medium text-[var(--text-secondary)]">
              Generated {BENCHMARK_METADATA.measuredAtIso.slice(0, 10)} ·{' '}
              {BENCHMARK_SCENARIOS.length} rows
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-crisp)] bg-[var(--bg-canvas)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  <th scope="col" className="px-4 py-3">
                    City / Preset
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Local Time &amp; Sun
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Shadow Proj
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    A* Routing
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Fastest vs Shadiest
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Shade Gain
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Extra Walk
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Confidence
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Observation
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Workspace
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-crisp)]">
                {BENCHMARK_SCENARIOS.map((scenario) => (
                  <tr
                    key={scenario.id}
                    className={`transition-colors hover:bg-[var(--bg-subtle)]/70 ${
                      scenario.isIdenticalRoute ? 'bg-[var(--bg-canvas)]/60' : ''
                    }`}
                  >
                    {/* City / Preset */}
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {scenario.presetName}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <span>{scenario.city}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-telemetry">
                          {scenario.dateIso}
                        </span>
                      </div>
                    </td>

                    {/* Local Time & Sun Angles */}
                    <td className="px-3 py-3 align-top">
                      <div className="font-telemetry inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                        <Clock
                          aria-hidden="true"
                          className="h-3 w-3 text-[var(--color-solar-accent)]"
                        />
                        <span>{scenario.localTime}</span>
                      </div>
                      <div className="font-telemetry mt-0.5 text-[11px] text-[var(--text-secondary)]">
                        ALT {scenario.solarAltitudeDeg.toFixed(1)}° · AZ{' '}
                        {scenario.solarAzimuthDeg.toFixed(1)}°
                      </div>
                    </td>

                    {/* Shadow Projection Latency */}
                    <td className="font-telemetry px-3 py-3 text-right align-top font-medium text-[var(--text-primary)]">
                      {scenario.projectionLatencyMs.toFixed(2)} ms
                    </td>

                    {/* A* Routing Latency */}
                    <td className="px-3 py-3 text-right align-top">
                      <div className="font-telemetry font-medium text-[var(--text-primary)]">
                        {scenario.routingLatencyMs.toFixed(2)} ms
                      </div>
                      <div className="font-telemetry mt-0.5 text-[10px] text-[var(--text-secondary)]">
                        Total {scenario.totalLatencyMs.toFixed(2)} ms
                      </div>
                    </td>

                    {/* Fastest vs Shadiest Shade % */}
                    <td className="px-3 py-3 text-right align-top">
                      <div className="font-telemetry flex items-center justify-end gap-1.5">
                        <span className="font-medium text-[#C2410C]">
                          {scenario.fastestShadePct.toFixed(1)}%
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-[var(--text-muted)]"
                        >
                          →
                        </span>
                        <span className="font-semibold text-[#047857]">
                          {scenario.shadiestShadePct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="font-telemetry mt-0.5 text-[10px] text-[var(--text-secondary)]">
                        Exp {scenario.exposureReductionPct > 0 ? '-' : ''}
                        {scenario.exposureReductionPct.toFixed(1)}%
                      </div>
                    </td>

                    {/* Shade Gain % */}
                    <td className="px-3 py-3 text-right align-top">
                      <span
                        className={`font-telemetry inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                          scenario.isIdenticalRoute
                            ? 'border border-[var(--border-crisp)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                            : 'bg-[var(--color-shade-soft)] text-[#047857]'
                        }`}
                      >
                        {scenario.shadeGainPct > 0
                          ? `+${scenario.shadeGainPct.toFixed(1)}%`
                          : `${scenario.shadeGainPct.toFixed(1)}%`}
                      </span>
                    </td>

                    {/* Extra Walk */}
                    <td className="font-telemetry px-3 py-3 text-right align-top font-medium text-[var(--text-primary)]">
                      {scenario.extraMinutes > 0
                        ? `+${scenario.extraMinutes.toFixed(2)} min`
                        : '0.00 min'}
                    </td>

                    {/* Data Confidence */}
                    <td className="px-3 py-3 text-right align-top">
                      <span className="font-telemetry inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                        <ShieldCheck
                          aria-hidden="true"
                          className="h-3 w-3 text-[var(--color-shade-route)]"
                        />
                        <span>{scenario.dataConfidencePct.toFixed(1)}%</span>
                      </span>
                    </td>

                    {/* Note & Honest Edge Case Badge */}
                    <td className="max-w-xs px-3 py-3 align-top">
                      {scenario.isIdenticalRoute && (
                        <span className="mb-1 inline-block rounded border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                          Identical Route · 0% Gain
                        </span>
                      )}
                      <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                        {scenario.note}
                      </p>
                    </td>

                    {/* Load Scenario on Map */}
                    <td className="px-4 py-3 text-right align-top">
                      <button
                        type="button"
                        onClick={() => onLoadScenario(scenario)}
                        aria-label={`Load ${scenario.presetName} at ${scenario.localTime} scenario on Map`}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-[var(--text-primary)] bg-[var(--text-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--bg-panel-solid)] transition-opacity hover:opacity-90"
                      >
                        <span>Load Scenario on Map</span>
                        <ArrowUpRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                        />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
