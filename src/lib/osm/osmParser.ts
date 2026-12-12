import { buffer, point } from '@turf/turf';
import type { BuildingFeature } from '@/types/eaves';

export interface OverpassLatLon {
  lat: number;
  lon: number;
}

export interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface OverpassWay {
  type: 'way';
  id: number;
  nodes?: number[];
  geometry?: OverpassLatLon[];
  tags?: Record<string, string>;
}

export interface OverpassRelationMember {
  type: 'node' | 'way' | 'relation';
  ref: number;
  role: string;
  geometry?: OverpassLatLon[];
}

export interface OverpassRelation {
  type: 'relation';
  id: number;
  members?: OverpassRelationMember[];
  tags?: Record<string, string>;
}

export type OverpassElement = OverpassNode | OverpassWay | OverpassRelation;

export interface OverpassResponse {
  version?: number;
  generator?: string;
  elements: OverpassElement[];
}

export interface ParsedBuildingsResult {
  buildings: BuildingFeature[];
  dataConfidencePct: number;
  verifiedBuildingCount: number;
}

export type CanopySourceType = 'tree' | 'park' | 'forest' | 'wood';

export interface CanopyFeature {
  id: string;
  geometry: GeoJSON.Polygon;
  sourceType: CanopySourceType;
  name?: string;
}

export type FootwayHighwayType =
  | 'footway'
  | 'pedestrian'
  | 'residential'
  | 'path'
  | 'living_street';

export interface FootwayFeature {
  id: string;
  name: string;
  highway: FootwayHighwayType;
  geometry: GeoJSON.LineString;
}

export type PoiCategory = 'bus_stop' | 'school' | 'park';

export interface PoiFeature {
  id: string;
  name: string;
  category: PoiCategory;
  coordinates: [number, number];
}

export interface ParsedOsmArea {
  buildings: BuildingFeature[];
  canopy: CanopyFeature[];
  footways: FootwayFeature[];
  pois: PoiFeature[];
  dataConfidencePct: number;
  stats: {
    buildingCount: number;
    verifiedBuildingCount: number;
    canopyCount: number;
    footwayCount: number;
    poiCount: number;
  };
}

export const METERS_PER_LEVEL = 3.5;
export const DEFAULT_BUILDING_HEIGHT_METERS = 7.0;
export const TREE_CANOPY_RADIUS_METERS = 4.0;
const FEET_TO_METERS = 0.3048;

const FOOTWAY_HIGHWAY_SET = new Set<FootwayHighwayType>([
  'footway',
  'pedestrian',
  'residential',
  'path',
  'living_street',
]);

function roundCoord(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function roundMeters(value: number): number {
  return Math.round(value * 100) / 100;
}

function coordsEqual(a: GeoJSON.Position, b: GeoJSON.Position): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * Convert an array of Overpass {lat, lon} vertices into a valid closed GeoJSON LinearRing
 * ([lng, lat][]), or return null if fewer than 3 distinct vertices exist.
 */
export function toClosedRing(points: OverpassLatLon[]): [number, number][] | null {
  if (points.length < 3) return null;

  const ring: [number, number][] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.lon) || !Number.isFinite(pt.lat)) continue;
    const coord: [number, number] = [roundCoord(pt.lon), roundCoord(pt.lat)];
    if (ring.length === 0 || !coordsEqual(ring[ring.length - 1], coord)) {
      ring.push(coord);
    }
  }

  if (ring.length < 3) return null;

  if (!coordsEqual(ring[0], ring[ring.length - 1])) {
    ring.push([ring[0][0], ring[0][1]]);
  }

  return ring.length >= 4 ? ring : null;
}

/**
 * Build a node lookup map for Overpass responses that omit inline way geometry.
 */
export function buildNodeLookup(elements: OverpassElement[]): Map<number, OverpassLatLon> {
  const nodes = new Map<number, OverpassLatLon>();
  for (const el of elements) {
    if (el.type === 'node') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }
  return nodes;
}

/**
 * Resolve ordered {lat, lon} coordinates for an Overpass way from inline geometry or node refs.
 */
export function resolveWayPoints(
  way: OverpassWay,
  nodeLookup: Map<number, OverpassLatLon>
): OverpassLatLon[] {
  if (way.geometry && way.geometry.length > 0) {
    return way.geometry;
  }
  if (!way.nodes || way.nodes.length === 0) {
    return [];
  }
  const resolved: OverpassLatLon[] = [];
  for (const nodeId of way.nodes) {
    const pt = nodeLookup.get(nodeId);
    if (pt) resolved.push(pt);
  }
  return resolved;
}

