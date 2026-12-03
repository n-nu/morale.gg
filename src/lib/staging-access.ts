import "server-only";

import { randomBytes, createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  getDeploymentEnvironment as getDeploymentEnvironmentImpl,
  getRuntimeDeploymentEnvironment,
  isStagingAccessEnabled as isStagingAccessEnabledImpl,
  type DeploymentEnvironment,
} from "@/lib/deployment";

export const STAGING_ACCESS_COOKIE = "morale_staging_access";
export const STAGING_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

type StagingEnvironment = Record<string, string | undefined>;

export function getDeploymentEnvironment(environment?: StagingEnvironment): DeploymentEnvironment {
  return getDeploymentEnvironmentImpl(environment ?? getRuntimeDeploymentEnvironment());
}

export function isStagingAccessEnabled(environment?: StagingEnvironment): boolean {
  return isStagingAccessEnabledImpl(environment ?? getRuntimeDeploymentEnvironment());
}

export async function isStagingAccessRequired(): Promise<boolean> {
  if (!isStagingAccessEnabled()) return false;
  const settings = await prisma.stagingAccessSettings.findUnique({
    where: { id: "staging" },
    select: { enabled: true },
  });
  return settings?.enabled ?? true;
}

export function isProductionEnvironment(environment?: StagingEnvironment): boolean {
  return getDeploymentEnvironment(environment) === "production";
}

export function normalizeStagingCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, "");
}

export function formatStagingCode(code: string): string {
  const normalized = normalizeStagingCode(code);
  return normalized.match(/.{1,4}/g)?.join("-") ?? normalized;
}

function secretForPurpose(purpose: "code" | "session", environment: StagingEnvironment = process.env): string {
  const preferred = purpose === "code"
    ? environment.STAGING_ACCESS_CODE_SECRET
    : environment.STAGING_ACCESS_SESSION_SECRET;
  const fallback = purpose === "code"
    ? environment.AUTH_SECRET
    : environment.AUTH_SECRET;
  const secret = preferred ?? fallback;
  if (secret) return secret;
  if (environment.NODE_ENV === "production") {
    throw new Error("Staging access secret is not configured.");
  }
  return "morale-local-staging-access-development-secret";
}

export function hashStagingCode(code: string, environment: StagingEnvironment = process.env): string {
  return createHmac("sha256", secretForPurpose("code", environment))
    .update(normalizeStagingCode(code))
    .digest("hex");
}

export function hashStagingSessionToken(token: string, environment: StagingEnvironment = process.env): string {
  return createHmac("sha256", secretForPurpose("session", environment))
    .update(token)
    .digest("hex");
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateStagingCode(): string {
  const bytes = randomBytes(12);
  let code = "";
  for (let index = 0; index < 12; index += 1) {
    code += CODE_ALPHABET[bytes[index] % CODE_ALPHABET.length];
  }
  return formatStagingCode(code);
}

export function getStagingSessionExpiresAt(grantExpiresAt: Date, now = new Date()): Date {
  const lifetimeExpiresAt = new Date(now.getTime() + STAGING_SESSION_MAX_AGE_MS);
  return lifetimeExpiresAt < grantExpiresAt ? lifetimeExpiresAt : grantExpiresAt;
}

export function logStagingSecurityEvent(
  event:
    | "gateway.enabled"
    | "gateway.disabled"
    | "grant.created"
    | "grant.revoked"
    | "grant.deleted"
    | "redemption.succeeded"
    | "redemption.failed"
    | "redemption.expired"
    | "redemption.revoked"
    | "redemption.rate_limited",
  details: Record<string, string | number | boolean> = {},
): void {
  const record = { event, ...details };
  if (event === "redemption.failed" || event === "redemption.expired" || event === "redemption.revoked" || event === "redemption.rate_limited") {
    console.warn(JSON.stringify(record));
  } else {
    console.info(JSON.stringify(record));
  }
}

const redemptionAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkStagingRedemptionRateLimit(
  key: string,
  now = Date.now(),
  limit = 10,
  windowMs = 10 * 60 * 1000,
): boolean {
  const existing = redemptionAttempts.get(key);
  if (!existing || existing.resetAt <= now) {
    redemptionAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= limit) return false;
  existing.count += 1;
  return true;
}

export async function createStagingGrant(input: {
  label: string;
  expiresAt: Date;
  maxRedemptions: number | null;
  createdByUserId: string;
}): Promise<{ grant: Awaited<ReturnType<typeof prisma.stagingAccessGrant.create>>; plaintextCode: string }> {
  const plaintextCode = generateStagingCode();
  const grant = await prisma.stagingAccessGrant.create({
    data: {
      codeHash: hashStagingCode(plaintextCode),
      label: input.label,
      expiresAt: input.expiresAt,
      maxRedemptions: input.maxRedemptions,
      createdByUserId: input.createdByUserId,
    },
  });
  return { grant, plaintextCode };
}

export type RedemptionResult =
  | { ok: true; expiresAt: Date; token: string }
  | { ok: false; reason: "invalid" | "expired" | "revoked" | "limit" };

export async function redeemStagingCode(
  plaintextCode: string,
  now = new Date(),
): Promise<RedemptionResult> {
  const codeHash = hashStagingCode(plaintextCode);
  return prisma.$transaction(async (tx) => {
    const grant = await tx.stagingAccessGrant.findUnique({ where: { codeHash } });
    if (!grant) return { ok: false as const, reason: "invalid" as const };
    if (grant.revokedAt !== null) return { ok: false as const, reason: "revoked" as const };
    if (grant.expiresAt <= now) return { ok: false as const, reason: "expired" as const };
    if (grant.maxRedemptions !== null && grant.redemptionCount >= grant.maxRedemptions) {
      return { ok: false as const, reason: "limit" as const };
    }

    const where = grant.maxRedemptions === null
      ? { id: grant.id, revokedAt: null, expiresAt: { gt: now } }
      : {
          id: grant.id,
          revokedAt: null,
          expiresAt: { gt: now },
          redemptionCount: { lt: grant.maxRedemptions },
        };
    const update = await tx.stagingAccessGrant.updateMany({
      where,
      data: { redemptionCount: { increment: 1 }, },
    });
    if (update.count !== 1) return { ok: false as const, reason: "limit" as const };

    const token = randomBytes(32).toString("base64url");
    const expiresAt = getStagingSessionExpiresAt(grant.expiresAt, now);
    await tx.stagingAccessSession.create({
      data: {
        grantId: grant.id,
        sessionTokenHash: hashStagingSessionToken(token),
        expiresAt,
      },
    });

    return { ok: true, expiresAt, token };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function hasValidStagingAccessSession(
  token: string | undefined,
  now = new Date(),
): Promise<boolean> {
  if (!token) return false;
  const session = await prisma.stagingAccessSession.findUnique({
    where: { sessionTokenHash: hashStagingSessionToken(token) },
    include: { grant: true },
  });
  if (!session) return false;
  return (
    session.expiresAt > now &&
    session.grant.expiresAt > now &&
    session.grant.revokedAt === null
  );
}
