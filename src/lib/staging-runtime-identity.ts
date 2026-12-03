type RuntimeDatabaseIdentity = {
  databaseUrl?: string;
  expectedHost?: string;
  expectedDatabase?: string;
  currentDatabase?: string;
};

export function getStagingRuntimeBuildEnvironment(
  expectedHost?: string,
  expectedDatabase?: string,
): Record<string, string> {
  if (!expectedHost || !expectedDatabase) return {};
  return {
    APP_ENV: "staging",
    STAGING_RUNTIME_EXPECTED_DATABASE_HOST: expectedHost,
    STAGING_RUNTIME_EXPECTED_DATABASE_NAME: expectedDatabase,
  };
}

export function matchesStagingRuntimeDatabase({
  databaseUrl,
  expectedHost,
  expectedDatabase,
  currentDatabase,
}: RuntimeDatabaseIdentity): boolean {
  if (!databaseUrl || !expectedHost || !expectedDatabase || currentDatabase !== expectedDatabase) {
    return false;
  }

  try {
    const parsed = new URL(databaseUrl);
    const hostname = parsed.hostname.toLowerCase();
    const hostWithoutPooler = hostname.replace(/-pooler(?=\.|$)/, "");
    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    const username = decodeURIComponent(parsed.username).toLowerCase();
    return (
      ["postgres:", "postgresql:"].includes(parsed.protocol)
      && hostname.includes("-pooler.")
      && hostWithoutPooler === expectedHost.toLowerCase()
      && database === expectedDatabase
      && username !== "morale_staging_migrator"
    );
  } catch {
    return false;
  }
}
