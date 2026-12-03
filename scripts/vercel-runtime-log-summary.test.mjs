import assert from "node:assert/strict";
import test from "node:test";

import {
  formatVercelRuntimeLogSummary,
  summarizeVercelRuntimeLogs,
} from "./vercel-runtime-log-summary.mjs";

test("runtime log summary classifies health failures and withholds raw messages", () => {
  const jsonLines = [
    { type: "log", data: { message: "Staging database health check failed: runtime database identity is unavailable" } },
    { type: "log", data: { message: "Staging database health check failed: database identity does not match" } },
    { type: "log", data: { message: "Staging database health check failed: connection or identity check unavailable" } },
    { type: "log", data: { message: "Other error with secret-value" } },
    { type: "summary", data: { recordsReturned: 4 } },
  ].map((record) => JSON.stringify(record)).join("\n");

  const summary = summarizeVercelRuntimeLogs(jsonLines);
  assert.deepEqual(summary, {
    runtimeErrorRecords: 4,
    runtimeIdentityUnavailable: 1,
    databaseIdentityMismatch: 1,
    connectionOrIdentityUnavailable: 1,
    otherRuntimeErrors: 1,
  });
  assert.equal(formatVercelRuntimeLogSummary(summary).includes("secret-value"), false);
});

test("runtime log summary rejects malformed JSON without echoing its contents", () => {
  assert.throws(
    () => summarizeVercelRuntimeLogs('{"token":"private'),
    (error) => error.message.includes("contents withheld")
      && !error.message.includes("private"),
  );
});
