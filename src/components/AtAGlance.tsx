import { useState } from "react";
import { Link } from "react-router-dom";
import { format, parseISO, subYears } from "date-fns";
import { ChevronRight } from "lucide-react";
import { monthsEnding, monthsIn, previousRange, thisMonth, type BoardData, type Range } from "../lib/board";
import { HEADLINES, headlineBreakdowns, headlineMonth, headlineValue, type BusinessHeadlines, type HeadlineDef } from "../lib/headlines";
import { unitValue } from "../lib/format";
import { cn } from "../lib/utils";
import { Card, Tabs } from "./ui";
import { BreakdownBars, ThisYearVsLast } from "./viz";
import { rangeLabel, rangeNoun, useRange, useWithPeriod } from "./board-bits";
import { CompanyLogo } from "./CompanyLogo";
import { useFigure } from "./FigureDetail";
import { BookNotes, SourceBadge } from "./SourceBadge";

/*
 * "At a glance": each business's top four numbers, for reading on a phone.
 * Tap a number for its charts and breakdowns (FigureDetail). The figures come
 * from each business's own books (src/lib/books.ts); a month without them
 * stays empty.
 */

const SEGMENT = ["bg-brand-800", "bg-brand-600", "bg-brand-300", "bg-brand-200"];

export function AtAGlance({ data, range }: { data: BoardData; range: Range }) {
  const months = monthsIn(range);
  const before = monthsIn(previousRange(range));
  const vs = rangeNoun(range).startsWith("these") ? "the period before" : "last month";
  const running = range.to === thisMonth();

  // Group income is everyone's net income, against the same months a year before.
  const lastYear = months.map((p) => format(subYears(parseISO(p), 1), "yyyy-MM-dd"));
  const incomes = HEADLINES.map((b) => {
    const def = b.figures.find((f) => f.code === "net_income");
    return { b, now: def ? headlineValue(b.slug, def, months) : null, prev: def ? headlineValue(b.slug, def, lastYear) : null };
  });
  // Null when no business reported it: a blank is "not reported", not ₱0 (a reported 0 still counts).
  const sumOf = (vals: (number | null)[]) => {
    const got = vals.filter((v): v is number => v != null);
    return got.length ? got.reduce((a, v) => a + v, 0) : null;
  };
  const total = sumOf(incomes.map((x) => x.now));
  // The bar shows each business's share of the group's profit, so a business at a loss gets no slice.
  const profit = incomes.reduce((a, x) => a + Math.max(0, x.now ?? 0), 0);
  // Like for like: only the business-months reported both this year and the year before,
  // so a business (or months) missing last year can't pass for growth.
  const like = HEADLINES.flatMap((b) => {
    const def = b.figures.find((f) => f.code === "net_income");
    if (!def) return [];
    return months.flatMap((p, i) => {
      const now = headlineMonth(b.slug, def, p);
      const prev = headlineMonth(b.slug, def, lastYear[i]);
      return now != null && prev != null ? [{ now, prev }] : [];
    });
  });
  const likeNow = like.length ? like.reduce((a, x) => a + x.now, 0) : null;
  const likePrev = like.length ? like.reduce((a, x) => a + x.prev, 0) : null;
  const nowCount = HEADLINES.reduce((n, b) => {
    const def = b.figures.find((f) => f.code === "net_income");
    return n + (def ? months.filter((p) => headlineMonth(b.slug, def, p) != null).length : 0);
  }, 0);
  const partial = like.length > 0 && like.length < nowCount;

  return (
    <section aria-labelledby="glance-title">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="glance-title" className="font-display text-lg font-medium text-ink">
          At a glance
        </h2>
        <SourceBadge months={months} />
        <p className="w-full text-xs text-ink-muted">
          Each business's top numbers for {rangeLabel(range)}
          {running ? " (month to date)" : ""}, against {vs}. Tap a number for its charts and breakdowns.
        </p>
      </div>

      <Card className="mb-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <p className="eyebrow">Group net income</p>
            <p className="mt-1 font-display text-[28px] leading-none text-ink tabular-nums">{unitValue(total, "php")}</p>
            {total == null && <p className="mt-1 text-xs text-ink-muted">Not reported for this period yet.</p>}
          </div>
          <Change
            def={{ unit: "php" }}
            now={likeNow}
            before={likePrev}
            vs={`${running ? "the same days last year" : "the same period last year"}${partial ? `, like for like (${like.length} of ${nowCount} business-months reported both years)` : ""}`}
          />
        </div>
        <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-mist-100" aria-hidden>
          {incomes.map(({ b, now }, i) => (
            <span key={b.slug} className={cn("h-full", SEGMENT[i % SEGMENT.length], i > 0 && "border-l-2 border-white")} style={{ width: `${profit ? (Math.max(0, now ?? 0) / profit) * 100 : 0}%` }} />
          ))}
        </div>
        <ul className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
          {incomes.map(({ b, now }, i) => (
            <li key={b.slug} className="flex min-w-0 items-center gap-1.5">
              <span className={cn("size-2 shrink-0 rounded-full", SEGMENT[i % SEGMENT.length])} aria-hidden />
              <span className="truncate text-ink-muted">{b.name.replace(/^NAM (?!OPC)/, "").replace(/ Management$/, "")}</span>
              <span className="ml-auto font-medium text-ink tabular-nums sm:ml-0">{unitValue(now, "php")}</span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {HEADLINES.map((b) => (
          <BusinessCard key={b.slug} b={b} data={data} range={range} months={months} before={before} vs={vs} running={running} />
        ))}
      </div>
    </section>
  );
}

/** One business's four numbers, two by two. */
export function BusinessCard({
  b,
  data,
  range,
  months,
  before,
  vs,
  running,
  linked = true,
}: {
  b: BusinessHeadlines;
  data: BoardData;
  range: Range;
  months: string[];
  before: string[];
  vs: string;
  running: boolean;
  linked?: boolean;
}) {
  const withPeriod = useWithPeriod();
  const company = data.companies.find((c) => c.slug === b.slug);
  const head = (
    <>
      <CompanyLogo slug={b.slug} name={company?.name ?? b.name} className="size-9" />
      <span className="min-w-0 flex-1 truncate font-medium text-ink">{company?.name ?? b.name}</span>
      {linked && company && <ChevronRight className="size-4 shrink-0 text-ink-muted" />}
    </>
  );

  return (
    <Card className="overflow-hidden">
      {linked && company ? (
        <Link to={withPeriod(`/c/${company.slug}`)} className="flex items-center gap-2.5 px-4 py-3 transition-colors hover:bg-mist-50">
          {head}
        </Link>
      ) : (
        <div className="flex items-center gap-2.5 px-4 py-3">{head}</div>
      )}
      <div className="grid grid-cols-2 gap-px border-t border-mist-200 bg-mist-200">
        {b.figures.map((f, i) => (
          <Figure
            key={f.code}
            wide={b.figures.length % 2 === 1 && i === b.figures.length - 1} slug={b.slug} def={f} range={range} months={months} before={before} vs={vs} running={running} />
        ))}
      </div>
    </Card>
  );
}

function Figure({
  wide = false,
  slug,
  def,
  range,
  months,
  before,
  vs,
  running,
}: {
  wide?: boolean;
  slug: string;
  def: HeadlineDef;
  range: Range;
  months: string[];
  before: string[];
  vs: string;
  running: boolean;
}) {
  const now = headlineValue(slug, def, months);
  const prev = headlineValue(slug, def, before);
  const trend = monthsEnding(range.to, 12).map((p) => headlineMonth(slug, def, p));
  const fig = useFigure();
  // A month still running has only part of its amounts in; comparing them with a whole month reads as a fall.
  const comparable = !(running && def.agg === "sum");
  return (
    <button
      type="button"
      onClick={() => fig.open(slug, def.code)}
      title={`${def.label}: charts and breakdowns`}
      className={cn("group block min-w-0 cursor-pointer bg-white px-3.5 py-3 text-left transition-colors hover:bg-brand-50/50 focus-visible:relative focus-visible:outline-2 focus-visible:outline-brand-700 active:bg-brand-50 sm:px-4", wide && "col-span-2")}
    >
      <span className="block truncate text-[11px] font-semibold tracking-[0.08em] text-ink-muted uppercase">{def.label}</span>
      <span className="mt-1.5 block font-display text-[22px] leading-none text-ink tabular-nums">{unitValue(now, def.unit)}</span>
      <span className="mt-2 flex items-end justify-between gap-2">
        {comparable ? <Change def={def} now={now} before={prev} vs={vs} compact /> : <span className="text-[11px] text-ink-muted">so far</span>}
        <MiniBars values={trend} />
      </span>
    </button>
  );
}

/** ▲ 8% vs last month; rates move in points. Up is good for every headline figure. */
function Change({
  def,
  now,
  before,
  vs,
  compact = false,
}: {
  def: Pick<HeadlineDef, "unit">;
  now: number | null;
  before: number | null;
  vs: string;
  compact?: boolean;
}) {
  if (now == null || before == null || before === 0) return <span className="text-[11px] text-ink-muted">—</span>;
  // Against the size of the period before, so a smaller loss reads as up.
  const diff = def.unit === "pct" ? now - before : ((now - before) / Math.abs(before)) * 100;
  const flat = Math.abs(diff) < 0.5;
  const text = def.unit === "pct" ? `${Math.abs(diff).toFixed(1)} pts` : `${Math.abs(diff).toFixed(0)}%`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-medium whitespace-nowrap tabular-nums",
        compact ? "text-[12px]" : "text-[13px]",
        flat ? "text-ink-muted" : diff > 0 ? "text-good" : "text-off",
      )}
      title={`vs ${vs}: ${unitValue(before, def.unit)}`}
    >
      {flat ? "→ flat" : `${diff > 0 ? "▲" : "▼"} ${text}`}
      {!compact && <span className="font-normal text-ink-muted">vs {vs}</span>}
    </span>
  );
}

