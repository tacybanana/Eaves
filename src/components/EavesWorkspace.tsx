'use client';

import dynamic from 'next/dynamic';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { DEFAULT_HEAT_PENALTY_WEIGHT } from '@/lib/routing/astarRouter';
import type { WeatherContext } from '@/types/eaves';
import {
  DEFAULT_PRESET_ID,
  getPresetMeta,
  loadPresetSnapshot,
  type PresetId,
  type PresetSnapshot,
} from '@/lib/client/presets';
import {
  DEFAULT_SOLAR_MINUTES,
  getTodayInTimeZone,
  MAX_SOLAR_MINUTES,
  MIN_SOLAR_MINUTES,
  zonedDateTimeToUtc,
} from '@/lib/client/solarTime';
import {
  buildingsToFeatureCollection,
  buildPresetGraph,
  canopyToFeatureCollection,
  computeShadeAndRoutes,
  snapCoordinateToGraph,
} from '@/lib/client/shadeEngine';
import { useRafScheduledValue } from '@/hooks/useRafScheduledValue';
import { TopNav, type WorkspaceTab } from '@/components/layout/TopNav';
import type { ActivePinTarget } from '@/components/map/EavesMap';
import { TimeSliderDock } from '@/components/map/TimeSliderDock';
import { BenchmarkView } from '@/components/benchmark/BenchmarkView';
import { ArchitectureView } from '@/components/architecture/ArchitectureView';

const EavesMap = dynamic(
  () => import('@/components/map/EavesMap').then((mod) => mod.EavesMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)]">
        Initializing map canvas...
      </div>
    ),
  }
);

interface WeatherState {
  forPresetId: PresetId | null;
  data: WeatherContext | null;
}

interface PresetState {
  forPresetId: PresetId | null;
  snapshot: PresetSnapshot | null;
  error: string | null;
}

interface RouteEndpoints {
  forPresetId: PresetId;
  origin: [number, number];
  destination: [number, number];
}

