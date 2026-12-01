"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import type { MembershipHistoryGroup } from "./membership-history-model";

function ServicePeriods({ group }: { group: MembershipHistoryGroup }) {
  return (
    <ol className="divide-y divide-edge/70 border-t border-edge/70">
      {group.periods.map((period) => (
        <li key={period.id} className="grid gap-1 py-2 pl-11 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
          <span className="font-mono text-xs tabular-nums text-foreground sm:text-sm">
            {period.startDate} - {period.endDate}
          </span>
          <span className="text-xs tabular-nums text-muted">
            ({period.daysOfService} days)
          </span>
        </li>
      ))}
    </ol>
  );
}

function MembershipHistoryRow({ group }: { group: MembershipHistoryGroup }) {
  const [expanded, setExpanded] = useState(false);
  const hasMultiplePeriods = group.periods.length > 1;
  const periodsId = `membership-periods-${encodeURIComponent(group.unitId)}`;

  return (
    <li className="border-b border-edge py-3 last:border-b-0">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <Link
          href={`/units/${encodeURIComponent(group.unitId)}`}
          aria-label={`View Unit ${group.unitName}`}
          title={group.unitName}
          className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-sm text-left font-semibold text-foreground underline decoration-edge-strong underline-offset-4 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-edge-strong bg-surface-2 text-xs font-bold text-muted">
            {group.imageRef ? (
              <Image
                src={group.imageRef}
                alt=""
                width={36}
                height={36}
                unoptimized
                className="h-full w-full object-contain"
              />
            ) : (
              <span aria-hidden="true">{group.unitName.slice(0, 1).toUpperCase() || "?"}</span>
            )}
          </span>
          <span className="min-w-0 truncate">{group.unitName}</span>
        </Link>

        <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-end">
          {group.isCurrent ? (
            <span className="text-[10px] font-bold uppercase tracking-wide text-gold">Current</span>
          ) : null}
          <span
            aria-label={`${group.totalDaysOfService} days total service`}
            className="whitespace-nowrap text-sm font-semibold tabular-nums text-foreground"
          >
            {group.totalDaysOfService} days
          </span>
          {hasMultiplePeriods ? (
            <button
              type="button"
              aria-controls={periodsId}
              aria-expanded={expanded}
              aria-label={`${expanded ? "Hide" : "Show"} service periods for ${group.unitName}`}
              onClick={() => setExpanded((isExpanded) => !isExpanded)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <span
                aria-hidden="true"
                className={`transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
              >
                ⌄
              </span>
            </button>
          ) : null}
        </div>
      </div>

      {hasMultiplePeriods ? (
        <div
          id={periodsId}
          aria-hidden={!expanded}
          className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        >
          <div className="min-h-0 overflow-hidden">
            <ServicePeriods group={group} />
          </div>
        </div>
      ) : (
        <ServicePeriods group={group} />
      )}
    </li>
  );
}

export function MembershipHistory({
  groups,
}: {
  groups: readonly MembershipHistoryGroup[];
}) {
  if (groups.length === 0) {
    return <p className="text-sm text-muted">No Unit membership history.</p>;
  }

  return (
    <ul className="divide-y divide-edge border-b border-edge">
      {groups.map((group) => (
        <MembershipHistoryRow key={group.unitId} group={group} />
      ))}
    </ul>
  );
}
