'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import type { PresetSnapshot } from '@/lib/client/presets';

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

export interface EavesMapProps {
  preset: PresetSnapshot | null;
  presetLoading: boolean;
  presetError: string | null;
}

export function EavesMap({
  preset,
  presetLoading,
  presetError,
}: EavesMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const presetRef = useRef<PresetSnapshot | null>(preset);
  const fallbackAppliedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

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

      instance.on('error', () => {
        if (!instance || fallbackAppliedRef.current || instance.isStyleLoaded()) {
          return;
        }
        fallbackAppliedRef.current = true;
        instance.setStyle(FALLBACK_MUTED_STYLE);
      });

      instance.once('load', () => {
        if (cancelled) return;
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
  }, [fitToPreset]);

  useEffect(() => {
    if (!mapReady || !preset) return;
    fitToPreset(preset, false);
  }, [mapReady, preset, fitToPreset]);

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
