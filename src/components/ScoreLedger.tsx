import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, FileSpreadsheet, RefreshCw } from "lucide-react";
import { scorecardFor, type BoardData, type Company, type Range } from "../lib/board";
import { ORIGINAL_SCORECARDS, ORIGINAL_SOURCE, type OriginalScorecard } from "../lib/original-scorecards";
import { statusOf, type CategoryResult, type CompanyScore, type MeasureResult } from "../lib/scoring";
import { pctText, money, prettyDateTime, unitValue } from "../lib/format";
import { cn } from "../lib/utils";
import { StatusBadge } from "./ui";
import { rangeNoun, useWithPeriod } from "./board-bits";
import { howWorkedOut } from "./Drilldown";
import { PENDING_RULES } from "../lib/pending-rules";

/*
 * The scorecard as a ledger: the company's own rows, word for word from the
 * sheet they sent, with this period's result beside each, and under each row
 * (click to open) exactly where its points came from — the figure, what it
 * was worked out from, the target, the % of target, the points, and who or
 * what supplied it. Nothing here is the board's opinion: it is their criteria
 * applied to their figures, and it says so.
 */

const dot = { on: "bg-good", watch: "bg-watch", off: "bg-off", none: "bg-mist-300" } as const;
const tone = { on: "text-good", watch: "text-watch", off: "text-off", none: "text-ink-muted" } as const;
const pct = (a: number | null) => (a == null ? null : a * 100);
const fmt1 = (n: number) => n.toFixed(n >= 10 || Number.isInteger(n) ? 1 : 2);

/** Their wording for a category, matched by position (the board's categories were built from these rows, in order). */
function originalRow(original: OriginalScorecard | null, cats: CategoryResult[], c: CategoryResult) {
  if (!original || original.rows.length !== cats.length) return null;
  return original.rows[cats.indexOf(c)] ?? null;
}

export function originalFor(data: BoardData, companyId: string) {
  return ORIGINAL_SCORECARDS[scorecardFor(data, companyId).scorecard?.code ?? ""] ?? null;
}

/** "Earned 41.2 of the 50 weight points that have a figure, so 41.2 ÷ 50 × 100 = 82.4." */
export function scoreSentence(s: CompanyScore) {
  const earned = s.categories.reduce((a, c) => a + (c.points ?? 0), 0);
  const reportedWeight = s.categories.filter((c) => c.points != null).reduce((a, c) => a + Number(c.def.weight), 0);
  const totalWeight = s.categories.filter((c) => c.applicable).reduce((a, c) => a + Number(c.def.weight), 0);
  if (s.score == null) return null;
  return reportedWeight < totalWeight
    ? `Earned ${fmt1(earned)} of the ${reportedWeight} weight points that have a figure (${totalWeight - reportedWeight} have none yet and are left out, not counted as zero), so the score is ${fmt1(earned)} ÷ ${reportedWeight} × 100 = ${s.score.toFixed(1)}.`
    : `Earned ${fmt1(earned)} of ${totalWeight} weight points, so the score is ${s.score.toFixed(1)}.`;
}

function targetText(m: MeasureResult) {
  if (m.def.direction === "band") return `within ±${unitValue(m.def.band, m.def.unit)} of ${unitValue(m.target ?? 0, m.def.unit)}`;
  if (m.target == null) return null;
  return `${m.def.direction === "lower" ? "at most" : "at least"} ${unitValue(m.target, m.def.unit, { full: true })}`;
}

/** Where a figure came from, in a line. */
function provenance(m: MeasureResult) {
  const r = m.row;
  if (!r) return null;
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const months = Number(d.months_reported ?? 1);
  const when = prettyDateTime(r.updated_at);
  const span = months > 1 ? ` · ${months} months added up` : "";
  if (r.source === "system") return `Synced from ${typeof d.origin === "string" ? d.origin : "the business's own system"} · last ${when}${span}`;
  if (r.source === "sheet" && typeof d.origin === "string")
    return `From the books: ${d.origin}${typeof d.cell === "string" ? `, cell ${d.cell}` : ""}${span}`;
  if (r.source === "sheet") return `From the business's sheet · ${when}${span}`;
  return `Typed in by the team · ${when}${span}${r.note ? ` · note: “${r.note}”` : ""}`;
}

