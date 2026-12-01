import type { PublicUnitPresentation } from "@/modules/units/server/public-presentation";

export type MembershipHistoryRecord = {
  id: string;
  unitId: string;
  startedAt: Date;
  endedAt: Date | null;
  unit: { id: string; name: string };
};

export type MembershipHistoryPeriod = {
  id: string;
  startDate: string;
  endDate: string;
  daysOfService: number;
};

export type MembershipHistoryGroup = {
  unitId: string;
  unitName: string;
  imageRef: string | null;
  isCurrent: boolean;
  totalDaysOfService: number;
  periods: MembershipHistoryPeriod[];
};

type OrderedMembershipHistoryPeriod = MembershipHistoryPeriod & {
  active: boolean;
  activityDay: number;
  startDay: number;
};

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

function utcCalendarDay(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_IN_MILLISECONDS);
}

function formatUtcDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}/${month}/${day}`;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Service days are UTC calendar-date differences, excluding the end date. */
function intervalServiceDays(
  memberships: readonly MembershipHistoryRecord[],
  today: number,
): number {
  const intervals = memberships
    .map(({ startedAt, endedAt }) => {
      const start = utcCalendarDay(startedAt);
      return [start, Math.max(start, endedAt ? utcCalendarDay(endedAt) : today)] as const;
    })
    .sort(([leftStart, leftEnd], [rightStart, rightEnd]) =>
      leftStart - rightStart || leftEnd - rightEnd);

  let total = 0;
  let intervalStart: number | null = null;
  let intervalEnd = 0;

  for (const [start, end] of intervals) {
    if (intervalStart === null) {
      intervalStart = start;
      intervalEnd = end;
    } else if (start <= intervalEnd) {
      intervalEnd = Math.max(intervalEnd, end);
    } else {
      total += intervalEnd - intervalStart;
      intervalStart = start;
      intervalEnd = end;
    }
  }

  return intervalStart === null ? total : total + intervalEnd - intervalStart;
}

export function buildMembershipHistoryGroups(
  memberships: readonly MembershipHistoryRecord[],
  unitPresentations: readonly PublicUnitPresentation[],
  now: Date = new Date(),
): MembershipHistoryGroup[] {
  const today = utcCalendarDay(now);
  const presentationByUnitId = new Map(
    unitPresentations.map((presentation) => [presentation.unitId, presentation]),
  );
  const membershipsByUnitId = new Map<string, MembershipHistoryRecord[]>();

  for (const membership of memberships) {
    const group = membershipsByUnitId.get(membership.unitId) ?? [];
    group.push(membership);
    membershipsByUnitId.set(membership.unitId, group);
  }

  return [...membershipsByUnitId.entries()]
    .map(([unitId, records]) => {
      const presentation = presentationByUnitId.get(unitId);
      const unitName = presentation?.name ?? records[0]?.unit.name ?? "Former Unit";
      const orderedPeriods: OrderedMembershipHistoryPeriod[] = records
        .map((record) => {
          const startDay = utcCalendarDay(record.startedAt);
          const endDay = Math.max(startDay, record.endedAt ? utcCalendarDay(record.endedAt) : today);
          const active = record.endedAt === null;
          return {
            id: record.id,
            startDate: formatUtcDate(record.startedAt),
            endDate: record.endedAt ? formatUtcDate(record.endedAt) : "Present",
            daysOfService: endDay - startDay,
            active,
            activityDay: active ? startDay : endDay,
            startDay,
          };
        })
        .sort((left, right) =>
          Number(right.active) - Number(left.active)
          || right.activityDay - left.activityDay
          || right.startDay - left.startDay
          || compareText(left.id, right.id));
      const periods = orderedPeriods.map(({ id, startDate, endDate, daysOfService }) => ({
        id,
        startDate,
        endDate,
        daysOfService,
      }));

      return {
        group: {
          unitId,
          unitName,
          imageRef: presentation?.imageRef ?? null,
          isCurrent: orderedPeriods.some(({ active }) => active),
          totalDaysOfService: intervalServiceDays(records, today),
          periods,
        },
        activityDay: orderedPeriods.reduce(
          (mostRecent, period) => Math.max(mostRecent, period.activityDay),
          0,
        ),
      };
    })
    .sort((left, right) =>
      Number(right.group.isCurrent) - Number(left.group.isCurrent)
      || right.activityDay - left.activityDay
      || compareText(left.group.unitName, right.group.unitName)
      || compareText(left.group.unitId, right.group.unitId))
    .map(({ group }) => group);
}
