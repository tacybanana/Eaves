import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  area,
  bearing,
  booleanValid,
  centerOfMass,
  polygon,
} from '@turf/turf';
import { getSolarPosition } from '../src/lib/solar/sunPosition';
import {
  computeShadowOffset,
  projectBuildingShadows,
  unionShadowLayer,
} from '../src/lib/solar/shadowProjector';
import type { PresetSnapshot } from './fetch-presets';

const PRESET_FILES = [
  'public/presets/singapore-cbd.json',
  'public/presets/tokyo-shinjuku.json',
  'public/presets/manhattan-midtown.json',
];

const CHECK_HOURS = [9, 12, 16];
const MAX_PROJECTION_MS = 150;
const EXTREME_DIR_TOLERANCE_DEG = 0.5;
const MEDIAN_COM_TOLERANCE_DEG = 2.0;

/**
 * Find the vertex in a polygon ring that projects farthest along the given compass bearing.
 */
function findExtremeVertexAlongBearing(
  ring: GeoJSON.Position[],
  bearingDeg: number
): [number, number] {
  const rad = (bearingDeg * Math.PI) / 180;
  const sinB = Math.sin(rad);
  const cosB = Math.cos(rad);
  // Scale longitude by cos(lat) so projection matches local meters
  const cosLat = Math.cos((ring[0][1] * Math.PI) / 180);

  let bestScore = -Infinity;
  let bestCoord: [number, number] = [ring[0][0], ring[0][1]];
  for (const pt of ring) {
    const score = pt[0] * cosLat * sinB + pt[1] * cosB;
    if (score > bestScore) {
      bestScore = score;
      bestCoord = [pt[0], pt[1]];
    }
  }
  return bestCoord;
}

function toUtcInstantForLocalHour(
  year: number,
  month1Based: number,
  day: number,
  localHour: number,
  timezoneOffsetMinutes: number
): Date {
  const utcMs = Date.UTC(year, month1Based - 1, day, localHour, 0, 0) - timezoneOffsetMinutes * 60_000;
  return new Date(utcMs);
}

function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

