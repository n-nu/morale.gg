import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { prisma } from "@/lib/prisma";

test("root layout retains the server-side Staging gate and exempts only Developers", async (t) => {
  const require = createRequire(import.meta.url);
  const environment = {
    APP_ENV: "staging", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true",
    WEBSITE_ADMIN_USER_IDS: "developer",
  };
  const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);
  let userId: string | null = null;
  let token: string | undefined;
  let publicRoute = "false";
  let gatewayEnabled: boolean | null = null;
  const denied = new Error("Staging access required");
  const developerOnly = new Error("Developer access required");
  for (const [path, exports] of [
    ["next/navigation", {
      redirect: () => { throw denied; },
      notFound: () => { throw developerOnly; },
    }],
    ["next/font/google", { Geist: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }) }],
    ["next/link", { default: () => null }],
    ["next/headers", {
      headers: async () => new Headers({ "x-staging-public-route": publicRoute }),
      cookies: async () => ({ get: () => token ? { value: token } : undefined }),
    }],
    ["@/auth", { auth: async () => userId === null ? null : { user: { id: userId } } }],
    ["./auth-nav", { AuthNav: () => null }],
    ["./nav-link", { NavLink: () => null }],
    ["./globals.css", {}],
  ] as const) {
    const resolved = require.resolve(path);
    const original = require.cache[resolved];
    const replacement = new Module(resolved);
    replacement.exports = exports;
    replacement.loaded = true;
    require.cache[resolved] = replacement;
    t.after(() => {
      if (original) require.cache[resolved] = original;
      else delete require.cache[resolved];
    });
  }
  const originalFindUnique = prisma.stagingAccessSession.findUnique;
  const originalSettings = prisma.stagingAccessSettings.findUnique;
  Object.defineProperty(prisma.stagingAccessSettings, "findUnique", {
    configurable: true, value: async () => gatewayEnabled === null ? null : { enabled: gatewayEnabled },
  });
  Object.defineProperty(prisma.stagingAccessSession, "findUnique", {
    configurable: true,
    value: async () => token === "valid" ? {
      expiresAt: new Date(Date.now() + 60_000),
      grant: { expiresAt: new Date(Date.now() + 60_000), revokedAt: null },
    } : null,
  });
  t.after(() => {
    Object.defineProperty(prisma.stagingAccessSession, "findUnique", {
      configurable: true, value: originalFindUnique,
    });
    Object.defineProperty(prisma.stagingAccessSettings, "findUnique", {
      configurable: true, value: originalSettings,
    });
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { default: Layout } = await import("./layout");
  const { default: DeveloperDashboard } = await import("./dev/page");
  const props = { children: null, params: Promise.resolve({}) };
  for (userId of [null, "regular", "community"]) {
    await assert.rejects(Layout(props), (error) => error === denied);
    token = "fabricated";
    await assert.rejects(Layout(props), (error) => error === denied);
    token = "valid";
    assert.ok(await Layout(props));
    await assert.rejects(DeveloperDashboard(), (error) => error === developerOnly);
    token = undefined;
  }
  userId = "developer";
  assert.ok(await Layout(props));
  token = "expired-or-revoked";
  assert.ok(await Layout(props));
  process.env.WEBSITE_ADMIN_USER_IDS = "different-developer";
  await assert.rejects(Layout(props), (error) => error === denied);

  gatewayEnabled = false;
  token = undefined;
  for (userId of [null, "regular", "community"]) {
    assert.ok(await Layout(props), "Disabling the gateway permits browsing without an access code");
    await assert.rejects(DeveloperDashboard(), (error) => error === developerOnly);
  }
  gatewayEnabled = true;
  await assert.rejects(Layout(props), (error) => error === denied);

  userId = null;
  publicRoute = "true";
  assert.ok(await Layout(props), "Middleware-marked public routes remain reachable");
  publicRoute = "false";
  process.env.VERCEL_ENV = "production";
  assert.ok(await Layout(props), "Production must not acquire a Staging access requirement");
});
