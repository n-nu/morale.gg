import { execFileSync } from "node:child_process";
import { verifyProtectedReleaseCandidate } from "./release-lifecycle-lib.mjs";

const [environment, commit] = process.argv.slice(2);
if (!environment || !commit) {
  throw new Error("Usage: node scripts/verify-release-commit.mjs <staging|production> <sha>");
}

if (!/^[0-9a-f]{40}$/i.test(commit)) {
  throw new Error("Release commit must be a full 40-character hexadecimal SHA");
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

git("fetch", "--prune", "origin", environment === "production" ? "main" : "staging");
const branch = environment === "production" ? "origin/main" : "origin/staging";
const branchTip = git("rev-parse", branch);
const enabled = process.env.PRODUCTION_RELEASE_ENABLED ?? "false";
const verification = verifyProtectedReleaseCandidate(environment, branchTip, commit, enabled);
if (!verification.ok) {
  throw new Error(verification.reason);
}

console.log(`Verified ${environment} release commit ${commit.toLowerCase()} is the protected branch tip.`);
