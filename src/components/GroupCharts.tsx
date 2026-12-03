import { Link } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ArrowRight } from "lucide-react";
import { monthsIn, thisMonth, type Range } from "../lib/board";
import {
  OTHER_COLOR,
  PART_COLORS,
  bizBySlug,
  facts,
  isOther,
  lastNMonths,
  measureLabel,
  sumBy,
  total,
  yearAgo,
  type Biz,
  type Measure,
} from "../lib/analytics";
import { HISTORY_START } from "../lib/sample";
import { useRange, useWithPeriod } from "./board-bits";
import { ChartCard, Donut, Lines, RankBars, StackedMonths } from "./charts";
import { DataTable, DrillPath, FilterMenu, filterNote, shownBiz, useChartOptions, useDrillPath, type ChartOptions } from "./chart-filters";

/**
 * The four businesses together, on the board. Every chart has its own
 * Filters (what to add up, which businesses, months, split, chart or table)
 * and drills down inside itself: business › customer › product line, or
 * year › month. Sample figures from src/lib/analytics.ts.
 */

const short = (m: string) => format(parseISO(m), "MMM");
const shortYear = (m: string) => format(parseISO(m), "MMM yy");
const amount = (months: string[], measure: Measure, f: { biz?: string; customer?: string; line?: string } = {}) => total(facts(months, f), measure);

/** Customer and line colours: fixed by the business's own list order, grey for the rest. */
const partColor = (list: string[], label: string) => (isOther(label) ? OTHER_COLOR : (PART_COLORS[list.indexOf(label)] ?? OTHER_COLOR));

// ---------------------------------------------------------------------------
// Business › customer › line: the hierarchy the "by business" charts drill
// ---------------------------------------------------------------------------

interface Step {
  biz: string;
  customer?: string;
}

function hierarchy(o: ChartOptions, months: string[], path: Step[]) {
  const at = path[path.length - 1];
  const b = at ? bizBySlug(at.biz) : null;
  if (!at || !b)
    return {
      level: "Business",
      rows: shownBiz(o).map((x) => ({ key: x.slug, label: x.name, value: amount(months, o.measure, { biz: x.slug }), color: x.color })),
    };
  if (!at.customer)
    return {
      level: b.customerNoun,
      rows: sumBy(facts(months, { biz: b.slug }), "customer", o.measure).map((r) => ({ key: r.label, label: r.label, value: r.value, color: partColor(b.customers, r.label) })),
    };
  return {
    level: b.lineNoun,
    rows: sumBy(facts(months, { biz: b.slug, customer: at.customer }), "line", o.measure).map((r) => ({ key: r.label, label: r.label, value: r.value, color: partColor(b.lines, r.label) })),
  };
}

function useHierarchy(defaults: Partial<ChartOptions>) {
  const opts = useChartOptions(defaults);
  const drill = useDrillPath<Step>();
  const pick = (key: string) => {
    const at = drill.path[drill.path.length - 1];
    if (!at) drill.down({ biz: key });
    else if (!at.customer && !isOther(key)) drill.down({ biz: at.biz, customer: key });
  };
  const steps = drill.path.map((s) => s.customer ?? bizBySlug(s.biz)?.name ?? s.biz);
  const bizNow = drill.path.length ? bizBySlug(drill.path[0].biz) : null;
  return { opts, drill, pick, steps, bizNow };
}

function OpenPage({ b }: { b: Biz | null }) {
  const withPeriod = useWithPeriod();
  if (!b) return null;
  return (
    <Link to={withPeriod(`/c/${b.slug}`)} className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-brand-700 hover:underline">
      Open {b.name}'s page <ArrowRight className="size-3.5" />
    </Link>
  );
}

// ---------------------------------------------------------------------------

export function GroupCharts({ range }: { range: Range }) {
  return (
    <section aria-labelledby="group-charts" className="space-y-4 sm:space-y-5">
      <div>
        <h2 id="group-charts" className="font-display text-lg font-medium text-ink">
          The group in charts
        </h2>
        <p className="text-xs text-ink-muted">
          Sample figures. Each chart has its own <b className="font-medium text-ink-soft">Filters</b>: what to add up, which businesses, how many months, chart or table.
          Tap a slice, bar or year to drill down; the path above the chart steps back up.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1fr_1.5fr]">
        <MixDonut range={range} />
        <MonthlyStack range={range} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1.5fr_1fr]">
        <ThisYear range={range} />
        <Ranked range={range} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <YearlyBars />
        <YearlyLines />
      </div>
    </section>
  );
}

