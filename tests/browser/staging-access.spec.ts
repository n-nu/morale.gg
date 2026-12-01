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
});
