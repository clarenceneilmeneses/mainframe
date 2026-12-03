import type { ReactNode } from "react";
import { format, parseISO, subMonths } from "date-fns";
import { monthsIn, previousRange } from "../lib/board";
import {
  OTHER_COLOR,
  ORDINAL,
  PART_COLORS,
  aging,
  attendance,
  bizBySlug,
  collections,
  collectionsByCustomer,
  costSplit,
  facts,
  funnel,
  headcount,
  isOther,
  lastNMonths,
  marginBy,
  measureLabel,
  owedByCustomer,
  projects,
  sumBy,
  total,
  totalOrNull,
  yearAgo,
  type Biz,
  type Filter,
  type Project,
} from "../lib/analytics";
import { COST_TYPES, OWED_AGE, PIPE_STAGES, PROJECT_STAGES, ROLES } from "../lib/sample";
import { compactMoney, money } from "../lib/format";
import { cn } from "../lib/utils";
import { useRange } from "./board-bits";
import { figureSource } from "./SourceBadge";
import { StatusBadge } from "./ui";
import { ThisYearVsLast } from "./viz";
import {
  ChartCard,
  CustomerTreemap,
  Donut,
  FilterBar,
  Funnel,
  Heatmap,
  Lines,
  Progress,
  RankBars,
  StackedMonths,
  Waterfall,
  useFilters,
} from "./charts";
import { DataTable, F, FilterMenu, buckets, describe, filterNote, keep, sortRows, topOf, useChartOptions } from "./chart-filters";

/*
 * Everything about one business, under its scorecard on its own page: sales,
 * profit, cash, pipeline or projects, and people for ALM. Click a slice, bar,
 * month or cell to drill in; the drill path shows above the charts and Back
 * steps out. Sample figures from src/lib/analytics.ts.
 */

const label = (m: string) => format(parseISO(m), "MMM");

