import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseOsmArea } from "@/lib/osm/osmParser";
import {
  bboxFromCenterRadius,
  buildOverpassQuery,
  DEFAULT_RADIUS_METERS,
  fetchOverpassArea,
  MAX_RADIUS_METERS,
  OSM_ATTRIBUTION,
  OVERPASS_TIMEOUT_MS,
  OverpassTimeoutError,
} from "@/lib/osm/overpass";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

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

  const { lat, lng, radius } = parsedQuery.data;
  const bbox = bboxFromCenterRadius(lat, lng, radius);
  const query = buildOverpassQuery(bbox, Math.floor(OVERPASS_TIMEOUT_MS / 1000));

  try {
    const raw = await fetchOverpassArea(
      query,
      OVERPASS_TIMEOUT_MS,
      request.signal
    );
    const parsed = parseOsmArea(raw);

    return NextResponse.json(
      {
        bbox,
        center: { lat, lng },
        timeZone: null as string | null,
        attribution: OSM_ATTRIBUTION,
        fetchedAt: new Date().toISOString(),
        ...parsed,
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
