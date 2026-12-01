import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { prisma } from "@/lib/prisma";

test("the /admin overview enforces authentication and the website-admin allowlist in every environment", async (t) => {
  const require = createRequire(import.meta.url);
  const environment = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
    WEBSITE_ADMIN_USER_IDS: process.env.WEBSITE_ADMIN_USER_IDS,
  };
  let userId: string | null = null;
  const notFound = new Error("Not Found");

  // Replace only authentication and framework boundaries, retaining the real allowlist check.
  for (const [path, exports] of [
    ["next/navigation", { notFound: () => { throw notFound; } }],
    ["next/link", { default: () => null }],
    ["@/auth", { auth: async () => userId === null ? null : { user: { id: userId } } }],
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

  let reads = 0;
  const counters = [
    [prisma.rootUnit, prisma.rootUnit.count],
    [prisma.user, prisma.user.count],
  ] as const;
  for (const [model] of counters) {
    Object.defineProperty(model, "count", {
      configurable: true,
      value: async () => { reads += 1; return 0; },
    });
  }
  const originalFindMany = prisma.session.findMany;
  Object.defineProperty(prisma.session, "findMany", {
    configurable: true, value: async () => { reads += 1; return []; },
  });
  t.after(() => {
    Object.defineProperty(prisma.session, "findMany", { configurable: true, value: originalFindMany });
    for (const [model, original] of counters) {
      Object.defineProperty(model, "count", { configurable: true, value: original });
    }
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const { default: AdminOverviewPage } = await import("./page");
  Object.assign(process.env, {
    APP_ENV: "staging", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true",
    WEBSITE_ADMIN_USER_IDS: "admin-1",
  });
  for (userId of [null, "", "other-user"]) {
    await assert.rejects(AdminOverviewPage(), (error) => error === notFound);
  }
  assert.equal(reads, 0);

  userId = "admin-1";
  for (const value of ["", "admin-1,", '"admin-1"', '["admin-1"]']) {
    process.env.WEBSITE_ADMIN_USER_IDS = value;
    await assert.rejects(AdminOverviewPage(), (error) => error === notFound);
  }
  assert.equal(reads, 0);

  process.env.WEBSITE_ADMIN_USER_IDS = " admin-1, admin-2 ";
  assert.ok(await AdminOverviewPage());
  assert.equal(reads, 3);

  // Unlike /admin/staging, /admin is ordinary application functionality:
  // website-admin authorization is required, but no Staging flag gates it.
  process.env.VERCEL_ENV = "production";
  delete process.env.STAGING_ACCESS_ENABLED;
  process.env.APP_ENV = "production";
  assert.ok(await AdminOverviewPage());
  assert.equal(reads, 6);
});
