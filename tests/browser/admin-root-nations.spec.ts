import { expect, test } from "@playwright/test";
import { Client } from "pg";

// This spec mutates the QA database; it removes the Nations it creates so the
// read-only directory specs keep seeing only seeded demo data.
const createdNationIds: string[] = [];

test.afterAll(async () => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || createdNationIds.length === 0) return;
  const client = new Client({ connectionString });
  await client.connect();
  try {
    for (const unitId of createdNationIds) {
      await client.query("BEGIN");
      await client.query(
        'DELETE FROM "PermissionGrant" WHERE "authorizedUserMembershipId" IN (SELECT "id" FROM "AuthorizedUserMembership" WHERE "unitId" = $1)',
        [unitId],
      );
      await client.query('DELETE FROM "AuthorizedUserMembership" WHERE "unitId" = $1', [unitId]);
      // The circular Unit/RootUnit foreign keys require one statement, as in creation.
      await client.query(
        'WITH removed AS (DELETE FROM "Unit" WHERE "id" = $1 RETURNING "id") DELETE FROM "RootUnit" WHERE "unitId" IN (SELECT "id" FROM removed)',
        [unitId],
      );
      await client.query("COMMIT");
    }
  } finally {
    await client.end();
  }
});

test.describe("Website administration dashboard", () => {
  test.skip(process.env.QA_PRODUCTION === "true", "Development sign-in is unavailable in production.");

  test("anonymous visitors cannot reach /admin", async ({ page }) => {
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
  });

  test("website admin bootstraps a Root Nation; Unit roles do not grant admin access", async ({ page }) => {
    const signInResponse = await page.goto("/dev/sign-in");
    test.skip(signInResponse?.status() !== 200, "Development sign-in is not enabled for this browser target.");

    const adminForm = page.locator("form").filter({
      has: page.locator('input[name="userId"][value="demo-user-root-commander"]'),
    });
    test.skip(await adminForm.count() !== 1, "The seeded Root Commander identity is unavailable.");

    await adminForm.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/units");

    const adminResponse = await page.goto("/admin");
    test.skip(
      adminResponse?.status() === 404,
      "WEBSITE_ADMIN_USER_IDS does not include demo-user-root-commander on this server.",
    );
    expect(adminResponse?.status()).toBe(200);

    const nationName = `QA Root Nation ${Date.now()}`;
    let nationHref = "";
    try {
      await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();
      await page.getByRole("link", { name: "Root Nations" }).click();
      await page.waitForURL("**/admin/root-nations");
      await expect(page.getByRole("heading", { name: "Root Nations", level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Create Root Nation" })).toBeVisible();

      await page.getByLabel("Nation name").fill(nationName);
      await page.getByLabel("Initial administrator (website account email)").fill("manager-prussian@demo.invalid");
      await page.getByRole("button", { name: "Create Root Nation" }).click();

      const confirmation = page.getByRole("status");
      await expect(confirmation).toContainText(`Root Nation ${nationName} was created.`);
      await expect(page.getByRole("cell", { name: nationName })).toBeVisible();

      const nationLink = confirmation.getByRole("link", { name: "Open the new Nation" });
      nationHref = (await nationLink.getAttribute("href")) ?? "";
      expect(nationHref).toMatch(/^\/units\//);
      createdNationIds.push(decodeURIComponent(nationHref.split("/").pop() ?? ""));
    } finally {
      const signOut = page.getByRole("button", { name: /sign out/i });
      if (await signOut.count()) await signOut.click();
    }

    // The assigned user can manage the new Nation but is not a website admin.
    await page.goto("/dev/sign-in");
    const managerForm = page.locator("form").filter({
      has: page.locator('input[name="userId"][value="demo-user-manager-french"]'),
    });
    test.skip(await managerForm.count() !== 1, "The seeded Prussian manager identity is unavailable.");
    await managerForm.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/units");

    try {
      const manageResponse = await page.goto(`${nationHref}/manage`);
      expect(manageResponse?.status()).toBe(200);
      await expect(page.getByRole("heading", { name: nationName, level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Permissions" })).toBeVisible();

      const deniedAdmin = await page.goto("/admin");
      expect(deniedAdmin?.status()).toBe(404);
      const deniedNations = await page.goto("/admin/root-nations");
      expect(deniedNations?.status()).toBe(404);
    } finally {
      await page.goto("/units");
      const signOut = page.getByRole("button", { name: /sign out/i });
      if (await signOut.count()) {
        await signOut.click();
        await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
      }
    }
  });
});
