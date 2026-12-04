import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import type { ReactElement, ReactNode } from "react";

import { prisma } from "@/lib/prisma";
import { isStagingAccessRequired } from "@/lib/staging-access";

test("only authenticated Developers can persist the Staging gateway toggle", async (t) => {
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
  let stored: boolean | null = null;
  let writeError: Error | null = null;
  const writes: Prisma.StagingAccessSettingsUpsertArgs[] = [];
  const revalidated: unknown[][] = [];
  const denied = new Error("Not Found");
  for (const [path, exports] of [
    ["next/navigation", { notFound: () => { throw denied; } }],
    ["next/cache", { revalidatePath: (...args: unknown[]) => { revalidated.push(args); } }],
    ["next/link", { default: () => null }],
    ["@/auth", { auth: async () => userId === null ? null : { user: { id: userId } } }],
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
  function replaceMethod(target: object, name: string, value: unknown) {
    const original = Reflect.get(target, name);
    Object.defineProperty(target, name, { configurable: true, value });
    t.after(() => Object.defineProperty(target, name, { configurable: true, value: original }));
  }
  replaceMethod(prisma.stagingAccessSettings, "findUnique", async () => stored === null ? null : { enabled: stored });
  replaceMethod(prisma.stagingAccessSettings, "upsert", async (args: Prisma.StagingAccessSettingsUpsertArgs) => {
    if (writeError) throw writeError;
    assert.equal(args.where.id, "staging");
    assert.equal(args.create.enabled, args.update.enabled);
    assert.equal(args.create.updatedByUserId, "developer");
    assert.equal(args.update.updatedByUserId, "developer");
    assert.equal(typeof args.update.enabled, "boolean");
    stored = args.update.enabled === true;
    writes.push(args);
    return { enabled: stored };
  });
  replaceMethod(prisma.rootUnit, "count", async () => 0);
  replaceMethod(prisma.user, "count", async () => 0);
  replaceMethod(prisma.communityAdministratorAssignment, "findFirst", async () => {
    throw new Error("Community Administrator rank cannot authorize a gateway change");
  });
  const events: unknown[][] = [];
  t.mock.method(console, "info", (...args: unknown[]) => { events.push(args); });

  const { setStagingAccessEnabledAction } = await import("./staging-access-actions");
  const { default: Dashboard } = await import("./page");
  const form = new FormData();
  form.set("enabled", "false");
  form.set("userId", "developer");
  form.set("role", "developer");
  for (userId of [null, "", "regular", "community"]) {
    await assert.rejects(setStagingAccessEnabledAction(form), (error) => error === denied);
    await assert.rejects(Dashboard(), (error) => error === denied);
  }
  assert.equal(writes.length, 0);
  assert.equal(await isStagingAccessRequired(), true, "No setting defaults to requiring codes");

  function nodes(node: ReactNode): ReactElement<{ children?: ReactNode; action?: unknown; value?: unknown }>[] {
    if (Array.isArray(node)) return node.flatMap(nodes);
    if (typeof node !== "object" || node === null || !("props" in node)) return [];
    const element = node as ReactElement<{ children?: ReactNode; action?: unknown; value?: unknown }>;
    return [element, ...nodes(element.props.children)];
  }
  userId = "developer";
  for (const enabled of [false, true]) {
    const tree = nodes(await Dashboard());
    assert.ok(tree.some((node) => node.type === "form" && node.props.action === setStagingAccessEnabledAction));
    assert.ok(tree.some((node) => node.type === "button" && node.props.children === (
      enabled ? "Enable access-code requirement" : "Disable access-code requirement"
    )));
    form.set("enabled", String(enabled));
    await setStagingAccessEnabledAction(form);
    assert.equal(await isStagingAccessRequired(), enabled);
  }
  assert.equal(writes.length, 2);
  assert.deepEqual(revalidated, [["/", "layout"], ["/", "layout"]]);
  assert.equal(events.length, 2);

  for (const value of ["", "FALSE", "0", "yes"]) {
    form.set("enabled", value);
    await assert.rejects(setStagingAccessEnabledAction(form), /Choose whether/);
  }
  form.delete("enabled");
  await assert.rejects(setStagingAccessEnabledAction(form), /Choose whether/);
  assert.equal(writes.length, 2);

  form.set("enabled", "false");
  writeError = new Error("Settings storage unavailable");
  await assert.rejects(setStagingAccessEnabledAction(form), (error) => error === writeError);
  assert.equal(await isStagingAccessRequired(), true);
  assert.equal(revalidated.length, 2, "A failed write cannot report success");
  assert.equal(events.length, 2);
  writeError = null;

  for (const configuration of [
    { APP_ENV: "production", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "staging", VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "false" },
    { APP_ENV: "local", VERCEL_ENV: "", STAGING_ACCESS_ENABLED: "false" },
  ]) {
    Object.assign(process.env, configuration);
    await assert.rejects(setStagingAccessEnabledAction(form), (error) => error === denied);
    assert.equal(await isStagingAccessRequired(), false);
    const tree = nodes(await Dashboard());
    assert.ok(!tree.some((node) => node.type === "form" && node.props.action === setStagingAccessEnabledAction));
  }
  assert.equal(writes.length, 2, "Non-Staging requests cannot change the persisted setting");
});
