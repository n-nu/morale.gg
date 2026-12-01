import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isStagingAccessEnabled } from "@/lib/staging-access";

import { RedeemStagingAccessForm } from "./redeem-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staging access · morale.gg",
};

export default function StagingAccessPage() {
  if (!isStagingAccessEnabled()) notFound();

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="rounded-[10px] border border-edge bg-surface p-6">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Private testing environment</p>
        <h1 className="mt-2 text-2xl font-extrabold text-white">Staging access</h1>
        <p className="mt-2 text-sm text-muted">
          This deployment is restricted to authorized testers.
        </p>
        <RedeemStagingAccessForm />
      </div>
    </div>
  );
}
