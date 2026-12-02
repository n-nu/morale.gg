import type { Metadata } from "next";
import Link from "next/link";

import { requireCommunityAuthority } from "@/modules/community-administration/server/authorization";
import {
  getPlayerModerationDetails,
  listPlayerModeratedEvents,
} from "@/modules/moderation/server/queries";
import { moderationRegistry } from "@/modules/moderation/server/registry";
import { RegistryMembershipForm } from "./registry-membership-form";
import {
  editPlayerBlacklistAction,
  invalidatePlayerEventsAction,
  restorePlayerEventsAction,
  setPlayerBlacklistAction,
  unblacklistPlayerAction,
  updatePlayerModerationNotesAction,
} from "@/modules/moderation/server/actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blacklist Management · morale.gg" };

export default async function BlacklistManagementPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    player?: string;
    status?: string;
    classification?: string;
    start?: string;
    end?: string;
    gameVersion?: string;
    eventType?: string;
    invalidation?: string;
    archived?: string;
    page?: string;
  }>;
}) {
  await requireCommunityAuthority();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 128) : "";
  const archived = params.archived === "true";
  const registry = await moderationRegistry().list({
    query, status: params.status, classification: params.classification,
    archived, page: Number(params.page),
  });
  const details = typeof params.player === "string" ? await getPlayerModerationDetails(params.player) : null;
  const selectedPlayer = details ? {
    ...details.player,
    activeBlacklist: details.blacklists.find((record) =>
      !record.removedAt && (!record.expiresAt || record.expiresAt > new Date())) ?? null,
    invalidations: details.invalidations.filter((record) => !record.restoredAt),
  } : null;
  const pageHref = (page: number) => {
    const search = new URLSearchParams({ q: query, status: params.status ?? "", classification: params.classification ?? "", archived: String(archived), page: String(page) });
    return `/admin/blacklist?${search}`;
  };
  let moderatedEvents = selectedPlayer ? await listPlayerModeratedEvents(selectedPlayer.id) : [];
  if (params.start) moderatedEvents = moderatedEvents.filter((event) => event.scheduledAt >= new Date(params.start!));
  if (params.end) moderatedEvents = moderatedEvents.filter((event) => event.scheduledAt <= new Date(params.end!));
  if (params.gameVersion) moderatedEvents = moderatedEvents.filter((event) => event.gameVersionId === params.gameVersion);
  if (params.eventType) moderatedEvents = moderatedEvents.filter((event) => event.eventType === params.eventType);
  if (params.invalidation === "invalidated") moderatedEvents = moderatedEvents.filter((event) => event.invalidated);
  if (params.invalidation === "valid") moderatedEvents = moderatedEvents.filter((event) => !event.invalidated);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Community moderation</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Blacklist Management</h1>
        <p className="mt-2 text-sm text-muted">Moderation registry. Only explicitly added or previously moderated Players appear here.</p>
        <div className="mt-3 flex gap-4 text-sm font-bold text-gold">
          <Link href="/admin/blacklist/add" className="rounded bg-gold px-3 py-2 text-gold-ink">Add Player</Link>
          <Link href={archived ? "/admin/blacklist" : "/admin/blacklist?archived=true"} className="py-2">{archived ? "View active entries" : "View archived entries"}</Link>
        </div>
      </div>
      <form action="/admin/blacklist" className="flex gap-3">
        <input type="hidden" name="archived" value={String(archived)} />
        <label className="flex-1 text-sm font-semibold text-foreground">Search registry by username or Roblox ID
          <input name="q" defaultValue={query} maxLength={128} className="mt-1 block w-full rounded-md border border-edge-strong bg-background px-3 py-2" />
        </label>
        <button className="mt-6 h-10 rounded-md bg-gold px-4 text-sm font-bold text-gold-ink">Search</button>
      </form>
      <form action="/admin/blacklist" className="grid gap-3 rounded-[10px] border border-edge bg-surface p-4 sm:grid-cols-4">
        <input type="hidden" name="q" value={query} />
        <input type="hidden" name="archived" value={String(archived)} />
        {selectedPlayer && <input type="hidden" name="player" value={selectedPlayer.id} />}
        <label className="text-xs text-muted">Moderation status
          <select name="status" defaultValue={params.status ?? ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground">
            <option value="">All registered entries</option><option value="active">Currently blacklisted</option><option value="inactive">Currently unrestricted</option><option value="invalidated">Invalidated performance</option>
          </select>
        </label>
        <label className="text-xs text-muted">Classification
          <select name="classification" defaultValue={params.classification ?? ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground">
            <option value="">All</option><option value="CHEATING">Cheating</option><option value="OTHER">Other</option>
          </select>
        </label>
        <button className="w-fit rounded border border-edge-strong px-3 py-2 text-xs font-bold">Apply filters</button>
      </form>
      <section aria-label={archived ? "Archived registry entries" : "Active registry entries"} className="space-y-3">
        <h2 className="text-lg font-bold">{archived ? "Archived registry entries" : "Active registry entries"} ({registry.total})</h2>
        {registry.players.map((player) => (
          <article key={player.id} className="rounded border border-edge bg-surface p-4">
            <Link href={`/admin/blacklist?player=${encodeURIComponent(player.id)}${archived ? "&archived=true" : ""}`} className="font-bold text-gold">
              {player.robloxUsername || player.playerId} - Open administrative Player profile
            </Link>
            <p className="mt-1 font-mono text-xs text-muted">Roblox ID: {player.playerId}</p>
            <p className="mt-2 text-sm">{player.blacklistRecords[0]
              ? `Currently blacklisted - ${player.blacklistRecords[0].classification} - ${player.blacklistRecords[0].expiresAt ? `expires ${player.blacklistRecords[0].expiresAt.toISOString()}` : "indefinite"}`
              : "Currently unrestricted"}</p>
            <p className="text-xs text-muted">{player._count.invalidations} invalidated Event association(s)</p>
            <RegistryMembershipForm playerId={player.id} operation={archived ? "restore" : "archive"} disabled={!archived && player.blacklistRecords.length > 0} />
          </article>
        ))}
        {registry.total === 0 && <p role="status" className="text-sm text-muted">
          {query || params.status || params.classification ? "No registry entries match these filters."
            : archived ? "No archived registry entries." : "The moderation registry is empty. Use Add Player to register an entry."}
        </p>}
        {registry.pageCount > 1 && <nav aria-label="Registry pages" className="flex gap-4 text-sm text-gold">
          {registry.page > 1 && <Link href={pageHref(registry.page - 1)}>Previous page</Link>}
          <span>Page {registry.page} of {registry.pageCount}</span>
          {registry.page < registry.pageCount && <Link href={pageHref(registry.page + 1)}>Next page</Link>}
        </nav>}
      </section>
      <div className="space-y-4">
        {(selectedPlayer ? [selectedPlayer] : []).map((player) => (
          <article key={player.id} className="rounded-[10px] border border-edge bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <a href={`/players/${player.playerId}`} className="font-bold text-white hover:text-gold">{player.robloxUsername || player.playerId}</a>
                <span className="ml-2 font-mono text-xs text-muted">{player.playerId}</span>
              </div>
              {player.activeBlacklist
                ? <span className="rounded border border-red-800 px-2 py-1 text-xs font-bold text-red-300">Active · {player.activeBlacklist.classification}</span>
                : <span className="rounded border border-edge px-2 py-1 text-xs text-muted">Not currently blacklisted</span>}
            </div>
            {player.activeBlacklist ? (
              <form action={editPlayerBlacklistAction} className="mt-4 grid gap-3 sm:grid-cols-4">
                <input type="hidden" name="blacklistId" value={player.activeBlacklist.id} />
                <label className="text-xs text-muted">Classification
                  <select name="classification" defaultValue={player.activeBlacklist.classification} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground">
                    <option value="CHEATING">Cheating</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
                <label className="text-xs text-muted">Expiration
                  <input name="expiresAt" type="datetime-local" defaultValue={player.activeBlacklist.expiresAt ? new Date(player.activeBlacklist.expiresAt).toISOString().slice(0, 16) : ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" />
                </label>
                <label className="text-xs text-muted sm:col-span-2">Private reason
                  <input name="reason" required maxLength={2000} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" />
                </label>
                <button className="w-fit rounded border border-edge-strong px-3 py-2 text-xs font-bold">Save edit</button>
              </form>
            ) : (
              <form action={setPlayerBlacklistAction} className="mt-4 grid gap-3 sm:grid-cols-5">
                <input type="hidden" name="playerId" value={player.id} />
                <label className="text-xs text-muted">Classification
                  <select name="classification" className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground"><option value="CHEATING">Cheating</option><option value="OTHER">Other</option></select>
                </label>
                <label className="text-xs text-muted">Expiration
                  <input name="expiresAt" type="datetime-local" className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" />
                </label>
                <label className="text-xs text-muted sm:col-span-2">Private reason
                  <input name="reason" required maxLength={2000} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" />
                </label>
                <label className="text-xs text-muted">Evidence URL (optional)
                  <input name="evidenceUrl" type="url" className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" />
                </label>
                <button className="w-fit rounded bg-red-900 px-3 py-2 text-xs font-bold text-white">Blacklist</button>
              </form>
            )}
            {player.activeBlacklist && (
              <form action={unblacklistPlayerAction} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="blacklistId" value={player.activeBlacklist.id} />
                <input name="reason" required maxLength={2000} placeholder="Unblacklist reason" className="min-w-64 rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
                <button className="rounded border border-edge-strong px-3 py-2 text-xs font-bold">Unblacklist</button>
              </form>
            )}
            {player.invalidations.length > 0 && (
              <p className="mt-3 text-xs text-red-300">{player.invalidations.length} currently invalidated Event association(s)</p>
            )}
          </article>
        ))}
      </div>
      {selectedPlayer && details && (
        <section className="rounded-[10px] border border-edge bg-surface p-5">
          <h2 className="text-lg font-bold text-white">Moderated Player detail: {details.player.robloxUsername || details.player.playerId}</h2>
          <p className="mt-2 text-xs text-muted">
            Registered {details.player.moderationRegistryEntry?.addedAt.toISOString()} by {details.player.moderationRegistryEntry?.addedBy?.name || details.player.moderationRegistryEntry?.addedBy?.id || "historical actor unavailable"}.
            {details.player.moderationRegistryEntry?.archivedAt && " This entry is archived; a blacklist operation restores active registry visibility."}
          </p>
          <RegistryMembershipForm playerId={details.player.id} operation={details.player.moderationRegistryEntry?.archivedAt ? "restore" : "archive"} disabled={!details.player.moderationRegistryEntry?.archivedAt && !!selectedPlayer.activeBlacklist} />
          <div className="mt-4 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="text-sm font-bold text-white">Persistent private notes</h3>
              <form action={updatePlayerModerationNotesAction} className="mt-2 grid gap-2">
                <input type="hidden" name="playerId" value={details.player.id} />
                <input type="hidden" name="revision" value={details.notes[0]?.revision ?? 0} />
                <textarea name="content" rows={5} defaultValue={details.notes[0]?.content ?? ""} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm text-foreground" />
                <input name="reason" required maxLength={2000} placeholder="Reason for note change" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
                <button className="w-fit rounded border border-edge-strong px-3 py-2 text-xs font-bold">Save / clear notes</button>
              </form>
              <h4 className="mt-4 text-xs font-bold uppercase text-muted">Note revisions</h4>
              <ul className="mt-2 space-y-2 text-xs text-muted">
                {details.notes.map((note) => <li key={note.id} className="border-t border-edge pt-2"><span>Revision {note.revision} · {note.createdAt.toISOString()}</span><p className="mt-1 break-words text-foreground">{note.content || "(cleared)"}</p></li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Administrative history</h3>
              <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto text-xs">
                {details.history.map((entry) => (
                  <li key={entry.id} className="border-t border-edge pt-2">
                    <span className="font-bold text-white">{entry.actionType}</span>
                    <span className="ml-2 text-muted">{entry.actorAuthority}{entry.actorRank === null ? "" : ` · rank ${entry.actorRank}`}</span>
                    <p className="mt-1 text-muted">{entry.createdAt.toISOString()} · {entry.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-6">
            <h3 className="text-sm font-bold text-white">Recorded Player–Event participation</h3>
            <form action="/admin/blacklist" className="mt-3 grid gap-3 sm:grid-cols-4">
              <input type="hidden" name="player" value={details.player.id} />
              <input type="hidden" name="archived" value={String(archived)} />
              <input type="hidden" name="q" value={query} />
              <input type="hidden" name="status" value={params.status ?? ""} />
              <input type="hidden" name="classification" value={params.classification ?? ""} />
              <label className="text-xs text-muted">Event start date<input name="start" type="date" defaultValue={params.start ?? ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" /></label>
              <label className="text-xs text-muted">Event end date<input name="end" type="date" defaultValue={params.end ?? ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" /></label>
              <label className="text-xs text-muted">Event type<input name="eventType" defaultValue={params.eventType ?? ""} placeholder="e.g. Battle" className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground" /></label>
              <label className="text-xs text-muted">Event invalidation status
                <select name="invalidation" defaultValue={params.invalidation ?? ""} className="mt-1 block w-full rounded border border-edge bg-surface-2 px-2 py-2 text-sm text-foreground">
                  <option value="">All</option><option value="invalidated">Invalidated</option><option value="valid">Valid</option>
                </select>
              </label>
              <input name="gameVersion" type="hidden" value={params.gameVersion ?? ""} />
              <button className="w-fit rounded border border-edge-strong px-3 py-2 text-xs font-bold">Filter recorded Events</button>
            </form>
            <p className="mt-1 text-xs text-muted">Check Events to invalidate or restore. Selections are explicit and require a private reason.</p>
            <form action={invalidatePlayerEventsAction} className="mt-3">
              <input type="hidden" name="playerId" value={details.player.id} />
              <div className="max-h-96 overflow-y-auto rounded border border-edge">
                {moderatedEvents.map((event) => (
                  <label key={event.eventId} className="grid gap-2 border-b border-edge px-3 py-2 text-sm sm:grid-cols-[auto_1fr_auto]">
                    <input type="checkbox" name="eventIds" value={event.eventId} form="invalidate-events-form" />
                    <span><span className="font-bold text-white">{event.name}</span><span className="ml-2 text-xs text-muted">{event.scheduledAt.toISOString()} · {event.gameVersionName} · {event.eventType}</span></span>
                    <span className={event.invalidated ? "text-xs font-bold text-red-300" : "text-xs text-muted"}>{event.invalidated ? "Invalidated" : "Valid"}</span>
                  </label>
                ))}
              </div>
            </form>
            <form id="invalidate-events-form" action={invalidatePlayerEventsAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input type="hidden" name="playerId" value={details.player.id} />
              <input name="eventIds" required placeholder="Comma-separated Event IDs" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
              <input name="reason" required maxLength={2000} placeholder="Private reason" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
              <button className="rounded border border-red-700 px-3 py-2 text-xs font-bold text-red-300">Invalidate selected</button>
            </form>
            <form action={restorePlayerEventsAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <input type="hidden" name="playerId" value={details.player.id} />
              <input name="eventIds" required placeholder="Comma-separated invalidated Event IDs" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
              <input name="reason" required maxLength={2000} placeholder="Private reason" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm" />
              <button className="rounded border border-edge-strong px-3 py-2 text-xs font-bold">Restore selected</button>
            </form>
          </div>
        </section>
      )}
    </main>
  );
}
