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

function SalesSection({ b }: { b: Biz }) {
  const f = useFilters();
  const p = usePeriod();
  const filter: Filter = { biz: b.slug, customer: f.customer, line: f.line };
  const yoy = p.twelve.map((m) => ({
    period: m,
    label: label(m),
    value: total(facts([m], filter), "revenue"),
    last: totalOrNull(facts([yearAgo(m)], filter), "revenue"),
  }));
  const lines = sumBy(facts(p.months, { biz: b.slug, customer: f.customer }), "line", "revenue").map((r) => ({
    key: r.label,
    label: r.label,
    value: r.value,
    color: isOther(r.label) ? OTHER_COLOR : (PART_COLORS[b.lines.indexOf(r.label)] ?? OTHER_COLOR),
  }));
  const customers = sumBy(facts(p.months, { biz: b.slug, line: f.line }), "customer", "revenue");
  const noun = b.customerNoun.toLowerCase();

  return (
    <Section title={b.slug === "alm-management" || b.slug === "nam-builders" ? "Revenue" : "Sales"}>
      <Row wide="left">
        <ChartCard title="Against a year earlier" description="Bars are the last twelve months, the dashed line the same months a year before. Tap a month to drill in.">
          <ThisYearVsLast data={yoy} unit="php" name="Revenue" onPick={(m) => f.set("mo", m)} height={260} />
        </ChartCard>
        <ChartCard title={`By ${b.lineNoun.toLowerCase()}`} description={`${p.label}. Tap a slice to drill in.`}>
          <Donut parts={lines} active={f.line} onPick={(k) => f.set("l", k)} />
        </ChartCard>
      </Row>
      <Row wide="right">
        <ChartCard title={`Top ${noun}s`} description={`${p.label}. Tap one to drill in.`}>
          <RankBars rows={customers} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
        </ChartCard>
        <ChartCard title={`Where it comes from`} description={`Every ${noun}, sized by what they bought. Tap a tile to drill in.`}>
          <CustomerTreemap
            tiles={customers.map((r) => ({ name: r.label, size: r.value, biz: b.slug, color: isOther(r.label) ? OTHER_COLOR : b.color }))}
            onPick={(t) => f.set("c", isOther(t.name) ? null : t.name)}
            height={300}
          />
        </ChartCard>
      </Row>
      <ChartCard title={`${b.customerNoun}s month by month`} description="Darker is more. Tap a cell for that row and month.">
        <Heatmap
          rows={b.customers.map((c) => ({ key: c, label: c, values: p.twelve.map((m) => total(facts([m], { biz: b.slug, customer: c, line: f.line }), "revenue")) }))}
          months={p.twelve}
          activeRow={f.customer}
          activeMonth={f.month}
          onPick={(row, m) => f.drill({ c: isOther(row) ? null : row, mo: m })}
        />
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
  const trend = p.twelve.map((m) => ({ period: m, label: label(m), now: margin(facts([m], filter)), last: margin(facts([yearAgo(m)], filter)) }));
  const byLine = marginBy(facts(p.months, { biz: b.slug, customer: f.customer }), "line").filter((r) => !isOther(r.label));

  return (
    <Section title="Profit">
      <Row wide="left">
        <ChartCard title="From revenue to income" description={`${p.label}. Each orange step is a cost taken off.`}>
          <Waterfall start={{ label: "Revenue", value: rev }} steps={costs} endLabel="Income" />
        </ChartCard>
        <ChartCard title="Where the cost goes" description={p.label}>
          <Donut parts={costs.map((c, i) => ({ key: c.label, label: c.label, value: c.value, color: PART_COLORS[i] ?? OTHER_COLOR }))} centerLabel="Costs" />
        </ChartCard>
      </Row>
      <Row wide="left">
        <ChartCard title="Gross margin, this year against last" description="Income as a share of revenue. Tap a month to drill in.">
          <Lines
            data={trend}
            series={[
              { key: "now", label: "Last 12 months", color: b.color },
              { key: "last", label: "A year earlier", color: "#9aa1ad" },
            ]}
            dashedKeys={["last"]}
            unit="pct"
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
        <ChartCard title={`Margin by ${b.lineNoun.toLowerCase()}`} description={`${p.label}. Tap one to drill in.`}>
          <RankBars
            rows={byLine}
            unit="pct"
            share={false}
            max={Math.max(...byLine.map((r) => r.value), 1) * 1.1}
            colorOf={(k) => PART_COLORS[b.lines.indexOf(k)] ?? b.color}
            active={f.line}
            onPick={(k) => f.set("l", k)}
          />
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
  const flow = p.twelve.map((m) => {
    const c = collections([m], filter);
    return { period: m, label: label(m), collected: c.collected, late: Math.max(0, c.due - c.collected) };
  });
  const age = aging(p.end, filter)[0];
  const slowest = collectionsByCustomer(p.months, { biz: b.slug })
    .filter((r) => !isOther(r.label))
    .map((r) => ({ key: r.label, label: r.label, value: r.rate }))
    .sort((x, y) => x.value - y.value)
    .slice(0, 6);

  return (
    <Section title="Cash & collections">
      <Row wide="left">
        <ChartCard title="What fell due, and what came in" description="Each bar is what fell due that month. Tap a month to drill in.">
          <StackedMonths
            data={flow}
            series={[
              { key: "collected", label: "Came in on time", color: b.color },
              { key: "late", label: "Late or still owed", color: OTHER_COLOR },
            ]}
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
        <ChartCard title="Still owed, by how late" description={`${compactMoney(age?.owed ?? 0)} at the end of ${format(parseISO(p.end), "MMMM")}. Darker is later.`}>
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
        </ChartCard>
      </Row>
      <Row>
        <ChartCard title="Who owes the most" description="At the end of the period. Tap one to drill in.">
          <RankBars rows={topN(owedByCustomer(p.end, { biz: b.slug }), 6)} active={f.customer} onPick={(k) => f.set("c", k)} color={b.color} />
        </ChartCard>
        <ChartCard title="Slowest to pay" description={`Share paid on time, ${p.label}. The mark is the 95% target.`}>
          <RankBars rows={slowest} unit="pct" share={false} max={100} target={95} color={OTHER_COLOR} active={f.customer} onPick={(k) => f.set("c", k)} />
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
  const trend = p.twelve.map((m) => ({ period: m, label: label(m), rate: winRate(funnel([m], { biz: b.slug })) }));
  return (
    <Section title={b.slug === "nam-builders" ? "Tenders" : "Pipeline"}>
      <Row wide="left">
        <ChartCard title="From enquiry to order" description={p.label}>
          <Funnel stages={funnel(p.months, { biz: b.slug })} colors={ORDINAL} />
        </ChartCard>
        <ChartCard title="Quotes won, month by month" description="Of the quotes sent each month, the share that became orders.">
          <Lines data={trend} series={[{ key: "rate", label: "Quotes won", color: b.color }]} unit="pct" active={f.month} onPick={(m) => f.set("mo", m)} />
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
  const billing = p.twelve.map((m) => ({ period: m, label: label(m), billed: total(facts([m], { biz: b.slug, customer: selected?.name }), "revenue") }));
  return (
    <Section title="Projects">
      <ChartCard title="On site now" description="Tap a project to see its billing month by month.">
        <ProjectTable list={list} active={f.customer} onPick={(name) => f.set("c", name)} />
      </ChartCard>
      <Row wide="left">
        <ChartCard title={selected ? `${selected.name}: billed by month` : "Billed by month"} description="Tap a month to drill in.">
          <StackedMonths data={billing} series={[{ key: "billed", label: "Billed", color: b.color }]} active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
        <ChartCard title="Projects by stage" description={`By contract value, end of ${format(parseISO(p.end), "MMMM")}.`}>
          <Donut
            parts={PROJECT_STAGES.map((s, i) => ({ key: s, label: s, value: list.filter((x) => x.stage === s).reduce((a, x) => a + x.contract, 0), color: PART_COLORS[i] }))}
            centerLabel="Contracts"
          />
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
  const byRole = p.twelve.map((m) => {
    const row: Record<string, number | string> = { period: m, label: label(m) };
    headcount(m).byRole.filter((r) => roles.includes(r.label)).forEach((r) => (row[r.label] = r.value));
    return row as { period: string; label: string } & Record<string, number>;
  });
  const sites = [...now.bySite.filter((s) => !isOther(s.label)).sort((x, y) => y.value - x.value), ...now.bySite.filter((s) => isOther(s.label))];

  return (
    <Section title="People">
      <Row wide="left">
        <ChartCard title="Deployed, by role" description="Month-end headcount. Tap a month to drill in.">
          <StackedMonths data={byRole} series={roles.map((r) => ({ key: r, label: r, color: roleColor(r) }))} unit="count" active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
        <ChartCard title="Roles" description={`End of ${format(parseISO(p.end), "MMMM")}. Tap one to drill in.`}>
          <Donut parts={now.byRole.map((r) => ({ key: r.label, label: r.label, value: r.value, color: roleColor(r.label) }))} unit="count" centerLabel="People" active={f.line} onPick={(k) => f.set("l", k)} />
        </ChartCard>
      </Row>
      <Row>
        <ChartCard title="By client site" description={`End of ${format(parseISO(p.end), "MMMM")}.`}>
          <RankBars rows={sites} unit="count" share={false} color={PART_COLORS[3]} />
        </ChartCard>
        <ChartCard title="Attendance, month by month" description="Days worked against days scheduled. Tap a month to drill in.">
          <Lines
            data={p.twelve.map((m) => ({ period: m, label: label(m), rate: attendance(m) }))}
            series={[{ key: "rate", label: "Attendance", color: PART_COLORS[3] }]}
            unit="pct"
            reference={{ value: 95, label: "Target 95%" }}
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
      </Row>
    </Section>
  );
}

