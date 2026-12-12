'use client';

import {
  Flame,
  Layers,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  Trees,
} from 'lucide-react';
import { PRESET_LIST, type PresetId } from '@/lib/client/presets';
import type {
  ActivePinTarget,
  LayerVisibility,
} from '@/components/map/EavesMap';

interface ControlPanelProps {
  selectedPresetId: PresetId;
  onSelectPreset: (presetId: PresetId) => void;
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
  return (
    <aside
      aria-label="Routing and map layer controls"
      className="eaves-panel pointer-events-auto flex max-h-[calc(100vh-116px)] w-[min(300px,calc(100vw-24px))] flex-col gap-3.5 overflow-y-auto rounded-md p-3.5"
    >
      {/* 1-Click Area Presets */}
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          <span>Area Presets</span>
        </div>
        <div className="grid grid-cols-1 gap-1.5" role="group" aria-label="Area presets">
          {PRESET_LIST.map((preset) => {
            const isSelected = selectedPresetId === preset.id;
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
