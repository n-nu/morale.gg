import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { prisma } from "@/lib/prisma";

test("only Staging website admins can delete revoked grants, cascading their sessions", async (t) => {
  const require = createRequire(import.meta.url);
  const originalEnv = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
    WEBSITE_ADMIN_USER_IDS: process.env.WEBSITE_ADMIN_USER_IDS,
  };
  const id = randomUUID();
  const adminId = `admin-${id}`;
  let userId: string | null = adminId;
  const notFound = new Error("Not Found");
  for (const [path, exports] of [
    ["next/navigation", { notFound: () => { throw notFound; } }],
    ["next/cache", { revalidatePath: () => {} }],
    ["@/auth", { auth: async () => userId && { user: { id: userId } } }],
  ] as const) {
    const resolved = require.resolve(path);
    const previous = require.cache[resolved];
    const replacement = new Module(resolved);
    replacement.exports = exports;
    require.cache[resolved] = replacement;
    t.after(() => {
      if (previous) require.cache[resolved] = previous;
      else delete require.cache[resolved];
    });
  }
  Object.assign(process.env, {
    APP_ENV: "staging", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true",
    WEBSITE_ADMIN_USER_IDS: adminId,
  });
  await prisma.user.create({ data: { id: adminId, name: "Admin" } });
  const active = await prisma.stagingAccessGrant.create({
    data: { codeHash: `active-${id}`, label: "Active", expiresAt: new Date(Date.now() + 60_000), createdByUserId: adminId },
  });
  const revoked = await prisma.stagingAccessGrant.create({
    data: { codeHash: `revoked-${id}`, label: "Revoked", expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date(), createdByUserId: adminId },
  });
  await prisma.stagingAccessSession.create({
    data: { grantId: revoked.id, sessionTokenHash: `session-${id}`, expiresAt: new Date(Date.now() + 60_000) },
  });
  t.after(async () => {
    await prisma.stagingAccessGrant.deleteMany({ where: { createdByUserId: adminId } });
    await prisma.user.delete({ where: { id: adminId } });
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { deleteStagingGrantAction } = await import("./actions");
  const form = (grantId: string) => {
    const data = new FormData();
    data.set("grantId", grantId);
    return data;
  };

  await assert.rejects(deleteStagingGrantAction(form(active.id)), /Only an existing revoked grant/);
  userId = "ordinary-user";
  await assert.rejects(deleteStagingGrantAction(form(revoked.id)), (error) => error === notFound);
  userId = adminId;
  process.env.VERCEL_ENV = "production";
  await assert.rejects(deleteStagingGrantAction(form(revoked.id)), (error) => error === notFound);
  process.env.VERCEL_ENV = "preview";
  assert.ok(await prisma.stagingAccessGrant.findUnique({ where: { id: revoked.id } }));
  await deleteStagingGrantAction(form(revoked.id));
  const grants = await prisma.stagingAccessGrant.findMany({ where: { createdByUserId: adminId } });
  assert.deepEqual(grants.map((grant) => grant.id), [active.id]);
  assert.equal(await prisma.stagingAccessSession.count({ where: { grantId: revoked.id } }), 0);
  assert.ok(await prisma.user.findUnique({ where: { id: adminId } }));
  await assert.rejects(deleteStagingGrantAction(form(revoked.id)), /Only an existing revoked grant/);
});
