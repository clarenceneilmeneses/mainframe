import { format, parseISO, subMonths, subYears } from "date-fns";
import { HEADLINES, headlineMonth } from "./headlines";
import { NOT_SPLIT, bookMonth, customersOf } from "./books";
import { isShown } from "./hidden";

/*
 * The charts' figures: revenue and income by business × customer × month,
 * straight from each business's books (src/lib/books.ts), and ALM's people.
 * The books don't split by product line, type of work or role, so every fact
 * carries one line, "Not broken down".
 */

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export interface Biz {
  slug: string;
  name: string;
  /** Categorical slot, fixed per business so a filter never repaints the others. */
  color: string;
  customerNoun: string;
  lineNoun: string;
  /** Customers on record, biggest first. */
  readonly customers: string[];
  readonly lines: string[];
}

function biz(slug: string, name: string, color: string, customerNoun: string, lineNoun: string): Biz {
  return {
    slug,
    name,
    color,
    customerNoun,
    lineNoun,
    get customers() {
      return customersOf(slug);
    },
    lines: [NOT_SPLIT],
  };
}

/** Validated categorical order (dataviz validator, light surface): NAM blue, orange, aqua, violet. */
export const BIZ: Biz[] = [
  biz("nam-builders", "NAM Builders", "#1d5ba4", "Client", "Type of work"),
  biz("nam-trading", "NAM OPC", "#eb6834", "Customer", "Product line"),
  biz("nam-supply", "NAM Supply", "#1baf7a", "Customer", "Product line"),
  biz("alm-management", "ALM Management", "#6250d6", "Client", "Role"),
].filter((b) => isShown(b.slug));

/** Five more slots for parts of a whole; the sixth part folds into grey. */
export const PART_COLORS = ["#1d5ba4", "#eb6834", "#1baf7a", "#6250d6", "#e87ba4"];
export const OTHER_COLOR = "#b4b9c2";
/** An ordinal blue ramp for ordered stages: step 250 → 700, so the lightest still shows on white. */
export const ORDINAL = ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#0d366b"];

export const bizBySlug = (slug: string | null | undefined) => BIZ.find((b) => b.slug === slug) ?? null;
export const isOther = (label: string) => label === "Everything else" || label === "Other sites" || label === "Other customers";

// ---------------------------------------------------------------------------
// Revenue and income by customer × month
// ---------------------------------------------------------------------------

export interface Fact {
  biz: string;
  month: string;
  customer: string;
  line: string;
  revenue: number;
  income: number;
  /** Net income: gross income less the indirect costs, spread like gross income. */
  net: number;
}

const defOf = (slug: string, code: string) => HEADLINES.find((h) => h.slug === slug)?.figures.find((f) => f.code === code) ?? null;

function factsFor(b: Biz, month: string): Fact[] {
  const book = bookMonth(b.slug, month);
  if (!book) return [];
  const incDef = defOf(b.slug, "gross_income");
  const netDef = defOf(b.slug, "net_income");
  const inc = incDef ? headlineMonth(b.slug, incDef, month) : null;
  const net = netDef ? headlineMonth(b.slug, netDef, month) : null;
  return Object.entries(book.customers).map(([customer, c]) => ({
    biz: b.slug,
    month,
    customer,
    line: NOT_SPLIT,
    revenue: c.revenue,
    income: c.income,
    // Net income spread like gross income, so the customers add up to the month's net.
    net: inc && net != null ? (net * c.income) / inc : 0,
  }));
}

/**
 * Whether a business has this measure for any of these months. Facts carry
 * net income as 0 when the business never reported it (NAM Supply's sync has
 * sales but no net), so a chart must ask this before showing a ₱0 bar.
 */
export function reported(slug: string, measure: Measure, months: string[]) {
  if (!months.some((m) => factsFor(BIZ.find((b) => b.slug === slug)!, m).length)) return false;
  if (measure !== "net") return true;
  const def = defOf(slug, "net_income");
  return def != null && months.some((m) => headlineMonth(slug, def, m) != null);
}

