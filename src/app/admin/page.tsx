import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { isStagingAccessEnabled } from "@/lib/staging-access";
import { isStagingMaintenanceEnabled } from "@/lib/staging-maintenance";
import { prisma } from "@/lib/prisma";
import { formatLastActive, getOnlineUsers } from "@/lib/presence";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

import { DatabaseMaintenance } from "./database-maintenance";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Website administration · morale.gg",
};

export default async function AdminOverviewPage() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const [rootNationCount, userCount, onlineUsers] = await Promise.all([
    prisma.rootUnit.count(),
    prisma.user.count(),
    getOnlineUsers(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Website administration</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Admin Dashboard</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Platform-level administration for morale.gg. Website-administrator status is granted by
          deployment configuration only; it is separate from Unit-scoped roles such as Commander or
          Manager.
        </p>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-[10px] border border-edge bg-surface p-5">
          <dt className="text-xs uppercase tracking-[0.08em] text-muted">Root Nations</dt>
          <dd className="mt-1 text-3xl font-extrabold text-white">{rootNationCount}</dd>
        </div>
        <div className="rounded-[10px] border border-edge bg-surface p-5">
          <dt className="text-xs uppercase tracking-[0.08em] text-muted">Website accounts</dt>
          <dd className="mt-1 text-3xl font-extrabold text-white">{userCount}</dd>
        </div>
      </dl>
      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold text-white">Online Users</h2>
          <span className="text-sm text-muted">{onlineUsers.length} online</span>
        </div>
        {onlineUsers.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No recently active authenticated users.</p>
        ) : (
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-[0.08em] text-muted">
              <tr><th className="py-2">Name</th><th className="py-2">Last Active</th></tr>
            </thead>
            <tbody>
              {onlineUsers.map((user) => (
                <tr key={user.id} className="border-t border-edge">
                  <td className="py-2 text-white">{user.name || "Unnamed user"}</td>
                  <td className="py-2 text-muted">{formatLastActive(user.lastSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <div className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Platform / Nation Administration</h2>
        <ul className="mt-3 flex flex-col gap-2 text-sm">
          <li>
            <Link href="/admin/root-nations" className="font-bold text-gold hover:underline">
              Root Nations
            </Link>
            <span className="ml-2 text-muted">View existing Root Nations and bootstrap new ones.</span>
          </li>
          <li>
            <Link href="/admin/game" className="font-bold text-gold hover:underline">
              Game Updates
            </Link>
            <span className="ml-2 text-muted">Manage update boundaries and scoreboard stat layouts.</span>
          </li>
        </ul>
      </div>
      {isStagingAccessEnabled() && (
        <section className="rounded-[10px] border border-edge bg-surface p-5">
          <h2 className="text-lg font-bold text-white">Staging</h2>
          <Link href="/admin/staging" className="mt-3 inline-block text-sm font-bold text-gold hover:underline">
            Staging Access Management
          </Link>
          <p className="mt-1 text-sm text-muted">Temporary access codes for the Staging gateway.</p>
        </section>
      )}
      {isStagingMaintenanceEnabled() && (
        <section className="rounded-[10px] border border-edge bg-surface p-5">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Staging Environment Only</p>
          <h2 className="mt-1 text-lg font-bold text-white">Database Maintenance</h2>
          <p className="mt-2 max-w-3xl text-sm text-muted">
            Wipe Staging application/demo data or restore the minimal synthetic demo dataset. Auth
            users, Staging access grants, the schema, and migration history are always preserved.
            These controls are unavailable outside the Staging environment.
          </p>
          <div className="mt-4">
            <DatabaseMaintenance />
          </div>
        </section>
      )}
    </div>
  );
}
