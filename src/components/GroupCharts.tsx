import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { monthsIn, thisMonth, type Range } from "../lib/board";
import { BIZ, bizBySlug, facts, lastNMonths, total, yearAgo } from "../lib/analytics";
import { HEADLINES, HISTORY_START, headlineValue } from "../lib/sample";
import { useRange, useWithPeriod } from "./board-bits";
import { ChartCard, Donut, Lines, RankBars, StackedMonths } from "./charts";

/**
 * The four businesses together, on the board. A business on any chart opens
 * its own page (where all its charts are); a month or a year narrows the board
 * to it. Sample figures from src/lib/analytics.ts and src/lib/sample.ts.
 */

/** A business's figure over some months, from its top numbers. */
function figure(slug: string, code: string, months: string[]) {
  const def = HEADLINES.find((h) => h.slug === slug)?.figures.find((f) => f.code === code);
  return def ? headlineValue(slug, def, months) : null;
}

const netIncome = (months: string[], slug?: string) =>
  (slug ? [slug] : BIZ.map((b) => b.slug)).reduce<number | null>((a, s) => {
    const v = figure(s, "net_income", months);
    return v == null ? a : (a ?? 0) + v;
  }, null);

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
  const yoy = twelve.map((m) => ({ period: m, label: short(m), now: netIncome([m]), last: netIncome([yearAgo(m)]) }));

  // Year by year, from the first year with figures to this one (so far).
  const now = thisMonth();
  const thisYear = Number(now.slice(0, 4));
  const years = Array.from({ length: thisYear - Number(HISTORY_START.slice(0, 4)) + 1 }, (_, i) => Number(HISTORY_START.slice(0, 4)) + i);
  const yearMonths = (y: number) => monthsIn({ from: `${y}-01-01`, to: y === thisYear ? now : `${y}-12-01` });
  const yearLabel = (y: number) => (y === thisYear ? `${y} so far` : String(y));
  const yearly = years.map((y) => {
    const row: Record<string, number | string | null> = { period: `${y}-01-01`, label: yearLabel(y) };
    BIZ.forEach((b) => {
      row[`s:${b.slug}`] = figure(b.slug, "sales", yearMonths(y));
      row[`n:${b.slug}`] = netIncome(yearMonths(y), b.slug);
    });
    return row as { period: string; label: string } & Record<string, number | null>;
  });
  const pickYear = (p: string) => {
    const y = Number(p.slice(0, 4));
    setRange({ from: `${y}-01-01`, to: y === thisYear ? now : `${y}-12-01` });
  };

  return (
    <section aria-labelledby="group-charts" className="space-y-4 sm:space-y-5">
      <div>
        <h2 id="group-charts" className="font-display text-lg font-medium text-ink">
          The group in charts
        </h2>
        <p className="text-xs text-ink-muted">Sample figures. Tap a business to open its page with all its charts; tap a month or a year to look at just that.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1fr_1.5fr]">
        <ChartCard title="Revenue by business" description={label}>
          <Donut
            parts={BIZ.map((b) => ({ key: b.slug, label: b.name, value: total(facts(months, { biz: b.slug }), "revenue"), color: b.color }))}
            onPick={open}
          />
        </ChartCard>
        <ChartCard title="Monthly revenue" description="All four businesses, stacked.">
          <StackedMonths data={byMonth} series={BIZ.map((b) => ({ key: b.slug, label: b.name, color: b.color }))} onPick={pickMonth} />
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[1.5fr_1fr]">
        <ChartCard title="Income this year" description="Net income of all four businesses, against the same months a year earlier.">
          <Lines
            data={yoy}
            series={[
              { key: "now", label: "This year", color: "#1d5ba4" },
              { key: "last", label: "A year earlier", color: "#9aa1ad" },
            ]}
            dashedKeys={["last"]}
            unit="php"
            onPick={pickMonth}
          />
        </ChartCard>
        <ChartCard title="Net income by business" description={label}>
          <RankBars
            rows={BIZ.map((b) => ({ key: b.slug, label: b.name, value: netIncome(months, b.slug) ?? 0 })).sort((a, b) => b.value - a.value)}
            colorOf={(k) => bizBySlug(k)?.color ?? "#1d5ba4"}
            onPick={open}
          />
        </ChartCard>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <ChartCard title="Gross sales, year by year" description={`All four businesses, stacked. ${thisYear} is the year so far. Tap a year to look at it.`}>
          <StackedMonths data={yearly} series={BIZ.map((b) => ({ key: `s:${b.slug}`, label: b.name, color: b.color }))} onPick={pickYear} />
        </ChartCard>
        <ChartCard title="Net income, year by year" description={`One line per business. ${thisYear} is the year so far. Tap a year to look at it.`}>
          <Lines data={yearly} series={BIZ.map((b) => ({ key: `n:${b.slug}`, label: b.name, color: b.color }))} unit="php" onPick={pickYear} />
        </ChartCard>
      </div>
    </section>
  );
}
