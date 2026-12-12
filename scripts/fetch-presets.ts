import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  parseOsmArea,
  type FootwayFeature,
  type OverpassResponse,
  type ParsedOsmArea,
} from '../src/lib/osm/osmParser';

interface PresetSpec {
  id: string;
  name: string;
  city: string;
  timezoneOffsetMinutes: number;
  timeZone: string;
  center: { lat: number; lng: number };
  bbox: { south: number; west: number; north: number; east: number };
  outputFile: string;
}

export interface PresetSnapshot extends ParsedOsmArea {
  id: string;
  name: string;
  city: string;
  timezoneOffsetMinutes: number;
  timeZone: string;
  center: { lat: number; lng: number };
  bbox: { south: number; west: number; north: number; east: number };
  defaultRoute: {
    origin: [number, number];
    destination: [number, number];
  };
  attribution: string;
  fetchedAt: string;
}

const PRESETS: PresetSpec[] = [
  {
    id: 'singapore-cbd',
    name: 'Singapore CBD / Marina',
    city: 'Singapore',
    timezoneOffsetMinutes: 480,
    timeZone: 'Asia/Singapore',
    center: { lat: 1.281, lng: 103.852 },
    bbox: { south: 1.2783, west: 103.8493, north: 1.2837, east: 103.8547 },
    outputFile: 'public/presets/singapore-cbd.json',
  },
  {
    id: 'tokyo-shinjuku',
    name: 'Tokyo Shinjuku',
    city: 'Tokyo',
    timezoneOffsetMinutes: 540,
    timeZone: 'Asia/Tokyo',
    center: { lat: 35.691, lng: 139.696 },
    bbox: { south: 35.6883, west: 139.6927, north: 35.6937, east: 139.6993 },
    outputFile: 'public/presets/tokyo-shinjuku.json',
  },
  {
    id: 'manhattan-midtown',
    name: 'Manhattan Midtown',
    city: 'New York',
    timezoneOffsetMinutes: -240,
    timeZone: 'America/New_York',
    center: { lat: 40.7536, lng: -73.9832 },
    bbox: { south: 40.7509, west: -73.9868, north: 40.7563, east: -73.9796 },
    outputFile: 'public/presets/manhattan-midtown.json',
  },
];

const OVERPASS_ENDPOINTS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildOverpassQuery(bbox: PresetSpec['bbox']): string {
  return [
    `[out:json][timeout:45][bbox:${bbox.south},${bbox.west},${bbox.north},${bbox.east}];`,
    '(',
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
    ');',
    'out geom;',
  ].join('\n');
}

async function fetchOverpassWithRetry(query: string, maxAttempts = 4): Promise<OverpassResponse> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[(attempt - 1) % OVERPASS_ENDPOINTS.length];
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'EavesUrbanShadeApp/0.1.0 (https://github.com/tacybanana/Eaves)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(50000),
      });

      if (!response.ok) {
        const bodyPreview = (await response.text()).slice(0, 200);
        throw new Error(`HTTP ${response.status} from ${endpoint}: ${bodyPreview}`);
      }

      const rawText = await response.text();
      if (!rawText.trimStart().startsWith('{')) {
        throw new Error(`Non-JSON response from ${endpoint}: ${rawText.slice(0, 160)}`);
      }

      const data = JSON.parse(rawText) as OverpassResponse;
      if (!Array.isArray(data.elements)) {
        throw new Error(`Malformed Overpass response from ${endpoint}`);
      }
      return data;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const backoffMs = 3000 * Math.pow(2, attempt - 1);
        console.warn(`Attempt ${attempt} failed (${String(err)}). Backing off ${backoffMs}ms...`);
        await sleep(backoffMs);
      }
    }
  }

  throw new Error(`Overpass fetch failed after ${maxAttempts} attempts: ${String(lastError)}`);
}

