import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

import { middleware } from "./middleware";

test("Staging admin bootstrap reaches server authorization without a tester cookie", async (t) => {
  const previous = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, {
    APP_ENV: "staging",
    VERCEL_ENV: "preview",
    STAGING_ACCESS_ENABLED: "true",
  });

  for (const path of ["/staging-admin", "/admin/staging"]) {
    const admin = await middleware(new NextRequest(`https://staging.example${path}`));
    assert.equal(admin.status, 200);
    assert.equal(admin.headers.get("x-middleware-next"), "1");
    assert.equal(admin.headers.get("x-middleware-request-x-staging-public-route"), "true");
  }

  for (const path of ["/", "/players", "/admin", "/admin/staging/child", "/admin/staging-other", "/staging-admin/child", "/staging-admin-other"]) {
    const response = await middleware(new NextRequest(`https://staging.example${path}`));
    assert.equal(response.status, 307, path);
    assert.equal(
      response.headers.get("location"),
      `https://staging.example/staging-access?next=${encodeURIComponent(path)}`,
      path,
    );
    assert.equal(response.headers.has("x-middleware-request-x-staging-public-route"), false);
  }

  for (const environment of [
    { APP_ENV: "production", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "staging", VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "false" },
  ]) {
    Object.assign(process.env, environment);
    for (const path of ["/staging-admin", "/admin/staging"]) {
      const response = await middleware(new NextRequest(`https://example.test${path}`));
      assert.equal(response.status, 404);
      assert.equal(response.headers.has("x-middleware-request-x-staging-public-route"), false);
    }
  }
});
