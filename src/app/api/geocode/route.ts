import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const REQUEST_TIMEOUT_MS = 6000;
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

// Note: in-memory, per server instance. Move limiter and cache to a shared
// store (e.g. Redis) if the app runs on many instances. Nominatim's usage
// policy allows at most 1 request per second per application.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const RATE_LIMIT_MAX_CLIENTS = 5_000;
const CACHE_TTL_MS = 5 * 60_000;
const CACHE_MAX_ENTRIES = 128;

interface GeocodeResult {
  id: string;
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

interface CachedResults {
  expiresAt: number;
  results: GeocodeResult[];
}

class UpstreamTimeoutError extends Error {}

const geocodeQuerySchema = z.object({
  q: z
    .string({ error: "q query parameter is required." })
    .trim()
    .min(2, "q must be at least 2 characters.")
    .max(120, "q must be at most 120 characters."),
});

// Nominatim sends coordinates as decimal strings; reject blanks before Number() turns them into 0.
const finiteCoordinate = z
  .string()
  .trim()
  .min(1)
  .transform(Number)
  .refine(Number.isFinite);

const nominatimItemSchema = z.object({
  place_id: z.union([z.number(), z.string()]),
  osm_type: z.string().optional(),
  osm_id: z.union([z.number(), z.string()]).optional(),
  lat: finiteCoordinate.refine((value) => value >= -90 && value <= 90),
  lon: finiteCoordinate.refine((value) => value >= -180 && value <= 180),
  display_name: z.string(),
  name: z.string().optional(),
});

const nominatimResponseSchema = z.array(z.unknown());

const requestLog = new Map<string, number[]>();
const resultCache = new Map<string, CachedResults>();
const pendingLookups = new Map<string, Promise<GeocodeResult[]>>();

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

function readCache(key: string, now: number): GeocodeResult[] | null {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= now) {
    resultCache.delete(key);
    return null;
  }
  return hit.results;
}

function writeCache(key: string, results: GeocodeResult[]): void {
  resultCache.delete(key);
  resultCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, results });
  while (resultCache.size > CACHE_MAX_ENTRIES) {
    resultCache.delete(resultCache.keys().next().value!);
  }
}

/**
 * Query Nominatim and keep only well-formed results. Invalid items are dropped
 * one by one so a single odd upstream entry does not fail the whole search.
 */
async function lookup(key: string, query: string): Promise<GeocodeResult[]> {
  const url = new URL(NOMINATIM_URL);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("q", query);

  let body: unknown;
  try {
    const response = await fetch(url.toString(), {
      cache: "no-store",
      headers: {
        "User-Agent": "Eaves/1.0 (+https://github.com/tacybanana/Eaves)",
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Nominatim responded with ${response.status}`);
    }
    // Inside the try: the timeout signal also aborts a slow body read.
    body = await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new UpstreamTimeoutError();
    }
    throw error;
  }

  const items = nominatimResponseSchema.parse(body);
  const results: GeocodeResult[] = [];
  for (const item of items) {
    const parsed = nominatimItemSchema.safeParse(item);
    if (!parsed.success) continue;
    const { place_id, osm_type, osm_id, lat, lon, display_name, name } = parsed.data;
    results.push({
      id: osm_type && osm_id !== undefined ? `${osm_type}/${osm_id}` : String(place_id),
      displayName: display_name,
      shortName: name?.trim() || display_name.split(",")[0].trim(),
      lat,
      lng: lon,
    });
  }

  writeCache(key, results);
  return results;
}

export async function GET(request: NextRequest) {
  const retryAfter = rateLimitRetryAfter(clientIp(request), Date.now());
  if (retryAfter !== null) {
    return NextResponse.json(
      { error: "Too many requests. Please retry later." },
      {
        status: 429,
        headers: { ...NO_STORE_HEADERS, "Retry-After": String(retryAfter) },
      }
    );
  }

  const parsedQuery = geocodeQuerySchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: "Invalid geocode query parameters.",
        issues: parsedQuery.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const query = parsedQuery.data.q;
  const cacheKey = query.toLowerCase();

  try {
    let results = readCache(cacheKey, Date.now());
    if (!results) {
      let pending = pendingLookups.get(cacheKey);
      if (!pending) {
        // .finally runs as a microtask, so cleanup always happens after the set below.
        pending = lookup(cacheKey, query).finally(() => pendingLookups.delete(cacheKey));
        pendingLookups.set(cacheKey, pending);
      }
      results = await pending;
    }

    return NextResponse.json({ results }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof UpstreamTimeoutError) {
      return NextResponse.json(
        { error: "Upstream geocoding request timed out." },
        { status: 504, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { error: "Upstream geocoding service is temporarily unavailable." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
