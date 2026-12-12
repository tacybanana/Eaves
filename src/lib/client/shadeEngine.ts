import type { CanopyFeature } from '@/lib/osm/osmParser';
import { projectBuildingShadows, type ShadowProperties } from '@/lib/solar/shadowProjector';
import { getSolarPosition } from '@/lib/solar/sunPosition';
import type { BuildingFeature, SolarPosition } from '@/types/eaves';
import type { PresetSnapshot } from './presets';

export interface BuildingGeoProperties {
  id: string;
  heightMeters: number;
  heightSource: BuildingFeature['heightSource'];
}

export interface CanopyGeoProperties {
  id: string;
  sourceType: CanopyFeature['sourceType'];
  name?: string;
}

export type BuildingsGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.Polygon,
  BuildingGeoProperties
>;

export type CanopyGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.Polygon,
  CanopyGeoProperties
>;

export type ShadowsGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.Polygon,
  ShadowProperties
>;

export const EMPTY_FEATURE_COLLECTION: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export function buildingsToFeatureCollection(
  buildings: BuildingFeature[]
): BuildingsGeoJson {
  return {
    type: 'FeatureCollection',
    features: buildings.map((building) => ({
      type: 'Feature',
      id: building.id,
      properties: {
        id: building.id,
        heightMeters: building.heightMeters,
        heightSource: building.heightSource,
      },
      geometry: building.footprint,
    })),
  };
}

export function canopyToFeatureCollection(
  canopy: CanopyFeature[]
): CanopyGeoJson {
  return {
    type: 'FeatureCollection',
    features: canopy.map((item) => ({
      type: 'Feature',
      id: item.id,
      properties: {
        id: item.id,
        sourceType: item.sourceType,
        ...(item.name ? { name: item.name } : {}),
      },
      geometry: item.geometry,
    })),
  };
}

export function computeSolarAndShadows(
  preset: PresetSnapshot,
  instant: Date
): {
  solar: SolarPosition;
  shadows: ShadowsGeoJson;
  shadowMs: number;
} {
  const t0 = performance.now();
  const solar = getSolarPosition(instant, preset.center.lat, preset.center.lng);
  const shadows = projectBuildingShadows(preset.buildings, solar);
  const shadowMs = Math.round((performance.now() - t0) * 100) / 100;
  return { solar, shadows, shadowMs };
}
