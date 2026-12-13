'use client';

import { useCallback, useEffect } from 'react';
import { Calendar, Clock, Pause, Play, Sun } from 'lucide-react';
import type { SolarPosition } from '@/types/eaves';
import {
  clampSolarMinutes,
  formatClockMinutes,
  MAX_SOLAR_MINUTES,
  MIN_SOLAR_MINUTES,
  TIME_STEP_MINUTES,
} from '@/lib/client/solarTime';

interface TimeSliderDockProps {
  minutesFromMidnight: number;
  onMinutesChange: (minutes: number) => void;
  selectedDate: string;
  onDateChange: (dateStr: string) => void;
  timeZone: string;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSyncNow: () => void;
  nowSyncNotice?: string | null;
  solar: SolarPosition | null;
}

function shouldHandleGlobalShortcut(target: EventTarget | null): {
  allowArrows: boolean;
  allowSpace: boolean;
} {
  if (!(target instanceof HTMLElement)) {
    return { allowArrows: true, allowSpace: true };
  }

  if (target.dataset.solarSlider === 'true') {
    return { allowArrows: true, allowSpace: true };
  }

  const tag = target.tagName;
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  ) {
    return { allowArrows: false, allowSpace: false };
  }

  if (tag === 'BUTTON' || tag === 'A') {
    return { allowArrows: true, allowSpace: false };
  }

  return { allowArrows: true, allowSpace: true };
}

export function TimeSliderDock({
  minutesFromMidnight,
  onMinutesChange,
  selectedDate,
  onDateChange,
  timeZone,
  isPlaying,
  onTogglePlay,
  onSyncNow,
  nowSyncNotice = null,
  solar,
}: TimeSliderDockProps) {
  const stepTime = useCallback(
    (delta: number) => {
      onMinutesChange(clampSolarMinutes(minutesFromMidnight + delta));
    },
    [minutesFromMidnight, onMinutesChange]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const perms = shouldHandleGlobalShortcut(event.target);

      if (event.code === 'Space' && perms.allowSpace) {
        event.preventDefault();
        onTogglePlay();
        return;
      }

      if (event.key === 'ArrowLeft' && perms.allowArrows) {
        event.preventDefault();
        stepTime(-TIME_STEP_MINUTES);
        return;
      }

      if (event.key === 'ArrowRight' && perms.allowArrows) {
        event.preventDefault();
        stepTime(TIME_STEP_MINUTES);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onTogglePlay, stepTime]);

  const clockStr = formatClockMinutes(minutesFromMidnight);
  const azStr = solar ? `${solar.azimuthDeg.toFixed(1)}°` : '--.-°';
  const altStr = solar ? `${solar.altitudeDeg.toFixed(1)}°` : '--.-°';

  return (
    <section
      aria-label="Solar time controls"
      className="eaves-panel pointer-events-auto absolute bottom-7 left-1/2 z-20 w-[min(540px,calc(100vw-24px))] -translate-x-1/2 rounded-md px-3.5 py-2.5 lg:bottom-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause solar timelapse' : 'Play solar timelapse'}
            aria-pressed={isPlaying}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-panel-solid)] transition-opacity hover:opacity-90"
          >
            {isPlaying ? (
              <Pause aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Play aria-hidden="true" className="h-3.5 w-3.5" />
            )}
          </button>

          <div className="flex items-baseline gap-2">
            <span className="font-telemetry text-lg font-semibold leading-none text-[var(--text-primary)]">
              {clockStr}
            </span>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {timeZone}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            aria-label="Solar azimuth and altitude"
            className="flex items-center gap-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
          >
            <Sun
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--color-solar-accent)]"
            />
            <span className="font-telemetry font-medium">
              AZ {azStr} · ALT {altStr}
            </span>
            {solar && !solar.isDaylight && (
              <span className="rounded bg-[var(--text-primary)] px-1 text-[10px] font-semibold text-[var(--bg-panel-solid)]">
                DARK
              </span>
            )}
          </div>

          <label className="inline-flex items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]">
            <Calendar
              aria-hidden="true"
              className="h-3 w-3 text-[var(--text-secondary)]"
            />
            <span className="sr-only">Solar date</span>
            <input
              type="date"
              aria-label="Solar date"
              value={selectedDate}
              onChange={(event) => {
                if (event.target.value) {
                  onDateChange(event.target.value);
                }
              }}
              className="font-telemetry bg-transparent text-[11px] font-medium text-[var(--text-primary)] outline-none"
            />
          </label>

          <button
            type="button"
            onClick={onSyncNow}
            aria-label="Sync solar slider to active area current local time"
            title="Sync to active area current local time"
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-crisp)] bg-[var(--bg-panel-solid)] px-2 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <Clock
              aria-hidden="true"
              className="h-3 w-3 text-[var(--color-shade-route)]"
            />
            <span>Now</span>
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2.5">
        <span className="font-telemetry text-[11px] font-medium text-[var(--text-secondary)]">
          06:00
        </span>
        <input
          type="range"
          data-solar-slider="true"
          aria-label="Time of day"
          aria-valuetext={`${clockStr} local solar time`}
          min={MIN_SOLAR_MINUTES}
          max={MAX_SOLAR_MINUTES}
          step={1}
          value={minutesFromMidnight}
          onChange={(event) => onMinutesChange(Number(event.target.value))}
          className="solar-slider"
        />
        <span className="font-telemetry text-[11px] font-medium text-[var(--text-secondary)]">
          18:00
        </span>
      </div>

      {nowSyncNotice && (
        <div
          role="status"
          aria-live="polite"
          className="font-telemetry mt-1.5 rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
        >
          {nowSyncNotice}
        </div>
      )}

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>
          <kbd className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1 text-[10px]">
            Space
          </kbd>{' '}
          Play/Pause
        </span>
        <span>
          <kbd className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1 text-[10px]">
            ←
          </kbd>{' '}
          /{' '}
          <kbd className="font-telemetry rounded border border-[var(--border-crisp)] bg-[var(--bg-subtle)] px-1 text-[10px]">
            →
          </kbd>{' '}
          <span className="font-telemetry">15</span> min
        </span>
      </div>
    </section>
  );
}
