import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const API_ORIGIN = "https://api.vercel.com";

function requireValue(value, label) {
  if (!value) throw new Error(`${label} is required`);
  return value;
}

function appendOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  }
}

async function request(path, { method = "GET", body } = {}) {
  const token = requireValue(process.env.VERCEL_TOKEN, "VERCEL_TOKEN");
  const response = await fetch(new URL(path, API_ORIGIN), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Vercel API ${method} request failed (HTTP ${response.status})`);
  }
  return response.json();
}

export function verifyVercelProject(project, expectedProjectId) {
  if (
    !project
    || project.id !== expectedProjectId
    || typeof project.accountId !== "string"
    || !project.accountId
  ) {
    throw new Error("Vercel project identity does not match the configured project");
  }
  return { accountId: project.accountId };
}

export function verifyVercelProjectDomain(domainInfo, expectedProjectId, expectedDomain) {
  if (
    !domainInfo
    || domainInfo.projectId !== expectedProjectId
    || domainInfo.name !== expectedDomain
    || domainInfo.verified !== true
  ) {
    throw new Error("Staging domain is not verified for the configured Vercel project");
  }
}

export function verifyVercelProjectLink(projectLink, expectedProjectId, expectedAccountId) {
  if (
    !projectLink
    || projectLink.projectId !== expectedProjectId
    || projectLink.orgId !== expectedAccountId
  ) {
    throw new Error("Pulled Vercel project link does not match the verified project owner");
  }
  return projectLink.orgId;
}

export async function fetchVercelPreviewBranchEnvironmentMetadata({
  token,
  projectId,
  accountId,
  gitBranch = "staging",
  fetchImpl = fetch,
}) {
  requireValue(token, "VERCEL_TOKEN");
  requireValue(projectId, "VERCEL_PROJECT_ID");
  requireValue(accountId, "VERCEL_ACCOUNT_ID");
  const url = new URL(`/v10/projects/${encodeURIComponent(projectId)}/env`, API_ORIGIN);
  url.searchParams.set("gitBranch", gitBranch);
  url.searchParams.set("decrypt", "false");
  url.searchParams.set("teamId", accountId);

  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Unable to verify Vercel Preview environment (HTTP ${response.status})`);
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Vercel Preview environment response is invalid");
  }
  const variables = Array.isArray(payload) ? payload : payload?.envs;
  if (!Array.isArray(variables) || payload?.pagination?.next != null) {
    throw new Error("Vercel Preview environment response is incomplete");
  }

  const variablesByKey = new Map();
  for (const variable of variables) {
    if (!variable || variable.gitBranch !== gitBranch) {
      throw new Error("Vercel returned environment variables outside the Staging branch filter");
    }
    const targets = Array.isArray(variable.target)
      ? variable.target
      : typeof variable.target === "string"
        ? [variable.target]
        : [];
    if (!targets.includes("preview")) {
      throw new Error("Vercel returned a non-Preview variable for the Staging branch");
    }
    if (typeof variable.key !== "string" || !variable.key) {
      throw new Error("Vercel Preview environment contains an invalid variable");
    }
    if (variablesByKey.has(variable.key)) {
      throw new Error("Vercel Preview environment contains duplicate Staging variables");
    }
    if (
      variable.key === "DATABASE_URL"
      && !(
        variable.visibility === "secret"
        || variable.type === "secret"
        || variable.type === "sensitive"
      )
    ) {
      throw new Error("Vercel Staging DATABASE_URL is not classified as a Secret");
    }
    variablesByKey.set(variable.key, {
      key: variable.key,
      target: "preview",
      gitBranch,
      type: variable.type,
      visibility: variable.visibility,
    });
  }

  if (!variablesByKey.has("DATABASE_URL")) {
    throw new Error("Vercel has no Staging branch-specific runtime DATABASE_URL");
  }
  return [...variablesByKey.values()];
}

export function verifyVercelRuntimeEnvironmentMetadata(environment, branchVariables) {
  const branchKeys = new Set(branchVariables.map(({ key }) => key));
  if (
    typeof environment.DATABASE_URL !== "string"
    || !environment.DATABASE_URL
    || !branchKeys.has("DATABASE_URL")
  ) {
    throw new Error("Vercel Staging configuration has no branch-specific runtime DATABASE_URL");
  }

  const configuredKeys = new Set([...Object.keys(environment), ...branchKeys]);
  const migrationCredentialKeys = [...configuredKeys].filter((key) =>
    /^(?:STAGING|PRODUCTION|MIGRATION|PRISMA_MIGRATION).*DATABASE_URL$|^(?:DATABASE|POSTGRES)_URL.*(?:MIGRATION|STAGING|PRODUCTION)/i.test(key),
  );
  if (migrationCredentialKeys.length) {
    throw new Error("Vercel runtime configuration contains a migration-specific database credential");
  }
}

