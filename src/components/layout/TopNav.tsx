'use client';

import {
  BarChart3,
  Compass,
  ExternalLink,
  Layers,
  Map as MapIcon,
  Sun,
  Thermometer,
} from 'lucide-react';
import type { WeatherContext } from '@/types/eaves';
import { PRESET_LIST, type PresetId } from '@/lib/client/presets';

export type WorkspaceTab = 'map' | 'benchmark' | 'architecture';

interface TopNavProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  selectedPresetId: PresetId;
  onSelectPreset: (presetId: PresetId) => void;
  weather: WeatherContext | null;
  weatherLoading?: boolean;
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
  weather,
  weatherLoading = false,
}: TopNavProps) {
  const tempDisplay =
    weather !== null ? `${Math.round(weather.temperatureC)}°C` : '--°C';
  const uvDisplay =
    weather !== null ? `${weather.uvIndex.toFixed(1)}` : '--';

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <div className="flex shrink-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] text-[var(--color-solar-accent)]"
          >
            <Compass className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Eaves
          </span>
        </div>

        <nav
          aria-label="Primary sections"
          className="flex items-center gap-1 overflow-x-auto"
          role="tablist"
        >
          {TABS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onTabChange(id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-[var(--text-primary)] text-[var(--bg-panel-solid)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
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
            value={selectedPresetId}
            onChange={(event) => onSelectPreset(event.target.value as PresetId)}
            className="h-7 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-xs font-medium text-[var(--text-primary)]"
          >
            {PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </div>

        <div
          aria-label="Live solar and weather conditions"
          className="flex items-center gap-2.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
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
          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          <span>GitHub</span>
          <ExternalLink aria-hidden="true" className="h-3 w-3" />
        </a>
      </div>
    </header>
  );
}
