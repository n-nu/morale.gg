import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

test("AWARD_BOARD-only users prepare boards without administrative Award controls", async ({ page }, testInfo) => {
  test.skip(process.env.QA_PRODUCTION === "true", "Uses temporary local QA Award permissions.");
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL must target the disposable local QA database.");

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const fixture = randomUUID();
  const sessionToken = `award-board-browser-${fixture}`;
  const boardName = `Browser Recommendation ${fixture}`;

  try {
    const limited = await db.user.findUniqueOrThrow({
      where: { id: "demo-user-limited" },
      select: { id: true },
    });
    const unit = await db.unit.findFirstOrThrow({
      where: { name: { contains: "Arag" } },
      select: { id: true, name: true, rootUnitId: true },
    });
    const membership = await db.authorizedUserMembership.findFirstOrThrow({
      where: { userId: limited.id, unitId: unit.id, endedAt: null },
      select: { id: true },
    });
    await db.permissionGrant.create({
      data: {
        id: `award-board-browser-${fixture}`,
        authorizedUserMembershipId: membership.id,
        permission: "AWARD_BOARD",
        scope: "SELF",
        createdByUserId: "demo-user-root-commander",
      },
    });
    await db.session.create({
      data: {
        sessionToken,
        userId: limited.id,
        expires: new Date(Date.now() + 10 * 60_000),
      },
    });

    await page.context().addCookies([{
      name: "authjs.session-token",
      value: sessionToken,
      url: testInfo.project.use.baseURL ?? "http://127.0.0.1:3100",
      httpOnly: true,
      sameSite: "Lax",
    }]);

    await page.goto(`/units/${unit.id}/awards?view=boards`);
    await expect(page.getByRole("heading", { name: "Award Boards" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Award Boards", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Manage Awards", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Recipients", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "History", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Award Medals", exact: true })).toHaveCount(0);

    await page.getByPlaceholder("Board name").fill(boardName);
    await page.getByRole("button", { name: "New Award Board" }).click();
    await page.goto(`/units/${unit.id}/awards?view=boards`);
    await expect(page.getByRole("heading", { name: boardName })).toBeVisible();
  } finally {
    await db.session.deleteMany({ where: { sessionToken } });
    await db.permissionGrant.deleteMany({ where: { id: `award-board-browser-${fixture}` } });
    await db.awardBoard.deleteMany({ where: { name: { startsWith: "Browser Recommendation " }, createdByUserId: "demo-user-limited" } });
    await db.$disconnect();
  }
});
