import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";

test("staging maintenance actions enforce website-admin authorization, Staging-only execution, and server-side confirmation", async (t) => {
  const require = createRequire(import.meta.url);
  const environment = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
    WEBSITE_ADMIN_USER_IDS: process.env.WEBSITE_ADMIN_USER_IDS,
    DEMO_SEED_MANAGER_USER_ID: process.env.DEMO_SEED_MANAGER_USER_ID,
  };
  let userId: string | null = null;
  const notFound = new Error("Not Found");
  let wipeTransactions = 0;
  let reseedCalls = 0;
  const revalidatedPaths: string[] = [];

  // A generic no-op database: every model supports the delete/count/find
  // surface the wipe uses, so authorization and confirmation handling can be
  // tested without touching any real database.
  const fakeTx = new Proxy({} as Record<string, unknown>, {
    get(_target, property) {
      if (property === "$executeRaw") return async () => 0;
      return new Proxy({}, {
        get(_model, method) {
          if (method === "deleteMany") return async () => ({ count: 1 });
          if (method === "findMany") return async () => [];
          if (method === "count") return async () => 1;
          return async () => null;
        },
      });
    },
  });
  const fakePrisma = {
    $transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      wipeTransactions += 1;
      return run(fakeTx);
    },
  };
  const fakeSeedSummary = {
    counts: { nations: { created: 1, reused: 0 }, players: { created: 10, reused: 0 } },
    managerAssigned: false,
  };

  // Replace only authentication, framework, and database boundaries; the real
  // allowlist and Staging-maintenance environment gate stay in effect.
  for (const [path, exports] of [
    ["next/navigation", { notFound: () => { throw notFound; } }],
    ["next/cache", { revalidatePath: (path: string) => { revalidatedPaths.push(path); } }],
    ["@/auth", { auth: async () => (userId === null ? null : { user: { id: userId } }) }],
    ["@/lib/prisma", { prisma: fakePrisma }],
    ["../../../prisma/minimal-demo-seed", {
      seedMinimalDemoData: async () => { reseedCalls += 1; return fakeSeedSummary; },
    }],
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
  t.after(() => {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const { wipeStagingDataAction, reseedDemoDataAction } = await import("./maintenance-actions");
  const wipeInitial = { error: null, summary: null };
  const confirmedForm = () => {
    const form = new FormData();
    form.set("confirmation", "WIPE STAGING");
    return form;
  };

  process.env.WEBSITE_ADMIN_USER_IDS = "admin-1";
  delete process.env.DEMO_SEED_MANAGER_USER_ID;

  await t.test("non-admin identities are rejected in Staging", async () => {
    process.env.APP_ENV = "staging";
    delete process.env.VERCEL_ENV;
    delete process.env.STAGING_ACCESS_ENABLED;
    // Anonymous, empty, ordinary user, and Unit Commander/Manager identities:
    // only the WEBSITE_ADMIN_USER_IDS allowlist grants access, so any
    // non-allowlisted user is rejected regardless of Unit-scoped authority.
    for (userId of [null, "", "normal-user", "unit-commander", "unit-manager"]) {
      await assert.rejects(wipeStagingDataAction(wipeInitial, confirmedForm()), (error) => error === notFound);
      await assert.rejects(reseedDemoDataAction(), (error) => error === notFound);
    }
    assert.equal(wipeTransactions, 0);
    assert.equal(reseedCalls, 0);
  });

  await t.test("even a website admin cannot run maintenance outside Staging", async () => {
    userId = "admin-1";
    for (const env of [
      { APP_ENV: "production" },
      { APP_ENV: "staging", VERCEL_ENV: "production" },
      { VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" },
      // The gateway flag alone must never enable destructive maintenance.
      { STAGING_ACCESS_ENABLED: "true" },
      { VERCEL_ENV: "preview" },
      {},
    ] as Record<string, string>[]) {
      delete process.env.APP_ENV;
      delete process.env.VERCEL_ENV;
      delete process.env.STAGING_ACCESS_ENABLED;
      Object.assign(process.env, env);
      await assert.rejects(wipeStagingDataAction(wipeInitial, confirmedForm()), (error) => error === notFound);
      await assert.rejects(reseedDemoDataAction(), (error) => error === notFound);
    }
    assert.equal(wipeTransactions, 0);
    assert.equal(reseedCalls, 0);
  });

  await t.test("the server independently verifies the confirmation phrase", async () => {
    userId = "admin-1";
    process.env.APP_ENV = "staging";
    delete process.env.VERCEL_ENV;
    delete process.env.STAGING_ACCESS_ENABLED;
    for (const value of [undefined, "", "wipe staging", "WIPESTAGING", "WIPE STAGING!", "DELETE"]) {
      const form = new FormData();
      if (value !== undefined) form.set("confirmation", value);
      const result = await wipeStagingDataAction(wipeInitial, form);
      assert.match(result.error ?? "", /WIPE STAGING/);
      assert.equal(result.summary, null);
    }
    assert.equal(wipeTransactions, 0);
  });

  await t.test("a website admin in Staging can wipe with the exact phrase", async () => {
    const result = await wipeStagingDataAction(wipeInitial, confirmedForm());
    assert.equal(result.error, null);
    assert.ok(result.summary);
    assert.equal(wipeTransactions, 1);
    assert.ok(revalidatedPaths.includes("/units"));
    assert.ok(revalidatedPaths.includes("/admin"));
  });

  await t.test("a website admin in Staging can reseed the existing demo seed", async () => {
    revalidatedPaths.length = 0;
    const result = await reseedDemoDataAction();
    assert.equal(result.error, null);
    assert.deepEqual(result.counts, fakeSeedSummary.counts);
    assert.equal(reseedCalls, 1);
    assert.ok(revalidatedPaths.includes("/units"));
  });
});
