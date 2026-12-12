import type { PoiFeature } from '@/lib/osm/osmParser';
import type { HotspotSegment, RouteComparison, ShadeMetrics } from '@/types/eaves';
import {
  haversineMeters,
  snapToNearestNode,
  type GraphEdge,
  type GraphNode,
  type PedestrianGraph,
} from './graphBuilder';
import type { EdgeShadeProfile } from './shadeSampler';

/**
 * Assumed average urban pedestrian walking speed (4.68 km/h).
 */
export const WALKING_SPEED_METERS_PER_SECOND = 1.3;
export const DEFAULT_HEAT_PENALTY_WEIGHT = 2.0;
export const DEFAULT_HOTSPOT_COUNT = 5;
export const DEFAULT_HOTSPOT_POI_RADIUS_METERS = 100;

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_METERS = 6_371_000;

export interface DualRouteOptions {
  graph: PedestrianGraph;
  edgeShade: Map<string, EdgeShadeProfile>;
  origin: [number, number];
  destination: [number, number];
  heatPenaltyWeight?: number;
  dataConfidencePct?: number;
  isDaylight?: boolean;
  pois?: PoiFeature[];
  hotspotRadiusMeters?: number;
}

interface HeapItem {
  nodeId: string;
  f: number;
  g: number;
}

class MinHeap {
  private items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    this.items.push(item);
    this.siftUp(this.items.length - 1);
  }

  pop(): HeapItem | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[i].f >= this.items[parent].f) break;
      [this.items[i], this.items[parent]] = [this.items[parent], this.items[i]];
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const len = this.items.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      if (left < len && this.items[left].f < this.items[smallest].f) {
        smallest = left;
      }
      if (right < len && this.items[right].f < this.items[smallest].f) {
        smallest = right;
      }
      if (smallest === i) break;

      [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
      i = smallest;
    }
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface AStarPathResult {
  edges: GraphEdge[];
  coordinates: [number, number][];
}

function runAStar(
  graph: PedestrianGraph,
  startNode: GraphNode,
  goalNode: GraphNode,
  edgeCost: (edge: GraphEdge) => number
): AStarPathResult | null {
  if (startNode.id === goalNode.id) {
    return {
      edges: [],
      coordinates: [startNode.coordinates, goalNode.coordinates],
    };
  }

  const open = new MinHeap();
  const gScore = new Map<string, number>();
  const cameFrom = new Map<string, { prevNodeId: string; edge: GraphEdge }>();

  gScore.set(startNode.id, 0);
  // Multiply heuristic by (1 - 1e-9) so floating-point rounding never breaks admissibility.
  // For both fastest (cost = length_m) and shadiest (cost = length_m * (1 + w * (1 - shadeRatio)) >= length_m
  // when w >= 0), Haversine distance is a strict lower bound on remaining path cost.
  const startH = haversineMeters(startNode.coordinates, goalNode.coordinates) * (1 - 1e-9);
  open.push({ nodeId: startNode.id, f: startH, g: 0 });

  while (open.size > 0) {
    const current = open.pop()!;
    const knownG = gScore.get(current.nodeId) ?? Infinity;
    if (current.g > knownG) continue;

    if (current.nodeId === goalNode.id) {
      const reversedEdges: GraphEdge[] = [];
      const reversedCoords: [number, number][] = [goalNode.coordinates];
      let cursor = goalNode.id;

      while (cursor !== startNode.id) {
        const step = cameFrom.get(cursor);
        if (!step) break;
        reversedEdges.push(step.edge);
        const prevNode = graph.nodes.get(step.prevNodeId)!;
        reversedCoords.push(prevNode.coordinates);
        cursor = step.prevNodeId;
      }

      reversedEdges.reverse();
      reversedCoords.reverse();
      return { edges: reversedEdges, coordinates: reversedCoords };
    }

    const neighbors = graph.adjacency.get(current.nodeId) ?? [];
    for (const entry of neighbors) {
      const edge = graph.edges.get(entry.edgeId);
      const neighborNode = graph.nodes.get(entry.neighborNodeId);
      if (!edge || !neighborNode) continue;

      const stepCost = edgeCost(edge);
      const tentativeG = knownG + stepCost;
      if (tentativeG < (gScore.get(neighborNode.id) ?? Infinity)) {
        gScore.set(neighborNode.id, tentativeG);
        cameFrom.set(neighborNode.id, { prevNodeId: current.nodeId, edge });
        const h = haversineMeters(neighborNode.coordinates, goalNode.coordinates) * (1 - 1e-9);
        open.push({ nodeId: neighborNode.id, f: tentativeG + h, g: tentativeG });
      }
    }
  }

  return null;
}

/**
 * Compute length-weighted ShadeMetrics for a traversed list of graph edges.
 *
 * solarExposureScore (0..100):
 * - 0 represents full shade coverage along the route (or non-daylight hours when direct sun is absent)
 * - 100 represents full direct sun exposure (0% shade coverage during daylight)
 * - Defined deterministically as `isDaylight ? clamp(100 - shadeCoveragePct, 0, 100) : 0`.
 */
