import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useBoard, companyScore, type Range } from "../../lib/board";
import { BIZ, bizBySlug, collections, facts, total, totalOrNull, yearAgo } from "../../lib/analytics";
import { statusOf } from "../../lib/scoring";
import { ChartCard, Donut, FilterBar, KpiTile, Lines, RankBars, StackedMonths, useFilters } from "../../components/charts";
import { ScoreRing } from "../../components/viz";
import { useWithPeriod } from "../../components/board-bits";
import { AnalyticsPage, Hint, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";

export default function Overview() {
  return (
    <AnalyticsPage title="Group overview" description="The four businesses together. Tap a slice, a bar or a month to drill in.">
      <Body />
    </AnalyticsPage>
  );
}

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  const withPeriod = useWithPeriod();
  const filter = { biz: f.biz };
  const now = facts(p.months, filter);
  const before = facts(p.before, filter);
  const many = p.trend.length > 12;
  const rev = total(now, "revenue");
  const inc = total(now, "income");
  const revPrev = total(before, "revenue");
  const incPrev = total(before, "income");
  const col = collections(p.months, filter);
  const colPrev = collections(p.before, filter);
  const spark = (fn: (m: string) => number) => p.trend.map(fn);
  const shownBiz = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;

  const byMonth = p.trend.map((m) => {
    const row: Record<string, number | string> = { period: m, label: monthLabel(m, many) };
    shownBiz.forEach((b) => (row[b.slug] = total(facts([m], { biz: b.slug }), "revenue")));
    return row as { period: string; label: string } & Record<string, number>;
  });

  const yoy = p.trend.slice(-12).map((m) => ({
    period: m,
    label: monthLabel(m, false),
    now: total(facts([m], filter), "income"),
    last: totalOrNull(facts([yearAgo(m)], filter), "income"),
  }));

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar />
      <Tiles>
        <KpiTile label="Revenue" now={rev} before={revPrev} unit="php" spark={spark((m) => total(facts([m], filter), "revenue"))} sub={p.vs} to={withPeriod("/a/sales")} />
        <KpiTile label="Income" now={inc} before={incPrev} unit="php" spark={spark((m) => total(facts([m], filter), "income"))} sub={p.vs} to={withPeriod("/a/profit")} />
        <KpiTile
          label="Gross margin"
          now={rev ? (inc / rev) * 100 : null}
          before={revPrev ? (incPrev / revPrev) * 100 : null}
          unit="pct"
          spark={spark((m) => {
            const r = facts([m], filter);
            return (total(r, "income") / (total(r, "revenue") || 1)) * 100;
          })}
          sub={p.vs}
          to={withPeriod("/a/profit")}
        />
        <KpiTile label="Collected on time" now={col.rate} before={colPrev.rate} unit="pct" spark={spark((m) => collections([m], filter).rate)} sub={p.vs} to={withPeriod("/a/cash")} />
      </Tiles>

      <Row wide="right">
        <ChartCard title="Revenue by business" description={`${p.label}. Tap a business to see only its figures.`}>
          <Donut
            parts={BIZ.map((b) => ({ key: b.slug, label: b.name, value: total(facts(p.months, { biz: b.slug }), "revenue"), color: b.color }))}
            active={f.biz}
            onPick={(k) => f.set("b", k)}
          />
        </ChartCard>
        <ChartCard title="Revenue month by month" description="Tap a month to see just that month on every chart.">
          <StackedMonths data={byMonth} series={shownBiz.map((b) => ({ key: b.slug, label: b.name, color: b.color }))} active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
      </Row>

      <Row wide="left">
        <ChartCard title={`Income, this year against last`} description={f.biz ? bizBySlug(f.biz)?.name : "All four businesses together"}>
          <Lines
            data={yoy}
            series={[
              { key: "now", label: "Last 12 months", color: "#1d5ba4" },
              { key: "last", label: "A year earlier", color: "#9aa1ad" },
            ]}
            dashedKeys={["last"]}
            unit="php"
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
        <ChartCard title="Income by business" description={p.label}>
          <RankBars
            rows={BIZ.map((b) => ({ key: b.slug, label: b.name, value: total(facts(p.months, { biz: b.slug }), "income") })).sort((a, b) => b.value - a.value)}
            colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"}
            active={f.biz}
            onPick={(k) => f.set("b", k)}
          />
          <Hint>Income is revenue less the direct cost of the work, the goods or the people.</Hint>
        </ChartCard>
      </Row>

      <Scores range={p.range} />
    </div>
  );
}

function Scores({ range }: { range: Range }) {
  const { data } = useBoard();
  const withPeriod = useWithPeriod();
  if (!data) return null;
  return (
    <ChartCard title="KPI scores" description="Each business against its own scorecard. Tap one for where its score comes from.">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {data.companies.map((c) => {
          const s = companyScore(data, c.id, range);
          const b = bizBySlug(c.slug);
          return (
            <Link
              key={c.id}
              to={withPeriod(`/c/${c.slug}/kpi/score`)}
              className="group flex flex-col items-center gap-2 rounded-xl p-3 text-center transition-colors hover:bg-mist-50"
            >
              <ScoreRing score={s.score} status={statusOf(s.score)} size={96} stroke={9} />
              <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                {b && <span className="size-2.5 rounded-full" style={{ background: b.color }} aria-hidden />}
                {c.name}
                <ChevronRight className="size-3.5 text-ink-muted transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </ChartCard>
  );
}
