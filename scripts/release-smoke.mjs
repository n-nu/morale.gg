const baseUrl = (process.argv[2] ?? "").replace(/\/$/, "");
if (!baseUrl) throw new Error("Usage: node scripts/release-smoke.mjs <base-url>");

const paths = [
  "/",
  "/events",
  "/leaderboard",
  "/players",
  "/api/auth/providers",
];
const oidcRequestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const oidcRequestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if (!oidcRequestUrl || !oidcRequestToken) {
  throw new Error("GitHub Actions OIDC credentials are unavailable.");
}

const requestUrl = new URL(oidcRequestUrl);
if (requestUrl.protocol !== "https:" || requestUrl.hostname !== "pipelines.actions.githubusercontent.com") {
  throw new Error("GitHub Actions OIDC request URL is invalid.");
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

for (const path of paths) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual", headers });
  if (response.status !== 200) {
    throw new Error(`Smoke check failed for ${path}: HTTP ${response.status}`);
  }
  console.log(`${path}: HTTP ${response.status}`);
}

const protectedPaths = ["/admin", "/staging-admin", "/dev"];
for (const path of protectedPaths) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual", headers });
  if (![301, 302, 307, 308, 401, 403, 404].includes(response.status)) {
    throw new Error(`Protected route returned an unexpected status: ${path}: HTTP ${response.status}`);
  }
  console.log(`${path}: HTTP ${response.status}`);
}
