export interface SolarPosition {
  altitudeRad: number;
  azimuthRad: number;
  altitudeDeg: number;
  azimuthDeg: number;
  isDaylight: boolean;
}

export interface WeatherContext {
  temperatureC: number;
  apparentTempC: number;
  uvIndex: number;
  cloudCoverPct: number;
  timestampIso: string;
  isFallback?: boolean;
  timeZone?: string;
  timeZoneAbbreviation?: string;
  utcOffsetSeconds?: number;
}

export interface BuildingFeature {
  id: string;
  footprint: GeoJSON.Polygon;
  heightMeters: number;
  heightSource: 'osm_height' | 'osm_levels' | 'estimated_default';
}

export interface ShadeMetrics {
  distanceMeters: number;
  estimatedWalkMinutes: number;
  shadeCoveragePct: number;       // 0 - 100
  buildingShadePct: number;
  canopyShadePct: number;
  solarExposureScore: number;     // Exposure index (0 = full shade, 100 = full sun)
}

export interface RouteComparison {
  fastest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  shadiest: {
    geometry: GeoJSON.LineString;
    metrics: ShadeMetrics;
  };
  tradeoff: {
    extraMinutes: number;
    shadeGainPct: number;
    exposureReductionPct: number;
  };
  hotspots: HotspotSegment[];     // Most sun-exposed segments along the route
  computeTimeMs: number;
  dataConfidencePct: number;      // % of buildings with OSM-verified height
}

export interface HotspotSegment {
  edgeId: string;
  streetName: string;
  coordinates: [number, number][];
  lengthMeters: number;
  shadeRatio: number;
  nearbyPois: string[];           // e.g. ["Bus Stop", "Primary School"]
}

export interface UrbanInterventionPlan {
  summary: string;
  interventions: Array<{
    targetStreet: string;
    edgeId: string;
    recommendedType: 'street_trees' | 'transit_canopy' | 'shade_pergola' | 'cool_pavement';
    rationale: string;
    priorityScore: 'HIGH' | 'MEDIUM';
  }>;
}