/**
 * Stitch ordered/unordered outer way segments from a multipolygon relation into closed rings.
 */
export function extractRelationOuterRings(
  relation: OverpassRelation,
  wayLookup: Map<number, OverpassWay>,
  nodeLookup: Map<number, OverpassLatLon>
): [number, number][][] {
  if (!relation.members || relation.members.length === 0) return [];

  const segments: [number, number][][] = [];
  for (const member of relation.members) {
    if (member.type !== 'way') continue;
    if (member.role !== 'outer' && member.role !== '') continue;

    let pts: OverpassLatLon[] = [];
    if (member.geometry && member.geometry.length > 0) {
      pts = member.geometry;
    } else {
      const refWay = wayLookup.get(member.ref);
      if (refWay) {
        pts = resolveWayPoints(refWay, nodeLookup);
      }
    }

    if (pts.length < 2) continue;
    const coords: [number, number][] = pts.map((p) => [roundCoord(p.lon), roundCoord(p.lat)]);
    segments.push(coords);
  }

  const rings: [number, number][][] = [];
  const remaining = segments.map((s) => s.slice());

  while (remaining.length > 0) {
    const current = remaining.shift()!;
    let progressed = true;

    while (progressed && !coordsEqual(current[0], current[current.length - 1])) {
      progressed = false;
      const tail = current[current.length - 1];

      for (let i = 0; i < remaining.length; i++) {
        const seg = remaining[i];
        const segHead = seg[0];
        const segTail = seg[seg.length - 1];

        if (coordsEqual(tail, segHead)) {
          current.push(...seg.slice(1));
          remaining.splice(i, 1);
          progressed = true;
          break;
        }
        if (coordsEqual(tail, segTail)) {
          current.push(...seg.slice(0, -1).reverse());
          remaining.splice(i, 1);
          progressed = true;
          break;
        }
      }
    }

    if (current.length >= 3) {
      if (!coordsEqual(current[0], current[current.length - 1])) {
        current.push([current[0][0], current[0][1]]);
      }
      if (current.length >= 4) {
        rings.push(current);
      }
    }
  }

  return rings;
}

/**
 * Parse building height from OSM tags with explicit fallback hierarchy:
 * 1. `height` tag (meters by default, or feet if suffixed with ft/feet/') -> `osm_height`
 * 2. `building:levels` tag (`levels * 3.5m`) -> `osm_levels`
 * 3. Explicit default `7.0m` (~2 stories) -> `estimated_default`
 */
export function resolveBuildingHeight(tags?: Record<string, string>): {
  heightMeters: number;
  heightSource: BuildingFeature['heightSource'];
} {
  if (tags?.height) {
    const match = tags.height.trim().match(/^(\d+(?:\.\d+)?)\s*(m|meter|meters|metre|metres|ft|feet|')?$/i);
    if (match) {
      const rawValue = Number.parseFloat(match[1]);
      const unit = match[2]?.toLowerCase();
      const meters =
        unit === 'ft' || unit === 'feet' || unit === "'"
          ? rawValue * FEET_TO_METERS
          : rawValue;

      if (Number.isFinite(meters) && meters > 0 && meters <= 2000) {
        return {
          heightMeters: roundMeters(meters),
          heightSource: 'osm_height',
        };
      }
    }
  }

  const levelsRaw = tags?.['building:levels'];
  if (levelsRaw) {
    const match = levelsRaw.trim().match(/^(\d+(?:\.\d+)?)/);
    if (match) {
      const levels = Number.parseFloat(match[1]);
      if (Number.isFinite(levels) && levels > 0 && levels <= 300) {
        return {
          heightMeters: roundMeters(levels * METERS_PER_LEVEL),
          heightSource: 'osm_levels',
        };
      }
    }
  }

  return {
    heightMeters: DEFAULT_BUILDING_HEIGHT_METERS,
    heightSource: 'estimated_default',
  };
}

interface OsmLookupContext {
  nodeLookup: Map<number, OverpassLatLon>;
  wayLookup: Map<number, OverpassWay>;
}

function createLookupContext(elements: OverpassElement[]): OsmLookupContext {
  const nodeLookup = buildNodeLookup(elements);
  const wayLookup = new Map<number, OverpassWay>();
  for (const el of elements) {
    if (el.type === 'way') {
      wayLookup.set(el.id, el);
    }
  }
  return { nodeLookup, wayLookup };
}

function extractElementPolygons(
  el: OverpassElement,
  ctx: OsmLookupContext
): Array<{ id: string; polygon: GeoJSON.Polygon }> {
  if (el.type === 'way') {
    const ring = toClosedRing(resolveWayPoints(el, ctx.nodeLookup));
    if (!ring) return [];
    return [{ id: `way/${el.id}`, polygon: { type: 'Polygon', coordinates: [ring] } }];
  }

  if (el.type === 'relation') {
    const outerRings = extractRelationOuterRings(el, ctx.wayLookup, ctx.nodeLookup);
    return outerRings.map((ring, idx) => ({
      id: outerRings.length === 1 ? `relation/${el.id}` : `relation/${el.id}#${idx}`,
      polygon: { type: 'Polygon', coordinates: [ring] },
    }));
  }

  return [];
}

function toLineStringCoords(points: OverpassLatLon[]): [number, number][] | null {
  const coords: [number, number][] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.lon) || !Number.isFinite(pt.lat)) continue;
    const coord: [number, number] = [roundCoord(pt.lon), roundCoord(pt.lat)];
    if (coords.length === 0 || !coordsEqual(coords[coords.length - 1], coord)) {
      coords.push(coord);
    }
  }
  return coords.length >= 2 ? coords : null;
}

