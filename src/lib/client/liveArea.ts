import type { FootwayFeature, ParsedOsmArea } from '@/lib/osm/osmParser';
import {
  buildFootwayGraph,
  haversineMeters,
  type GraphNode,
  type PedestrianGraph,
} from '@/lib/routing/graphBuilder';
import type { ActiveAreaSnapshot } from './presets';

export type { ActiveAreaSnapshot } from './presets';

export const LIVE_RADIUS_OPTIONS = [250, 350, 500] as const;
export type LiveRadiusMeters = (typeof LIVE_RADIUS_OPTIONS)[number];
export const DEFAULT_LIVE_RADIUS_METERS: LiveRadiusMeters = 350;

export interface GeocodePlace {
  id: string;
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

export interface DefaultRouteEndpoints {
  origin: [number, number];
  destination: [number, number];
}

export interface FetchLiveOsmAreaParams {
  lat: number;
  lng: number;
  radiusMeters?: number;
  label?: string;
  signal?: AbortSignal;
}

interface OsmAreaApiResponse extends ParsedOsmArea {
  bbox: { south: number; west: number; north: number; east: number };
  center: { lat: number; lng: number };
  timeZone: string | null;
  attribution: string;
  fetchedAt: string;
}

interface GeocodeApiResponse {
  results: GeocodePlace[];
}

function farthestReachableByBfs(
  graph: PedestrianGraph,
  startNode: GraphNode
): GraphNode {
  const visited = new Set<string>([startNode.id]);
  const queue: string[] = [startNode.id];
  let head = 0;

  let farthest = startNode;
  let maxDistanceMeters = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    const currentNode = graph.nodes.get(currentId);
    if (!currentNode) continue;

    const distance = haversineMeters(
      startNode.coordinates,
      currentNode.coordinates
    );
    if (
      distance > maxDistanceMeters ||
      (distance === maxDistanceMeters && currentNode.id < farthest.id)
    ) {
      maxDistanceMeters = distance;
      farthest = currentNode;
    }

    const neighbors = graph.adjacency.get(currentId) ?? [];
    for (const entry of neighbors) {
      if (!visited.has(entry.neighborNodeId)) {
        visited.add(entry.neighborNodeId);
        queue.push(entry.neighborNodeId);
      }
    }
  }

  return farthest;
}

/**
 * Pick two well-separated, mutually reachable endpoints in the largest connected
 * footway component via two-sweep BFS. Returns null when fewer than 2 connected
 * nodes exist.
 */
export function pickDefaultEndpoints(
  footways: FootwayFeature[]
): DefaultRouteEndpoints | null {
  const graph = buildFootwayGraph(footways);
  if (graph.largestComponentId === -1) return null;

  const componentNodes: GraphNode[] = [];
  for (const node of graph.nodes.values()) {
    if (node.componentId === graph.largestComponentId) {
      componentNodes.push(node);
    }
  }
  if (componentNodes.length < 2) return null;

  let seed = componentNodes[0];
  for (let i = 1; i < componentNodes.length; i++) {
    const candidate = componentNodes[i];
    const candidateScore = candidate.coordinates[1] + candidate.coordinates[0];
    const seedScore = seed.coordinates[1] + seed.coordinates[0];
    if (
      candidateScore < seedScore ||
      (candidateScore === seedScore && candidate.id < seed.id)
    ) {
      seed = candidate;
    }
  }

  const endpointOne = farthestReachableByBfs(graph, seed);
  const endpointTwo = farthestReachableByBfs(graph, endpointOne);
  if (endpointOne.id === endpointTwo.id) return null;

  const scoreOne = endpointOne.coordinates[1] + endpointOne.coordinates[0];
  const scoreTwo = endpointTwo.coordinates[1] + endpointTwo.coordinates[0];
  const oneIsOrigin =
    scoreOne < scoreTwo ||
    (scoreOne === scoreTwo && endpointOne.id <= endpointTwo.id);

  return oneIsOrigin
    ? {
        origin: endpointOne.coordinates,
        destination: endpointTwo.coordinates,
      }
    : {
        origin: endpointTwo.coordinates,
        destination: endpointOne.coordinates,
      };
}

