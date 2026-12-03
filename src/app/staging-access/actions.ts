"use server";

import { headers } from "next/headers";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";

import {
  checkStagingRedemptionRateLimit,
  isStagingAccessEnabled,
  logStagingSecurityEvent,
  normalizeStagingCode,
  redeemStagingCode,
  STAGING_ACCESS_COOKIE,
} from "@/lib/staging-access";

export type RedeemStagingResult = { error: string | null };

export async function signInStagingDeveloperAction(): Promise<void> {
  if (!isStagingAccessEnabled()) notFound();

  const { signIn } = await import("@/auth");
  await signIn("google", { redirectTo: "/staging-access" });
}

export async function redeemStagingAccessAction(
  _previous: RedeemStagingResult,
  formData: FormData,
): Promise<RedeemStagingResult> {
  if (!isStagingAccessEnabled()) notFound();

  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = forwarded || requestHeaders.get("x-real-ip") || "unknown";
  if (!checkStagingRedemptionRateLimit(key)) {
    logStagingSecurityEvent("redemption.rate_limited", { keyPrefix: key.slice(0, 8) });
    return { error: "Invalid or unavailable access code." };
  }

  const submitted = formData.get("code");
  const normalized = typeof submitted === "string" ? normalizeStagingCode(submitted) : "";
  if (normalized.length < 12) {
    logStagingSecurityEvent("redemption.failed");
    return { error: "Invalid or unavailable access code." };
  }

  const result = await redeemStagingCode(normalized);
  if (result.ok) {
    logStagingSecurityEvent("redemption.succeeded");
    const cookieStore = await cookies();
    cookieStore.set(STAGING_ACCESS_COOKIE, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
    redirect("/");
  }
  if (result.reason === "expired") logStagingSecurityEvent("redemption.expired");
  else if (result.reason === "revoked") logStagingSecurityEvent("redemption.revoked");
  else logStagingSecurityEvent("redemption.failed");
  return { error: "Invalid or unavailable access code." };
}
