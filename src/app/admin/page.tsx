import type { Metadata } from "next";
import Link from "next/link";

import { requireCommunityAuthority } from "@/modules/community-administration/server/authorization";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Community administration · morale.gg" };

export default async function AdminOverviewPage() {
  await requireCommunityAuthority();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Community administration</p>
        <h1 className="mt-1 text-2xl font-extrabold text-white">Admin Dashboard</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Player moderation and integrity decisions for morale.gg.
        </p>
      </div>
      <section className="rounded-[10px] border border-edge bg-surface p-5">
        <h2 className="text-lg font-bold text-white">Moderation modules</h2>
        <Link href="/admin/blacklist" className="mt-3 inline-block rounded bg-gold px-4 py-2 text-sm font-bold text-gold-ink">Blacklist Management</Link>
      </section>
    </div>
  );
}