function sqDistance(a: [number, number], b: [number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

/**
 * Pick two well-separated points in the largest connected component of the footway network
 * so default demo routes are always routable.
 */
function pickDefaultRoute(
  footways: FootwayFeature[],
  bbox: PresetSpec['bbox']
): { origin: [number, number]; destination: [number, number] } {
  if (footways.length === 0) {
    return {
      origin: [bbox.west, bbox.south],
      destination: [bbox.east, bbox.north],
    };
  }

  const adj = new Map<string, Set<string>>();
  const coordsByKey = new Map<string, [number, number]>();

  const keyOf = (c: [number, number]) => `${c[0]},${c[1]}`;

  for (const way of footways) {
    const coords = way.geometry.coordinates as [number, number][];
    for (let i = 0; i < coords.length; i++) {
      const k = keyOf(coords[i]);
      coordsByKey.set(k, coords[i]);
      if (!adj.has(k)) adj.set(k, new Set());
      if (i > 0) {
        const prevK = keyOf(coords[i - 1]);
        adj.get(k)!.add(prevK);
        adj.get(prevK)!.add(k);
      }
    }
  }

  // Find largest connected component
  const visited = new Set<string>();
  let largestComponent: string[] = [];

  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const queue = [start];
    const comp: string[] = [];
    visited.add(start);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    if (comp.length > largestComponent.length) {
      largestComponent = comp;
    }
  }

  const swTarget: [number, number] = [
    bbox.west + (bbox.east - bbox.west) * 0.2,
    bbox.south + (bbox.north - bbox.south) * 0.2,
  ];
  const neTarget: [number, number] = [
    bbox.west + (bbox.east - bbox.west) * 0.8,
    bbox.south + (bbox.north - bbox.south) * 0.8,
  ];

  let origin = coordsByKey.get(largestComponent[0])!;
  let destination = origin;
  let bestOriginDist = Infinity;
  let bestDestDist = Infinity;

  for (const key of largestComponent) {
    const c = coordsByKey.get(key)!;
    const dOrigin = sqDistance(c, swTarget);
    if (dOrigin < bestOriginDist) {
      bestOriginDist = dOrigin;
      origin = c;
    }
    const dDest = sqDistance(c, neTarget);
    if (dDest < bestDestDist) {
      bestDestDist = dDest;
      destination = c;
    }
  }

  return { origin, destination };
}

async function main(): Promise<void> {
  const rootDir = process.cwd();
  await mkdir(path.join(rootDir, 'public/presets'), { recursive: true });

  for (let i = 0; i < PRESETS.length; i++) {
    const preset = PRESETS[i];
    if (i > 0) {
      console.log('Waiting 2500ms before next Overpass request...');
      await sleep(2500);
    }

    console.log(`Fetching Overpass data for ${preset.name} (${preset.id})...`);
    const query = buildOverpassQuery(preset.bbox);
    const raw = await fetchOverpassWithRetry(query);
    const parsed = parseOsmArea(raw);
    const defaultRoute = pickDefaultRoute(parsed.footways, preset.bbox);

    const snapshot: PresetSnapshot = {
      id: preset.id,
      name: preset.name,
      city: preset.city,
      timezoneOffsetMinutes: preset.timezoneOffsetMinutes,
      timeZone: preset.timeZone,
      center: preset.center,
      bbox: preset.bbox,
      defaultRoute,
      attribution: '© OpenStreetMap contributors (ODbL)',
      fetchedAt: new Date().toISOString(),
      ...parsed,
    };

    const json = JSON.stringify(snapshot);
    const sizeKb = (Buffer.byteLength(json, 'utf8') / 1024).toFixed(1);
    const outPath = path.join(rootDir, preset.outputFile);
    await writeFile(outPath, json, 'utf8');

    console.log(
      `Wrote ${preset.outputFile} (${sizeKb} KB): ` +
        `${parsed.stats.buildingCount} buildings (${parsed.dataConfidencePct}% verified), ` +
        `${parsed.stats.canopyCount} canopy, ${parsed.stats.footwayCount} footways, ${parsed.stats.poiCount} POIs`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
