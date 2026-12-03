import assert from "node:assert/strict";
import test from "node:test";

import { matchesStagingRuntimeDatabase } from "./staging-runtime-identity";

const runtimePassword = "test-runtime-password";
const expectedHost = "ep-staging.c-15.us-east-1.aws.neon.tech";
const expectedDatabase = "neondb";
const identity = {
  expectedHost,
  expectedDatabase,
  currentDatabase: expectedDatabase,
};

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
