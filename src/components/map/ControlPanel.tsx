'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Flame,
  Globe,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trees,
  X,
} from 'lucide-react';
import {
  LIVE_RADIUS_OPTIONS,
  searchPlaces,
  type GeocodePlace,
  type LiveRadiusMeters,
} from '@/lib/client/liveArea';
import {
  PRESET_LIST,
  type AreaSource,
  type PresetId,
} from '@/lib/client/presets';
import type {
  ActivePinTarget,
  LayerVisibility,
} from '@/components/map/EavesMap';

interface ControlPanelProps {
  selectedPresetId: PresetId;
  onSelectPreset: (presetId: PresetId) => void;
  activeAreaSource: AreaSource;
  activeAreaName: string | null;
  activeAreaRadiusMeters: number | null;
  liveRadiusMeters: LiveRadiusMeters;
  onLiveRadiusChange: (radius: LiveRadiusMeters) => void;
  mapCenter: { lat: number; lng: number } | null;
  liveAreaLoading: boolean;
  liveAreaError: string | null;
  onDismissLiveError: () => void;
  onSelectPlace: (place: GeocodePlace) => void;
  onLoadMapCenter: () => void;
  onLoadCoordinates: (params: {
    lat: number;
    lng: number;
    label: string;
  }) => void;
  origin: [number, number] | null;
  destination: [number, number] | null;
  activePinTarget: ActivePinTarget;
  onSelectPinTarget: (target: ActivePinTarget) => void;
  hasCustomEndpoints: boolean;
  onResetEndpoints: () => void;
  heatPenaltyWeight: number;
  onHeatPenaltyWeightChange: (weight: number) => void;
  layerVisibility: LayerVisibility;
  onToggleLayer: (layer: keyof LayerVisibility) => void;
}

const LAYER_OPTIONS: Array<{
  key: keyof LayerVisibility;
  label: string;
  swatchClass: string;
  Icon: typeof Layers;
}> = [
  {
    key: 'shadows',
    label: 'Building Shadows',
    swatchClass: 'bg-[#0F172A]',
    Icon: Layers,
  },
  {
    key: 'canopy',
    label: 'Tree Canopy',
    swatchClass: 'bg-[#10B981]',
    Icon: Trees,
  },
  {
    key: 'hotspots',
    label: 'Heat Hotspots',
    swatchClass: 'bg-[#DC2626]',
    Icon: Flame,
  },
];

function formatCoord(coord: [number, number] | null): string {
  if (!coord) return '--, --';
  return `${coord[1].toFixed(4)}, ${coord[0].toFixed(4)}`;
}

