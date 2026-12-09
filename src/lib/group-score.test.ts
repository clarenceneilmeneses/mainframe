// Run with `npm test` (Node strips the types itself).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreBusiness, scoreGroup, scoreKpi } from "./group-score.ts";

test("missing actual only", () => {
  const k = scoreKpi(null, 1_000_000);
  assert.equal(k.scored, null);
  assert.equal(k.reason, "Actual not reported for this period.");
  assert.equal(k.short, "Not reported");
});

test("missing approved target only", () => {
  const k = scoreKpi(800_000, null);
  assert.equal(k.scored, null);
  assert.equal(k.reason, "No approved target recorded for this period.");
});

test("both missing", () => {
  const k = scoreKpi(null, null);
  assert.equal(k.reason, "Actual and approved target are missing for this period.");
  const b = scoreBusiness([k, scoreKpi(null, null), scoreKpi(null, null)]);
  assert.equal(b.score, null);
  assert.equal(b.reason, "Actuals and approved targets are missing for this period.");
});

test("a reported zero is a real figure, scored 0, with no reason", () => {
  const k = scoreKpi(0, 1_000_000);
  assert.equal(k.pct, 0);
  assert.equal(k.scored, 0);
  assert.equal(k.reason, null);
});

test("a zero target is break-even: met at zero or more, missed below", () => {
  assert.equal(scoreKpi(500, 0).scored, 100);
  assert.equal(scoreKpi(0, 0).scored, 100);
  assert.equal(scoreKpi(-1, 0).scored, 0);
  assert.equal(scoreKpi(-1, 0).reason, null);
});

test("partial coverage: no group score until every KPI is in, coverage said instead", () => {
  const full = { kpis: [scoreKpi(90, 100), scoreKpi(100, 100), scoreKpi(120, 100)] };
  const part = { kpis: [scoreKpi(50, 100), scoreKpi(null, 100), scoreKpi(10, null)] };
  const none = { kpis: [scoreKpi(null, 100), scoreKpi(null, 100), scoreKpi(null, 100)] };
  const bs = [full, part, none].map((x) => ({ ...x, ...scoreBusiness(x.kpis) }));
  assert.ok(Math.abs(bs[0].score! - 96.6667) < 1e-3, "120% is capped at 100");
  assert.equal(bs[1].score, 50);
  assert.equal(bs[1].reason, null, "a business with any scored KPI has a score, not a reason");
  assert.equal(bs[2].reason, "Actuals not reported for this period.");
  const g = scoreGroup(bs, 9);
  assert.equal(g.ready, 4);
  assert.equal(g.provisional, true);
  assert.equal(g.score, null, "not re-weighted over the businesses that reported");
  assert.match(g.reason!, /^4 of 9 KPIs scored/);
  const all = scoreGroup([bs[0], bs[0], bs[0]], 9);
  assert.ok(Math.abs(all.score! - 96.6667) < 1e-3, "all in: the official score");
});

test("blank group score names its blockers", () => {
  const bs = [{ kpis: [scoreKpi(null, 100), scoreKpi(null, null)] }].map((x) => ({ ...x, ...scoreBusiness(x.kpis) }));
  const g = scoreGroup(bs, 2);
  assert.equal(g.score, null);
  assert.equal(g.reason, "No KPI can be scored yet: 2 not reported, 1 without an approved target.");
});

test("complete: every KPI in, not provisional", () => {
  const bs = [0, 1, 2, 3].map(() => ({ kpis: [scoreKpi(100, 100), scoreKpi(80, 100), scoreKpi(60, 100)] })).map((x) => ({ ...x, ...scoreBusiness(x.kpis) }));
  const g = scoreGroup(bs, 12);
  assert.equal(g.ready, 12);
  assert.equal(g.provisional, false);
  assert.equal(g.score, 80);
  assert.equal(g.reason, null);
});
