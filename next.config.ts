import type { NextConfig } from "next";
import { getStagingRuntimeBuildEnvironment } from "./src/lib/staging-runtime-identity";

const nextConfig: NextConfig = {
  env: getStagingRuntimeBuildEnvironment(
    process.env.RELEASE_DATABASE_HOST,
    process.env.RELEASE_DATABASE_NAME,
  ),
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    agentUpgrade: "security",
  },
  // repo already has AGENT_WORKFLOW.md governance; don't let Next.js generate its own
  agentRules: false,
};

export default nextConfig;
