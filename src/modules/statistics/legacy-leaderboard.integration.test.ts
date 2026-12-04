import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "@/lib/prisma";
import { getLeaderboard } from "./leaderboard";
import { formatLeaderboardMetric, type LeaderboardData, type LeaderboardMetric, type LeaderboardRow } from "./leaderboard-model";

test("Legacy and Formation Leaderboards read their own finalized observations across historical windows", async () => {
  const suffix = randomUUID();
  const root = await prisma.unit.findFirst({
    where: { parentId: null, rootUnitId: { not: null } },
    select: { id: true, rootUnitId: true, commanderUserId: true },
  });
  assert.ok(root, "a seeded Unit is required");
  const formation = await prisma.gameVersion.findUniqueOrThrow({ where: { id: "formation-scoring-update" } });
  const definition = await prisma.gameStatDefinition.findFirstOrThrow({
    where: { gameVersionId: formation.id, active: true },
    orderBy: { sortOrder: "asc" },
  });
  const boundary = formation.effectiveAt.getTime();
  const day = 24 * 60 * 60 * 1000;
  const now = new Date(boundary + day);
  const { player, unit } = await prisma.$transaction(async (transaction) => {
    const player = await transaction.player.create({ data: { playerId: `legacy-leaderboard-${suffix}` } });
    const created = await transaction.unit.create({
      data: {
        name: `Legacy leaderboard ${suffix}`,
        parentId: root.id,
        rootUnitId: root.rootUnitId,
        commanderUserId: root.commanderUserId,
      },
    });
    await transaction.authorizedUserMembership.create({
      data: {
        userId: root.commanderUserId,
        unitId: created.id,
        authorityLevel: 0,
        createdByUserId: root.commanderUserId,
      },
    });
    return { player, unit: created };
  });
  const eventIds: string[] = [];
  const atomicIds: string[] = [];
  try {
    for (const fixture of [
      { offset: -day, duration: 10, eventType: "Internal", formation: false },
      { offset: -20 * day, duration: 20, eventType: "External", formation: false },
      { offset: -2 * day, duration: null, eventType: "Internal", formation: false },
      { offset: 0, duration: 30, eventType: "Internal", formation: true },
    ]) {
      const event: { id: string; gameVersionId: string } = await prisma.event.create({
        data: {
          name: `Legacy fixture ${suffix}`,
          scheduledAt: new Date(boundary + fixture.offset),
          durationMinutes: fixture.duration,
          eventType: fixture.eventType,
          ownerUserId: root.commanderUserId,
        },
      });
      eventIds.push(event.id);
      assert.equal(event.gameVersionId, fixture.formation ? formation.id : "legacy");
      const participation = await prisma.eventParticipation.create({
        data: { eventId: event.id, unitId: unit.id, status: "APPROVED" },
      });
      const group = await prisma.eventCommandGroup.create({
        data: { eventId: event.id, eventParticipationId: participation.id, name: "Fixture command", commanderPlayerId: player.id },
      });
      for (const [index, unitType] of (["REGULAR", "CAVALRY"] as const).entries()) {
        const atomic = await prisma.atomicEventUnit.create({
          data: { eventParticipationId: participation.id, isMandatory: true },
        });
        atomicIds.push(atomic.id);
        await prisma.eventCommandGroupAtomicUnit.create({
          data: { groupId: group.id, atomicEventUnitId: atomic.id },
        });
        const audit: { id: string; gameVersionId: string } = await prisma.audit.create({
          data: {
            atomicEventUnitId: atomic.id,
            createdByUserId: root.commanderUserId,
            unitType,
            tickets: index === 0 ? 20 : 40,
            flagCaptures: index === 0 ? 2 : 4,
            flagLosses: index === 0 ? 0 : 2,
            stars: index === 0 ? 1 : 3,
          },
        });
        assert.equal(audit.gameVersionId, event.gameVersionId);
        await prisma.auditPlayerResult.create({
          data: { auditId: audit.id, playerId: player.id, kills: index === 0 ? 10 : 20, deaths: 1, assists: 2 },
        });
        await prisma.auditRoleAssignment.create({
          data: { auditId: audit.id, playerId: player.id, role: "COMMANDER" },
        });
        if (fixture.formation) {
          await prisma.auditStatValue.create({
            data: { auditId: audit.id, gameVersionId: formation.id, statDefinitionId: definition.id, value: 30 },
          });
        }
        await prisma.audit.update({ where: { id: audit.id }, data: { lifecycle: "FINAL", submittedAt: now } });
      }
    }

    const rowFor = (data: LeaderboardData): LeaderboardRow | undefined =>
      data.partitions.flatMap((partition) => partition.rows).find((row) =>
        row.subject.kind === "unit" ? row.subject.unitId === unit.id : row.subject.gamePlayerId === player.playerId,
      );
    const read = (board: "players" | "commanders" | "generals" | "units", version: string, window: "14d" | "30d" | "entire-update", filters = {}) =>
      getLeaderboard(board, window, now, version, { unitType: "ALL", hideLowSamples: false, ...filters });

    for (const board of ["players", "commanders", "generals", "units"] as const) {
      const legacy = rowFor(await read(board, "legacy", "entire-update"));
      assert.ok(legacy, `${board} must include the Legacy fixture`);
      assert.deepEqual(legacy.metrics.events, { kind: "count", value: 3 });
      assert.equal(rowFor(await read(board, "legacy", "entire-update", { hideLowSamples: true })), undefined);
      assert.deepEqual(rowFor(await read(board, "legacy", "14d"))?.metrics.events, { kind: "count", value: 2 });
      assert.deepEqual(rowFor(await read(board, "legacy", "30d"))?.metrics.events, { kind: "count", value: 3 });
      assert.deepEqual(rowFor(await read(board, "legacy", "entire-update", { eventType: "External" }))?.metrics.events, { kind: "count", value: 1 });
      assert.deepEqual(rowFor(await read(board, formation.id, "entire-update"))?.metrics.events, { kind: "count", value: 1 });
    }

    const players = rowFor(await read("players", "legacy", "entire-update"));
    assert.ok(players);
    assert.deepEqual(players.metrics.kills, { kind: "canonical", canonicalRate: 1.125, qualifyingEventCount: 2, validObservationCount: 4 });
    assert.equal(formatLeaderboardMetric(players.metrics.kills, 40), "45");
    const externalGeneral = rowFor(await read("generals", "legacy", "entire-update", { eventType: "External" }));
    assert.deepEqual(externalGeneral?.metrics.commands, { kind: "count", value: 1 });
    for (const board of ["commanders", "units"] as const) {
      const row = rowFor(await read(board, "legacy", "entire-update"));
      assert.ok(row);
      for (const [key, rate] of [["tickets", 2.25], ["flagCaptures", 0.225], ["flagLosses", 0.075], ["stars", 0.15]] as const) {
        const metric: LeaderboardMetric = row.metrics[key];
        assert.equal(metric.kind, "canonical");
        if (metric.kind === "canonical") {
          assert.ok(Math.abs((metric.canonicalRate ?? 0) - rate) < 1e-10);
          assert.equal(metric.qualifyingEventCount, 2);
        }
      }
      const current = rowFor(await read(board, formation.id, "entire-update"));
      assert.ok(current);
      assert.equal(current.metrics[`dynamic:${definition.id}`]?.kind, "canonical");
      const metric = current.metrics[`dynamic:${definition.id}`];
      assert.equal(metric.kind === "canonical" && metric.canonicalRate, 1);
    }
    const regular = rowFor(await read("units", "legacy", "entire-update", { unitType: "REGULAR" }));
    assert.ok(regular);
    assert.equal(regular.metrics.tickets.kind === "canonical" && regular.metrics.tickets.canonicalRate, 1.5);

    if (process.env.LEGACY_BROWSER_BASE_URL) {
      const { chromium } = await import("@playwright/test");
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        for (const board of ["players", "commanders", "generals", "units"] as const) {
          await page.goto(`${process.env.LEGACY_BROWSER_BASE_URL}/leaderboard?version=legacy&window=entire-update&type=all&board=${board}`);
          const subject = board === "units" ? unit.name : player.playerId;
          const row = page.getByRole("row").filter({ hasText: subject });
          assert.equal(await row.count(), 0, `${board} hides the low-sample fixture`);
          await page.getByRole("checkbox", { name: "Hide Low Samples" }).uncheck();
          await row.waitFor({ state: "visible" });
          if (board === "units") {
            const tickets = row.locator("td").nth(6);
            assert.equal(await tickets.innerText(), "2.25");
            const rank = await row.locator("td").first().innerText();
            await page.getByRole("slider", { name: "Standardized Battle Duration" }).fill("8");
            await page.getByText("40 min", { exact: true }).waitFor({ state: "visible" });
            assert.equal(await tickets.innerText(), "90");
            assert.equal(await row.locator("td").first().innerText(), rank);
          }
        }
      } finally {
        await browser.close();
      }
    }

    for (let index = 0; index < 12; index += 1) {
      const event: { id: string } = await prisma.event.create({
        data: {
          name: `Legacy threshold ${suffix}`,
          scheduledAt: new Date(boundary - (index + 3) * day),
          durationMinutes: 10,
          eventType: "Internal",
          ownerUserId: root.commanderUserId,
        },
      });
      eventIds.push(event.id);
      const participation = await prisma.eventParticipation.create({
        data: { eventId: event.id, unitId: unit.id, status: "APPROVED" },
      });
      const atomic = await prisma.atomicEventUnit.create({
        data: { eventParticipationId: participation.id, isMandatory: true },
      });
      atomicIds.push(atomic.id);
      const audit: { id: string } = await prisma.audit.create({
        data: {
          atomicEventUnitId: atomic.id,
          createdByUserId: root.commanderUserId,
          unitType: index % 2 === 0 ? "REGULAR" : "CAVALRY",
          tickets: 10,
          flagCaptures: 0,
          flagLosses: 0,
          stars: 0,
        },
      });
      await prisma.auditPlayerResult.create({
        data: { auditId: audit.id, playerId: player.id, kills: 1, deaths: 1, assists: 0 },
      });
      await prisma.auditRoleAssignment.create({
        data: { auditId: audit.id, playerId: player.id, role: "COMMANDER" },
      });
      await prisma.audit.update({ where: { id: audit.id }, data: { lifecycle: "FINAL", submittedAt: now } });
      if (index >= 10) {
        for (const board of ["players", "commanders", "units"] as const) {
          const row = rowFor(await read(board, "legacy", "entire-update", { hideLowSamples: true }));
          if (index === 10) assert.equal(row, undefined, `${board} must hide 14 Events`);
          else assert.deepEqual(row?.metrics.events, { kind: "count", value: 15 }, `${board} must include 15 Events across branches`);
        }
      }
    }
    const earliest = await prisma.gameVersion.findFirstOrThrow({ orderBy: { effectiveAt: "asc" } });
    assert.equal(earliest.id, "legacy");
    const historical: { id: string; gameVersionId: string } = await prisma.event.create({
      data: {
        name: `Before first boundary ${suffix}`,
        scheduledAt: new Date(earliest.effectiveAt.getTime() - day),
        durationMinutes: 10,
        eventType: "Internal",
        ownerUserId: root.commanderUserId,
      },
    });
    eventIds.push(historical.id);
    assert.equal(historical.gameVersionId, "legacy");
    const historicalParticipation = await prisma.eventParticipation.create({
      data: { eventId: historical.id, unitId: unit.id, status: "APPROVED" },
    });
    const historicalGroup = await prisma.eventCommandGroup.create({
      data: { eventId: historical.id, eventParticipationId: historicalParticipation.id, name: "Historical command", commanderPlayerId: player.id },
    });
    for (const unitType of ["REGULAR", "CAVALRY"] as const) {
      const atomic = await prisma.atomicEventUnit.create({
        data: { eventParticipationId: historicalParticipation.id, isMandatory: true },
      });
      atomicIds.push(atomic.id);
      await prisma.eventCommandGroupAtomicUnit.create({
        data: { groupId: historicalGroup.id, atomicEventUnitId: atomic.id },
      });
      const audit = await prisma.audit.create({
        data: { atomicEventUnitId: atomic.id, createdByUserId: root.commanderUserId, unitType, tickets: 10, flagCaptures: 0, flagLosses: 0, stars: 0 },
      });
      await prisma.auditPlayerResult.create({
        data: { auditId: audit.id, playerId: player.id, kills: 1, deaths: 1, assists: 0 },
      });
      await prisma.auditRoleAssignment.create({
        data: { auditId: audit.id, playerId: player.id, role: "COMMANDER" },
      });
      await prisma.audit.update({ where: { id: audit.id }, data: { lifecycle: "FINAL", submittedAt: now } });
    }
    for (const board of ["players", "commanders", "generals", "units"] as const) {
      const row = rowFor(await read(board, "legacy", "entire-update"));
      assert.deepEqual(row?.metrics.events, { kind: "count", value: board === "generals" ? 4 : 16 });
    }
  } finally {
    await prisma.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditStatValue" DISABLE TRIGGER audit_stat_value_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditPlayerResult" DISABLE TRIGGER audit_player_result_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditRoleAssignment" DISABLE TRIGGER audit_role_assignment_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "Audit" DISABLE TRIGGER audit_final_immutability');
      const where = { audit: { atomicEventUnitId: { in: atomicIds } } };
      await transaction.auditStatValue.deleteMany({ where });
      await transaction.auditPlayerResult.deleteMany({ where });
      await transaction.auditRoleAssignment.deleteMany({ where });
      await transaction.audit.deleteMany({ where: { atomicEventUnitId: { in: atomicIds } } });
      await transaction.$executeRawUnsafe('ALTER TABLE "Audit" ENABLE TRIGGER audit_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditRoleAssignment" ENABLE TRIGGER audit_role_assignment_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditPlayerResult" ENABLE TRIGGER audit_player_result_final_immutability');
      await transaction.$executeRawUnsafe('ALTER TABLE "AuditStatValue" ENABLE TRIGGER audit_stat_value_final_immutability');
    });
    await prisma.eventCommandGroupAtomicUnit.deleteMany({ where: { atomicEventUnitId: { in: atomicIds } } });
    await prisma.eventCommandGroup.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.atomicEventUnit.deleteMany({ where: { id: { in: atomicIds } } });
    await prisma.eventParticipation.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    await prisma.$transaction(async (transaction) => {
      await transaction.authorizedUserMembership.deleteMany({ where: { unitId: unit.id } });
      await transaction.unit.delete({ where: { id: unit.id } });
    });
    await prisma.player.delete({ where: { id: player.id } });
  }
});
