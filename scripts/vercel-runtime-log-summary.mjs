const knownRuntimeErrors = [
  ["runtimeIdentityUnavailable", "Staging database health check failed: runtime database identity is unavailable"],
  ["databaseIdentityMismatch", "Staging database health check failed: database identity does not match"],
  ["connectionOrIdentityUnavailable", "Staging database health check failed: connection or identity check unavailable"],
];

export function summarizeVercelRuntimeLogs(jsonLines) {
  if (typeof jsonLines !== "string") {
    throw new Error("Vercel runtime log output is invalid.");
  }

  const summary = {
    runtimeErrorRecords: 0,
    runtimeIdentityUnavailable: 0,
    databaseIdentityMismatch: 0,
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
    `Database identity mismatch: ${summary.databaseIdentityMismatch}`,
    `Connection or identity unavailable: ${summary.connectionOrIdentityUnavailable}`,
    `Other runtime errors (contents withheld): ${summary.otherRuntimeErrors}`,
  ].join("\n");
}
