import assert from "node:assert/strict";
import { createRequire, Module } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server";
import { NextFetchEvent } from "next/dist/server/web/spec-extension/fetch-event";

import { prisma } from "@/lib/prisma";
import { hashStagingSessionToken } from "@/lib/staging-access";

test("Staging gateway trusts only persisted sessions and the Developer allowlist", async (t) => {
  const environment = {
    APP_ENV: "staging",
    VERCEL_ENV: "preview",
    STAGING_ACCESS_ENABLED: "true",
    WEBSITE_ADMIN_USER_IDS: "developer",
    AUTH_SECRET: "gateway-test-only-secret",
    AUTH_URL: "https://staging.example",
    AUTH_TRUST_HOST: "true",
  };
  const previous = Object.fromEntries(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const past = new Date(Date.now() - 60_000);
  let sessionReads = 0;
  let settingsReads = 0;
  let gatewayEnabled: boolean | null = null;
  let settingsError: Error | null = null;
  const revokedSessions = new Set<string>();
  const deletedSessions: string[] = [];
  function replaceMethod(target: object, name: string, value: unknown) {
    const original = Reflect.get(target, name);
    Object.defineProperty(target, name, { configurable: true, value });
    t.after(() => Object.defineProperty(target, name, { configurable: true, value: original }));
  }
  replaceMethod(prisma.stagingAccessSettings, "findUnique", async () => {
    settingsReads += 1;
    if (settingsError) throw settingsError;
    return gatewayEnabled === null ? null : { enabled: gatewayEnabled };
  });
  replaceMethod(prisma.session, "findUnique", async ({ where }: { where: { sessionToken: string } }) => {
    sessionReads += 1;
    if (revokedSessions.has(where.sessionToken)) return null;
    const userId = {
      "developer-session": "developer",
      "regular-session": "regular",
      "community-session": "community",
      "expired-developer-session": "developer",
    }[where.sessionToken];
    if (!userId) return null;
    return {
      sessionToken: where.sessionToken,
      userId,
      expires: where.sessionToken.startsWith("expired") ? past : future,
      user: { id: userId, name: userId, email: `${userId}@example.invalid`, emailVerified: null, image: null },
    };
  });
  replaceMethod(prisma.session, "updateMany", async () => ({ count: 1 }));
  replaceMethod(prisma.session, "delete", async ({ where }: { where: { sessionToken: string } }) => {
    deletedSessions.push(where.sessionToken);
  });
  replaceMethod(prisma.communityAdministratorAssignment, "findFirst", async () => {
    throw new Error("Community Administrator rank must not participate in the gateway exemption");
  });
  replaceMethod(prisma.stagingAccessSession, "findUnique", async ({ where }: { where: { sessionTokenHash: string } }) => {
    const token = ["valid", "expired-session", "expired-grant", "revoked"].find(
      (candidate) => hashStagingSessionToken(candidate) === where.sessionTokenHash,
    );
    if (!token) return null;
    return {
      expiresAt: token === "expired-session" ? past : future,
      grant: {
        expiresAt: token === "expired-grant" ? past : future,
        revokedAt: token === "revoked" ? past : null,
      },
    };
  });

  const require = createRequire(import.meta.url);
  const navigationPath = require.resolve("next/navigation");
  const previousNavigation = require.cache[navigationPath];
  const navigation = new Module(navigationPath);
  navigation.exports = { redirect: () => { throw new Error("Unexpected framework redirect"); } };
  require.cache[navigationPath] = navigation;
  t.after(() => {
    if (previousNavigation) require.cache[navigationPath] = previousNavigation;
    else delete require.cache[navigationPath];
  });

  // Use real Auth.js database-session verification; only persistence is replaced.
  const { middleware } = await import("./middleware");
  async function request(path: string, cookie = "", extraHeaders: Record<string, string> = {}) {
    const req = new NextRequest(`https://staging.example${path}`, {
      headers: { cookie, ...extraHeaders },
    });
    const response = await middleware(req, new NextFetchEvent({ request: req, page: path, context: undefined }));
    assert.ok(response instanceof Response);
    return response;
  }
  function authCookie(token: string) {
    return `__Secure-authjs.session-token=${token}`;
  }
  function assertAllowed(response: Response, publicRoute = false) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-middleware-next"), "1");
    assert.equal(response.headers.get("x-middleware-request-x-staging-public-route"), String(publicRoute));
  }
  function assertGated(response: Response, path: string) {
    assert.equal(response.status, 307);
    assert.equal(response.headers.get("location"), `https://staging.example/staging-access?next=${encodeURIComponent(path)}`);
  }

  for (const path of ["/staging-access", "/api/auth/signin", "/api/auth/callback/google", "/api/auth/session", "/api/health", "/healthz"]) {
    assertAllowed(await request(path), true);
  }
  assert.equal(sessionReads, 0, "OAuth bootstrap must not require a pre-existing session");
  assert.equal(settingsReads, 0, "Public authentication and health routes must not depend on settings storage");

  for (const path of ["/", "/players", "/admin", "/dev", "/dev/admins", "/dev/staging", "/staging-admin", "/dev/staging/child", "/dev/staging-other", "/events?tab=upcoming"]) {
    assertGated(await request(path), path);
    assertAllowed(await request(path, authCookie("developer-session")));
    for (const token of ["regular-session", "community-session", "expired-developer-session", "deleted-session"]) {
      assertGated(await request(path, authCookie(token)), path);
    }
  }
  assert.ok(deletedSessions.includes("expired-developer-session"));
  const developerResponse = await request("/dev", authCookie("developer-session"));
  const sessionCookie = developerResponse.headers.get("set-cookie");
  assert.ok(sessionCookie);
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /Secure/);
  assert.match(sessionCookie, /SameSite=Lax/i);
  revokedSessions.add("developer-session");
  assertGated(await request("/dev", authCookie("developer-session")), "/dev");
  revokedSessions.clear();

  const forgedHeaders = {
    "x-staging-public-route": "true",
    "x-user-id": "developer",
    "x-user-role": "developer",
    "x-forwarded-user": "developer",
    authorization: "Bearer developer",
  };
  for (const cookie of [
    "",
    authCookie("developer"),
    authCookie("regular-session"),
    authCookie("production-session"),
    authCookie('{"user":{"id":"developer"},"role":"developer"}'),
    'authjs.session-token={"user":{"id":"developer"},"role":"developer"}',
  ]) {
    assertGated(await request("/dev", cookie, forgedHeaders), "/dev");
  }
  for (const token of ["fabricated", "expired-session", "expired-grant", "revoked"]) {
    assertGated(await request("/players", `morale_staging_access=${token}`, forgedHeaders), "/players");
    assertAllowed(await request("/dev", `${authCookie("developer-session")}; morale_staging_access=${token}`, forgedHeaders));
  }
  for (const cookie of ["morale_staging_access=valid", `${authCookie("community-session")}; morale_staging_access=valid`]) {
    assertAllowed(await request("/players", cookie, forgedHeaders));
  }
  process.env.WEBSITE_ADMIN_USER_IDS = "developer,";
  assertGated(await request("/dev", authCookie("developer-session")), "/dev");
  process.env.WEBSITE_ADMIN_USER_IDS = "different-developer";
  assertGated(await request("/dev", authCookie("developer-session")), "/dev");

  gatewayEnabled = false;
  const readsBeforeDisabled = sessionReads;
  for (const cookie of ["", authCookie("regular-session"), authCookie("community-session"), "morale_staging_access=revoked"]) {
    for (const path of ["/", "/players", "/dev"]) {
      assertAllowed(await request(path, cookie, forgedHeaders));
    }
  }
  assert.equal(sessionReads, readsBeforeDisabled, "Disabling the code gate must not require authentication");
  assert.equal((await request("/dev/sign-in")).status, 404);
  gatewayEnabled = true;
  assertGated(await request("/players"), "/players");
  assertGated(await request("/players", authCookie("community-session")), "/players");
  assertAllowed(await request("/players", "morale_staging_access=valid"));

  settingsError = new Error("Settings storage unavailable");
  await assert.rejects(request("/players"), (error) => error === settingsError);
  settingsError = null;
  gatewayEnabled = false;
  const readsBeforeNonStaging = sessionReads;
  const settingsBeforeNonStaging = settingsReads;
  for (const configuration of [
    { APP_ENV: "production", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "staging", VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" },
    { APP_ENV: "", VERCEL_ENV: "preview", STAGING_ACCESS_ENABLED: "false" },
    { APP_ENV: "local", VERCEL_ENV: "", STAGING_ACCESS_ENABLED: "false" },
  ]) {
    Object.assign(process.env, configuration);
    for (const path of ["/staging-access", "/staging-admin", "/dev/staging"]) {
      assert.equal((await request(path)).status, 404);
    }
    for (const path of ["/", "/players", "/dev"]) {
      const response = await request(path, "", forgedHeaders);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-middleware-next"), "1");
    }
  }
  assert.equal(sessionReads, readsBeforeNonStaging, "Non-Staging requests retain their existing auth behavior");
  assert.equal(settingsReads, settingsBeforeNonStaging, "The persisted toggle must not affect other environments");
  Object.assign(process.env, environment);
  assert.equal((await request("/dev/sign-in")).status, 404);
});
