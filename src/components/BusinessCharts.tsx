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
  topN,
  total,
  totalOrNull,
  yearAgo,
  type Biz,
  type Filter,
  type Project,
} from "../lib/analytics";
import { PROJECT_STAGES, ROLES } from "../lib/sample";
import { compactMoney, money } from "../lib/format";
import { cn } from "../lib/utils";
import { useRange } from "./board-bits";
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
import { DataTable, FilterMenu, useChartOptions } from "./chart-filters";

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
  const b = bizBySlug(slug);
  if (!b) return null;
  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-xl font-medium text-ink">The numbers behind it</h2>
        <p className="mt-1 mb-3 text-sm text-ink-muted">
          Sample figures. Tap any slice, bar, month or cell to drill in; every chart below follows.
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
// Each chart below has its own Filters (chart-filters.tsx); the page's drill
// chips above narrow all of them at once.

const MONTHLY: ("window" | "view")[] = ["window", "view"];
const monthRows = (months: string[], cols: ((m: string) => number | null)[]) =>
  months.map((m) => ({ key: m, label: format(parseISO(m), "MMM yyyy"), values: cols.map((c) => c(m)) }));

function SalesSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const filter: Filter = { biz: b.slug, customer: f.customer, line: f.line };
  const noun = b.customerNoun.toLowerCase();

  const yoyOpts = useChartOptions({ measure: "revenue", window: 12, compare: true });
  const yo = yoyOpts.o;
  const yoy = lastNMonths(p.to, yo.window).map((m) => ({
    period: m,
    label: label(m),
    value: total(facts([m], filter), yo.measure),
    last: yo.compare ? totalOrNull(facts([yearAgo(m)], filter), yo.measure) : null,
  }));

  const lineOpts = useChartOptions({ measure: "revenue" });
  const lines = sumBy(facts(p.months, { biz: b.slug, customer: f.customer }), "line", lineOpts.o.measure).map((r) => ({
    key: r.label,
    label: r.label,
    value: r.value,
    color: isOther(r.label) ? OTHER_COLOR : (PART_COLORS[b.lines.indexOf(r.label)] ?? OTHER_COLOR),
  }));

  const custOpts = useChartOptions({ measure: "revenue" });
  const customers = sumBy(facts(p.months, { biz: b.slug, line: f.line }), "customer", custOpts.o.measure);

  const treeOpts = useChartOptions({ measure: "revenue" });
  const tree = sumBy(facts(p.months, { biz: b.slug, line: f.line }), "customer", treeOpts.o.measure);

  const heatOpts = useChartOptions({ measure: "revenue", window: 12 });
  const heatMonths = lastNMonths(p.to, heatOpts.o.window);
  const heatRows = b.customers.map((c) => ({ key: c, label: c, values: heatMonths.map((m) => total(facts([m], { biz: b.slug, customer: c, line: f.line }), heatOpts.o.measure)) }));

  return (
    <Section title="Gross sales">
      <Row wide="left">
        <ChartCard
          title={yo.compare ? "Against a year earlier" : `${measureLabel(yo.measure)}, month by month`}
          description={`${measureLabel(yo.measure)}, last ${yo.window} months${yo.compare ? "; the dashed line is the same months a year before" : ""}. Tap a month to drill in.`}
          action={<FilterMenu opts={yoyOpts} show={["measure", "window", "compare", "view"]} />}
        >
          {yo.view === "table" ? (
            <DataTable
              rows={yoy.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: yo.compare ? [d.value, d.last] : [d.value] }))}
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
          description={`${p.label}. Tap a slice to drill in.`}
          action={<FilterMenu opts={lineOpts} show={["measure", "view"]} />}
        >
          {lineOpts.o.view === "table" ? (
            <DataTable rows={lines.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={[measureLabel(lineOpts.o.measure)]} onPick={(k) => f.set("l", k)} />
          ) : (
            <Donut parts={lines} active={f.line} onPick={(k) => f.set("l", k)} />
          )}
        </ChartCard>
      </Row>
      <Row wide="right">
        <ChartCard
          title={`Top ${noun}s`}
          description={`${measureLabel(custOpts.o.measure)}, ${p.label}. Tap one to drill in.`}
          action={<FilterMenu opts={custOpts} show={["measure", "view"]} />}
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
          action={<FilterMenu opts={treeOpts} show={["measure", "view"]} />}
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
        description={`${measureLabel(heatOpts.o.measure)}. Darker is more. Tap a cell for that row and month.`}
        action={<FilterMenu opts={heatOpts} show={["measure", "window", "view"]} />}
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
  const filter: Filter = { biz: b.slug, customer: f.customer, line: f.line };
  const rev = total(facts(p.months, filter), "revenue");
  const costs = costSplit(p.months, filter);
  const fallOpts = useChartOptions();
  const costOpts = useChartOptions();
  const trendOpts = useChartOptions({ window: 12, compare: true });
  const to = trendOpts.o;
  const trend = lastNMonths(p.to, to.window).map((m) => ({ period: m, label: label(m), now: margin(facts([m], filter)), last: to.compare ? margin(facts([yearAgo(m)], filter)) : null }));
  const lineOpts = useChartOptions();
  const byLine = marginBy(facts(p.months, { biz: b.slug, customer: f.customer }), "line").filter((r) => !isOther(r.label));

  return (
    <Section title="Profit">
      <Row wide="left">
        <ChartCard title="From gross sales to gross income" description={`${p.label}. Each orange step is a cost taken off.`} action={<FilterMenu opts={fallOpts} show={["view"]} />}>
          {fallOpts.o.view === "table" ? (
            <DataTable
              rows={[
                { key: "s", label: "Gross sales", values: [rev] },
                ...costs.map((c) => ({ key: c.label, label: `less ${c.label.toLowerCase()}`, values: [-c.value] })),
                { key: "g", label: "Gross income", values: [rev - costs.reduce((a, c) => a + c.value, 0)] },
              ]}
              columns={["Amount"]}
              total={false}
            />
          ) : (
            <Waterfall start={{ label: "Gross sales", value: rev }} steps={costs} endLabel="Gross income" />
          )}
        </ChartCard>
        <ChartCard title="Where the cost goes" description={p.label} action={<FilterMenu opts={costOpts} show={["view"]} />}>
          {costOpts.o.view === "table" ? (
            <DataTable rows={costs.map((c) => ({ key: c.label, label: c.label, values: [c.value] }))} columns={["Cost"]} />
          ) : (
            <Donut parts={costs.map((c, i) => ({ key: c.label, label: c.label, value: c.value, color: PART_COLORS[i] ?? OTHER_COLOR }))} centerLabel="Costs" />
          )}
        </ChartCard>
      </Row>
      <Row wide="left">
        <ChartCard
          title={to.compare ? "Gross margin, this year against last" : "Gross margin, month by month"}
          description="Gross income as a share of gross sales. Tap a month to drill in."
          action={<FilterMenu opts={trendOpts} show={["window", "compare", "view"]} />}
        >
          {to.view === "table" ? (
            <DataTable
              rows={trend.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: to.compare ? [d.now, d.last] : [d.now] }))}
              columns={to.compare ? ["This year", "A year earlier"] : ["Gross margin"]}
              unit="pct"
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <Lines
              data={trend}
              series={[
                { key: "now", label: `Last ${to.window} months`, color: b.color },
                ...(to.compare ? [{ key: "last", label: "A year earlier", color: "#9aa1ad" }] : []),
              ]}
              dashedKeys={["last"]}
              unit="pct"
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
        <ChartCard title={`Margin by ${b.lineNoun.toLowerCase()}`} description={`${p.label}. Tap one to drill in.`} action={<FilterMenu opts={lineOpts} show={["view"]} />}>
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
  const filter: Filter = { biz: b.slug, customer: f.customer };
  const flowOpts = useChartOptions({ window: 12 });
  const flow = lastNMonths(p.to, flowOpts.o.window).map((m) => {
    const c = collections([m], filter);
    return { period: m, label: label(m), collected: c.collected, late: Math.max(0, c.due - c.collected) };
  });
  const ageOpts = useChartOptions();
  const age = aging(p.end, filter)[0];
  const owedOpts = useChartOptions();
  const owed = topN(owedByCustomer(p.end, { biz: b.slug }), 6);
  const slowOpts = useChartOptions();
  const slowest = collectionsByCustomer(p.months, { biz: b.slug })
    .filter((r) => !isOther(r.label))
    .map((r) => ({ key: r.label, label: r.label, value: r.rate }))
    .sort((x, y) => x.value - y.value)
    .slice(0, 6);

  return (
    <Section title="Cash & collections">
      <Row wide="left">
        <ChartCard title="What fell due, and what came in" description="Each bar is what fell due that month. Tap a month to drill in." action={<FilterMenu opts={flowOpts} show={MONTHLY} />}>
          {flowOpts.o.view === "table" ? (
            <DataTable
              rows={flow.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.collected, d.late] }))}
              columns={["On time", "Late or owed"]}
              total={false}
              onPick={(m) => f.set("mo", m)}
            />
          ) : (
            <StackedMonths
              data={flow}
              series={[
                { key: "collected", label: "Came in on time", color: b.color },
                { key: "late", label: "Late or still owed", color: OTHER_COLOR },
              ]}
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
        <ChartCard
          title="Still owed, by how late"
          description={`${compactMoney(age?.owed ?? 0)} at the end of ${format(parseISO(p.end), "MMMM")}. Darker is later.`}
          action={<FilterMenu opts={ageOpts} show={["view"]} />}
        >
          {ageOpts.o.view === "table" ? (
            <DataTable rows={(age?.parts ?? []).map((x) => ({ key: x.label, label: x.label, values: [x.value] }))} columns={["Owed"]} />
          ) : (
            <ul className="space-y-2.5">
              {age?.parts.map((x, i) => (
                <li key={x.label} title={money(x.value)}>
                  <span className="mb-1 flex justify-between gap-3 text-[13px]">
                    <span className="flex items-center gap-2 text-ink-soft">
                      <span className="size-2.5 rounded-[3px]" style={{ background: ORDINAL[i] }} aria-hidden />
                      {x.label}
                    </span>
                    <span className="text-ink tabular-nums">
                      {compactMoney(x.value)} <span className="ml-1 text-xs text-ink-muted">{Math.round((x.value / age.owed) * 100)}%</span>
                    </span>
                  </span>
                  <span className="block h-2 rounded-full bg-mist-100">
                    <span className="block h-2 rounded-full" style={{ width: `${(x.value / age.parts[0].value) * 100}%`, background: ORDINAL[i] }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </Row>
      <Row>
        <ChartCard title="Who owes the most" description="At the end of the period. Tap one to drill in." action={<FilterMenu opts={owedOpts} show={["view"]} />}>
          {owedOpts.o.view === "table" ? (
            <DataTable rows={owed.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={["Owed"]} onPick={(k) => f.set("c", isOther(k) ? null : k)} />
          ) : (
            <RankBars rows={owed} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
          )}
        </ChartCard>
        <ChartCard title="Slowest to pay" description={`Share paid on time, ${p.label}. The mark is the 95% target.`} action={<FilterMenu opts={slowOpts} show={["view"]} />}>
          {slowOpts.o.view === "table" ? (
            <DataTable rows={slowest.map((r) => ({ key: r.key, label: r.label, values: [r.value] }))} columns={["Paid on time"]} unit="pct" onPick={(k) => f.set("c", k)} />
          ) : (
            <RankBars rows={slowest} unit="pct" share={false} max={100} target={95} color={OTHER_COLOR} active={f.customer} onPick={(k) => f.set("c", k)} />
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
  const funOpts = useChartOptions();
  const stages = funnel(p.months, { biz: b.slug });
  const trendOpts = useChartOptions({ window: 12 });
  const trend = lastNMonths(p.to, trendOpts.o.window).map((m) => ({ period: m, label: label(m), rate: winRate(funnel([m], { biz: b.slug })) }));
  return (
    <Section title={b.slug === "nam-builders" ? "Tenders" : "Pipeline"}>
      <Row wide="left">
        <ChartCard title="From enquiry to order" description={p.label} action={<FilterMenu opts={funOpts} show={["view"]} />}>
          {funOpts.o.view === "table" ? (
            <DataTable rows={stages.map((s) => ({ key: s.label, label: `${s.label} (${s.count})`, values: [s.value] }))} columns={["Value"]} total={false} />
          ) : (
            <Funnel stages={stages} colors={ORDINAL} />
          )}
        </ChartCard>
        <ChartCard title="Quotes won, month by month" description="Of the quotes sent each month, the share that became orders." action={<FilterMenu opts={trendOpts} show={MONTHLY} />}>
          {trendOpts.o.view === "table" ? (
            <DataTable rows={monthRows(trend.map((t) => t.period), [(m) => trend.find((t) => t.period === m)?.rate ?? null])} columns={["Quotes won"]} unit="pct" total={false} onPick={(m) => f.set("mo", m)} />
          ) : (
            <Lines data={trend} series={[{ key: "rate", label: "Quotes won", color: b.color }]} unit="pct" active={f.month} onPick={(m) => f.set("mo", m)} />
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
  const billOpts = useChartOptions({ window: 12 });
  const billing = lastNMonths(p.to, billOpts.o.window).map((m) => ({ period: m, label: label(m), billed: total(facts([m], { biz: b.slug, customer: selected?.name }), "revenue") }));
  const stageOpts = useChartOptions();
  const stages = PROJECT_STAGES.map((s, i) => ({ key: s, label: s, value: list.filter((x) => x.stage === s).reduce((a, x) => a + x.contract, 0), color: PART_COLORS[i] }));
  return (
    <Section title="Projects">
      <ChartCard title="On site now" description="Tap a project to see its billing month by month.">
        <ProjectTable list={list} active={f.customer} onPick={(name) => f.set("c", name)} />
      </ChartCard>
      <Row wide="left">
        <ChartCard title={selected ? `${selected.name}: billed by month` : "Billed by month"} description="Tap a month to drill in." action={<FilterMenu opts={billOpts} show={MONTHLY} />}>
          {billOpts.o.view === "table" ? (
            <DataTable rows={billing.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.billed] }))} columns={["Billed"]} onPick={(m) => f.set("mo", m)} />
          ) : (
            <StackedMonths data={billing} series={[{ key: "billed", label: "Billed", color: b.color }]} active={f.month} onPick={(m) => f.set("mo", m)} />
          )}
        </ChartCard>
        <ChartCard title="Projects by stage" description={`By contract value, end of ${format(parseISO(p.end), "MMMM")}.`} action={<FilterMenu opts={stageOpts} show={["view"]} />}>
          {stageOpts.o.view === "table" ? (
            <DataTable rows={stages.map((s) => ({ key: s.key, label: s.label, values: [s.value] }))} columns={["Contracts"]} />
          ) : (
            <Donut parts={stages} centerLabel="Contracts" />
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
  const roles = f.line && ROLES.includes(f.line) ? [f.line] : ROLES;
  const roleOpts = useChartOptions({ window: 12 });
  const byRole = lastNMonths(p.to, roleOpts.o.window).map((m) => {
    const row: Record<string, number | string> = { period: m, label: label(m) };
    headcount(m).byRole.filter((r) => roles.includes(r.label)).forEach((r) => (row[r.label] = r.value));
    return row as { period: string; label: string } & Record<string, number>;
  });
  const mixOpts = useChartOptions();
  const siteOpts = useChartOptions();
  const sites = [...now.bySite.filter((s) => !isOther(s.label)).sort((x, y) => y.value - x.value), ...now.bySite.filter((s) => isOther(s.label))];
  const attOpts = useChartOptions({ window: 12 });
  const att = lastNMonths(p.to, attOpts.o.window).map((m) => ({ period: m, label: label(m), rate: attendance(m) }));

  return (
    <Section title="People">
      <Row wide="left">
        <ChartCard title="Deployed, by role" description="Month-end headcount. Tap a month to drill in." action={<FilterMenu opts={roleOpts} show={MONTHLY} />}>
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
        <ChartCard title="Roles" description={`End of ${format(parseISO(p.end), "MMMM")}. Tap one to drill in.`} action={<FilterMenu opts={mixOpts} show={["view"]} />}>
          {mixOpts.o.view === "table" ? (
            <DataTable rows={now.byRole.map((r) => ({ key: r.label, label: r.label, values: [r.value] }))} columns={["People"]} unit="count" onPick={(k) => f.set("l", k)} />
          ) : (
            <Donut parts={now.byRole.map((r) => ({ key: r.label, label: r.label, value: r.value, color: roleColor(r.label) }))} unit="count" centerLabel="People" active={f.line} onPick={(k) => f.set("l", k)} />
          )}
        </ChartCard>
      </Row>
      <Row>
        <ChartCard title="By client site" description={`End of ${format(parseISO(p.end), "MMMM")}.`} action={<FilterMenu opts={siteOpts} show={["view"]} />}>
          {siteOpts.o.view === "table" ? (
            <DataTable rows={sites.map((s) => ({ key: s.label, label: s.label, values: [s.value] }))} columns={["People"]} unit="count" />
          ) : (
            <RankBars rows={sites} unit="count" share={false} color={PART_COLORS[3]} />
          )}
        </ChartCard>
        <ChartCard title="Attendance, month by month" description="Days worked against days scheduled. Tap a month to drill in." action={<FilterMenu opts={attOpts} show={MONTHLY} />}>
          {attOpts.o.view === "table" ? (
            <DataTable rows={att.map((d) => ({ key: d.period, label: format(parseISO(d.period), "MMM yyyy"), values: [d.rate] }))} columns={["Attendance"]} unit="pct" total={false} onPick={(m) => f.set("mo", m)} />
          ) : (
            <Lines
              data={att}
              series={[{ key: "rate", label: "Attendance", color: PART_COLORS[3] }]}
              unit="pct"
              reference={{ value: 95, label: "Target 95%" }}
              active={f.month}
              onPick={(m) => f.set("mo", m)}
            />
          )}
        </ChartCard>
      </Row>
    </Section>
  );
}