function roundPolygonCoords(polygon: GeoJSON.Polygon): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: polygon.coordinates.map((ring) =>
      ring.map(([lng, lat]) => [roundCoord(lng), roundCoord(lat)] as [number, number])
    ),
  };
}

function createTreeCanopyPolygon(lng: number, lat: number): GeoJSON.Polygon | null {
  const buffered = buffer(point([lng, lat]), TREE_CANOPY_RADIUS_METERS, {
    units: 'meters',
    steps: 8,
  });
  if (!buffered) return null;
  if (buffered.geometry.type === 'Polygon') {
    return roundPolygonCoords(buffered.geometry);
  }
  if (buffered.geometry.type === 'MultiPolygon' && buffered.geometry.coordinates[0]) {
    return roundPolygonCoords({
      type: 'Polygon',
      coordinates: buffered.geometry.coordinates[0],
    });
  }
  return null;
}

function resolveCanopySourceType(tags: Record<string, string>): CanopySourceType | null {
  if (tags.leisure === 'park') return 'park';
  if (tags.landuse === 'forest') return 'forest';
  if (tags.natural === 'wood') return 'wood';
  return null;
}

function resolvePoiCategory(tags: Record<string, string>): PoiCategory | null {
  if (
    tags.highway === 'bus_stop' ||
    tags.amenity === 'bus_station' ||
    ((tags.public_transport === 'platform' || tags.public_transport === 'stop_position') &&
      tags.bus === 'yes')
  ) {
    return 'bus_stop';
  }
  if (tags.amenity === 'school') return 'school';
  if (tags.leisure === 'park') return 'park';
  return null;
}

function defaultPoiName(category: PoiCategory): string {
  switch (category) {
    case 'bus_stop':
      return 'Bus Stop';
    case 'school':
      return 'School';
    case 'park':
      return 'Park';
  }
}

function computeRingCentroid(ring: GeoJSON.Position[]): [number, number] | null {
  const uniqueCount =
    ring.length > 1 && coordsEqual(ring[0], ring[ring.length - 1])
      ? ring.length - 1
      : ring.length;
  if (uniqueCount === 0) return null;

  let sumLng = 0;
  let sumLat = 0;
  for (let i = 0; i < uniqueCount; i++) {
    sumLng += ring[i][0];
    sumLat += ring[i][1];
  }
  return [roundCoord(sumLng / uniqueCount), roundCoord(sumLat / uniqueCount)];
}

function extractBuildingsWithContext(
  elements: OverpassElement[],
  ctx: OsmLookupContext
): ParsedBuildingsResult {
  const buildings: BuildingFeature[] = [];
  const seenIds = new Set<string>();

  for (const el of elements) {
    const tags = el.tags;
    if (!tags?.building || tags.building === 'no') continue;

    const polygons = extractElementPolygons(el, ctx);
    if (polygons.length === 0) continue;

    const { heightMeters, heightSource } = resolveBuildingHeight(tags);
    for (const { id, polygon } of polygons) {
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      buildings.push({
        id,
        footprint: polygon,
        heightMeters,
        heightSource,
      });
    }
  }

  const verifiedBuildingCount = buildings.filter(
    (b) => b.heightSource !== 'estimated_default'
  ).length;

  const dataConfidencePct =
    buildings.length === 0
      ? 0
      : Math.round((verifiedBuildingCount / buildings.length) * 1000) / 10;

  return {
    buildings,
    dataConfidencePct,
    verifiedBuildingCount,
  };
}

