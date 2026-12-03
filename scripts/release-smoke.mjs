const baseUrl = (process.argv[2] ?? "").replace(/\/$/, "");
if (!baseUrl) throw new Error("Usage: node scripts/release-smoke.mjs <base-url>");

const paths = [
  "/",
  "/events",
  "/leaderboard",
  "/players",
  "/api/auth/providers",
];
const headers = process.env.VERCEL_AUTOMATION_BYPASS_SECRET
  ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
  : undefined;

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
