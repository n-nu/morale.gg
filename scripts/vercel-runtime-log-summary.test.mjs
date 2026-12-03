import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyVercelCliFailure,
  formatVercelCliFailure,
  formatVercelRuntimeLogSummary,
  summarizeVercelRuntimeLogs,
} from "./vercel-runtime-log-summary.mjs";

test("Vercel CLI failure categories are safe and do not echo raw errors", () => {
  const privateError = "Team-owned projects only: private-token-value";
  assert.equal(classifyVercelCliFailure(privateError), "personal_account_or_plan_restriction");
  assert.equal(formatVercelCliFailure(privateError), "Vercel CLI failure category: personal_account_or_plan_restriction");
  assert.equal(formatVercelCliFailure(privateError).includes("private-token-value"), false);
  assert.equal(classifyVercelCliFailure("request failed with 403"), "authentication_or_authorization");
  assert.equal(classifyVercelCliFailure("deployment not found"), "deployment_not_found");
  assert.equal(classifyVercelCliFailure("unknown option: --bad"), "invalid_command_or_options");
  assert.equal(classifyVercelCliFailure("unexpected response"), "unclassified_cli_failure");
});

test("runtime log summary classifies health failures and withholds raw messages", () => {
  const jsonLines = [
    { type: "log", data: { message: "Staging database health check failed: runtime database identity is unavailable" } },
    { type: "log", data: { message: "Staging database health check failed: database identity does not match" } },
    { type: "log", data: { message: "Staging database health check failed: runtime database host does not match" } },
    { type: "log", data: { message: "Staging database health check failed: migration database role is configured for runtime" } },
    { type: "log", data: { message: "Staging database health check failed: connection or identity check unavailable" } },
    { type: "log", data: { message: "Other error with secret-value" } },
    { type: "summary", data: { recordsReturned: 4 } },
  ].map((record) => JSON.stringify(record)).join("\n");

  const summary = summarizeVercelRuntimeLogs(jsonLines);
  assert.deepEqual(summary, {
    runtimeErrorRecords: 6,
    runtimeIdentityUnavailable: 1,
    databaseIdentityMismatch: 1,
    connectedDatabaseNameMismatch: 0,
    databaseHostMismatch: 1,
    databaseNameMismatch: 0,
    migrationRoleConfiguredForRuntime: 1,
    databaseUrlNotPooled: 0,
    databaseUrlInvalid: 0,
    databaseUrlProtocolInvalid: 0,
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