export function verifyVercelAlias(aliasInfo, expectedProjectId, expectedDomain, expectedDeploymentId) {
  if (
    !aliasInfo
    || aliasInfo.alias !== expectedDomain
    || aliasInfo.projectId !== expectedProjectId
    || (expectedDeploymentId && aliasInfo.deploymentId !== expectedDeploymentId)
    || typeof aliasInfo.deploymentId !== "string"
  ) {
    throw new Error("Vercel alias does not point to the expected project and deployment");
  }
  return aliasInfo.deploymentId;
}

export function normalizeVercelDeploymentHostname(value) {
  if (typeof value !== "string" || !value) {
    throw new Error("Vercel returned an invalid deployment URL");
  }

  let url;
  try {
    url = new URL(value.startsWith("https://") ? value : `https://${value}`);
  } catch {
    throw new Error("Vercel returned an invalid deployment URL");
  }
  if (
    url.protocol !== "https:"
    || url.username
    || url.password
    || url.pathname !== "/"
    || url.search
    || url.hash
    || !url.hostname.endsWith(".vercel.app")
  ) {
    throw new Error("Vercel returned an invalid deployment URL");
  }
  return url.hostname;
}

export function createVercelDeploymentApiUrl(deploymentUrl, accountId) {
  const url = new URL(`/v13/deployments/${encodeURIComponent(deploymentUrl)}`, API_ORIGIN);
  url.searchParams.set("withGitRepoInfo", "true");
  if (accountId) url.searchParams.set("teamId", accountId);
  return url.toString();
}

