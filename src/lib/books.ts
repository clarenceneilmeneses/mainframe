import type { BoardData } from "./board";
import { targetFor } from "./scoring";

/**
 * Headline figures whose approved target is a scorecard measure's (the Targets
 * page), so the board and the scorecard can never judge one number against
 * two targets. Business slug → headline code → scorecard measure code.
 */
export const TARGET_FROM_SCORECARD: Record<string, Record<string, string>> = {
  "nam-trading": { sales: "tr_sales_vs_target" },
};
let scorecardTargets = new Map<string, (period: string) => number | null>();

/** The approved target a headline figure takes from the scorecard, if it is wired to one. */
export function scorecardTarget(slug: string, code: string): ((period: string) => number | null) | null {
  return scorecardTargets.get(`${slug}:${code}`) ?? null;
}

/*
 * Each business's real monthly figures. Two sources, both from the database
 * through board_data() (so only members and view-link holders ever get them):
 *  - the businesses' own income-statement workbooks, read by
 *    scripts/import-books.mjs into company_books (supabase/04_books.sql);
 *  - NAM Supply's own system, synced into its scorecard results
 *    (scripts/sync-nam-supply.mjs): sales, and gross income from the margin.
 * A month with no figure shows nothing; there are no made-up figures anywhere.
 *
 * Where a workbook could be read two ways the importer picked one; `notes`
 * says which, and the board shows them as "To confirm".
 */

export interface BookCustomer {
  revenue: number;
  income: number;
}

export interface BookMonth {
  sales?: number | null;
  gross_income?: number | null;
  net_income?: number | null;
  po_income?: number | null;
  gross_margin?: number | null;
  headcount?: number | null;
  working_days?: number | null;
  customers: Record<string, BookCustomer>;
  headcount_by_client?: Record<string, number>;
  /** The Excel cell(s) each figure was read from, e.g. "'IS 2025'!F338". */
  cells?: Record<string, string>;
}

/** How one figure is read from the workbook. */
export interface BookSource {
  code: string;
  sheet: string;
  how: string;
}

/** One sheet of the workbook and the dates it covers. */
export interface BookSheet {
  sheet: string;
  covers: string;
  used?: boolean;
  note?: string;
}

export interface BookBusiness {
  file: string;
  months: Record<string, BookMonth>;
  /** Monthly targets, by figure code: one for every month, or four (a month's target in Q1–Q4). A figure without one has no target. */
  targets: Record<string, number | number[]>;
  notes: string[];
  /** Targets in `targets` still waiting for the owner's approval: shown, never scored. */
  unconfirmed_targets?: string[];
  sources?: BookSource[];
  inventory?: BookSheet[];
}

export const NOT_ITEMISED = "Not itemised";
export const NOT_SPLIT = "Not broken down";
const OTHER_CUSTOMERS = "Other customers";

let BOOKS: Record<string, BookBusiness> = {};
const spans = new Map<string, { first: string; last: string } | null>();
const customerLists = new Map<string, string[]>();

const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** NAM Supply's months from its synced results: sales, gross income (from the margin's detail), its biggest clients. */
function fromSync(data: BoardData, slug: string): BookBusiness | null {
  const company = data.companies.find((c) => c.slug === slug);
  if (!company) return null;
  const rows = data.actuals.filter((a) => a.company_id === company.id);
  const sales = rows.filter((a) => a.measure_code === "sales_vs_target");
  if (!sales.length) return null;
  const months: Record<string, BookMonth> = {};
  for (const s of sales) {
    const amount = num(s.actual);
    if (amount == null) continue;
    const gm = rows.find((a) => a.measure_code === "gross_margin" && a.period === s.period);
    const detail = (gm?.detail ?? {}) as { income?: unknown };
    const income = num(detail.income);
    const rate = income != null && amount ? income / amount : null;
    const customers: Record<string, BookCustomer> = {};
    const top = ((s.detail as { breakdowns?: { title: string; rows: { label: string; value: number }[] }[] } | null)?.breakdowns ?? []).find((b) => /client/i.test(b.title));
    let listed = 0;
    for (const r of top?.rows ?? []) {
      const v = num(r.value) ?? 0;
      listed += v;
      customers[r.label] = { revenue: v, income: rate != null ? v * rate : 0 };
    }
    if (amount - listed > 0.5) customers[top ? OTHER_CUSTOMERS : NOT_ITEMISED] = { revenue: amount - listed, income: rate != null ? (amount - listed) * rate : 0 };
    months[s.period] = { sales: amount, gross_income: income, gross_margin: num(gm?.actual), customers };
  }
  const target = num(data.companyMeasures.find((cm) => cm.company_id === company.id && cm.measure_code === "sales_vs_target")?.target);
  return {
    file: "NAM Supply's own system",
    months,
    targets: target != null ? { sales: target } : {},
    notes: [
      "Synced from NAM Supply's own sales system: gross sales and gross income (from the gross margin). It keeps no net income, so that figure stays empty until NAM Supply sends its income statement.",
    ],
  };
}

