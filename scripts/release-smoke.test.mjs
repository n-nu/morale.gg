import assert from "node:assert/strict";
import test from "node:test";

async function runSmokeTest(t, statusForPath) {
  const previousArgv = process.argv;
  const previousFetch = globalThis.fetch;
  process.argv = [process.execPath, "scripts/release-smoke.mjs", "https://example.test"];
  globalThis.fetch = async (url) => new Response(null, {
    status: statusForPath(new URL(url).pathname),
  });
  try {
    await import(`./release-smoke.mjs?test=${Date.now()}-${Math.random()}`);
  } catch (error) {
    return error;
  } finally {
    process.argv = previousArgv;
    globalThis.fetch = previousFetch;
  }
  return null;
}

test("smoke checks reject server errors on protected routes", async (t) => {
  const error = await runSmokeTest(t, (path) => path === "/admin" ? 500 : 200);
  assert.match(error.message, /Protected route returned an unexpected status/);
});

test("smoke checks reject deployment-protection redirects on public routes", async (t) => {
  const error = await runSmokeTest(t, (path) => path === "/" ? 302 : 200);
  assert.match(error.message, /Smoke check failed for \/: HTTP 302/);
});

test("smoke checks accept expected protected-route denials", async (t) => {
  const error = await runSmokeTest(t, (path) => ["/admin", "/staging-admin", "/dev"].includes(path) ? 403 : 200);
  assert.equal(error, null);
});

test("smoke checks send the optional Vercel protection bypass header", async () => {
  const previousArgv = process.argv;
  const previousFetch = globalThis.fetch;
  const previousSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  let observedHeader;
  process.argv = [process.execPath, "scripts/release-smoke.mjs", "https://example.test"];
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "test-only-bypass-value";
  globalThis.fetch = async (url, options) => {
    observedHeader = options.headers["x-vercel-protection-bypass"];
    const path = new URL(url).pathname;
    return new Response(null, { status: ["/admin", "/staging-admin", "/dev"].includes(path) ? 403 : 200 });
  };
  try {
    await import(`./release-smoke.mjs?test=${Date.now()}-${Math.random()}`);
  } finally {
    process.argv = previousArgv;
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    else process.env.VERCEL_AUTOMATION_BYPASS_SECRET = previousSecret;
  }
  assert.equal(observedHeader, "test-only-bypass-value");
});
