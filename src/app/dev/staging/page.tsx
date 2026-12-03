import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isStagingAccessEnabled } from "@/lib/staging-access";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUserId, isWebsiteAdmin } from "@/lib/website-admin";

import { CreateStagingGrantForm, DeleteStagingGrantForm, RevokeStagingGrantForm } from "./grant-admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staging access administration · morale.gg",
};

export default async function StagingAdminPage() {
  if (!isStagingAccessEnabled()) notFound();
  const userId = await getAuthenticatedUserId();
  if (!userId || !isWebsiteAdmin({ id: userId })) notFound();

  const grants = await prisma.stagingAccessGrant.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Staging only</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Staging access grants</h1>
      </div>
      <CreateStagingGrantForm />
      <div className="overflow-hidden rounded-[10px] border border-edge bg-surface">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-edge text-xs uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="px-4 py-3">Label</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Expires</th>
              <th className="px-4 py-3">Redemptions</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {grants.map((grant) => (
              <tr key={grant.id} className="border-b border-edge last:border-0">
                <td className="px-4 py-3 text-white">{grant.label}</td>
                <td className="px-4 py-3 text-muted">{grant.createdAt.toISOString().slice(0, 10)}</td>
                <td className="px-4 py-3 text-muted">{grant.expiresAt.toISOString().slice(0, 10)}</td>
                <td className="px-4 py-3 text-muted">
                  {grant.redemptionCount}{grant.maxRedemptions === null ? "" : ` / ${grant.maxRedemptions}`}
                </td>
                <td className="px-4 py-3 text-muted">
                  {grant.revokedAt ? "Revoked" : grant.expiresAt <= new Date() ? "Expired" : "Active"}
                </td>
                <td className="px-4 py-3">
                  {grant.revokedAt
                    ? <DeleteStagingGrantForm grantId={grant.id} />
                    : <RevokeStagingGrantForm grantId={grant.id} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
