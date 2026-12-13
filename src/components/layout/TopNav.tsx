'use client';

import { useSyncExternalStore } from 'react';
import {
  BarChart3,
  Clock,
  ExternalLink,
  Layers,
  Map as MapIcon,
  Sun,
  Thermometer,
} from 'lucide-react';
import type { WeatherContext } from '@/types/eaves';
import {
  PRESET_LIST,
  type AreaSource,
  type PresetId,
} from '@/lib/client/presets';
import { getLiveLocalClock } from '@/lib/client/solarTime';

export type WorkspaceTab = 'map' | 'benchmark' | 'architecture';

interface TopNavProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  selectedPresetId: PresetId;
  onSelectPreset: (presetId: PresetId) => void;
  activeAreaSource?: AreaSource;
  activeAreaName?: string;
  timeZone: string | null;
  timeZoneAbbreviation?: string | null;
  utcOffsetSeconds: number | null;
  centerLng: number;
  weather: WeatherContext | null;
  weatherLoading?: boolean;
}

const clockListeners = new Set<() => void>();
let clockIntervalId: number | null = null;
let currentEpochSec = Math.floor(Date.now() / 1000);

function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (clockIntervalId === null && typeof window !== 'undefined') {
    currentEpochSec = Math.floor(Date.now() / 1000);
    clockIntervalId = window.setInterval(() => {
      currentEpochSec = Math.floor(Date.now() / 1000);
      clockListeners.forEach((cb) => cb());
    }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockIntervalId !== null) {
      window.clearInterval(clockIntervalId);
      clockIntervalId = null;
    }
  };
}

function getClockSnapshot(): number {
  return currentEpochSec;
}

function getClockServerSnapshot(): null {
  return null;
}

const TABS: Array<{
  id: WorkspaceTab;
  label: string;
  Icon: typeof MapIcon;
}> = [
  { id: 'map', label: 'Map Workspace', Icon: MapIcon },
  { id: 'benchmark', label: 'Benchmark & Validation', Icon: BarChart3 },
  { id: 'architecture', label: 'Architecture', Icon: Layers },
];

export function TopNav({
  activeTab,
  onTabChange,
  selectedPresetId,
  onSelectPreset,
  activeAreaSource = 'preset',
  activeAreaName,
  timeZone,
  timeZoneAbbreviation,
  utcOffsetSeconds,
  centerLng,
  weather,
  weatherLoading = false,
}: TopNavProps) {
  const epochSec = useSyncExternalStore(
    subscribeClock,
    getClockSnapshot,
    getClockServerSnapshot
  );

  const liveClock =
    epochSec !== null
      ? getLiveLocalClock(
          new Date(epochSec * 1000),
          timeZone,
          utcOffsetSeconds,
          centerLng
        )
      : null;

  const tempDisplay =
    weather !== null ? `${Math.round(weather.temperatureC)}°C` : '--°C';
  const uvDisplay =
    weather !== null ? `${weather.uvIndex.toFixed(1)}` : '--';

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2.5 sm:gap-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2 sm:gap-5">
        {/* Master artwork: brand/logo/eaves-horizontal-color.svg */}
        <svg
          role="img"
          aria-label="Eaves"
          viewBox="0 0 760 256"
          className="h-[33px] w-auto shrink-0 text-[var(--text-primary)]"
        >
          <path
            d="M220 128A80 80 0 1 0 209.28 168"
            fill="none"
            stroke="currentColor"
            strokeWidth="18"
          />
          <rect x="27" y="119" width="202" height="18" fill="currentColor" />
          <path
            d="M86.2 149H193.8A60 60 0 0 1 86.2 149Z"
            fill="var(--color-solar-accent)"
          />
          <g transform="translate(266 70) scale(0.88)">
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="16"
              transform="translate(8 -84)"
            >
              <path d="M92 150A42 42 0 1 0 86.37 171" />
              <circle cx="168" cy="150" r="42" />
              <path d="M210 100V200" />
              <path d="M438 150A42 42 0 1 0 432.37 171" />
              <path d="M513.73 121.82A21 21 0 1 0 494 150A21 21 0 1 1 474.27 178.18" />
            </g>
            <g fill="currentColor" transform="translate(8 -84)">
              <path d="M236 100H253L282 176.3L311 100H328L290 200H274Z" />
              <rect x="0" y="142" width="100" height="16" />
              <rect x="346" y="142" width="100" height="16" />
            </g>
          </g>
        </svg>

        <nav
          aria-label="Primary sections"
          className="flex items-center gap-0.5 overflow-x-auto sm:gap-1"
        >
          {TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                aria-label={label}
                title={label}
                onClick={() => onTabChange(id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded px-1 py-1.5 text-xs font-medium transition-colors sm:px-2.5 ${
                  isActive
                    ? 'bg-[var(--text-primary)] text-[var(--bg-panel-solid)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden whitespace-nowrap sm:inline">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        <div className="hidden items-center gap-1.5 xl:flex">
          <label
            htmlFor="topnav-preset-select"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Area
          </label>
          <select
            id="topnav-preset-select"
            aria-label="Area preset"
            value={activeAreaSource === 'live' ? '__live__' : selectedPresetId}
            onChange={(event) => {
              if (event.target.value !== '__live__') {
                onSelectPreset(event.target.value as PresetId);
              }
            }}
            className="h-7 max-w-[170px] rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-xs font-medium text-[var(--text-primary)]"
          >
            {activeAreaSource === 'live' && (
              <option value="__live__" disabled>
                Live: {activeAreaName ?? 'Custom Area'}
              </option>
            )}
            {PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </div>

        <div
          aria-label="Active area current local time"
          title={
            timeZone
              ? `${timeZone}${timeZoneAbbreviation ? ` (${timeZoneAbbreviation})` : ''}`
              : (liveClock?.tzLabel ?? 'Local time')
          }
          className="hidden items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)] md:flex"
        >
          <Clock
            aria-hidden="true"
            className="h-3.5 w-3.5 text-[var(--text-secondary)]"
          />
          <span className="font-telemetry whitespace-nowrap font-medium">
            {liveClock ? `${liveClock.timeText} ${liveClock.tzLabel}` : '--:--:--'}
          </span>
        </div>

        <div
          aria-label="Live solar and weather conditions"
          className="flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2 py-1 text-xs text-[var(--text-primary)] sm:gap-2.5 sm:px-2.5"
        >
          <span className="inline-flex items-center gap-1">
            <Thermometer
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--color-heat-route)]"
            />
            <span className="font-telemetry font-medium">
              {weatherLoading && !weather ? '...' : tempDisplay}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="h-3 w-px bg-[var(--border-crisp)]"
          />
          <span className="inline-flex items-center gap-1">
            <Sun
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--color-solar-accent)]"
            />
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              UV
            </span>
            <span className="font-telemetry font-medium">
              {weatherLoading && !weather ? '...' : uvDisplay}
            </span>
          </span>
          {weather?.isFallback && (
            <span
              className="hidden text-[11px] font-medium text-[var(--text-secondary)] sm:inline"
              title="Open-Meteo unavailable; showing fallback weather values"
            >
              Fallback
            </span>
          )}
        </div>

        <a
          href="https://github.com/tacybanana/Eaves"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Eaves GitHub repository"
          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] sm:px-2.5"
        >
          <span className="hidden sm:inline">GitHub</span>
          <ExternalLink aria-hidden="true" className="h-3 w-3" />
        </a>
      </div>
    </header>
  );
}
