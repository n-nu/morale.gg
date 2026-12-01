import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MembershipHistory } from "./membership-history";
import {
  buildMembershipHistoryGroups,
  type MembershipHistoryRecord,
} from "./membership-history-model";

function membership(
  id: string,
  unitId: string,
  startedAt: string,
  endedAt: string | null,
  unitName = unitId,
): MembershipHistoryRecord {
  return {
    id,
    unitId,
    startedAt: new Date(startedAt),
    endedAt: endedAt ? new Date(endedAt) : null,
    unit: { id: unitId, name: unitName },
  };
}

const unitPresentations = [
  { unitId: "unit-a", name: "Alpha", imageRef: "https://example.test/alpha.png" },
  { unitId: "unit-b", name: "Bravo", imageRef: null },
];

test("groups repeated periods by canonical Unit ID and keeps same-name Units distinct", () => {
  const groups = buildMembershipHistoryGroups([
    membership("a-1", "unit-a", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z", "Old Alpha"),
    membership("a-2", "unit-a", "2025-03-01T00:00:00Z", "2025-04-01T00:00:00Z", "Renamed Alpha"),
    membership("b-1", "unit-b", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z", "Alpha"),
  ], unitPresentations, new Date("2025-05-01T12:00:00Z"));

  assert.equal(groups.length, 2);
  assert.equal(groups[0]?.unitId, "unit-a");
  assert.equal(groups[0]?.unitName, "Alpha");
  assert.equal(groups[0]?.periods.length, 2);
  assert.equal(groups[1]?.unitId, "unit-b");
});

test("service duration uses UTC calendar-day differences and excludes gaps", () => {
  const [group] = buildMembershipHistoryGroups([
    membership("first", "unit-a", "2025-01-01T23:59:00Z", "2025-01-11T00:01:00Z"),
    membership("second", "unit-a", "2025-02-01T00:01:00Z", "2025-02-06T23:59:00Z"),
  ], unitPresentations, new Date("2025-03-01T00:00:00Z"));

  assert.equal(group?.totalDaysOfService, 15);
  assert.deepEqual(group?.periods.map(({ startDate, endDate, daysOfService }) => [
    startDate,
    endDate,
    daysOfService,
  ]), [
    ["2025/02/01", "2025/02/06", 5],
    ["2025/01/01", "2025/01/11", 10],
  ]);
});

test("active service ends on today's UTC calendar date and is sorted before ended periods", () => {
  const [group] = buildMembershipHistoryGroups([
    membership("old", "unit-a", "2025-01-01T00:00:00Z", "2025-03-01T00:00:00Z"),
    membership("active", "unit-a", "2025-03-14T23:59:00Z", null),
  ], unitPresentations, new Date("2025-11-04T00:01:00Z"));

  assert.equal(group?.isCurrent, true);
  assert.equal(group?.totalDaysOfService, 294);
  assert.equal(group?.periods[0]?.id, "active");
  assert.deepEqual(group?.periods[0] && [
    group.periods[0].startDate,
    group.periods[0].endDate,
    group.periods[0].daysOfService,
  ], ["2025/03/14", "Present", 235]);
});

test("overlapping membership intervals remain visible without double-counting totals", () => {
  const [group] = buildMembershipHistoryGroups([
    membership("first", "unit-a", "2025-01-01T00:00:00Z", "2025-01-10T00:00:00Z"),
    membership("overlap", "unit-a", "2025-01-05T00:00:00Z", "2025-01-15T00:00:00Z"),
  ], unitPresentations, new Date("2025-02-01T00:00:00Z"));

  assert.equal(group?.totalDaysOfService, 14);
  assert.equal(group?.periods.length, 2);
  assert.deepEqual(group?.periods.map(({ daysOfService }) => daysOfService), [10, 9]);
});

test("Units sort active first, then by latest activity, with deterministic tie breaking", () => {
  const groups = buildMembershipHistoryGroups([
    membership("z", "unit-z", "2025-01-01T00:00:00Z", "2025-03-01T00:00:00Z", "Zulu"),
    membership("b", "unit-b", "2025-01-01T00:00:00Z", null, "Bravo"),
    membership("a", "unit-a", "2025-01-01T00:00:00Z", null, "Alpha"),
    membership("old", "unit-c", "2024-01-01T00:00:00Z", "2024-02-01T00:00:00Z", "Charlie"),
  ], unitPresentations, new Date("2025-04-01T00:00:00Z"));

  assert.deepEqual(groups.map(({ unitId }) => unitId), ["unit-a", "unit-b", "unit-z", "unit-c"]);
});

test("renders Unit navigation, image fallback, totals, current status, and repeated-period control", () => {
  const groups = buildMembershipHistoryGroups([
    membership("a-1", "unit-a", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z"),
    membership("a-2", "unit-a", "2025-03-01T00:00:00Z", null),
    membership("b-1", "unit-b", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z"),
  ], unitPresentations, new Date("2025-04-01T00:00:00Z"));
  const html = renderToStaticMarkup(<MembershipHistory groups={groups} />);

  assert.match(html, /href="\/units\/unit-a"/);
  assert.match(html, /alt=""/);
  assert.match(html, /Current/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /Show service periods for Alpha/);
  assert.match(html, /https:\/\/example\.test\/alpha\.png/);
  assert.match(html, /Alpha<\/span>/);
  assert.match(html, /href="\/units\/unit-b"/);
  assert.match(html, /Bravo/);
});

test("renders the concise empty state and keeps a single period directly visible", () => {
  assert.match(
    renderToStaticMarkup(<MembershipHistory groups={[]} />),
    /No Unit membership history\./,
  );

  const groups = buildMembershipHistoryGroups([
    membership("single", "unit-b", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z"),
  ], unitPresentations, new Date("2025-03-01T00:00:00Z"));
  const html = renderToStaticMarkup(<MembershipHistory groups={groups} />);

  assert.match(html, /2025\/01\/01 - 2025\/02\/01/);
  assert.doesNotMatch(html, /aria-expanded=/);
  assert.doesNotMatch(html, /Show service periods/);
});

test("preserves history and navigation when Unit presentation is missing", () => {
  const groups = buildMembershipHistoryGroups([
    membership("missing-unit", "deleted-unit", "2025-01-01T00:00:00Z", "2025-02-01T00:00:00Z", "Former Unit"),
  ], [], new Date("2025-03-01T00:00:00Z"));
  const html = renderToStaticMarkup(<MembershipHistory groups={groups} />);

  assert.equal(groups[0]?.unitName, "Former Unit");
  assert.match(html, /href="\/units\/deleted-unit"/);
  assert.match(html, /View Unit Former Unit/);
  assert.match(html, /Former Unit/);
});
