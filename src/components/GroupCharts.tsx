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
  reported,
  sumBy,
  total,
  yearAgo,
  type Biz,
  type Measure,
} from "../lib/analytics";
import { allSpan } from "../lib/books";

/** The first month any business has figures for. */
const historyStart = () => allSpan()?.first ?? "2023-01-01";
import { useRange, useWithPeriod } from "./board-bits";
import { figureSource } from "./SourceBadge";
import { ChartCard, Donut, Lines, RankBars, StackedMonths } from "./charts";
import {
  DataTable,
  DrillPath,
  F,
  FilterMenu,
  buckets,
  describe,
  filterNote,
  keep,
  shownBiz,
  sortRows,
  useChartOptions,
  useDrillPath,
  type ChartOptions,
} from "./chart-filters";

/**
 * The four businesses together, on the board. Every chart has its own
 * Filters, made for what that chart shows, and drills down inside itself:
 * business › customer › product line, a month into its split, a year into
 * its months. Figures from the businesses' books (src/lib/analytics.ts).
 */

const amount = (months: string[], measure: Measure, f: { biz?: string; customer?: string; line?: string; customers?: string[]; lines?: string[] } = {}) =>
  total(facts(months, f), measure);

/** Customer and line colours: fixed by the business's own list order, grey for the rest. */
const partColor = (list: string[], label: string) => (isOther(label) ? OTHER_COLOR : (PART_COLORS[list.indexOf(label)] ?? OTHER_COLOR));

/** Keeps the biggest `n` slices and folds the rest into "Everything else". */
function fold<T extends { key: string; label: string; value: number; color: string }>(rows: T[], top: string): T[] {
  if (top === "all") return rows;
  const named = rows.filter((r) => !isOther(r.label)).sort((a, b) => b.value - a.value);
  const n = Number(top);
  if (named.length <= n) return rows;
  const rest = [...named.slice(n), ...rows.filter((r) => isOther(r.label))].reduce((a, r) => a + r.value, 0);
  return [...named.slice(0, n), { ...named[0], key: "Everything else", label: "Everything else", value: rest, color: OTHER_COLOR }];
}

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
      rows: shownBiz(o).filter((x) => reported(x.slug, o.measure, months)).map((x) => ({ key: x.slug, label: x.name, value: amount(months, o.measure, { biz: x.slug }), color: x.color })),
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

function useHierarchy(defaults: Partial<ChartOptions>, extra: Record<string, string>) {
  const opts = useChartOptions(defaults, extra);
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
          {figureSource(monthsIn(range)).sentence} Each chart has its own <b className="font-medium text-ink-soft">Filters</b>, made for what it shows. Tap a slice, bar or year to drill
          down; the path above the chart steps back up.
        </p>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[1fr_1.5fr]">
        <MixDonut range={range} />
        <MonthlyStack range={range} />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-[1.5fr_1fr]">
        <ThisYear range={range} />
        <Ranked range={range} />
      </div>
      <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-2">
        <YearlyBars />
        <YearlyLines />
      </div>
    </section>
  );
}

// 1 The mix: slices, drilling business › customer › line ----------------------

