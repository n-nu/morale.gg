import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_STATISTICS_WINDOW,
  getStatisticsWindowRange,
  isEventTimeInStatisticsWindow,
} from "./windows";

const now = new Date("2026-09-27T12:00:00.000Z");

test("the default window is trailing 14 days with an inclusive lower boundary", () => {
  assert.equal(DEFAULT_STATISTICS_WINDOW, "14d");
  const range = getStatisticsWindowRange(undefined, now);
  assert.equal(range.start?.toISOString(), "2026-09-13T12:00:00.000Z");
  assert.equal(isEventTimeInStatisticsWindow(range.start!, range), true);
  assert.equal(isEventTimeInStatisticsWindow(new Date(range.start!.getTime() - 1), range), false);
  assert.equal(isEventTimeInStatisticsWindow(now, range), true);
  assert.equal(isEventTimeInStatisticsWindow(new Date(now.getTime() + 1), range), false);
});

test("the 30-day window uses the same inclusive Event-time boundaries", () => {
  const range = getStatisticsWindowRange("30d", now);
  assert.equal(range.start?.toISOString(), "2026-08-28T12:00:00.000Z");
  assert.equal(isEventTimeInStatisticsWindow(range.start!, range), true);
  assert.equal(isEventTimeInStatisticsWindow(new Date(range.start!.getTime() - 1), range), false);
});

test("all time has no Event-time bounds", () => {
  const range = getStatisticsWindowRange("all-time", now);
  assert.equal(range.start, null);
  assert.equal(range.end, null);
  assert.equal(isEventTimeInStatisticsWindow(new Date("2000-01-01T00:00:00.000Z"), range), true);
  assert.equal(isEventTimeInStatisticsWindow(new Date("2030-01-01T00:00:00.000Z"), range), true);
});

test("historical update windows clamp to the selected update interval", () => {
  const start = new Date("2026-09-01T00:00:00.000Z");
  const end = new Date("2026-11-30T00:00:00.000Z");
  const fourteen = getStatisticsWindowRange("14d", new Date("2026-12-15T00:00:00.000Z"), { start, end });
  assert.equal(fourteen.start?.toISOString(), "2026-11-16T00:00:00.000Z");
  assert.equal(fourteen.end?.toISOString(), end.toISOString());
  const entire = getStatisticsWindowRange("entire-update", new Date("2026-12-15T00:00:00.000Z"), { start, end });
  assert.equal(entire.start?.toISOString(), start.toISOString());
  assert.equal(entire.end?.toISOString(), end.toISOString());
});

test("selected update end is exclusive", () => {
  const start = new Date("2026-09-01T00:00:00.000Z");
  const end = new Date("2026-11-30T00:00:00.000Z");
  const entire = getStatisticsWindowRange("entire-update", new Date("2026-12-15T00:00:00.000Z"), { start, end });
  assert.equal(isEventTimeInStatisticsWindow(new Date(end.getTime() - 1), entire), true);
  assert.equal(isEventTimeInStatisticsWindow(end, entire), false);
});
