"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { STATISTICS_WINDOWS, type StatisticsWindow } from "./windows";

const windowLabels: Record<StatisticsWindow, string> = {
  "14d": "14 Days",
  "30d": "30 Days",
  "entire-update": "Entire Update",
  "all-time": "Entire Update",
};

export function StatisticsWindowSelector({ value }: { value: StatisticsWindow }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();

  const applyWindow = (nextWindow: StatisticsWindow) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set("window", nextWindow);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div
      role="tablist"
      aria-label="Statistics window"
      className="inline-flex flex-wrap rounded-lg border border-edge bg-surface p-1"
    >
      {STATISTICS_WINDOWS.map((windowKey) => (
        <button
          key={windowKey}
          type="button"
          role="tab"
          aria-selected={value === windowKey}
          aria-label={`Select ${windowLabels[windowKey]} window`}
          onClick={() => applyWindow(windowKey)}
          className={
            value === windowKey
              ? "rounded-md bg-gold px-3 py-2 text-xs font-bold uppercase tracking-[0.08em] text-gold-ink"
              : "rounded-md px-3 py-2 text-xs font-bold uppercase tracking-[0.08em] text-muted transition-colors hover:text-foreground"
          }
        >
          {windowLabels[windowKey]}
        </button>
      ))}
    </div>
  );
}

export function GameVersionSelector({
  versions,
  value,
}: {
  versions: Array<{ id: string; name: string }>;
  value: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();

  const applyVersion = (nextVersion: string) => {
    const next = new URLSearchParams(searchParams.toString());
    next.set("version", nextVersion);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <label className="flex min-w-44 flex-col gap-1">
      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-faint">Game Update</span>
      <select
        value={value ?? ""}
        onChange={(event) => applyVersion(event.target.value)}
        className="rounded-lg border border-edge bg-surface px-3 py-2 text-sm font-bold text-foreground"
        aria-label="Game Update"
      >
        {versions.map((version) => (
          <option key={version.id} value={version.id}>
            {version.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function StandardizedDurationSlider({
  value = 1,
}: {
  value?: number;
}) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const [selected, setSelected] = useState(value);
  const supported = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90];

  const applyDuration = (nextValue: number) => {
    setSelected(nextValue);
    const next = new URLSearchParams(searchParams.toString());
    if (nextValue === 1) next.delete("duration");
    else next.set("duration", String(nextValue));
    window.history.replaceState(null, "", `${pathname}?${next.toString()}`);
    window.dispatchEvent(new CustomEvent("morale-standardized-duration", { detail: nextValue }));
  };

  return (
    <label className="flex min-w-64 flex-col gap-1">
      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-faint">
        Standardized Battle Duration: <strong className="text-foreground">{selected} min</strong>
      </span>
      <input
        type="range"
        min="0"
        max={String(supported.length - 1)}
        step="1"
        value={supported.indexOf(selected) >= 0 ? supported.indexOf(selected) : 0}
        onChange={(event) => applyDuration(supported[Number(event.target.value)] ?? 1)}
        aria-label="Standardized Battle Duration"
        className="accent-gold"
      />
      <span className="text-xs text-muted">
        Scales displayed equivalents; it does not change eligible Events or rankings.
      </span>
    </label>
  );
}

export function LowSampleToggle({
  hideLowSamples = true,
}: {
  hideLowSamples?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const [checked, setChecked] = useState(hideLowSamples);

  const applyLowSamplePolicy = (checked: boolean) => {
    setChecked(checked);
    const next = new URLSearchParams(searchParams.toString());
    if (checked) next.delete("low");
    else next.set("low", "show");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    window.dispatchEvent(new CustomEvent("morale-low-samples", { detail: checked }));
  };

  return (
    <label className="flex min-h-10 items-center gap-2 text-sm font-semibold text-foreground">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => applyLowSamplePolicy(event.target.checked)}
        className="accent-gold"
      />
      <span title="Hide entries with fewer than 15 qualifying Events.">Hide Low Samples</span>
    </label>
  );
}

export function EventTypeSelector({
  value,
  eventTypes,
}: {
  value?: string;
  eventTypes: string[];
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const applyEventType = (nextType: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (!nextType) next.delete("eventType");
    else next.set("eventType", nextType);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  return (
    <label className="flex min-w-44 flex-col gap-1">
      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-faint">Event Type</span>
      <select
        value={value ?? ""}
        onChange={(event) => applyEventType(event.target.value)}
        className="rounded-lg border border-edge bg-surface px-3 py-2 text-sm font-bold text-foreground"
        aria-label="Event Type"
      >
        <option value="">All Event Types</option>
        {eventTypes.map((eventType) => (
          <option key={eventType} value={eventType}>{eventType}</option>
        ))}
      </select>
    </label>
  );
}
