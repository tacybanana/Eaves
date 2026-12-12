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

export function getTodayInTimeZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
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
  timeZone: string,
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