/** Called with every board load: the books, plus the synced months for a business that has no books. */
export function setBooks(data: BoardData) {
  const next: Record<string, BookBusiness> = { ...((data.books ?? {}) as Record<string, BookBusiness>) };
  for (const c of data.companies) {
    if (next[c.slug]) continue;
    const synced = fromSync(data, c.slug);
    if (synced) next[c.slug] = synced;
  }
  BOOKS = next;
  scorecardTargets = new Map();
  for (const [slug, map] of Object.entries(TARGET_FROM_SCORECARD)) {
    const company = data.companies.find((c) => c.slug === slug);
    if (!company) continue;
    for (const [code, measure] of Object.entries(map)) {
      const cm = data.companyMeasures.find((x) => x.company_id === company.id && x.measure_code === measure);
      const def = data.measures.find((m) => m.code === measure);
      // The scorecard's own rule (targetFor): a target typed in with that month's
      // result first, then the quarter's, the standing one, the default.
      const rows = data.actuals.filter((r) => r.company_id === company.id && r.measure_code === measure);
      scorecardTargets.set(`${slug}:${code}`, (period) => {
        if (!def || (cm && cm.applicable === false)) return null;
        const t = targetFor(def, cm, rows.find((r) => r.period === period) ?? null, period);
        return t == null ? null : Number(t);
      });
    }
  }
  spans.clear();
  customerLists.clear();
}

export function bookOf(slug: string): BookBusiness | null {
  return BOOKS[slug] ?? null;
}

/** The first and last month a business has figures for. */
export function bookSpan(slug: string) {
  if (spans.has(slug)) return spans.get(slug)!;
  const b = bookOf(slug);
  const ps = b ? Object.keys(b.months).sort() : [];
  const s = ps.length ? { first: ps[0], last: ps[ps.length - 1] } : null;
  spans.set(slug, s);
  return s;
}

/** The first and last month any business has figures for. */
export function allSpan() {
  const ss = Object.keys(BOOKS)
    .map(bookSpan)
    .filter((s): s is { first: string; last: string } => s != null);
  if (!ss.length) return null;
  return { first: ss.map((s) => s.first).sort()[0], last: ss.map((s) => s.last).sort().reverse()[0] };
}

/** Every business slug with figures. */
export function slugsWithBooks() {
  return Object.keys(BOOKS);
}

export function bookMonth(slug: string, period: string): BookMonth | null {
  return bookOf(slug)?.months[period] ?? null;
}

/** A figure from the books: the month's own value, or worked out (gross margin) when it has none. */
export function bookFigure(m: BookMonth, code: string): number | null {
  const v = (m as unknown as Record<string, unknown>)[code];
  if (typeof v === "number") return v;
  if (code === "gross_margin" && m.sales && m.gross_income != null) return Math.round((m.gross_income / m.sales) * 1000) / 10;
  return null;
}

/** A business's customers (or clients), biggest first over everything on record. */
export function customersOf(slug: string): string[] {
  const hit = customerLists.get(slug);
  if (hit) return hit;
  const sums = new Map<string, number>();
  for (const m of Object.values(bookOf(slug)?.months ?? {}))
    for (const [name, c] of Object.entries(m.customers)) sums.set(name, (sums.get(name) ?? 0) + c.revenue);
  const list = [...sums].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  customerLists.set(slug, list);
  return list;
}

/** Does any of these businesses have a figure in any of these months? */
export function anyFigures(slugs: string[], months: string[]) {
  return slugs.some((s) => months.some((p) => bookMonth(s, p) != null));
}
