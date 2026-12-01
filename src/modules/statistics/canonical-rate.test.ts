import assert from "node:assert/strict";
import test from "node:test";

import {
  getCanonicalPerMinuteRate,
  getStandardizedDisplayValue,
  getValidBattleDurationMinutes,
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