function MixDonut({ range }: { range: Range }) {
  const { label } = useRange();
  const { opts, drill, pick, steps, bizNow } = useHierarchy({ measure: "revenue" }, { top: "all" });
  const o = opts.o;
  const h = hierarchy(o, monthsIn(range), drill.path);
  const rows = fold(h.rows, opts.pick("top"));
  const atLeaf = drill.path[drill.path.length - 1]?.customer != null;
  return (
    <ChartCard
      title={`${measureLabel(o.measure)} by ${h.level.toLowerCase()}`}
      description={describe(label, filterNote(o))}
      action={
        <FilterMenu
          opts={opts}
          sections={[
            F.measure(),
            F.biz(),
            F.choice("top", "Slices", [
              { value: "3", label: "Biggest 3" },
              { value: "5", label: "Biggest 5" },
              { value: "all", label: "All" },
            ]),
            F.view(),
          ]}
        />
      }
    >
      <DrillPath root="All businesses" steps={steps} onTo={drill.to} />
      {!rows.length ? (
        <p className="py-10 text-center text-sm text-ink-muted">No business has reported {measureLabel(o.measure).toLowerCase()} for this period yet.</p>
      ) : o.view === "table" ? (
        <DataTable rows={rows.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={[measureLabel(o.measure)]} onPick={atLeaf ? undefined : pick} />
      ) : (
        <Donut parts={rows} onPick={atLeaf ? undefined : (k) => !isOther(k) && pick(k)} />
      )}
      <OpenPage b={bizNow} />
    </ChartCard>
  );
}

// 2 Monthly revenue: stacked, split three ways, month or quarter -------------------

function MonthlyStack({ range }: { range: Range }) {
  const opts = useChartOptions({ measure: "revenue", window: 12, split: "biz" }, { group: "month", customers: [], lines: [] });
  const drill = useDrillPath<string>();
  const o = opts.o;
  const one = shownBiz(o).length === 1 ? shownBiz(o)[0] : null;
  const split = one ? o.split : "biz";
  const cs = opts.picks("customers");
  const ls = opts.picks("lines");

  // The series: the businesses, or one business's customers or lines (only the ticked ones).
  const series =
    split === "customer" && one
      ? keep(one.customers, cs, (c) => c).map((c) => ({ key: c, label: c, color: partColor(one.customers, c) }))
      : split === "line" && one
        ? keep(one.lines, ls, (l) => l).map((l) => ({ key: l, label: l, color: partColor(one.lines, l) }))
        : shownBiz(o).map((b) => ({ key: b.slug, label: b.name, color: b.color }));
  const valueOf = (ms: string[], key: string) =>
    split === "customer" && one
      ? amount(ms, o.measure, { biz: one.slug, customer: key })
      : split === "line" && one
        ? amount(ms, o.measure, { biz: one.slug, line: key })
        : amount(ms, o.measure, { biz: key });
  const bs = buckets(lastNMonths(range.to, o.window), opts.pick("group"));
  const data = bs.map((bk) => {
    const row: Record<string, number | string> = { period: bk.period, label: o.window > 12 && bk.months.length === 1 ? format(parseISO(bk.period), "MMM yy") : bk.label };
    series.forEach((s) => (row[s.key] = valueOf(bk.months, s.key)));
    return row as { period: string; label: string } & Record<string, number>;
  });
  const at = drill.path[0];
  const bucket = at ? bs.find((b) => b.period === at) : null;
  const unitWord = opts.pick("group") === "quarter" ? "quarter" : "month";

  return (
    <ChartCard
      title={`${opts.pick("group") === "quarter" ? "Quarterly" : "Monthly"} ${o.measure === "revenue" ? "revenue" : measureLabel(o.measure).toLowerCase()}`}
      description={
        bucket
          ? `${bucket.long}, split up.`
          : describe(`Last ${o.window} months, stacked. Tap a ${unitWord} to drill into it.`, filterNote(o, [{ label: "customers", values: cs }, { label: "lines", values: ls }]))
      }
      action={
        <FilterMenu
          opts={opts}
          sections={[
            F.measure(),
            F.biz(),
            F.split([
              { value: "biz", label: "Business" },
              { value: "customer", label: one?.customerNoun ?? "Customer", disabled: !one },
              { value: "line", label: one?.lineNoun ?? "Product line", disabled: !one },
            ]),
            ...(one && o.split === "customer" ? [F.picks("customers", `${one.customerNoun}s`, one.customers)] : []),
            ...(one && o.split === "line" ? [F.picks("lines", `${one.lineNoun}s`, one.lines)] : []),
            F.months(),
            F.group(),
            F.view(),
          ]}
        />
      }
    >
      <DrillPath root={`Last ${o.window} months`} steps={bucket ? [bucket.long] : []} onTo={drill.to} />
      {!one && o.split !== "biz" && <p className="mb-2 text-[11px] text-ink-muted">Pick one business in Filters to split by customer or line.</p>}
      {bucket ? (
        o.view === "table" ? (
          <DataTable rows={series.map((s) => ({ key: s.key, label: s.label, values: [valueOf(bucket.months, s.key)] }))} columns={[measureLabel(o.measure)]} />
        ) : (
          <RankBars
            rows={series.map((s) => ({ key: s.key, label: s.label, value: valueOf(bucket.months, s.key) })).sort((a, b) => b.value - a.value)}
            colorOf={(k) => series.find((s) => s.key === k)?.color ?? OTHER_COLOR}
          />
        )
      ) : o.view === "table" ? (
        <DataTable
          rows={data.map((d, i) => ({ key: d.period, label: bs[i].long, values: series.map((s) => Number(d[s.key])) }))}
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

// 3 This year against last: one total or a line per business ---------------------------

function ThisYear({ range }: { range: Range }) {
  const opts = useChartOptions({ measure: "net", window: 12, compare: true }, { lines: "total", group: "month" });
  const drill = useDrillPath<string>();
  const o = opts.o;
  const each = opts.pick("lines") === "each";
  const bs = buckets(lastNMonths(range.to, o.window), opts.pick("group"));
  // A month nobody reported is a gap in the line, not ₱0 (a reported 0 still plots).
  const amountOf = (ms: string[], slug: string) => (reported(slug, o.measure, ms) ? amount(ms, o.measure, { biz: slug }) : null);
  const sumShown = (ms: string[]) => {
    const vals = shownBiz(o).map((b) => amountOf(ms, b.slug)).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, v) => a + v, 0) : null;
  };
  const lastOf = (ms: string[]) => (ms.some((m) => yearAgo(m) < historyStart()) ? null : sumShown(ms.map(yearAgo)));
  const data = bs.map((bk) => {
    const row: Record<string, number | string | null> = { period: bk.period, label: o.window > 12 && bk.months.length === 1 ? format(parseISO(bk.period), "MMM yy") : bk.label };
    if (each) shownBiz(o).forEach((b) => (row[b.slug] = amountOf(bk.months, b.slug)));
    else {
      row.now = sumShown(bk.months);
      row.last = o.compare ? lastOf(bk.months) : null;
    }
    return row as { period: string; label: string } & Record<string, number | null>;
  });
  const series = each
    ? shownBiz(o).map((b) => ({ key: b.slug, label: b.name, color: b.color }))
    : [{ key: "now", label: "This year", color: "#1d5ba4" }, ...(o.compare ? [{ key: "last", label: "A year earlier", color: "#9aa1ad" }] : [])];
  const at = drill.path[0];
  const bucket = at ? bs.find((b) => b.period === at) : null;
  const byBiz = bucket
    ? shownBiz(o)
        .filter((b) => reported(b.slug, o.measure, bucket.months))
        .map((b) => ({ key: b.slug, label: b.name, value: amount(bucket.months, o.measure, { biz: b.slug }), last: amountOf(bucket.months.map(yearAgo), b.slug) }))
    : [];

  return (
    <ChartCard
      title={o.measure === "net" ? "Income this year" : `${measureLabel(o.measure)} this year`}
      description={
        bucket
          ? `${bucket.long}, business by business.`
          : describe(`${measureLabel(o.measure)}${!each && o.compare ? ", against the same months a year earlier" : each ? ", one line per business" : ""}. Tap a point to drill in.`, filterNote(o))
      }
      action={
        <FilterMenu
          opts={opts}
          sections={[
            F.measure(),
            F.biz(),
            F.choice("lines", "Lines", [
              { value: "total", label: "One total" },
              { value: "each", label: "Each business" },
            ]),
            ...(each ? [] : [F.compare()]),
            F.months(),
            F.group(),
            F.view(),
          ]}
        />
      }
    >
      <DrillPath root={`Last ${o.window} months`} steps={bucket ? [bucket.long] : []} onTo={drill.to} />
      {bucket ? (
        o.view === "table" ? (
          <DataTable rows={byBiz.map((r) => ({ key: r.key, label: r.label, values: [r.value, r.last] }))} columns={["This year", "A year earlier"]} />
        ) : (
          <RankBars rows={[...byBiz].sort((a, b) => b.value - a.value)} colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"} />
        )
      ) : o.view === "table" ? (
        <DataTable rows={data.map((d, i) => ({ key: d.period, label: bs[i].long, values: series.map((s) => d[s.key] as number | null) }))} columns={series.map((s) => s.label)} total={false} onPick={drill.down} />
      ) : (
        <Lines data={data} series={series} dashedKeys={["last"]} unit="php" onPick={(m) => drill.down(m)} />
      )}
    </ChartCard>
  );
}

// 4 Ranked: amounts or shares, sorted ----------------------------------------------

function Ranked({ range }: { range: Range }) {
  const { label } = useRange();
  const { opts, drill, pick, steps, bizNow } = useHierarchy({ measure: "net" }, { sort: "desc", as: "amount" });
  const o = opts.o;
  const h = hierarchy(o, monthsIn(range), drill.path);
  const atLeaf = drill.path[drill.path.length - 1]?.customer != null;
  const share = opts.pick("as") === "share";
  const sum = h.rows.reduce((a, r) => a + r.value, 0) || 1;
  const rows = sortRows(h.rows.map((r) => (share ? { ...r, value: (r.value / sum) * 100 } : r)), opts.pick("sort"));
  return (
    <ChartCard
      title={`${measureLabel(o.measure)} by ${h.level.toLowerCase()}`}
      description={describe(label, share && "as a share of the total", filterNote(o))}
      action={
        <FilterMenu
          opts={opts}
          sections={[
            F.measure(),
            F.biz(),
            F.choice("as", "Show as", [
              { value: "amount", label: "Pesos" },
              { value: "share", label: "% of total" },
            ]),
            F.sort(),
            F.view(),
          ]}
        />
      }
    >
      <DrillPath root="All businesses" steps={steps} onTo={drill.to} />
      {!rows.length ? (
        <p className="py-10 text-center text-sm text-ink-muted">No business has reported {measureLabel(o.measure).toLowerCase()} for this period yet.</p>
      ) : o.view === "table" ? (
        <DataTable
          rows={rows.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))}
          columns={[share ? "% of total" : measureLabel(o.measure)]}
          unit={share ? "pct" : "php"}
          onPick={atLeaf ? undefined : pick}
        />
      ) : (
        <RankBars
          rows={rows}
          unit={share ? "pct" : "php"}
          share={!share}
          max={share ? Math.max(...rows.map((r) => r.value), 1) : undefined}
          colorOf={(k) => rows.find((r) => r.key === k)?.color ?? "#1d5ba4"}
          onPick={atLeaf ? undefined : pick}
        />
      )}
      <OpenPage b={bizNow} />
    </ChartCard>
  );
}

// 5 & 6: year by year, drilling into a year's months ------------------------------

function years(span: string) {
  const now = thisMonth();
  const last = Number(now.slice(0, 4));
  const first = span === "3" ? last - 2 : Number(historyStart().slice(0, 4));
  const list = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const monthsOf = (y: number) => monthsIn({ from: `${y}-01-01`, to: y === last ? now : `${y}-12-01` });
  const labelOf = (y: number) => (y === last ? `${y} so far` : String(y));
  return { list, monthsOf, labelOf, last };
}

const YEAR_SECTIONS = (growth: boolean) => [
  F.measure(),
  F.biz(),
  F.split([
    { value: "biz", label: "Each business" },
    { value: "total", label: "One total" },
  ]),
  F.choice("years", "Years", [
    { value: "all", label: `Since ${historyStart().slice(0, 4)}` },
    { value: "3", label: "Last 3" },
  ]),
  ...(growth
    ? [
        F.choice("as", "Show as", [
          { value: "amount", label: "Pesos" },
          { value: "growth", label: "Growth vs year before" },
        ]),
      ]
    : []),
  F.view(),
];

function useYearly(measure: Measure) {
  const opts = useChartOptions({ measure, split: "biz" }, { years: "all", as: "amount" });
  const drill = useDrillPath<number>();
  const o = opts.o;
  const y = years(opts.pick("years"));
  const year = drill.path[0];
  const growth = opts.pick("as") === "growth" && year == null;
  const series =
    o.split === "total" ? [{ key: "total", label: "All shown", color: "#1d5ba4" }] : shownBiz(o).map((b) => ({ key: b.slug, label: b.name, color: b.color }));
  // A business with no figures in a year (before its books start) gets a gap, not a zero.
  const valueOf = (ms: string[], key: string) =>
    key === "total"
      ? shownBiz(o).reduce((a, b) => a + amount(ms, o.measure, { biz: b.slug }), 0)
      : facts(ms, { biz: key }).length
        ? amount(ms, o.measure, { biz: key })
        : null;
  // Growth compares like with like: this year's finished months against the same months last year.
  const growthOf = (yr: number, key: string) => {
    const ms = y.monthsOf(yr).filter((m) => m < thisMonth());
    if (!ms.length || ms.some((m) => yearAgo(m) < historyStart())) return null;
    const before = valueOf(ms.map(yearAgo), key);
    const now = valueOf(ms, key);
    return before && now != null ? ((now - before) / Math.abs(before)) * 100 : null;
  };
  const rows =
    year == null
      ? y.list.map((yr) => {
          const r: Record<string, number | string | null> = { period: `${yr}-01-01`, label: y.labelOf(yr) };
          series.forEach((s) => (r[s.key] = growth ? growthOf(yr, s.key) : valueOf(y.monthsOf(yr), s.key)));
          return r as { period: string; label: string } & Record<string, number | null>;
        })
      : y.monthsOf(year).map((m) => {
          const r: Record<string, number | string> = { period: m, label: format(parseISO(m), "MMM") };
          series.forEach((s) => (r[s.key] = valueOf([m], s.key) ?? 0));
          return r as { period: string; label: string } & Record<string, number>;
        });
  const pick = (p: string) => {
    if (year == null) drill.down(Number(p.slice(0, 4)));
  };
  const note = year == null ? (growth ? "% change on the year before. This year counts its finished months against the same months last year." : `${y.last} is the year so far. Tap a year to see its months.`) : `${year} month by month.`;
  const path = <DrillPath root="All years" steps={year == null ? [] : [String(year)]} onTo={drill.to} />;
  const table = (
    <DataTable
      rows={rows.map((r) => ({ key: r.period, label: year == null ? r.label : format(parseISO(r.period), "MMM yyyy"), values: series.map((s) => r[s.key] as number | null) }))}
      columns={series.map((s) => s.label)}
      unit={growth ? "pct" : "php"}
      total={false}
      onPick={year == null ? pick : undefined}
    />
  );
  return { opts, o, rows, series, pick, note, path, table, growth };
}

function YearlyBars() {
  const y = useYearly("revenue");
  return (
    <ChartCard title={`${measureLabel(y.o.measure)}, year by year`} description={describe(y.note, filterNote(y.o))} action={<FilterMenu opts={y.opts} sections={YEAR_SECTIONS(false)} />}>
      {y.path}
      {y.o.view === "table" ? y.table : <StackedMonths data={y.rows} series={y.series} onPick={y.pick} />}
    </ChartCard>
  );
}

function YearlyLines() {
  const y = useYearly("net");
  return (
    <ChartCard
      title={`${measureLabel(y.o.measure)}, ${y.growth ? "growth" : "year by year"}`}
      description={describe(y.note, filterNote(y.o))}
      action={<FilterMenu opts={y.opts} sections={YEAR_SECTIONS(true)} />}
    >
      {y.path}
      {y.o.view === "table" ? y.table : <Lines data={y.rows} series={y.series} unit={y.growth ? "pct" : "php"} onPick={y.pick} />}
    </ChartCard>
  );
}
