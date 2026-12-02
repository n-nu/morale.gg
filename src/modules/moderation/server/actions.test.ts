import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("Player moderation actions contain no Developer-only protection mechanism", () => {
  const actions = fs.readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
  assert.doesNotMatch(actions, /protectedByDeveloper/);
  assert.doesNotMatch(actions, /Developer moderation decisions cannot/);

  assert.match(actions, /editPlayerBlacklistAction/);
  assert.match(actions, /unblacklistPlayerAction/);
  assert.match(actions, /invalidatePlayerEventsAction/);
  assert.match(actions, /restorePlayerEventsAction/);
  assert.match(actions, /updatePlayerModerationNotesAction/);
});

test("moderation persistence contains no Developer-only protection field", () => {
  const schema = fs.readFileSync(new URL("../../../../prisma/schema.prisma", import.meta.url), "utf8");
  assert.doesNotMatch(schema, /protectedByDeveloper/);
});
