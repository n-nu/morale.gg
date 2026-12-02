import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyMigration,
  readMigrationNames,
  verifyDatabaseIdentity,
} from "./release-lifecycle-lib.mjs";

test("identity verification rejects missing and mismatched staging targets", () => {
  const base = {
    RELEASE_DATABASE_PROJECT_ID: "project",
    RELEASE_DATABASE_ENDPOINT_ID: "endpoint",
    RELEASE_DATABASE_BRANCH_ID: "branch",
    RELEASE_DATABASE_NAME: "morale_staging",
    RELEASE_DATABASE_HOST: "ep-example-pooler.us-east-2.aws.neon.tech",
  };
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-example-pooler.us-east-2.aws.neon.tech/morale_staging?sslmode=require",
    base,
  ).ok, true);

  assert.equal(verifyDatabaseIdentity("staging", "postgresql://user:pass@ep-example-pooler.us-east-2.aws.neon.tech/morale_staging?sslmode=require", {}).ok, false);
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://user:pass@ep-example-pooler.us-east-2.aws.neon.tech/wrong_database?sslmode=require",
    base,
  ).ok, false);
});

test("local and preview URLs are not accepted as hosted staging targets", () => {
  assert.equal(verifyDatabaseIdentity(
    "staging",
    "postgresql://morale:password@127.0.0.1:5432/morale",
    {
      RELEASE_DATABASE_PROJECT_ID: "project",
      RELEASE_DATABASE_ENDPOINT_ID: "endpoint",
      RELEASE_DATABASE_BRANCH_ID: "branch",
      RELEASE_DATABASE_NAME: "morale",
    },
  ).ok, false);
});

test("documented trigger-disabling migrations are high risk", () => {
  const foundation = classifyMigration("20261201120000_game_version_foundation");
  assert.equal(foundation.risk, "high");
  assert.equal(foundation.reviewRequired, true);

  const stats = classifyMigration("20261201150000_independent_dynamic_stats");
  assert.equal(stats.risk, "high");
  assert.equal(stats.reviewRequired, true);
});

test("migration discovery is deterministic", () => {
  const names = readMigrationNames();
  assert.equal(names.length > 0, true);
  assert.deepEqual(names, [...names].sort());
});
