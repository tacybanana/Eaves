import { convex, featureCollection, polygon, transformTranslate, union } from '@turf/turf';
import type { BuildingFeature, SolarPosition } from '@/types/eaves';

/**
 * Maximum ratio of horizontal shadow length to building height (`H * 4`)
 * to prevent infinite shadow polygons when solar altitude approaches 0 deg.
 */
export const MAX_SHADOW_LENGTH_MULTIPLIER = 4;

export interface ShadowOffset {
  shadowLengthMeters: number;
  shadowBearingDeg: number;
  eastOffsetMeters: number;
  northOffsetMeters: number;
}

export interface ShadowProperties {
  buildingId: string;
  heightMeters: number;
  heightSource: BuildingFeature['heightSource'];
  shadowLengthMeters: number;
  shadowBearingDeg: number;
}

function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Compute the 2D shadow offset vector from building height and solar position.
 *
 * Returns `null` when the sun is at or below the horizon (`altitudeRad <= 0`)
 * or when `heightMeters <= 0`.
 * Clamps shadow length to `Math.min(H / Math.tan(altitudeRad), H * 4)`.
 */
export function computeShadowOffset(
  heightMeters: number,
  solar: SolarPosition
): ShadowOffset | null {
  if (!Number.isFinite(heightMeters) || heightMeters <= 0) {
    return null;
  }
  if (!Number.isFinite(solar.altitudeRad) || solar.altitudeRad <= 0 || !solar.isDaylight) {
    return null;
  }

  const tanAlt = Math.tan(solar.altitudeRad);
  if (!Number.isFinite(tanAlt) || tanAlt <= 0) {
    return null;
  }

  const rawLength = heightMeters / tanAlt;
  const shadowLengthMeters = Math.min(rawLength, heightMeters * MAX_SHADOW_LENGTH_MULTIPLIER);

  // SolarPosition.azimuthDeg/azimuthRad are clockwise from North (0=N, 90=E, 180=S, 270=W).
  // Shadow falls in the exact opposite compass direction (+180 deg).
  const shadowBearingDeg = normalizeDegrees(solar.azimuthDeg + 180);
  const eastOffsetMeters = -Math.sin(solar.azimuthRad) * shadowLengthMeters;
  const northOffsetMeters = -Math.cos(solar.azimuthRad) * shadowLengthMeters;

  return {
    shadowLengthMeters,
    shadowBearingDeg,
    eastOffsetMeters,
    northOffsetMeters,
  };
}

/**
 * Project a single building's 2D shadow polygon as the convex hull of its base footprint
 * combined with its translated shadow tip footprint.
 *
 * Approximation: taking the convex hull of the base and translated footprints
 * overestimates shade for concave (e.g., L- or U-shaped) footprints by filling
 * their recessed courtyard or notch area.
 */
export function projectBuildingShadow(
  building: BuildingFeature,
  solar: SolarPosition
): GeoJSON.Feature<GeoJSON.Polygon, ShadowProperties> | null {
  const offset = computeShadowOffset(building.heightMeters, solar);
  if (!offset) {
    return null;
  }

  const baseFeature = polygon(building.footprint.coordinates);
  const translatedFeature = transformTranslate(
    baseFeature,
    offset.shadowLengthMeters,
    offset.shadowBearingDeg,
    { units: 'meters' }
  );

  const properties: ShadowProperties = {
    buildingId: building.id,
    heightMeters: building.heightMeters,
    heightSource: building.heightSource,
    shadowLengthMeters: offset.shadowLengthMeters,
    shadowBearingDeg: offset.shadowBearingDeg,
  };

  return convex(featureCollection([baseFeature, translatedFeature]), { properties });
}

/**
 * Project 2D shadow polygons for all buildings in an area.
 * Returns an empty FeatureCollection when the sun is below the horizon.
 */
export function projectBuildingShadows(
  buildings: BuildingFeature[],
  solar: SolarPosition
): GeoJSON.FeatureCollection<GeoJSON.Polygon, ShadowProperties> {
  if (!solar.isDaylight || solar.altitudeRad <= 0) {
    return featureCollection([]);
  }

  const features: GeoJSON.Feature<GeoJSON.Polygon, ShadowProperties>[] = [];
  for (const building of buildings) {
    const shadow = projectBuildingShadow(building, solar);
    if (shadow) {
      features.push(shadow);
    }
  }

  return featureCollection(features);
}

/**
 * Merge a list of individual shadow polygons into a single unified Polygon or MultiPolygon layer.
 */
export function unionShadowLayer(
  shadows: GeoJSON.Feature<GeoJSON.Polygon>[]
): GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null {
  if (shadows.length === 0) return null;
  if (shadows.length === 1) return shadows[0];

  return union(featureCollection(shadows));
}
