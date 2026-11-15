import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { monthsIn, type Range } from "../lib/board";
import { BIZ, bizBySlug, facts, lastNMonths, total, totalOrNull, yearAgo } from "../lib/analytics";
import { useRange, useWithPeriod } from "./board-bits";
import { ChartCard, Donut, Lines, RankBars, StackedMonths } from "./charts";

/**
 * The four businesses together, on the board. A business on any chart opens
 * its own page (where all its charts are); a month narrows the board to it.
 * Sample figures from src/lib/analytics.ts.
 */
export function GroupCharts({ range }: { range: Range }) {
  const navigate = useNavigate();
  const withPeriod = useWithPeriod();
  const { setRange, label } = useRange();
  const months = monthsIn(range);
  const twelve = lastNMonths(range.to, 12);
  const open = (slug: string) => navigate(withPeriod(`/c/${slug}`));
  const pickMonth = (m: string) => setRange({ from: m, to: m });
  const short = (m: string) => format(parseISO(m), "MMM");

  const byMonth = twelve.map((m) => {
    const row: Record<string, number | string> = { period: m, label: short(m) };
    BIZ.forEach((b) => (row[b.slug] = total(facts([m], { biz: b.slug }), "revenue")));
    return row as { period: string; label: string } & Record<string, number>;
  });
  const yoy = twelve.map((m) => ({ period: m, label: short(m), now: total(facts([m]), "income"), last: totalOrNull(facts([yearAgo(m)]), "income") }));

  return (
    <section aria-labelledby="group-charts" className="space-y-4 sm:space-y-5">
      <div>
        <h2 id="group-charts" className="font-display text-lg font-medium text-ink">
          The group in charts
        </h2>
        <p className="text-xs text-ink-muted">Sample figures. Tap a business to open its page with all its charts; tap a month to look at just that month.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1fr_1.5fr]">
        <ChartCard title="Revenue by business" description={label}>
          <Donut
            parts={BIZ.map((b) => ({ key: b.slug, label: b.name, value: total(facts(months, { biz: b.slug }), "revenue"), color: b.color }))}
            onPick={open}
          />
        </ChartCard>
        <ChartCard title="Revenue month by month" description="All four businesses, stacked.">
          <StackedMonths data={byMonth} series={BIZ.map((b) => ({ key: b.slug, label: b.name, color: b.color }))} onPick={pickMonth} />
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1.5fr_1fr]">
        <ChartCard title="Income, this year against last" description="All four businesses together.">
          <Lines
            data={yoy}
            series={[
              { key: "now", label: "Last 12 months", color: "#1d5ba4" },
              { key: "last", label: "A year earlier", color: "#9aa1ad" },
            ]}
            dashedKeys={["last"]}
            unit="php"
            onPick={pickMonth}
          />
        </ChartCard>
        <ChartCard title="Income by business" description={label}>
          <RankBars
            rows={BIZ.map((b) => ({ key: b.slug, label: b.name, value: total(facts(months, { biz: b.slug }), "income") })).sort((a, b) => b.value - a.value)}
            colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"}
            onPick={open}
          />
        </ChartCard>
      </div>
    </section>
  );
}
