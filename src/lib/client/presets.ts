import type { ParsedOsmArea } from '@/lib/osm/osmParser';

export type PresetId = 'manhattan-midtown' | 'singapore-cbd' | 'tokyo-shinjuku';

export interface PresetMeta {
  id: PresetId;
  name: string;
  shortLabel: string;
  city: string;
  timeZone: string;
  timezoneOffsetMinutes: number;
  center: { lat: number; lng: number };
  bbox: { south: number; west: number; north: number; east: number };
  defaultRoute: {
    origin: [number, number];
    destination: [number, number];
  };
  jsonPath: string;
}

export type AreaSource = 'preset' | 'live';

export interface ActiveAreaSnapshot extends ParsedOsmArea {
  id: string;
  source: AreaSource;
  presetId?: PresetId;
  name: string;
  city?: string;
  radiusMeters?: number;
  timezoneOffsetMinutes: number;
  timeZone: string | null;
  center: { lat: number; lng: number };
  bbox: { south: number; west: number; north: number; east: number };
  defaultRoute: {
    origin: [number, number];
    destination: [number, number];
  } | null;
  attribution: string;
  fetchedAt: string;
}

export interface PresetSnapshot extends ParsedOsmArea {
  id: PresetId;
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

export function toActiveAreaSnapshot(snapshot: PresetSnapshot): ActiveAreaSnapshot {
  return {
    ...snapshot,
    source: 'preset',
    presetId: snapshot.id,
  };
}

export const PRESET_LIST: PresetMeta[] = [
  {
    id: 'manhattan-midtown',
    name: 'Manhattan Midtown',
    shortLabel: 'Manhattan',
    city: 'New York',
    timeZone: 'America/New_York',
    timezoneOffsetMinutes: -240,
    center: { lat: 40.7536, lng: -73.9832 },
    bbox: { south: 40.7509, west: -73.9868, north: 40.7563, east: -73.9796 },
    defaultRoute: {
      origin: [-73.985428, 40.752023],
      destination: [-73.980458, 40.755001],
    },
    jsonPath: '/presets/manhattan-midtown.json',
  },
  {
    id: 'singapore-cbd',
    name: 'Singapore CBD / Marina',
    shortLabel: 'Singapore',
    city: 'Singapore',
    timeZone: 'Asia/Singapore',
    timezoneOffsetMinutes: 480,
    center: { lat: 1.281, lng: 103.852 },
    bbox: { south: 1.2783, west: 103.8493, north: 1.2837, east: 103.8547 },
    defaultRoute: {
      origin: [103.850653, 1.279148],
      destination: [103.853165, 1.282689],
    },
    jsonPath: '/presets/singapore-cbd.json',
  },
  {
    id: 'tokyo-shinjuku',
    name: 'Tokyo Shinjuku',
    shortLabel: 'Tokyo',
    city: 'Tokyo',
    timeZone: 'Asia/Tokyo',
    timezoneOffsetMinutes: 540,
    center: { lat: 35.691, lng: 139.696 },
    bbox: { south: 35.6883, west: 139.6927, north: 35.6937, east: 139.6993 },
    defaultRoute: {
      origin: [139.693953, 35.689379],
      destination: [139.697955, 35.692686],
    },
    jsonPath: '/presets/tokyo-shinjuku.json',
  },
];

export const DEFAULT_PRESET_ID: PresetId = 'manhattan-midtown';

export function getPresetMeta(id: PresetId): PresetMeta {
  return PRESET_LIST.find((preset) => preset.id === id) ?? PRESET_LIST[0];
}

const presetCache = new Map<PresetId, PresetSnapshot>();

export async function loadPresetSnapshot(
  presetId: PresetId,
  signal?: AbortSignal
): Promise<PresetSnapshot> {
  const cached = presetCache.get(presetId);
  if (cached) {
    return cached;
  }

  const meta = getPresetMeta(presetId);
  const response = await fetch(meta.jsonPath, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load preset ${meta.name} (HTTP ${response.status}).`);
  }

  const snapshot = (await response.json()) as PresetSnapshot;
  presetCache.set(presetId, snapshot);
  return snapshot;
}