/** What a money chart adds up: gross sales, gross income or net income. */
export type Measure = "revenue" | "income" | "net";

export const MEASURES: { value: Measure; label: string }[] = [
  { value: "revenue", label: "Gross sales" },
  { value: "income", label: "Gross income" },
  { value: "net", label: "Net income" },
];

export const measureLabel = (m: Measure) => MEASURES.find((x) => x.value === m)?.label ?? m;

export interface Filter {
  biz?: string | null;
  customer?: string | null;
  /** Several customers (or lines) at once, from a chart's own filter; empty or missing = all. */
  customers?: string[] | null;
  lines?: string[] | null;
  line?: string | null;
}

export function facts(months: string[], f: Filter = {}): Fact[] {
  const bizes = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;
  const out: Fact[] = [];
  for (const b of bizes)
    for (const m of months)
      for (const x of factsFor(b, m)) {
        if (f.customer && x.customer !== f.customer) continue;
        if (f.line && x.line !== f.line) continue;
        if (f.customers?.length && !f.customers.includes(x.customer)) continue;
        if (f.lines?.length && !f.lines.includes(x.line)) continue;
        out.push(x);
      }
  return out;
}

export function total(rows: Fact[], key: Measure) {
  return rows.reduce((a, r) => a + r[key], 0);
}

/** Adds up a measure by one dimension, biggest first, "Everything else" last. */
export function sumBy(rows: Fact[], dim: "biz" | "customer" | "line", key: Measure) {
  const m = new Map<string, number>();
  rows.forEach((r) => m.set(r[dim], (m.get(r[dim]) ?? 0) + r[key]));
  const list = [...m].map(([label, value]) => ({ label, value }));
  return [...list.filter((x) => !isOther(x.label)).sort((a, b) => b.value - a.value), ...list.filter((x) => isOther(x.label))];
}

/** The biggest `n`, with the rest folded into "Everything else" so a list stays short. */
export function topN(rows: { label: string; value: number }[], n = 8) {
  const named = rows.filter((r) => !isOther(r.label)).sort((a, b) => b.value - a.value);
  const rest = named.slice(n).reduce((a, r) => a + r.value, 0) + rows.filter((r) => isOther(r.label)).reduce((a, r) => a + r.value, 0);
  return rest > 0 ? [...named.slice(0, n), { label: "Everything else", value: rest }] : named.slice(0, n);
}

/** A total, or null when the months have no figures. */
export function totalOrNull(rows: Fact[], key: Measure) {
  return rows.length ? total(rows, key) : null;
}

/** Gross income as a share of gross sales, by one dimension. */
export function marginBy(rows: Fact[], dim: "biz" | "customer" | "line") {
  const rev = new Map(sumBy(rows, dim, "revenue").map((r) => [r.label, r.value]));
  return sumBy(rows, dim, "income")
    .map((r) => ({ label: r.label, value: rev.get(r.label) ? (r.value / rev.get(r.label)!) * 100 : 0, revenue: rev.get(r.label) ?? 0 }))
    .sort((a, b) => b.value - a.value);
}

export function yearAgo(month: string) {
  return iso(subYears(parseISO(month), 1));
}

export function lastNMonths(to: string, n: number) {
  return Array.from({ length: n }, (_, i) => iso(subMonths(parseISO(to), n - 1 - i)));
}

// ---------------------------------------------------------------------------
// People (ALM Management's manpower)
// ---------------------------------------------------------------------------

/** Month-end headcount and where the people are, from ALM's books; null without a figure. */
export function headcount(month: string) {
  const book = bookMonth("alm-management", month);
  if (book?.headcount == null) return null;
  const rows = Object.entries(book.headcount_by_client ?? {})
    .map(([label, value]) => ({ label, value: Math.round(value) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  return { total: book.headcount, bySite: rows, workingDays: book.working_days ?? null };
}