/** Twelve months as tiny bars, scaled between the series' own low and high so the movement shows. */
function MiniBars({ values }: { values: (number | null)[] }) {
  const nums = values.filter((v): v is number => v != null);
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return (
    <span className="flex h-5 shrink-0 items-end gap-[2px]" aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          className={cn("w-[4px] rounded-t-[1.5px]", v == null ? "h-[2px] bg-mist-200" : i === values.length - 1 ? "bg-brand-700" : "bg-brand-200")}
          style={v == null ? undefined : { height: `${hi > lo ? 25 + ((v - lo) / (hi - lo)) * 75 : 60}%` }}
        />
      ))}
    </span>
  );
}

/**
 * A business's page, top: its four numbers beside one of them month by month
 * (pick which) and what that one is made of.
 */
export function BusinessOverview({ b, data, range }: { b: BusinessHeadlines; data: BoardData; range: Range }) {
  const [code, setCode] = useState(b.figures[0].code);
  const { setRange } = useRange();
  const fig = useFigure();
  const def = b.figures.find((f) => f.code === code) ?? b.figures[0];
  const months = monthsIn(range);
  const series = monthsEnding(range.to, 12).map((p) => ({
    period: p,
    label: format(parseISO(p), "MMM"),
    value: headlineMonth(b.slug, def, p),
    last: headlineMonth(b.slug, def, format(subYears(parseISO(p), 1), "yyyy-MM-dd")),
  }));
  const split = headlineBreakdowns(b, def, months)[0];

  return (
    <section aria-labelledby="overview-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="overview-title" className="font-display text-lg font-medium text-ink">
          Top numbers
        </h2>
        <SourceBadge months={months} slugs={[b.slug]} />
        <p className="w-full text-xs text-ink-muted">Tap a number for everything behind it.</p>
      </div>
      <BookNotes slug={b.slug} months={months} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <BusinessCard
          b={b}
          data={data}
          range={range}
          months={months}
          before={monthsIn(previousRange(range))}
          vs={rangeNoun(range).startsWith("these") ? "the period before" : "last month"}
          running={range.to === thisMonth()}
          linked={false}
        />
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-4 py-3">
            <h3 className="font-display text-base font-medium text-ink">Month by month</h3>
            <Tabs value={def.code} onChange={setCode} items={b.figures.map((f) => ({ value: f.code, label: f.label }))} />
          </div>
          <div className="px-2 pt-3">
            <ThisYearVsLast data={series} unit={def.unit} name={def.label} onPick={(p) => setRange({ from: p, to: p })} height={200} />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-brand-700" /> Last 12 months
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-brand-300" /> A year earlier
            </span>
          </p>
          {split && (
            <div className="border-t border-mist-200 px-4 py-4">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-medium text-ink">
                  {def.label}, {split.title.toLowerCase()}
                </h4>
                <button type="button" onClick={() => fig.open(b.slug, def.code)} className="shrink-0 cursor-pointer text-sm font-medium text-brand-700 hover:underline">
                  More
                </button>
              </div>
              <BreakdownBars rows={split.rows} unit={split.unit} />
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
