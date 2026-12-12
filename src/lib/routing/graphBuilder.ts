import type { FootwayFeature, FootwayHighwayType } from '@/lib/osm/osmParser';

export const EARTH_RADIUS_METERS = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;

export interface GraphNode {
  id: string;
  coordinates: [number, number];
  componentId: number;
}

export interface GraphEdge {
  id: string;
  footwayId: string;
  streetName: string;
  highway: FootwayHighwayType;
  fromNodeId: string;
  toNodeId: string;
  coordinates: [[number, number], [number, number]];
  lengthMeters: number;
}

export interface AdjacencyEntry {
  edgeId: string;
  neighborNodeId: string;
}

export interface PedestrianGraph {
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  adjacency: Map<string, AdjacencyEntry[]>;
  largestComponentId: number;
}

export interface SnappedNode {
  node: GraphNode;
  distanceMeters: number;
}

export interface SnapOptions {
  onlyLargestComponent?: boolean;
  componentId?: number;
}

/**
 * Compute great-circle Haversine distance in meters between two WGS84 [lng, lat] coordinates.
 */
export function haversineMeters(a: [number, number], b: [number, number]): number {
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const lat1Rad = lat1 * DEG_TO_RAD;
  const lat2Rad = lat2 * DEG_TO_RAD;

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * sinHalfLng * sinHalfLng;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(clamped));
}

function makeNodeId(coord: [number, number]): string {
  return `${coord[0].toFixed(6)},${coord[1].toFixed(6)}`;
}

function ensureNode(
  nodes: Map<string, GraphNode>,
  adjacency: Map<string, AdjacencyEntry[]>,
  coord: [number, number]
): GraphNode {
  const id = makeNodeId(coord);
  const existing = nodes.get(id);
  if (existing) return existing;

  const node: GraphNode = {
    id,
    coordinates: [coord[0], coord[1]],
    componentId: -1,
  };
  nodes.set(id, node);
  adjacency.set(id, []);
  return node;
}

function assignConnectedComponents(
  nodes: Map<string, GraphNode>,
  adjacency: Map<string, AdjacencyEntry[]>
): number {
  let nextComponentId = 0;
  let largestComponentId = -1;
  let largestComponentSize = 0;

  for (const startNode of nodes.values()) {
    if (startNode.componentId !== -1) continue;

    const componentId = nextComponentId++;
    const queue: GraphNode[] = [startNode];
    startNode.componentId = componentId;
    let size = 0;

    while (queue.length > 0) {
      const current = queue.pop()!;
      size++;
      const neighbors = adjacency.get(current.id) ?? [];
      for (const entry of neighbors) {
        const neighbor = nodes.get(entry.neighborNodeId);
        if (neighbor && neighbor.componentId === -1) {
          neighbor.componentId = componentId;
          queue.push(neighbor);
        }
      }
    }

    if (size > largestComponentSize) {
      largestComponentSize = size;
      largestComponentId = componentId;
    }
  }

  return largestComponentId;
}

/**
 * Build an undirected pedestrian street graph from parsed OSM footways.
 * Each consecutive coordinate pair forms an edge with a stable edgeId and Haversine length.
 */
export function buildFootwayGraph(footways: FootwayFeature[]): PedestrianGraph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const adjacency = new Map<string, AdjacencyEntry[]>();

  for (const footway of footways) {
    const rawCoords = footway.geometry.coordinates;
    if (rawCoords.length < 2) continue;

    for (let i = 0; i < rawCoords.length - 1; i++) {
      const fromCoord: [number, number] = [rawCoords[i][0], rawCoords[i][1]];
      const toCoord: [number, number] = [rawCoords[i + 1][0], rawCoords[i + 1][1]];
      if (
        !Number.isFinite(fromCoord[0]) ||
        !Number.isFinite(fromCoord[1]) ||
        !Number.isFinite(toCoord[0]) ||
        !Number.isFinite(toCoord[1])
      ) {
        continue;
      }

      const fromId = makeNodeId(fromCoord);
      const toId = makeNodeId(toCoord);
      if (fromId === toId) continue;

      const lengthMeters = haversineMeters(fromCoord, toCoord);
      if (!Number.isFinite(lengthMeters) || lengthMeters <= 0) continue;

      const fromNode = ensureNode(nodes, adjacency, fromCoord);
      const toNode = ensureNode(nodes, adjacency, toCoord);

      const edgeId = `${footway.id}#${i}`;
      const edge: GraphEdge = {
        id: edgeId,
        footwayId: footway.id,
        streetName: footway.name,
        highway: footway.highway,
        fromNodeId: fromNode.id,
        toNodeId: toNode.id,
        coordinates: [fromNode.coordinates, toNode.coordinates],
        lengthMeters,
      };

      edges.set(edgeId, edge);
      adjacency.get(fromNode.id)!.push({ edgeId, neighborNodeId: toNode.id });
      adjacency.get(toNode.id)!.push({ edgeId, neighborNodeId: fromNode.id });
    }
  }

  const largestComponentId = assignConnectedComponents(nodes, adjacency);

  return {
    nodes,
    edges,
    adjacency,
    largestComponentId,
  };
}

/**
 * Snap a WGS84 [lng, lat] point to the nearest node in the pedestrian graph.
 * Optionally restricts snapping to a specific connected component or the largest component.
 */
export function snapToNearestNode(
  graph: PedestrianGraph,
  target: [number, number],
  options: SnapOptions = {}
): SnappedNode | null {
  if (graph.nodes.size === 0) return null;

  const requiredComponentId =
    options.componentId !== undefined
      ? options.componentId
      : options.onlyLargestComponent && graph.largestComponentId !== -1
        ? graph.largestComponentId
        : undefined;

  let bestNode: GraphNode | null = null;
  let bestDistance = Infinity;

  for (const node of graph.nodes.values()) {
    if (requiredComponentId !== undefined && node.componentId !== requiredComponentId) {
      continue;
    }
    const dist = haversineMeters(target, node.coordinates);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestNode = node;
    }
  }

  if (!bestNode) return null;
  return { node: bestNode, distanceMeters: bestDistance };
}
