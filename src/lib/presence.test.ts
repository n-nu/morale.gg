import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { prisma } from "@/lib/prisma";

test("presence is admin-only, recent, unexpired, deduplicated and ordered", async (t) => {
  const require = createRequire(import.meta.url);
  const previousAdminIds = process.env.WEBSITE_ADMIN_USER_IDS;
  const prefix = randomUUID();
  const adminId = `admin-${prefix}`;
  let userId: string | null = adminId;
  const notFound = new Error("Not Found");
  for (const [path, exports] of [
    ["next/navigation", { notFound: () => { throw notFound; } }],
    ["@/auth", { auth: async () => userId && { user: { id: userId } } }],
  ] as const) {
    const resolved = require.resolve(path);
    const previous = require.cache[resolved];
    const replacement = new Module(resolved);
    replacement.exports = exports;
    require.cache[resolved] = replacement;
    t.after(() => {
      if (previous) require.cache[resolved] = previous;
      else delete require.cache[resolved];
    });
  }
  process.env.WEBSITE_ADMIN_USER_IDS = adminId;
  const ids = ["first", "second", "stale", "expired", "signedout"].map((name) => `${name}-${prefix}`);
  const now = new Date();
  const at = (seconds: number) => new Date(now.getTime() + seconds * 1000);
  await prisma.user.createMany({ data: ids.map((id) => ({ id, name: id })) });
  await prisma.session.createMany({ data: [
    { sessionToken: `first-${prefix}`, userId: ids[0], expires: at(600), lastSeenAt: at(-30) },
    { sessionToken: `first-old-${prefix}`, userId: ids[0], expires: at(600), lastSeenAt: at(-120) },
    { sessionToken: `second-${prefix}`, userId: ids[1], expires: at(600), lastSeenAt: at(-90) },
    { sessionToken: `stale-${prefix}`, userId: ids[2], expires: at(600), lastSeenAt: at(-301) },
    { sessionToken: `expired-${prefix}`, userId: ids[3], expires: at(-1), lastSeenAt: at(-5) },
    { sessionToken: `signedout-${prefix}`, userId: ids[4], expires: at(600), lastSeenAt: at(-5) },
  ] });
  t.after(async () => {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    if (previousAdminIds === undefined) delete process.env.WEBSITE_ADMIN_USER_IDS;
    else process.env.WEBSITE_ADMIN_USER_IDS = previousAdminIds;
  });
  const { getOnlineUsers, recordSessionActivity, formatLastActive } = await import("./presence");
  await prisma.session.delete({ where: { sessionToken: `signedout-${prefix}` } });
  userId = ids[0];
  await assert.rejects(getOnlineUsers(now), (error) => error === notFound);
  userId = adminId;
  const online = (await getOnlineUsers(now)).filter((user) => ids.includes(user.id));
  assert.deepEqual(online.map((user) => user.id), [ids[0], ids[1]]);
  assert.equal(online.length, 2);
  assert.equal(formatLastActive(online[0].lastSeenAt, now), "Now");
  assert.equal(formatLastActive(online[1].lastSeenAt, now), "1 min ago");

  await recordSessionActivity(`stale-${prefix}`, now);
  await recordSessionActivity(`expired-${prefix}`, now);
  assert.equal((await prisma.session.findUniqueOrThrow({ where: { sessionToken: `expired-${prefix}` } })).lastSeenAt?.getTime(), at(-5).getTime());
  const updated = (await getOnlineUsers(now)).filter((user) => ids.includes(user.id));
  assert.deepEqual(updated.map((user) => user.id), [ids[2], ids[0], ids[1]]);
  await recordSessionActivity(`stale-${prefix}`, at(30));
  assert.equal((await prisma.session.findUniqueOrThrow({ where: { sessionToken: `stale-${prefix}` } })).lastSeenAt?.getTime(), now.getTime());
});
