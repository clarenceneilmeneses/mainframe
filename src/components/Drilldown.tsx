import { useEffect, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, ClipboardPen, RefreshCw } from "lucide-react";
import { format, parseISO } from "date-fns";
import { companyScore, DEV_SNAPSHOT, lastSync, measureSeries, previousRange, scorecardFor, type BoardData, type Company, type Range } from "../lib/board";
import { statusOf, type CompanyScore, type MeasureResult } from "../lib/scoring";
import { pctText, money, prettyDateTime, unitValue } from "../lib/format";
import { countsOf, FORMULAS } from "../lib/formulas";
import { canEdit, useAuth } from "../lib/auth";
import { StatusBadge } from "./ui";
import { cn } from "../lib/utils";
import { rangeNoun, useRange, useWithPeriod } from "./board-bits";
import { AttainmentBar, BreakdownBars, MeasureTrend, ScoreRing, WeightVsEarned } from "./viz";
import { ScoreLedger, scoreSentence } from "./ScoreLedger";

/**
 * The drill-down: click any category anywhere and its page opens with what
 * sits underneath it — each measure, a year of history against the target,
 * and the breakdown the number was built from. A page of its own
 * (/c/nam-supply/kpi/sales, or /kpi/score for the score itself) so it fills
 * the screen and can be shared.
 */
export function useDrill() {
  const navigate = useNavigate();
  const withPeriod = useWithPeriod();
  return {
    open: (slug: string, category: string) => navigate(withPeriod(`/c/${slug}/kpi/${category}`)),
    /** A single KPI: the business's scorecard, with that KPI's row open, scrolled to and lit up. */
    kpi: (slug: string, measure: string) => navigate(withPeriod(`/c/${slug}?hl=${encodeURIComponent(measure)}`)),
  };
}

