import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";
import { isStagingAccessEnabled, isStagingAccessRequired } from "@/lib/staging-access";
import { isStagingMaintenanceEnabled } from "@/lib/staging-maintenance";
import { prisma } from "@/lib/prisma";

import { setStagingAccessEnabledAction } from "./staging-access-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Developer administration · morale.gg" };

export default async function DeveloperDashboard() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();
  const staging = isStagingAccessEnabled();
  const [rootNationCount, userCount, stagingAccessRequired] = await Promise.all([
    prisma.rootUnit.count(),
    prisma.user.count(),
    isStagingAccessRequired(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Developer only</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Developer Dashboard</h1>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {[
          ["Root Nations", rootNationCount],
          ["Website accounts", userCount],
          ["Community modules", 1],
        ].map(([label, count]) => (
          <div key={String(label)} className="rounded-[10px] border border-edge bg-surface p-5">
            <dt className="text-xs uppercase tracking-[0.08em] text-muted">{label}</dt>
            <dd className="mt-1 text-3xl font-extrabold text-white">{count}</dd>
          </div>
        ))}
      </dl>
      {staging && (
        <section className="rounded-[10px] border border-edge bg-surface p-5" aria-labelledby="staging-access-heading">
          <h2 id="staging-access-heading" className="text-lg font-bold text-white">Staging access-code gateway</h2>
          <p role="status" className="mt-2 text-sm font-bold text-gold">
            {stagingAccessRequired ? "Enabled" : "Disabled"}
          </p>
          <p className="mt-2 text-sm text-muted">
            When disabled, anyone can browse Staging without an access code. Google
            authentication and application permissions still apply. Developers remain
            code-exempt when the gateway is enabled.
          </p>
          <form action={setStagingAccessEnabledAction} className="mt-4">
            <input type="hidden" name="enabled" value={String(!stagingAccessRequired)} />
            <button type="submit" className="rounded border border-edge px-4 py-2 text-sm font-bold text-white hover:border-gold">
              {stagingAccessRequired ? "Disable access-code requirement" : "Enable access-code requirement"}
            </button>
          </form>
        </section>
      )}
      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Platform tools</h2>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <li><Link className="font-bold text-gold hover:underline" href="/dev/admins">Community Administrators</Link></li>
          <li><Link className="font-bold text-gold hover:underline" href="/dev/root-nations">Root Nations</Link></li>
          <li><Link className="font-bold text-gold hover:underline" href="/dev/game">Game Updates</Link></li>
          {staging && <li><Link className="font-bold text-gold hover:underline" href="/dev/staging">Staging Access</Link></li>}
          {isStagingMaintenanceEnabled() && <li><span className="text-muted">Staging Maintenance remains available in this Developer area.</span></li>}
        </ul>
      </section>
    </div>
  );
}
