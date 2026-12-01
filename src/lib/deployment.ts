export type DeploymentEnvironment = "local" | "preview" | "staging" | "production";

export function getDeploymentEnvironment(environment: Record<string, string | undefined> = process.env): DeploymentEnvironment {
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

export function isStagingAccessEnabled(environment: Record<string, string | undefined> = process.env): boolean {
  return getDeploymentEnvironment(environment) === "staging";
}
