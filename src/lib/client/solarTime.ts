export const MIN_SOLAR_MINUTES = 6 * 60; // 06:00
export const MAX_SOLAR_MINUTES = 18 * 60; // 18:00
export const DEFAULT_SOLAR_MINUTES = 10 * 60; // 10:00
export const TIME_STEP_MINUTES = 15;

export function clampSolarMinutes(minutes: number): number {
  const rounded = Math.round(minutes);
  return Math.min(MAX_SOLAR_MINUTES, Math.max(MIN_SOLAR_MINUTES, rounded));
}

export function formatClockMinutes(minutesFromMidnight: number): string {
  const clamped = clampSolarMinutes(minutesFromMidnight);
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export interface LiveLocalClock {
  timeText: string;
  shortTimeText: string;
  dateIso: string;
  tzLabel: string;
  minutesOfDay: number;
  isWithinSolarWindow: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatGmtOffsetLabel(offsetSeconds: number): string {
  const totalMinutes = Math.round(offsetSeconds / 60);
  if (totalMinutes === 0) return 'GMT+0';
  const sign = totalMinutes >= 0 ? '+' : '-';
  const absMinutes = Math.abs(totalMinutes);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  return minutes === 0
    ? `GMT${sign}${hours}`
    : `GMT${sign}${hours}:${pad2(minutes)}`;
}

function getShortOffsetLabel(now: Date, timeZone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(now);
    const tzPart = parts.find((part) => part.type === 'timeZoneName')?.value;
    if (!tzPart) return null;
    return tzPart === 'GMT' ? 'GMT+0' : tzPart;
  } catch {
    return null;
  }
}

export function getTodayInTimeZone(
  timeZone?: string | null,
  fallbackOffsetMinutes = 0
): string {
  if (timeZone && timeZone.trim().length > 0) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      // Fall through to fixed-offset fallback.
    }
  }
  const shifted = new Date(Date.now() + fallbackOffsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export function getLiveLocalClock(
  now: Date,
  timeZone?: string | null,
  utcOffsetSeconds?: number | null,
  fallbackLng = 0
): LiveLocalClock {
  const fallbackOffset =
    typeof utcOffsetSeconds === 'number' && Number.isFinite(utcOffsetSeconds)
      ? utcOffsetSeconds
      : Math.round(fallbackLng / 15) * 3600;

  if (timeZone && timeZone.trim().length > 0) {
    try {
      const parts = getZonedParts(now, timeZone);
      const minutesOfDay = parts.hour * 60 + parts.minute;
      const tzLabel =
        getShortOffsetLabel(now, timeZone) ??
        formatGmtOffsetLabel(fallbackOffset);

      return {
        timeText: `${pad2(parts.hour)}:${pad2(parts.minute)}:${pad2(parts.second)}`,
        shortTimeText: `${pad2(parts.hour)}:${pad2(parts.minute)}`,
        dateIso: `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`,
        tzLabel,
        minutesOfDay,
        isWithinSolarWindow:
          minutesOfDay >= MIN_SOLAR_MINUTES &&
          minutesOfDay <= MAX_SOLAR_MINUTES,
      };
    } catch {
      // Fall back to numeric offset below when Intl rejects the zone.
    }
  }

  const shifted = new Date(now.getTime() + fallbackOffset * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const minutesOfDay = hour * 60 + minute;

  return {
    timeText: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    shortTimeText: `${pad2(hour)}:${pad2(minute)}`,
    dateIso: `${year}-${pad2(month)}-${pad2(day)}`,
    tzLabel: formatGmtOffsetLabel(fallbackOffset),
    minutesOfDay,
    isWithinSolarWindow:
      minutesOfDay >= MIN_SOLAR_MINUTES && minutesOfDay <= MAX_SOLAR_MINUTES,
  };
}

function getZonedParts(utcDate: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(utcDate);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Convert a local wall-clock date ("YYYY-MM-DD") and minutes-from-midnight
 * in an IANA timeZone into the exact UTC Date instant (DST-aware).
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  minutesFromMidnight: number,
  timeZone?: string | null,
  fallbackOffsetMinutes = 0
): Date {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const year = match ? Number(match[1]) : 2026;
  const month = match ? Number(match[2]) : 6;
  const day = match ? Number(match[3]) : 21;

  const clamped = clampSolarMinutes(minutesFromMidnight);
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const targetUtcAsLocalMs = Date.UTC(year, month - 1, day, hour, minute, 0);

  if (!timeZone || timeZone.trim().length === 0) {
    return new Date(targetUtcAsLocalMs - fallbackOffsetMinutes * 60_000);
  }

  try {
    // Pass 1: estimate offset at target wall time
    const p1 = getZonedParts(new Date(targetUtcAsLocalMs), timeZone);
    const rendered1Ms = Date.UTC(
      p1.year,
      p1.month - 1,
      p1.day,
      p1.hour,
      p1.minute,
      p1.second
    );
    const candidateMs = targetUtcAsLocalMs - (rendered1Ms - targetUtcAsLocalMs);

    // Pass 2: refine across any DST boundary
    const p2 = getZonedParts(new Date(candidateMs), timeZone);
    const rendered2Ms = Date.UTC(
      p2.year,
      p2.month - 1,
      p2.day,
      p2.hour,
      p2.minute,
      p2.second
    );
    const refinedMs = candidateMs - (rendered2Ms - targetUtcAsLocalMs);
    return new Date(refinedMs);
  } catch {
    return new Date(targetUtcAsLocalMs - fallbackOffsetMinutes * 60_000);
  }
}