function usePeriod() {
  const { range, label: rangeLabel } = useRange();
  const f = useFilters();
  const months = f.month ? [f.month] : monthsIn(range);
  return {
    months,
    before: f.month ? [format(subMonths(parseISO(f.month), 1), "yyyy-MM-dd")] : monthsIn(previousRange(range)),
    twelve: lastNMonths(range.to, 12),
    end: f.month ?? range.to,
    /** The last month of the board's period, where the trends end. */
    to: range.to,
    label: f.month ? format(parseISO(f.month), "MMMM yyyy") : rangeLabel,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 sm:space-y-5">
      <h2 className="border-t border-mist-200 pt-6 font-display text-xl font-medium text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children, wide = "even" }: { children: ReactNode; wide?: "even" | "left" | "right" }) {
  const cols = wide === "left" ? "lg:grid-cols-[1.5fr_1fr]" : wide === "right" ? "lg:grid-cols-[1fr_1.5fr]" : "lg:grid-cols-2";
  return <div className={`grid grid-cols-1 gap-4 sm:gap-5 ${cols}`}>{children}</div>;
}

export function BusinessCharts({ slug }: { slug: string }) {
  const { range } = useRange();
  const b = bizBySlug(slug);
  if (!b) return null;
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-xl font-medium text-ink">The numbers behind it</h2>
        <p className="mt-1 mb-3 text-sm text-ink-muted">
          {figureSource(monthsIn(range), [slug]).sentence} Tap any slice, bar, month or cell to drill in; every chart below follows.
        </p>
        <FilterBar biz={b} noBusiness />
      </div>
      <SalesSection b={b} />
      <ProfitSection b={b} />
      <CashSection b={b} />
      {b.slug === "nam-builders" && <ProjectsSection b={b} />}
      {b.slug !== "alm-management" && <PipelineSection b={b} />}
      {b.slug === "alm-management" && <PeopleSection />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Each chart below has its own Filters, made for what it shows
// (chart-filters.tsx); the page's drill chips above narrow all of them at once.

const pct = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const SLICES = F.choice("top", "Show", [
  { value: "3", label: "Top 3" },
  { value: "5", label: "Top 5" },
  { value: "all", label: "All" },
]);
const AS_SHARE = (unitWord = "Pesos") =>
  F.choice("as", "Show as", [
    { value: "amount", label: unitWord },
    { value: "share", label: "% of total" },
  ]);

function SalesSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const noun = b.customerNoun.toLowerCase();
  const custItems = b.customers.map((c) => ({ value: c, label: c }));
  const lineItems = b.lines.map((l) => ({ value: l, label: l }));
  const CUST = (label = `${b.customerNoun}s`) => F.picks("customers", label, custItems);
  const LINES = (label = `${b.lineNoun}s`) => F.picks("lines", label, lineItems);

  // Against a year earlier: narrowed to some customers or lines, by month or quarter.
  const yoyOpts = useChartOptions({ measure: "revenue", window: 12, compare: true }, { group: "month" });
  const yo = yoyOpts.o;
  const yoyFilter: Filter = { biz: b.slug, customer: f.customer, line: f.line, customers: yoyOpts.picks("customers"), lines: yoyOpts.picks("lines") };
  const yoyB = buckets(lastNMonths(p.to, yo.window), yoyOpts.pick("group"));
  const yoy = yoyB.map((bk) => ({
    period: bk.period,
    label: bk.label,
    value: total(facts(bk.months, yoyFilter), yo.measure),
    last: yo.compare ? totalOrNull(facts(bk.months.map(yearAgo), yoyFilter), yo.measure) : null,
  }));

  // The line mix: which lines, bought by whom.
  const lineOpts = useChartOptions({ measure: "revenue" }, { as: "amount" });
  const lineRows = keep(
    sumBy(facts(p.months, { biz: b.slug, customer: f.customer, customers: lineOpts.picks("customers") }), "line", lineOpts.o.measure),
    lineOpts.picks("lines"),
    (r) => r.label,
  );
  const lines = lineRows.map((r) => ({
    key: r.label,
    label: r.label,
    value: r.value,
    color: isOther(r.label) ? OTHER_COLOR : (PART_COLORS[b.lines.indexOf(r.label)] ?? OTHER_COLOR),
  }));
  const share = lineOpts.pick("as") === "share";
  const lineSum = lines.reduce((a, r) => a + r.value, 0);

  // Top customers: how many, buying what, in what order.
  const custOpts = useChartOptions({ measure: "revenue" }, { top: "all", sort: "desc" });
  const customers = topOf(
    sortRows(sumBy(facts(p.months, { biz: b.slug, line: f.line, lines: custOpts.picks("lines") }), "customer", custOpts.o.measure), custOpts.pick("sort")),
    custOpts.pick("top"),
  );

  // Treemap: which customers, buying what.
  const treeOpts = useChartOptions({ measure: "revenue" });
  const tree = keep(sumBy(facts(p.months, { biz: b.slug, line: f.line, lines: treeOpts.picks("lines") }), "customer", treeOpts.o.measure), treeOpts.picks("customers"), (r) => r.label);

  // Heatmap: which rows, buying what, how many months.
  const heatOpts = useChartOptions({ measure: "revenue", window: 12 });
  const heatMonths = lastNMonths(p.to, heatOpts.o.window);
  const heatRows = keep(b.customers, heatOpts.picks("customers"), (c) => c).map((c) => ({
    key: c,
    label: c,
    values: heatMonths.map((m) => total(facts([m], { biz: b.slug, customer: c, line: f.line, lines: heatOpts.picks("lines") }), heatOpts.o.measure)),
  }));
  const byWord = yoyOpts.pick("group") === "quarter" ? "quarter" : "month";

  return (
    <Section title="Gross sales">
      <Row wide="left">
        <ChartCard
          title={yo.compare ? "Against a year earlier" : `${measureLabel(yo.measure)}, ${byWord} by ${byWord}`}
          description={describe(
            `${measureLabel(yo.measure)}, last ${yo.window} months${yo.compare ? "; the dashed line is a year before" : ""}. Tap a bar to drill in.`,
            filterNote(yo, [
              { label: noun + "s", values: yoyOpts.picks("customers") },
              { label: "lines", values: yoyOpts.picks("lines") },
            ]),
          )}
          action={<FilterMenu opts={yoyOpts} sections={[F.measure(), CUST(), LINES(), F.months(), F.group(), F.compare(), F.view()]} />}
        >
          {yo.view === "table" ? (
            <DataTable
              rows={yoy.map((d, i) => ({ key: d.period, label: yoyB[i].long, values: yo.compare ? [d.value, d.last] : [d.value] }))}
              columns={yo.compare ? ["This year", "A year earlier"] : [measureLabel(yo.measure)]}
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <ThisYearVsLast data={yoy} unit="php" name={measureLabel(yo.measure)} onPick={(m) => f.set("mo", m)} height={260} />
          )}
        </ChartCard>
        <ChartCard
          title={`${measureLabel(lineOpts.o.measure)} by ${b.lineNoun.toLowerCase()}`}
          description={describe(`${p.label}. Tap a slice to drill in.`, filterNote(lineOpts.o, [{ label: noun + "s", values: lineOpts.picks("customers") }]))}
          action={<FilterMenu opts={lineOpts} sections={[F.measure(), LINES(), CUST("Bought by"), AS_SHARE(), F.view()]} />}
        >
          {lineOpts.o.view === "table" ? (
            <DataTable
              rows={lines.map((r) => ({ key: r.key, label: r.label, values: [share ? pct(r.value, lineSum) : r.value] }))}
              columns={[share ? "% of total" : measureLabel(lineOpts.o.measure)]}
              unit={share ? "pct" : "php"}
              onPick={(k) => f.set("l", k)}
            />
          ) : (
            <Donut parts={lines} active={f.line} onPick={(k) => f.set("l", k)} />
          )}
        </ChartCard>
      </Row>
      <Row wide="right">
        <ChartCard
          title={`Top ${noun}s`}
          description={describe(`${measureLabel(custOpts.o.measure)}, ${p.label}. Tap one to drill in.`, filterNote(custOpts.o, [{ label: "lines", values: custOpts.picks("lines") }]))}
          action={<FilterMenu opts={custOpts} sections={[F.measure(), SLICES, LINES("Buying"), F.sort(), F.view()]} />}
        >
          {custOpts.o.view === "table" ? (
            <DataTable rows={customers.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={[measureLabel(custOpts.o.measure)]} onPick={(k) => f.set("c", k)} />
          ) : (
            <RankBars rows={customers} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
          )}
        </ChartCard>
        <ChartCard
          title="Where it comes from"
          description={describe(`Every ${noun}, sized by ${measureLabel(treeOpts.o.measure).toLowerCase()}. Tap a tile to drill in.`, filterNote(treeOpts.o, [{ label: "lines", values: treeOpts.picks("lines") }]))}
          action={<FilterMenu opts={treeOpts} sections={[F.measure(), CUST(), LINES("Buying"), F.view()]} />}
        >
          {treeOpts.o.view === "table" ? (
            <DataTable rows={tree.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={[measureLabel(treeOpts.o.measure)]} onPick={(k) => f.set("c", isOther(k) ? null : k)} />
          ) : (
            <CustomerTreemap
              tiles={tree.map((r) => ({ name: r.label, size: r.value, biz: b.slug, color: isOther(r.label) ? OTHER_COLOR : b.color }))}
              onPick={(t) => f.set("c", isOther(t.name) ? null : t.name)}
              height={300}
            />
          )}
        </ChartCard>
      </Row>
      <ChartCard
        title={`${b.customerNoun}s month by month`}
        description={describe(`${measureLabel(heatOpts.o.measure)}. Darker is more. Tap a cell for that row and month.`, filterNote(heatOpts.o, [{ label: "lines", values: heatOpts.picks("lines") }]))}
        action={<FilterMenu opts={heatOpts} sections={[F.measure(), CUST("Rows"), LINES("Buying"), F.months(), F.view()]} />}
      >
        {heatOpts.o.view === "table" ? (
          <DataTable rows={heatRows} columns={heatMonths.map((m) => format(parseISO(m), "MMM yy"))} total={false} onPick={(k) => f.set("c", isOther(k) ? null : k)} />
        ) : (
          <Heatmap rows={heatRows} months={heatMonths} activeRow={f.customer} activeMonth={f.month} onPick={(row, m) => f.drill({ c: isOther(row) ? null : row, mo: m })} />
        )}
      </ChartCard>
    </Section>
  );
}

// ---------------------------------------------------------------------------

const margin = (rows: ReturnType<typeof facts>) => {
  const r = total(rows, "revenue");
  return r ? (total(rows, "income") / r) * 100 : null;
};

function ProfitSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const noun = b.customerNoun.toLowerCase();
  const custItems = b.customers.filter((c) => !isOther(c)).map((c) => ({ value: c, label: c }));
  const costItems = COST_TYPES.map((c, i) => ({ value: c, label: c, color: PART_COLORS[i] }));

  // Gross sales to gross income: for some customers, breaking out the cost types picked.
  const fallOpts = useChartOptions();
  const fallFilter: Filter = { biz: b.slug, customer: f.customer, line: f.line, customers: fallOpts.picks("customers") };
  const fallRev = total(facts(p.months, fallFilter), "revenue");
  const fallCosts = costSplit(p.months, fallFilter);
  const shown = keep(fallCosts, fallOpts.picks("costs"), (c) => c.label);
  const hidden = fallCosts.filter((c) => !shown.includes(c)).reduce((a, c) => a + c.value, 0);
  const steps = hidden > 0 ? [...shown, { label: "Other costs", value: hidden }] : shown;

  // The cost mix: which cost types, pesos or shares.
  const costOpts = useChartOptions({}, { as: "amount" });
  const costs = keep(costSplit(p.months, { biz: b.slug, customer: f.customer, line: f.line, customers: costOpts.picks("customers") }), costOpts.picks("costs"), (c) => c.label);
  const costSum = costs.reduce((a, c) => a + c.value, 0);
  const costShare = costOpts.pick("as") === "share";

  // Margin over time: for some lines, by month or quarter.
  const trendOpts = useChartOptions({ window: 12, compare: true }, { group: "month" });
  const to = trendOpts.o;
  const trendFilter: Filter = { biz: b.slug, customer: f.customer, line: f.line, lines: trendOpts.picks("lines") };
  const trendB = buckets(lastNMonths(p.to, to.window), trendOpts.pick("group"));
  const trend = trendB.map((bk) => ({
    period: bk.period,
    label: bk.label,
    now: margin(facts(bk.months, trendFilter)),
    last: to.compare ? margin(facts(bk.months.map(yearAgo), trendFilter)) : null,
  }));

  // Margin by line: for some customers, highest or lowest first.
  const lineOpts = useChartOptions({}, { sort: "desc" });
  const byLine = sortRows(
    marginBy(facts(p.months, { biz: b.slug, customer: f.customer, customers: lineOpts.picks("customers") }), "line").filter((r) => !isOther(r.label)),
    lineOpts.pick("sort"),
  );

  return (
    <Section title="Profit">
      <Row wide="left">
        <ChartCard
          title="From gross sales to gross income"
          description={describe(`${p.label}. Each orange step is a cost taken off.`, filterNote(fallOpts.o, [{ label: noun + "s", values: fallOpts.picks("customers") }]))}
          action={<FilterMenu opts={fallOpts} sections={[F.picks("costs", "Costs to break out", costItems), F.picks("customers", `For ${noun}s`, custItems), F.view()]} />}
        >
          {fallOpts.o.view === "table" ? (
            <DataTable
              rows={[
                { key: "s", label: "Gross sales", values: [fallRev] },
                ...steps.map((c) => ({ key: c.label, label: `less ${c.label.toLowerCase()}`, values: [-c.value] })),
                { key: "g", label: "Gross income", values: [fallRev - fallCosts.reduce((a, c) => a + c.value, 0)] },
              ]}
              columns={["Amount"]}
              total={false}
            />
          ) : (
            <Waterfall start={{ label: "Gross sales", value: fallRev }} steps={steps} endLabel="Gross income" />
          )}
        </ChartCard>
        <ChartCard
          title="Where the cost goes"
          description={describe(p.label, costShare && "as a share of all costs", filterNote(costOpts.o, [{ label: noun + "s", values: costOpts.picks("customers") }]))}
          action={<FilterMenu opts={costOpts} sections={[F.picks("costs", "Cost types", costItems), F.picks("customers", `For ${noun}s`, custItems), AS_SHARE(), F.view()]} />}
        >
          {costOpts.o.view === "table" ? (
            <DataTable
              rows={costs.map((c) => ({ key: c.label, label: c.label, values: [costShare ? pct(c.value, costSum) : c.value] }))}
              columns={[costShare ? "% of costs" : "Cost"]}
              unit={costShare ? "pct" : "php"}
            />
          ) : (
            <Donut parts={costs.map((c) => ({ key: c.label, label: c.label, value: c.value, color: PART_COLORS[COST_TYPES.indexOf(c.label)] ?? OTHER_COLOR }))} centerLabel="Costs" />
          )}
        </ChartCard>
      </Row>
      <Row wide="left">
        <ChartCard
          title={to.compare ? "Gross margin, this year against last" : "Gross margin over time"}
          description={describe("Gross income as a share of gross sales. Tap a point to drill in.", filterNote(to, [{ label: "lines", values: trendOpts.picks("lines") }]))}
          action={<FilterMenu opts={trendOpts} sections={[F.picks("lines", `${b.lineNoun}s`, b.lines), F.months(), F.group(), F.compare(), F.view()]} />}
        >
          {to.view === "table" ? (
            <DataTable
              rows={trend.map((d, i) => ({ key: d.period, label: trendB[i].long, values: to.compare ? [d.now, d.last] : [d.now] }))}
              columns={to.compare ? ["This year", "A year earlier"] : ["Gross margin"]}
              unit="pct"
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <Lines
              data={trend}
              series={[{ key: "now", label: `Last ${to.window} months`, color: b.color }, ...(to.compare ? [{ key: "last", label: "A year earlier", color: "#9aa1ad" }] : [])]}
              dashedKeys={["last"]}
              unit="pct"
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
        <ChartCard
          title={`Margin by ${b.lineNoun.toLowerCase()}`}
          description={describe(`${p.label}. Tap one to drill in.`, filterNote(lineOpts.o, [{ label: noun + "s", values: lineOpts.picks("customers") }]))}
          action={<FilterMenu opts={lineOpts} sections={[F.picks("customers", `For ${noun}s`, custItems), F.sort("Highest first", "Lowest first"), F.view()]} />}
        >
          {lineOpts.o.view === "table" ? (
            <DataTable rows={byLine.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={["Gross margin"]} unit="pct" onPick={(k) => f.set("l", k)} />
          ) : (
            <RankBars
              rows={byLine}
              unit="pct"
              share={false}
              max={Math.max(...byLine.map((r) => r.value), 1) * 1.1}
              colorOf={(k) => PART_COLORS[b.lines.indexOf(k)] ?? b.color}
              active={f.line}
              onPick={(k) => f.set("l", k)}
            />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

// ---------------------------------------------------------------------------

function CashSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const noun = b.customerNoun.toLowerCase();
  const custItems = b.customers.filter((c) => !isOther(c)).map((c) => ({ value: c, label: c }));

  // What fell due: for some customers; on-time, late, or the on-time rate.
  const flowOpts = useChartOptions({ window: 12 }, { part: "both" });
  const flowFilter: Filter = { biz: b.slug, customer: f.customer, customers: flowOpts.picks("customers") };
  const flow = lastNMonths(p.to, flowOpts.o.window).map((m) => {
    const c = collections([m], flowFilter);
    return { period: m, label: label(m), collected: c.collected, late: Math.max(0, c.due - c.collected), rate: c.rate };
  });
  const part = flowOpts.pick("part");
  const flowSeries = [
    ...(part === "both" || part === "ontime" ? [{ key: "collected" as const, label: "Came in on time", color: b.color }] : []),
    ...(part === "both" || part === "late" ? [{ key: "late" as const, label: "Late or still owed", color: OTHER_COLOR }] : []),
  ];

  // Still owed by age: which ages, pesos or shares.
  const ageOpts = useChartOptions({}, { as: "amount" });
  const age = aging(p.end, { biz: b.slug, customer: f.customer })[0];
  const ageParts = keep(age?.parts ?? [], ageOpts.picks("ages"), (x) => x.label);
  const ageMax = Math.max(...ageParts.map((x) => x.value), 1);
  const ageShare = ageOpts.pick("as") === "share";

  // Who owes the most: how many, in what order.
  const owedOpts = useChartOptions({}, { top: "5", sort: "desc" });
  const owed = topOf(sortRows(owedByCustomer(p.end, { biz: b.slug }), owedOpts.pick("sort")), owedOpts.pick("top"));

  // Slowest to pay: everyone, or just those under the 95% target.
  const slowOpts = useChartOptions({}, { only: "all", top: "all" });
  const slowest = topOf(
    collectionsByCustomer(p.months, { biz: b.slug })
      .filter((r) => !isOther(r.label))
      .filter((r) => slowOpts.pick("only") !== "below" || r.rate < 95)
      .map((r) => ({ key: r.label, label: r.label, value: r.rate }))
      .sort((x, y) => x.value - y.value),
    slowOpts.pick("top"),
  );

  return (
    <Section title="Cash & collections">
      <Row wide="left">
        <ChartCard
          title={part === "rate" ? "Share collected on time" : "What fell due, and what came in"}
          description={describe(
            part === "rate" ? "Of what fell due each month, the share paid on time." : "Each bar is what fell due that month. Tap a month to drill in.",
            filterNote(flowOpts.o, [{ label: noun + "s", values: flowOpts.picks("customers") }]),
          )}
          action={
            <FilterMenu
              opts={flowOpts}
              sections={[
                F.choice("part", "Show", [
                  { value: "both", label: "Both" },
                  { value: "ontime", label: "On time only" },
                  { value: "late", label: "Late only" },
                  { value: "rate", label: "% on time" },
                ]),
                F.picks("customers", `${b.customerNoun}s`, custItems),
                F.months(),
                F.view(),
              ]}
            />
          }
        >
          {flowOpts.o.view === "table" ? (
            <DataTable
              rows={flow.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: part === "rate" ? [d.rate] : flowSeries.map((s) => d[s.key]) }))}
              columns={part === "rate" ? ["Paid on time"] : flowSeries.map((s) => s.label)}
              unit={part === "rate" ? "pct" : "php"}
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : part === "rate" ? (
            <Lines data={flow} series={[{ key: "rate", label: "Paid on time", color: b.color }]} unit="pct" reference={{ value: 95, label: "Target 95%" }} active={f.month} onPick={(m) => f.set("mo", m)} />
          ) : (
            <StackedMonths data={flow} series={flowSeries} active={f.month} onPick={(m) => f.set("mo", m)} />
          )}
        </ChartCard>
        <ChartCard
          title="Still owed, by how late"
          description={`${compactMoney(age?.owed ?? 0)} at the end of ${format(parseISO(p.end), "MMMM")}. Darker is later.`}
          action={<FilterMenu opts={ageOpts} sections={[F.picks("ages", "How late", OWED_AGE.map((a, i) => ({ value: a, label: a, color: ORDINAL[i] }))), AS_SHARE(), F.view()]} />}
        >
          {ageOpts.o.view === "table" ? (
            <DataTable
              rows={ageParts.map((x) => ({ key: x.label, label: x.label, values: [ageShare ? pct(x.value, age?.owed ?? 0) : x.value] }))}
              columns={[ageShare ? "% of owed" : "Owed"]}
              unit={ageShare ? "pct" : "php"}
            />
          ) : (
            <ul className="space-y-2.5">
              {ageParts.map((x) => {
                const i = OWED_AGE.indexOf(x.label);
                return (
                  <li key={x.label} title={money(x.value)}>
                    <span className="mb-1 flex justify-between gap-3 text-[13px]">
                      <span className="flex items-center gap-2 text-ink-soft">
                        <span className="size-2.5 rounded-[3px]" style={{ background: ORDINAL[i] }} aria-hidden />
                        {x.label}
                      </span>
                      <span className="text-ink tabular-nums">
                        {ageShare ? `${Math.round(pct(x.value, age?.owed ?? 0))}%` : compactMoney(x.value)}
                        {!ageShare && <span className="ml-1 text-xs text-ink-muted">{Math.round(pct(x.value, age?.owed ?? 0))}%</span>}
                      </span>
                    </span>
                    <span className="block h-2 rounded-full bg-mist-100">
                      <span className="block h-2 rounded-full" style={{ width: `${(x.value / ageMax) * 100}%`, background: ORDINAL[i] }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </ChartCard>
      </Row>
      <Row>
        <ChartCard
          title="Who owes the most"
          description="At the end of the period. Tap one to drill in."
          action={<FilterMenu opts={owedOpts} sections={[SLICES, F.sort("Most first", "Least first"), F.view()]} />}
        >
          {owedOpts.o.view === "table" ? (
            <DataTable rows={owed.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={["Owed"]} onPick={(k) => f.set("c", isOther(k) ? null : k)} />
          ) : (
            <RankBars rows={owed} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
          )}
        </ChartCard>
        <ChartCard
          title="Slowest to pay"
          description={`Share paid on time, ${p.label}. The mark is the 95% target.`}
          action={
            <FilterMenu
              opts={slowOpts}
              sections={[
                F.choice("only", "Who", [
                  { value: "all", label: "Everyone" },
                  { value: "below", label: "Under 95% only" },
                ]),
                SLICES,
                F.view(),
              ]}
            />
          }
        >
          {slowOpts.o.view === "table" ? (
            <DataTable rows={slowest.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={["Paid on time"]} unit="pct" onPick={(k) => f.set("c", k)} />
          ) : slowest.length ? (
            <RankBars rows={slowest} unit="pct" share={false} max={100} target={95} color={OTHER_COLOR} active={f.customer} onPick={(k) => f.set("c", k)} />
          ) : (
            <p className="py-6 text-center text-sm text-ink-muted">Everyone paid at least 95% on time.</p>
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

// ---------------------------------------------------------------------------

function PipelineSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const winRate = (s: ReturnType<typeof funnel>) => (s[1].count ? (s[4].count / s[1].count) * 100 : null);
  const stageNames = [...PIPE_STAGES, "Won"];
  const funOpts = useChartOptions({}, { by: "value" });
  const stages = keep(funnel(p.months, { biz: b.slug }), funOpts.picks("stages"), (s) => s.label);
  const trendOpts = useChartOptions({ window: 12 }, { group: "month", target: "off" });
  const trendB = buckets(lastNMonths(p.to, trendOpts.o.window), trendOpts.pick("group"));
  const trend = trendB.map((bk) => ({ period: bk.period, label: bk.label, rate: winRate(funnel(bk.months, { biz: b.slug })) }));
  const rates = trend.map((t) => t.rate).filter((v): v is number => v != null);
  const avg = rates.length ? rates.reduce((a, v) => a + v, 0) / rates.length : 0;
  return (
    <Section title={b.slug === "nam-builders" ? "Tenders" : "Pipeline"}>
      <Row wide="left">
        <ChartCard
          title="From enquiry to order"
          description={describe(p.label, funOpts.pick("by") === "count" && "sized by number of quotes")}
          action={
            <FilterMenu
              opts={funOpts}
              sections={[
                F.picks("stages", "Stages", stageNames),
                F.choice("by", "Size by", [
                  { value: "value", label: "Value" },
                  { value: "count", label: "Number of quotes" },
                ]),
                F.view(),
              ]}
            />
          }
        >
          {funOpts.o.view === "table" ? (
            <DataTable rows={stages.map((s) => ({ key: s.label, label: `${s.label} (${s.count} quotes)`, values: [s.value] }))} columns={["Value"]} total={false} />
          ) : (
            <Funnel stages={stages} colors={stages.map((s) => ORDINAL[Math.min(stageNames.indexOf(s.label), ORDINAL.length - 1)])} by={funOpts.pick("by") as "value" | "count"} />
          )}
        </ChartCard>
        <ChartCard
          title="Quotes won over time"
          description="Of the quotes sent, the share that became orders."
          action={
            <FilterMenu
              opts={trendOpts}
              sections={[
                F.months(),
                F.group(),
                F.choice("target", "Average line", [
                  { value: "on", label: "Show" },
                  { value: "off", label: "Hide" },
                ]),
                F.view(),
              ]}
            />
          }
        >
          {trendOpts.o.view === "table" ? (
            <DataTable rows={trend.map((t, i) => ({ key: t.period, label: trendB[i].long, values: [t.rate] }))} columns={["Quotes won"]} unit="pct" total={false} onPick={(m) => f.set("mo", m)} />
          ) : (
            <Lines
              data={trend}
              series={[{ key: "rate", label: "Quotes won", color: b.color }]}
              unit="pct"
              reference={trendOpts.pick("target") === "on" ? { value: Math.round(avg * 10) / 10, label: `Average ${avg.toFixed(1)}%` } : undefined}
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

function ProjectsSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const list = projects(p.end);
  const selected = list.find((x) => x.name === f.customer) ?? null;
  const billOpts = useChartOptions({ window: 12 }, { group: "month" });
  const picked = billOpts.picks("projects");
  const billB = buckets(lastNMonths(p.to, billOpts.o.window), billOpts.pick("group"));
  const billing = billB.map((bk) => ({
    period: bk.period,
    label: bk.label,
    billed: total(facts(bk.months, { biz: b.slug, customer: selected?.name, customers: picked }), "revenue"),
  }));
  const stageOpts = useChartOptions({}, { by: "value" });
  const byCount = stageOpts.pick("by") === "count";
  const stages = keep(
    PROJECT_STAGES.map((s, i) => {
      const inStage = list.filter((x) => x.stage === s);
      return { key: s, label: s, value: byCount ? inStage.length : inStage.reduce((a, x) => a + x.contract, 0), color: PART_COLORS[i] };
    }),
    stageOpts.picks("stages"),
    (s) => s.key,
  );
  return (
    <Section title="Projects">
      <ChartCard title="On site now" description="Tap a project to see its billing month by month.">
        <ProjectTable list={list} active={f.customer} onPick={(name) => f.set("c", name)} />
      </ChartCard>
      <Row wide="left">
        <ChartCard
          title={selected ? `${selected.name}: billed` : "Billed over time"}
          description={describe("Tap a bar to drill in.", picked.length > 0 && (picked.length <= 2 ? picked.join(", ") : `${picked.length} projects`))}
          action={<FilterMenu opts={billOpts} sections={[F.picks("projects", "Projects", list.map((x) => x.name)), F.months(), F.group(), F.view()]} />}
        >
          {billOpts.o.view === "table" ? (
            <DataTable rows={billing.map((d, i) => ({ key: d.period, label: billB[i].long, values: [d.billed] }))} columns={["Billed"]} onPick={(m) => f.set("mo", m)} />
          ) : (
            <StackedMonths data={billing} series={[{ key: "billed", label: "Billed", color: b.color }]} active={f.month} onPick={(m) => f.set("mo", m)} />
          )}
        </ChartCard>
        <ChartCard
          title="Projects by stage"
          description={`By ${byCount ? "number of projects" : "contract value"}, end of ${format(parseISO(p.end), "MMMM")}.`}
          action={
            <FilterMenu
              opts={stageOpts}
              sections={[
                F.picks("stages", "Stages", PROJECT_STAGES.map((s, i) => ({ value: s, label: s, color: PART_COLORS[i] }))),
                F.choice("by", "Size by", [
                  { value: "value", label: "Contract value" },
                  { value: "count", label: "Number of projects" },
                ]),
                F.view(),
              ]}
            />
          }
        >
          {stageOpts.o.view === "table" ? (
            <DataTable rows={stages.map((s) => ({ key: s.key, label: s.label, values: [s.value] }))} columns={[byCount ? "Projects" : "Contracts"]} unit={byCount ? "count" : "php"} />
          ) : (
            <Donut parts={stages} unit={byCount ? "count" : "php"} centerLabel={byCount ? "Projects" : "Contracts"} />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

function ProjectTable({ list, active, onPick }: { list: Project[]; active: string | null; onPick: (name: string) => void }) {
  return (
    <div className="no-scrollbar -mx-5 overflow-x-auto">
      <table className="w-full min-w-[720px] text-[13px]">
        <thead>
          <tr className="border-b border-mist-200 text-left text-xs text-ink-muted">
            <th className="px-5 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Stage</th>
            <th className="px-3 py-2 text-right font-medium">Contract</th>
            <th className="w-40 px-3 py-2 font-medium">Done</th>
            <th className="px-3 py-2 text-right font-medium">Billed</th>
            <th className="px-5 py-2 font-medium">Cost vs budget</th>
          </tr>
        </thead>
        <tbody>
          {list.map((x) => {
            const pace = x.spent / (x.budget * x.complete);
            const status = pace <= 1.02 ? "on" : pace <= 1.08 ? "watch" : "off";
            return (
              <tr
                key={x.name}
                onClick={() => onPick(x.name)}
                className={cn("cursor-pointer border-b border-mist-100 transition-colors hover:bg-mist-50", active && active !== x.name && "opacity-45", active === x.name && "bg-brand-50/60")}
              >
                <td className="px-5 py-3">
                  <span className="font-medium text-ink">{x.name}</span>
                  <span className="block text-xs text-ink-muted">{x.workType}</span>
                </td>
                <td className="px-3 py-3 text-ink-soft">{x.stage}</td>
                <td className="px-3 py-3 text-right text-ink tabular-nums" title={money(x.contract)}>
                  {compactMoney(x.contract)}
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <Progress value={x.complete} />
                    <span className="w-9 text-right text-xs text-ink-muted tabular-nums">{Math.round(x.complete * 100)}%</span>
                  </div>
                </td>
                <td className="px-3 py-3 text-right text-ink tabular-nums">{compactMoney(x.billed)}</td>
                <td className="px-5 py-3">
                  <StatusBadge status={status} label={status === "on" ? "On budget" : `${Math.round((pace - 1) * 100)}% over pace`} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


// ---------------------------------------------------------------------------

function PeopleSection() {
  const f = useFilters();
  const p = usePeriod();
  const now = headcount(p.end);
  const roleColor = (r: string) => PART_COLORS[ROLES.indexOf(r)] ?? OTHER_COLOR;
  const roleItems = ROLES.map((r) => ({ value: r, label: r, color: roleColor(r) }));

  // Deployed by role: which roles, how many months.
  const roleOpts = useChartOptions({ window: 12 });
  const roles = keep(f.line && ROLES.includes(f.line) ? [f.line] : ROLES, roleOpts.picks("roles"), (r) => r);
  const byRole = lastNMonths(p.to, roleOpts.o.window).map((m) => {
    const row: Record<string, number | string> = { period: m, label: label(m) };
    headcount(m).byRole.filter((r) => roles.includes(r.label)).forEach((r) => (row[r.label] = r.value));
    return row as { period: string; label: string } & Record<string, number>;
  });

  // The role mix: which roles, people or shares.
  const mixOpts = useChartOptions({}, { as: "amount" });
  const mix = keep(now.byRole, mixOpts.picks("roles"), (r) => r.label);
  const mixSum = mix.reduce((a, r) => a + r.value, 0);
  const mixShare = mixOpts.pick("as") === "share";

  // Sites: which ones, in what order.
  const siteOpts = useChartOptions({}, { sort: "desc" });
  const sites = sortRows(keep(now.bySite, siteOpts.picks("sites"), (s) => s.label), siteOpts.pick("sort"));

  // Attendance: how many months, the 95% line on or off.
  const attOpts = useChartOptions({ window: 12 }, { target: "on" });
  const att = lastNMonths(p.to, attOpts.o.window).map((m) => ({ period: m, label: label(m), rate: attendance(m) }));

  return (
    <Section title="People">
      <Row wide="left">
        <ChartCard
          title="Deployed, by role"
          description={describe("Month-end headcount. Tap a month to drill in.", filterNote(roleOpts.o, [{ label: "roles", values: roleOpts.picks("roles") }]))}
          action={<FilterMenu opts={roleOpts} sections={[F.picks("roles", "Roles", roleItems), F.months(), F.view()]} />}
        >
          {roleOpts.o.view === "table" ? (
            <DataTable
              rows={byRole.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: roles.map((r) => Number(d[r] ?? 0)) }))}
              columns={roles}
              unit="count"
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <StackedMonths data={byRole} series={roles.map((r) => ({ key: r, label: r, color: roleColor(r) }))} unit="count" active={f.month} onPick={(m) => f.set("mo", m)} />
          )}
        </ChartCard>
        <ChartCard
          title="Roles"
          description={describe(`End of ${format(parseISO(p.end), "MMMM")}. Tap one to drill in.`, mixShare && "as a share of everyone")}
          action={<FilterMenu opts={mixOpts} sections={[F.picks("roles", "Roles", roleItems), AS_SHARE("People"), F.view()]} />}
        >
          {mixOpts.o.view === "table" ? (
            <DataTable
              rows={mix.map((r) => ({ key: r.label, label: r.label, values: [mixShare ? pct(r.value, mixSum) : r.value] }))}
              columns={[mixShare ? "% of people" : "People"]}
              unit={mixShare ? "pct" : "count"}
              onPick={(k) => f.set("l", k)}
            />
          ) : (
            <Donut parts={mix.map((r) => ({ key: r.label, label: r.label, value: r.value, color: roleColor(r.label) }))} unit="count" centerLabel="People" active={f.line} onPick={(k) => f.set("l", k)} />
          )}
        </ChartCard>
      </Row>
      <Row>
        <ChartCard
          title="By client site"
          description={`End of ${format(parseISO(p.end), "MMMM")}.`}
          action={<FilterMenu opts={siteOpts} sections={[F.picks("sites", "Sites", now.bySite.map((s) => s.label)), F.sort("Most people first", "Fewest first"), F.view()]} />}
        >
          {siteOpts.o.view === "table" ? (
            <DataTable rows={sites.map((s) => ({ key: s.label, label: s.label, values: [s.value] }))} columns={["People"]} unit="count" />
          ) : (
            <RankBars rows={sites} unit="count" share={false} color={PART_COLORS[3]} />
          )}
        </ChartCard>
        <ChartCard
          title="Attendance, month by month"
          description="Days worked against days scheduled. Tap a month to drill in."
          action={
            <FilterMenu
              opts={attOpts}
              sections={[
                F.months(),
                F.choice("target", "95% target line", [
                  { value: "on", label: "Show" },
                  { value: "off", label: "Hide" },
                ]),
                F.view(),
              ]}
            />
          }
        >
          {attOpts.o.view === "table" ? (
            <DataTable rows={att.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.rate] }))} columns={["Attendance"]} unit="pct" total={false} onPick={(m) => f.set("mo", m)} />
          ) : (
            <Lines
              data={att}
              series={[{ key: "rate", label: "Attendance", color: PART_COLORS[3] }]}
              unit="pct"
              reference={attOpts.pick("target") === "on" ? { value: 95, label: "Target 95%" } : undefined}
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}
