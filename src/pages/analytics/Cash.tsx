import { BIZ, ORDINAL, aging, bizBySlug, collections, collectionsByCustomer, facts, owedByCustomer, topN, total, type Filter } from "../../lib/analytics";
import { compactMoney, money } from "../../lib/format";
import { cn } from "../../lib/utils";
import { ChartCard, FilterBar, KpiTile, Legend, Lines, RankBars, StackedMonths, useFilters } from "../../components/charts";
import { AnalyticsPage, Hint, Row, Tiles, monthLabel, useAnalyticsPeriod } from "./shared";
import { lastNMonths } from "../../lib/analytics";

export default function Cash() {
  return (
    <AnalyticsPage title="Cash & collections" description="What fell due, what came in on time, and who still owes.">
      <Body />
    </AnalyticsPage>
  );
}

/** Days it takes to collect: what is owed against the last three months' billing. */
function daysToCollect(month: string, f: Filter) {
  const owed = aging(month, f).reduce((a, x) => a + x.owed, 0);
  const billed = total(facts(lastNMonths(month, 3), f), "revenue");
  return billed ? (owed / billed) * 90 : null;
}

function Body() {
  const f = useFilters();
  const p = useAnalyticsPeriod();
  const b = bizBySlug(f.biz);
  const filter: Filter = { biz: f.biz, customer: f.customer };
  const col = collections(p.months, filter);
  const colBefore = collections(p.before, filter);
  const ages = aging(p.end, filter);
  const owed = ages.reduce((a, x) => a + x.owed, 0);
  const prevEnd = p.before[p.before.length - 1];
  const owedBefore = aging(prevEnd, filter).reduce((a, x) => a + x.owed, 0);
  const twelve = p.trend.slice(-12);

  const flow = twelve.map((m) => {
    const c = collections([m], filter);
    return { period: m, label: monthLabel(m, false), collected: c.collected, late: Math.max(0, c.due - c.collected) };
  });

  const rateTrend = twelve.map((m) => {
    const row: Record<string, number | string> = { period: m, label: monthLabel(m, false) };
    (b ? [b] : BIZ).forEach((x) => (row[x.slug] = collections([m], { ...filter, biz: x.slug }).rate));
    return row as { period: string; label: string } & Record<string, number>;
  });

  const byCustomer = collectionsByCustomer(p.months, { biz: f.biz })
    .map((r) => ({ key: r.label, label: r.label, value: r.rate }))
    .sort((a, c) => a.value - c.value)
    .slice(0, 7);

  return (
    <div className="space-y-4 sm:space-y-5">
      <FilterBar />
      <Tiles>
        <KpiTile label="Collected" now={col.collected} before={colBefore.collected} unit="php" spark={p.trend.map((m) => collections([m], filter).collected)} sub={p.vs} />
        <KpiTile label="Came in on time" now={col.rate} before={colBefore.rate} unit="pct" spark={p.trend.map((m) => collections([m], filter).rate)} sub={`of ${compactMoney(col.due)} that fell due`} />
        <KpiTile label="Still owed" now={owed} before={owedBefore} unit="php" lowerIsBetter spark={p.trend.map((m) => aging(m, filter).reduce((a, x) => a + x.owed, 0))} sub="at the end of the period" />
        <KpiTile
          label="Days to collect"
          now={daysToCollect(p.end, filter)}
          before={daysToCollect(prevEnd, filter)}
          unit="count"
          lowerIsBetter
          spark={p.trend.map((m) => daysToCollect(m, filter) ?? 0)}
          sub="on average"
        />
      </Tiles>

      <Row wide="left">
        <ChartCard title="What fell due, and what came in" description="Each bar is what fell due that month. Tap a month to drill in.">
          <StackedMonths
            data={flow}
            series={[
              { key: "collected", label: "Came in on time", color: "#1d5ba4" },
              { key: "late", label: "Late or still owed", color: "#eb6834" },
            ]}
            active={f.month}
            onPick={(m) => f.set("mo", m)}
          />
        </ChartCard>
        <ChartCard title="On time, by business" description={`${p.label}. The mark is the 95% target. Tap one to drill in.`}>
          <RankBars
            rows={BIZ.map((x) => ({ key: x.slug, label: x.name, value: collections(p.months, { ...filter, biz: x.slug }).rate })).sort((a, c) => c.value - a.value)}
            unit="pct"
            share={false}
            max={100}
            target={95}
            colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"}
            active={f.biz}
            onPick={(k) => f.set("b", k)}
          />
        </ChartCard>
      </Row>

      <ChartCard title="Still owed, by how late" description={`At the end of ${p.label.replace(/^.*– /, "")}. Darker is later.`}>
        <Legend items={ages[0]?.parts.map((x, i) => ({ label: x.label, color: ORDINAL[i] })) ?? []} />
        <ul className="mt-3 space-y-4">
          {ages.map(({ biz, parts, owed: o }) => (
            <li key={biz.slug}>
              <button
                type="button"
                onClick={() => f.set("b", biz.slug)}
                className={cn("block w-full cursor-pointer text-left", f.biz && f.biz !== biz.slug && "opacity-45")}
              >
                <span className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="flex items-center gap-2 text-ink-soft">
                    <span className="size-2.5 rounded-full" style={{ background: biz.color }} aria-hidden />
                    {biz.name}
                  </span>
                  <span className="text-ink tabular-nums">{compactMoney(o)}</span>
                </span>
                <span className="flex h-7 w-full gap-0.5 overflow-hidden rounded-lg">
                  {parts.map((x, i) => (
                    <span
                      key={x.label}
                      className="flex items-center justify-center text-[10.5px] font-medium text-white tabular-nums"
                      style={{ width: `${(x.value / o) * 100}%`, background: ORDINAL[i] }}
                      title={`${x.label}: ${money(x.value)}`}
                    >
                      {x.value / o > 0.09 ? `${Math.round((x.value / o) * 100)}%` : ""}
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ChartCard>

      <Row>
        <ChartCard title={`Who owes the most`} description={`${b?.name ?? "Across the group"}, at the end of the period. Tap one to drill in.`}>
          <RankBars rows={topN(owedByCustomer(p.end, { biz: f.biz }), 7)} active={f.customer} onPick={(k) => f.set("c", k)} />
        </ChartCard>
        <ChartCard title="Slowest to pay" description={`Share paid on time, ${p.label}. Lowest first.`}>
          <RankBars rows={byCustomer} unit="pct" share={false} max={100} target={95} color="#eb6834" active={f.customer} onPick={(k) => f.set("c", k)} />
          <Hint>The mark on each bar is the 95% target.</Hint>
        </ChartCard>
      </Row>

      <ChartCard title="On time, month by month" description="Tap a month to drill in.">
        <Lines
          data={rateTrend}
          series={(b ? [b] : BIZ).map((x) => ({ key: x.slug, label: x.name, color: x.color }))}
          unit="pct"
          reference={{ value: 95, label: "Target 95%" }}
          active={f.month}
          onPick={(m) => f.set("mo", m)}
        />
      </ChartCard>
    </div>
  );
}
