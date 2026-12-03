import { createHmac, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

function codeHash(code: string): string {
  const secret =
    process.env.STAGING_ACCESS_CODE_SECRET ??
    process.env.AUTH_SECRET ??
    "morale-local-staging-access-development-secret";
  return createHmac("sha256", secret).update(code.toUpperCase().replace(/[\s-]/g, "")).digest("hex");
}

test.describe("Staging access gateway", () => {
  test.skip(process.env.QA_STAGING !== "true", "Run against a staging-mode test deployment");

  test("Developers can disable and re-enable the Staging code requirement", async ({ page, context, browser }) => {
    test.skip(process.env.QA_STAGING_ADMIN_USER_ID !== "qa-staging-admin", "Requires the isolated staging admin fixture");
    const databaseUrl = process.env.DATABASE_URL;
    expect(databaseUrl, "Use an isolated staging-mode database").toBeTruthy();
    const database = new Client({ connectionString: databaseUrl });
    await database.connect();
    const suffix = randomBytes(8).toString("hex");
    const adminToken = `toggle-admin-${suffix}`;
    const regularId = `toggle-regular-${suffix}`;
    const regularToken = `toggle-regular-session-${suffix}`;
    const baseURL = process.env.QA_BASE_URL ?? "http://127.0.0.1:3100";
    const cookieName = new URL(baseURL).protocol === "https:" ? "__Secure-authjs.session-token" : "authjs.session-token";
    const visitor = await browser.newContext({ baseURL });
    const before = await database.query<{ enabled: boolean; updatedAt: Date; updatedByUserId: string | null }>(
      'SELECT "enabled", "updatedAt", "updatedByUserId" FROM "StagingAccessSettings" WHERE "id" = $1', ["staging"],
    );
    let usersCreated = false;
    try {
      await database.query('DELETE FROM "StagingAccessSettings" WHERE "id" = $1', ["staging"]);
      await database.query('INSERT INTO "User" ("id", "name") VALUES ($1, $2), ($3, $4)', [
        "qa-staging-admin", "Toggle Developer", regularId, "Toggle Regular User",
      ]);
      usersCreated = true;
      await database.query(
        `INSERT INTO "Session" ("sessionToken", "userId", "expires")
         VALUES ($1, $2, NOW() + INTERVAL '1 hour'), ($3, $4, NOW() + INTERVAL '1 hour')`,
        [adminToken, "qa-staging-admin", regularToken, regularId],
      );
      await context.addCookies([{ name: cookieName, value: adminToken, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
      await page.goto("/dev");
      const gateway = page.getByRole("region", { name: "Staging access-code gateway" });
      await expect(gateway.getByRole("status")).toHaveText("Enabled");
      await gateway.getByRole("button", { name: "Disable access-code requirement", exact: true }).click();
      await expect(gateway.getByRole("status")).toHaveText("Disabled");
      await page.reload();
      await expect(gateway.getByRole("status")).toHaveText("Disabled");
      const persisted = await database.query(
        'SELECT "enabled", "updatedByUserId" FROM "StagingAccessSettings" WHERE "id" = $1', ["staging"],
      );
      expect(persisted.rows).toEqual([{ enabled: false, updatedByUserId: "qa-staging-admin" }]);

      const visitorPage = await visitor.newPage();
      expect((await visitorPage.goto("/players"))?.status()).toBe(200);
      await expect(visitorPage).toHaveURL(/\/players$/);
      expect((await visitorPage.goto("/dev"))?.status()).toBe(404);
      await visitorPage.goto("/staging-access");
      await expect(visitorPage).toHaveURL(/\/$/);
      await visitor.addCookies([{ name: cookieName, value: regularToken, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
      expect((await visitorPage.goto("/players"))?.status()).toBe(200);
      expect((await visitorPage.goto("/dev"))?.status()).toBe(404);

      await gateway.getByRole("button", { name: "Enable access-code requirement", exact: true }).click();
      await expect(gateway.getByRole("status")).toHaveText("Enabled");
      await visitorPage.goto("/players");
      await expect(visitorPage).toHaveURL(/\/staging-access/);
      await expect(visitorPage.getByRole("heading", { name: "Staging access", exact: true })).toBeVisible();
      await visitor.clearCookies();
      await visitorPage.goto("/players");
      await expect(visitorPage).toHaveURL(/\/staging-access/);
      expect((await page.goto("/dev"))?.status()).toBe(200);
      expect((await visitorPage.goto("/dev/sign-in"))?.status()).toBe(404);
    } finally {
      await visitor.close();
      if (before.rows.length === 0) {
        await database.query('DELETE FROM "StagingAccessSettings" WHERE "id" = $1', ["staging"]);
      } else {
        const saved = before.rows[0];
        await database.query(
          `INSERT INTO "StagingAccessSettings" ("id", "enabled", "updatedAt", "updatedByUserId")
           VALUES ($1, $2, $3, $4)
           ON CONFLICT ("id") DO UPDATE SET "enabled" = EXCLUDED."enabled",
             "updatedAt" = EXCLUDED."updatedAt", "updatedByUserId" = EXCLUDED."updatedByUserId"`,
          ["staging", saved.enabled, saved.updatedAt, saved.updatedByUserId],
        );
      }
      await database.query('DELETE FROM "Session" WHERE "sessionToken" IN ($1, $2)', [adminToken, regularToken]);
      if (usersCreated) {
        await database.query('DELETE FROM "User" WHERE "id" IN ($1, $2)', ["qa-staging-admin", regularId]);
      }
      await database.end();
    }
  });

  test("gates the app, rejects invalid codes, and accepts a valid grant", async ({ page, context }) => {
    const databaseUrl = process.env.DATABASE_URL;
    expect(databaseUrl, "Use the isolated staging-mode database").toBeTruthy();
    const database = new Client({ connectionString: databaseUrl });
    await database.connect();

    const code = `TA7K${randomBytes(3).toString("hex").toUpperCase().slice(0, 4)}9QFM`;
    const formattedCode = `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
    let grantId = "";
    try {
      await database.query(
        `INSERT INTO "User" ("id", "name", "email")
         VALUES ($1, $2, $3)
         ON CONFLICT ("id") DO NOTHING`,
        ["demo-user-root-commander", "Staging Test Owner", "staging-owner@example.invalid"],
      );
      const inserted = await database.query(
        `INSERT INTO "StagingAccessGrant"
          ("id", "codeHash", "label", "expiresAt", "maxRedemptions", "redemptionCount", "createdByUserId")
         VALUES (gen_random_uuid()::text, $1, $2, NOW() + INTERVAL '1 day', 5, 0, $3)
         RETURNING "id"`,
        [codeHash(code), "Playwright staging access", "demo-user-root-commander"],
      );
      grantId = inserted.rows[0].id;

      await page.goto("/");
      await expect(page).toHaveURL(/\/staging-access/);

      await page.getByLabel("Access Code").fill("INVALID-CODE");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByText("Invalid or unavailable access code.", { exact: true })).toBeVisible();

      await page.getByLabel("Access Code").fill(formattedCode);
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/\/$/);

      const stagingCookie = (await context.cookies()).find(
        (cookie) => cookie.name === "morale_staging_access",
      );
      expect(stagingCookie?.httpOnly).toBe(true);
      expect(stagingCookie?.sameSite).toBe("Lax");

      await database.query('UPDATE "StagingAccessGrant" SET "revokedAt" = NOW() WHERE "id" = $1', [grantId]);
      await page.goto("/units");
      await expect(page).toHaveURL(/\/staging-access/);
      await expect(page.getByRole("heading", { name: "Staging access" })).toBeVisible();
      expect((await page.goto("/dev/sign-in"))?.status()).toBe(404);
    } finally {
      if (grantId) await database.query('DELETE FROM "StagingAccessGrant" WHERE "id" = $1', [grantId]);
      await database.end();
    }
  });

  test("Staging admins can delete revoked grants and see authenticated presence", async ({ page, context }) => {
    test.skip(process.env.QA_STAGING_ADMIN_USER_ID !== "qa-staging-admin", "Requires the isolated staging admin fixture");
    const databaseUrl = process.env.DATABASE_URL;
    expect(databaseUrl, "Use the isolated staging-mode database").toBeTruthy();
    const database = new Client({ connectionString: databaseUrl });
    await database.connect();
    const suffix = randomBytes(8).toString("hex");
    const normalId = `qa-normal-${suffix}`;
    const adminToken = `admin-${suffix}`;
    const normalToken = `normal-${suffix}`;
    const gatewayToken = `gateway-${suffix}`;
    const revokedId = `revoked-${suffix}`;
    const activeId = `active-${suffix}`;
    const sessionSecret = process.env.STAGING_ACCESS_SESSION_SECRET ?? process.env.AUTH_SECRET;
    if (!sessionSecret) throw new Error("A Staging session secret is required for the browser test.");
    const tokenHash = createHmac("sha256", sessionSecret).update(gatewayToken).digest("hex");
    const baseURL = process.env.QA_BASE_URL ?? "http://127.0.0.1:3100";
    try {
      await database.query('INSERT INTO "User" ("id", "name") VALUES ($1, $2), ($3, $4)', [
        "qa-staging-admin", "Browser Admin", normalId, "Normal User",
      ]);
      await database.query(
        'INSERT INTO "Session" ("sessionToken", "userId", "expires") VALUES ($1, $2, NOW() + INTERVAL \'1 hour\'), ($3, $4, NOW() + INTERVAL \'1 hour\')',
        [adminToken, "qa-staging-admin", normalToken, normalId],
      );
      await database.query(
        `INSERT INTO "StagingAccessGrant" ("id", "codeHash", "label", "expiresAt", "revokedAt", "createdByUserId")
         VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour', NOW(), $5),
                ($4, $6, $7, NOW() + INTERVAL '1 hour', NULL, $5)`,
        [revokedId, `revoked-hash-${suffix}`, `Revoked ${suffix}`, activeId, "qa-staging-admin", `active-hash-${suffix}`, `Active ${suffix}`],
      );
      await database.query(
        `INSERT INTO "StagingAccessSession" ("id", "sessionTokenHash", "grantId", "expiresAt")
         VALUES ($1, $2, $3, NOW() + INTERVAL '1 hour'), ($4, $5, $6, NOW() + INTERVAL '1 hour')`,
        [`revoked-session-${suffix}`, `revoked-session-hash-${suffix}`, revokedId, `gateway-session-${suffix}`, tokenHash, activeId],
      );

      await context.addCookies([{ name: "authjs.session-token", value: normalToken, url: baseURL }]);
      expect((await page.goto("/admin/staging"))?.status()).toBe(404);
      await context.addCookies([{ name: "authjs.session-token", value: adminToken, url: baseURL }]);
      await page.goto("/staging-admin");
      await expect(page).toHaveURL(/\/admin\/staging$/);
      const revokedRow = page.getByRole("row").filter({ hasText: `Revoked ${suffix}` });
      const activeRow = page.getByRole("row").filter({ hasText: `Active ${suffix}` });
      await expect(activeRow.getByRole("button", { name: "Delete" })).toHaveCount(0);
      await revokedRow.getByRole("button", { name: "Delete" }).click();
      const dialog = page.getByRole("dialog", { name: "Delete revoked access code?" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(revokedRow).toBeVisible();
      await revokedRow.getByRole("button", { name: "Delete" }).click();
      await dialog.getByRole("button", { name: "Delete" }).click();
      await expect(revokedRow).toHaveCount(0);
      expect((await database.query('SELECT 1 FROM "StagingAccessSession" WHERE "grantId" = $1', [revokedId])).rowCount).toBe(0);

      await context.addCookies([{ name: "morale_staging_access", value: gatewayToken, url: baseURL }]);
      await page.clock.install();
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: "Online Users" })).toBeVisible();
      await expect(page.getByRole("row").filter({ hasText: "Browser Admin" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Staging Access Management" })).toHaveAttribute("href", "/admin/staging");
      await database.query('UPDATE "Session" SET "lastSeenAt" = NOW() - INTERVAL \'2 minutes\' WHERE "sessionToken" = $1', [adminToken]);
      await page.clock.fastForward("01:00");
      await expect.poll(async () => {
        const result = await database.query('SELECT "lastSeenAt" > NOW() - INTERVAL \'30 seconds\' AS recent FROM "Session" WHERE "sessionToken" = $1', [adminToken]);
        return result.rows[0]?.recent;
      }).toBe(true);
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
      expect((await database.query('SELECT 1 FROM "Session" WHERE "sessionToken" = $1', [adminToken])).rowCount).toBe(0);
    } finally {
      await database.query('DELETE FROM "StagingAccessGrant" WHERE "id" IN ($1, $2)', [revokedId, activeId]);
      await database.query('DELETE FROM "User" WHERE "id" IN ($1, $2)', ["qa-staging-admin", normalId]);
      await database.end();
    }
  });
});
