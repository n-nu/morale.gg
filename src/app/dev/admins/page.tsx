import type { Metadata } from "next";

import { prisma } from "@/lib/prisma";
import { requireDeveloperAuthority } from "@/modules/community-administration/server/authorization";
import {
  listCommunityAdministratorHistory,
  listCommunityAdministrators,
} from "@/modules/community-administration/server/queries";
import {
  appointCommunityAdministratorAction,
  changeCommunityAdministratorRankAction,
  revokeCommunityAdministratorAction,
} from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Community Administrators · morale.gg" };

export default async function CommunityAdministratorsPage() {
  await requireDeveloperAuthority();
  const [administrators, history, users] = await Promise.all([
    listCommunityAdministrators(),
    listCommunityAdministratorHistory(),
    prisma.user.findMany({
      orderBy: [{ name: "asc" }, { email: "asc" }, { id: "asc" }],
      select: { id: true, name: true, email: true },
      take: 500,
    }),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Developer only</p><h1 className="mt-1 text-2xl font-extrabold text-white">Community Administrators</h1></div>
      <form action={appointCommunityAdministratorAction} className="grid gap-3 rounded-[10px] border border-edge bg-surface p-5 sm:grid-cols-4">
        <label className="text-xs font-bold uppercase text-muted sm:col-span-2">Website User
          <select name="userId" required className="mt-1 w-full rounded border border-edge-strong bg-surface-2 px-3 py-2 text-sm normal-case text-foreground">
            <option value="">Select user</option>
            {users.map((user) => <option key={user.id} value={user.id}>{user.name || user.email || user.id}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold uppercase text-muted">Rank<input name="rank" type="number" min="0" step="1" required defaultValue="0" className="mt-1 w-full rounded border border-edge-strong bg-surface-2 px-3 py-2 text-sm text-foreground" /></label>
        <label className="text-xs font-bold uppercase text-muted sm:col-span-3">Private reason<input name="reason" required maxLength={2000} className="mt-1 w-full rounded border border-edge-strong bg-surface-2 px-3 py-2 text-sm normal-case text-foreground" /></label>
        <button className="self-end rounded bg-gold px-3 py-2 text-sm font-bold text-gold-ink">Appoint</button>
      </form>
      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Active assignments</h2>
        <div className="mt-3 space-y-2">
          {administrators.map((admin) => (
            <div key={admin.id} className="grid gap-2 border-t border-edge pt-3 sm:grid-cols-[1fr_100px_1fr_auto]">
              <span className="text-sm text-white">{admin.user.name || admin.user.email || admin.user.id}</span>
              <form action={changeCommunityAdministratorRankAction} className="flex gap-2">
                <input type="hidden" name="userId" value={admin.userId} />
                <input name="rank" type="number" min="0" required defaultValue={admin.rank} className="w-20 rounded border border-edge bg-surface-2 px-2 py-1 text-sm" />
                <input name="reason" required placeholder="Reason" className="min-w-32 rounded border border-edge bg-surface-2 px-2 py-1 text-sm" />
                <button className="rounded border border-edge-strong px-2 text-xs font-bold">Save rank</button>
              </form>
              <form action={revokeCommunityAdministratorAction} className="flex gap-2 sm:col-start-4">
                <input type="hidden" name="userId" value={admin.userId} />
                <input name="reason" required placeholder="Revocation reason" className="min-w-36 rounded border border-edge bg-surface-2 px-2 py-1 text-sm" />
                <button className="rounded border border-red-700 px-2 text-xs font-bold text-red-300">Revoke</button>
              </form>
            </div>
          ))}
          {administrators.length === 0 && <p className="text-sm text-muted">No active Community Administrators.</p>}
        </div>
      </section>
      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Appointment history</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {history.map((entry) => <li key={entry.id} className="border-t border-edge pt-2"><span className="text-white">{entry.actionType}</span><span className="ml-2 text-muted">{entry.createdAt.toISOString()}</span><p className="text-muted">{entry.reason}</p></li>)}
        </ul>
      </section>
    </main>
  );
}