/** Old shared links (?d=slug~category, ?f=slug~figure) open the pages they now point to. */
export function LegacyDetailLinks() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const d = params.get("d");
  const f = params.get("f");
  useEffect(() => {
    const [slug, code] = (d ?? f)?.split("~") ?? [];
    if (!slug || !code) return;
    const keep = new URLSearchParams(params);
    keep.delete("d");
    keep.delete("f");
    const q = keep.toString();
    navigate(`/c/${slug}/${d ? "kpi" : "top"}/${code}${q ? `?${q}` : ""}`, { replace: true });
  }, [d, f]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export { Body as CategoryView, ScoreBody as ScoreView };

function Body({ data, companyId, slug, categoryCode, range }: { data: BoardData; companyId: string; slug: string; categoryCode: string; range: Range }) {
  const s = companyScore(data, companyId, range);
  const c = s.categories.find((x) => x.def.code === categoryCode)!;
  const status = statusOf(c.attainment == null ? null : c.attainment * 100);
  const { role } = useAuth();
  const editable = DEV_SNAPSHOT || canEdit(role);
  const m = range.to.slice(0, 7);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-mist-200 bg-white p-4 shadow-level-1 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Category score</p>
            <p className="mt-1 font-display text-[28px] leading-none text-ink tabular-nums">
              {c.points == null ? "—" : c.points.toFixed(1)}
              <span className="text-base text-ink-muted"> / {Number(c.def.weight)} pts</span>
            </p>
          </div>
          <StatusBadge status={status} />
        </div>
        <AttainmentBar value={c.attainment} status={status} className="mt-3" />
        <p className="mt-3 text-[13px] leading-snug text-ink-muted">
          <span className="font-medium text-ink-soft">The target:</span> {c.def.target_text}
        </p>
      </div>

      <div className={cn("grid grid-cols-1 items-start gap-4", c.measures.length > 1 && "lg:grid-cols-2")}>
        {c.measures.map((mr) => (
          <MeasureBlock key={mr.def.code} data={data} companyId={companyId} mr={mr} range={range} recordHref={editable ? `/entry?c=${slug}&m=${m}` : null} />
        ))}
      </div>

      <Link to={`/c/${slug}?from=${range.from.slice(0, 7)}&to=${m}`} className="flex items-center justify-center gap-1.5 py-2 text-sm font-medium text-brand-700 hover:underline">
        Open the full scorecard <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}

export function howWorkedOut(mr: MeasureResult): string | null {
  const d = mr.row?.detail as Record<string, number> | null | undefined;
  if (!d) return null;
  switch (mr.def.code) {
    case "sales_vs_target":
      return d.sales_rows != null ? `Total of ${d.sales_rows.toLocaleString("en-PH")} sales lines${d.months_reported > 1 ? ` across ${d.months_reported} months` : " dated this month"}.` : null;
    case "gross_margin":
      return d.income != null ? `${money(d.income)} gross profit on ${money(d.sales)} of sales.` : countsLine(mr, d);
    case "pipeline_cover":
      return d.open_quotes_value != null
        ? d.months_reported > 1
          ? `Average of the ${d.months_reported} month-end readings: quotes still pending from the 60 days before each month end ÷ the monthly target.`
          : `${money(d.open_quotes_value)} in quotes still pending (${d.quote_lines} lines from the last ${d.window_days} days) ÷ the ${money(d.sales_target)} monthly target.`
        : countsLine(mr, d);
    case "collections":
      return d.amount_due != null
        ? `${money(d.collected)} collected of the ${money(d.amount_due)} that fell due${d.months_reported > 1 ? " in the period" : " this month"} (${d.lines_due.toLocaleString("en-PH")} delivered lines).`
        : countsLine(mr, d);
    default:
      return countsLine(mr, d);
  }
}

/** A result typed in as two counts: say the counts. */
function countsLine(mr: MeasureResult, d: Record<string, number>): string | null {
  const f = FORMULAS[mr.def.code];
  const counts = countsOf(d);
  if (!f || !counts) return null;
  const show = (n: number) => (f.money ? money(n) : n.toLocaleString("en-PH"));
  return `${f.top}: ${show(counts.num)} · ${f.bottom}: ${show(counts.den)}${d.months_reported > 1 ? `, added up over ${d.months_reported} months` : ""}.`;
}

function MeasureBlock({
  data,
  companyId,
  mr,
  range,
  recordHref,
}: {
  data: BoardData;
  companyId: string;
  mr: MeasureResult;
  range: Range;
  recordHref: string | null;
}) {
  const status = statusOf(mr.attainment == null ? null : mr.attainment * 100);
  const series = measureSeries(data, companyId, mr.def.code, range);
  const hasHistory = series.some((p) => p.value != null);
  const breakdowns = ((mr.row?.detail as { breakdowns?: { title: string; unit: "php" | "pct"; rows: { label: string; value: number }[] }[] } | null)
    ?.breakdowns ?? []).filter((b) => b.rows.length);
  const how = howWorkedOut(mr);
  const { setRange } = useRange();
  const pickMonth = (p: string) => setRange({ from: p, to: p });
  const target =
    mr.def.direction === "band"
      ? `within ±${unitValue(mr.def.band, mr.def.unit)}`
      : mr.target == null
        ? "no target set"
        : `${mr.def.direction === "lower" ? "at most" : "at least"} ${unitValue(mr.target, mr.def.unit)}`;

  if (!mr.applicable) {
    return (
      <section className="rounded-2xl border border-dashed border-mist-300 px-4 py-3 text-sm text-ink-muted">
        {mr.def.name} doesn't apply to this business.
      </section>
    );
  }

  return (
    <section className="@container overflow-hidden rounded-2xl border border-mist-200 bg-white shadow-level-1">
      <header className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">
            {mr.def.name}
            {mr.source === "system" && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 align-middle text-[10px] font-semibold tracking-wide text-brand-700 uppercase">
                <RefreshCw className="size-3" /> Synced
              </span>
            )}
          </p>
          {mr.def.help && <p className="mt-0.5 text-xs text-ink-muted">{mr.def.help}</p>}
        </div>
        {mr.actual != null && <StatusBadge status={status} label={`${pctText((mr.attainment ?? 0) * 100)} of target`} />}
      </header>

      <div className="px-4 pt-3">
        {mr.actual == null ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mist-50 px-3 py-2.5 text-sm text-ink-muted">
            Not recorded for {rangeNoun(range)}.
            {recordHref && mr.source !== "system" && (
              <Link to={recordHref} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
                <ClipboardPen className="size-3.5" /> Record it
              </Link>
            )}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            <span className="font-display text-2xl text-ink tabular-nums">{unitValue(mr.actual, mr.def.unit, { full: true })}</span>
            <span className="ml-2">target {target}</span>
          </p>
        )}
        {how && <p className="mt-1.5 text-xs text-ink-muted">{how}</p>}
      </div>

      {hasHistory && (
        <div className="px-2 pt-3">
          <p className="px-2 pb-1 text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">Month by month</p>
          <MeasureTrend data={series} unit={mr.def.unit} band={mr.def.band} direction={mr.def.direction} onPick={pickMonth} />
          <p className="px-2 pb-1 text-[11px] text-ink-muted">Click a month to look at just that month.</p>
        </div>
      )}

      {breakdowns.length > 0 && (
        <div className="grid grid-cols-1 border-t border-mist-200 @3xl:grid-cols-2">
          {breakdowns.map((b, i) => (
            <div key={b.title} className={cn("px-4 py-3.5", i > 0 && "border-t border-mist-200 @3xl:border-t-0 @3xl:border-l")}>
              <p className="mb-2.5 text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">{b.title}</p>
              <BreakdownBars rows={b.rows} unit={b.unit} />
            </div>
          ))}
        </div>
      )}
      {!breakdowns.length && <div className="h-4" />}
    </section>
  );
}

/**
 * A business's score taken apart: the summary, then their own scorecard with
 * every row open — each figure, what it was worked out from, the target, the
 * points and where the figure came from — then what moved since before.
 */