function deploymentMetadata(deployment) {
  if (deployment?.meta && typeof deployment.meta === "object") return deployment.meta;
  if (typeof deployment?.meta === "string") {
    try {
      const metadata = JSON.parse(deployment.meta);
      if (metadata && typeof metadata === "object") return metadata;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function deploymentCommit(deployment) {
  const metadataSha = deploymentMetadata(deployment)?.githubCommitSha;
  return metadataSha ?? deployment?.gitSource?.sha;
}

function deploymentBranch(deployment) {
  const metadataBranch = deploymentMetadata(deployment)?.githubCommitRef;
  return metadataBranch ?? deployment?.gitSource?.ref;
}

export function verifyVercelDeployment(deployment, {
  expectedProjectId,
  expectedCommit,
  stagingDomain,
}) {
  if (!deployment || deployment.projectId !== expectedProjectId) {
    throw new Error("Candidate deployment belongs to an unexpected Vercel project");
  }
  if (deployment.readyState !== "READY" || deployment.target !== null) {
    throw new Error("Candidate deployment is not a ready Preview deployment");
  }
  if (deploymentCommit(deployment)?.toLowerCase() !== expectedCommit.toLowerCase()) {
    throw new Error("Candidate deployment commit does not match the requested release commit");
  }
  if (deploymentBranch(deployment) !== "staging") {
    throw new Error("Candidate deployment is not associated with the Staging branch");
  }
  if (!Array.isArray(deployment.alias)) {
    throw new Error("Candidate deployment aliases metadata is missing");
  }
  if (deployment.alias.includes(stagingDomain)) {
    throw new Error("Candidate deployment already has the Staging domain alias");
  }
  if (typeof deployment.id !== "string" || typeof deployment.url !== "string") {
    throw new Error("Vercel candidate deployment response is incomplete");
  }
  return { deploymentId: deployment.id, deploymentUrl: deployment.url };
}

async function inspectProjectDomain() {
  const projectId = requireValue(process.env.VERCEL_PROJECT_ID, "VERCEL_PROJECT_ID");
  const domain = requireValue(process.env.STAGING_DOMAIN, "STAGING_DOMAIN");
  const project = await request(`/v9/projects/${encodeURIComponent(projectId)}`);
  const projectIdentity = verifyVercelProject(project, projectId);

  const domainInfo = await request(
    `/v9/projects/${encodeURIComponent(projectId)}/domains/${encodeURIComponent(domain)}`,
  );
  verifyVercelProjectDomain(domainInfo, projectId, domain);

  const currentAlias = await getAlias(domain, projectId);
  const previousDeploymentId = currentAlias
    ? verifyVercelAlias(currentAlias, projectId, domain)
    : "";

  appendOutput("account_id", projectIdentity.accountId);
  appendOutput("previous_deployment_id", previousDeploymentId);
  console.log("Vercel project owner and verified Staging domain match; current alias state inspected.");
}

async function verifyProjectLink() {
  const projectId = requireValue(process.env.VERCEL_PROJECT_ID, "VERCEL_PROJECT_ID");
  const accountId = requireValue(process.env.VERCEL_ACCOUNT_ID, "VERCEL_ACCOUNT_ID");
  let projectLink;
  try {
    projectLink = JSON.parse(readFileSync(".vercel/project.json", "utf8"));
  } catch {
    throw new Error("Pulled Vercel project link is missing or invalid");
  }
  const ownerId = verifyVercelProjectLink(projectLink, projectId, accountId);
  appendFileSync(process.env.GITHUB_ENV, `VERCEL_ORG_ID=${ownerId}\n`);
  console.log("Pulled Vercel project link matches the verified project owner.");
}

async function verifyDeployment(url, expectedCommit) {
  const projectId = requireValue(process.env.VERCEL_PROJECT_ID, "VERCEL_PROJECT_ID");
  const domain = requireValue(process.env.STAGING_DOMAIN, "STAGING_DOMAIN");
  const deploymentUrl = requireValue(url, "deployment URL");
  const deadline = Date.now() + 5 * 60_000;

  while (Date.now() < deadline) {
    const deployment = await request(createVercelDeploymentApiUrl(deploymentUrl, process.env.VERCEL_ACCOUNT_ID));
    if (["ERROR", "CANCELED", "BLOCKED"].includes(deployment.readyState)) {
      throw new Error(`Vercel candidate deployment ended in ${deployment.readyState}`);
    }
    if (deployment.readyState === "READY") {
      const verified = verifyVercelDeployment(deployment, {
        expectedProjectId: projectId,
        expectedCommit,
        stagingDomain: domain,
      });
      appendOutput("deployment_id", verified.deploymentId);
      appendOutput("deployment_url", verified.deploymentUrl);
      console.log("Vercel candidate is READY, unaliased, and matches the exact Staging commit.");
      return;
    }
    await delay(5_000);
  }
  throw new Error("Timed out waiting for the Vercel candidate to become READY");
}

async function inspectCandidate(url, expectedCommit) {
  const projectId = requireValue(process.env.VERCEL_PROJECT_ID, "VERCEL_PROJECT_ID");
  const domain = requireValue(process.env.STAGING_DOMAIN, "STAGING_DOMAIN");
  const hostname = normalizeVercelDeploymentHostname(url);
  const deployment = await request(createVercelDeploymentApiUrl(hostname, process.env.VERCEL_ACCOUNT_ID));
  const alias = await getAlias(domain, projectId);
  const hasAliases = Array.isArray(deployment.alias);
  console.log(JSON.stringify({
    projectMatches: deployment.projectId === projectId,
    isReady: deployment.readyState === "READY",
    isPreview: deployment.target === null,
    commitMatches: deploymentCommit(deployment)?.toLowerCase() === expectedCommit.toLowerCase(),
    branchIsStaging: deploymentBranch(deployment) === "staging",
    aliasesMetadataPresent: hasAliases,
    hasStagingDomainAlias: hasAliases ? deployment.alias.includes(domain) : null,
    stagingDomainPointsToCandidate: alias?.deploymentId === deployment.id,
  }));
}

async function getAlias(domain, projectId) {
  const url = new URL(`/v4/aliases/${encodeURIComponent(domain)}`, API_ORIGIN);
  url.searchParams.set("projectId", projectId);
  if (process.env.VERCEL_ACCOUNT_ID) {
    url.searchParams.set("teamId", process.env.VERCEL_ACCOUNT_ID);
  }
  const token = requireValue(process.env.VERCEL_TOKEN, "VERCEL_TOKEN");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Vercel alias verification failed (HTTP ${response.status})`);
  return response.json();
}

async function activateAlias(deploymentId, domain, fallbackPreviousDeploymentId = "") {
  const id = requireValue(deploymentId, "deployment ID");
  const alias = requireValue(domain, "alias domain");
  appendOutput("old_deployment_id", fallbackPreviousDeploymentId);
  const result = await request(
    `/v2/deployments/${encodeURIComponent(id)}/aliases`,
    { method: "POST", body: { alias } },
  );
  if (result?.alias && result.alias !== alias) {
    throw new Error("Vercel assigned an unexpected alias");
  }

  const previousDeploymentId = result?.oldDeploymentId ?? fallbackPreviousDeploymentId;
  appendOutput("old_deployment_id", previousDeploymentId);

  const projectId = requireValue(process.env.VERCEL_PROJECT_ID, "VERCEL_PROJECT_ID");
  const assigned = await getAlias(alias, projectId);
  verifyVercelAlias(assigned, projectId, alias, id);
  console.log("Staging alias assignment verified.");
}

async function restoreAlias(deploymentId, domain) {
  await activateAlias(deploymentId, domain);
  console.log("Previous Staging deployment alias restored.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "verify-project-domain") await inspectProjectDomain();
  else if (command === "verify-project-link") await verifyProjectLink();
  else if (command === "verify-deployment") await verifyDeployment(args[0], args[1]);
  else if (command === "normalize-deployment-url") console.log(normalizeVercelDeploymentHostname(args[0]));
  else if (command === "inspect-candidate") await inspectCandidate(args[0], args[1]);
  else if (command === "activate-alias") await activateAlias(args[0], args[1], args[2]);
  else if (command === "restore-alias") await restoreAlias(args[0], args[1]);
  else throw new Error("Usage: node scripts/vercel-release-checks.mjs <verify-project-domain|verify-project-link|verify-deployment|normalize-deployment-url|inspect-candidate|activate-alias|restore-alias> [arguments]");
}
