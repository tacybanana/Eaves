'use client';

import dynamic from 'next/dynamic';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BarChart3, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_HEAT_PENALTY_WEIGHT } from '@/lib/routing/astarRouter';
import { haversineMeters } from '@/lib/routing/graphBuilder';
import type { UrbanInterventionPlan, WeatherContext } from '@/types/eaves';
import {
  DEFAULT_LIVE_RADIUS_METERS,
  fetchLiveOsmArea,
  type GeocodePlace,
  type LiveRadiusMeters,
} from '@/lib/client/liveArea';
import {
  DEFAULT_PRESET_ID,
  getPresetMeta,
  loadPresetSnapshot,
  toActiveAreaSnapshot,
  type ActiveAreaSnapshot,
  type AreaSource,
  type PresetId,
  type PresetSnapshot,
} from '@/lib/client/presets';
import {
  clampSolarMinutes,
  DEFAULT_SOLAR_MINUTES,
  formatClockMinutes,
  formatGmtOffsetLabel,
  getLiveLocalClock,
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
import type {
  ActivePinTarget,
  LayerVisibility,
} from '@/components/map/EavesMap';
import { ControlPanel } from '@/components/map/ControlPanel';
import {
  ComparisonPanel,
  type AdvisorState,
} from '@/components/map/ComparisonPanel';
import { TimeSliderDock } from '@/components/map/TimeSliderDock';
import type { BenchmarkScenario } from '@/data/benchmarkData';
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
  forAreaKey: string | null;
  data: WeatherContext | null;
}

interface PresetState {
  forPresetId: PresetId | null;
  snapshot: PresetSnapshot | null;
  error: string | null;
}

interface RouteEndpoints {
  forAreaId: string;
  origin: [number, number];
  destination: [number, number];
}

const INITIAL_ADVISOR_STATE: AdvisorState = {
  loading: false,
  error: null,
  isUnavailable503: false,
  plan: null,
};

const MAX_MAP_SNAP_DISTANCE_METERS = 150;

