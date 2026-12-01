export const STATISTICS_WINDOWS = ["14d", "30d", "entire-update"] as const;

export type StatisticsWindow = (typeof STATISTICS_WINDOWS)[number] | "all-time";

export const DEFAULT_STATISTICS_WINDOW: StatisticsWindow = "14d";

export type StatisticsWindowRange = {
  window: StatisticsWindow;
  start: Date | null;
  end: Date | null;
};

const WINDOW_LENGTHS_MS: Record<Exclude<StatisticsWindow, "entire-update" | "all-time">, number> = {
  "14d": 14 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

export function getStatisticsWindowRange(
  window: StatisticsWindow = DEFAULT_STATISTICS_WINDOW,
  now: Date = new Date(),
  versionBounds?: { start: Date | null; end: Date | null },
): StatisticsWindowRange {
  if (window === "entire-update" || window === "all-time") {
    return {
      window,
      start: versionBounds?.start ?? null,
      end: versionBounds?.end ?? null,
    };
  }
  const versionStart = versionBounds?.start?.getTime() ?? -Infinity;
  const versionEnd = versionBounds?.end?.getTime() ?? now.getTime();
  const candidateEnd = Math.min(now.getTime(), versionEnd);
  const candidateStart = candidateEnd - WINDOW_LENGTHS_MS[window];
  const end = versionBounds?.end && candidateEnd === versionEnd
    ? new Date(candidateEnd)
    : new Date(candidateEnd + 1);
  const start = new Date(Math.max(candidateStart, versionStart));
  return {
    window,
    start,
    end,
  };
}

export function isEventTimeInStatisticsWindow(
  occurredAt: Date,
  range: StatisticsWindowRange,
): boolean {
  const occurredAtMs = occurredAt.getTime();
  if (range.start !== null && occurredAtMs < range.start.getTime()) return false;
  if (range.end !== null && occurredAtMs >= range.end.getTime()) return false;
  return true;
}
