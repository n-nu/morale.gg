import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

// DESTRUCTIVE, OPT-IN SPEC: this wipes all application/domain data in the
// target database and reseeds the minimal demo world. It must only ever run
// against a disposable local QA database (never live Neon Staging), with the
// server started as:
//   APP_ENV=staging WEBSITE_ADMIN_USER_IDS=demo-user-root-commander
// and QA_STAGING_MAINTENANCE=true plus the QA DATABASE_URL in the test
// process. With the Staging gateway active, development sign-in is 404 by
// design, so the spec bootstraps the admin's Auth.js database session
// directly (the same record `/dev/sign-in` would create) and then exercises
// the real Staging access-code flow end to end. Because it destroys the
// demo:reset world the other browser specs rely on, run it on its own and
// re-run `npm run demo:reset` afterwards if the QA database is reused.
const ADMIN_USER_ID = "demo-user-root-commander";

test.describe("Staging database maintenance", () => {
  test.skip(
    process.env.QA_STAGING_MAINTENANCE !== "true",
    "Destructive staging-maintenance QA is opt-in; set QA_STAGING_MAINTENANCE=true against a disposable local database.",
  );
  test.skip(process.env.QA_PRODUCTION === "true", "Staging maintenance is unavailable in production.");
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL for the disposable QA database is required.");

  test("website admin wipes Staging data with typed confirmation, then reseeds the demo world", async ({ page, context, baseURL }) => {
    // Bootstrap the website admin's Auth.js database session.
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const sessionToken = randomBytes(32).toString("hex");
    try {
      const admin = await client.query('SELECT "id" FROM "User" WHERE "id" = $1', [ADMIN_USER_ID]);
      test.skip(admin.rowCount !== 1, "The seeded Root Commander identity is unavailable; run demo:reset first.");
      await client.query(
        'INSERT INTO "Session" ("sessionToken", "userId", "expires") VALUES ($1, $2, $3)',
        [sessionToken, ADMIN_USER_ID, new Date(Date.now() + 24 * 60 * 60 * 1000)],
      );
    } finally {
      await client.end();
    }
    await context.addCookies([
      { name: "authjs.session-token", value: sessionToken, url: baseURL ?? "http://127.0.0.1:3100" },
    ]);

    // The Staging gateway is active: mint a tester access code through the
    // real admin UI, then redeem it like a tester would.
    const stagingAdminResponse = await page.goto("/staging-admin");
    test.skip(
      stagingAdminResponse?.status() === 404,
      "The server is not running with APP_ENV=staging and WEBSITE_ADMIN_USER_IDS=demo-user-root-commander.",
    );
    expect(stagingAdminResponse?.status()).toBe(200);
    await page.getByLabel("Label / purpose").fill("QA staging maintenance");
    await page.getByRole("button", { name: "Create grant" }).click();
    const code = (await page.locator("p.select-all").innerText()).trim();
    expect(code).toMatch(/^[A-Z2-9-]{12,}$/);

    await page.goto("/staging-access");
    await page.getByLabel("Access Code").fill(code);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/staging-access"));

    const adminResponse = await page.goto("/admin");
    expect(adminResponse?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Database Maintenance" })).toBeVisible();
    await expect(page.getByText("Staging Environment Only")).toBeVisible();

    // Wipe flow: the confirmation modal requires the exact phrase.
    await page.getByRole("button", { name: "Wipe Staging Data" }).click();
    const wipeDialog = page.getByRole("dialog", { name: "Wipe Staging Data?" });
    await expect(wipeDialog).toBeVisible();
    const confirmWipe = wipeDialog.getByRole("button", { name: "Permanently Wipe Staging Data" });
    await expect(confirmWipe).toBeDisabled();

    // An incorrect phrase never enables the destructive action.
    await wipeDialog.locator('input[name="confirmation"]').fill("wipe staging");
    await expect(confirmWipe).toBeDisabled();

    await wipeDialog.locator('input[name="confirmation"]').fill("WIPE STAGING");
    await expect(confirmWipe).toBeEnabled();
    await confirmWipe.click();

    const wipeSummary = page.getByRole("status").filter({ hasText: "Staging data wiped." });
    await expect(wipeSummary).toBeVisible();
    await expect(wipeSummary).toContainText("Preserved: Auth users");

    // The admin session and gateway session survived the wipe; reseed through
    // the offered shortcut.
    await page.getByRole("button", { name: "Reseed Demo Data Now" }).click();
    const reseedDialog = page.getByRole("dialog", { name: "Reseed Demo Data?" });
    await expect(reseedDialog).toBeVisible();
    await reseedDialog.getByRole("button", { name: "Reseed", exact: true }).click();

    await expect(page.getByRole("status").filter({ hasText: "Demo data reseeded." })).toBeVisible();

    // The demo Nation and its data are visible again on public pages.
    await page.goto("/units");
    await expect(page.getByText("Demo Kingdom").first()).toBeVisible();
  });
});
