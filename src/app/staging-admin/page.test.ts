import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";

test("legacy Staging admin route redirects to the new route", async (t) => {
  const require = createRequire(import.meta.url);
  const resolved = require.resolve("next/navigation");
  const previous = require.cache[resolved];
  const replacement = new Module(resolved);
  const redirect = new Error("redirect");
  const notFound = new Error("not found");
  const environment = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
  };
  replacement.exports = {
    notFound: () => { throw notFound; },
    redirect: (path: string) => {
      assert.equal(path, "/admin/staging");
      throw redirect;
    },
  };
  require.cache[resolved] = replacement;
  t.after(() => {
    if (previous) require.cache[resolved] = previous;
    else delete require.cache[resolved];
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { default: LegacyStagingAdminPage } = await import("./page");
  Object.assign(process.env, { APP_ENV: "staging", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true" });
  assert.throws(() => LegacyStagingAdminPage(), (error) => error === redirect);
  process.env.VERCEL_ENV = "production";
  assert.throws(() => LegacyStagingAdminPage(), (error) => error === notFound);
});
