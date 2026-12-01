export type GameVersion = {
  id: string;
  name: string;
  shortLabel?: string | null;
  effectiveAt: Date;
};

export type VersionInterval = {
  version: GameVersion;
  start: Date | null;
  end: Date | null;
};

function time(date: Date): number {
  const value = date.getTime();
  if (!Number.isFinite(value)) throw new Error("Invalid date");
  return value;
}

/** Intervals are [start, end); null represents an unbounded endpoint. */
export function orderedIntervals(versions: readonly GameVersion[]): VersionInterval[] {
  const sorted = [...versions].sort((a, b) => time(a.effectiveAt) - time(b.effectiveAt));
  const ids = new Set<string>();
  const dates = new Set<number>();
  for (const version of sorted) {
    const effective = time(version.effectiveAt);
    if (ids.has(version.id) || dates.has(effective)) {
      throw new Error("Game versions must have unique IDs and effective dates");
    }
    ids.add(version.id);
    dates.add(effective);
  }
  return sorted.map((version, index) => ({
    version,
    start: index === 0 ? null : new Date(time(version.effectiveAt)),
    end: index + 1 < sorted.length ? new Date(time(sorted[index + 1].effectiveAt)) : null,
  }));
}

export function versionAt(versions: readonly GameVersion[], date: Date): GameVersion | null {
  const target = time(date);
  return orderedIntervals(versions).find(({ start, end }) =>
    (start === null || time(start) <= target) && (end === null || target < time(end)),
  )?.version ?? null;
}

export function intervalsInRange(
  versions: readonly GameVersion[],
  start: Date | null,
  end: Date | null,
): VersionInterval[] {
  const from = start === null ? -Infinity : time(start);
  const to = end === null ? Infinity : time(end);
  if (from >= to) throw new Error("Range start must precede end");
  return orderedIntervals(versions).filter((interval) =>
    (interval.end === null || time(interval.end) > from) &&
    (interval.start === null || time(interval.start) < to),
  );
}

export function intersectRanges(
  first: { start: Date | null; end: Date | null },
  second: { start: Date | null; end: Date | null },
): { start: Date | null; end: Date | null } | null {
  const bounds = [first, second].map(({ start, end }) => {
    const from = start === null ? -Infinity : time(start);
    const to = end === null ? Infinity : time(end);
    if (from >= to) throw new Error("Range start must precede end");
    return { from, to };
  });
  const from = Math.max(bounds[0].from, bounds[1].from);
  const to = Math.min(bounds[0].to, bounds[1].to);
  if (from >= to) return null;
  return {
    start: from === -Infinity ? null : new Date(from),
    end: to === Infinity ? null : new Date(to),
  };
}

export function validateStatValues(
  definition: { valueCount: number },
  values: readonly number[],
): void {
  if (!Number.isSafeInteger(definition.valueCount) || definition.valueCount < 1 ||
      values.length !== definition.valueCount ||
      values.some((value) => !Number.isInteger(value) || value < -2147483648 || value > 2147483647)) {
    throw new Error("Invalid stat values");
  }
}

export type ImpactEvent = { id: string; scheduledAt: Date; auditCount: number };

/** Preview only; saved Event/Audit version assignments are never changed here. */
export function previewVersionImpact(
  before: readonly GameVersion[],
  after: readonly GameVersion[],
  events: readonly ImpactEvent[],
) {
  const beforeIntervals = orderedIntervals(before);
  const afterIntervals = orderedIntervals(after);
  const at = (intervals: VersionInterval[], value: number) =>
    intervals.find(({ start, end }) =>
      (start === null || time(start) <= value) && (end === null || value < time(end)),
    )?.version.id ?? null;
  const changes = events.flatMap((event) => {
    const date = time(event.scheduledAt);
    if (!Number.isSafeInteger(event.auditCount) || event.auditCount < 0) {
      throw new Error("Audit count must be a non-negative integer");
    }
    const previousVersionId = at(beforeIntervals, date);
    const nextVersionId = at(afterIntervals, date);
    return previousVersionId === nextVersionId ? [] : [{
      eventId: event.id,
      previousVersionId,
      nextVersionId,
      auditCount: event.auditCount,
    }];
  });
  return {
    events: changes,
    eventCount: changes.length,
    auditCount: changes.reduce((total, event) => total + event.auditCount, 0),
  };
}
