import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseOsmArea, type ParsedOsmArea } from "@/lib/osm/osmParser";
import {
  bboxFromCenterRadius,
  buildOverpassQuery,
  DEFAULT_RADIUS_METERS,
  fetchOverpassArea,
  MAX_RADIUS_METERS,
  OSM_ATTRIBUTION,
  OVERPASS_TIMEOUT_MS,
  OverpassTimeoutError,
  type OsmBbox,
} from "@/lib/osm/overpass";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

// Note: in-memory, per server instance. Move limiter and cache to a shared
// store (e.g. Redis) if the app runs on many instances and quota matters.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const RATE_LIMIT_MAX_CLIENTS = 5_000;
const MAX_CONCURRENT_UPSTREAM = 4;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 64;
const BUSY_RETRY_AFTER_SECONDS = 5;

interface CachedArea {
  expiresAt: number;
  bbox: OsmBbox;
  fetchedAt: string;
  area: ParsedOsmArea;
}

const requestLog = new Map<string, number[]>();
const areaCache = new Map<string, CachedArea>();
const pendingAreas = new Map<string, Promise<CachedArea>>();
let upstreamInFlight = 0;

/**
 * Client IP from proxy headers. x-forwarded-for is trusted only because the
 * deploy target (a managed edge proxy) overwrites it; behind no proxy it is spoofable.
 */
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Sliding-window limiter. Returns seconds to wait when the client is over the limit, else null.
 */
function rateLimitRetryAfter(ip: string, now: number): number | null {
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const hits = (requestLog.get(ip) ?? []).filter((t) => t > windowStart);

  if (hits.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLog.set(ip, hits);
    return Math.max(1, Math.ceil((hits[0] + RATE_LIMIT_WINDOW_MS - now) / 1000));
  }

  hits.push(now);
  requestLog.delete(ip);
  requestLog.set(ip, hits);

  if (requestLog.size > RATE_LIMIT_MAX_CLIENTS) {
    for (const [key, times] of requestLog) {
      if (times[times.length - 1] <= windowStart) requestLog.delete(key);
    }
    // Still full of active clients: drop the least recently seen.
    while (requestLog.size > RATE_LIMIT_MAX_CLIENTS) {
      requestLog.delete(requestLog.keys().next().value!);
    }
  }
  return null;
}

function readCache(key: string, now: number): CachedArea | null {
  const hit = areaCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= now) {
    areaCache.delete(key);
    return null;
  }
  return hit;
}

function writeCache(key: string, entry: CachedArea): void {
  areaCache.delete(key);
  areaCache.set(key, entry);
  while (areaCache.size > CACHE_MAX_ENTRIES) {
    areaCache.delete(areaCache.keys().next().value!);
  }
}

/**
 * Fetch and parse one area, holding a concurrency slot. Not tied to a single
 * client's abort signal because concurrent identical requests share this promise;
 * the overall Overpass timeout still bounds it.
 */
async function loadArea(key: string, bbox: OsmBbox): Promise<CachedArea> {
  upstreamInFlight++;
  try {
    const query = buildOverpassQuery(bbox, Math.floor(OVERPASS_TIMEOUT_MS / 1000));
    const raw = await fetchOverpassArea(query, OVERPASS_TIMEOUT_MS);
    const entry: CachedArea = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      bbox,
      fetchedAt: new Date().toISOString(),
      area: parseOsmArea(raw),
    };
    writeCache(key, entry);
    return entry;
  } finally {
    upstreamInFlight--;
  }
}

function retryLater(error: string, status: number, retryAfterSeconds: number) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: { ...NO_STORE_HEADERS, "Retry-After": String(retryAfterSeconds) },
    }
  );
}

const coordinateParam = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} query parameter is required.` })
    .trim()
    .min(1, `${label} query parameter is required.`)
    .transform((value) => Number(value))
    .refine((value) => Number.isFinite(value), `${label} must be a finite number.`)
    .refine(
      (value) => value >= min && value <= max,
      `${label} must be between ${min} and ${max}.`
    );

const radiusParam = z
  .string()
  .trim()
  .min(1, "radius must not be empty when provided.")
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value), "radius must be a finite number.")
  .refine((value) => value > 0, "radius must be greater than 0 meters.")
  .refine(
    (value) => value <= MAX_RADIUS_METERS,
    `radius must not exceed ${MAX_RADIUS_METERS} meters.`
  )
  .optional()
  .transform((value) => value ?? DEFAULT_RADIUS_METERS);

const osmAreaQuerySchema = z.object({
  lat: coordinateParam(-90, 90, "lat"),
  lng: coordinateParam(-180, 180, "lng"),
  radius: radiusParam,
});

export async function GET(request: NextRequest) {
  const retryAfter = rateLimitRetryAfter(clientIp(request), Date.now());
  if (retryAfter !== null) {
    return retryLater("Too many requests. Please retry later.", 429, retryAfter);
  }

  const { searchParams } = request.nextUrl;
  const parsedQuery = osmAreaQuerySchema.safeParse({
    lat: searchParams.get("lat") ?? undefined,
    lng: searchParams.get("lng") ?? undefined,
    radius: searchParams.get("radius") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: "Invalid osm-area query parameters.",
        issues: parsedQuery.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Round to ~11 m and whole meters so nearby repeat requests share one cache entry.
  const lat = Math.round(parsedQuery.data.lat * 1e4) / 1e4;
  const lng = Math.round(parsedQuery.data.lng * 1e4) / 1e4;
  const radius = Math.round(parsedQuery.data.radius);
  const cacheKey = `${lat},${lng},${radius}`;

  try {
    let entry = readCache(cacheKey, Date.now());
    if (!entry) {
      let pending = pendingAreas.get(cacheKey);
      if (!pending) {
        if (upstreamInFlight >= MAX_CONCURRENT_UPSTREAM) {
          return retryLater(
            "Map data service is busy. Please retry shortly.",
            503,
            BUSY_RETRY_AFTER_SECONDS
          );
        }
        // .finally runs as a microtask, so cleanup always happens after the set below,
        // even if loadArea rejects before its first await.
        pending = loadArea(cacheKey, bboxFromCenterRadius(lat, lng, radius)).finally(
          () => pendingAreas.delete(cacheKey)
        );
        pendingAreas.set(cacheKey, pending);
      }
      entry = await pending;
    }

    return NextResponse.json(
      {
        bbox: entry.bbox,
        center: { lat, lng },
        // Live fetches have no offline IANA lookup, so timeZone is always null here.
        // Clients fall back to the preset or browser time zone, or a longitude-based offset estimate.
        timeZone: null as string | null,
        attribution: OSM_ATTRIBUTION,
        fetchedAt: entry.fetchedAt,
        ...entry.area,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof OverpassTimeoutError) {
      return NextResponse.json(
        { error: "Upstream map data request timed out." },
        { status: 504, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Upstream map data service is temporarily unavailable." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