export function ControlPanel({
  selectedPresetId,
  onSelectPreset,
  activeAreaSource,
  activeAreaName,
  activeAreaRadiusMeters,
  liveRadiusMeters,
  onLiveRadiusChange,
  mapCenter,
  liveAreaLoading,
  liveAreaError,
  onDismissLiveError,
  onSelectPlace,
  onLoadMapCenter,
  onLoadCoordinates,
  origin,
  destination,
  activePinTarget,
  onSelectPinTarget,
  hasCustomEndpoints,
  onResetEndpoints,
  heatPenaltyWeight,
  onHeatPenaltyWeightChange,
  layerVisibility,
  onToggleLayer,
}: ControlPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodePlace[] | null>(
    null
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [geolocating, setGeolocating] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const displayedError = liveAreaError ?? localError;

  const handleSearchSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLocalError(null);
    onDismissLiveError();

    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setLocalError('Enter at least 2 characters to search a city or street.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchLoading(true);
    try {
      const results = await searchPlaces(trimmed, controller.signal);
      if (!controller.signal.aborted) {
        setSearchResults(results);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setSearchResults(null);
      setLocalError(
        err instanceof Error ? err.message : 'Failed to search places.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setSearchLoading(false);
      }
    }
  };

  const handleChoosePlace = (place: GeocodePlace) => {
    setLocalError(null);
    onDismissLiveError();
    setSearchQuery(place.shortName);
    setSearchResults(null);
    onSelectPlace(place);
  };

  const handleMyLocation = () => {
    setLocalError(null);
    onDismissLiveError();
    setSearchResults(null);

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocalError(
        'Browser geolocation is unavailable here. Search a place or pan the map instead.'
      );
      return;
    }

    setGeolocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeolocating(false);
        onLoadCoordinates({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'My Location',
        });
      },
      (geoErr) => {
        setGeolocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocalError(
            'Location permission denied. Search a place or pan the map and click Load This Area.'
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setLocalError(
            'Location request timed out. Try searching a place or loading the map center.'
          );
        } else {
          setLocalError(
            'Could not determine your location. Try searching a place instead.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 60_000,
      }
    );
  };

  return (
    <aside
      aria-label="Routing and map layer controls"
      className="eaves-panel pointer-events-auto flex max-h-[calc(100vh-116px)] w-[min(300px,calc(100vw-24px))] flex-col gap-3.5 overflow-y-auto rounded-md p-3.5"
    >
      {/* Explore Anywhere (Global Live OSM) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            <Globe aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Explore Anywhere</span>
          </div>
          {mapCenter && (
            <span
              title="Current map viewport center"
              className="font-telemetry text-[10px] text-[var(--text-secondary)]"
            >
              {mapCenter.lat.toFixed(3)}, {mapCenter.lng.toFixed(3)}
            </span>
          )}
        </div>

        <form
          onSubmit={handleSearchSubmit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setSearchResults(null);
            }
          }}
          className="relative flex flex-col gap-1.5"
        >
          <div className="flex items-center gap-1">
            <label htmlFor="place-search-input" className="sr-only">
              Search any city or street
            </label>
            <input
              id="place-search-input"
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                if (searchResults !== null) {
                  setSearchResults(null);
                }
              }}
              placeholder="Search city or landmark..."
              aria-label="Search city or landmark"
              className="h-7 min-w-0 flex-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={searchLoading || liveAreaLoading}
              aria-label="Search place"
              className="inline-flex h-7 shrink-0 items-center justify-center rounded border border-[var(--text-primary)] bg-[var(--text-primary)] px-2 text-xs font-medium text-[var(--bg-panel-solid)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {searchLoading ? (
                <Loader2
                  aria-hidden="true"
                  className="h-3.5 w-3.5 animate-spin"
                />
              ) : (
                <Search aria-hidden="true" className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {searchResults !== null && (
            <div
              role="listbox"
              aria-label="Place search results"
              className="max-h-40 overflow-y-auto rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] shadow-sm"
            >
              {searchResults.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                  No matching places found.
                </div>
              ) : (
                searchResults.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => handleChoosePlace(place)}
                    className="flex w-full flex-col items-start border-b border-[var(--border-crisp)] px-2.5 py-1.5 text-left transition-colors last:border-b-0 hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="w-full truncate text-xs font-semibold text-[var(--text-primary)]">
                      {place.shortName}
                    </span>
                    <span className="w-full truncate text-[10px] text-[var(--text-secondary)]">
                      {place.displayName}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </form>

        {/* Radius Selector */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            Fetch radius
          </span>
          <div
            role="group"
            aria-label="Live OSM fetch radius"
            className="inline-flex rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] p-0.5"
          >
            {LIVE_RADIUS_OPTIONS.map((radius) => {
              const selected = liveRadiusMeters === radius;
              return (
                <button
                  key={radius}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onLiveRadiusChange(radius)}
                  className={`font-telemetry rounded-xs px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    selected
                      ? 'bg-[var(--text-primary)] text-[var(--bg-panel-solid)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {radius}m
                </button>
              );
            })}
          </div>
        </div>

        {/* Map Center & Geolocation Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={liveAreaLoading}
            onClick={() => {
              setLocalError(null);
              onDismissLiveError();
              setSearchResults(null);
              onLoadMapCenter();
            }}
            className="inline-flex h-7 items-center justify-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Crosshair aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate">Load This Area</span>
          </button>

          <button
            type="button"
            disabled={geolocating || liveAreaLoading}
            onClick={handleMyLocation}
            className="inline-flex h-7 items-center justify-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {geolocating ? (
              <Loader2
                aria-hidden="true"
                className="h-3 w-3 shrink-0 animate-spin"
              />
            ) : (
              <LocateFixed aria-hidden="true" className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">
              {geolocating ? 'Locating...' : 'My Location'}
            </span>
          </button>
        </div>

        {activeAreaSource === 'live' && activeAreaName && (
          <div
            role="status"
            className="flex items-center gap-1.5 rounded border border-[#059669]/50 bg-[var(--color-shade-soft)]/60 px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[#059669]"
            />
            <span className="min-w-0 truncate">
              Live OSM · {activeAreaName} ·{' '}
              <span className="font-telemetry">
                {activeAreaRadiusMeters ?? liveRadiusMeters}m
              </span>
            </span>
          </div>
        )}

        {liveAreaLoading && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)]"
          >
            <Loader2
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--color-shade-route)]"
            />
            <span>Fetching live OSM buildings &amp; paths...</span>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded border border-[#B91C1C] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#7F1D1D]"
          >
            <span className="inline-flex items-start gap-1.5">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
              />
              <span>{displayedError}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                onDismissLiveError();
              }}
              aria-label="Dismiss error"
              className="shrink-0 rounded p-0.5 hover:bg-[#FEE2E2]"
            >
              <X aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      <hr className="border-[var(--border-crisp)]" />

      {/* 1-Click Area Presets */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Area Presets</span>
        </div>
        <div
          className="grid grid-cols-1 gap-1.5"
          role="group"
          aria-label="Area presets"
        >
          {PRESET_LIST.map((preset) => {
            const isSelected =
              activeAreaSource === 'preset' && selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectPreset(preset.id)}
                className={`flex items-center justify-between rounded border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-panel-solid)]'
                    : 'border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span>{preset.name}</span>
                <span
                  className={`font-telemetry text-[11px] ${
                    isSelected
                      ? 'text-[var(--bg-subtle)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {preset.city}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <hr className="border-[var(--border-crisp)]" />

      {/* Route Points A & B */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
            Route Points
          </span>
          {hasCustomEndpoints && (
            <button
              type="button"
              onClick={onResetEndpoints}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <RotateCcw aria-hidden="true" className="h-3 w-3" />
              <span>Default A/B</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            aria-pressed={activePinTarget === 'origin'}
            onClick={() => onSelectPinTarget('origin')}
            className={`flex flex-col items-start rounded border px-2 py-1.5 text-left transition-colors ${
              activePinTarget === 'origin'
                ? 'border-[#059669] bg-[var(--color-shade-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <span className="text-[11px] font-semibold">Set A · Origin</span>
            <span className="font-telemetry mt-0.5 text-[10px] text-[var(--text-secondary)]">
              {formatCoord(origin)}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={activePinTarget === 'destination'}
            onClick={() => onSelectPinTarget('destination')}
            className={`flex flex-col items-start rounded border px-2 py-1.5 text-left transition-colors ${
              activePinTarget === 'destination'
                ? 'border-[var(--text-primary)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <span className="text-[11px] font-semibold">Set B · Dest</span>
            <span className="font-telemetry mt-0.5 text-[10px] text-[var(--text-secondary)]">
              {formatCoord(destination)}
            </span>
          </button>
        </div>
      </div>

      <hr className="border-[var(--border-crisp)]" />

      {/* Heat Avoidance Weight */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <label
            htmlFor="heat-avoidance-weight"
            className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-[var(--text-primary)]"
          >
            <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Heat Weight</span>
          </label>
          <span className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
            {heatPenaltyWeight.toFixed(2)}x
          </span>
        </div>

        <input
          id="heat-avoidance-weight"
          type="range"
          min={0}
          max={5}
          step={0.25}
          value={heatPenaltyWeight}
          aria-valuetext={`${heatPenaltyWeight.toFixed(2)} times sun exposure penalty`}
          onChange={(event) =>
            onHeatPenaltyWeightChange(Number(event.target.value))
          }
          className="h-1.5 w-full cursor-pointer accent-[var(--color-shade-route)]"
        />

        <div className="mt-1 flex justify-between text-[11px] font-medium text-[var(--text-secondary)]">
          <span>Balanced (0x)</span>
          <span>Max Shade (5x)</span>
        </div>
      </div>

      <hr className="border-[var(--border-crisp)]" />

      {/* Map Layer Toggles */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
          <Layers aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Map Layers</span>
        </div>

        <div className="flex flex-col gap-1.5">
          {LAYER_OPTIONS.map(({ key, label, swatchClass, Icon }) => {
            const checked = layerVisibility[key];
            return (
              <button
                key={key}
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onToggleLayer(key)}
                className="flex items-center justify-between rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
              >
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-xs ${swatchClass}`}
                  />
                  <Icon
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[var(--text-secondary)]"
                  />
                  <span>{label}</span>
                </span>
                <span
                  className={`font-telemetry rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    checked
                      ? 'bg-[var(--text-primary)] text-[var(--bg-panel-solid)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {checked ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-crisp)] pt-2 text-[11px] font-medium text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block w-4 border-t-2 border-dashed border-[#EA580C]"
            />
            <span>Fastest</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-1 w-4 rounded bg-[#059669]"
            />
            <span>Shadiest</span>
          </span>
        </div>
      </div>
    </aside>
  );
}
