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
  return getStagingRuntimeDatabaseIdentityFailure({
    databaseUrl,
    expectedHost,
    expectedDatabase,
    currentDatabase,
  }) === null;
}

export function getStagingRuntimeDatabaseIdentityFailure({
  databaseUrl,
  expectedHost,
  expectedDatabase,
  currentDatabase,
}: RuntimeDatabaseIdentity): string | null {
  if (!databaseUrl || !expectedHost || !expectedDatabase) {
    return "runtime database identity is unavailable";
  }
  if (currentDatabase !== expectedDatabase) {
    return "connected database name does not match";
  }

  try {
    const parsed = new URL(databaseUrl);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
      return "runtime database URL protocol is invalid";
    }

    const hostname = parsed.hostname.toLowerCase();
    if (!hostname.includes("-pooler.")) {
      return "runtime database URL is not pooled";
    }

    const hostWithoutPooler = hostname.replace(/-pooler(?=\.|$)/, "");
    if (hostWithoutPooler !== expectedHost.toLowerCase()) {
      return "runtime database host does not match";
    }

    const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    if (database !== expectedDatabase) {
      return "runtime database name does not match";
    }

    const username = decodeURIComponent(parsed.username).toLowerCase();
    if (username === "morale_staging_migrator") {
      return "migration database role is configured for runtime";
    }

    return null;
  } catch {
    return "runtime database URL is invalid";
  }
}
