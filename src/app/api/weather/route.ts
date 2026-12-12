import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { WeatherContext } from "@/types/eaves";

const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
const REQUEST_TIMEOUT_MS = 4000;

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

const weatherQuerySchema = z.object({
  lat: coordinateParam(-90, 90, "lat"),
  lng: coordinateParam(-180, 180, "lng"),
});

const openMeteoResponseSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    uv_index: z.number(),
    cloud_cover: z.number(),
    time: z.string().optional(),
  }),
});

type WeatherResponse = WeatherContext & {
  source: "open-meteo" | "fallback";
  isFallback: boolean;
};

function toIsoTimestamp(rawTime: string | undefined): string {
  if (!rawTime) {
    return new Date().toISOString();
  }

  let normalized = rawTime.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
    normalized = `${normalized}:00Z`;
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = `${normalized}Z`;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
}

function buildFallbackWeather(): WeatherResponse {
  return {
    temperatureC: 30,
    apparentTempC: 34,
    uvIndex: 7,
    cloudCoverPct: 35,
    timestampIso: new Date().toISOString(),
    source: "fallback",
    isFallback: true,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const parsedQuery = weatherQuerySchema.safeParse({
    lat: searchParams.get("lat") ?? undefined,
    lng: searchParams.get("lng") ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: "Invalid weather query parameters.",
        issues: parsedQuery.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  const { lat, lng } = parsedQuery.data;
  const upstreamUrl = new URL(OPEN_METEO_URL);
  upstreamUrl.searchParams.set("latitude", String(lat));
  upstreamUrl.searchParams.set("longitude", String(lng));
  upstreamUrl.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,uv_index,cloud_cover"
  );
  upstreamUrl.searchParams.set("timezone", "UTC");

  try {
    const response = await fetch(upstreamUrl.toString(), {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      return NextResponse.json(buildFallbackWeather(), {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const rawJson: unknown = await response.json();
    const parsedUpstream = openMeteoResponseSchema.safeParse(rawJson);

    if (!parsedUpstream.success) {
      return NextResponse.json(buildFallbackWeather(), {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const { current } = parsedUpstream.data;
    const payload: WeatherResponse = {
      temperatureC: current.temperature_2m,
      apparentTempC: current.apparent_temperature,
      uvIndex: current.uv_index,
      cloudCoverPct: current.cloud_cover,
      timestampIso: toIsoTimestamp(current.time),
      source: "open-meteo",
      isFallback: false,
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(buildFallbackWeather(), {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
