import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  buildPresetGraph,
  computeShadeAndRoutes,
} from '../src/lib/client/shadeEngine';
import { zonedDateTimeToUtc } from '../src/lib/client/solarTime';
import type { PresetId, PresetSnapshot } from '../src/lib/client/presets';
import type {
  BenchmarkLocalTime,
  BenchmarkScenario,
} from '../src/data/benchmarkData';

// Usage:
//   npm run benchmark            -> measure and compare deterministic fields with src/data/benchmarkData.ts
//   npm run benchmark -- --write -> measure and regenerate src/data/benchmarkData.ts

const PRESET_IDS: PresetId[] = ['singapore-cbd', 'tokyo-shinjuku', 'manhattan-midtown'];
const LOCAL_TIMES: { localTime: BenchmarkLocalTime; minutesOfDay: number }[] = [
  { localTime: '09:00', minutesOfDay: 540 },
  { localTime: '12:30', minutesOfDay: 750 },
  { localTime: '16:00', minutesOfDay: 960 },
];
const REFERENCE_DATE_ISO = '2026-06-21';
const HEAT_PENALTY_WEIGHT = 2.0;
const TIMED_RUNS = 3;
const DATA_FILE = path.join(process.cwd(), 'src/data/benchmarkData.ts');

const round2 = (n: number) => Math.round(n * 100) / 100;
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function sameLine(a: GeoJSON.Position[], b: GeoJSON.Position[]): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
}

function buildNote(s: Omit<BenchmarkScenario, 'note'>): string {
  if (s.isIdenticalRoute) {
    return `Shadiest and fastest routes are identical: at ${s.solarAltitudeDeg.toFixed(1)} deg solar altitude no detour scores lower than the direct path at ${s.heatPenaltyWeight.toFixed(1)}x heat penalty, so shade gain is 0%.`;
  }
  if (s.shadeGainPct === 0) {
    return 'Routes differ in geometry but carry the same measured shade coverage, so shade gain is 0%.';
  }
  const cost = s.extraMinutes > 0 ? `${s.extraMinutes.toFixed(2)} extra min` : 'no measurable extra walking time';
  return `Shadiest route trades ${cost} for +${s.shadeGainPct.toFixed(1)} pts of shade coverage.`;
}

async function measure(): Promise<BenchmarkScenario[]> {
  const scenarios: BenchmarkScenario[] = [];

  for (const presetId of PRESET_IDS) {
    const raw = await readFile(path.join(process.cwd(), 'public/presets', `${presetId}.json`), 'utf8');
    const preset = JSON.parse(raw) as PresetSnapshot;
    // Same graph build the map workspace runs once per preset load (not timed per scenario).
    const graph = buildPresetGraph(preset);

    for (const { localTime, minutesOfDay } of LOCAL_TIMES) {
      // Identical instant to "Load Scenario on Map": same helper, same arguments as EavesWorkspace.
      const instant = zonedDateTimeToUtc(
        REFERENCE_DATE_ISO,
        minutesOfDay,
        preset.timeZone,
        preset.timezoneOffsetMinutes
      );
      const run = () =>
        computeShadeAndRoutes({
          preset,
          graph,
          instant,
          origin: preset.defaultRoute.origin,
          destination: preset.defaultRoute.destination,
          heatPenaltyWeight: HEAT_PENALTY_WEIGHT,
        });

      run(); // warm-up, discarded
      const frames = Array.from({ length: TIMED_RUNS }, run);
      const frame = frames[frames.length - 1];
      const { fastest, shadiest, tradeoff } = frame.comparison;

      const base: Omit<BenchmarkScenario, 'note'> = {
        id: `${presetId}-${localTime.replace(':', '')}`,
        presetId,
        city: preset.city,
        presetName: preset.name,
        dateIso: REFERENCE_DATE_ISO,
        localTime,
        minutesOfDay,
        heatPenaltyWeight: HEAT_PENALTY_WEIGHT,
        solarAltitudeDeg: round2(frame.solar.altitudeDeg),
        solarAzimuthDeg: round2(frame.solar.azimuthDeg),
        projectionLatencyMs: round2(average(frames.map((f) => f.timings.shadowMs))),
        routingLatencyMs: round2(average(frames.map((f) => f.timings.routeMs))),
        totalLatencyMs: round2(average(frames.map((f) => f.timings.totalMs))),
        fastestShadePct: fastest.metrics.shadeCoveragePct,
        shadiestShadePct: shadiest.metrics.shadeCoveragePct,
        shadeGainPct: tradeoff.shadeGainPct,
        extraMinutes: tradeoff.extraMinutes,
        exposureReductionPct: tradeoff.exposureReductionPct,
        dataConfidencePct: frame.comparison.dataConfidencePct,
        isIdenticalRoute: sameLine(fastest.geometry.coordinates, shadiest.geometry.coordinates),
      };
      scenarios.push({ ...base, note: buildNote(base) });
    }
  }
  return scenarios;
}