/**
 * Parse OSM Overpass elements into normalized BuildingFeature[] and compute Data Confidence %.
 */
export function parseOsmBuildings(data: OverpassResponse): ParsedBuildingsResult {
  const elements = data.elements ?? [];
  const ctx = createLookupContext(elements);
  return extractBuildingsWithContext(elements, ctx);
}

/**
 * Parse an Overpass API response into buildings, tree/park canopy zones,
 * pedestrian footway segments, POIs, and building height Data Confidence %.
 */
export function parseOsmArea(data: OverpassResponse): ParsedOsmArea {
  const elements = data.elements ?? [];
  const ctx = createLookupContext(elements);

  const { buildings, dataConfidencePct, verifiedBuildingCount } = extractBuildingsWithContext(
    elements,
    ctx
  );

  const canopy: CanopyFeature[] = [];
  const footways: FootwayFeature[] = [];
  const pois: PoiFeature[] = [];

  const seenCanopyIds = new Set<string>();
  const seenFootwayIds = new Set<string>();
  const seenPoiIds = new Set<string>();

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;

    // 1. Tree & vegetation canopy
    if (el.type === 'node' && tags.natural === 'tree') {
      const id = `node/${el.id}`;
      if (!seenCanopyIds.has(id) && Number.isFinite(el.lon) && Number.isFinite(el.lat)) {
        const treePoly = createTreeCanopyPolygon(el.lon, el.lat);
        if (treePoly) {
          seenCanopyIds.add(id);
          canopy.push({
            id,
            geometry: treePoly,
            sourceType: 'tree',
          });
        }
      }
    } else {
      const canopySource = resolveCanopySourceType(tags);
      if (canopySource) {
        const polygons = extractElementPolygons(el, ctx);
        const name = tags.name || tags['name:en'];
        for (const { id, polygon } of polygons) {
          if (seenCanopyIds.has(id)) continue;
          seenCanopyIds.add(id);
          canopy.push({
            id,
            geometry: polygon,
            sourceType: canopySource,
            ...(name ? { name } : {}),
          });
        }
      }
    }

    // 2. Pedestrian footway network
    if (el.type === 'way' && tags.highway && FOOTWAY_HIGHWAY_SET.has(tags.highway as FootwayHighwayType)) {
      const id = `way/${el.id}`;
      if (!seenFootwayIds.has(id)) {
        const coords = toLineStringCoords(resolveWayPoints(el, ctx.nodeLookup));
        if (coords) {
          seenFootwayIds.add(id);
          const highway = tags.highway as FootwayHighwayType;
          footways.push({
            id,
            name:
              tags.name ||
              tags['name:en'] ||
              tags['addr:street'] ||
              `Unnamed ${highway.replace('_', ' ')}`,
            highway,
            geometry: {
              type: 'LineString',
              coordinates: coords,
            },
          });
        }
      }
    }

    // 3. POIs (bus stop, school, park)
    const poiCategory = resolvePoiCategory(tags);
    if (poiCategory) {
      const id = `${el.type}/${el.id}`;
      if (!seenPoiIds.has(id)) {
        let coords: [number, number] | null = null;
        if (el.type === 'node' && Number.isFinite(el.lon) && Number.isFinite(el.lat)) {
          coords = [roundCoord(el.lon), roundCoord(el.lat)];
        } else {
          const polygons = extractElementPolygons(el, ctx);
          if (polygons.length > 0) {
            coords = computeRingCentroid(polygons[0].polygon.coordinates[0]);
          } else if (el.type === 'way') {
            const line = toLineStringCoords(resolveWayPoints(el, ctx.nodeLookup));
            if (line) coords = computeRingCentroid(line);
          }
        }

        if (coords) {
          seenPoiIds.add(id);
          pois.push({
            id,
            name: tags.name || tags['name:en'] || defaultPoiName(poiCategory),
            category: poiCategory,
            coordinates: coords,
          });
        }
      }
    }
  }

  return {
    buildings,
    canopy,
    footways,
    pois,
    dataConfidencePct,
    stats: {
      buildingCount: buildings.length,
      verifiedBuildingCount,
      canopyCount: canopy.length,
      footwayCount: footways.length,
      poiCount: pois.length,
    },
  };
}