function computeRouteMetrics(
  edges: GraphEdge[],
  edgeShade: Map<string, EdgeShadeProfile>,
  isDaylight: boolean
): ShadeMetrics {
  let totalDistance = 0;
  let weightedShade = 0;
  let weightedBuilding = 0;
  let weightedCanopy = 0;

  for (const edge of edges) {
    const profile = edgeShade.get(edge.id);
    const shade = profile?.shadeRatio ?? 0;
    const building = profile?.buildingShadeRatio ?? 0;
    const canopy = profile?.canopyShadeRatio ?? 0;

    totalDistance += edge.lengthMeters;
    weightedShade += edge.lengthMeters * shade;
    weightedBuilding += edge.lengthMeters * building;
    weightedCanopy += edge.lengthMeters * canopy;
  }

  if (totalDistance <= 0) {
    return {
      distanceMeters: 0,
      estimatedWalkMinutes: 0,
      shadeCoveragePct: 0,
      buildingShadePct: 0,
      canopyShadePct: 0,
      solarExposureScore: 0,
    };
  }

  const rawShadePct = clamp((weightedShade / totalDistance) * 100, 0, 100);
  const rawBuildingPct = clamp((weightedBuilding / totalDistance) * 100, 0, 100);
  const rawCanopyPct = clamp((weightedCanopy / totalDistance) * 100, 0, 100);
  const rawExposureScore = isDaylight ? clamp(100 - rawShadePct, 0, 100) : 0;

  return {
    distanceMeters: round1(totalDistance),
    estimatedWalkMinutes: round2(totalDistance / WALKING_SPEED_METERS_PER_SECOND / 60),
    shadeCoveragePct: round1(rawShadePct),
    buildingShadePct: round1(rawBuildingPct),
    canopyShadePct: round1(rawCanopyPct),
    solarExposureScore: round1(rawExposureScore),
  };
}

function formatPoiLabel(poi: PoiFeature): string {
  const categoryLabel =
    poi.category === 'bus_stop'
      ? 'Bus Stop'
      : poi.category === 'school'
        ? 'School'
        : 'Park';

  if (poi.name.toLowerCase() === categoryLabel.toLowerCase()) {
    return categoryLabel;
  }
  return `${poi.name} (${categoryLabel})`;
}

function distancePointToSegmentMeters(
  pointCoord: [number, number],
  segStart: [number, number],
  segEnd: [number, number]
): number {
  const midLatRad = ((segStart[1] + segEnd[1]) * 0.5) * DEG_TO_RAD;
  const metersPerDegLat = DEG_TO_RAD * EARTH_RADIUS_METERS;
  const metersPerDegLng = metersPerDegLat * Math.cos(midLatRad);

  const abx = (segEnd[0] - segStart[0]) * metersPerDegLng;
  const aby = (segEnd[1] - segStart[1]) * metersPerDegLat;
  const lenSq = abx * abx + aby * aby;

  if (lenSq <= 0) {
    return haversineMeters(pointCoord, segStart);
  }

  const apx = (pointCoord[0] - segStart[0]) * metersPerDegLng;
  const apy = (pointCoord[1] - segStart[1]) * metersPerDegLat;
  const t = clamp((apx * abx + apy * aby) / lenSq, 0, 1);

  const closest: [number, number] = [
    segStart[0] + (segEnd[0] - segStart[0]) * t,
    segStart[1] + (segEnd[1] - segStart[1]) * t,
  ];
  return haversineMeters(pointCoord, closest);
}

function findNearbyPoiLabels(
  edge: GraphEdge,
  pois: PoiFeature[],
  radiusMeters: number
): string[] {
  const matches: Array<{ label: string; distanceMeters: number }> = [];
  const [segStart, segEnd] = edge.coordinates;

  for (const poi of pois) {
    const distanceMeters = distancePointToSegmentMeters(poi.coordinates, segStart, segEnd);
    if (distanceMeters <= radiusMeters) {
      matches.push({ label: formatPoiLabel(poi), distanceMeters });
    }
  }

  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const seen = new Set<string>();
  const labels: string[] = [];
  for (const match of matches) {
    if (seen.has(match.label)) continue;
    seen.add(match.label);
    labels.push(match.label);
  }
  return labels;
}

export interface HotspotOptions {
  maxHotspots?: number;
  radiusMeters?: number;
}

/**
 * Extract the top N most sun-exposed street segments along a route,
 * ranked by unshaded exposure length (`lengthMeters * (1 - shadeRatio)`),
 * and annotate each with nearby POIs within `radiusMeters` (default 100m).
 */
