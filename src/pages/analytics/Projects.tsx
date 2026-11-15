import { HEADLINES, PROJECT_STAGES, headlineMonth } from "../../lib/sample";
import { BIZ, ORDINAL, PART_COLORS, facts, funnel, projects, total, type Project } from "../../lib/analytics";
import { compactMoney, money } from "../../lib/format";
import { cn } from "../../lib/utils";
import { StatusBadge } from "../../components/ui";
import { ChartCard, Donut, FilterBar, Funnel, KpiTile, Lines, Progress, StackedMonths, useFilters } from "../../components/charts";
import { AnalyticsPage, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";

export default function Projects() {
  return (
    <AnalyticsPage title="Pipeline & projects" description="Quotes on their way to orders, and NAM Builders' projects on site.">
      <Body />
    </AnalyticsPage>
  );
}

const backlogDef = HEADLINES.find((h) => h.slug === "nam-builders")?.figures.find((x) => x.code === "backlog");
const backlog = (m: string) => (backlogDef ? (headlineMonth("nam-builders", backlogDef, m) ?? 0) : 0);

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  // Manpower doesn't quote; the funnel covers the three that do.
  const filter = { biz: f.biz === "alm-management" ? null : f.biz };
  const stages = funnel(p.months, filter);
  const before = funnel(p.before, filter);
  const winRate = (s: typeof stages) => (s[1].count ? (s[4].count / s[1].count) * 100 : null);
  const twelve = p.trend.slice(-12);
  const list = projects(p.end);
  const selected = list.find((x) => x.name === f.customer) ?? null;
  const quoting = BIZ.filter((b) => b.slug !== "alm-management" && (!filter.biz || b.slug === filter.biz));

  const winTrend = twelve.map((m) => {
    const row: Record<string, number | string> = { period: m, label: monthLabel(m, false) };
    quoting.forEach((b) => (row[b.slug] = winRate(funnel([m], { biz: b.slug })) ?? 0));
    return row as { period: string; label: string } & Record<string, number>;
  });

  const billing = twelve.map((m) => {
    const row: Record<string, number | string> = { period: m, label: monthLabel(m, false) };
    row.billed = total(facts([m], { biz: "nam-builders", customer: selected?.name }), "revenue");
    return row as { period: string; label: string } & Record<string, number>;
  });

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar />
      <Tiles>
        <KpiTile label="Open pipeline" now={stages.slice(1, 4).reduce((a, s) => a + s.value, 0)} before={before.slice(1, 4).reduce((a, s) => a + s.value, 0)} unit="php" spark={p.trend.map((m) => funnel([m], filter).slice(1, 4).reduce((a, s) => a + s.value, 0))} sub={p.vs} />
        <KpiTile label="Quotes won" now={winRate(stages)} before={winRate(before)} unit="pct" spark={p.trend.map((m) => winRate(funnel([m], filter)) ?? 0)} sub="of quotes sent" />
        <KpiTile label="Builders' backlog" now={backlog(p.end)} before={backlog(p.before[p.before.length - 1])} unit="php" spark={p.trend.map(backlog)} sub="contracted, not yet billed" />
        <KpiTile label="Billed by Builders" now={total(facts(p.months, { biz: "nam-builders" }), "revenue")} before={total(facts(p.before, { biz: "nam-builders" }), "revenue")} unit="php" spark={p.trend.map((m) => total(facts([m], { biz: "nam-builders" }), "revenue"))} sub={`${list.length} projects on site`} />
      </Tiles>

      <Row wide="left">
        <ChartCard title="From enquiry to order" description={`${filter.biz ? BIZ.find((b) => b.slug === filter.biz)?.name : "NAM Builders, Trading and Supply"}, ${p.label}.`}>
          <Funnel stages={stages} colors={ORDINAL} />
        </ChartCard>
        <ChartCard title="Projects by stage" description={`NAM Builders, at the end of ${monthLabel(p.end, true)}, by contract value.`}>
          <Donut
            parts={PROJECT_STAGES.map((s, i) => ({ key: s, label: s, value: list.filter((x) => x.stage === s).reduce((a, x) => a + x.contract, 0), color: PART_COLORS[i] }))}
            centerLabel="Contracts"
          />
        </ChartCard>
      </Row>

      <ChartCard title="NAM Builders' projects" description="Tap a project to see its billing month by month.">
        <ProjectTable list={list} active={f.customer} onPick={(name) => f.drill({ b: "nam-builders", c: f.customer === name ? null : name })} />
      </ChartCard>

      <Row>
        <ChartCard title={selected ? `${selected.name}: billed by month` : "Builders: billed by month"} description="Tap a month to drill in.">
          <StackedMonths data={billing} series={[{ key: "billed", label: "Billed", color: BIZ[0].color }]} active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
        <ChartCard title="Quotes won, month by month" description="Of the quotes sent each month, the share that became orders.">
          <Lines data={winTrend} series={quoting.map((b) => ({ key: b.slug, label: b.name, color: b.color }))} unit="pct" active={f.month} onPick={(m) => f.set("mo", m)} />
        </ChartCard>
      </Row>
    </div>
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
