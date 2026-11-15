import { format, parseISO } from "date-fns";
import { BIZ, OTHER_COLOR, PART_COLORS, bizBySlug, facts, isOther, lastNMonths, sumBy, topN, total, totalOrNull, yearAgo, type Filter } from "../../lib/analytics";
import { ChartCard, CustomerTreemap, Donut, FilterBar, Heatmap, KpiTile, RankBars, useFilters } from "../../components/charts";
import { ThisYearVsLast } from "../../components/viz";
import { AnalyticsPage, Hint, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";

export default function Sales() {
  return (
    <AnalyticsPage title="Sales" description="Who buys, what they buy, and how it compares with last year. Tap anything to drill in.">
      <Body />
    </AnalyticsPage>
  );
}

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  const b = bizBySlug(f.biz);
  const filter: Filter = { biz: f.biz, customer: f.customer, line: f.line };
  const now = facts(p.months, filter);
  const before = facts(p.before, filter);
  const lastYear = facts(p.months.map(yearAgo), filter);
  const rev = total(now, "revenue");
  const customers = (rows: typeof now) => new Set(rows.filter((r) => r.revenue > 0 && !isOther(r.customer)).map((r) => `${r.biz}|${r.customer}`)).size;
  const buying = customers(now);
  const lyRev = total(lastYear, "revenue");
  const growth = lyRev ? ((rev - lyRev) / lyRev) * 100 : null;
  const custNoun = (b?.customerNoun ?? "Customer").toLowerCase();
  const twelve = p.trend.slice(-12);

  const yoy = twelve.map((m) => ({
    period: m,
    label: monthLabel(m, false),
    value: total(facts([m], filter), "revenue"),
    last: totalOrNull(facts([yearAgo(m)], filter), "revenue"),
  }));

  // Without a business, the donut splits by business; with one, by its product lines (or types of work, or roles).
  const parts = b
    ? sumBy(facts(p.months, { biz: f.biz, customer: f.customer }), "line", "revenue").map((r, i) => ({
        key: r.label,
        label: r.label,
        value: r.value,
        color: isOther(r.label) ? OTHER_COLOR : PART_COLORS[b.lines.indexOf(r.label) % PART_COLORS.length] ?? PART_COLORS[i % PART_COLORS.length],
      }))
    : BIZ.map((x) => ({ key: x.slug, label: x.name, value: total(facts(p.months, { ...filter, biz: x.slug }), "revenue"), color: x.color }));

  const top = topN(sumBy(facts(p.months, { biz: f.biz, line: f.line }), "customer", "revenue"));
  // Year to date: January to the end of the period, against the same months last year.
  const ytdMonths = (end: string) => lastNMonths(end, Number(format(parseISO(end), "M")));
  const ytd = (end: string) => total(facts(ytdMonths(end), filter), "revenue");
  const ytdLast = total(facts(ytdMonths(p.end).map(yearAgo), filter), "revenue");

  const tiles = (f.biz ? BIZ.filter((x) => x.slug === f.biz) : BIZ).flatMap((x) =>
    sumBy(facts(p.months, { biz: x.slug, line: f.line }), "customer", "revenue").map((r) => ({
      name: r.label,
      size: r.value,
      biz: x.slug,
      color: x.color,
    })),
  );

  const heatRows = b
    ? b.customers.map((c) => ({ key: c, label: c, values: twelve.map((m) => total(facts([m], { biz: b.slug, customer: c, line: f.line }), "revenue")) }))
    : BIZ.map((x) => ({ key: x.slug, label: x.name, values: twelve.map((m) => total(facts([m], { biz: x.slug, customer: f.customer, line: f.line }), "revenue")) }));

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar />
      <Tiles>
        <KpiTile label="Sales" now={rev} before={total(before, "revenue")} unit="php" spark={p.trend.map((m) => total(facts([m], filter), "revenue"))} sub={p.vs} />
        <KpiTile
          label="Against a year ago"
          value={growth == null ? "—" : `${growth >= 0 ? "+" : "−"}${Math.abs(growth).toFixed(1)}%`}
          now={null}
          before={null}
          unit="pct"
          spark={twelve.map((m) => {
            const a = total(facts([m], filter), "revenue");
            const l = total(facts([yearAgo(m)], filter), "revenue");
            return l ? ((a - l) / l) * 100 : 0;
          })}
          sub={`${p.label} vs the same months last year`}
        />
        <KpiTile label="Year to date" now={ytd(p.end)} before={ytdLast} unit="php" spark={p.trend.map(ytd)} sub={`Jan–${format(parseISO(p.end), "MMM")} vs last year`} />
        <KpiTile
          label={`Average per ${custNoun}`}
          now={buying ? rev / buying : null}
          before={customers(before) ? total(before, "revenue") / customers(before) : null}
          unit="php"
          spark={p.trend.map((m) => {
            const r = facts([m], filter);
            return total(r, "revenue") / (customers(r) || 1);
          })}
          sub={p.vs}
        />
      </Tiles>

      <Row wide="left">
        <ChartCard title="Sales against a year earlier" description="Bars are the last twelve months, the dashed line the same months a year before. Tap a month to drill in.">
          <ThisYearVsLast data={yoy} unit="php" name="Sales" onPick={(m) => f.set("mo", m)} height={260} />
        </ChartCard>
        <ChartCard title={b ? `By ${b.lineNoun.toLowerCase()}` : "By business"} description={`${p.label}. Tap a slice to drill in.`}>
          <Donut parts={parts} active={b ? f.line : f.biz} onPick={(k) => f.set(b ? "l" : "b", k)} />
        </ChartCard>
      </Row>

      <Row wide="right">
        <ChartCard title={`Top ${b ? b.customerNoun.toLowerCase() : "customer"}s`} description={b ? `${b.name}, ${p.label}` : `Across the group, ${p.label}. A customer of two businesses counts once.`}>
          <RankBars rows={top} active={f.customer} onPick={(k) => f.set("c", k)} />
        </ChartCard>
        <ChartCard title="Where the sales come from" description="Every customer, sized by what they bought, coloured by business. Tap a tile to drill in.">
          <CustomerTreemap tiles={tiles} onPick={(t) => f.drill({ b: t.biz, c: isOther(t.name) ? null : t.name })} />
        </ChartCard>
      </Row>

      <ChartCard
        title={b ? `${b.customerNoun}s month by month` : "Businesses month by month"}
        description="Darker is more. Tap a cell for that row and month."
      >
        <Heatmap
          rows={heatRows}
          months={twelve}
          activeRow={b ? f.customer : f.biz}
          activeMonth={f.month}
          onPick={(row, m) => (b ? f.drill({ c: isOther(row) ? null : row, mo: m }) : f.drill({ b: row, mo: m }))}
        />
        <Hint>Figures in pesos, rounded.</Hint>
      </ChartCard>
    </div>
  );
}