export function detectHotspotSegments(
  routeEdges: GraphEdge[],
  edgeShade: Map<string, EdgeShadeProfile>,
  pois: PoiFeature[] = [],
  options: HotspotOptions = {}
): HotspotSegment[] {
  const maxHotspots = options.maxHotspots ?? DEFAULT_HOTSPOT_COUNT;
  const radiusMeters = options.radiusMeters ?? DEFAULT_HOTSPOT_POI_RADIUS_METERS;
  if (maxHotspots <= 0 || routeEdges.length === 0) return [];

  const uniqueEdges = new Map<string, GraphEdge>();
  for (const edge of routeEdges) {
    if (!uniqueEdges.has(edge.id)) {
      uniqueEdges.set(edge.id, edge);
    }
  }

  const ranked: Array<{
    edge: GraphEdge;
    shadeRatio: number;
    sunExposedMeters: number;
  }> = [];

  for (const edge of uniqueEdges.values()) {
    const shadeRatio = clamp(edgeShade.get(edge.id)?.shadeRatio ?? 0, 0, 1);
    const sunExposedMeters = edge.lengthMeters * (1 - shadeRatio);
    if (sunExposedMeters <= 0) continue;
    ranked.push({ edge, shadeRatio, sunExposedMeters });
  }

  ranked.sort((a, b) => {
    if (b.sunExposedMeters !== a.sunExposedMeters) {
      return b.sunExposedMeters - a.sunExposedMeters;
    }
    if (a.shadeRatio !== b.shadeRatio) {
      return a.shadeRatio - b.shadeRatio;
    }
    return a.edge.id.localeCompare(b.edge.id);
  });

  return ranked.slice(0, maxHotspots).map(({ edge, shadeRatio }) => ({
    edgeId: edge.id,
    streetName: edge.streetName,
    coordinates: edge.coordinates.map(([lng, lat]) => [lng, lat] as [number, number]),
    lengthMeters: round1(edge.lengthMeters),
    shadeRatio: Math.round(shadeRatio * 1000) / 1000,
    nearbyPois: findNearbyPoiLabels(edge, pois, radiusMeters),
  }));
}

/**
 * Compute both Fastest (pure distance) and Shadiest (heat-penalized distance) pedestrian routes
 * using A* with an admissible Haversine heuristic, returning full comparison metrics.
 */
export function computeDualRoutes(options: DualRouteOptions): RouteComparison {
  const {
    graph,
    edgeShade,
    origin,
    destination,
    heatPenaltyWeight = DEFAULT_HEAT_PENALTY_WEIGHT,
    dataConfidencePct = 0,
    isDaylight = true,
    pois = [],
    hotspotRadiusMeters = DEFAULT_HOTSPOT_POI_RADIUS_METERS,
  } = options;

  if (!Number.isFinite(heatPenaltyWeight) || heatPenaltyWeight < 0) {
    throw new Error(`heatPenaltyWeight must be >= 0, got ${heatPenaltyWeight}`);
  }

  const t0 = performance.now();

  const originSnap = snapToNearestNode(graph, origin, { onlyLargestComponent: true });
  const destSnap = snapToNearestNode(graph, destination, { onlyLargestComponent: true });
  if (!originSnap || !destSnap) {
    throw new Error('Cannot compute routes on an empty pedestrian graph');
  }

  const fastestResult = runAStar(
    graph,
    originSnap.node,
    destSnap.node,
    (edge) => edge.lengthMeters
  );
  if (!fastestResult) {
    throw new Error('No fastest pedestrian path found between origin and destination');
  }

  const shadiestResult = runAStar(graph, originSnap.node, destSnap.node, (edge) => {
    const shadeRatio = edgeShade.get(edge.id)?.shadeRatio ?? 0;
    return edge.lengthMeters * (1 + heatPenaltyWeight * (1 - shadeRatio));
  });
  if (!shadiestResult) {
    throw new Error('No shadiest pedestrian path found between origin and destination');
  }

  const fastestMetrics = computeRouteMetrics(fastestResult.edges, edgeShade, isDaylight);
  const shadiestMetrics = computeRouteMetrics(shadiestResult.edges, edgeShade, isDaylight);

  const extraMinutes = Math.max(
    0,
    round2(shadiestMetrics.estimatedWalkMinutes - fastestMetrics.estimatedWalkMinutes)
  );
  const shadeGainPct = round1(
    shadiestMetrics.shadeCoveragePct - fastestMetrics.shadeCoveragePct
  );
  const exposureReductionPct =
    fastestMetrics.solarExposureScore > 0
      ? round1(
          ((fastestMetrics.solarExposureScore - shadiestMetrics.solarExposureScore) /
            fastestMetrics.solarExposureScore) *
            100
        )
      : 0;

  const hotspots = detectHotspotSegments(shadiestResult.edges, edgeShade, pois, {
    maxHotspots: DEFAULT_HOTSPOT_COUNT,
    radiusMeters: hotspotRadiusMeters,
  });
  const computeTimeMs = round2(performance.now() - t0);

  return {
    fastest: {
      geometry: {
        type: 'LineString',
        coordinates: fastestResult.coordinates,
      },
      metrics: fastestMetrics,
    },
    shadiest: {
      geometry: {
        type: 'LineString',
        coordinates: shadiestResult.coordinates,
      },
      metrics: shadiestMetrics,
    },
    tradeoff: {
      extraMinutes,
      shadeGainPct,
      exposureReductionPct,
    },
    hotspots,
    computeTimeMs,
    dataConfidencePct: round1(dataConfidencePct),
  };
}