/** The arithmetic for one measure: % of target → share of the category's points. */
function mathLine(c: CategoryResult, m: MeasureResult) {
  if (m.attainment == null) return null;
  const scored = c.measures.filter((x) => x.attainment != null).length;
  const w = Number(c.def.weight);
  const raw =
    m.def.direction === "higher" && m.target ? (m.actual! / m.target) * 100 : m.def.direction === "lower" && m.actual ? (m.target! / m.actual) * 100 : null;
  const capped = raw != null && raw > 100.05 ? ` (${raw.toFixed(1)}%, capped at 100)` : "";
  const share = scored > 1 ? ` × ${w} ÷ ${scored} measures` : ` × ${w}`;
  return `${(m.attainment * 100).toFixed(1)}% of target${capped}${share} = ${fmt1((m.attainment * w) / scored)} pts`;
}

function Evidence({ m }: { m: MeasureResult }) {
  const breakdowns = (((m.row?.detail as { breakdowns?: { title: string; unit: "php" | "pct"; rows: { label: string; value: number }[] }[] } | null)
    ?.breakdowns ?? []) as { title: string; unit: "php" | "pct"; rows: { label: string; value: number }[] }[]).filter((b) => b.rows.length);
  if (!breakdowns.length) return null;
  return (
    <div className="mt-2 grid gap-3 sm:grid-cols-2">
      {breakdowns.map((b) => (
        <div key={b.title} className="min-w-0">
          <p className="mb-1 text-[10px] font-semibold tracking-[0.12em] text-ink-muted uppercase">{b.title}</p>
          <ul className="space-y-0.5 text-xs">
            {b.rows.slice(0, 6).map((r) => (
              <li key={r.label} className="flex justify-between gap-3">
                <span className="truncate text-ink-soft">{r.label}</span>
                <span className="shrink-0 text-ink tabular-nums">{b.unit === "php" ? money(r.value) : `${r.value}%`}</span>
              </li>
            ))}
            {b.rows.length > 6 && <li className="text-ink-muted">+ {b.rows.length - 6} more</li>}
          </ul>
        </div>
      ))}
    </div>
  );
}

function MeasureDetail({ c, m, range, lit = false }: { c: CategoryResult; m: MeasureResult; range: Range; lit?: boolean }) {
  const status = statusOf(pct(m.attainment));
  const target = targetText(m);
  const how = howWorkedOut(m);
  const math = mathLine(c, m);
  const from = provenance(m);
  if (!m.applicable)
    return (
      <li data-measure={m.def.code} className={cn("py-3 text-xs text-ink-muted", lit && litClass)}>
        <span className="font-medium text-ink-soft">{m.def.name}</span> — doesn't apply to this business, so it is left out.
      </li>
    );
  return (
    <li data-measure={m.def.code} className={cn("scroll-mt-24 py-3 transition-[background-color,box-shadow] duration-700", lit && litClass)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 text-[13px] font-medium text-ink">
          {m.def.name}
          {m.source === "system" && (
            <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-1.5 py-px align-middle text-[10px] font-semibold tracking-wide text-brand-700 uppercase">
              <RefreshCw className="size-2.5" /> Synced
            </span>
          )}
        </p>
        {m.actual != null && <StatusBadge status={status} label={`${pctText(pct(m.attainment) ?? 0)} of target`} />}
      </div>
      {m.actual == null && PENDING_RULES[m.def.code] ? (
        <p className="mt-1 text-xs text-watch">{PENDING_RULES[m.def.code]}</p>
      ) : m.actual == null ? (
        <p className="mt-1 text-xs text-ink-muted">
          No figure for {rangeNoun(range)}{target ? ` (target ${target})` : ""} — left out of the score, not counted as zero.
        </p>
      ) : (
        <dl className="mt-1.5 grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-ink-muted">Result</dt>
          <dd className="text-ink tabular-nums">{unitValue(m.actual, m.def.unit, { full: true })}</dd>
          {how && (
            <>
              <dt className="text-ink-muted">Worked out from</dt>
              <dd className="text-ink-soft">{how}</dd>
            </>
          )}
          <dt className="text-ink-muted">Target</dt>
          <dd className="text-ink-soft tabular-nums">{target ?? "No approved target yet, so it can't be scored"}</dd>
          {math && (
            <>
              <dt className="text-ink-muted">Points</dt>
              <dd className="text-ink-soft tabular-nums">{math}</dd>
            </>
          )}
          {from && (
            <>
              <dt className="text-ink-muted">Source</dt>
              <dd className="text-ink-soft">{from}</dd>
            </>
          )}
        </dl>
      )}
      <Evidence m={m} />
    </li>
  );
}

function ResultCell({ c }: { c: CategoryResult }) {
  const status = statusOf(pct(c.attainment));
  if (!c.applicable) return <span className="text-xs text-ink-muted">Doesn't apply</span>;
  if (c.attainment == null) return <span className="text-xs text-ink-muted">No figure yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[13px] font-medium tabular-nums", tone[status])}>
      <span className={cn("size-2 rounded-full", dot[status])} aria-hidden />
      {pctText(c.attainment * 100)} of target
    </span>
  );
}

