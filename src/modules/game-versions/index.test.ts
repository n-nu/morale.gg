import assert from "node:assert/strict";
import test from "node:test";
import { intersectRanges, intervalsInRange, orderedIntervals, previewVersionImpact, validateStatValues, versionAt } from "./index";

const date = (value: string) => new Date(value);
const legacy = { id: "legacy", name: "Legacy", effectiveAt: date("1970-01-01T00:00:00Z") };
const current = { id: "current", name: "Formation Scoring Update", effectiveAt: date("2026-12-01T00:00:00Z") };
const versions = [current, legacy];

test("lookup uses UTC half-open intervals and preserves old dates", () => {
  assert.equal(versionAt(versions, date("1960-01-01T00:00:00Z"))?.id, "legacy");
  assert.equal(versionAt(versions, date("2026-11-30T23:59:59.999Z"))?.id, "legacy");
  assert.equal(versionAt(versions, date("2026-12-01T00:00:00Z"))?.id, "current");
  assert.equal(versionAt([], date("2026-12-01T00:00:00Z")), null);
  assert.equal(orderedIntervals(versions)[0].end?.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.equal(versions[0], current);
});

test("range intersection excludes touching boundaries and validates input", () => {
  assert.deepEqual(intervalsInRange(versions, null, current.effectiveAt).map((v) => v.version.id), ["legacy"]);
  assert.deepEqual(intervalsInRange(versions, current.effectiveAt, null).map((v) => v.version.id), ["current"]);
  assert.throws(() => intervalsInRange(versions, current.effectiveAt, current.effectiveAt));
  assert.throws(() => versionAt(versions, new Date(NaN)));
  assert.throws(() => orderedIntervals([legacy, { ...current, effectiveAt: legacy.effectiveAt }]));
  assert.throws(() => orderedIntervals([legacy, { ...current, id: legacy.id }]));
});

test("impact preview counts only changed events and their audits", () => {
  const delayed = { ...current, effectiveAt: date("2026-12-10T00:00:00Z") };
  const events = [
    { id: "affected", scheduledAt: date("2026-12-01T00:00:00Z"), auditCount: 2 },
    { id: "boundary", scheduledAt: delayed.effectiveAt, auditCount: 1 },
    { id: "old", scheduledAt: date("2026-11-01T00:00:00Z"), auditCount: 4 },
  ];
  assert.deepEqual(previewVersionImpact(versions, [legacy, delayed], events), {
    events: [{ eventId: "affected", previousVersionId: "current", nextVersionId: "legacy", auditCount: 2 }],
    eventCount: 1,
    auditCount: 2,
  });
  assert.throws(() => previewVersionImpact(versions, [], [{ ...events[0], auditCount: -1 }]));
});

test("range intersection clips without merging adjacent ranges", () => {
  const start = date("2026-11-01T00:00:00Z");
  const end = date("2026-12-10T00:00:00Z");
  assert.deepEqual(intersectRanges({ start, end }, { start: current.effectiveAt, end: null }),
    { start: current.effectiveAt, end });
  assert.equal(intersectRanges({ start, end: current.effectiveAt }, { start: current.effectiveAt, end: null }), null);
});

test("independent dynamic stat values fit the database integer", () => {
  assert.throws(() => validateStatValues({ key: "test" }, [0, -4]));
  assert.doesNotThrow(() => validateStatValues({ key: "test" }, [1]));
  assert.throws(() => validateStatValues({ key: "test" }, [1.5]));
  assert.doesNotThrow(() => validateStatValues({ key: "test" }, [0]));
  assert.throws(() => validateStatValues({ key: "test" }, [2147483648]));
});
