import Link from "next/link";

import { requireCommunityAuthority } from "@/modules/community-administration/server/authorization";
import { moderationRegistry } from "@/modules/moderation/server/registry";
import { RegistryMembershipForm } from "../registry-membership-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add Player to moderation registry · morale.gg" };

export default async function AddModerationPlayerPage({
  searchParams,
}: { searchParams: Promise<{ q?: string }> }) {
  await requireCommunityAuthority();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 128) : "";
  const players = await moderationRegistry().searchPlayers(query);
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      <Link href="/admin/blacklist" className="text-sm text-gold">Back to moderation registry</Link>
      <h1 className="text-2xl font-extrabold text-white">Add Player</h1>
      <p className="text-sm text-muted">Find an existing registered Player. Adding an entry does not blacklist them or invalidate performance.</p>
      <form action="/admin/blacklist/add" className="flex items-end gap-3">
        <label className="flex-1 text-sm font-semibold">Roblox username or ID
          <input name="q" defaultValue={query} required maxLength={128} className="mt-1 block w-full rounded border border-edge bg-surface px-3 py-2" />
        </label>
        <button className="rounded bg-gold px-4 py-2 font-bold text-gold-ink">Find Player</button>
      </form>
      {!query && <p className="text-sm text-muted">Search by Roblox username or ID to begin.</p>}
      {query && players.length === 0 && <p role="status" className="text-sm text-muted">No registered Players match this search.</p>}
      {players.length === 30 && <p className="text-sm text-muted">Showing the first 30 matches. Refine your search if needed.</p>}
      {players.map((player) => (
        <article key={player.id} className="rounded border border-edge bg-surface p-4">
          <h2 className="font-bold">{player.robloxUsername || player.playerId}</h2>
          <p className="font-mono text-xs text-muted">Roblox ID: {player.playerId}</p>
          {player.moderationRegistryEntry
            ? <div className="mt-2 text-sm"><p>{player.moderationRegistryEntry.archivedAt ? "Already registered (archived)." : "Already in the moderation registry."}</p>
                <Link className="text-gold" href={`/admin/blacklist?player=${encodeURIComponent(player.id)}${player.moderationRegistryEntry.archivedAt ? "&archived=true" : ""}`}>Open administrative Player profile</Link>
              </div>
            : <RegistryMembershipForm playerId={player.id} operation="add" />}
        </article>
      ))}
    </main>
  );
}
