import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { isStagingAccessEnabled } from "@/lib/staging-access";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Website administration · morale.gg",
};

export default async function AdminOverviewPage() {
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const [rootNationCount, userCount] = await Promise.all([
    prisma.rootUnit.count(),
    prisma.user.count(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Website administration</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Platform overview</h1>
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
      <div className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Administration modules</h2>
        <ul className="mt-3 flex flex-col gap-2 text-sm">
          <li>
            <Link href="/admin/root-nations" className="font-bold text-gold hover:underline">
              Root Nations
            </Link>
            <span className="ml-2 text-muted">View existing Root Nations and bootstrap new ones.</span>
          </li>
          {isStagingAccessEnabled() && (
            <li>
              <Link href="/staging-admin" className="font-bold text-gold hover:underline">
                Staging Access Management
              </Link>
              <span className="ml-2 text-muted">
                Staging-only: temporary access codes for the Staging gateway.
              </span>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
