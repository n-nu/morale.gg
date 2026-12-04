import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  AttendanceSummaryPanel,
  StatisticsDisclosure,
  StatisticsRatio,
  UnitTypeLabel,
  parseStatisticsWindow,
  resolveStatisticsWindow,
} from "./presentation";

const ratioWithValue = {
  numerator: 20,
  denominator: 5,
  state: "RATIO",
  value: 4,
  display: "4",
} as const;

test("ratio rendering preserves raw semantics and zero-death labels", () => {
  const renderRatioText = (ratio: Parameters<typeof StatisticsRatio>[0]["ratio"]) =>
    (StatisticsRatio({ ratio }) as { props: { children: string } }).props.children;

  assert.equal(renderRatioText(ratioWithValue), "4");
  assert.equal(renderRatioText({ numerator: 10, denominator: 0, state: "ZERO_DENOMINATOR", value: null, display: "10 K" }), "10 K");
  assert.equal(renderRatioText({ numerator: 14, denominator: 0, state: "ZERO_DENOMINATOR", value: null, display: "14 K+A" }), "14 K+A");
});

test("unit-type labels remain explicit and distinct", () => {
  assert.equal(UnitTypeLabel.REGULAR, "Regular");
  assert.equal(UnitTypeLabel.RIFLES, "Rifles");
  assert.equal(UnitTypeLabel.CAVALRY, "Cavalry");
  assert.equal(UnitTypeLabel.ARTILLERY, "Artillery");
});

test("window parsing respects the approved defaults and values", () => {
  assert.equal(parseStatisticsWindow("14d"), "14d");
  assert.equal(parseStatisticsWindow("30d"), "30d");
  assert.equal(parseStatisticsWindow("all-time"), "entire-update");
  assert.equal(parseStatisticsWindow(undefined), "14d");
  assert.equal(resolveStatisticsWindow({ get: () => "30d" }), "30d");
});

test("attendance states avoid false zero percentages", () => {
  const noRequirement = renderToStaticMarkup(<AttendanceSummaryPanel summary={{ obligations: 0, present: 0, absent: 0, pending: 0, percentage: null, noResolvedData: false }} />);
  const pending = renderToStaticMarkup(<AttendanceSummaryPanel summary={{ obligations: 2, present: 0, absent: 0, pending: 2, percentage: null, noResolvedData: true }} />);
  const resolved = renderToStaticMarkup(<AttendanceSummaryPanel summary={{ obligations: 2, present: 1, absent: 1, pending: 0, percentage: 50, noResolvedData: false }} />);
  assert.match(noRequirement, /No attendance requirement/);
  assert.doesNotMatch(noRequirement, /0%/);
  assert.match(pending, /Pending/);
  assert.doesNotMatch(pending, /0%/);
  assert.match(resolved, /50% resolved attendance/);
  assert.match(resolved, /Absent/);
});

test("statistics disclosure is collapsed by default and can render open", () => {
  const collapsed = renderToStaticMarkup(
    <StatisticsDisclosure title="Ranker" summary="4 events">
      <p>Additional metrics</p>
    </StatisticsDisclosure>,
  );
  const open = renderToStaticMarkup(
    <StatisticsDisclosure title="Commander" defaultOpen>
      <p>Command details</p>
    </StatisticsDisclosure>,
  );

  assert.match(collapsed, /<h2[^>]*>Ranker<\/h2>/);
  assert.match(collapsed, /Ranker details/);
  assert.match(collapsed, /summary="4 events"|4 events/);
  assert.doesNotMatch(collapsed, /<details open/);
  assert.match(open, /<details open/);
  assert.match(open, /Command details/);
});
