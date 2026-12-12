import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getSolarPosition } from '../src/lib/solar/sunPosition';
import { projectBuildingShadows } from '../src/lib/solar/shadowProjector';
import { buildFootwayGraph } from '../src/lib/routing/graphBuilder';
import { sampleGraphShade } from '../src/lib/routing/shadeSampler';
import {
  computeDualRoutes,
  DEFAULT_HEAT_PENALTY_WEIGHT,
} from '../src/lib/routing/astarRouter';
import type { PresetSnapshot } from './fetch-presets';

const PRESET_FILES = [
  'public/presets/singapore-cbd.json',
  'public/presets/tokyo-shinjuku.json',
  'public/presets/manhattan-midtown.json',
];

const CHECK_HOURS = [10, 15];

function toUtcInstantForLocalHour(
  year: number,
  month1Based: number,
  day: number,
  localHour: number,
  localMinute: number,
  timezoneOffsetMinutes: number
): Date {
  const utcMs =
    Date.UTC(year, month1Based - 1, day, localHour, localMinute, 0) -
    timezoneOffsetMinutes * 60_000;
  return new Date(utcMs);
}

function formatTime(hour: number, minute = 0): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function routesAreIdentical(
  a: [number, number][],
  b: [number, number][]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
  }
  return true;
}