export function EavesWorkspace() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [selectedPresetId, setSelectedPresetId] =
    useState<PresetId>(DEFAULT_PRESET_ID);
  const [minutesFromMidnight, setMinutesFromMidnight] = useState<number>(
    DEFAULT_SOLAR_MINUTES
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [heatPenaltyWeight] = useState<number>(DEFAULT_HEAT_PENALTY_WEIGHT);
  const [activePinTarget, setActivePinTarget] =
    useState<ActivePinTarget>('origin');
  const [customEndpoints, setCustomEndpoints] =
    useState<RouteEndpoints | null>(null);

  const [weatherState, setWeatherState] = useState<WeatherState>({
    forPresetId: null,
    data: null,
  });
  const [presetState, setPresetState] = useState<PresetState>({
    forPresetId: null,
    snapshot: null,
    error: null,
  });

  const committedMinutes = useRafScheduledValue(minutesFromMidnight);

  const presetMeta = getPresetMeta(selectedPresetId);
  const weatherLoading = weatherState.forPresetId !== selectedPresetId;
  const presetLoading = presetState.forPresetId !== selectedPresetId;

  useEffect(() => {
    startTransition(() => {
      setSelectedDate(getTodayInTimeZone(presetMeta.timeZone));
    });
  }, [presetMeta.timeZone]);

  useEffect(() => {
    if (!isPlaying) return;
    const intervalId = window.setInterval(() => {
      setMinutesFromMidnight((prev) =>
        prev + 10 > MAX_SOLAR_MINUTES ? MIN_SOLAR_MINUTES : prev + 10
      );
    }, 120);
    return () => window.clearInterval(intervalId);
  }, [isPlaying]);

  useEffect(() => {
    const controller = new AbortController();

    loadPresetSnapshot(selectedPresetId, controller.signal)
      .then((snapshot) => {
        setPresetState({
          forPresetId: selectedPresetId,
          snapshot,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Failed to load preset data.';
        setPresetState({
          forPresetId: selectedPresetId,
          snapshot: null,
          error: message,
        });
      });

    return () => controller.abort();
  }, [selectedPresetId]);

  useEffect(() => {
    const controller = new AbortController();

    const params = new URLSearchParams({
      lat: String(presetMeta.center.lat),
      lng: String(presetMeta.center.lng),
    });

    fetch(`/api/weather?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Weather HTTP ${res.status}`);
        }
        return (await res.json()) as WeatherContext;
      })
      .then((data) => {
        setWeatherState({ forPresetId: selectedPresetId, data });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setWeatherState({ forPresetId: selectedPresetId, data: null });
      });

    return () => controller.abort();
  }, [presetMeta.center.lat, presetMeta.center.lng, selectedPresetId]);

  const activePreset = presetState.snapshot;

  const pedestrianGraph = useMemo(
    () => (activePreset ? buildPresetGraph(activePreset) : null),
    [activePreset]
  );

  const buildingsGeoJson = useMemo(
    () =>
      activePreset ? buildingsToFeatureCollection(activePreset.buildings) : null,
    [activePreset]
  );

  const canopyGeoJson = useMemo(
    () => (activePreset ? canopyToFeatureCollection(activePreset.canopy) : null),
    [activePreset]
  );

  const origin = useMemo<[number, number] | null>(() => {
    if (!activePreset) return null;
    if (customEndpoints && customEndpoints.forPresetId === activePreset.id) {
      return customEndpoints.origin;
    }
    return activePreset.defaultRoute.origin;
  }, [activePreset, customEndpoints]);

  const destination = useMemo<[number, number] | null>(() => {
    if (!activePreset) return null;
    if (customEndpoints && customEndpoints.forPresetId === activePreset.id) {
      return customEndpoints.destination;
    }
    return activePreset.defaultRoute.destination;
  }, [activePreset, customEndpoints]);

  const handleMapClickCoordinate = useCallback(
    (coord: [number, number]) => {
      if (!activePreset || !pedestrianGraph || !origin || !destination) return;
      const snapped = snapCoordinateToGraph(pedestrianGraph, coord);
      if (!snapped) return;

      const nextOrigin = activePinTarget === 'origin' ? snapped : origin;
      const nextDestination =
        activePinTarget === 'destination' ? snapped : destination;

      setCustomEndpoints({
        forPresetId: activePreset.id,
        origin: nextOrigin,
        destination: nextDestination,
      });
      setActivePinTarget((prev) =>
        prev === 'origin' ? 'destination' : 'origin'
      );
    },
    [activePreset, pedestrianGraph, origin, destination, activePinTarget]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const shadeFrame = useMemo(() => {
    if (
      !activePreset ||
      !pedestrianGraph ||
      !selectedDate ||
      !origin ||
      !destination
    ) {
      return null;
    }
    const instant = zonedDateTimeToUtc(
      selectedDate,
      committedMinutes,
      activePreset.timeZone,
      activePreset.timezoneOffsetMinutes
    );
    return computeShadeAndRoutes({
      preset: activePreset,
      graph: pedestrianGraph,
      instant,
      origin,
      destination,
      heatPenaltyWeight,
    });
  }, [
    activePreset,
    pedestrianGraph,
    selectedDate,
    committedMinutes,
    origin,
    destination,
    heatPenaltyWeight,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        selectedPresetId={selectedPresetId}
        onSelectPreset={setSelectedPresetId}
        weather={weatherState.data}
        weatherLoading={weatherLoading}
      />

      {activeTab === 'map' && (
        <main
          aria-label="Map workspace"
          className="relative flex-1 w-full overflow-hidden bg-[var(--bg-canvas)]"
        >
          <EavesMap
            preset={activePreset}
            presetLoading={presetLoading}
            presetError={presetState.error}
            canopyGeoJson={canopyGeoJson}
            shadowsGeoJson={shadeFrame?.shadows ?? null}
            buildingsGeoJson={buildingsGeoJson}
            fastestGeoJson={shadeFrame?.fastestGeoJson ?? null}
            shadiestGeoJson={shadeFrame?.shadiestGeoJson ?? null}
            hotspotsGeoJson={shadeFrame?.hotspotsGeoJson ?? null}
            origin={origin}
            destination={destination}
            activePinTarget={activePinTarget}
            onMapClickCoordinate={handleMapClickCoordinate}
          />

          <TimeSliderDock
            minutesFromMidnight={minutesFromMidnight}
            onMinutesChange={setMinutesFromMidnight}
            selectedDate={selectedDate ?? ''}
            onDateChange={setSelectedDate}
            timeZone={presetMeta.timeZone}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            solar={shadeFrame?.solar ?? null}
          />
        </main>
      )}

      {activeTab === 'benchmark' && <BenchmarkView />}
      {activeTab === 'architecture' && <ArchitectureView />}
    </div>
  );
}
