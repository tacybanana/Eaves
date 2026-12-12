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
  solarExposureScore: number;     // Indeks paparan (0 = teduh penuh, 100 = terpanggang penuh)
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
  hotspots: HotspotSegment[];     // Top segmen paling terpapar matahari di rute
  computeTimeMs: number;
  dataConfidencePct: number;      // % gedung dengan tinggi terverifikasi OSM
}

export interface HotspotSegment {
  edgeId: string;
  streetName: string;
  coordinates: [number, number][];
  lengthMeters: number;
  shadeRatio: number;
  nearbyPois: string[];           // Misal: ["Bus Stop", "Primary School"]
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
