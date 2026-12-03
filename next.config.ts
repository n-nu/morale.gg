import type { NextConfig } from "next";

const stagingRuntimeIdentity = process.env.RELEASE_DATABASE_HOST && process.env.RELEASE_DATABASE_NAME
  ? {
    STAGING_RUNTIME_EXPECTED_DATABASE_HOST: process.env.RELEASE_DATABASE_HOST,
    STAGING_RUNTIME_EXPECTED_DATABASE_NAME: process.env.RELEASE_DATABASE_NAME,
  }
  : {};

const nextConfig: NextConfig = {
  env: stagingRuntimeIdentity,
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    agentUpgrade: "security",
  },
  // repo already has AGENT_WORKFLOW.md governance; don't let Next.js generate its own
  agentRules: false,
};

export default nextConfig;
