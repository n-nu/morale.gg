import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { Client } from "pg";

test.describe("Moderation registry", () => {
  test.skip(process.env.QA_REGISTRY_FIXTURE !== "true", "Requires an explicitly isolated registry QA database.");
  const ids = { developer: "registry-qa-developer", rank0: "registry-qa-rank0", rank7: "registry-qa-rank7", ordinary: "registry-qa-ordinary" };
  const playerId = "registry-qa-player";
  const robloxId = "990000000000001";
  const tokens = new Map<string, string>();
  let client: Client;

  async function signIn(context: BrowserContext, userId: string) {
    await context.addCookies([{
      name: "authjs.session-token", value: tokens.get(userId)!,
      url: process.env.QA_BASE_URL ?? "http://127.0.0.1:3100", httpOnly: true, sameSite: "Lax",
    }]);
  }

  test.beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    const url = new URL(connectionString);
    if (url.hostname !== "127.0.0.1" || url.port !== "5542" || url.pathname !== "/morale_gg_qa") {
      throw new Error("Registry browser fixtures require the disposable local QA database on port 5542.");
    }
    client = new Client({ connectionString });
    await client.connect();
    for (const id of Object.values(ids)) {
      await client.query('INSERT INTO "User" ("id", "name") VALUES ($1, $1)', [id]);
      const token = randomBytes(32).toString("hex");
      tokens.set(id, token);
      await client.query('INSERT INTO "Session" ("sessionToken", "userId", "expires") VALUES ($1, $2, NOW() + INTERVAL \'1 hour\')', [token, id]);
    }
    for (const [userId, rank] of [[ids.rank0, 0], [ids.rank7, 7]]) {
      await client.query('INSERT INTO "CommunityAdministratorAssignment" ("id", "userId", "rank", "appointedByUserId") VALUES ($1,$1,$2,$3)', [userId, rank, ids.developer]);
    }
    await client.query('INSERT INTO "Player" ("id","playerId","robloxUsername","updatedAt") VALUES ($1,$2,$3,NOW()), ($4,$5,$6,NOW())',
      [playerId, robloxId, "RegistryQAPlayer", "registry-qa-unlisted", "990000000000002", "RegistryUnlistedPlayer"]);
  });

  test.afterAll(async () => {
    if (!client) return;
    try {
      await client.query('DELETE FROM "CommunityModerationAction" WHERE "actorUserId" = ANY($1::text[])', [Object.values(ids)]);
      await client.query('DELETE FROM "PlayerModerationRegistryEntry" WHERE "playerId" = ANY($1::text[])', [[playerId, "registry-qa-unlisted"]]);
      await client.query('DELETE FROM "PlayerModerationNote" WHERE "playerId" = $1', [playerId]);
      await client.query('DELETE FROM "PlayerBlacklist" WHERE "playerId" = $1', [playerId]);
      await client.query('DELETE FROM "Player" WHERE "id" = ANY($1::text[])', [[playerId, "registry-qa-unlisted"]]);
      await client.query('DELETE FROM "CommunityAdministratorAssignment" WHERE "userId" = ANY($1::text[])', [Object.values(ids)]);
      await client.query('DELETE FROM "Session" WHERE "userId" = ANY($1::text[])', [Object.values(ids)]);
      await client.query('DELETE FROM "User" WHERE "id" = ANY($1::text[])', [Object.values(ids)]);
    } finally {
      await client.end();
    }
  });

  test("anonymous and ordinary Users are denied both registry routes", async ({ page }) => {
    for (const route of ["/admin/blacklist", "/admin/blacklist/add?q=Registry"]) {
      expect((await page.goto(route))?.status()).toBe(404);
    }
    await signIn(page.context(), ids.ordinary);
    for (const route of ["/admin/blacklist", "/admin/blacklist/add?q=Registry"]) {
      expect((await page.goto(route))?.status()).toBe(404);
    }
  });

  test("empty registry, dedicated addition, moderation persistence, archive and cross-rank restoration", async ({ page }) => {
    await signIn(page.context(), ids.rank0);
    await page.goto(`/players/${robloxId}`);
    const publicBefore = await page.locator("main").innerText();
    await page.goto("/admin/blacklist");
    await expect(page.getByRole("status")).toContainText("registry is empty");
    await expect(page.getByRole("link", { name: /RegistryQAPlayer/ })).toHaveCount(0);
    await page.getByLabel("Search registry by username or Roblox ID").fill("RegistryQAPlayer");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("No registry entries");
    await page.getByRole("link", { name: "Add Player", exact: true }).click();
    await expect(page.locator("main article")).toHaveCount(0);
    await page.getByLabel("Roblox username or ID").fill(robloxId);
    await page.getByRole("button", { name: "Find Player" }).click();
    await expect(page.getByRole("heading", { name: "RegistryQAPlayer", exact: true })).toBeVisible();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Add to registry" }).click();
    await page.waitForURL(`**/admin/blacklist?player=${playerId}`);
    await expect(page.getByRole("heading", { name: /Moderated Player detail: RegistryQAPlayer/ })).toBeVisible();
    const counts = (await client.query(`SELECT
      (SELECT count(*)::int FROM "PlayerBlacklist" WHERE "playerId" = $1) AS blacklists,
      (SELECT count(*)::int FROM "PlayerEventInvalidation" WHERE "playerId" = $1) AS invalidations,
      (SELECT count(*)::int FROM "PlayerModerationNote" WHERE "playerId" = $1) AS notes`, [playerId])).rows[0];
    expect(counts).toEqual({ blacklists: 0, invalidations: 0, notes: 0 });
    await page.goto(`/players/${robloxId}`);
    expect(await page.locator("main").innerText()).toBe(publicBefore);
    await page.goto(`/admin/blacklist/add?q=${robloxId}`);
    await expect(page.getByText("Already in the moderation registry.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add to registry" })).toHaveCount(0);
    await page.getByRole("link", { name: "Open administrative Player profile" }).click();

    const notesForm = page.locator("form").filter({ has: page.locator('textarea[name="content"]') });
    await notesForm.locator('textarea[name="content"]').fill("Persistent private registry note");
    await notesForm.locator('input[name="reason"]').fill("QA note preservation");
    await notesForm.getByRole("button", { name: "Save / clear notes" }).click();
    await expect(page.locator("li p").filter({ hasText: "Persistent private registry note" })).toBeVisible();

    const blacklistForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Blacklist", exact: true }) });
    await blacklistForm.locator('input[name="reason"]').fill("QA blacklist");
    await blacklistForm.getByRole("button", { name: "Blacklist", exact: true }).click();
    const entries = page.getByRole("region", { name: "Active registry entries", exact: true });
    await expect(entries.getByText(/Currently blacklisted - CHEATING/)).toBeVisible();
    await expect(entries.getByRole("button", { name: "Archive entry" })).toBeDisabled();

    await signIn(page.context(), ids.rank7);
    await page.reload();
    const unblacklist = page.locator("form").filter({ has: page.getByRole("button", { name: "Unblacklist", exact: true }) });
    await unblacklist.locator('input[name="reason"]').fill("Equal authority reversal");
    await unblacklist.getByRole("button", { name: "Unblacklist", exact: true }).click();
    await expect(entries.getByText("Currently unrestricted", { exact: true })).toBeVisible();
    expect((await client.query('SELECT count(*)::int AS count FROM "PlayerModerationRegistryEntry" WHERE "playerId"=$1', [playerId])).rows[0].count).toBe(1);
    await entries.getByRole("checkbox").check();
    await entries.getByRole("button", { name: "Archive entry" }).click();
    await page.waitForURL("**/admin/blacklist");
    await expect(page.getByRole("status")).toContainText("registry is empty");
    expect((await client.query('SELECT "content" FROM "PlayerModerationNote" WHERE "playerId"=$1', [playerId])).rows[0].content).toBe("Persistent private registry note");
    expect((await client.query('SELECT count(*)::int AS count FROM "PlayerBlacklist" WHERE "playerId"=$1', [playerId])).rows[0].count).toBe(1);
    await page.getByRole("link", { name: "View archived entries" }).click();
    const archived = page.getByRole("region", { name: "Archived registry entries", exact: true });
    await expect(archived.getByRole("link", { name: /RegistryQAPlayer/ })).toBeVisible();
    await signIn(page.context(), ids.developer);
    await page.reload();
    await archived.getByRole("checkbox").check();
    await archived.getByRole("button", { name: "Restore entry" }).click();
    await page.waitForURL(`**/admin/blacklist?player=${playerId}`);
    await expect(page.locator('textarea[name="content"]')).toHaveValue("Persistent private registry note");
    const history = (await client.query('SELECT "actionType", "actorRank" FROM "CommunityModerationAction" WHERE "playerId"=$1', [playerId])).rows;
    expect(history).toContainEqual({ actionType: "PLAYER_REGISTRY_ADDED", actorRank: 0 });
    expect(history).toContainEqual({ actionType: "PLAYER_REGISTRY_ARCHIVED", actorRank: 7 });
    expect(history).toContainEqual({ actionType: "PLAYER_REGISTRY_RESTORED", actorRank: null });
  });

  test("Community Administrators retain no Developer-only access", async ({ page }) => {
    await signIn(page.context(), ids.rank7);
    for (const route of ["/dev", "/dev/admins", "/dev/game", "/dev/staging"]) {
      expect((await page.goto(route))?.status()).toBe(404);
    }
  });
});
