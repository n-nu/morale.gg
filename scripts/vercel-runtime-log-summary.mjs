const knownRuntimeErrors = [
  ["runtimeIdentityUnavailable", "Staging database health check failed: runtime database identity is unavailable"],
  ["databaseIdentityMismatch", "Staging database health check failed: database identity does not match"],
  ["connectedDatabaseNameMismatch", "Staging database health check failed: connected database name does not match"],
  ["databaseHostMismatch", "Staging database health check failed: runtime database host does not match"],
  ["databaseNameMismatch", "Staging database health check failed: runtime database name does not match"],
  ["migrationRoleConfiguredForRuntime", "Staging database health check failed: migration database role is configured for runtime"],
  ["databaseUrlNotPooled", "Staging database health check failed: runtime database URL is not pooled"],
  ["databaseUrlInvalid", "Staging database health check failed: runtime database URL is invalid"],
  ["databaseUrlProtocolInvalid", "Staging database health check failed: runtime database URL protocol is invalid"],
  ["connectionOrIdentityUnavailable", "Staging database health check failed: connection or identity check unavailable"],
];

const vercelCliFailurePatterns = [
  ["authentication_or_authorization", /\b(?:401|403|unauthori[sz]ed|forbidden|permission denied|access denied)\b/i],
  ["personal_account_or_plan_restriction", /\b(?:hobby|personal account|team-owned projects only|team-owned project|plan limitation|upgrade)\b/i],
  ["deployment_not_found", /\b(?:404|not found|does not exist|doesn't exist)\b/i],
  ["invalid_command_or_options", /\b(?:unknown option|unrecognized option|usage error|invalid argument|unknown command)\b/i],
  ["network_or_service_failure", /\b(?:ECONN[A-Z]+|ETIMEDOUT|ENOTFOUND|fetch failed|service unavailable)\b/i],
];

export function summarizeVercelRuntimeLogs(jsonLines) {
  if (typeof jsonLines !== "string") {
    throw new Error("Vercel runtime log output is invalid.");
  }

  const summary = {
    runtimeErrorRecords: 0,
    runtimeIdentityUnavailable: 0,
    databaseIdentityMismatch: 0,
    connectedDatabaseNameMismatch: 0,
    databaseHostMismatch: 0,
    databaseNameMismatch: 0,
    migrationRoleConfiguredForRuntime: 0,
    databaseUrlNotPooled: 0,
    databaseUrlInvalid: 0,
    databaseUrlProtocolInvalid: 0,
    connectionOrIdentityUnavailable: 0,
    otherRuntimeErrors: 0,
  };

  for (const line of jsonLines.split(/\r?\n/).filter(Boolean)) {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      throw new Error("Vercel runtime log output is not valid JSON Lines; contents withheld.");
    }

    if (record?.type !== "log") continue;
    summary.runtimeErrorRecords += 1;
    const data = JSON.stringify(record.data ?? {});
    const matchedError = knownRuntimeErrors.find(([, message]) => data.includes(message));
    if (matchedError) summary[matchedError[0]] += 1;
    else summary.otherRuntimeErrors += 1;
  }

  return summary;
}

export function formatVercelRuntimeLogSummary(summary) {
  return [
    `Vercel runtime error records: ${summary.runtimeErrorRecords}`,
    `Runtime identity unavailable: ${summary.runtimeIdentityUnavailable}`,
    `Database identity mismatch (legacy logs): ${summary.databaseIdentityMismatch}`,
    `Connected database name mismatch: ${summary.connectedDatabaseNameMismatch}`,
    `Database host mismatch: ${summary.databaseHostMismatch}`,
    `Database name mismatch: ${summary.databaseNameMismatch}`,
    `Migration role configured for runtime: ${summary.migrationRoleConfiguredForRuntime}`,
    `Database URL not pooled: ${summary.databaseUrlNotPooled}`,
    `Database URL invalid: ${summary.databaseUrlInvalid}`,
    `Database URL protocol invalid: ${summary.databaseUrlProtocolInvalid}`,
    `Connection or identity unavailable: ${summary.connectionOrIdentityUnavailable}`,
    `Other runtime errors (contents withheld): ${summary.otherRuntimeErrors}`,
  ].join("\n");
}

export function classifyVercelCliFailure(stderr) {
  if (typeof stderr !== "string") {
    throw new Error("Vercel CLI error output is invalid.");
  }

  return vercelCliFailurePatterns.find(([, pattern]) => pattern.test(stderr))?.[0]
    ?? "unclassified_cli_failure";
}

export function formatVercelCliFailure(stderr) {
  return `Vercel CLI failure category: ${classifyVercelCliFailure(stderr)}`;
}