async function verifyPreset(filePath: string): Promise<void> {
  const absPath = path.join(process.cwd(), filePath);
  const raw = await readFile(absPath, 'utf8');
  const preset = JSON.parse(raw) as PresetSnapshot;

  console.log(`\n=== Verifying ${preset.name} (${preset.id}) — ${preset.buildings.length} buildings ===`);

  for (const hour of CHECK_HOURS) {
    const instant = toUtcInstantForLocalHour(2026, 6, 21, hour, preset.timezoneOffsetMinutes);
    const solar = getSolarPosition(instant, preset.center.lat, preset.center.lng);

    if (!solar.isDaylight || solar.altitudeDeg <= 0) {
      throw new Error(`${preset.id} at ${formatHour(hour)}: expected daylight, got alt=${solar.altitudeDeg}`);
    }

    const t0 = performance.now();
    const shadows = projectBuildingShadows(preset.buildings, solar);
    const elapsedMs = performance.now() - t0;

    if (shadows.features.length !== preset.buildings.length) {
      throw new Error(
        `${preset.id} at ${formatHour(hour)}: expected ${preset.buildings.length} shadows, got ${shadows.features.length}`
      );
    }

    if (elapsedMs >= MAX_PROJECTION_MS) {
      throw new Error(
        `${preset.id} at ${formatHour(hour)}: projection took ${elapsedMs.toFixed(2)}ms (>= ${MAX_PROJECTION_MS}ms)`
      );
    }

    const expectedOppositeAzimuth = (solar.azimuthDeg + 180) % 360;
    let invalidCount = 0;
    let maxExtremeErrDeg = 0;
    const comErrors: number[] = [];

    for (let i = 0; i < shadows.features.length; i++) {
      const shadow = shadows.features[i];
      if (!booleanValid(shadow) || area(shadow) <= 0) {
        invalidCount++;
        continue;
      }

      const building = preset.buildings[i];
      const basePoly = polygon(building.footprint.coordinates);

      // 1. Exact leading-edge displacement along shadow direction
      const baseExtreme = findExtremeVertexAlongBearing(
        building.footprint.coordinates[0],
        expectedOppositeAzimuth
      );
      const shadowExtreme = findExtremeVertexAlongBearing(
        shadow.geometry.coordinates[0],
        expectedOppositeAzimuth
      );
      const extremeBearing = (bearing(baseExtreme, shadowExtreme) + 360) % 360;
      const extremeErr = angularDiffDeg(extremeBearing, expectedOppositeAzimuth);
      if (extremeErr > maxExtremeErrDeg) {
        maxExtremeErrDeg = extremeErr;
      }

      // 2. Area-centroid displacement check
      const baseCenter = centerOfMass(basePoly);
      const shadowCenter = centerOfMass(shadow);
      const comBearing = (bearing(baseCenter, shadowCenter) + 360) % 360;
      comErrors.push(angularDiffDeg(comBearing, expectedOppositeAzimuth));
    }

    if (invalidCount > 0) {
      throw new Error(`${preset.id} at ${formatHour(hour)}: ${invalidCount} invalid shadow polygons`);
    }

    comErrors.sort((a, b) => a - b);
    const medianComErrDeg = comErrors[Math.floor(comErrors.length / 2)] ?? 0;

    if (maxExtremeErrDeg > EXTREME_DIR_TOLERANCE_DEG) {
      throw new Error(
        `${preset.id} at ${formatHour(hour)}: max tip direction error ${maxExtremeErrDeg.toFixed(2)}° exceeds ${EXTREME_DIR_TOLERANCE_DEG}°`
      );
    }

    if (medianComErrDeg > MEDIAN_COM_TOLERANCE_DEG) {
      throw new Error(
        `${preset.id} at ${formatHour(hour)}: median center-of-mass direction error ${medianComErrDeg.toFixed(2)}° exceeds ${MEDIAN_COM_TOLERANCE_DEG}°`
      );
    }

    console.log(
      `  [${formatHour(hour)}] sun AZ=${solar.azimuthDeg.toFixed(1)}° ALT=${solar.altitudeDeg.toFixed(1)}° -> ` +
        `shadow=${expectedOppositeAzimuth.toFixed(1)}° (max tip err ${maxExtremeErrDeg.toFixed(2)}°, ` +
        `median CoM err ${medianComErrDeg.toFixed(2)}°), ` +
        `${shadows.features.length} valid polygons in ${elapsedMs.toFixed(2)} ms`
    );
  }

  // Verify 08:00 vs 14:00 direction shift
  const solar08 = getSolarPosition(
    toUtcInstantForLocalHour(2026, 6, 21, 8, preset.timezoneOffsetMinutes),
    preset.center.lat,
    preset.center.lng
  );
  const solar14 = getSolarPosition(
    toUtcInstantForLocalHour(2026, 6, 21, 14, preset.timezoneOffsetMinutes),
    preset.center.lat,
    preset.center.lng
  );
  const shadows08 = projectBuildingShadows(preset.buildings, solar08);
  const shadows14 = projectBuildingShadows(preset.buildings, solar14);
  const dir08 = shadows08.features[0]?.properties.shadowBearingDeg ?? 0;
  const dir14 = shadows14.features[0]?.properties.shadowBearingDeg ?? 0;
  const shiftDeg = angularDiffDeg(dir08, dir14);

  if (shiftDeg < 45) {
    throw new Error(`${preset.id}: 08:00 vs 14:00 shadow shift too small (${shiftDeg.toFixed(1)}°)`);
  }
  console.log(
    `  [08:00 vs 14:00] shadow bearing shifted ${dir08.toFixed(1)}° -> ${dir14.toFixed(1)}° (delta ${shiftDeg.toFixed(1)}°)`
  );

  // Verify union helper on sample batch
  const sampleUnion = unionShadowLayer(shadows08.features.slice(0, 15));
  if (!sampleUnion || !booleanValid(sampleUnion)) {
    throw new Error(`${preset.id}: unionShadowLayer produced invalid geometry`);
  }
}

async function main(): Promise<void> {
  // Verify clamp & below-horizon guard
  const nightOffset = computeShadowOffset(20, {
    altitudeRad: -0.1,
    azimuthRad: 1.0,
    altitudeDeg: -5.73,
    azimuthDeg: 57.3,
    isDaylight: false,
  });
  if (nightOffset !== null) {
    throw new Error('Expected null shadow offset when altitude <= 0');
  }

  const lowSunOffset = computeShadowOffset(20, {
    altitudeRad: (1 * Math.PI) / 180,
    azimuthRad: Math.PI / 2,
    altitudeDeg: 1,
    azimuthDeg: 90,
    isDaylight: true,
  });
  if (!lowSunOffset || Math.abs(lowSunOffset.shadowLengthMeters - 80) > 1e-6) {
    throw new Error('Expected 20m building shadow length clamped to 80m (H * 4) at 1° altitude');
  }
  console.log('=== Guards verified: night offset = null, 1° altitude clamp = 80.0m (4x H) ===');

  for (const file of PRESET_FILES) {
    await verifyPreset(file);
  }

  console.log('\nALL PHASE 1 SHADOW VERIFICATION CHECKS PASSED.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
