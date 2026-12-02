import type { Metadata } from "next";

import { Breadcrumbs, PageHeader, PageShell } from "@/app/presentation";
import { getLeaderboard } from "@/modules/statistics";
import {
  parseLeaderboardQuery,
  resolveLeaderboardUnitType,
  type LeaderboardData,
} from "@/modules/statistics/leaderboard-model";
import { LeaderboardView } from "@/modules/statistics/leaderboard-presentation";
import { StatisticsErrorState, resolveStatisticsWindow } from "@/modules/statistics/presentation";
import {
  GameVersionSelector,
  LowSampleToggle,
  StandardizedDurationSlider,
  StatisticsWindowSelector,
  EventTypeSelector,
} from "@/modules/statistics/window-selector";
import { listPublicGameVersions, resolvePublicGameVersion } from "@/modules/game-versions/server";
import { EVENT_TYPE_NAMES } from "@/modules/events/presentation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Leaderboard · morale.gg",
  description: "Public rankings of players, commanders, generals, and units from finalized Audits.",
};

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const window = resolveStatisticsWindow(params.window);
  const query = parseLeaderboardQuery(params, window);
  const rawVersion = typeof params.version === "string" ? params.version : undefined;
  const [versions, version] = await Promise.all([
    listPublicGameVersions(),
    resolvePublicGameVersion(rawVersion),
  ]);
  const now = new Date();
  const selectedVersion = version ?? [...versions]
    .reverse()
    .find((candidate) => candidate.effectiveAt.getTime() <= now.getTime())
    ?? versions[0]
    ?? null;

  let data: LeaderboardData | null = null;
  try {
    data = await getLeaderboard(query.board, window, now, selectedVersion?.id, {
      eventType: query.eventType,
      unitType: query.unitType ?? undefined,
      hideLowSamples: query.hideLowSamples !== false,
    });
  } catch {
    data = null;
  }

  return (
    <PageShell className="pt-1">
      <Breadcrumbs items={[
        { label: "Community", href: "/events" },
        { label: "Statistics", href: "/statistics" },
        { label: "Leaderboard" },
      ]} />
      <PageHeader
        category="Records"
        title="Leaderboard"
        description="Who is leading the line — ranked from finalized battle Audits."
        actions={
          <div className="flex flex-wrap items-end gap-3">
            <GameVersionSelector versions={versions} value={selectedVersion?.id ?? null} />
            <StatisticsWindowSelector value={window} />
            <EventTypeSelector value={query.eventType} eventTypes={EVENT_TYPE_NAMES} />
            <StandardizedDurationSlider value={query.standardizedMinutes ?? 1} />
            <LowSampleToggle hideLowSamples={query.hideLowSamples !== false} />
          </div>
        }
      />
      {data === null ? (
        <div className="mt-6">
          <StatisticsErrorState message="The Leaderboard could not be loaded. Try again shortly." />
        </div>
      ) : (
        <LeaderboardView
          data={data}
          query={{ ...query, unitType: resolveLeaderboardUnitType(query.unitType, data.partitions) }}
        />
      )}
    </PageShell>
  );
}