// 1 ---------------------------------------------------------------------------

function MixDonut({ range }: { range: Range }) {
  const { label } = useRange();
  const { opts, drill, pick, steps, bizNow } = useHierarchy({ measure: "revenue" });
  const o = opts.o;
  const h = hierarchy(o, monthsIn(range), drill.path);
  const atLeaf = drill.path[drill.path.length - 1]?.customer != null;
  return (
    <ChartCard
      title={`${measureLabel(o.measure)} by ${h.level.toLowerCase()}`}
      description={[label, filterNote(o)].filter(Boolean).join(" · ")}
      action={<FilterMenu opts={opts} show={["measure", "biz", "view"]} />}
    >
      <DrillPath root="All businesses" steps={steps} onTo={drill.to} />
      {o.view === "table" ? (
        <DataTable rows={h.rows.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={[measureLabel(o.measure)]} onPick={atLeaf ? undefined : pick} />
      ) : (
        <Donut parts={h.rows} onPick={atLeaf ? undefined : pick} />
      )}
      <OpenPage b={bizNow} />
    </ChartCard>
  );
}

// 2 ---------------------------------------------------------------------------

function MonthlyStack({ range }: { range: Range }) {
  const opts = useChartOptions({ measure: "revenue", window: 12, split: "biz" });
  const drill = useDrillPath<string>();
  const o = opts.o;
  const one = shownBiz(o).length === 1 ? shownBiz(o)[0] : null;
  const split = one ? o.split : "biz";
  const months = lastNMonths(range.to, o.window);

  // The series: the businesses, or one business's customers or lines.
  const series =
    split === "customer" && one
      ? one.customers.map((c) => ({ key: c, label: c, color: partColor(one.customers, c) }))
      : split === "line" && one
        ? one.lines.map((l) => ({ key: l, label: l, color: partColor(one.lines, l) }))
        : shownBiz(o).map((b) => ({ key: b.slug, label: b.name, color: b.color }));
  const valueOf = (m: string, key: string) =>
    split === "customer" && one
      ? amount([m], o.measure, { biz: one.slug, customer: key })
      : split === "line" && one
        ? amount([m], o.measure, { biz: one.slug, line: key })
        : amount([m], o.measure, { biz: key });
  const data = months.map((m) => {
    const row: Record<string, number | string> = { period: m, label: o.window > 12 ? shortYear(m) : short(m) };
    series.forEach((s) => (row[s.key] = valueOf(m, s.key)));
    return row as { period: string; label: string } & Record<string, number>;
  });
  const month = drill.path[0];

  return (
    <ChartCard
      title={o.measure === "revenue" ? "Monthly revenue" : `Monthly ${measureLabel(o.measure).toLowerCase()}`}
      description={
        month
          ? `${format(parseISO(month), "MMMM yyyy")}, split up.`
          : [`Last ${o.window} months, stacked. Tap a month to drill into it.`, filterNote(o)].filter(Boolean).join(" · ")
      }
      action={
        <FilterMenu
          opts={opts}
          show={["measure", "biz", "split", "window", "view"]}
          splits={[
            { value: "biz", label: "Business" },
            { value: "customer", label: one?.customerNoun ?? "Customer", disabled: !one },
            { value: "line", label: one?.lineNoun ?? "Product line", disabled: !one },
          ]}
        />
      }
    >
      <DrillPath root={`Last ${o.window} months`} steps={month ? [format(parseISO(month), "MMM yyyy")] : []} onTo={drill.to} />
      {!one && o.split !== "biz" && <p className="mb-2 text-[11px] text-ink-muted">Pick one business in Filters to split by customer or line.</p>}
      {month ? (
        o.view === "table" ? (
          <DataTable rows={series.map((s) => ({ key: s.key, label: s.label, values: [valueOf(month, s.key)] }))} columns={[measureLabel(o.measure)]} />
        ) : (
          <RankBars
            rows={series.map((s) => ({ key: s.key, label: s.label, value: valueOf(month, s.key) })).sort((a, b) => b.value - a.value)}
            colorOf={(k) => series.find((s) => s.key === k)?.color ?? OTHER_COLOR}
          />
        )
      ) : o.view === "table" ? (
        <DataTable
          rows={data.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: series.map((s) => Number(d[s.key])) }))}
          columns={series.map((s) => s.label)}
          total={false}
          onPick={drill.down}
        />
      ) : (
        <StackedMonths data={data} series={series} onPick={(m) => drill.down(m)} />
      )}
    </ChartCard>
  );
}

