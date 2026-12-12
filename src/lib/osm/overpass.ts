import type { OverpassResponse } from "@/lib/osm/osmParser";

export interface OsmBbox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export const DEFAULT_RADIUS_METERS = 300;
export const MAX_RADIUS_METERS = 500;
export const OVERPASS_TIMEOUT_MS = 25_000;
export const OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

export const OVERPASS_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
] as const;

const EARTH_RADIUS_METERS = 6_378_137;
const MIN_FALLBACK_BUDGET_MS = 5_000;

export class OverpassTimeoutError extends Error {
  constructor(message = "Upstream Overpass request timed out.") {
    super(message);
    this.name = "OverpassTimeoutError";
  }
}

export class OverpassUpstreamError extends Error {
  constructor(message = "Upstream Overpass request failed.") {
    super(message);
    this.name = "OverpassUpstreamError";
  }
}

function roundCoord(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * Compute an axis-aligned WGS84 bounding box around (lat, lng) for the given radius in meters.
 */
export function bboxFromCenterRadius(
  lat: number,
  lng: number,
  radiusMeters: number
): OsmBbox {
  const latDeltaDeg = (radiusMeters / EARTH_RADIUS_METERS) * (180 / Math.PI);
  const cosLat = Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 1e-4);
  const lngDeltaDeg = latDeltaDeg / cosLat;

  return {
    south: roundCoord(Math.max(-90, lat - latDeltaDeg)),
    west: roundCoord(Math.max(-180, lng - lngDeltaDeg)),
    north: roundCoord(Math.min(90, lat + latDeltaDeg)),
    east: roundCoord(Math.min(180, lng + lngDeltaDeg)),
  };
}

/**
 * Build the Overpass QL query for buildings, canopy, footways, and POIs.
 * Shared by the live route (25 s default) and scripts/fetch-presets.ts (45 s) so both stay in sync.
 */
export function buildOverpassQuery(
  bbox: OsmBbox,
  timeoutSeconds = Math.floor(OVERPASS_TIMEOUT_MS / 1000)
): string {
  return [
    `[out:json][timeout:${timeoutSeconds}][bbox:${bbox.south},${bbox.west},${bbox.north},${bbox.east}];`,
    "(",
    '  way["building"];',
    '  relation["building"];',
    '  node["natural"="tree"];',
    '  way["leisure"="park"];',
    '  relation["leisure"="park"];',
    '  way["landuse"="forest"];',
    '  relation["landuse"="forest"];',
    '  way["natural"="wood"];',
    '  relation["natural"="wood"];',
    '  way["highway"~"^(footway|pedestrian|residential|path|living_street)$"];',
    '  node["highway"="bus_stop"];',
    '  node["amenity"="bus_station"];',
    '  node["public_transport"~"^(platform|stop_position)$"]["bus"="yes"];',
    '  node["amenity"="school"];',
    '  way["amenity"="school"];',
    '  relation["amenity"="school"];',
    ");",
    "out geom;",
  ].join("\n");
}

interface OverpassJsonWithRemark extends OverpassResponse {
  remark?: string;
}

/**
 * Fetch raw Overpass JSON for a query within a bounded overall timeout, falling back across mirrors once if needed.
 */
export async function fetchOverpassArea(
  query: string,
  timeoutMs = OVERPASS_TIMEOUT_MS,
  requestSignal?: AbortSignal
): Promise<OverpassResponse> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  for (let i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new OverpassTimeoutError();
    }
    if (i > 0 && remainingMs < MIN_FALLBACK_BUDGET_MS) {
      break;
    }

    const endpoint = OVERPASS_ENDPOINTS[i];
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, remainingMs);

    const onRequestAbort = () => controller.abort();
    if (requestSignal) {
      if (requestSignal.aborted) {
        clearTimeout(timer);
        throw new OverpassUpstreamError("Client aborted request.");
      }
      requestSignal.addEventListener("abort", onRequestAbort, { once: true });
    }

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
          "User-Agent": "EavesUrbanShadeApp/0.1.0 (https://github.com/tacybanana/Eaves)",
        },
        body: `data=${encodeURIComponent(query)}`,
        cache: "no-store",
        signal: controller.signal,
      });

      if (response.status === 504) {
        lastError = new OverpassTimeoutError();
        continue;
      }

      if (response.status === 429 || response.status >= 500 || !response.ok) {
        lastError = new OverpassUpstreamError(
          `Overpass HTTP ${response.status} from upstream.`
        );
        continue;
      }

      const rawText = await response.text();
      if (!rawText.trimStart().startsWith("{")) {
        lastError = new OverpassUpstreamError("Non-JSON response from Overpass.");
        continue;
      }

      let data: OverpassJsonWithRemark;
      try {
        data = JSON.parse(rawText) as OverpassJsonWithRemark;
      } catch {
        lastError = new OverpassUpstreamError("Malformed JSON from Overpass.");
        continue;
      }

      if (!Array.isArray(data.elements)) {
        lastError = new OverpassUpstreamError("Malformed Overpass payload.");
        continue;
      }

      if (
        typeof data.remark === "string" &&
        /timed?\s*out/i.test(data.remark) &&
        data.elements.length === 0
      ) {
        lastError = new OverpassTimeoutError("Overpass query runtime timed out.");
        continue;
      }

      return {
        version: data.version,
        generator: data.generator,
        elements: data.elements,
      };
    } catch (error) {
      if (timedOut) {
        throw new OverpassTimeoutError();
      }
      if (requestSignal?.aborted) {
        throw new OverpassUpstreamError("Client aborted request.");
      }
      lastError = error;
    } finally {
      clearTimeout(timer);
      requestSignal?.removeEventListener("abort", onRequestAbort);
    }
  }

  if (lastError instanceof OverpassTimeoutError) {
    throw lastError;
  }
  throw new OverpassUpstreamError();
}