function renderDataFile(scenarios: BenchmarkScenario[]): string {
  const metadata = {
    measuredAtIso: new Date().toISOString(),
    referenceDateIso: REFERENCE_DATE_ISO,
    heatPenaltyWeight: HEAT_PENALTY_WEIGHT,
    runtimeNote: `Node.js ${process.version} (${process.platform}/${process.arch}). Each scenario: 1 warm-up run, then mean of ${TIMED_RUNS} timed runs. projectionLatencyMs = shadow polygon projection; routingLatencyMs = dual A* (fastest + shadiest) incl. hotspot detection; totalLatencyMs = projection + edge shade sampling + routing. Graph build is excluded (done once per preset load).`,
    scenarioCount: scenarios.length,
  };
  return `// Generated by scripts/run-benchmarks.ts (npm run benchmark -- --write). Do not edit by hand.
import type { PresetId } from '@/lib/client/presets';

export type BenchmarkLocalTime = '09:00' | '12:30' | '16:00';

export interface BenchmarkScenario {
  id: string;
  presetId: PresetId;
  city: string;
  presetName: string;
  dateIso: string;
  localTime: BenchmarkLocalTime;
  minutesOfDay: number;
  heatPenaltyWeight: number;
  solarAltitudeDeg: number;
  solarAzimuthDeg: number;
  projectionLatencyMs: number;
  routingLatencyMs: number;
  totalLatencyMs: number;
  fastestShadePct: number;
  shadiestShadePct: number;
  shadeGainPct: number;
  extraMinutes: number;
  exposureReductionPct: number;
  dataConfidencePct: number;
  isIdenticalRoute: boolean;
  note: string;
}

export interface BenchmarkMetadata {
  measuredAtIso: string;
  referenceDateIso: string;
  heatPenaltyWeight: number;
  runtimeNote: string;
  scenarioCount: number;
}

export const BENCHMARK_METADATA: BenchmarkMetadata = ${JSON.stringify(metadata, null, 2)};

export const BENCHMARK_SCENARIOS: BenchmarkScenario[] = ${JSON.stringify(scenarios, null, 2)};
`;
}

// Latencies and measuredAt vary per machine/run; everything else must be reproducible.
const VOLATILE_KEYS = new Set(['projectionLatencyMs', 'routingLatencyMs', 'totalLatencyMs']);

async function main(): Promise<void> {
  const scenarios = await measure();

  console.table(
    scenarios.map((s) => ({
      id: s.id,
      alt: s.solarAltitudeDeg,
      az: s.solarAzimuthDeg,
      projMs: s.projectionLatencyMs,
      astarMs: s.routingLatencyMs,
      totalMs: s.totalLatencyMs,
      fastest: s.fastestShadePct,
      shadiest: s.shadiestShadePct,
      gain: s.shadeGainPct,
      extraMin: s.extraMinutes,
      conf: s.dataConfidencePct,
      identical: s.isIdenticalRoute,
    }))
  );

  const honest = scenarios.filter((s) => s.shadeGainPct === 0 || s.isIdenticalRoute);
  if (honest.length === 0) {
    throw new Error('No 0% shade gain / identical-route case among the 9 scenarios.');
  }
  console.log(`Honest 0% / identical-route cases: ${honest.map((s) => s.id).join(', ')}`);

  if (process.argv.includes('--write')) {
    await writeFile(DATA_FILE, renderDataFile(scenarios), 'utf8');
    console.log(`Wrote ${scenarios.length} scenarios to src/data/benchmarkData.ts`);
    return;
  }

  const { BENCHMARK_SCENARIOS } = await import('../src/data/benchmarkData');
  const mismatches: string[] = [];
  scenarios.forEach((s, i) => {
    const stored = BENCHMARK_SCENARIOS[i] as unknown as Record<string, unknown> | undefined;
    for (const [key, value] of Object.entries(s)) {
      if (!VOLATILE_KEYS.has(key) && stored?.[key] !== value) {
        mismatches.push(`${s.id}.${key}: measured ${JSON.stringify(value)} vs stored ${JSON.stringify(stored?.[key])}`);
      }
    }
  });
  if (mismatches.length > 0 || BENCHMARK_SCENARIOS.length !== scenarios.length) {
    console.error(mismatches.join('\n'));
    throw new Error('src/data/benchmarkData.ts is out of date. Run: npm run benchmark -- --write');
  }
  console.log('Deterministic fields match src/data/benchmarkData.ts.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
