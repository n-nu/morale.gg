import assert from "node:assert/strict";
import test from "node:test";
import {
  verifyVercelDeployment,
  verifyVercelAlias,
  verifyVercelProject,
  verifyVercelProjectDomain,
  verifyVercelProjectLink,
  fetchVercelPreviewBranchEnvironmentMetadata,
  verifyVercelRuntimeEnvironmentMetadata,
  normalizeVercelDeploymentHostname,
  createVercelDeploymentApiUrl,
  createVercelDeploymentListApiUrl,
  verifyVercelRestoreTarget,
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

test("Staging runtime metadata reads only candidate Preview branch variable scope", async () => {
  let requestUrl;
  const variables = await fetchVercelPreviewBranchEnvironmentMetadata({
    token: "test-token",
    projectId: "prj_test",
    accountId: "team_test",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      assert.equal(options.headers.Authorization, "Bearer test-token");
      return {
        ok: true,
        json: async () => ({
          envs: [
            {
              key: "DATABASE_URL",
              value: "[SENSITIVE]",
              target: ["preview"],
              gitBranch: "morale-candidate",
              type: "secret",
              visibility: "secret",
              decrypted: false,
            },
          ],
          pagination: { next: null },
        }),
      };
    },
  });

  assert.equal(requestUrl.pathname, "/v10/projects/prj_test/env");
  assert.equal(requestUrl.searchParams.get("gitBranch"), "morale-candidate");
  assert.equal(requestUrl.searchParams.get("decrypt"), "false");
  assert.equal(requestUrl.searchParams.get("teamId"), "team_test");
  assert.deepEqual(variables.map(({ key, target, gitBranch }) => ({ key, target, gitBranch })), [
    { key: "DATABASE_URL", target: "preview", gitBranch: "morale-candidate" },
  ]);
  assert.equal(JSON.stringify(variables).includes("[SENSITIVE]"), false);
  assert.equal(
    verifyVercelRuntimeEnvironmentMetadata(
      { DATABASE_URL: "[SENSITIVE]" },
      variables,
    ),
    undefined,
  );
});

test("Staging runtime metadata fails closed without leaking API secrets", async () => {
  await assert.rejects(
    fetchVercelPreviewBranchEnvironmentMetadata({
      token: "test-token",
      projectId: "prj_test",
      accountId: "team_test",
      fetchImpl: async () => ({ ok: false, status: 403 }),
    }),
    (error) => {
      assert.match(error.message, /HTTP 403/);
      assert.equal(error.message.includes("test-token"), false);
      return true;
    },
  );
  await assert.rejects(
    fetchVercelPreviewBranchEnvironmentMetadata({
      token: "test-token",
      projectId: "prj_test",
      accountId: "team_test",
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          envs: [{ key: "DATABASE_URL", value: "unrelated-secret", target: ["production"], gitBranch: null }],
          pagination: { next: null },
        }),
      }),
    }),
    (error) => {
      assert.match(error.message, /outside the candidate branch filter/);
      assert.equal(error.message.includes("unrelated-secret"), false);
      return true;
    },
  );
  await assert.rejects(
    fetchVercelPreviewBranchEnvironmentMetadata({
      token: "test-token",
      projectId: "prj_test",
      accountId: "team_test",
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          envs: [{
            key: "DATABASE_URL",
            value: "[SENSITIVE]",
            target: ["preview"],
            gitBranch: "morale-candidate",
            type: "encrypted",
            visibility: "config",
            decrypted: false,
          }],
          pagination: { next: null },
        }),
      }),
    }),
    (error) => {
      assert.match(error.message, /not classified as a Secret/);
      assert.equal(error.message.includes("[SENSITIVE]"), false);
      return true;
    },
  );
});

