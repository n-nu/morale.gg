import assert from "node:assert/strict";
import test from "node:test";

import {
  getCanonicalPerMinuteRate,
  getStandardizedDisplayValue,
  getValidBattleDurationMinutes,
  aggregateCanonicalDynamicStats,
  getCanonicalPercentile,
} from "./canonical-rate";

test("uses equal Event weighting instead of total observations over total duration", () => {
  const rate = getCanonicalPerMinuteRate([
    { durationMinutes: 35, companyObservations: [140] },
    { durationMinutes: 35, companyObservations: [175] },
    { durationMinutes: 60, companyObservations: [180] },
  ]);
  assert.equal(rate, 4);
});

test("averages Companies within an Event before normalizing by duration", () => {
  const rate = getCanonicalPerMinuteRate([
    { durationMinutes: 35, companyObservations: [140, 105, 175] },
  ]);
  assert.equal(rate, 4);
});

test("does not let Company count or invalid duration add Event weight", () => {
  const rate = getCanonicalPerMinuteRate([
    { durationMinutes: 35, companyObservations: [140, 105, 175, 70] },
    { durationMinutes: 35, companyObservations: [175] },
    { durationMinutes: 0, companyObservations: [999] },
  ]);
  assert.equal(rate, 4.25);
  assert.equal(getValidBattleDurationMinutes(-1), null);
});

test("standardizes full-precision canonical rates only for presentation", () => {
  assert.equal(getStandardizedDisplayValue(4, 1), 4);
  assert.equal(getStandardizedDisplayValue(4, 90), 360);
});

test("aggregates dynamic observations independently with Event weighting and Unit filtering", () => {
  const definitions = [{ id: "flags", key: "flags_captured", label: "Flags Captured", sortOrder: 0 }];
  const observations = [
    {
      eventId: "one",
      eventDurationMinutes: 35,
      eventType: "Grand Battle",
      unitType: "REGULAR",
      statValues: [{ statDefinitionId: "flags", key: "flags_captured", label: "Flags Captured", sortOrder: 0, value: 140 }],
    },
    {
      eventId: "one",
      eventDurationMinutes: 35,
      eventType: "Grand Battle",
      unitType: "CAVALRY",
      statValues: [{ statDefinitionId: "flags", key: "flags_captured", label: "Flags Captured", sortOrder: 0, value: 70 }],
    },
    {
      eventId: "two",
      eventDurationMinutes: 60,
      eventType: "Grand Battle",
      unitType: "REGULAR",
      statValues: [{ statDefinitionId: "flags", key: "flags_captured", label: "Flags Captured", sortOrder: 0, value: 180 }],
    },
  ];
  const all = aggregateCanonicalDynamicStats(observations, definitions);
  assert.equal(all[0].canonicalRate, 3);
  assert.equal(all[0].qualifyingEventCount, 2);
  const regular = aggregateCanonicalDynamicStats(observations, definitions, { unitType: "REGULAR" });
  assert.equal(regular[0].canonicalRate, 3.5);
  assert.equal(regular[0].validObservationCount, 2);
});

test("canonical percentile populations exclude invalid and missing rates", () => {
  assert.equal(getCanonicalPercentile(4, [2, 4, 6]), 2 / 3);
  assert.equal(getCanonicalPercentile(4, [Number.NaN, 2, 6]), 1 / 2);
  assert.equal(getCanonicalPercentile(4, []), null);
});
