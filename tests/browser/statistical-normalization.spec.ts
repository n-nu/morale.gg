import { expect, test } from "@playwright/test";

test.describe("statistical normalization controls", () => {
  test.skip(process.env.QA_PRODUCTION === "true", "Development sign-in and demo data are browser QA fixtures.");

  test("Leaderboard exposes Event and Unit filters, duration scaling, and low-sample control", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const response = await page.goto("/leaderboard");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Leaderboard" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Event Type" })).toBeVisible();
    await expect(page.getByText("All Unit Types", { exact: true })).toBeVisible();
    await expect(page.getByRole("slider", { name: "Standardized Battle Duration" })).toBeVisible();
    await expect(page.getByText("Hide Low Samples", { exact: true })).toBeVisible();

    await page.getByText("All Unit Types", { exact: true }).click();
    await expect(page).toHaveURL(/type=all/);

    const slider = page.getByRole("slider", { name: "Standardized Battle Duration" });
    await slider.fill("18");
    await expect(page).toHaveURL(/duration=/);
  });

  test("Legacy low-sample rows can be revealed on every board", async ({ page }) => {
    for (const board of ["players", "commanders", "generals", "units"]) {
      await page.goto(`/leaderboard?version=legacy&window=entire-update&type=all&board=${board}`);
      const toggle = page.getByRole("checkbox", { name: "Hide Low Samples" });
      await expect(toggle).toBeChecked();
      await expect(page.getByRole("table")).toHaveCount(0);
      await toggle.uncheck();
      await expect(page).toHaveURL(/low=show/);
      await expect(page.getByRole("table")).toBeVisible();
      await expect(page.getByRole("table").locator("tbody tr").first()).toBeVisible();

      const slider = page.getByRole("slider", { name: "Standardized Battle Duration" });
      await slider.fill("8");
      await expect(page.getByText("40 min", { exact: true })).toBeVisible();
      await expect(page.getByRole("table")).toBeVisible();

      await toggle.check();
      await expect(page.getByRole("table")).toHaveCount(0);
    }
  });
});