function ScoreBody({
  data,
  companyId,
  slug,
  range,
  onOpen,
}: {
  data: BoardData;
  companyId: string;
  slug: string;
  range: Range;
  onOpen: (category: string) => void;
}) {
  const s = companyScore(data, companyId, range);
  const before = companyScore(data, companyId, previousRange(range));
  const company = data.companies.find((c) => c.id === companyId)!;
  const moves = s.categories
    .map((c) => {
      const b = before.categories.find((x) => x.def.code === c.def.code);
      return { c, diff: c.points != null && b?.points != null ? c.points - b.points : null };
    })
    .filter((x): x is { c: typeof x.c; diff: number } => x.diff != null && Math.abs(x.diff) >= 0.05)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  return (
    <div className="space-y-4">
      <ScoreSummary data={data} company={company} s={s} range={range} slug={slug} />

      <section className="overflow-clip rounded-2xl border border-mist-200 bg-white shadow-level-1">
        <div className="px-5 pt-4 pb-3">
          <p className="font-display text-base font-medium text-ink">{scorecardFor(data, companyId).scorecard?.name ?? "Scorecard"}, row by row</p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Each row shows the figure behind it, what that figure was worked out from, the target, the points it earned and where the figure came from.
          </p>
        </div>
        <ScoreLedger data={data} company={company} s={s} range={range} openAll />
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-mist-200 bg-white p-4 shadow-level-1 sm:p-5">
          <p className="mb-3 text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">Weight vs earned · click one to open it</p>
          <WeightVsEarned
            onPick={onOpen}
            rows={s.categories.map((c) => ({
              code: c.def.code,
              name: c.def.name,
              weight: Number(c.def.weight),
              earned: c.points,
              status: statusOf(c.attainment == null ? null : c.attainment * 100),
              applicable: c.applicable,
            }))}
          />
        </section>
        <section className="rounded-2xl border border-mist-200 bg-white p-4 shadow-level-1 sm:p-5">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.12em] text-ink-muted uppercase">What moved since the period before</p>
          {moves.length ? (
            <ul className="divide-y divide-mist-100">
              {moves.map(({ c, diff }) => (
                <li key={c.def.code}>
                  <button
                    type="button"
                    onClick={() => onOpen(c.def.code)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 py-2 text-left text-sm hover:text-brand-700"
                  >
                    <span className="min-w-0 truncate text-ink-soft">{c.def.name}</span>
                    <span className={diff > 0 ? "shrink-0 text-good tabular-nums" : "shrink-0 text-off tabular-nums"}>
                      {diff > 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(1)} pts
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">Nothing to compare against the period before.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * The score in one card: the ring, the sum written out, how much of the
 * scorecard has a figure, and where the business's figures start and stop.
 */
export function ScoreSummary({
  data,
  company,
  s,
  range,
  slug,
  action,
}: {
  data: BoardData;
  company: Company;
  s: CompanyScore;
  range: Range;
  slug: string;
  action?: ReactNode;
}) {
  const periods = data.actuals.filter((a) => a.company_id === company.id).map((a) => a.period.slice(0, 7)).sort();
  const first = periods[0] ?? null;
  const last = periods[periods.length - 1] ?? null;
  const monthName = (p: string) => format(parseISO(`${p}-01`), "MMMM yyyy");
  const outside = s.score == null && first != null && (range.to.slice(0, 7) < first || range.from.slice(0, 7) > last!);
  const blank =
    s.score != null
      ? null
      : !first
        ? `No scorecard results have been recorded for ${company.name} yet.`
        : range.to.slice(0, 7) < first
          ? `${company.name}'s scorecard results start in ${monthName(first)}.`
          : range.from.slice(0, 7) > last!
            ? `${company.name}'s latest scorecard results are for ${monthName(last!)}.`
            : `Nothing reported for ${rangeNoun(range)}.`;
  const live = s.categories.filter((c) => c.applicable);
  const withFigure = live.filter((c) => c.points != null);
  const synced = company.data_source ? lastSync(data, company.id) : null;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-mist-200 bg-white p-4 shadow-level-1 sm:flex-row sm:items-center sm:p-5">
      <ScoreRing score={s.score} status={s.status} size={96} stroke={9} />
      <div className="min-w-0 flex-1 text-sm text-ink-muted">
        <div className="flex flex-wrap items-center gap-2">
          <p className="eyebrow">Weighted score · {rangeNoun(range)}</p>
          <StatusBadge status={s.status} />
        </div>
        <p className="mt-1.5 leading-snug text-ink-soft">{s.score == null ? blank : scoreSentence(s)}</p>
        <p className="mt-1 text-xs">
          {withFigure.length} of {live.length} KPI areas have a figure
          {synced ? ` · synced ${prettyDateTime(synced)}` : ""}
        </p>
        {outside && first && last && (
          <Link to={`/c/${slug}/kpi/score?from=${first}&to=${last}`} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
            Show {format(parseISO(`${first}-01`), "MMM yyyy")} – {format(parseISO(`${last}-01`), "MMM yyyy")} <ArrowRight className="size-4" />
          </Link>
        )}
      </div>
      {action}
    </div>
  );
}
