import process from "node:process";
import { verifyVercelRuntimeEnvironment } from "./vercel-release-checks.mjs";

const [envPath] = process.argv.slice(2);
if (!envPath) throw new Error("Usage: node scripts/verify-vercel-runtime-env.mjs <vercel-env-file>");

try {
  process.loadEnvFile(envPath);
} catch {
  throw new Error("Vercel Preview environment file is missing or invalid");
}

const expectedHost = process.env.STAGING_NEON_DATABASE_HOST;
const expectedDatabase = process.env.STAGING_NEON_DATABASE_NAME;
if (!expectedHost || !expectedDatabase) {
  throw new Error("Expected Staging database identity is missing");
}

verifyVercelRuntimeEnvironment(process.env, expectedHost, expectedDatabase);
console.log("Pulled Vercel Staging runtime target is pooled, isolated, and uses the runtime role.");
