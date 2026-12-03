import assert from "node:assert/strict";
import test from "node:test";

async function runSmokeTest(statusForPath, {
  requestUrl,
  requestToken,
  oidcStatus = 200,
  onSmokeRequest,
} = {}) {
  const previousArgv = process.argv;
  const previousFetch = globalThis.fetch;
  const previousRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const previousRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  process.argv = [process.execPath, "scripts/release-smoke.mjs", "https://example.test"];
  if (requestUrl === undefined) requestUrl = "https://pipelines.actions.githubusercontent.com/oidc";
  if (requestToken === undefined) requestToken = "test-only-request-token";
  if (requestUrl) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = requestUrl;
  else delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  if (requestToken) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = requestToken;
  else delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  globalThis.fetch = async (url, options = {}) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname === "pipelines.actions.githubusercontent.com") {
      assert.equal(parsedUrl.searchParams.get("audience"), "https://github.com/n-nu");
      assert.equal(options.headers.authorization, "Bearer test-only-request-token");
      return new Response(JSON.stringify({ value: "test-only-oidc-token" }), {
        status: oidcStatus,
        headers: { "content-type": "application/json" },
      });
    }
    if (onSmokeRequest) onSmokeRequest(parsedUrl, options);
    return new Response(null, { status: statusForPath(parsedUrl.pathname) });
  };
  try {
    await import(`./release-smoke.mjs?test=${Date.now()}-${Math.random()}`);
  } catch (error) {
    return error;
  } finally {
    process.argv = previousArgv;
    globalThis.fetch = previousFetch;
    if (previousRequestUrl === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_URL = previousRequestUrl;
    if (previousRequestToken === undefined) delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    else process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = previousRequestToken;
  }
  return null;
}

test("smoke checks reject server errors on protected routes", async () => {
  const error = await runSmokeTest((path) => path === "/admin" ? 500 : 200);
  assert.match(error.message, /Protected route returned an unexpected status/);
});

test("smoke checks reject deployment-protection redirects on public routes", async () => {
  const error = await runSmokeTest((path) => path === "/" ? 302 : 200);
  assert.match(error.message, /Smoke check failed for \/: HTTP 302/);
});

test("smoke checks accept expected protected-route denials", async () => {
  const error = await runSmokeTest((path) => ["/admin", "/staging-admin", "/dev"].includes(path) ? 403 : 200);
  assert.equal(error, null);
});

test("smoke checks use a GitHub OIDC token for Vercel Trusted Sources", async () => {
  let observedHeader;
  const error = await runSmokeTest(
    (path) => ["/admin", "/staging-admin", "/dev"].includes(path) ? 403 : 200,
    {
      onSmokeRequest: (_url, options) => {
        observedHeader = options.headers["x-vercel-trusted-oidc-idp-token"];
      },
    },
  );
  assert.equal(error, null);
  assert.equal(observedHeader, "test-only-oidc-token");
});

test("smoke checks fail closed without GitHub OIDC credentials", async () => {
  const error = await runSmokeTest(() => 200, { requestUrl: "", requestToken: "" });
  assert.match(error.message, /GitHub Actions OIDC credentials are unavailable/);
});

test("smoke checks fail closed when GitHub OIDC token issuance fails", async () => {
  const error = await runSmokeTest(() => 200, { oidcStatus: 401 });
  assert.match(error.message, /GitHub Actions OIDC token request failed: HTTP 401/);
});