// 3 ---------------------------------------------------------------------------

function ThisYear({ range }: { range: Range }) {
  const opts = useChartOptions({ measure: "net", window: 12, compare: true });
  const drill = useDrillPath<string>();
  const o = opts.o;
  const months = lastNMonths(range.to, o.window);
  const sumShown = (ms: string[]) => shownBiz(o).reduce((a, b) => a + amount(ms, o.measure, { biz: b.slug }), 0);
  const orNull = (m: string) => (m < HISTORY_START ? null : sumShown([m]));
  const data = months.map((m) => ({ period: m, label: o.window > 12 ? shortYear(m) : short(m), now: sumShown([m]), last: o.compare ? orNull(yearAgo(m)) : null }));
  const series = [{ key: "now", label: "This year", color: "#1d5ba4" }, ...(o.compare ? [{ key: "last", label: "A year earlier", color: "#9aa1ad" }] : [])];
  const month = drill.path[0];
  const byBiz = month
    ? shownBiz(o).map((b) => ({ key: b.slug, label: b.name, value: amount([month], o.measure, { biz: b.slug }), last: amount([yearAgo(month)], o.measure, { biz: b.slug }) }))
    : [];

  return (
    <ChartCard
      title={o.measure === "net" ? "Income this year" : `${measureLabel(o.measure)} this year`}
      description={
        month
          ? `${format(parseISO(month), "MMMM yyyy")}, business by business.`
          : [`${measureLabel(o.measure)}${o.compare ? ", against the same months a year earlier" : ""}. Tap a month to drill into it.`, filterNote(o)].filter(Boolean).join(" · ")
      }
      action={<FilterMenu opts={opts} show={["measure", "biz", "window", "compare", "view"]} />}
    >
      <DrillPath root={`Last ${o.window} months`} steps={month ? [format(parseISO(month), "MMM yyyy")] : []} onTo={drill.to} />
      {month ? (
        o.view === "table" ? (
          <DataTable
            rows={byBiz.map((r) => ({ key: r.key, label: r.label, values: [r.value, r.last] }))}
            columns={[format(parseISO(month), "MMM yyyy"), format(parseISO(yearAgo(month)), "MMM yyyy")]}
          />
        ) : (
          <RankBars rows={[...byBiz].sort((a, b) => b.value - a.value)} colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"} />
        )
      ) : o.view === "table" ? (
        <DataTable
          rows={data.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: o.compare ? [d.now, d.last] : [d.now] }))}
          columns={o.compare ? ["This year", "A year earlier"] : [measureLabel(o.measure)]}
          total={false}
          onPick={drill.down}
        />
      ) : (
        <Lines data={data} series={series} dashedKeys={["last"]} unit="php" onPick={(m) => drill.down(m)} />
      )}
    </ChartCard>
  );
}

// 4 ---------------------------------------------------------------------------

