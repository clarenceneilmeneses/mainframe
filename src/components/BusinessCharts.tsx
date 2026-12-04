import type { ReactNode } from "react";
import { format, parseISO, subMonths } from "date-fns";
import { monthsIn, previousRange } from "../lib/board";
import {
  OTHER_COLOR,
  PART_COLORS,
  bizBySlug,
  facts,
  headcount,
  isOther,
  lastNMonths,
  marginBy,
  measureLabel,
  sumBy,
  total,
  yearAgo,
  type Biz,
  type Filter,
} from "../lib/analytics";
import { NOT_ITEMISED, anyFigures, bookSpan } from "../lib/books";
import { useRange } from "./board-bits";
import { figureSource } from "./SourceBadge";
import {
  ChartCard,
  CustomerTreemap,
  FilterBar,
  Heatmap,
  Lines,
  RankBars,
  useFilters,
} from "./charts";
import { DataTable, F, FilterMenu, buckets, describe, filterNote, keep, sortRows, topOf, useChartOptions } from "./chart-filters";

/*
 * Everything about one business, under its scorecard on its own page: sales,
 * profit, and people for ALM, all from the business's own books. Click a bar,
 * month or cell to drill in; the drill path shows above the charts and Back
 * steps out. Cash, pipeline and projects come back once a business sends them.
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

/**
 * Two charts side by side, the same height: each pair is built so its two
 * halves come out about as tall (lists show their top 8, charts are sized to
 * match), so neither card is left with a hole. A chart on its own goes full width.
 */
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
      {b.slug === "alm-management" && <PeopleSection />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Each chart below has its own Filters, made for what it shows
// (chart-filters.tsx); the page's drill chips above narrow all of them at once.

const SLICES = F.choice("top", "Show", [
  { value: "3", label: "Top 3" },
  { value: "5", label: "Top 5" },
  { value: "8", label: "Top 8" },
  { value: "all", label: "All" },
]);

function SalesSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const noun = b.customerNoun.toLowerCase();
  const custItems = b.customers.map((c) => ({ value: c, label: c }));
  const CUST = (label = `${b.customerNoun}s`) => F.picks("customers", label, custItems);

  // Top customers: how many, buying what, in what order.
  const custOpts = useChartOptions({ measure: "revenue" }, { top: "8", sort: "desc" });
  const customers = topOf(
    sortRows(sumBy(facts(p.months, { biz: b.slug }), "customer", custOpts.o.measure), custOpts.pick("sort")),
    custOpts.pick("top"),
  );

  // Treemap: which customers, buying what.
  const treeOpts = useChartOptions({ measure: "revenue" });
  const tree = keep(sumBy(facts(p.months, { biz: b.slug }), "customer", treeOpts.o.measure), treeOpts.picks("customers"), (r) => r.label);

  // Heatmap: which rows, buying what, how many months.
  const heatOpts = useChartOptions({ measure: "revenue", window: 12 });
  const heatMonths = lastNMonths(p.to, heatOpts.o.window);
  const heatRows = keep(b.customers, heatOpts.picks("customers"), (c) => c).map((c) => ({
    key: c,
    label: c,
    values: heatMonths.map((m) => total(facts([m], { biz: b.slug, customer: c }), heatOpts.o.measure)),
  }));

  return (
    <Section title="Gross sales">
      <Row wide="right">
        <ChartCard
          title={`Top ${noun}s`}
          description={`${measureLabel(custOpts.o.measure)}, ${p.label}. Tap one to drill in.`}
          action={<FilterMenu opts={custOpts} sections={[F.measure(), SLICES, F.sort(), F.view()]} />}
        >
          {custOpts.o.view === "table" ? (
            <DataTable rows={customers.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={[measureLabel(custOpts.o.measure)]} onPick={(k) => f.set("c", k)} />
          ) : (
            <RankBars rows={customers} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
          )}
        </ChartCard>
        <ChartCard
          title="Where it comes from"
          description={`Every ${noun}, sized by ${measureLabel(treeOpts.o.measure).toLowerCase()}. Tap a tile to drill in.`}
          action={<FilterMenu opts={treeOpts} sections={[F.measure(), CUST(), F.view()]} />}
        >
          {treeOpts.o.view === "table" ? (
            <DataTable rows={tree.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={[measureLabel(treeOpts.o.measure)]} onPick={(k) => f.set("c", isOther(k) ? null : k)} />
          ) : (
            <CustomerTreemap
              tiles={tree.map((r) => ({ name: r.label, size: r.value, biz: b.slug, color: isOther(r.label) ? OTHER_COLOR : b.color }))}
              onPick={(t) => f.set("c", isOther(t.name) ? null : t.name)}
              height={350}
            />
          )}
        </ChartCard>
      </Row>
      <ChartCard
        title={`${b.customerNoun}s month by month`}
        description={`${measureLabel(heatOpts.o.measure)}. Darker is more. Tap a cell for that row and month.`}
        action={<FilterMenu opts={heatOpts} sections={[F.measure(), CUST("Rows"), F.months(), F.view()]} />}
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

  // Gross sales, gross income and net income side by side, month by month.
  const flowOpts = useChartOptions({ window: 12 });
  const flowB = lastNMonths(p.to, flowOpts.o.window);
  const flow = flowB.map((m) => {
    const rows = facts([m], { biz: b.slug });
    return { period: m, label: label(m), revenue: rows.length ? total(rows, "revenue") : null, income: rows.length ? total(rows, "income") : null, net: rows.length ? total(rows, "net") : null };
  });

  // Margin over time, by month or quarter.
  const trendOpts = useChartOptions({ window: 12, compare: true }, { group: "month" });
  const to = trendOpts.o;
  const trendFilter: Filter = { biz: b.slug, customer: f.customer, customers: trendOpts.picks("customers") };
  const trendB = buckets(lastNMonths(p.to, to.window), trendOpts.pick("group"));
  const trend = trendB.map((bk) => ({
    period: bk.period,
    label: bk.label,
    now: margin(facts(bk.months, trendFilter)),
    last: to.compare ? margin(facts(bk.months.map(yearAgo), trendFilter)) : null,
  }));

  // Margin by customer, highest or lowest first.
  const custOpts = useChartOptions({}, { sort: "desc", top: "8" });
  const byCust = topOf(
    sortRows(
      marginBy(facts(p.months, { biz: b.slug, customers: custOpts.picks("customers") }), "customer").filter((r) => !isOther(r.label) && r.label !== NOT_ITEMISED && r.revenue > 0),
      custOpts.pick("sort"),
    ),
    custOpts.pick("top"),
  );

  return (
    <Section title="Profit">
      <ChartCard
        title="Sales, gross income and net income"
        description="Month by month, from the books. Net income below zero is a loss. Tap a month to drill in."
        action={<FilterMenu opts={flowOpts} sections={[F.months(), F.view()]} />}
      >
        {flowOpts.o.view === "table" ? (
          <DataTable
            rows={flow.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.revenue, d.income, d.net] }))}
            columns={["Gross sales", "Gross income", "Net income"]}
            total={false}
            onPick={(m) => f.set("mo", m)}
          />
        ) : (
          <Lines
            data={flow}
            series={[
              { key: "revenue", label: "Gross sales", color: b.color },
              { key: "income", label: "Gross income", color: PART_COLORS[2] },
              { key: "net", label: "Net income", color: PART_COLORS[1] },
            ]}
            unit="php"
            reference={{ value: 0, label: "Break-even" }}
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        )}
      </ChartCard>
      <Row wide="left">
        <ChartCard
          title={to.compare ? "Gross margin, this year against last" : "Gross margin over time"}
          description={describe("Gross income as a share of gross sales. Tap a point to drill in.", filterNote(to, [{ label: noun + "s", values: trendOpts.picks("customers") }]))}
          action={<FilterMenu opts={trendOpts} sections={[F.picks("customers", `For ${noun}s`, custItems), F.months(), F.group(), F.compare(), F.view()]} />}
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
          title={`Margin by ${noun}`}
          description={describe(`${p.label}. Tap one to drill in.`, filterNote(custOpts.o, [{ label: noun + "s", values: custOpts.picks("customers") }]))}
          action={<FilterMenu opts={custOpts} sections={[SLICES, F.picks("customers", `${b.customerNoun}s`, custItems), F.sort("Highest first", "Lowest first"), F.view()]} />}
        >
          {custOpts.o.view === "table" ? (
            <DataTable rows={byCust.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={["Gross margin"]} unit="pct" onPick={(k) => f.set("c", k)} />
          ) : (
            <RankBars
              rows={byCust}
              unit="pct"
              share={false}
              max={Math.max(...byCust.map((r) => r.value), 1) * 1.1}
              color={b.color}
              active={f.customer}
              onPick={(k) => f.set("c", k)}
            />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

// ---------------------------------------------------------------------------

function PeopleSection() {
  const f = useFilters();
  const p = usePeriod();
  const now = headcount(p.end);

  // Headcount and working days, month by month.
  const hcOpts = useChartOptions({ window: 12 });
  const hc = lastNMonths(p.to, hcOpts.o.window).map((m) => {
    const h = headcount(m);
    return { period: m, label: label(m), people: h?.total ?? null, days: h?.workingDays ?? null };
  });

  // Sites: which ones, in what order.
  const siteOpts = useChartOptions({}, { sort: "desc" });
  const sites = sortRows(keep(now?.bySite ?? [], siteOpts.picks("sites"), (s) => s.label), siteOpts.pick("sort"));

  return (
    <Section title="People">
      <Row>
        <ChartCard
          title="Deployed, month by month"
          description="Month-end headcount, from the payroll in ALM's income statement. Tap a month to drill in."
          action={<FilterMenu opts={hcOpts} sections={[F.months(), F.view()]} />}
        >
          {hcOpts.o.view === "table" ? (
            <DataTable
              rows={hc.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.people, d.days] }))}
              columns={["People", "Working days"]}
              unit="count"
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <Lines data={hc} series={[{ key: "people", label: "People", color: PART_COLORS[3] }]} unit="count" active={f.month} onPick={(m) => f.set("mo", m)} />
          )}
        </ChartCard>
        <ChartCard
          title="By client site"
          description={now ? `End of ${format(parseISO(p.end), "MMMM yyyy")}.` : "No headcount for this month."}
          action={<FilterMenu opts={siteOpts} sections={[F.picks("sites", "Sites", (now?.bySite ?? []).map((s) => s.label)), F.sort("Most people first", "Fewest first"), F.view()]} />}
        >
          {siteOpts.o.view === "table" ? (
            <DataTable rows={sites.map((s) => ({ key: s.label, label: s.label, values: [s.value] }))} columns={["People"]} unit="count" />
          ) : (
            <RankBars rows={sites} unit="count" share={false} color={PART_COLORS[3]} />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}

/** Does this business have any figure in the period or the 12 months the charts look back over? */
export function hasFiguresAround(slug: string, range: { from: string; to: string }) {
  return anyFigures([slug], [...new Set([...monthsIn(range), ...lastNMonths(range.to, 12)])]);
}

/** In place of a page of empty charts: one line saying where this business's figures are, and a button to go there. */
export function NoFigures({ slug, name }: { slug: string; name: string }) {
  const { setRange } = useRange();
  const span = bookSpan(slug);
  const mon = (p: string) => format(parseISO(p), "MMM yyyy");
  return (
    <section className="rounded-2xl border border-dashed border-mist-300 px-5 py-10 text-center">
      <h2 className="font-display text-lg font-medium text-ink">No figures for {name} in this period</h2>
      <p className="mt-1 text-sm text-ink-muted">{span ? `Its figures run from ${mon(span.first)} to ${mon(span.last)}.` : "Nothing has come in for it yet."}</p>
      {span && (
        <button
          type="button"
          onClick={() => setRange({ from: span.first, to: span.last })}
          className="mt-4 inline-flex h-10 cursor-pointer items-center rounded-xl bg-brand-700 px-4 text-sm font-medium text-mist-50 shadow-level-1 hover:bg-brand-700/90"
        >
          Show {mon(span.first)} – {mon(span.last)}
        </button>
      )}
    </section>
  );
}
