import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { isStagingAccessEnabled, isStagingAccessRequired } from "@/lib/staging-access";
import { isCurrentUserWebsiteAdmin } from "@/lib/website-admin";

import { signInStagingDeveloperAction } from "./actions";
import { RedeemStagingAccessForm } from "./redeem-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Staging access · morale.gg",
};

export default async function StagingAccessPage() {
  if (!isStagingAccessEnabled()) notFound();
  if (!(await isStagingAccessRequired())) redirect("/");
  if (await isCurrentUserWebsiteAdmin()) redirect("/");

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-12">
      <div className="rounded-[10px] border border-edge bg-surface p-6">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-gold">Private testing environment</p>
        <h1 className="mt-2 text-2xl font-extrabold text-white">Staging access</h1>
        <p className="mt-2 text-sm text-muted">
          This deployment is restricted to authorized testers.
        </p>
        <RedeemStagingAccessForm />
        <div className="mt-6 border-t border-edge pt-6">
          <p className="text-sm text-muted">
            Developers can sign in with Google without an access code. Other accounts,
            including Community Administrators, still need a valid access code.
          </p>
          <form action={signInStagingDeveloperAction} className="mt-3">
            <button type="submit" className="rounded border border-edge px-4 py-2 text-sm font-bold text-white hover:border-gold">
              Sign in with Google
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