function formatRetryHint(response: Response): string {
  const raw = response.headers.get('Retry-After');
  if (!raw) return '';
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return ` Retry in about ${Math.ceil(seconds)}s.`;
  }
  return '';
}

async function readErrorMessage(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body?.error === 'string' && body.error.trim().length > 0
      ? body.error.trim()
      : null;
  } catch {
    return null;
  }
}

export async function fetchLiveOsmArea({
  lat,
  lng,
  radiusMeters = DEFAULT_LIVE_RADIUS_METERS,
  label,
  signal,
}: FetchLiveOsmAreaParams): Promise<ActiveAreaSnapshot> {
  const clampedRadius = Math.min(500, Math.max(100, Math.round(radiusMeters)));
  const params = new URLSearchParams({
    lat: lat.toFixed(6),
    lng: lng.toFixed(6),
    radius: String(clampedRadius),
  });

  const response = await fetch(`/api/osm-area?${params.toString()}`, {
    signal,
  });

  if (!response.ok) {
    const serverMsg = await readErrorMessage(response);
    const retryHint = formatRetryHint(response);

    if (response.status === 429) {
      throw new Error(
        `Live OSM rate limit reached.${retryHint || ' Please wait a few seconds and try again.'}`
      );
    }
    if (response.status === 503) {
      throw new Error(
        `OpenStreetMap Overpass service is busy.${retryHint || ' Please retry shortly.'}`
      );
    }
    if (response.status === 504) {
      throw new Error(
        'OpenStreetMap Overpass timed out for this area. Try a smaller radius (250m) or retry shortly.'
      );
    }
    if (response.status === 502) {
      throw new Error(
        'OpenStreetMap Overpass service is temporarily unavailable. Please retry or select a preset.'
      );
    }
    throw new Error(
      serverMsg ??
        `Failed to load live OpenStreetMap area (HTTP ${response.status}).`
    );
  }

  const payload = (await response.json()) as OsmAreaApiResponse;
  const defaultRoute = pickDefaultEndpoints(payload.footways ?? []);

  if (!payload.footways || payload.footways.length === 0 || !defaultRoute) {
    throw new Error(
      `Sparse OpenStreetMap coverage here: fewer than 2 connected walkable path nodes were found within ${clampedRadius}m. Try increasing the radius to 500m or searching a nearby street.`
    );
  }

  const fallbackOffsetSeconds = Math.round(payload.center.lng / 15) * 3600;
  const roundedLat = payload.center.lat.toFixed(4);
  const roundedLng = payload.center.lng.toFixed(4);

  return {
    id: `live:${roundedLat},${roundedLng}:${clampedRadius}`,
    source: 'live',
    name: label?.trim() || `${roundedLat}, ${roundedLng}`,
    radiusMeters: clampedRadius,
    timeZone: payload.timeZone,
    timezoneOffsetMinutes: Math.round(fallbackOffsetSeconds / 60),
    center: payload.center,
    bbox: payload.bbox,
    defaultRoute,
    attribution: payload.attribution,
    fetchedAt: payload.fetchedAt,
    buildings: payload.buildings ?? [],
    canopy: payload.canopy ?? [],
    footways: payload.footways,
    pois: payload.pois ?? [],
    dataConfidencePct: payload.dataConfidencePct ?? 0,
    stats: payload.stats,
  };
}

export async function searchPlaces(
  query: string,
  signal?: AbortSignal
): Promise<GeocodePlace[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    throw new Error('Enter at least 2 characters to search for a place.');
  }
  if (trimmed.length > 120) {
    throw new Error('Search query must be 120 characters or fewer.');
  }

  const params = new URLSearchParams({ q: trimmed });
  const response = await fetch(`/api/geocode?${params.toString()}`, {
    signal,
  });

  if (!response.ok) {
    const serverMsg = await readErrorMessage(response);
    const retryHint = formatRetryHint(response);

    if (response.status === 429) {
      throw new Error(
        `Place search rate limit reached.${retryHint || ' Please wait a moment and try again.'}`
      );
    }
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error(
        'Place search service is temporarily unavailable or timed out. Please try again.'
      );
    }
    throw new Error(
      serverMsg ?? `Place search failed (HTTP ${response.status}).`
    );
  }

  const payload = (await response.json()) as GeocodeApiResponse;
  return Array.isArray(payload.results) ? payload.results : [];
}
