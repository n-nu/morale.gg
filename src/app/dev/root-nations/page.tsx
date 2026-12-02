import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { listRootNations } from "@/modules/units/server/root-nations";

import { CreateRootNationForm } from "./create-root-nation-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Root Nations · Website administration · morale.gg",
};

export default async function AdminRootNationsPage() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const nations = await listRootNations();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">
          <Link href="/dev" className="hover:underline">Developer administration</Link>
        </p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Root Nations</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          A Root Nation is a top-level Unit that anchors its own hierarchy. Each Nation has exactly
          one current Commander — the account bootstrapped here — who manages it through the normal
          Unit management pages.
        </p>
      </div>
      <CreateRootNationForm />
      <div className="overflow-hidden rounded-[10px] border border-edge bg-surface">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-edge text-xs uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="px-4 py-3">Nation</th>
              <th className="px-4 py-3">Commander</th>
              <th className="px-4 py-3">Units</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {nations.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-muted">No Root Nations exist yet.</td>
              </tr>
            )}
            {nations.map((nation) => (
              <tr key={nation.id} className="border-b border-edge last:border-0">
                <td className="px-4 py-3 font-bold text-white">{nation.name}</td>
                <td className="px-4 py-3 text-muted">
                  {nation.commander.name ?? nation.commander.id}
                  {nation.commander.email ? ` (${nation.commander.email})` : ""}
                </td>
                <td className="px-4 py-3 text-muted">{nation.unitCount}</td>
                <td className="px-4 py-3 text-muted">{nation.createdAt.toISOString().slice(0, 10)}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/units/${encodeURIComponent(nation.id)}`}
                    className="font-bold text-gold hover:underline"
                  >
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
