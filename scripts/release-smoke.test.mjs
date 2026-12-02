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
