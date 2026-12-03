import assert from "node:assert/strict";
import test from "node:test";

async function runSmokeTest(statusForPath, {
  requestUrl,
  requestToken,
  oidcStatus = 200,
  protectionStatus = 401,
  mode = "candidate",
  healthBody = { status: "ok" },
  onSmokeRequest,
} = {}) {
  const previousArgv = process.argv;
  const previousFetch = globalThis.fetch;
  const previousRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const previousRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  process.argv = [process.execPath, "scripts/release-smoke.mjs", "https://example.test", mode];
  if (requestUrl === undefined) requestUrl = "https://pipelines.actions.githubusercontent.com/oidc";
  if (requestToken === undefined) requestToken = "test-only-request-token";
  if (requestUrl) process.env.ACTIONS_ID_TOKEN_REQUEST_URL = requestUrl;
  else delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
  if (requestToken) process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = requestToken;
  else delete process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  globalThis.fetch = async (url, options = {}) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname.endsWith(".actions.githubusercontent.com")) {
      assert.equal(parsedUrl.searchParams.get("audience"), "https://github.com/n-nu");
      assert.equal(options.headers.authorization, "Bearer test-only-request-token");
      return new Response(JSON.stringify({ value: "test-only-oidc-token" }), {
        status: oidcStatus,
        headers: { "content-type": "application/json" },
      });
    }
    if (onSmokeRequest) onSmokeRequest(parsedUrl, options);
    if (parsedUrl.pathname === "/api/health" && !options.headers?.["x-vercel-trusted-oidc-idp-token"]) {
      return new Response(null, { status: protectionStatus });
    }
    const status = statusForPath(parsedUrl.pathname);
    if (parsedUrl.pathname === "/api/health" && status === 200) {
      return new Response(JSON.stringify(healthBody), {
        status,
        headers: { "content-type": "application/json" },
      });
    }
    if (["/", "/events", "/leaderboard", "/players"].includes(parsedUrl.pathname) && status === 307) {
      return new Response(null, {
        status,
        headers: { location: `/staging-access?next=${encodeURIComponent(parsedUrl.pathname)}` },
      });
    }
    return new Response(null, { status });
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

const passingStatus = (path) => {
  if (path === "/api/health" || path === "/staging-access") return 200;
  if (["/", "/events", "/leaderboard", "/players"].includes(path)) return 307;
  return 200;
};

test("smoke checks require the candidate to reach the database health endpoint", async () => {
  const error = await runSmokeTest((path) => path === "/api/health" ? 503 : passingStatus(path));
  assert.match(error.message, /Database health check failed: HTTP 503/);
});

test("candidate smoke checks fail when Vercel deployment protection is bypassed", async () => {
  const error = await runSmokeTest(passingStatus, { protectionStatus: 200 });
  assert.match(error.message, /Candidate deployment protection is not enforced/);
});

test("active-domain smoke checks tolerate the existing public-domain exception", async () => {
  const error = await runSmokeTest(passingStatus, {
    mode: "active",
    protectionStatus: 200,
  });
  assert.equal(error, null);
});

test("smoke checks reject unexpected health payloads", async () => {
  const error = await runSmokeTest(passingStatus, {
    healthBody: { status: "ok", database: "private-name" },
  });
  assert.match(error.message, /unexpected response/);
});

test("smoke checks require protected application routes to retain the Staging access gate", async () => {
  const error = await runSmokeTest((path) => path === "/" ? 200 : passingStatus(path));
  assert.match(error.message, /Staging access gate failed for \//);
});

test("smoke checks send the GitHub OIDC token to the database health probe", async () => {
  let observedHeader;
  const error = await runSmokeTest(passingStatus, {
    onSmokeRequest: (url, options) => {
      if (url.pathname === "/api/health") {
        const token = options.headers?.["x-vercel-trusted-oidc-idp-token"];
        if (token) observedHeader = token;
      }
    },
  });
  assert.equal(error, null);
  assert.equal(observedHeader, "test-only-oidc-token");
});

test("smoke checks accept GitHub's regional OIDC request host", async () => {
  const error = await runSmokeTest(passingStatus, {
    requestUrl: "https://run-actions-2-azure-eastus.actions.githubusercontent.com/oidc",
  });
  assert.equal(error, null);
});

test("smoke checks fail closed without GitHub OIDC credentials", async () => {
  const error = await runSmokeTest(passingStatus, { requestUrl: "", requestToken: "" });
  assert.match(error.message, /GitHub Actions OIDC credentials are unavailable/);
});

test("smoke checks report only the OIDC endpoint origin when it is unexpected", async () => {
  const error = await runSmokeTest(passingStatus, {
    requestUrl: "https://unexpected.example/secret-path?token=private",
  });
  assert.match(error.message, /host=unexpected\.example/);
  assert.equal(error.message.includes("secret-path"), false);
  assert.equal(error.message.includes("private"), false);
});

test("smoke checks reject OIDC endpoints with user info or a nonstandard port", async () => {
  for (const [requestUrl, reason] of [
    ["https://user:private@pipelines.actions.githubusercontent.com/oidc", "userinfo=true"],
    ["https://pipelines.actions.githubusercontent.com:8443/oidc", "nonstandardPort=true"],
  ]) {
    const error = await runSmokeTest(passingStatus, { requestUrl });
    assert.match(error.message, /GitHub Actions OIDC request URL is invalid/);
    assert.match(error.message, new RegExp(reason));
    assert.equal(error.message.includes("private"), false);
  }
});

test("smoke checks do not expose malformed OIDC request URLs", async () => {
  const error = await runSmokeTest(passingStatus, {
    requestUrl: "https://[malformed/secret-path?token=private",
  });
  assert.match(error.message, /GitHub Actions OIDC request URL is invalid/);
  assert.equal(error.message.includes("secret-path"), false);
  assert.equal(error.message.includes("private"), false);
});

test("smoke checks fail closed when GitHub OIDC token issuance fails", async () => {
  const error = await runSmokeTest(passingStatus, { oidcStatus: 401 });
  assert.match(error.message, /GitHub Actions OIDC token request failed: HTTP 401/);
});