function Ranked({ range }: { range: Range }) {
  const { label } = useRange();
  const { opts, drill, pick, steps, bizNow } = useHierarchy({ measure: "net" });
  const o = opts.o;
  const h = hierarchy(o, monthsIn(range), drill.path);
  const atLeaf = drill.path[drill.path.length - 1]?.customer != null;
  const rows = [...h.rows.filter((r) => !isOther(r.label)).sort((a, b) => b.value - a.value), ...h.rows.filter((r) => isOther(r.label))];
  return (
    <ChartCard
      title={`${measureLabel(o.measure)} by ${h.level.toLowerCase()}`}
      description={[label, filterNote(o)].filter(Boolean).join(" · ")}
      action={<FilterMenu opts={opts} show={["measure", "biz", "view"]} />}
    >
      <DrillPath root="All businesses" steps={steps} onTo={drill.to} />
      {o.view === "table" ? (
        <DataTable rows={rows.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={[measureLabel(o.measure)]} onPick={atLeaf ? undefined : pick} />
      ) : (
        <RankBars rows={rows} colorOf={(k) => rows.find((r) => r.key === k)?.color ?? "#1d5ba4"} onPick={atLeaf ? undefined : pick} />
      )}
      <OpenPage b={bizNow} />
    </ChartCard>
  );
}

// 5 & 6: year by year, drilling into a year's months ------------------------------

function years() {
  const now = thisMonth();
  const first = Number(HISTORY_START.slice(0, 4));
  const last = Number(now.slice(0, 4));
  const list = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const monthsOf = (y: number) => monthsIn({ from: `${y}-01-01`, to: y === last ? now : `${y}-12-01` });
  const labelOf = (y: number) => (y === last ? `${y} so far` : String(y));
  return { list, monthsOf, labelOf, last };
}

function useYearly(measure: Measure) {
  const opts = useChartOptions({ measure, split: "biz" });
  const drill = useDrillPath<number>();
  const o = opts.o;
  const y = years();
  const year = drill.path[0];
  const series =
    o.split === "total" ? [{ key: "total", label: "All shown", color: "#1d5ba4" }] : shownBiz(o).map((b) => ({ key: b.slug, label: b.name, color: b.color }));
  const valueOf = (ms: string[], key: string) =>
    key === "total" ? shownBiz(o).reduce((a, b) => a + amount(ms, o.measure, { biz: b.slug }), 0) : amount(ms, o.measure, { biz: key });
  const rows =
    year == null
      ? y.list.map((yr) => {
          const r: Record<string, number | string> = { period: `${yr}-01-01`, label: y.labelOf(yr) };
          series.forEach((s) => (r[s.key] = valueOf(y.monthsOf(yr), s.key)));
          return r as { period: string; label: string } & Record<string, number>;
        })
      : y.monthsOf(year).map((m) => {
          const r: Record<string, number | string> = { period: m, label: short(m) };
          series.forEach((s) => (r[s.key] = valueOf([m], s.key)));
          return r as { period: string; label: string } & Record<string, number>;
        });
  const pick = (p: string) => {
    if (year == null) drill.down(Number(p.slice(0, 4)));
  };
  const note = year == null ? `${y.last} is the year so far. Tap a year to see its months.` : `${year} month by month.`;
  const path = <DrillPath root="All years" steps={year == null ? [] : [String(year)]} onTo={drill.to} />;
  const table = (
    <DataTable
      rows={rows.map((r) => ({ key: r.period, label: year == null ? r.label : format(parseISO(r.period), "MMM yyyy"), values: series.map((s) => Number(r[s.key])) }))}
      columns={series.map((s) => s.label)}
      total={false}
      onPick={year == null ? pick : undefined}
    />
  );
  return { opts, o, rows, series, pick, note, path, table };
}

const YEAR_SPLITS = [
  { value: "biz", label: "Each business" },
  { value: "total", label: "One total" },
];

function YearlyBars() {
  const y = useYearly("revenue");
  return (
    <ChartCard
      title={`${measureLabel(y.o.measure)}, year by year`}
      description={[y.note, filterNote(y.o)].filter(Boolean).join(" · ")}
      action={<FilterMenu opts={y.opts} show={["measure", "biz", "split", "view"]} splits={YEAR_SPLITS} />}
    >
      {y.path}
      {y.o.view === "table" ? y.table : <StackedMonths data={y.rows} series={y.series} onPick={y.pick} />}
    </ChartCard>
  );
}

function YearlyLines() {
  const y = useYearly("net");
  return (
    <ChartCard
      title={`${measureLabel(y.o.measure)}, year by year`}
      description={[y.note, filterNote(y.o)].filter(Boolean).join(" · ")}
      action={<FilterMenu opts={y.opts} show={["measure", "biz", "split", "view"]} splits={YEAR_SPLITS} />}
    >
      {y.path}
      {y.o.view === "table" ? y.table : <Lines data={y.rows} series={y.series} unit="php" onPick={y.pick} />}
    </ChartCard>
  );
}
