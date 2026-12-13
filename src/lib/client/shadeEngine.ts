import type { CanopyFeature } from '@/lib/osm/osmParser';
import {
  computeDualRoutes,
  DEFAULT_HEAT_PENALTY_WEIGHT,
} from '@/lib/routing/astarRouter';
import {
  buildFootwayGraph,
  snapToNearestNode,
  type PedestrianGraph,
} from '@/lib/routing/graphBuilder';
import { sampleGraphShade } from '@/lib/routing/shadeSampler';
import {
  projectBuildingShadows,
  type ShadowProperties,
} from '@/lib/solar/shadowProjector';
import { getSolarPosition } from '@/lib/solar/sunPosition';
import type {
  BuildingFeature,
  HotspotSegment,
  RouteComparison,
  SolarPosition,
} from '@/types/eaves';
import type { ActiveAreaSnapshot, PresetSnapshot } from './presets';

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

export interface HotspotGeoProperties {
  edgeId: string;
  streetName: string;
  shadeRatio: number;
  lengthMeters: number;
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

export type RouteLineGeoJson = GeoJSON.FeatureCollection<GeoJSON.LineString>;

export type HotspotsGeoJson = GeoJSON.FeatureCollection<
  GeoJSON.LineString,
  HotspotGeoProperties
>;

export interface ComputedShadeFrame {
  solar: SolarPosition;
  shadows: ShadowsGeoJson;
  comparison: RouteComparison;
  fastestGeoJson: RouteLineGeoJson;
  shadiestGeoJson: RouteLineGeoJson;
  hotspotsGeoJson: HotspotsGeoJson;
  timings: {
    shadowMs: number;
    sampleMs: number;
    routeMs: number;
    totalMs: number;
  };
}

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

export function buildPresetGraph(
  area: ActiveAreaSnapshot | PresetSnapshot
): PedestrianGraph {
  return buildFootwayGraph(area.footways);
}

export function snapCoordinateToGraph(
  graph: PedestrianGraph,
  coord: [number, number]
): [number, number] | null {
  const snapped = snapToNearestNode(graph, coord, {
    onlyLargestComponent: true,
  });
  return snapped ? snapped.node.coordinates : null;
}

function routeLineToGeoJson(
  geometry: GeoJSON.LineString
): RouteLineGeoJson {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry,
      },
    ],
  };
}

function hotspotsToGeoJson(hotspots: HotspotSegment[]): HotspotsGeoJson {
  return {
    type: 'FeatureCollection',
    features: hotspots.map((spot) => ({
      type: 'Feature',
      id: spot.edgeId,
      properties: {
        edgeId: spot.edgeId,
        streetName: spot.streetName,
        shadeRatio: spot.shadeRatio,
        lengthMeters: spot.lengthMeters,
      },
      geometry: {
        type: 'LineString',
        coordinates: spot.coordinates,
      },
    })),
  };
}

export function computeShadeAndRoutes(options: {
  preset: ActiveAreaSnapshot | PresetSnapshot;
  graph: PedestrianGraph;
  instant: Date;
  origin: [number, number];
  destination: [number, number];
  heatPenaltyWeight?: number;
}): ComputedShadeFrame {
  const {
    preset,
    graph,
    instant,
    origin,
    destination,
    heatPenaltyWeight = DEFAULT_HEAT_PENALTY_WEIGHT,
  } = options;

  const tStart = performance.now();

  const tShadow0 = performance.now();
  const solar = getSolarPosition(instant, preset.center.lat, preset.center.lng);
  const shadows = projectBuildingShadows(preset.buildings, solar);
  const shadowMs = Math.round((performance.now() - tShadow0) * 100) / 100;

  const tSample0 = performance.now();
  const edgeShade = sampleGraphShade(graph, shadows, preset.canopy);
  const sampleMs = Math.round((performance.now() - tSample0) * 100) / 100;

  const comparison = computeDualRoutes({
    graph,
    edgeShade,
    origin,
    destination,
    heatPenaltyWeight,
    dataConfidencePct: preset.dataConfidencePct,
    isDaylight: solar.isDaylight,
    pois: preset.pois,
  });

  const totalMs = Math.round((performance.now() - tStart) * 100) / 100;

  return {
    solar,
    shadows,
    comparison,
    fastestGeoJson: routeLineToGeoJson(comparison.fastest.geometry),
    shadiestGeoJson: routeLineToGeoJson(comparison.shadiest.geometry),
    hotspotsGeoJson: hotspotsToGeoJson(comparison.hotspots),
    timings: {
      shadowMs,
      sampleMs,
      routeMs: comparison.computeTimeMs,
      totalMs,
    },
  };
}
