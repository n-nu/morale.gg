import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  experimental: {
    agentUpgrade: "security",
  },
  // repo already has AGENT_WORKFLOW.md governance; don't let Next.js generate its own
  agentRules: false,
};

export default nextConfig;