async function main(): Promise<void> {
  let strictGainCount = 0;
  let identicalCaseCount = 0;
  let hourChangeDetected = false;

  for (const filePath of PRESET_FILES) {
    const raw = await readFile(path.join(process.cwd(), filePath), 'utf8');
    const preset = JSON.parse(raw) as PresetSnapshot;

    const tGraph0 = performance.now();
    const graph = buildFootwayGraph(preset.footways);
    const graphMs = performance.now() - tGraph0;

    console.log(
      `\n=== ${preset.name} (${preset.id}) — ${graph.nodes.size} nodes, ${graph.edges.size} edges, graph=${graphMs.toFixed(2)}ms, confidence=${preset.dataConfidencePct}% ===`
    );

    const evaluateAt = (hour: number, minute = 0) => {
      const instant = toUtcInstantForLocalHour(
        2026,
        6,
        21,
        hour,
        minute,
        preset.timezoneOffsetMinutes
      );
      const solar = getSolarPosition(instant, preset.center.lat, preset.center.lng);
      const shadows = projectBuildingShadows(preset.buildings, solar);

      const tSample0 = performance.now();
      const edgeShade = sampleGraphShade(graph, shadows, preset.canopy);
      const sampleMs = performance.now() - tSample0;

      const comparison = computeDualRoutes({
        graph,
        edgeShade,
        origin: preset.defaultRoute.origin,
        destination: preset.defaultRoute.destination,
        heatPenaltyWeight: DEFAULT_HEAT_PENALTY_WEIGHT,
        dataConfidencePct: preset.dataConfidencePct,
        isDaylight: solar.isDaylight,
        pois: preset.pois,
      });

      const identical = routesAreIdentical(
        comparison.fastest.geometry.coordinates as [number, number][],
        comparison.shadiest.geometry.coordinates as [number, number][]
      );

      return { solar, sampleMs, comparison, identical };
    };

    for (const hour of CHECK_HOURS) {
      const { solar, sampleMs, comparison, identical } = evaluateAt(hour);
      const { fastest, shadiest, tradeoff, hotspots, computeTimeMs } = comparison;

      if (shadiest.metrics.shadeCoveragePct < fastest.metrics.shadeCoveragePct) {
        throw new Error(
          `${preset.id} at ${formatTime(hour)}: shadiest shade (${shadiest.metrics.shadeCoveragePct}%) < fastest shade (${fastest.metrics.shadeCoveragePct}%)`
        );
      }

      if (shadiest.metrics.shadeCoveragePct > fastest.metrics.shadeCoveragePct) {
        strictGainCount++;
      }

      if (identical) {
        identicalCaseCount++;
      }

      console.log(
        `  [${formatTime(hour)}] AZ=${solar.azimuthDeg.toFixed(1)}° ALT=${solar.altitudeDeg.toFixed(1)}° | ` +
          `sample=${sampleMs.toFixed(2)}ms | astar=${computeTimeMs.toFixed(2)}ms`
      );
      console.log(
        `    fastest : ${fastest.metrics.distanceMeters.toFixed(1)}m (${fastest.metrics.estimatedWalkMinutes.toFixed(2)} min) | ` +
          `shade=${fastest.metrics.shadeCoveragePct.toFixed(1)}% (bldg=${fastest.metrics.buildingShadePct.toFixed(1)}%, canopy=${fastest.metrics.canopyShadePct.toFixed(1)}%) | ` +
          `exposure=${fastest.metrics.solarExposureScore.toFixed(1)}`
      );
      console.log(
        `    shadiest: ${shadiest.metrics.distanceMeters.toFixed(1)}m (${shadiest.metrics.estimatedWalkMinutes.toFixed(2)} min) | ` +
          `shade=${shadiest.metrics.shadeCoveragePct.toFixed(1)}% (bldg=${shadiest.metrics.buildingShadePct.toFixed(1)}%, canopy=${shadiest.metrics.canopyShadePct.toFixed(1)}%) | ` +
          `exposure=${shadiest.metrics.solarExposureScore.toFixed(1)}`
      );
      console.log(
        `    tradeoff: +${tradeoff.extraMinutes.toFixed(2)} min | +${tradeoff.shadeGainPct.toFixed(1)}% shade | ` +
          `-${tradeoff.exposureReductionPct.toFixed(1)}% exposure | identical=${identical}`
      );

      if (hotspots.length > 0) {
        console.log(`    top ${hotspots.length} hotspots:`);
        for (const h of hotspots) {
          const poiText = h.nearbyPois.length > 0 ? h.nearbyPois.join(', ') : 'none';
          console.log(
            `      - ${h.edgeId} (${h.streetName}): ${h.lengthMeters.toFixed(1)}m, shade=${(h.shadeRatio * 100).toFixed(1)}%, POIs=[${poiText}]`
          );
        }
      }
    }

    // Check 08:00 vs 14:00 shade change (AGENTS.md gate) and check 12:30 for honest identical-route cases
    const morning = evaluateAt(8, 0);
    const afternoon = evaluateAt(14, 0);
    const midday = evaluateAt(12, 30);

    if (
      morning.comparison.shadiest.metrics.shadeCoveragePct !==
        afternoon.comparison.shadiest.metrics.shadeCoveragePct ||
      morning.comparison.fastest.metrics.shadeCoveragePct !==
        afternoon.comparison.fastest.metrics.shadeCoveragePct
    ) {
      hourChangeDetected = true;
    }

    if (midday.identical) {
      identicalCaseCount++;
    }
    console.log(
      `  [08:00 vs 14:00] fastest shade ${morning.comparison.fastest.metrics.shadeCoveragePct.toFixed(1)}% -> ${afternoon.comparison.fastest.metrics.shadeCoveragePct.toFixed(1)}% | ` +
        `shadiest shade ${morning.comparison.shadiest.metrics.shadeCoveragePct.toFixed(1)}% -> ${afternoon.comparison.shadiest.metrics.shadeCoveragePct.toFixed(1)}%`
    );
    console.log(
      `  [12:30 midday check] fastest=${midday.comparison.fastest.metrics.shadeCoveragePct.toFixed(1)}% vs ` +
        `shadiest=${midday.comparison.shadiest.metrics.shadeCoveragePct.toFixed(1)}% | ` +
        `gain=+${midday.comparison.tradeoff.shadeGainPct.toFixed(1)}% | identical=${midday.identical}`
    );
  }

  if (strictGainCount === 0) {
    throw new Error('Expected shadiest.shadeCoveragePct > fastest.shadeCoveragePct in at least one 10:00/15:00 case');
  }
  if (!hourChangeDetected) {
    throw new Error('Expected 08:00 -> 14:00 scrub to change shadeCoveragePct on at least one preset route');
  }

  console.log(
    `\nSummary: strictGainCases(10:00/15:00)=${strictGainCount}, identicalRouteCases=${identicalCaseCount}, hourChangeDetected=${hourChangeDetected}`
  );
  console.log('ALL PHASE 2 ROUTING VERIFICATION CHECKS PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
