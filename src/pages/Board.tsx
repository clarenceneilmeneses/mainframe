import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, CircleHelp, ClipboardPen } from "lucide-react";
import { companyScore, DEV_SNAPSHOT, monthsIn, previousRange, scorecardFor, thisMonth, trendMonths, type BoardData, type Company, type Range } from "../lib/board";
import { statusOf, type CategoryResult, type MeasureResult } from "../lib/scoring";
import { unitValue } from "../lib/format";
import { canEdit, useAuth } from "../lib/auth";
import { cn } from "../lib/utils";
import { Card, CardHeader, Modal, StatusBadge } from "../components/ui";
import { BoardGate, rangeNoun, useRange, useWithPeriod } from "../components/board-bits";
import { useDrill } from "../components/Drilldown";
import { HowItScoresSteps } from "../components/HowItScores";
import { ScoreRing, Sparkbars } from "../components/viz";
import { CompanyLogo } from "../components/CompanyLogo";
import { AtAGlance } from "../components/AtAGlance";
import { FiguresCoverage } from "../components/FiguresCoverage";
import { GroupCharts } from "../components/GroupCharts";
import { ExecutiveBanner, bannerButton } from "../components/ExecutiveBanner";
import { groupKpis, type BusinessKpis } from "../lib/group-kpi";
import { HEADLINES } from "../lib/headlines";

const N_BIZ = HEADLINES.length;
const SHARE = N_BIZ === 4 ? "25%" : N_BIZ === 3 ? "a third" : N_BIZ === 2 ? "half" : `1/${N_BIZ}`;
import { figureSource } from "../components/SourceBadge";

const tint = {
  on: "bg-good-50 hover:ring-good/40",
  watch: "bg-watch-50 hover:ring-watch/40",
  off: "bg-off-50 hover:ring-off/40",
  none: "hatch bg-mist-50 hover:ring-mist-300",
} as const;
const dot = { on: "bg-good", watch: "bg-watch", off: "bg-off", none: "bg-mist-300" } as const;

/**
 * The KPI board. Top to bottom: each business's top numbers, the group score
 * beside one pie per business (gross sales, gross income and net income
 * against target), the group's charts, every business's KPIs in one grid
 * (click one to drill in), then the KPIs that went the wrong way.
 */
export default function Board() {
  const { range, label, months } = useRange();
  const { role } = useAuth();
  const editable = DEV_SNAPSHOT || canEdit(role);
  const [howOpen, setHowOpen] = useState(false);

  return (
    <>
      <ExecutiveBanner
        range={range}
        period={`${label}${months > 1 ? ` (${months} months)` : ""}`}
        actions={
          <>
            <button type="button" className={bannerButton} onClick={() => setHowOpen(true)}>
              <CircleHelp className="size-4" /> How it's scored
            </button>
            {editable && (
              <Link
                to={`/entry?m=${range.to.slice(0, 7)}`}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-3.5 text-[13px] font-medium text-navy shadow-level-1 hover:bg-white/90"
              >
                <ClipboardPen className="size-4" /> Record results
              </Link>
            )}
          </>
        }
      />
      <BoardGate>{(d) => <Body data={d} range={range} />}</BoardGate>
      <Modal
        open={howOpen}
        onClose={() => setHowOpen(false)}
        title="How the score is worked out"
        description="The same rule for every business, every month."
        size="lg"
        footer={
          <Link to="/guide" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
            See it worked out with the real numbers <ArrowRight className="size-4" />
          </Link>
        }
      >
        <div className="-mx-6 -my-5 overflow-hidden">
          <HowItScoresSteps />
        </div>
      </Modal>
    </>
  );
}

