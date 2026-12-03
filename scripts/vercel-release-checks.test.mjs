import assert from "node:assert/strict";
import test from "node:test";
import {
  verifyVercelDeployment,
  verifyVercelAlias,
  verifyVercelProject,
  verifyVercelProjectDomain,
  verifyVercelProjectLink,
  verifyVercelRuntimeEnvironment,
} from "./vercel-release-checks.mjs";

test("Vercel project identity requires the configured project and owner", () => {
  assert.deepEqual(
    verifyVercelProject({ id: "prj_test", accountId: "user_test" }, "prj_test"),
    { accountId: "user_test" },
  );
  assert.throws(
    () => verifyVercelProject({ id: "prj_other", accountId: "user_test" }, "prj_test"),
    /project identity/,
  );
  assert.throws(
    () => verifyVercelProject({ id: "prj_test" }, "prj_test"),
    /project identity/,
  );
});

test("Vercel project domain must be exact and verified", () => {
  const domain = { name: "staging.morale.gg", projectId: "prj_test", verified: true };
  assert.doesNotThrow(() => verifyVercelProjectDomain(domain, "prj_test", "staging.morale.gg"));
  assert.throws(
    () => verifyVercelProjectDomain({ ...domain, verified: false }, "prj_test", "staging.morale.gg"),
    /domain is not verified/,
  );
  assert.throws(
    () => verifyVercelProjectDomain({ ...domain, projectId: "prj_other" }, "prj_test", "staging.morale.gg"),
    /domain is not verified/,
  );
});

test("pulled project link owner must match the verified personal project owner", () => {
  assert.equal(
    verifyVercelProjectLink({ projectId: "prj_test", orgId: "user_test" }, "prj_test", "user_test"),
    "user_test",
  );
  assert.throws(
    () => verifyVercelProjectLink({ projectId: "prj_test", orgId: "team_other" }, "prj_test", "user_test"),
    /project link/,
  );
});

test("Staging alias verification requires the exact project and deployment", () => {
  const alias = {
    alias: "staging.morale.gg",
    projectId: "prj_test",
    deploymentId: "dpl_test",
  };
  assert.equal(
    verifyVercelAlias(alias, "prj_test", "staging.morale.gg", "dpl_test"),
    "dpl_test",
  );
  assert.throws(
    () => verifyVercelAlias({ ...alias, projectId: "prj_other" }, "prj_test", alias.alias),
    /expected project and deployment/,
  );
  assert.throws(
    () => verifyVercelAlias(alias, "prj_test", alias.alias, "dpl_other"),
    /expected project and deployment/,
  );
});

test("Vercel runtime configuration must target pooled Staging with a separate runtime role", () => {
  const environment = {
    DATABASE_URL: "postgresql://runtime_user:secret@ep-staging-pooler.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require",
    APP_ENV: "staging",
  };
  assert.doesNotThrow(() => verifyVercelRuntimeEnvironment(
    environment,
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ));
  assert.doesNotThrow(() => verifyVercelRuntimeEnvironment(
    {
      ...environment,
      DATABASE_URL_UNPOOLED: "postgresql://runtime_user:secret@ep-staging.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require",
    },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ));
  assert.throws(() => verifyVercelRuntimeEnvironment(
    { ...environment, DATABASE_URL: environment.DATABASE_URL.replace("ep-staging", "ep-preview") },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ), /does not match/);
  assert.throws(() => verifyVercelRuntimeEnvironment(
    { ...environment, DATABASE_URL: environment.DATABASE_URL.replace("runtime_user", "morale_staging_migrator") },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ), /migration role/);
  assert.throws(() => verifyVercelRuntimeEnvironment(
    { ...environment, STAGING_DATABASE_URL: "present-but-never-logged" },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ), /migration-specific/);
  assert.throws(() => verifyVercelRuntimeEnvironment(
    {
      ...environment,
      DATABASE_URL_UNPOOLED: "postgresql://morale_staging_migrator:secret@ep-staging.c-15.us-east-1.aws.neon.tech/neondb?sslmode=require",
    },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ), /migration role/);
  assert.throws(() => verifyVercelRuntimeEnvironment(
    { ...environment, APP_ENV: "preview" },
    "ep-staging.c-15.us-east-1.aws.neon.tech",
    "neondb",
  ), /not marked as Staging/);
  const invalidUrl = "postgresql://runtime-secret@invalid host/neondb";
  assert.throws(
    () => verifyVercelRuntimeEnvironment(
      { ...environment, DATABASE_URL: invalidUrl },
      "ep-staging.c-15.us-east-1.aws.neon.tech",
      "neondb",
    ),
    (error) => {
      assert.match(error.message, /scheme=postgresql, outerQuotes=false, whitespace=true/);
      assert.equal(error.message.includes("runtime-secret"), false);
      return true;
    },
  );
});

test("candidate must be ready, unaliased, and match the exact Staging commit", () => {
  const deployment = {
    id: "dpl_test",
    url: "morale-gg-test.vercel.app",
    projectId: "prj_test",
    readyState: "READY",
    target: null,
    alias: ["morale-gg-test.vercel.app"],
    meta: { githubCommitSha: "a".repeat(40), githubCommitRef: "staging" },
  };
  assert.deepEqual(
    verifyVercelDeployment(deployment, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    { deploymentId: "dpl_test", deploymentUrl: "morale-gg-test.vercel.app" },
  );
  assert.throws(
    () => verifyVercelDeployment({ ...deployment, target: "production" }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /ready Preview/,
  );
  assert.throws(
    () => verifyVercelDeployment({ ...deployment, meta: { ...deployment.meta, githubCommitSha: "b".repeat(40) } }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /requested release commit/,
  );
  assert.throws(
    () => verifyVercelDeployment({ ...deployment, alias: [...deployment.alias, "staging.morale.gg"] }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /already has the Staging domain/,
  );
});