function Earned({ c }: { c: CategoryResult }) {
  return (
    <span className="tabular-nums">
      {c.points == null ? (
        <span className="text-ink-muted">—</span>
      ) : (
        <span className="font-display text-[15px] font-medium text-ink">{fmt1(c.points)}</span>
      )}
      <span className="text-xs text-ink-muted"> / {Number(c.def.weight)}</span>
    </span>
  );
}

/** How a measure someone clicked through to stands out for a few seconds. */
const litClass = "-mx-3 rounded-xl bg-brand-50 px-3 ring-2 ring-brand-700/40";

/**
 * The ledger itself. `openAll` starts every row with a figure open (the score's own page);
 * otherwise rows open one by one, like Team → Performance in Malaya.
 */
export function ScoreLedger({
  data,
  company,
  s,
  range,
  openAll = false,
  highlight = null,
}: {
  data: BoardData;
  company: Company;
  s: CompanyScore;
  range: Range;
  openAll?: boolean;
  /** A measure code clicked on the board: its row opens, the page scrolls to it and it lights up. */
  highlight?: string | null;
}) {
  const original = originalFor(data, company.id);
  const target = highlight ? s.categories.find((c) => c.measures.some((m) => m.def.code === highlight)) : undefined;
  const [open, setOpen] = useState<Set<string>>(
    () => new Set([...(openAll ? s.categories.filter((c) => c.points != null).map((c) => c.def.code) : []), ...(target ? [target.def.code] : [])]),
  );
  const [lit, setLit] = useState<string | null>(target ? highlight : null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!target || !highlight) return;
    setOpen((cur) => (cur.has(target.def.code) ? cur : new Set([...cur, target.def.code])));
    setLit(highlight);
    // The laptop table and the phone list are both in the page; scroll to the one showing.
    const id = requestAnimationFrame(() => {
      const el = [...(box.current?.querySelectorAll<HTMLElement>(`[data-measure="${highlight}"]`) ?? [])].find((x) => x.offsetParent !== null);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const t = setTimeout(() => setLit(null), 4000);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(t);
    };
  }, [highlight]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (code: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  const allOpen = open.size === s.categories.length;
  const withPeriod = useWithPeriod();
  const reportedWeight = s.categories.filter((c) => c.points != null).reduce((a, c) => a + Number(c.def.weight), 0);
  const earned = s.categories.reduce((a, c) => a + (c.points ?? 0), 0);

  const detail = (c: CategoryResult): ReactNode => (
    <div className="border-l-2 border-brand-700/25 pl-4">
      <ul className="divide-y divide-mist-200">
        {c.measures.map((m) => (
          <MeasureDetail key={m.def.code} c={c} m={m} range={range} lit={lit === m.def.code} />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mist-200 pt-2.5 pb-0.5 text-xs">
        <span className="text-ink-muted">
          {c.points == null
            ? "This row earns nothing and costs nothing until a figure is in."
            : c.measures.filter((m) => m.attainment != null).length > 1
              ? `Row = average of its measures: ${Math.round((c.attainment ?? 0) * 100)}% × weight ${Number(c.def.weight)} = ${fmt1(c.points)} pts`
              : `Row = ${Math.round((c.attainment ?? 0) * 100)}% × weight ${Number(c.def.weight)} = ${fmt1(c.points)} pts`}
        </span>
        <Link to={withPeriod(`/c/${company.slug}/kpi/${c.def.code}`)} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
          Month by month <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );

  return (
    <div ref={box}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-5 py-2.5 text-xs text-ink-muted">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <FileSpreadsheet className="size-3.5 shrink-0 text-brand-700" />
          {original ? (
            <span className="min-w-0">
              KPI areas, weights and targets word for word from the “{original.tab}” tab of {ORIGINAL_SOURCE}
            </span>
          ) : (
            <span>KPI areas, weights and targets from the approved scorecard</span>
          )}
        </span>
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(s.categories.map((c) => c.def.code)))}
          className="cursor-pointer font-medium text-brand-700 hover:underline"
        >
          {allOpen ? "Close all rows" : "Open every row"}
        </button>
      </div>

      {/* Laptop */}
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="sticky top-(--pin) z-10 bg-mist-50 text-[11px] tracking-[0.12em] text-ink-muted uppercase shadow-[0_1px_0_var(--color-mist-200)]">
          <tr>
            <th className="w-11 py-2.5 pr-1 pl-5" />
            <th className="py-2.5 pr-3 font-semibold">KPI / performance area</th>
            <th className="px-3 py-2.5 text-right font-semibold">Weight</th>
            <th className="px-3 py-2.5 font-semibold">Performance target</th>
            <th className="px-3 py-2.5 font-semibold">Result</th>
            <th className="px-5 py-2.5 text-right font-semibold">Earned</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-mist-200">
          {s.categories.map((c) => {
            const o = originalRow(original, s.categories, c);
            const isOpen = open.has(c.def.code);
            return (
              <Fragment key={c.def.code}>
                <tr
                  onClick={() => toggle(c.def.code)}
                  aria-expanded={isOpen}
                  className={cn("cursor-pointer align-top transition-colors hover:bg-mist-50", isOpen && "border-b-0 bg-mist-50/70", !c.applicable && "opacity-60")}
                >
                  <td className="py-3.5 pr-1 pl-5">
                    <ChevronRight className={cn("size-4 text-ink-muted transition-transform", isOpen && "rotate-90")} />
                  </td>
                  <td className="py-3.5 pr-3 font-medium text-ink">{o?.area ?? c.def.name}</td>
                  <td className="px-3 py-3.5 text-right text-ink-soft tabular-nums">{o?.weight ?? Number(c.def.weight)}%</td>
                  <td className="max-w-[340px] px-3 py-3.5 text-[13px] leading-snug text-ink-soft">{o?.target ?? c.def.target_text}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap">
                    <ResultCell c={c} />
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <Earned c={c} />
                  </td>
                </tr>
                {isOpen && (
                  <tr className="bg-mist-50/70">
                    <td />
                    <td colSpan={5} className="pt-1 pr-5 pb-5">
                      {detail(c)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 border-mist-200 bg-mist-50">
          <tr>
            <td />
            <td className="py-3 pr-3 font-semibold text-ink">Total</td>
            <td className="px-3 py-3 text-right font-semibold tabular-nums">100%</td>
            <td className="px-3 py-3 text-xs text-ink-muted" colSpan={2}>
              {reportedWeight > 0 ? `${fmt1(earned)} earned ÷ ${reportedWeight} weight with a figure × 100` : `No figures for ${rangeNoun(range)}`}
            </td>
            <td className="px-5 py-3 text-right whitespace-nowrap">
              <span className="font-display text-lg font-medium tabular-nums">{s.score == null ? "—" : s.score.toFixed(1)}</span>
              <span className="text-xs text-ink-muted"> / 100</span>
            </td>
          </tr>
        </tfoot>
      </table>

      {/* Phone */}
      <ul className="divide-y divide-mist-200 md:hidden">
        {s.categories.map((c) => {
          const o = originalRow(original, s.categories, c);
          const isOpen = open.has(c.def.code);
          return (
            <li key={c.def.code} className={cn(isOpen && "bg-mist-50/70")}>
              <button type="button" onClick={() => toggle(c.def.code)} aria-expanded={isOpen} className="flex w-full cursor-pointer items-start gap-2 px-4 py-3.5 text-left">
                <ChevronRight className={cn("mt-0.5 size-4 shrink-0 text-ink-muted transition-transform", isOpen && "rotate-90")} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{o?.area ?? c.def.name}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-muted">
                    Weight {o?.weight ?? Number(c.def.weight)}% · {o?.target ?? c.def.target_text}
                  </span>
                  <span className="mt-1.5 block">
                    <ResultCell c={c} />
                  </span>
                </span>
                <span className="shrink-0">
                  <Earned c={c} />
                </span>
              </button>
              {isOpen && <div className="pr-4 pb-4 pl-10">{detail(c)}</div>}
            </li>
          );
        })}
        <li className="flex items-center justify-between bg-mist-50 px-4 py-3">
          <span className="font-semibold">Total</span>
          <span>
            <span className="font-display text-lg font-medium tabular-nums">{s.score == null ? "—" : s.score.toFixed(1)}</span>
            <span className="text-xs text-ink-muted"> / 100</span>
          </span>
        </li>
      </ul>

      {original?.notes && (
        <ul className="space-y-1 border-t border-mist-200 px-5 py-3 text-xs text-ink-soft">
          {original.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
