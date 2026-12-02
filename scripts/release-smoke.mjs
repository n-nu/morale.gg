const baseUrl = (process.argv[2] ?? "").replace(/\/$/, "");
if (!baseUrl) throw new Error("Usage: node scripts/release-smoke.mjs <base-url>");

const paths = [
  "/",
  "/events",
  "/leaderboard",
  "/players",
  "/api/auth/providers",
];

for (const path of paths) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  if (!response.ok && response.status !== 307 && response.status !== 302 && response.status !== 301) {
    throw new Error(`Smoke check failed for ${path}: HTTP ${response.status}`);
  }
  console.log(`${path}: HTTP ${response.status}`);
}

const protectedPaths = ["/admin", "/staging-admin", "/dev"];
for (const path of protectedPaths) {
  const response = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  if (response.status === 200) {
    throw new Error(`Protected route unexpectedly public: ${path}`);
  }
  console.log(`${path}: HTTP ${response.status}`);
}
