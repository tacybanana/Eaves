import type { CanopyFeature } from '@/lib/osm/osmParser';
import type { GraphEdge, PedestrianGraph } from './graphBuilder';

export const DEFAULT_SAMPLE_INTERVAL_METERS = 5;

// ~55m at the equator; balances cell lookup density against grid overhead
const GRID_CELL_SIZE_DEG = 0.0005;
const MAX_GRID_CELLS_PER_POLYGON = 400;

export type PolygonInput =
  | GeoJSON.FeatureCollection<GeoJSON.Polygon>
  | Array<GeoJSON.Feature<GeoJSON.Polygon> | GeoJSON.Polygon | CanopyFeature>;

export interface EdgeShadeProfile {
  edgeId: string;
  sampleCount: number;
  shadeRatio: number;
  buildingShadeRatio: number;
  canopyShadeRatio: number;
}

interface IndexedPolygon {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
  rings: GeoJSON.Position[][];
}

interface SpatialPolygonIndex {
  cells: Map<string, IndexedPolygon[]>;
  overflow: IndexedPolygon[];
}

function extractPolygons(input: PolygonInput): GeoJSON.Polygon[] {
  const items = Array.isArray(input) ? input : input.features;
  const polygons: GeoJSON.Polygon[] = [];

  for (const item of items) {
    if ('type' in item && item.type === 'Polygon') {
      polygons.push(item);
    } else if ('geometry' in item && item.geometry?.type === 'Polygon') {
      polygons.push(item.geometry);
    }
  }

  return polygons;
}

function toIndexedPolygon(poly: GeoJSON.Polygon): IndexedPolygon | null {
  const outerRing = poly.coordinates[0];
  if (!outerRing || outerRing.length < 3) return null;

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  for (const pt of outerRing) {
    const lng = pt[0];
    const lat = pt[1];
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }

  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) return null;

  return {
    minLng,
    minLat,
    maxLng,
    maxLat,
    rings: poly.coordinates,
  };
}

function cellCoord(value: number): number {
  return Math.floor(value / GRID_CELL_SIZE_DEG);
}

function cellKey(cx: number, cy: number): string {
  return `${cx}:${cy}`;
}

function buildSpatialIndex(input: PolygonInput): SpatialPolygonIndex {
  const cells = new Map<string, IndexedPolygon[]>();
  const overflow: IndexedPolygon[] = [];

  for (const poly of extractPolygons(input)) {
    const indexed = toIndexedPolygon(poly);
    if (!indexed) continue;

    const minCx = cellCoord(indexed.minLng);
    const maxCx = cellCoord(indexed.maxLng);
    const minCy = cellCoord(indexed.minLat);
    const maxCy = cellCoord(indexed.maxLat);
    const cellCount = (maxCx - minCx + 1) * (maxCy - minCy + 1);

    if (cellCount > MAX_GRID_CELLS_PER_POLYGON) {
      overflow.push(indexed);
      continue;
    }

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = cellKey(cx, cy);
        const bucket = cells.get(key);
        if (bucket) {
          bucket.push(indexed);
        } else {
          cells.set(key, [indexed]);
        }
      }
    }
  }

  return { cells, overflow };
}

function pointInRing(lng: number, lat: number, ring: GeoJSON.Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInIndexedPolygon(lng: number, lat: number, poly: IndexedPolygon): boolean {
  // Bounding box pre-check before exact ray-casting
  if (
    lng < poly.minLng ||
    lng > poly.maxLng ||
    lat < poly.minLat ||
    lat > poly.maxLat
  ) {
    return false;
  }

  if (!pointInRing(lng, lat, poly.rings[0])) {
    return false;
  }

  // Exclude polygon holes
  for (let k = 1; k < poly.rings.length; k++) {
    if (pointInRing(lng, lat, poly.rings[k])) {
      return false;
    }
  }

  return true;
}

function isPointInSpatialIndex(
  lng: number,
  lat: number,
  index: SpatialPolygonIndex
): boolean {
  const candidates = index.cells.get(cellKey(cellCoord(lng), cellCoord(lat)));
  if (candidates) {
    for (const poly of candidates) {
      if (pointInIndexedPolygon(lng, lat, poly)) return true;
    }
  }

  for (const poly of index.overflow) {
    if (pointInIndexedPolygon(lng, lat, poly)) return true;
  }

  return false;
}

function sampleEdgeWithIndices(
  edge: GraphEdge,
  shadowIndex: SpatialPolygonIndex,
  canopyIndex: SpatialPolygonIndex,
  sampleIntervalMeters: number
): EdgeShadeProfile {
  const sampleCount = Math.max(1, Math.ceil(edge.lengthMeters / sampleIntervalMeters));
  const [[lng1, lat1], [lng2, lat2]] = edge.coordinates;
  const dLng = lng2 - lng1;
  const dLat = lat2 - lat1;

  let shadedHits = 0;
  let buildingHits = 0;
  let canopyHits = 0;

  // Sample midpoints of equal sub-intervals so intersection vertices are not double-counted
  for (let i = 0; i < sampleCount; i++) {
    const t = (i + 0.5) / sampleCount;
    const lng = lng1 + dLng * t;
    const lat = lat1 + dLat * t;

    const inBuilding = isPointInSpatialIndex(lng, lat, shadowIndex);
    const inCanopy = isPointInSpatialIndex(lng, lat, canopyIndex);

    if (inBuilding) buildingHits++;
    if (inCanopy) canopyHits++;
    if (inBuilding || inCanopy) shadedHits++;
  }

  return {
    edgeId: edge.id,
    sampleCount,
    shadeRatio: shadedHits / sampleCount,
    buildingShadeRatio: buildingHits / sampleCount,
    canopyShadeRatio: canopyHits / sampleCount,
  };
}

/**
 * Sample every edge in the pedestrian graph at fixed intervals (default 5m)
 * against projected building shadow polygons and tree/park canopy polygons.
 */
export function sampleGraphShade(
  graph: PedestrianGraph,
  shadows: PolygonInput,
  canopy: PolygonInput,
  sampleIntervalMeters = DEFAULT_SAMPLE_INTERVAL_METERS
): Map<string, EdgeShadeProfile> {
  if (sampleIntervalMeters <= 0 || !Number.isFinite(sampleIntervalMeters)) {
    throw new Error(`sampleIntervalMeters must be positive, got ${sampleIntervalMeters}`);
  }

  const shadowIndex = buildSpatialIndex(shadows);
  const canopyIndex = buildSpatialIndex(canopy);
  const profiles = new Map<string, EdgeShadeProfile>();

  for (const edge of graph.edges.values()) {
    profiles.set(
      edge.id,
      sampleEdgeWithIndices(edge, shadowIndex, canopyIndex, sampleIntervalMeters)
    );
  }

  return profiles;
}

/**
 * Sample a single graph edge against shadow and canopy polygons.
 */
export function sampleEdgeShade(
  edge: GraphEdge,
  shadows: PolygonInput,
  canopy: PolygonInput,
  sampleIntervalMeters = DEFAULT_SAMPLE_INTERVAL_METERS
): EdgeShadeProfile {
  if (sampleIntervalMeters <= 0 || !Number.isFinite(sampleIntervalMeters)) {
    throw new Error(`sampleIntervalMeters must be positive, got ${sampleIntervalMeters}`);
  }

  const shadowIndex = buildSpatialIndex(shadows);
  const canopyIndex = buildSpatialIndex(canopy);
  return sampleEdgeWithIndices(edge, shadowIndex, canopyIndex, sampleIntervalMeters);
}
