import { PART_COLORS, OTHER_COLOR, attendance, headcount, isOther, overtimeHours, turnover } from "../../lib/analytics";
import { ROLES } from "../../lib/sample";
import { ChartCard, Donut, FilterBar, KpiTile, Lines, RankBars, StackedMonths, useFilters } from "../../components/charts";
import { AnalyticsPage, Hint, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";

export default function People() {
  return (
    <AnalyticsPage title="People" description="ALM Management's manpower: who is deployed where, and how they turn up.">
      <Body />
    </AnalyticsPage>
  );
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  const now = headcount(p.end);
  const before = headcount(p.before[p.before.length - 1]);
  const twelve = p.trend.slice(-12);
  const roleColor = (r: string) => PART_COLORS[ROLES.indexOf(r)] ?? OTHER_COLOR;
  // A role picked on the donut narrows the trend to that role.
  const roles = f.line && ROLES.includes(f.line) ? [f.line] : ROLES;

  const byRole = twelve.map((m) => {
    const h = headcount(m);
    const row: Record<string, number | string> = { period: m, label: monthLabel(m, false) };
    h.byRole.filter((r) => roles.includes(r.label)).forEach((r) => (row[r.label] = r.value));
    return row as { period: string; label: string } & Record<string, number>;
  });

  const att = twelve.map((m) => ({ period: m, label: monthLabel(m, false), rate: attendance(m) }));

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar noBusiness lineNoun="Role" />
      <Tiles>
        <KpiTile label="Deployed" now={now.total} before={before.total} unit="count" spark={p.trend.map((m) => headcount(m).total)} sub="people, at the period end" />
        <KpiTile label="Attendance" now={avg(p.months.map(attendance))} before={avg(p.before.map(attendance))} unit="pct" spark={p.trend.map(attendance)} sub={p.vs} />
        <KpiTile label="Overtime" now={p.months.reduce((a, m) => a + overtimeHours(m), 0)} before={p.before.reduce((a, m) => a + overtimeHours(m), 0)} unit="count" lowerIsBetter spark={p.trend.map(overtimeHours)} sub="hours" />
        <KpiTile label="People who left" now={avg(p.months.map(turnover))} before={avg(p.before.map(turnover))} unit="pct" lowerIsBetter spark={p.trend.map(turnover)} sub="of headcount, a month" />
      </Tiles>

      <Row wide="left">
        <ChartCard title="Deployed, by role" description="Month-end headcount. Tap a month to drill in.">
          <StackedMonths data={byRole} series={roles.map((r) => ({ key: r, label: r, color: roleColor(r) }))} unit="count" active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
        <ChartCard title="Roles" description={`At the end of ${monthLabel(p.end, true)}. Tap one to drill in.`}>
          <Donut
            parts={now.byRole.map((r) => ({ key: r.label, label: r.label, value: r.value, color: roleColor(r.label) }))}
            unit="count"
            centerLabel="People"
            active={f.line}
            onPick={(k) => f.set("l", k)}
          />
        </ChartCard>
      </Row>

      <Row>
        <ChartCard title="By client site" description={`At the end of ${monthLabel(p.end, true)}.`}>
          <RankBars rows={[...now.bySite.filter((s) => !isOther(s.label)).sort((a, b) => b.value - a.value), ...now.bySite.filter((s) => isOther(s.label))]} unit="count" share={false} color={PART_COLORS[3]} />
          <Hint>{now.bySite.filter((s) => !isOther(s.label)).length} named sites plus smaller ones.</Hint>
        </ChartCard>
        <ChartCard title="Attendance, month by month" description="Days worked against days scheduled. Tap a month to drill in.">
          <Lines data={att} series={[{ key: "rate", label: "Attendance", color: PART_COLORS[3] }]} unit="pct" reference={{ value: 95, label: "Target 95%" }} active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
      </Row>
    </div>
  );
}