function Body({ data, range }: { data: BoardData; range: Range }) {
  const prevR = previousRange(range);
  const scores = data.companies.map((c) => ({ company: c, s: companyScore(data, c.id, range), prev: companyScore(data, c.id, prevR) }));
  const group = groupKpis(monthsIn(range));
  const groupPrev = groupKpis(monthsIn(prevR));
  const [groupOpen, setGroupOpen] = useState(false);
  const vs = rangeNoun(range).startsWith("these") ? "the period before" : "last month";

  return (
    <div className="space-y-6">
      <FiguresCoverage data={data} />
      <AtAGlance data={data} range={range} />

      <section aria-labelledby="kpi-target" className="space-y-3">
        <div>
          <h2 id="kpi-target" className="font-display text-lg font-medium text-ink">
            KPI target
          </h2>
          <p className="text-xs text-ink-muted">Gross sales, gross income and net income against target: {N_BIZ} businesses × 3 = {N_BIZ * 3} KPIs. {figureSource(monthsIn(range)).sentence}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          <button type="button" onClick={() => setGroupOpen(true)} className={cn(tileBtn, "col-span-2 lg:col-span-1")}>
            <Card className="lift flex h-full items-center gap-4 p-5 lg:flex-col lg:items-start">
              <ScoreRing score={group.score} status={statusOf(group.score)} size={84} stroke={8} />
              <div className="min-w-0">
                <p className="eyebrow">{group.provisional ? "Group score · provisional" : "Group score"}</p>
                <Delta now={group.score} before={groupPrev.score} vs={vs} className="mt-1.5" />
                <p className="mt-1 text-xs text-ink-muted">
                  {group.reason
                    ? group.reason
                    : group.provisional
                      ? `${group.ready} of ${group.total} KPIs have a figure and a target, so this averages only those`
                      : `Each business is ${SHARE} of it`}
                </p>
              </div>
            </Card>
          </button>
          {group.businesses.map((x) => (
            <BusinessPie key={x.b.slug} x={x} data={data} />
          ))}
        </div>
      </section>
      <GroupModal open={groupOpen} onClose={() => setGroupOpen(false)} businesses={group.businesses} score={group.score} reason={group.reason} />

      <GroupCharts range={range} />

      <Card className="overflow-hidden">
        <CardHeader
          title="Every business, every KPI"
          description="Each KPI on its business's own scorecard, as a % of its target. Click one to see the numbers underneath."
        />
        <Matrix data={data} rows={scores} range={range} />
        <div className="flex flex-wrap items-center gap-2 border-t border-mist-200 px-5 py-3 text-xs text-ink-muted">
          <StatusBadge status="on" label="On target · 95%+" />
          <StatusBadge status="watch" label="Watch · 85–94%" />
          <StatusBadge status="off" label="Off target · under 85%" />
        </div>
      </Card>

      <Attention rows={scores} vs={vs} running={range.to === thisMonth()} />
    </div>
  );
}

