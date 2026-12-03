import process from "node:process";
import {
  fetchVercelPreviewBranchEnvironment,
  verifyVercelRuntimeEnvironment,
} from "./vercel-release-checks.mjs";

const [envPath] = process.argv.slice(2);
if (!envPath) throw new Error("Usage: node scripts/verify-vercel-runtime-env.mjs <vercel-env-file>");

try {
  process.loadEnvFile(envPath);
} catch {
  throw new Error("Vercel Preview environment file is missing or invalid");
}

const expectedHost = process.env.STAGING_NEON_DATABASE_HOST;
const expectedDatabase = process.env.STAGING_NEON_DATABASE_NAME;
const token = process.env.VERCEL_TOKEN;
const projectId = process.env.VERCEL_PROJECT_ID;
const accountId = process.env.VERCEL_ACCOUNT_ID;
if (!expectedHost || !expectedDatabase || !token || !projectId || !accountId) {
  throw new Error("Expected Staging database or Vercel project identity is missing");
}

const branchEnvironment = await fetchVercelPreviewBranchEnvironment({
  token,
  projectId,
  accountId,
});
verifyVercelRuntimeEnvironment(
  { ...process.env, ...branchEnvironment },
  expectedHost,
  expectedDatabase,
);
console.log("Vercel Staging branch runtime configuration matches the expected Neon Staging identity.");