export function EavesWorkspace() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [activeSource, setActiveSource] = useState<AreaSource>('preset');
  const [selectedPresetId, setSelectedPresetId] =
    useState<PresetId>(DEFAULT_PRESET_ID);
  const [liveArea, setLiveArea] = useState<ActiveAreaSnapshot | null>(null);
  const [liveRadiusMeters, setLiveRadiusMeters] = useState<LiveRadiusMeters>(
    DEFAULT_LIVE_RADIUS_METERS
  );
  const [liveAreaLoading, setLiveAreaLoading] = useState<boolean>(false);
  const [liveAreaError, setLiveAreaError] = useState<string | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [minutesFromMidnight, setMinutesFromMidnight] = useState<number>(
    DEFAULT_SOLAR_MINUTES
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [heatPenaltyWeight, setHeatPenaltyWeight] = useState<number>(
    DEFAULT_HEAT_PENALTY_WEIGHT
  );
  const [layerVisibility, setLayerVisibility] = useState<LayerVisibility>({
    shadows: true,
    canopy: true,
    hotspots: true,
  });
  const [mobilePanel, setMobilePanel] = useState<'none' | 'controls' | 'compare'>(
    'none'
  );
  const [activePinTarget, setActivePinTarget] =
    useState<ActivePinTarget>('origin');
  const [customEndpoints, setCustomEndpoints] =
    useState<RouteEndpoints | null>(null);
  const [advisorState, setAdvisorState] =
    useState<AdvisorState>(INITIAL_ADVISOR_STATE);
  const [nowSyncNotice, setNowSyncNotice] = useState<string | null>(null);

  const [weatherState, setWeatherState] = useState<WeatherState>({
    forAreaKey: null,
    data: null,
  });
  const [presetState, setPresetState] = useState<PresetState>({
    forPresetId: null,
    snapshot: null,
    error: null,
  });
  const liveFetchAbortRef = useRef<AbortController | null>(null);

  const committedMinutes = useRafScheduledValue(minutesFromMidnight);

  const presetMeta = getPresetMeta(selectedPresetId);

  const activeArea = useMemo<ActiveAreaSnapshot | null>(() => {
    if (activeSource === 'live' && liveArea) {
      return liveArea;
    }
    if (presetState.snapshot) {
      return toActiveAreaSnapshot(presetState.snapshot);
    }
    return null;
  }, [activeSource, liveArea, presetState.snapshot]);

  const weatherTarget = useMemo(() => {
    if (activeSource === 'live' && liveArea) {
      return {
        key: liveArea.id,
        lat: liveArea.center.lat,
        lng: liveArea.center.lng,
      };
    }
    return {
      key: `preset:${selectedPresetId}`,
      lat: presetMeta.center.lat,
      lng: presetMeta.center.lng,
    };
  }, [
    activeSource,
    liveArea,
    selectedPresetId,
    presetMeta.center.lat,
    presetMeta.center.lng,
  ]);

  const weatherLoading = weatherState.forAreaKey !== weatherTarget.key;
  const presetLoading =
    activeSource === 'preset' && presetState.forPresetId !== selectedPresetId;
  const currentWeather =
    weatherState.forAreaKey === weatherTarget.key ? weatherState.data : null;

  const effectiveCenterLng = activeArea?.center.lng ?? presetMeta.center.lng;
  const effectiveTimeZone =
    currentWeather?.timeZone ??
    activeArea?.timeZone ??
    (activeSource === 'preset' ? presetMeta.timeZone : null);
  const effectiveTimeZoneAbbr = currentWeather?.timeZoneAbbreviation ?? null;
  const effectiveUtcOffsetSeconds =
    currentWeather?.utcOffsetSeconds ??
    (activeArea
      ? activeArea.timezoneOffsetMinutes * 60
      : presetMeta.timezoneOffsetMinutes * 60);
  const effectiveOffsetMinutes = Math.round(effectiveUtcOffsetSeconds / 60);
  const sliderTimeZoneLabel =
    effectiveTimeZone ?? formatGmtOffsetLabel(effectiveUtcOffsetSeconds);

  useEffect(() => {
    return () => {
      liveFetchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    startTransition(() => {
      setSelectedDate((prev) => prev || getTodayInTimeZone(presetMeta.timeZone));
    });
  }, [presetMeta.timeZone]);

  useEffect(() => {
    startTransition(() => {
      setAdvisorState((prev) =>
        prev === INITIAL_ADVISOR_STATE ? prev : INITIAL_ADVISOR_STATE
      );
    });
  }, [committedMinutes, selectedDate, heatPenaltyWeight]);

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
      lat: String(weatherTarget.lat),
      lng: String(weatherTarget.lng),
    });

    fetch(`/api/weather?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`Weather HTTP ${res.status}`);
        }
        return (await res.json()) as WeatherContext;
      })
      .then((data) => {
        setWeatherState({ forAreaKey: weatherTarget.key, data });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setWeatherState({ forAreaKey: weatherTarget.key, data: null });
      });

    return () => controller.abort();
  }, [weatherTarget.key, weatherTarget.lat, weatherTarget.lng]);

  const pedestrianGraph = useMemo(
    () => (activeArea ? buildPresetGraph(activeArea) : null),
    [activeArea]
  );

  const buildingsGeoJson = useMemo(
    () =>
      activeArea ? buildingsToFeatureCollection(activeArea.buildings) : null,
    [activeArea]
  );

  const canopyGeoJson = useMemo(
    () => (activeArea ? canopyToFeatureCollection(activeArea.canopy) : null),
    [activeArea]
  );

  const hasCustomEndpoints =
    customEndpoints !== null &&
    activeArea !== null &&
    customEndpoints.forAreaId === activeArea.id;

  const origin = useMemo<[number, number] | null>(() => {
    if (!activeArea) return null;
    if (customEndpoints && customEndpoints.forAreaId === activeArea.id) {
      return customEndpoints.origin;
    }
    return activeArea.defaultRoute?.origin ?? null;
  }, [activeArea, customEndpoints]);

  const destination = useMemo<[number, number] | null>(() => {
    if (!activeArea) return null;
    if (customEndpoints && customEndpoints.forAreaId === activeArea.id) {
      return customEndpoints.destination;
    }
    return activeArea.defaultRoute?.destination ?? null;
  }, [activeArea, customEndpoints]);

  const handleLoadLiveCoordinates = useCallback(
    async ({
      lat,
      lng,
      label,
    }: {
      lat: number;
      lng: number;
      label: string;
    }) => {
      liveFetchAbortRef.current?.abort();
      const controller = new AbortController();
      liveFetchAbortRef.current = controller;

      setLiveAreaLoading(true);
      setLiveAreaError(null);

      try {
        const snapshot = await fetchLiveOsmArea({
          lat,
          lng,
          radiusMeters: liveRadiusMeters,
          label,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setIsPlaying(false);
        setNowSyncNotice(null);
        setLiveArea(snapshot);
        setActiveSource('live');
        setCustomEndpoints(null);
        setAdvisorState(INITIAL_ADVISOR_STATE);
        setMapCenter(snapshot.center);
        setLiveAreaLoading(false);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setLiveAreaError(
          err instanceof Error ? err.message : 'Failed to load live OSM area.'
        );
        setLiveAreaLoading(false);
      }
    },
    [liveRadiusMeters]
  );

  const handleSelectPlace = useCallback(
    (place: GeocodePlace) => {
      void handleLoadLiveCoordinates({
        lat: place.lat,
        lng: place.lng,
        label: place.shortName,
      });
    },
    [handleLoadLiveCoordinates]
  );

  const handleLoadMapCenter = useCallback(() => {
    const target = mapCenter ?? activeArea?.center ?? presetMeta.center;
    void handleLoadLiveCoordinates({
      lat: target.lat,
      lng: target.lng,
      label: `Area ${target.lat.toFixed(4)}, ${target.lng.toFixed(4)}`,
    });
  }, [
    mapCenter,
    activeArea,
    presetMeta.center,
    handleLoadLiveCoordinates,
  ]);

  const handleSelectPreset = useCallback((nextId: PresetId) => {
    liveFetchAbortRef.current?.abort();
    setLiveAreaLoading(false);
    setLiveAreaError(null);
    setActiveSource('preset');
    setSelectedPresetId(nextId);
    setNowSyncNotice(null);
    setAdvisorState(INITIAL_ADVISOR_STATE);
  }, []);

  const handleMapClickCoordinate = useCallback(
    (coord: [number, number]) => {
      if (!activeArea || !pedestrianGraph || !origin || !destination) return;
      const snapped = snapCoordinateToGraph(pedestrianGraph, coord);
      if (
        !snapped ||
        haversineMeters(coord, snapped) > MAX_MAP_SNAP_DISTANCE_METERS
      ) {
        return;
      }

      const nextOrigin = activePinTarget === 'origin' ? snapped : origin;
      const nextDestination =
        activePinTarget === 'destination' ? snapped : destination;

      setCustomEndpoints({
        forAreaId: activeArea.id,
        origin: nextOrigin,
        destination: nextDestination,
      });
      setAdvisorState(INITIAL_ADVISOR_STATE);
      setActivePinTarget((prev) =>
        prev === 'origin' ? 'destination' : 'origin'
      );
    },
    [activeArea, pedestrianGraph, origin, destination, activePinTarget]
  );

  const handleResetEndpoints = useCallback(() => {
    setCustomEndpoints(null);
    setAdvisorState(INITIAL_ADVISOR_STATE);
  }, []);

  const handleToggleLayer = useCallback((layer: keyof LayerVisibility) => {
    setLayerVisibility((prev) => ({
      ...prev,
      [layer]: !prev[layer],
    }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    setNowSyncNotice(null);
    setIsPlaying((prev) => !prev);
  }, []);

  const handleMinutesChange = useCallback((minutes: number) => {
    setNowSyncNotice(null);
    setMinutesFromMidnight(minutes);
  }, []);

  const handleDateChange = useCallback((dateStr: string) => {
    setNowSyncNotice(null);
    setSelectedDate(dateStr);
  }, []);

  const handleSyncNow = useCallback(() => {
    setIsPlaying(false);
    const clock = getLiveLocalClock(
      new Date(),
      effectiveTimeZone,
      effectiveUtcOffsetSeconds,
      effectiveCenterLng
    );
    const clamped = clampSolarMinutes(clock.minutesOfDay);
    setSelectedDate(clock.dateIso);
    setMinutesFromMidnight(clamped);
    if (!clock.isWithinSolarWindow) {
      setNowSyncNotice(
        `Local time ${clock.shortTimeText} (night) · clamped to ${formatClockMinutes(clamped)}`
      );
    } else {
      setNowSyncNotice(null);
    }
  }, [effectiveTimeZone, effectiveUtcOffsetSeconds, effectiveCenterLng]);

  const handleLoadScenario = useCallback((scenario: BenchmarkScenario) => {
    liveFetchAbortRef.current?.abort();
    setIsPlaying(false);
    setLiveAreaLoading(false);
    setLiveAreaError(null);
    setActiveSource('preset');
    setSelectedPresetId(scenario.presetId);
    setSelectedDate(scenario.dateIso);
    setMinutesFromMidnight(scenario.minutesOfDay);
    setHeatPenaltyWeight(scenario.heatPenaltyWeight);
    setCustomEndpoints(null);
    setNowSyncNotice(null);
    setAdvisorState(INITIAL_ADVISOR_STATE);
    setMobilePanel('none');
    setActiveTab('map');
  }, []);

  const shadeFrame = useMemo(() => {
    if (
      !activeArea ||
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
      effectiveTimeZone,
      effectiveOffsetMinutes
    );
    return computeShadeAndRoutes({
      preset: activeArea,
      graph: pedestrianGraph,
      instant,
      origin,
      destination,
      heatPenaltyWeight,
    });
  }, [
    activeArea,
    pedestrianGraph,
    selectedDate,
    committedMinutes,
    effectiveTimeZone,
    effectiveOffsetMinutes,
    origin,
    destination,
    heatPenaltyWeight,
  ]);

  const handleGeneratePlan = useCallback(async () => {
    if (!shadeFrame || shadeFrame.comparison.hotspots.length === 0) return;

    const weatherPayload: WeatherContext = weatherState.data ?? {
      temperatureC: 30,
      apparentTempC: 34,
      uvIndex: 7,
      cloudCoverPct: 35,
      timestampIso: new Date().toISOString(),
      isFallback: true,
    };

    setAdvisorState({
      loading: true,
      error: null,
      isUnavailable503: false,
      plan: null,
    });

    try {
      const response = await fetch('/api/analyze-corridor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotspots: shadeFrame.comparison.hotspots,
          weather: weatherPayload,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | UrbanInterventionPlan
        | { error?: string }
        | null;

      if (!response.ok) {
        const message =
          body && 'error' in body && typeof body.error === 'string'
            ? body.error
            : `Advisor returned HTTP ${response.status}.`;
        setAdvisorState({
          loading: false,
          error: message,
          isUnavailable503: response.status === 503,
          plan: null,
        });
        return;
      }

      setAdvisorState({
        loading: false,
        error: null,
        isUnavailable503: false,
        plan: body as UrbanInterventionPlan,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Network error calling advisor.';
      setAdvisorState({
        loading: false,
        error: message,
        isUnavailable503: false,
        plan: null,
      });
    }
  }, [shadeFrame, weatherState.data]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        activeAreaSource={activeSource}
        activeAreaName={activeArea?.name}
        timeZone={effectiveTimeZone}
        timeZoneAbbreviation={effectiveTimeZoneAbbr}
        utcOffsetSeconds={effectiveUtcOffsetSeconds}
        centerLng={effectiveCenterLng}
        weather={currentWeather}
        weatherLoading={weatherLoading}
      />

      {activeTab === 'map' && (
        <main
          aria-label="Map workspace"
          className="relative flex-1 w-full overflow-hidden bg-[var(--bg-canvas)]"
        >
          <EavesMap
            preset={activeArea}
            presetLoading={presetLoading || liveAreaLoading}
            presetError={activeSource === 'preset' ? presetState.error : null}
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
            onMapCenterChange={setMapCenter}
            layerVisibility={layerVisibility}
          />

          {/* Left Control Panel (desktop always visible, mobile drawer toggle) */}
          <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col items-start gap-2">
            <button
              type="button"
              onClick={() =>
                setMobilePanel((prev) =>
                  prev === 'controls' ? 'none' : 'controls'
                )
              }
              aria-expanded={mobilePanel === 'controls'}
              className="eaves-panel pointer-events-auto inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:hidden"
            >
              <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Controls</span>
            </button>

            <div
              className={
                mobilePanel === 'controls' ? 'block' : 'hidden lg:block'
              }
            >
              <ControlPanel
                selectedPresetId={selectedPresetId}
                onSelectPreset={handleSelectPreset}
                activeAreaSource={activeSource}
                activeAreaName={activeArea?.name ?? null}
                activeAreaRadiusMeters={activeArea?.radiusMeters ?? null}
                liveRadiusMeters={liveRadiusMeters}
                onLiveRadiusChange={setLiveRadiusMeters}
                mapCenter={mapCenter ?? activeArea?.center ?? presetMeta.center}
                liveAreaLoading={liveAreaLoading}
                liveAreaError={liveAreaError}
                onDismissLiveError={() => setLiveAreaError(null)}
                onSelectPlace={handleSelectPlace}
                onLoadMapCenter={handleLoadMapCenter}
                onLoadCoordinates={(coords) => {
                  void handleLoadLiveCoordinates(coords);
                }}
                origin={origin}
                destination={destination}
                activePinTarget={activePinTarget}
                onSelectPinTarget={setActivePinTarget}
                hasCustomEndpoints={hasCustomEndpoints}
                onResetEndpoints={handleResetEndpoints}
                heatPenaltyWeight={heatPenaltyWeight}
                onHeatPenaltyWeightChange={setHeatPenaltyWeight}
                layerVisibility={layerVisibility}
                onToggleLayer={handleToggleLayer}
              />
            </div>
          </div>

          {/* Right Comparison & Advisor Panel */}
          <div className="pointer-events-none absolute right-3 top-3 z-20 flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() =>
                setMobilePanel((prev) =>
                  prev === 'compare' ? 'none' : 'compare'
                )
              }
              aria-expanded={mobilePanel === 'compare'}
              className="eaves-panel pointer-events-auto inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:hidden"
            >
              <BarChart3 aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Compare</span>
            </button>

            <div
              className={
                mobilePanel === 'compare' ? 'block' : 'hidden lg:block'
              }
            >
              <ComparisonPanel
                comparison={shadeFrame?.comparison ?? null}
                totalComputeMs={shadeFrame?.timings.totalMs ?? null}
                advisor={advisorState}
                onGeneratePlan={handleGeneratePlan}
              />
            </div>
          </div>

          <TimeSliderDock
            minutesFromMidnight={minutesFromMidnight}
            onMinutesChange={handleMinutesChange}
            selectedDate={selectedDate ?? ''}
            onDateChange={handleDateChange}
            timeZone={sliderTimeZoneLabel}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            onSyncNow={handleSyncNow}
            nowSyncNotice={nowSyncNotice}
            solar={shadeFrame?.solar ?? null}
          />
        </main>
      )}

      {activeTab === 'benchmark' && (
        <BenchmarkView onLoadScenario={handleLoadScenario} />
      )}
      {activeTab === 'architecture' && <ArchitectureView />}
    </div>
  );
}
