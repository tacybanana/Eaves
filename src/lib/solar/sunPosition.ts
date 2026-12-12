import { getPosition } from 'suncalc';
import type { SolarPosition } from '@/types/eaves';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Normalize an angle in degrees to [0, 360).
 */
function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Compute deterministic solar position for a given timestamp and WGS84 coordinate.
 *
 * Angle conventions:
 * - Note: SunCalc v1 returned azimuth in radians clockwise from South (0 = S, PI/2 = W,
 *   -PI/2 = E) and altitude in radians. This repo uses `suncalc` v2 (`2.1.4`), which returns
 *   refraction-corrected `altitude` in degrees and `azimuth` already in compass degrees
 *   clockwise from North (0 = N, 90 = E, 180 = S, 270 = W).
 * - `SolarPosition.azimuthDeg` is normalized to [0, 360) compass degrees clockwise from North.
 * - `SolarPosition.azimuthRad` uses the same North-clockwise compass convention in radians
 *   (0 = N, PI/2 = E, PI = S, 3*PI/2 = W), so `sin(azimuthRad)` is East and `cos(azimuthRad)`
 *   is North.
 * - `isDaylight` is `true` when the sun's apparent altitude is strictly above the horizon (`> 0 deg`).
 */
export function getSolarPosition(date: Date, lat: number, lng: number): SolarPosition {
  const raw = getPosition(date, lat, lng);
  const azimuthDeg = normalizeDegrees(raw.azimuth);
  const altitudeDeg = raw.altitude;

  return {
    altitudeRad: altitudeDeg * DEG_TO_RAD,
    azimuthRad: azimuthDeg * DEG_TO_RAD,
    altitudeDeg,
    azimuthDeg,
    isDaylight: altitudeDeg > 0,
  };
}
