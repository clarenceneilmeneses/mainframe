import { BIZ, OTHER_COLOR, PART_COLORS, bizBySlug, costSplit, facts, isOther, marginBy, sumBy, total, yearAgo, type Filter } from "../../lib/analytics";
import { ChartCard, Donut, FilterBar, KpiTile, Lines, RankBars, Waterfall, useFilters } from "../../components/charts";
import { AnalyticsPage, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";

export default function Profit() {
  return (
    <AnalyticsPage title="Profit" description="From revenue to income: where the money goes, and which work earns the most.">
      <Body />
    </AnalyticsPage>
  );
}

const margin = (rows: ReturnType<typeof facts>) => {
  const r = total(rows, "revenue");
  return r ? (total(rows, "income") / r) * 100 : null;
};

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  const b = bizBySlug(f.biz);
  const filter: Filter = { biz: f.biz, customer: f.customer, line: f.line };
  const now = facts(p.months, filter);
  const before = facts(p.before, filter);
  const rev = total(now, "revenue");
  const inc = total(now, "income");
  const costs = costSplit(p.months, filter);
  const twelve = p.trend.slice(-12);

  const byBiz = marginBy(facts(p.months, { customer: f.customer, line: f.line }), "biz").map((r) => ({ ...r, key: r.label, label: bizBySlug(r.label)?.name ?? r.label }));
  const best = b ? marginBy(now, "line").filter((r) => !isOther(r.label))[0] : byBiz[0];

  const trend = twelve.map((m) => {
    const row: Record<string, number | string | null> = { period: m, label: monthLabel(m, false) };
    if (b) {
      row.now = margin(facts([m], filter));
      row.last = margin(facts([yearAgo(m)], filter));
    } else BIZ.forEach((x) => (row[x.slug] = margin(facts([m], { ...filter, biz: x.slug }))));
    return row as { period: string; label: string } & Record<string, number | null>;
  });

  const marginRows = b
    ? marginBy(facts(p.months, { biz: f.biz, customer: f.customer }), "line").filter((r) => !isOther(r.label))
    : byBiz;

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar />
      <Tiles>
        <KpiTile label="Income" now={inc} before={total(before, "income")} unit="php" spark={p.trend.map((m) => total(facts([m], filter), "income"))} sub={p.vs} />
        <KpiTile label="Gross margin" now={margin(now)} before={margin(before)} unit="pct" spark={p.trend.map((m) => margin(facts([m], filter)) ?? 0)} sub={p.vs} />
        <KpiTile
          label="Cost of the work"
          now={rev - inc}
          before={total(before, "revenue") - total(before, "income")}
          unit="php"
          lowerIsBetter
          spark={p.trend.map((m) => {
            const r = facts([m], filter);
            return total(r, "revenue") - total(r, "income");
          })}
          sub={p.vs}
        />
        <KpiTile
          label={b ? `Best ${b.lineNoun.toLowerCase()}` : "Best margin"}
          value={best ? `${best.value.toFixed(1)}%` : "—"}
          now={null}
          before={null}
          unit="pct"
          spark={[]}
          sub={best?.label}
        />
      </Tiles>

      <Row wide="left">
        <ChartCard title="From revenue to income" description={`${b?.name ?? "All four businesses"}, ${p.label}. Each orange step is a cost taken off.`}>
          <Waterfall start={{ label: "Revenue", value: rev }} steps={costs} endLabel="Income" />
        </ChartCard>
        <ChartCard title="Where the cost goes" description={p.label}>
          <Donut parts={costs.map((c, i) => ({ key: c.label, label: c.label, value: c.value, color: PART_COLORS[i] ?? OTHER_COLOR }))} centerLabel="Costs" />
        </ChartCard>
      </Row>

      <Row wide="left">
        <ChartCard
          title={b ? "Gross margin, this year against last" : "Gross margin by business"}
          description={b ? b.name : "Each business's income as a share of its revenue, month by month. Tap a month to drill in."}
        >
          <Lines
            data={trend}
            series={
              b
                ? [
                    { key: "now", label: "Last 12 months", color: b.color },
                    { key: "last", label: "A year earlier", color: "#9aa1ad" },
                  ]
                : BIZ.map((x) => ({ key: x.slug, label: x.name, color: x.color }))
            }
            dashedKeys={["last"]}
            unit="pct"
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
        <ChartCard title={b ? `Margin by ${b.lineNoun.toLowerCase()}` : "Margin by business"} description={`${p.label}. Tap one to drill in.`}>
          <RankBars
            rows={marginRows}
            unit="pct"
            share={false}
            max={Math.max(...marginRows.map((r) => r.value), 1) * 1.1}
            colorOf={(k) => bizBySlug(k)?.color ?? (b ? (PART_COLORS[b.lines.indexOf(k)] ?? "#1d5ba4") : "#1d5ba4")}
            active={b ? f.line : f.biz}
            onPick={(k) => f.set(b ? "l" : "b", k)}
          />
        </ChartCard>
      </Row>

      <ChartCard title={`Income by ${(b?.customerNoun ?? "customer").toLowerCase()}`} description={`${b?.name ?? "Across the group"}, ${p.label}. Tap one to drill in.`}>
        <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
          {(() => {
            const rows = sumBy(facts(p.months, { biz: f.biz, line: f.line }), "customer", "income");
            const half = Math.ceil(rows.length / 2);
            const max = Math.max(...rows.map((r) => r.value), 1);
            return [rows.slice(0, half), rows.slice(half)].map((part, i) => (
              <RankBars key={i} rows={part} max={max} share={false} active={f.customer} onPick={(k) => f.set("c", k)} />
            ));
          })()}
        </div>
      </ChartCard>
    </div>
  );
}
