import { readFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_BASE_URL = "http://localhost:3000";
const SINGAPORE_LAT = 1.2834;
const SINGAPORE_LNG = 103.8607;
const TEST_RADIUS_METERS = 200;

const REQUIRED_LIVE_KEYS = [
  "bbox",
  "center",
  "timeZone",
  "attribution",
  "fetchedAt",
  "buildings",
  "canopy",
  "footways",
  "pois",
  "dataConfidencePct",
  "stats",
] as const;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function resolveBaseUrl(): string {
  const raw =
    process.env.EAVES_BASE_URL?.trim() ||
    process.env.BASE_URL?.trim() ||
    DEFAULT_BASE_URL;
  return raw.replace(/\/+$/, "");
}

async function main(): Promise<void> {
  const baseUrl = resolveBaseUrl();
  const presetRaw = await readFile(
    path.join(process.cwd(), "public/presets/singapore-cbd.json"),
    "utf8"
  );
  const presetKeys = new Set(Object.keys(JSON.parse(presetRaw) as Record<string, unknown>));

  const invalidCases = [
    `${baseUrl}/api/osm-area?lat=${SINGAPORE_LAT}&lng=${SINGAPORE_LNG}&radius=1000`,
    `${baseUrl}/api/osm-area?lat=${SINGAPORE_LAT}&lng=${SINGAPORE_LNG}&radius=0`,
  ];

  for (const url of invalidCases) {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const body = (await res.json()) as { error?: unknown };
    assert(
      res.status === 400,
      `Expected HTTP 400 for invalid radius (${url}), got ${res.status}`
    );
    assert(
      res.headers.get("cache-control")?.includes("no-store"),
      `Expected Cache-Control: no-store on 400 response (${url})`
    );
    assert(
      typeof body.error === "string" && body.error.length > 0,
      `Expected error message on 400 response (${url})`
    );
    console.log(`PASS invalid radius (${url}) -> 400 (${body.error})`);
  }

  const liveUrl = `${baseUrl}/api/osm-area?lat=${SINGAPORE_LAT}&lng=${SINGAPORE_LNG}&radius=${TEST_RADIUS_METERS}`;
  const t0 = performance.now();
  const res = await fetch(liveUrl, { signal: AbortSignal.timeout(30_000) });
  const elapsedMs = Math.round(performance.now() - t0);
  const data = (await res.json()) as Record<string, unknown>;

  assert(
    res.status === 200,
    `Expected HTTP 200 for live area (${liveUrl}), got ${res.status}: ${JSON.stringify(data)}`
  );
  assert(
    res.headers.get("cache-control")?.includes("no-store"),
    "Expected Cache-Control: no-store on 200 response"
  );

  const liveKeys = Object.keys(data);
  const extraKeys = liveKeys.filter((k) => !presetKeys.has(k));
  const missingRequired = REQUIRED_LIVE_KEYS.filter((k) => !(k in data));

  assert(
    extraKeys.length === 0,
    `Response contains keys not in preset shape: ${extraKeys.join(", ")}`
  );
  assert(
    missingRequired.length === 0,
    `Response missing required keys: ${missingRequired.join(", ")}`
  );

  assert(
    Array.isArray(data.buildings) && data.buildings.length > 0,
    "Expected non-empty buildings array"
  );
  assert(
    Array.isArray(data.footways) && data.footways.length > 0,
    "Expected non-empty footways array"
  );
  assert(Array.isArray(data.canopy), "Expected canopy array");
  assert(Array.isArray(data.pois), "Expected pois array");
  assert(
    typeof data.dataConfidencePct === "number",
    "Expected numeric dataConfidencePct"
  );
  assert(
    data.timeZone === null || typeof data.timeZone === "string",
    "Expected timeZone to be string or null"
  );

  console.log(
    `PASS live area (${liveUrl}) -> 200 in ${elapsedMs}ms: ` +
      `${data.buildings.length} buildings, ${data.canopy.length} canopy, ` +
      `${data.footways.length} footways, ${data.pois.length} pois, ` +
      `confidence=${data.dataConfidencePct}%, keys=${liveKeys.join(",")}`
  );
}

main().catch((err) => {
  console.error("FAIL verify:osm-area:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
