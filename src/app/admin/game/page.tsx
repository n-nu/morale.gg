import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { listGameVersionsForAdmin } from "@/modules/game-versions/server";
import {
  createGameVersionAction,
  previewGameVersionBoundaryAction,
  updateGameVersionAction,
  upsertGameStatDefinitionAction,
} from "./actions";
import { GameVersionEditor } from "./game-admin";

export const metadata: Metadata = { title: "Game Updates · morale.gg" };
export const dynamic = "force-dynamic";

export default async function AdminGamePage() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();
  const versions = await listGameVersionsForAdmin();
  const sorted = [...versions].sort((a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime());
  const current = sorted[0];

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Website administration</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Game Updates</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Manage update boundaries and version-specific scoreboard layouts. Numeric values remain independent observations; Tickets is not derived from these definitions.
        </p>
      </div>

      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Create Game Update</h2>
        <form action={createGameVersionAction} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Name<input name="name" required className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
          <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Short label<input name="shortLabel" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
          <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Effective date<input name="effectiveAt" required type="date" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
          <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted sm:col-span-2">Notes<textarea name="description" rows={2} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
          <button type="submit" className="w-fit rounded bg-gold px-3 py-2 text-sm font-bold text-gold-ink sm:col-span-2">Create</button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-white">Updates</h2>
        {sorted.map((version) => (
          <article key={version.id} className="rounded-[10px] border border-edge bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold text-white">{version.name}</h3>
              <span className="text-xs uppercase tracking-wide text-muted">
                {version.id === current?.id ? "Current" : "Historical"} · {version.effectiveAt.toISOString().slice(0, 10)}
              </span>
            </div>
            <GameVersionEditor
              version={version}
              previewAction={previewGameVersionBoundaryAction}
              updateAction={updateGameVersionAction}
            />

            <h4 className="mt-5 text-sm font-bold text-white">Scoreboard definitions</h4>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase text-muted"><tr><th className="px-2 py-2">Label</th><th className="px-2 py-2">Key</th><th className="px-2 py-2">Values</th><th className="px-2 py-2">Separator</th><th className="px-2 py-2">Order</th><th className="px-2 py-2">Active</th></tr></thead>
                <tbody>
                  {version.statDefinitions.map((definition) => (
                    <tr key={definition.id} className="border-t border-edge">
                      <td className="px-2 py-2">{definition.label}</td>
                      <td className="px-2 py-2 font-mono text-xs">{definition.key}</td>
                      <td className="px-2 py-2">{definition.valueCount}</td>
                      <td className="px-2 py-2">{definition.separator ?? "—"}</td>
                      <td className="px-2 py-2">{definition.sortOrder}</td>
                      <td className="px-2 py-2">{definition.active ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 space-y-2">
              {version.statDefinitions.map((definition) => (
                <form key={definition.id} action={upsertGameStatDefinitionAction} className="grid gap-2 rounded border border-edge p-3 sm:grid-cols-[1fr_1fr_80px_100px_90px_100px_auto]">
                  <input type="hidden" name="definitionId" value={definition.id} />
                  <input type="hidden" name="gameVersionId" value={version.id} />
                  <input type="hidden" name="key" value={definition.key} />
                  <label className="text-xs text-muted">Label<input name="label" required defaultValue={definition.label} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground" /></label>
                  <label className="text-xs text-muted">Separator<input name="separator" defaultValue={definition.separator ?? ""} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground" /></label>
                  <label className="text-xs text-muted">Values<input name="valueCount" required type="number" min="1" max="8" defaultValue={definition.valueCount} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground" /></label>
                  <label className="text-xs text-muted">Order<input name="displayOrder" required type="number" min="0" defaultValue={definition.sortOrder} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground" /></label>
                  <label className="text-xs text-muted">Notes<input name="notes" defaultValue={definition.notes ?? ""} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground" /></label>
                  <label className="text-xs text-muted">State<select name="active" defaultValue={definition.active ? "true" : "false"} className="mt-1 w-full rounded border border-edge bg-surface-2 px-2 py-1 text-sm text-foreground"><option value="true">Active</option><option value="false">Deprecated</option></select></label>
                  <button type="submit" className="self-end rounded border border-edge-strong px-3 py-2 text-xs font-bold">Save</button>
                </form>
              ))}
            </div>

            <form action={upsertGameStatDefinitionAction} className="mt-3 grid gap-3 rounded border border-edge p-4 sm:grid-cols-3">
              <input type="hidden" name="gameVersionId" value={version.id} />
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Key<input name="key" required pattern="[a-z][a-z0-9_]*" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Label<input name="label" required className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Value count<input name="valueCount" required type="number" min="1" max="8" defaultValue="1" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Separator<input name="separator" defaultValue="" className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Display order<input name="displayOrder" required type="number" min="0" defaultValue={version.statDefinitions.length} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <label className="flex flex-col gap-1 text-xs font-bold uppercase text-muted">Notes<textarea name="notes" rows={2} className="rounded border border-edge bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
              <input type="hidden" name="active" value="true" />
              <button type="submit" className="w-fit rounded border border-edge-strong px-3 py-2 text-sm font-bold sm:col-span-3">Add statistic</button>
            </form>
          </article>
        ))}
      </section>
    </main>
  );
}
