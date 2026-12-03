import assert from "node:assert/strict";
import test from "node:test";

import {
  getStagingRuntimeBuildEnvironment,
  getStagingRuntimeDatabaseIdentityFailure,
  matchesStagingRuntimeDatabase,
} from "./staging-runtime-identity";

const runtimePassword = "test-runtime-password";
const expectedHost = "ep-staging.c-15.us-east-1.aws.neon.tech";
const expectedDatabase = "neondb";
const identity = {
  expectedHost,
  expectedDatabase,
  currentDatabase: expectedDatabase,
};

test("Staging release builds embed the Staging marker only with complete database identity", () => {
  assert.deepEqual(getStagingRuntimeBuildEnvironment(), {});
  assert.deepEqual(getStagingRuntimeBuildEnvironment(expectedHost), {});
  assert.deepEqual(getStagingRuntimeBuildEnvironment(expectedHost, expectedDatabase), {
    APP_ENV: "staging",
    STAGING_RUNTIME_EXPECTED_DATABASE_HOST: expectedHost,
    STAGING_RUNTIME_EXPECTED_DATABASE_NAME: expectedDatabase,
  });
});

test("Staging runtime identity requires the pooled expected host and database", () => {
  assert.equal(
    matchesStagingRuntimeDatabase({
      ...identity,
      databaseUrl: `postgresql://runtime_user:${runtimePassword}@ep-staging-pooler.c-15.us-east-1.aws.neon.tech/neondb`,
    }),
    true,
  );
  assert.equal(
    matchesStagingRuntimeDatabase({
      ...identity,
      databaseUrl: `postgresql://runtime_user:${runtimePassword}@ep-preview-pooler.c-15.us-east-1.aws.neon.tech/neondb`,
    }),
    false,
  );
  assert.equal(
    matchesStagingRuntimeDatabase({
      ...identity,
      databaseUrl: `postgresql://runtime_user:${runtimePassword}@ep-staging.c-15.us-east-1.aws.neon.tech/neondb`,
    }),
    false,
  );
  assert.equal(
    matchesStagingRuntimeDatabase({
      ...identity,
      databaseUrl: `postgresql://morale_staging_migrator:${runtimePassword}@ep-staging-pooler.c-15.us-east-1.aws.neon.tech/neondb`,
    }),
    false,
  );
  assert.equal(
    matchesStagingRuntimeDatabase({
      ...identity,
      databaseUrl: `postgresql://runtime_user:${runtimePassword}@ep-staging-pooler.c-15.us-east-1.aws.neon.tech/neondb`,
      currentDatabase: "preview_db",
    }),
    false,
  );
});

test("Staging runtime identity diagnostics return only the failed check category", () => {
  const url = "postgresql://runtime_user:test-password@ep-staging-pooler.c-15.us-east-1.aws.neon.tech/neondb";
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url,
  }), null);
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url.replace("ep-staging-pooler", "ep-preview-pooler"),
  }), "runtime database host does not match");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url.replace("/neondb", "/preview_db"),
  }), "runtime database name does not match");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url.replace("runtime_user", "morale_staging_migrator"),
  }), "migration database role is configured for runtime");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url.replace("-pooler", ""),
  }), "runtime database URL is not pooled");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: url,
    currentDatabase: "preview_db",
  }), "connected database name does not match");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: "not-a-url",
  }), "runtime database URL is invalid");
  assert.equal(getStagingRuntimeDatabaseIdentityFailure({
    ...identity,
    databaseUrl: undefined,
  }), "runtime database identity is unavailable");
});
