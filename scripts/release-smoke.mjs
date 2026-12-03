const baseUrl = process.argv[2]?.replace(/\/+$/, "");
if (!baseUrl) throw new Error("Usage: node scripts/release-smoke.mjs <base-url>");
const mode = process.argv[3] ?? "candidate";
if (!["candidate", "active"].includes(mode)) {
  throw new Error("Smoke-test mode must be candidate or active.");
}

let parsedBaseUrl;
try {
  parsedBaseUrl = new URL(baseUrl);
} catch {
  throw new Error("Smoke-test base URL is invalid.");
}
if (parsedBaseUrl.protocol !== "https:" || parsedBaseUrl.username || parsedBaseUrl.password) {
  throw new Error("Smoke-test base URL must be an HTTPS URL without embedded credentials.");
}

if (mode === "candidate") {
  const unauthenticated = await fetch(`${baseUrl}/api/health`, { redirect: "manual" });
  if (![302, 307, 308, 401, 403].includes(unauthenticated.status)) {
    throw new Error(`Candidate deployment protection is not enforced: HTTP ${unauthenticated.status}`);
  }
  console.log("Candidate deployment protection: enforced");
}

const oidcRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const oidcRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if (!oidcRequestUrl || !oidcRequestToken) {
  throw new Error("GitHub Actions OIDC credentials are unavailable.");
}

let requestUrl;
try {
  requestUrl = new URL(oidcRequestUrl);
} catch {
  throw new Error("GitHub Actions OIDC request URL is invalid.");
}
if (
  requestUrl.protocol !== "https:"
  || requestUrl.hostname !== "pipelines.actions.githubusercontent.com"
  || requestUrl.port
  || requestUrl.username
  || requestUrl.password
) {
  const endpointProblems = [];
  if (requestUrl.protocol !== "https:") endpointProblems.push(`protocol=${requestUrl.protocol}`);
  if (requestUrl.hostname !== "pipelines.actions.githubusercontent.com") {
    endpointProblems.push(`host=${requestUrl.hostname || "unknown"}`);
  }
  if (requestUrl.port) endpointProblems.push("nonstandardPort=true");
  if (requestUrl.username || requestUrl.password) endpointProblems.push("userinfo=true");
  throw new Error(`GitHub Actions OIDC request URL is invalid (${endpointProblems.join(", ")}).`);
}
requestUrl.searchParams.set("audience", "https://github.com/n-nu");

const oidcResponse = await fetch(requestUrl, {
  headers: {
    authorization: `Bearer ${oidcRequestToken}`,
    accept: "application/json",
  },
});
if (!oidcResponse.ok) {
  throw new Error(`GitHub Actions OIDC token request failed: HTTP ${oidcResponse.status}`);
}

const oidcPayload = await oidcResponse.json();
if (typeof oidcPayload.value !== "string" || !oidcPayload.value) {
  throw new Error("GitHub Actions OIDC token response was invalid.");
}

const headers = { "x-vercel-trusted-oidc-idp-token": oidcPayload.value };
const healthResponse = await fetch(`${baseUrl}/api/health`, { redirect: "manual", headers });
if (healthResponse.status !== 200) {
  throw new Error(`Database health check failed: HTTP ${healthResponse.status}`);
}
const health = await healthResponse.json();
if (health.status !== "ok" || Object.keys(health).some((key) => key !== "status")) {
  throw new Error("Database health check returned an unexpected response.");
}
console.log("/api/health: database identity verified");

for (const path of ["/", "/events", "/leaderboard", "/players"]) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual", headers });
  const location = response.headers.get("location");
  if (
    response.status !== 307
    || !location
    || new URL(location, baseUrl).pathname !== "/staging-access"
  ) {
    throw new Error(`Staging access gate failed for ${path}: HTTP ${response.status}`);
  }
  console.log(`${path}: Staging access gate active`);
}

const accessPage = await fetch(`${baseUrl}/staging-access`, { redirect: "manual", headers });
if (accessPage.status !== 200) {
  throw new Error(`Staging access page failed: HTTP ${accessPage.status}`);
}
console.log("/staging-access: HTTP 200");