test("Staging runtime metadata rejects migration credentials and missing branch targets", () => {
  const branchVariables = [{ key: "DATABASE_URL" }];
  assert.throws(
    () => verifyVercelRuntimeEnvironmentMetadata(
      { DATABASE_URL: "[SENSITIVE]", APP_ENV: "staging", STAGING_DATABASE_URL: "present" },
      branchVariables,
    ),
    /migration-specific database credential/,
  );
  assert.throws(
    () => verifyVercelRuntimeEnvironmentMetadata({ APP_ENV: "staging" }, []),
    /no branch-specific runtime DATABASE_URL/,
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

test("candidate must be ready, unaliased, and match the exact Staging commit", () => {
  const deployment = {
    id: "dpl_test",
    url: "morale-gg-test.vercel.app",
    projectId: "prj_test",
    readyState: "READY",
    target: null,
    alias: ["morale-gg-test.vercel.app"],
    meta: {
      githubCommitSha: "a".repeat(40),
      githubCommitRef: "morale-candidate",
      moraleReleaseEnvironment: "staging",
    },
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
    () => verifyVercelDeployment({
      ...deployment,
      meta: { ...deployment.meta, moraleReleaseEnvironment: "preview" },
    }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /Staging release environment/,
  );
  assert.throws(
    () => verifyVercelDeployment({
      ...deployment,
      gitSource: { ref: "staging" },
    }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /auto-aliased Staging branch/,
  );
  assert.throws(
    () => verifyVercelDeployment({
      ...deployment,
      meta: { ...deployment.meta, githubCommitRef: "staging" },
    }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /auto-aliased Staging branch/,
  );
  assert.throws(
    () => verifyVercelDeployment({ ...deployment, alias: [...deployment.alias, "staging.morale.gg"] }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /already has the Staging domain alias/,
  );
  assert.throws(
    () => verifyVercelDeployment({ ...deployment, alias: undefined }, {
      expectedProjectId: "prj_test",
      expectedCommit: "a".repeat(40),
      stagingDomain: "staging.morale.gg",
    }),
    /aliases metadata is missing/,
  );
});

test("Vercel deployment URLs normalize to safe HTTPS Preview hostnames", () => {
  assert.equal(
    normalizeVercelDeploymentHostname("https://morale-rbka8nqm6-moralegg.vercel.app"),
    "morale-rbka8nqm6-moralegg.vercel.app",
  );
  assert.equal(
    normalizeVercelDeploymentHostname("morale-rbka8nqm6-moralegg.vercel.app"),
    "morale-rbka8nqm6-moralegg.vercel.app",
  );
  for (const value of [
    "http://morale-rbka8nqm6-moralegg.vercel.app",
    "https://user@morale-rbka8nqm6-moralegg.vercel.app",
    "https://morale-rbka8nqm6-moralegg.vercel.app/path",
    "https://untrusted.example",
  ]) {
    assert.throws(() => normalizeVercelDeploymentHostname(value), /invalid deployment URL/);
  }
});

test("deployment API requests are scoped to the verified account", () => {
  const url = new URL(createVercelDeploymentApiUrl(
    "morale-rbka8nqm6-moralegg.vercel.app",
    "team_test",
  ));
  assert.equal(url.pathname, "/v13/deployments/morale-rbka8nqm6-moralegg.vercel.app");
  assert.equal(url.searchParams.get("withGitRepoInfo"), "true");
  assert.equal(url.searchParams.get("teamId"), "team_test");
});

test("Staging deployment history lookup is project, branch, and account scoped", () => {
  const url = new URL(createVercelDeploymentListApiUrl("prj_test", "user_test"));
  assert.equal(url.pathname, "/v7/deployments");
  assert.equal(url.searchParams.get("projectId"), "prj_test");
  assert.equal(url.searchParams.get("teamId"), "user_test");
  assert.equal(url.searchParams.get("branch"), "staging");
  assert.equal(url.searchParams.get("limit"), "10");
});

test("manual alias recovery accepts only a READY Staging deployment in the expected project", () => {
  const deployment = {
    id: "dpl_test",
    projectId: "prj_test",
    readyState: "READY",
    target: null,
    meta: { githubCommitRef: "staging" },
  };
  assert.equal(
    verifyVercelRestoreTarget(deployment, {
      expectedProjectId: "prj_test",
      expectedDeploymentId: "dpl_test",
    }),
    "dpl_test",
  );
  for (const invalid of [
    { ...deployment, projectId: "prj_other" },
    { ...deployment, readyState: "BUILDING" },
    { ...deployment, target: "production" },
    { ...deployment, meta: { githubCommitRef: "main" } },
  ]) {
    assert.throws(
      () => verifyVercelRestoreTarget(invalid, {
        expectedProjectId: "prj_test",
        expectedDeploymentId: "dpl_test",
      }),
      /READY Staging deployment/,
    );
  }
});
