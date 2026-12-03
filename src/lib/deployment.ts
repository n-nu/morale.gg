export type DeploymentEnvironment = "local" | "preview" | "staging" | "production";

export function getRuntimeDeploymentEnvironment(): Record<string, string | undefined> {
  return {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
  };
}

export function getDeploymentEnvironment(
  environment: Record<string, string | undefined> = getRuntimeDeploymentEnvironment(),
): DeploymentEnvironment {
  if (environment.APP_ENV === "production" || environment.VERCEL_ENV === "production") {
    return "production";
  }
  if (environment.APP_ENV === "staging" || environment.STAGING_ACCESS_ENABLED === "true") {
    return "staging";
  }
  if (environment.VERCEL_ENV === "preview") {
    return "preview";
  }
  return "local";
}

export function isStagingAccessEnabled(
  environment: Record<string, string | undefined> = getRuntimeDeploymentEnvironment(),
): boolean {
  return getDeploymentEnvironment(environment) === "staging";
}
