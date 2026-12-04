import assert from "node:assert/strict";
import test from "node:test";

import {
  checkStagingRedemptionRateLimit,
  formatStagingCode,
  getDeploymentEnvironment,
  getStagingSessionExpiresAt,
  hashStagingCode,
  normalizeStagingCode,
} from "./staging-access";

test("deployment environment is fail-closed and explicit", () => {
  assert.equal(getDeploymentEnvironment({ APP_ENV: "production", STAGING_ACCESS_ENABLED: "true" }), "production");
  assert.equal(getDeploymentEnvironment({ VERCEL_ENV: "production", STAGING_ACCESS_ENABLED: "true" }), "production");
  assert.equal(getDeploymentEnvironment({ APP_ENV: "staging" }), "staging");
  assert.equal(getDeploymentEnvironment({ STAGING_ACCESS_ENABLED: "true" }), "staging");
  assert.equal(getDeploymentEnvironment({ VERCEL_ENV: "preview" }), "preview");
  assert.equal(getDeploymentEnvironment({}), "local");
});

test("runtime deployment environment reads the configured Staging marker", (t) => {
  const previous = {
    APP_ENV: process.env.APP_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    STAGING_ACCESS_ENABLED: process.env.STAGING_ACCESS_ENABLED,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.APP_ENV = "staging";
  process.env.VERCEL_ENV = "preview";
  delete process.env.STAGING_ACCESS_ENABLED;
  assert.equal(getDeploymentEnvironment(), "staging");
});

test("access codes normalize consistently and are formatted readably", () => {
  assert.equal(normalizeStagingCode("ta7k-9qfm-x2dp"), "TA7K9QFMX2DP");
  assert.equal(formatStagingCode("ta7k-9qfm-x2dp"), "TA7K-9QFM-X2DP");
});

test("code hashes are one-way and keyed by configuration", () => {
  const first = hashStagingCode("TA7K-9QFM-X2DP", {
    NODE_ENV: "test",
    STAGING_ACCESS_CODE_SECRET: "test-code-secret",
  });
  const second = hashStagingCode("TA7K9QFMX2DP", {
    NODE_ENV: "test",
    STAGING_ACCESS_CODE_SECRET: "test-code-secret",
  });
  assert.equal(first, second);
  assert.notEqual(first, "TA7K-9QFM-X2DP");
  assert.equal(first.length, 64);
});

test("session expiration never exceeds grant expiration", () => {
  const now = new Date("2026-11-30T20:00:00Z");
  assert.equal(
    getStagingSessionExpiresAt(new Date("2026-12-01T20:00:00Z"), now).toISOString(),
    "2026-12-01T20:00:00.000Z",
  );
  assert.equal(
    getStagingSessionExpiresAt(new Date("2026-12-02T20:00:00Z"), now).toISOString(),
    "2026-12-01T20:00:00.000Z",
  );
});

test("invalid redemption attempts are rate limited", () => {
  const now = 1_000;
  assert.equal(checkStagingRedemptionRateLimit("tester", now, 2, 10_000), true);
  assert.equal(checkStagingRedemptionRateLimit("tester", now + 1, 2, 10_000), true);
  assert.equal(checkStagingRedemptionRateLimit("tester", now + 2, 2, 10_000), false);
  assert.equal(checkStagingRedemptionRateLimit("other", now + 2, 2, 10_000), true);
});
