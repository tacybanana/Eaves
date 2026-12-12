'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { WeatherContext } from '@/types/eaves';
import {
  DEFAULT_PRESET_ID,
  getPresetMeta,
  loadPresetSnapshot,
  type PresetId,
  type PresetSnapshot,
} from '@/lib/client/presets';
import { TopNav, type WorkspaceTab } from '@/components/layout/TopNav';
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

export function EavesWorkspace() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [selectedPresetId, setSelectedPresetId] =
    useState<PresetId>(DEFAULT_PRESET_ID);
  const [weatherState, setWeatherState] = useState<WeatherState>({
    forPresetId: null,
    data: null,
  });
  const [presetState, setPresetState] = useState<PresetState>({
    forPresetId: null,
    snapshot: null,
    error: null,
  });

  const presetMeta = getPresetMeta(selectedPresetId);
  const weatherLoading = weatherState.forPresetId !== selectedPresetId;
  const presetLoading = presetState.forPresetId !== selectedPresetId;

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
            preset={presetState.snapshot}
            presetLoading={presetLoading}
            presetError={presetState.error}
          />
        </main>
      )}

      {activeTab === 'benchmark' && <BenchmarkView />}
      {activeTab === 'architecture' && <ArchitectureView />}
    </div>
  );
}
