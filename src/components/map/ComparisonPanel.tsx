'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  ShieldCheck,
  Sparkles,
  Sun,
  Trees,
  Umbrella,
} from 'lucide-react';
import type {
  RouteComparison,
  UrbanInterventionPlan,
} from '@/types/eaves';

export interface AdvisorState {
  loading: boolean;
  error: string | null;
  isUnavailable503: boolean;
  plan: UrbanInterventionPlan | null;
}

interface ComparisonPanelProps {
  comparison: RouteComparison | null;
  totalComputeMs: number | null;
  advisor: AdvisorState;
  onGeneratePlan: () => void;
}

const INTERVENTION_LABELS: Record<
  UrbanInterventionPlan['interventions'][number]['recommendedType'],
  { label: string; Icon: typeof Trees }
> = {
  street_trees: { label: 'Street Trees', Icon: Trees },
  transit_canopy: { label: 'Transit Canopy', Icon: Umbrella },
  shade_pergola: { label: 'Shade Pergola', Icon: Sun },
  cool_pavement: { label: 'Cool Pavement', Icon: ShieldCheck },
};

export function ComparisonPanel({
  comparison,
  totalComputeMs,
  advisor,
  onGeneratePlan,
}: ComparisonPanelProps) {
  if (!comparison) {
    return (
      <aside
        aria-label="Route comparison and intervention advisor"
        className="eaves-panel pointer-events-auto flex w-[min(340px,calc(100vw-24px))] flex-col gap-3 rounded-md p-3.5"
      >
        <div className="text-xs font-medium text-[var(--text-secondary)]">
          Computing shade routes...
        </div>
      </aside>
    );
  }

  const { fastest, shadiest, tradeoff, hotspots, dataConfidencePct } =
    comparison;
  const routesIdentical =
    tradeoff.shadeGainPct === 0 &&
    tradeoff.extraMinutes === 0 &&
    fastest.metrics.distanceMeters === shadiest.metrics.distanceMeters;

  return (
    <aside
      aria-label="Route comparison and intervention advisor"
      className="eaves-panel pointer-events-auto flex max-h-[calc(100vh-116px)] w-[min(340px,calc(100vw-24px))] flex-col gap-3.5 overflow-y-auto rounded-md p-3.5"
    >
      {/* Header + Data Confidence Badge */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
          Route Comparison
        </h2>
        <span
          title="Percentage of district buildings with verified OSM height or level tags"
          className="inline-flex items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
        >
          <ShieldCheck
            aria-hidden="true"
            className="h-3 w-3 text-[var(--color-shade-route)]"
          />
          <span className="font-telemetry font-semibold">
            {dataConfidencePct.toFixed(1)}%
          </span>
          <span>Verified</span>
        </span>
      </div>

      {/* Fastest vs Shadiest Comparison Card */}
      <div
        aria-live="polite"
        className="flex flex-col gap-2 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-2.5"
      >
        <div className="grid grid-cols-2 gap-2">
          {/* Fastest */}
          <div className="rounded border border-[#EA580C]/40 bg-[var(--color-heat-soft)]/50 p-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
              <span>Fastest</span>
              <span className="font-telemetry text-[#C2410C]">
                {fastest.metrics.estimatedWalkMinutes.toFixed(1)}m
              </span>
            </div>
            <div className="font-telemetry mt-1 text-lg font-bold leading-tight text-[var(--text-primary)]">
              {fastest.metrics.shadeCoveragePct.toFixed(1)}%
            </div>
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">
              Shade coverage
            </div>
            <div className="font-telemetry mt-1.5 flex items-center justify-between border-t border-[var(--border-crisp)] pt-1 text-[10px] font-medium text-[var(--text-secondary)]">
              <span>{Math.round(fastest.metrics.distanceMeters)}m</span>
              <span>EXP {fastest.metrics.solarExposureScore.toFixed(0)}</span>
            </div>
          </div>

          {/* Shadiest */}
          <div className="rounded border border-[#059669]/50 bg-[var(--color-shade-soft)]/60 p-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
              <span>Shadiest</span>
              <span className="font-telemetry text-[#047857]">
                {shadiest.metrics.estimatedWalkMinutes.toFixed(1)}m
              </span>
            </div>
            <div className="font-telemetry mt-1 text-lg font-bold leading-tight text-[var(--text-primary)]">
              {shadiest.metrics.shadeCoveragePct.toFixed(1)}%
            </div>
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">
              Shade coverage
            </div>
            <div className="font-telemetry mt-1.5 flex items-center justify-between border-t border-[var(--border-crisp)] pt-1 text-[10px] font-medium text-[var(--text-secondary)]">
              <span>{Math.round(shadiest.metrics.distanceMeters)}m</span>
              <span>EXP {shadiest.metrics.solarExposureScore.toFixed(0)}</span>
            </div>
          </div>
        </div>

        {/* Tradeoff Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]">
          {routesIdentical ? (
            <span className="inline-flex items-center gap-1 font-medium">
              <CheckCircle2
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[var(--color-shade-route)]"
              />
              <span>Fastest and Shadiest follow the same corridor</span>
            </span>
          ) : (
            <>
              <span>
                Shade{' '}
                <strong className="font-telemetry text-[#047857]">
                  {tradeoff.shadeGainPct >= 0 ? '+' : ''}
                  {tradeoff.shadeGainPct.toFixed(1)}%
                </strong>
              </span>
              <span>
                Delta{' '}
                <strong className="font-telemetry">
                  +{tradeoff.extraMinutes.toFixed(1)} min
                </strong>
              </span>
              <span>
                Exposure{' '}
                <strong className="font-telemetry">
                  -{tradeoff.exposureReductionPct.toFixed(0)}%
                </strong>
              </span>
            </>
          )}
        </div>

        {/* Telemetry Timing Footer */}
        <div className="flex items-center justify-between text-[10px] font-medium text-[var(--text-secondary)]">
          <span>
            Bldg{' '}
            <span className="font-telemetry">
              {shadiest.metrics.buildingShadePct.toFixed(0)}%
            </span>{' '}
            · Canopy{' '}
            <span className="font-telemetry">
              {shadiest.metrics.canopyShadePct.toFixed(0)}%
            </span>
          </span>
          <span className="font-telemetry">
            {totalComputeMs !== null
              ? `${totalComputeMs.toFixed(1)} ms`
              : `${comparison.computeTimeMs.toFixed(1)} ms`}
          </span>
        </div>
      </div>

      {/* Hotspots List */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            <Flame
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--color-hotspot)]"
            />
            <span>Sun Hotspots</span>
          </span>
          <span className="font-telemetry text-[11px] font-medium text-[var(--text-secondary)]">
            {hotspots.length} segments
          </span>
        </div>

        {hotspots.length === 0 ? (
          <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2.5 py-2 text-xs text-[var(--text-secondary)]">
            No exposed segments along the shadiest route.
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {hotspots.map((spot) => (
              <li
                key={spot.edgeId}
                className="rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2.5 py-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {spot.streetName}
                  </span>
                  <span className="font-telemetry shrink-0 text-[11px] font-semibold text-[#B91C1C]">
                    {(spot.shadeRatio * 100).toFixed(0)}% shade
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
                  <span className="font-telemetry">
                    {Math.round(spot.lengthMeters)}m
                  </span>
                  {spot.nearbyPois.slice(0, 2).map((poi) => (
                    <span
                      key={poi}
                      className="truncate rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium text-[var(--text-primary)]"
                    >
                      {poi}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Urban Intervention Advisor */}
      <div className="border-t border-[var(--border-crisp)] pt-3">
        <button
          type="button"
          onClick={onGeneratePlan}
          disabled={advisor.loading || hotspots.length === 0}
          className="inline-flex w-full items-center justify-center gap-2 rounded border border-[var(--text-primary)] bg-[var(--text-primary)] px-3 py-2 text-xs font-semibold text-[var(--bg-panel-solid)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
          <span>
            {advisor.loading
              ? 'Generating Urban Shade Plan...'
              : 'Generate Urban Shade Plan'}
          </span>
        </button>

        {advisor.error && (
          <div
            role="alert"
            className="mt-2.5 flex items-start gap-2 rounded border border-[#B91C1C] bg-[#FEF2F2] p-2.5 text-xs text-[#7F1D1D]"
          >
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            />
            <div>
              <div className="font-semibold">
                {advisor.isUnavailable503
                  ? 'Advisor key not configured (503)'
                  : 'Advisor request failed'}
              </div>
              <p className="mt-0.5 text-[11px]">{advisor.error}</p>
            </div>
          </div>
        )}

        {advisor.plan && (
          <div className="mt-2.5 flex flex-col gap-2">
            <div className="rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--text-primary)]">
              {advisor.plan.summary}
            </div>

            {advisor.plan.interventions.map((item) => {
              const meta = INTERVENTION_LABELS[item.recommendedType];
              const Icon = meta.Icon;
              return (
                <div
                  key={item.edgeId}
                  className="rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <Icon
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--color-shade-route)]"
                      />
                      <span>{meta.label}</span>
                    </span>
                    <span
                      className={`font-telemetry rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        item.priorityScore === 'HIGH'
                          ? 'bg-[#B91C1C] text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      }`}
                    >
                      {item.priorityScore}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-primary)]">
                    <span className="truncate">{item.targetStreet}</span>
                    <span className="font-telemetry text-[10px] text-[var(--text-secondary)]">
                      {item.edgeId}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                    {item.rationale}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
