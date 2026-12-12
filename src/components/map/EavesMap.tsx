'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  StyleSpecification,
} from 'maplibre-gl';
import type { PresetSnapshot } from '@/lib/client/presets';
import {
  EMPTY_FEATURE_COLLECTION,
  type BuildingsGeoJson,
  type CanopyGeoJson,
  type ShadowsGeoJson,
} from '@/lib/client/shadeEngine';

const CARTO_POSITRON_STYLE =
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

const FALLBACK_MUTED_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': '#f1f5f9',
      },
    },
  ],
};

const DEFAULT_PITCH = 42;
const DEFAULT_BEARING = -12;

const SOURCE_CANOPY = 'eaves-canopy-src';
const SOURCE_SHADOWS = 'eaves-shadows-src';
const SOURCE_BUILDINGS = 'eaves-buildings-src';

const LAYER_CANOPY_FILL = 'eaves-canopy-fill';
const LAYER_CANOPY_OUTLINE = 'eaves-canopy-outline';
const LAYER_SHADOWS_FILL = 'eaves-shadows-fill';
const LAYER_BUILDINGS_EXTRUSION = 'eaves-buildings-extrusion';

export interface LayerVisibility {
  shadows: boolean;
  canopy: boolean;
  hotspots: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function getResponsivePadding(container: HTMLElement | null) {
  const width = container?.clientWidth ?? 1280;
  if (width < 900) {
    return { top: 32, bottom: 112, left: 32, right: 32 };
  }
  return { top: 44, bottom: 120, left: 328, right: 368 };
}

function setGeoJsonSourceData(
  map: MapLibreMap,
  sourceId: string,
  data: GeoJSON.GeoJSON
) {
  const source = map.getSource(sourceId) as GeoJSONSource | undefined;
  if (source && typeof source.setData === 'function') {
    source.setData(data);
  }
}

function setLayerVisibility(
  map: MapLibreMap,
  layerId: string,
  visible: boolean
) {
  if (map.getLayer(layerId)) {
    map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
  }
}

export interface EavesMapProps {
  preset: PresetSnapshot | null;
  presetLoading: boolean;
  presetError: string | null;
  canopyGeoJson: CanopyGeoJson | null;
  shadowsGeoJson: ShadowsGeoJson | null;
  buildingsGeoJson: BuildingsGeoJson | null;
  layerVisibility?: LayerVisibility;
}

export function EavesMap({
  preset,
  presetLoading,
  presetError,
  canopyGeoJson,
  shadowsGeoJson,
  buildingsGeoJson,
  layerVisibility = { shadows: true, canopy: true, hotspots: true },
}: EavesMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const presetRef = useRef<PresetSnapshot | null>(preset);
  const canopyRef = useRef<CanopyGeoJson | null>(canopyGeoJson);
  const shadowsRef = useRef<ShadowsGeoJson | null>(shadowsGeoJson);
  const buildingsRef = useRef<BuildingsGeoJson | null>(buildingsGeoJson);
  const visibilityRef = useRef<LayerVisibility>(layerVisibility);
  const fallbackAppliedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  useEffect(() => {
    canopyRef.current = canopyGeoJson;
  }, [canopyGeoJson]);

  useEffect(() => {
    shadowsRef.current = shadowsGeoJson;
  }, [shadowsGeoJson]);

  useEffect(() => {
    buildingsRef.current = buildingsGeoJson;
  }, [buildingsGeoJson]);

  useEffect(() => {
    visibilityRef.current = layerVisibility;
  }, [layerVisibility]);

  const ensureEavesLayers = useCallback((map: MapLibreMap) => {
    if (!map.getSource(SOURCE_CANOPY)) {
      map.addSource(SOURCE_CANOPY, {
        type: 'geojson',
        data: canopyRef.current ?? EMPTY_FEATURE_COLLECTION,
      });
    }
    if (!map.getSource(SOURCE_SHADOWS)) {
      map.addSource(SOURCE_SHADOWS, {
        type: 'geojson',
        data: shadowsRef.current ?? EMPTY_FEATURE_COLLECTION,
      });
    }
    if (!map.getSource(SOURCE_BUILDINGS)) {
      map.addSource(SOURCE_BUILDINGS, {
        type: 'geojson',
        data: buildingsRef.current ?? EMPTY_FEATURE_COLLECTION,
      });
    }

    // Layer order follows docs/DESIGN.md strictly:
    // 1. Base Map -> 2. Canopy -> 3. Projected Shadows -> 4. 2.5D Buildings
    if (!map.getLayer(LAYER_CANOPY_FILL)) {
      map.addLayer({
        id: LAYER_CANOPY_FILL,
        type: 'fill',
        source: SOURCE_CANOPY,
        paint: {
          'fill-color': '#10B981',
          'fill-opacity': 0.22,
        },
      });
    }
    if (!map.getLayer(LAYER_CANOPY_OUTLINE)) {
      map.addLayer({
        id: LAYER_CANOPY_OUTLINE,
        type: 'line',
        source: SOURCE_CANOPY,
        paint: {
          'line-color': '#059669',
          'line-width': 1,
        },
      });
    }
    if (!map.getLayer(LAYER_SHADOWS_FILL)) {
      map.addLayer({
        id: LAYER_SHADOWS_FILL,
        type: 'fill',
        source: SOURCE_SHADOWS,
        paint: {
          'fill-color': '#0F172A',
          'fill-opacity': 0.38,
        },
      });
    }
    if (!map.getLayer(LAYER_BUILDINGS_EXTRUSION)) {
      map.addLayer({
        id: LAYER_BUILDINGS_EXTRUSION,
        type: 'fill-extrusion',
        source: SOURCE_BUILDINGS,
        paint: {
          'fill-extrusion-color': [
            'case',
            ['==', ['get', 'heightSource'], 'estimated_default'],
            '#F1F5F9',
            '#E2E8F0',
          ],
          'fill-extrusion-height': ['get', 'heightMeters'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': [
            'case',
            ['==', ['get', 'heightSource'], 'estimated_default'],
            0.72,
            0.9,
          ],
        },
      });
    }

    const vis = visibilityRef.current;
    setLayerVisibility(map, LAYER_CANOPY_FILL, vis.canopy);
    setLayerVisibility(map, LAYER_CANOPY_OUTLINE, vis.canopy);
    setLayerVisibility(map, LAYER_SHADOWS_FILL, vis.shadows);
  }, []);

  const fitToPreset = useCallback(
    (targetPreset: PresetSnapshot, immediate = false) => {
      const map = mapRef.current;
      if (!map) return;

      const { bbox } = targetPreset;
      map.fitBounds(
        [
          [bbox.west, bbox.south],
          [bbox.east, bbox.north],
        ],
        {
          padding: getResponsivePadding(containerRef.current),
          pitch: DEFAULT_PITCH,
          bearing: DEFAULT_BEARING,
          duration: immediate ? 0 : 550,
        }
      );
    },
    []
  );

  const handleResetCamera = useCallback(() => {
    if (!presetRef.current) return;
    fitToPreset(presetRef.current, false);
  }, [fitToPreset]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let instance: MapLibreMap | null = null;

    void import('maplibre-gl').then((maplibregl) => {
      if (cancelled || !containerRef.current) return;

      const initial = presetRef.current;
      const center: [number, number] = initial
        ? [initial.center.lng, initial.center.lat]
        : [-73.9832, 40.7536];

      instance = new maplibregl.Map({
        container: containerRef.current,
        style: CARTO_POSITRON_STYLE,
        center,
        zoom: 16,
        pitch: DEFAULT_PITCH,
        bearing: DEFAULT_BEARING,
        attributionControl: false,
      });

      instance.addControl(
        new maplibregl.AttributionControl({
          compact: false,
          customAttribution: '© OpenStreetMap contributors · © CARTO',
        }),
        'bottom-right'
      );

      instance.addControl(
        new maplibregl.NavigationControl({ visualizePitch: true }),
        'top-right'
      );

      instance.on('style.load', () => {
        if (!instance || cancelled) return;
        ensureEavesLayers(instance);
      });

      instance.on('error', () => {
        if (
          !instance ||
          fallbackAppliedRef.current ||
          instance.isStyleLoaded()
        ) {
          return;
        }
        fallbackAppliedRef.current = true;
        instance.setStyle(FALLBACK_MUTED_STYLE);
      });

      instance.once('load', () => {
        if (cancelled || !instance) return;
        ensureEavesLayers(instance);
        setMapReady(true);
        if (presetRef.current) {
          fitToPreset(presetRef.current, true);
        }
      });

      mapRef.current = instance;

      resizeObserver = new ResizeObserver(() => {
        instance?.resize();
      });
      resizeObserver.observe(containerRef.current);
    });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (instance) {
        instance.remove();
      }
      mapRef.current = null;
      setMapReady(false);
    };
  }, [ensureEavesLayers, fitToPreset]);

  useEffect(() => {
    if (!mapReady || !preset) return;
    fitToPreset(preset, false);
  }, [mapReady, preset, fitToPreset]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureEavesLayers(map);
    setGeoJsonSourceData(
      map,
      SOURCE_CANOPY,
      canopyGeoJson ?? EMPTY_FEATURE_COLLECTION
    );
  }, [mapReady, canopyGeoJson, ensureEavesLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureEavesLayers(map);
    setGeoJsonSourceData(
      map,
      SOURCE_SHADOWS,
      shadowsGeoJson ?? EMPTY_FEATURE_COLLECTION
    );
  }, [mapReady, shadowsGeoJson, ensureEavesLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    ensureEavesLayers(map);
    setGeoJsonSourceData(
      map,
      SOURCE_BUILDINGS,
      buildingsGeoJson ?? EMPTY_FEATURE_COLLECTION
    );
  }, [mapReady, buildingsGeoJson, ensureEavesLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    setLayerVisibility(map, LAYER_CANOPY_FILL, layerVisibility.canopy);
    setLayerVisibility(map, LAYER_CANOPY_OUTLINE, layerVisibility.canopy);
    setLayerVisibility(map, LAYER_SHADOWS_FILL, layerVisibility.shadows);
  }, [mapReady, layerVisibility]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        handleResetCamera();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResetCamera]);

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        aria-label="Interactive pedestrian shade map"
        className="h-full w-full"
      />

      <div className="pointer-events-none absolute right-3 top-24 z-10 flex flex-col items-end gap-2">
        <button
          type="button"
          onClick={handleResetCamera}
          disabled={!preset}
          title="Reset map camera (R)"
          aria-label="Reset map camera (R)"
          className="eaves-panel pointer-events-auto inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Reset</span>
          <kbd className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1 text-[10px]">
            R
          </kbd>
        </button>
      </div>

      {presetLoading && (
        <div
          role="status"
          aria-live="polite"
          className="eaves-panel pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
        >
          Loading district geometry...
        </div>
      )}

      {presetError && (
        <div
          role="alert"
          className="eaves-panel absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded border-[var(--color-hotspot)] px-3 py-2 text-xs font-medium text-[var(--color-hotspot)]"
        >
          {presetError}
        </div>
      )}
    </div>
  );
}