function Delta({ now, before, vs, className }: { now: number | null; before: number | null; vs: string; className?: string }) {
  if (now == null) return <p className={cn("text-xs text-ink-muted", className)}>No score yet</p>;
  const diff = before == null ? null : now - before;
  return (
    <p className={cn("flex items-baseline gap-2", className)}>
      {diff != null && Math.abs(diff) >= 0.05 ? (
        <span className={cn("inline-flex items-center gap-0.5 text-[13px] font-medium whitespace-nowrap tabular-nums", diff > 0 ? "text-good" : "text-off")}>
          {diff > 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
          {Math.abs(diff).toFixed(1)} vs {vs}
        </span>
      ) : diff != null ? (
        <span className="text-xs text-ink-muted">same as {vs}</span>
      ) : (
        <span className="text-xs text-ink-muted">nothing earlier to compare</span>
      )}
    </p>
  );
}

type Row = { company: Company; s: ReturnType<typeof companyScore>; prev: ReturnType<typeof companyScore> };

const tileBtn =
  "block h-full w-full cursor-pointer rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

/** One business's slice of the group score: a pie filled to its score, with its three KPIs under it. */
function BusinessPie({ x, data }: { x: BusinessKpis; data: BoardData }) {
  const withPeriod = useWithPeriod();
  const company = data.companies.find((c) => c.slug === x.b.slug);
  return (
    <Link to={withPeriod(`/c/${x.b.slug}`)} className={tileBtn}>
      <Card className="lift flex h-full flex-col items-center gap-2 p-4 text-center transition-shadow hover:shadow-level-3">
        <span className="flex w-full min-w-0 items-center justify-center gap-2">
          <CompanyLogo slug={x.b.slug} name={company?.name ?? x.b.name} className="size-6" />
          <span className="truncate text-sm font-medium text-ink">{company?.name ?? x.b.name}</span>
        </span>
        <ScoreRing score={x.score} status={statusOf(x.score)} size={76} stroke={8} />
        {x.reason && <p className="text-[11px] leading-snug text-ink-muted">{x.reason}</p>}
        <ul className="w-full space-y-0.5 text-[11px]">
          {x.kpis.map((k) => (
            <li key={k.def.code} className="flex items-center justify-between gap-2">
              <span className="truncate text-ink-muted">{k.def.label}</span>
              <span className={cn("font-medium tabular-nums", pctTone(k.pct))} title={k.reason ?? undefined}>
                {k.pct == null ? (k.short ?? "—") : `${Math.round(k.pct)}%`}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </Link>
  );
}

const pctTone = (pct: number | null) => ({ on: "text-good", watch: "text-watch", off: "text-off", none: "text-ink-muted" })[statusOf(pct)];

/** Behind the group score: the twelve KPIs, business by business. */
function GroupModal({ open, onClose, businesses, score, reason }: { open: boolean; onClose: () => void; businesses: BusinessKpis[]; score: number | null; reason: string | null }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Group score, KPI by KPI"
      description={`Each KPI counts its % of target, up to 100. A business's score is the average of its three; the group score is the average of the ${N_BIZ} businesses, ${SHARE} each. Where a KPI has no %, the reason is written in its place: until all ${N_BIZ * 3} are in, the score averages only the ones that are, and the board calls it provisional.`}
      size="lg"
    >
      <div className="-mx-6 -my-5 overflow-clip">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-mist-50 text-[11px] tracking-[0.12em] text-ink-muted uppercase shadow-[0_1px_0_var(--color-mist-200)]">
            <tr>
              <th className="px-5 py-2.5 font-semibold">KPI</th>
              <th className="px-3 py-2.5 text-right font-semibold">Actual</th>
              <th className="px-3 py-2.5 text-right font-semibold">Target</th>
              <th className="px-5 py-2.5 text-right font-semibold">% of target</th>
            </tr>
          </thead>
          {businesses.map((x) => (
            <tbody key={x.b.slug} className="divide-y divide-mist-100 border-t border-mist-200">
              <tr className="bg-white">
                <td className="px-5 pt-3 pb-1.5 font-medium text-ink" colSpan={3}>
                  {x.b.name}
                </td>
                <td className="px-5 pt-3 pb-1.5 text-right font-display text-base tabular-nums">
                  {x.score == null ? <span className="font-sans text-xs font-normal text-ink-muted">{x.reason ?? "—"}</span> : x.score.toFixed(1)}
                </td>
              </tr>
              {x.kpis.map((k) => (
                <tr key={k.def.code}>
                  <td className="px-5 py-2 pl-8 text-ink-soft">{k.def.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{unitValue(k.actual, "php")}</td>
                  <td className="px-3 py-2 text-right text-ink-muted tabular-nums">{unitValue(k.target, "php")}</td>
                  <td className={cn("px-5 py-2 text-right font-medium tabular-nums", pctTone(k.pct))}>
                    {k.pct == null ? <span className="text-xs font-normal">{k.reason ?? "—"}</span> : `${Math.round(k.pct)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
          <tfoot className="border-t-2 border-mist-200 bg-mist-50">
            <tr>
              <td className="px-5 py-3 font-semibold text-ink" colSpan={3}>
                Group score
              </td>
              <td className="px-5 py-3 text-right font-display text-lg tabular-nums">
                {score == null ? <span className="font-sans text-xs font-normal text-ink-muted">{reason ?? "—"}</span> : score.toFixed(1)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Modal>
  );
}

function Cell({ m, onOpen, compact = false }: { m: MeasureResult; onOpen: () => void; compact?: boolean }) {
  const pct = m.attainment == null ? null : m.attainment * 100;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${m.def.name}: ${pct == null ? "not reported" : valueVsTarget(m)}`}
      className={cn(
        "flex w-full cursor-pointer items-center justify-center rounded-lg ring-1 ring-transparent transition-shadow",
        compact ? "h-11" : "h-12",
        tint[statusOf(pct)],
      )}
    >
      <span className="font-display text-[15px] leading-none text-ink tabular-nums">{pct == null ? "—" : `${Math.round(pct)}%`}</span>
    </button>
  );
}

/** The KPIs on a business's scorecard that have a figure, in scorecard order (unreported ones are left off the board). */
const kpisOf = (s: Row["s"]) => s.categories.flatMap((c) => c.measures.filter((m) => m.applicable && m.attainment != null).map((m) => ({ c, m })));

function ScoreBlock({ s, prev, data, company, range }: { s: Row["s"]; prev: Row["prev"]; data: BoardData; company: Company; range: Range }) {
  const drill = useDrill();
  const trend = trendMonths(range, 6)
    .slice(-12)
    .map((p) => companyScore(data, company.id, p).score);
  return (
    <button
      type="button"
      onClick={() => drill.open(company.slug, "score")}
      title="Where this score comes from"
      className="-mx-2 -my-1 block cursor-pointer rounded-lg px-2 py-1 text-left transition-colors hover:bg-mist-100"
    >
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", dot[s.status])} aria-hidden />
          <span className="font-display text-lg text-ink tabular-nums">{s.score == null ? "—" : s.score.toFixed(1)}</span>
        </span>
        <Sparkbars values={trend} />
      </div>
      {s.score != null && prev.score != null && (
        <span className={cn("text-[11px] tabular-nums", s.score >= prev.score ? "text-good" : "text-off")}>
          {s.score >= prev.score ? "▲" : "▼"} {Math.abs(s.score - prev.score).toFixed(1)} vs before
        </span>
      )}
    </button>
  );
}

function Matrix({ data, rows, range }: { data: BoardData; rows: Row[]; range: Range }) {
  const drill = useDrill();
  const withPeriod = useWithPeriod();

  return (
    <>
      {/* Laptop: one row per business, its KPIs across. */}
      <div className="hidden lg:block">
        <div className="grid grid-cols-[210px_184px_1fr] border-b border-mist-200 text-[11px] text-ink-muted">
          <span className="px-5 pt-3 pb-2 font-semibold tracking-[0.12em] uppercase">Business</span>
          <span className="px-2 pt-3 pb-2 font-semibold tracking-[0.12em] uppercase">Score</span>
          <span className="px-3 pt-3 pb-2 font-semibold tracking-[0.12em] uppercase">Its KPIs</span>
        </div>
        <ul className="divide-y divide-mist-200">
          {rows.map(({ company, s, prev }) => {
            return (
              <li key={company.id} className="grid grid-cols-[210px_184px_1fr] items-start">
                <div className="px-5 py-4">
                  <Link to={withPeriod(`/c/${company.slug}`)} className="group flex items-center gap-2.5">
                    <CompanyLogo slug={company.slug} name={company.name} className="size-9" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink group-hover:text-brand-700 group-hover:underline">{company.name}</span>
                      <span className="block truncate text-xs text-ink-muted">{scorecardFor(data, company.id).scorecard?.name ?? "KPI scorecard"}</span>
                    </span>
                  </Link>
                </div>
                <div className="px-2 py-4">
                  <ScoreBlock s={s} prev={prev} data={data} company={company} range={range} />
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-x-1.5 gap-y-2 py-3 pr-4 pl-3">
                  {kpisOf(s).map(({ m }) => (
                    <div key={m.def.code} className="min-w-0">
                      <Cell m={m} onOpen={() => drill.kpi(company.slug, m.def.code)} />
                      <p className="mt-1 line-clamp-2 text-center text-[11px] leading-tight text-ink-muted" title={m.def.name}>
                        {m.def.name}
                      </p>
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Phone and tablet: one block per business, its KPIs three to a row. */}
      <ul className="divide-y divide-mist-200 lg:hidden">
        {rows.map(({ company, s }) => (
          <li key={company.id} className="px-4 py-4">
            <Link to={withPeriod(`/c/${company.slug}`)} className="mb-3 flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <CompanyLogo slug={company.slug} name={company.name} className="size-8" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{company.name}</span>
                  <span className="block text-xs text-ink-muted">{kpisOf(s).length} KPIs</span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className={cn("size-2 rounded-full", dot[s.status])} aria-hidden />
                <span className="font-display text-xl tabular-nums">{s.score == null ? "—" : s.score.toFixed(1)}</span>
                <ArrowRight className="size-4 text-ink-muted" />
              </span>
            </Link>
            <div className="grid grid-cols-3 gap-x-1.5 gap-y-2">
              {kpisOf(s).map(({ m }) => (
                <div key={m.def.code} className="min-w-0">
                  <Cell m={m} compact onOpen={() => drill.kpi(company.slug, m.def.code)} />
                  <p className="mt-1 line-clamp-2 text-center text-[11px] leading-tight text-ink-muted">{m.def.name}</p>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

interface Drop {
  company: Company;
  category: CategoryResult;
  now: MeasureResult;
  before: MeasureResult;
  /** How much worse, as a share of where it was (0.12 = 12% worse); points for percentages. */
  worse: number;
}

/**
 * The KPIs that went the wrong way against the period before: down for most,
 * up for the lower-is-better ones (accidents, spending), further from the aim
 * for a band. Peso amounts are left out while the month is still running,
 * because part of a month always reads as a fall.
 */
/** How many KPIs have a figure both now and in the period before (what "Needs attention" can compare). */
function comparable(rows: Row[], running: boolean) {
  let n = 0;
  for (const { s, prev } of rows)
    for (const category of s.categories)
      for (const now of category.measures) {
        if (!now.applicable || now.actual == null || (running && now.def.unit === "php")) continue;
        const before = prev.categories.flatMap((c) => c.measures).find((m) => m.def.code === now.def.code);
        if (before && before.actual != null) n++;
      }
  return n;
}

function drops(rows: Row[], running: boolean): Drop[] {
  const out: Drop[] = [];
  for (const { company, s, prev } of rows)
    for (const category of s.categories)
      for (const now of category.measures) {
        if (!now.applicable || now.actual == null) continue;
        if (running && now.def.unit === "php") continue;
        const before = prev.categories.flatMap((c) => c.measures).find((m) => m.def.code === now.def.code);
        if (!before || before.actual == null) continue;
        const a = now.actual;
        const b = before.actual;
        let delta: number; // > 0 = worse
        if (now.def.direction === "lower") delta = a - b;
        else if (now.def.direction === "band") delta = Math.abs(a - (now.target ?? 0)) - Math.abs(b - (before.target ?? 0));
        else delta = b - a;
        if (delta <= 0) continue;
        const worse = now.def.unit === "pct" ? delta / 100 : b ? delta / Math.abs(b) : delta;
        if (worse < 0.005) continue;
        out.push({ company, category, now, before, worse });
      }
  return out.sort((x, y) => y.worse - x.worse);
}

function Attention({ rows, vs, running }: { rows: Row[]; vs: string; running: boolean }) {
  const drill = useDrill();
  const items = drops(rows, running).slice(0, 10);
  const compared = comparable(rows, running);

  return (
    <Card>
      <CardHeader title="Needs attention" description={`The KPIs that went the wrong way against ${vs}, the biggest fall first.`} />
      {items.length ? (
        <ul className="divide-y divide-mist-200">
          {items.map(({ company, now, before }) => {
            const pts = now.def.unit === "pct";
            const diff = pts ? now.actual! - before.actual! : before.actual ? ((now.actual! - before.actual) / Math.abs(before.actual)) * 100 : 0;
            return (
              <li key={`${company.id}:${now.def.code}`}>
                <button
                  type="button"
                  onClick={() => drill.kpi(company.slug, now.def.code)}
                  className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-mist-50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{now.def.name}</span>
                    <span className="block truncate text-xs text-ink-muted">
                      {company.name} · {unitValue(now.actual, now.def.unit)}, was {unitValue(before.actual, now.def.unit)}
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-[15px] text-off tabular-nums">
                    {diff >= 0 ? "▲" : "▼"} {Math.abs(diff).toFixed(pts ? 1 : 0)}
                    {pts ? " pts" : "%"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : compared ? (
        <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-muted">
          <CheckCircle2 className="size-4 text-good" /> None of the {compared} KPIs with figures in both periods went the wrong way against {vs}.
        </p>
      ) : (
        <p className="px-5 py-6 text-sm text-ink-muted">Nothing to compare: no scorecard KPI has a figure both now and {vs}.</p>
      )}
    </Card>
  );
}

function valueVsTarget(m: MeasureResult) {
  const v = unitValue(m.actual, m.def.unit);
  if (m.def.direction === "band") return `${v}, aim within ±${unitValue(m.def.band, m.def.unit)}`;
  return `${v} vs ${unitValue(m.target, m.def.unit)} target`;
}
