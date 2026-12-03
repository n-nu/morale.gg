import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";
import type { ReactElement, ReactNode } from "react";

import { prisma } from "@/lib/prisma";

test("gateway offers Google authentication but only server-verified Developers leave without a code", async (t) => {
  const require = createRequire(import.meta.url);
  const environment = {
    APP_ENV: "staging", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true",
    WEBSITE_ADMIN_USER_IDS: "developer",
  };
  const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let userId: string | null = null;
  let gatewayEnabled = true;
  const signIns: unknown[][] = [];
  const notFound = new Error("Not Found");
  function RedeemForm() { return null; }
  for (const [path, exports] of [
    ["next/navigation", {
      notFound: () => { throw notFound; },
      redirect: (path: string) => { throw new Error(`Redirect: ${path}`); },
    }],
    ["@/auth", {
      auth: async () => userId === null ? null : { user: { id: userId } },
      signIn: async (...args: unknown[]) => { signIns.push(args); },
    }],
    ["./redeem-form", { RedeemStagingAccessForm: RedeemForm }],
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
  const originalSettings = prisma.stagingAccessSettings.findUnique;
  Object.defineProperty(prisma.stagingAccessSettings, "findUnique", {
    configurable: true, value: async () => ({ enabled: gatewayEnabled }),
  });
  t.after(() => Object.defineProperty(prisma.stagingAccessSettings, "findUnique", {
    configurable: true, value: originalSettings,
  }));
  function elements(node: ReactNode): ReactElement<{ children?: ReactNode; action?: unknown }>[] {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (typeof node !== "object" || node === null || !("props" in node)) return [];
    const element = node as ReactElement<{ children?: ReactNode; action?: unknown }>;
    return [element, ...elements(element.props.children)];
  }

  const { default: Page } = await import("./page");
  const { signInStagingDeveloperAction } = await import("./actions");
  for (userId of [null, "", "regular", "community"]) {
    const tree = elements(await Page());
    assert.ok(tree.some((element) => element.type === RedeemForm), "Access-code redemption remains available");
    const form = tree.find((element) => element.type === "form");
    assert.equal(form?.props.action, signInStagingDeveloperAction);
    assert.ok(tree.some((element) => element.type === "button" && element.props.children === "Sign in with Google"));
  }
  await signInStagingDeveloperAction();
  assert.deepEqual(signIns, [["google", { redirectTo: "/staging-access" }]]);

  userId = "developer";
  await assert.rejects(Page(), /Redirect: \/$/);
  process.env.WEBSITE_ADMIN_USER_IDS = "developer,";
  assert.ok(await Page(), "Malformed allowlists must not exempt the signed-in user");

  gatewayEnabled = false;
  userId = null;
  await assert.rejects(Page(), /Redirect: \/$/, "The disabled gateway page sends visitors to the application");

  for (const configuration of [
    { APP_ENV: "production", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "staging", VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "false" },
  ]) {
    Object.assign(process.env, configuration);
    await assert.rejects(Page(), (error) => error === notFound);
    await assert.rejects(signInStagingDeveloperAction(), (error) => error === notFound);
  }
  assert.equal(signIns.length, 1, "The gateway sign-in action cannot run outside Staging");
});
