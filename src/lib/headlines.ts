import { format, getDaysInMonth, startOfMonth } from "date-fns";
import type { Unit } from "./scoring";
import { bookFigure, bookMonth, bookOf, scorecardTarget } from "./books";

/*
 * The numbers each business leads with ("top numbers"), per the CEO's
 * 2026-12-03 review: gross sales, gross income and net income on every card,
 * each scored against a target for the group score, then each business's own.
 * Every figure comes from the business's books (src/lib/books.ts); a month
 * without one is empty.
 */

export interface HeadlineDef {
  code: string;
  label: string;
  unit: Extract<Unit, "php" | "pct" | "count">;
  /** How months combine over a span: amounts add up, stock figures (headcount) take the latest, rates average. */
  agg: "sum" | "last" | "avg";
  /** One line on what the figure is. */
  help: string;
}

export interface BusinessHeadlines {
  slug: string;
  name: string;
  /** What the business sells to: "customer" or "client". */
  customerWord: string;
  figures: HeadlineDef[];
}

/** The three numbers every business is scored on for the group score (4 businesses × 3 = 12). */
export const GROUP_CODES = ["sales", "gross_income", "net_income"] as const;

const sales: HeadlineDef = { code: "sales", label: "Gross sales", unit: "php", agg: "sum", help: "Everything invoiced or billed, before any cost." };
const grossIncome: HeadlineDef = { code: "gross_income", label: "Gross income", unit: "php", agg: "sum", help: "Gross sales less the direct cost of the work or the goods." };
const netIncome: HeadlineDef = {
  code: "net_income",
  label: "Net income",
  unit: "php",
  agg: "sum",
  help: "Gross income less the indirect costs too (office, salaries, overheads): what the business keeps.",
};
const grossMargin: HeadlineDef = { code: "gross_margin", label: "Gross margin", unit: "pct", agg: "avg", help: "Gross income as a share of gross sales." };

export const HEADLINES: BusinessHeadlines[] = [
  {
    slug: "nam-builders",
    name: "NAM Builders",
    customerWord: "client",
    figures: [
      sales,
      grossIncome,
      netIncome,
      { code: "po_income", label: "Estimated income (PO received)", unit: "php", agg: "sum", help: "The income expected from the purchase orders received." },
      { code: "pipeline_next", label: "Project pipeline, next month", unit: "php", agg: "last", help: "Contract value of the projects lined up to start the month after." },
    ],
  },
  { slug: "nam-trading", name: "NAM OPC", customerWord: "customer", figures: [sales, grossIncome, netIncome, grossMargin] },
  { slug: "nam-supply", name: "NAM Supply", customerWord: "customer", figures: [sales, grossIncome, netIncome, grossMargin] },
  {
    slug: "alm-management",
    name: "ALM Management",
    customerWord: "client",
    figures: [
      sales,
      grossIncome,
      netIncome,
      { code: "headcount", label: "Headcount", unit: "count", agg: "last", help: "People deployed at the month end." },
      { code: "working_days", label: "Working days", unit: "count", agg: "avg", help: "Average days each deployed person worked in the month." },
    ],
  },
];

export function findHeadline(slug: string | null | undefined, code: string | null | undefined) {
  const b = HEADLINES.find((x) => x.slug === slug);
  const def = b?.figures.find((f) => f.code === code);
  return b && def ? { b, def } : null;
}

const nowMonth = () => format(startOfMonth(new Date()), "yyyy-MM-dd");

/** How much of the month still running is done, for month-to-date targets. */
export function monthDone(period: string) {
  if (period !== nowMonth()) return 1;
  const d = new Date();
  return d.getDate() / getDaysInMonth(d);
}

/** One figure for one month, from the books; null when there is none. */
export function headlineMonth(slug: string, def: HeadlineDef, period: string): number | null {
  const m = bookMonth(slug, period);
  return m ? bookFigure(m, def.code) : null;
}

/** The monthly target of a scored figure, from the business's books; null if it has none or no figure that month. */
export function headlineTargetMonth(def: HeadlineDef, period: string, slug: string): number | null {
  const books = bookOf(slug);
  if (!books || !bookMonth(slug, period) || period > nowMonth()) return null;
  // One approved target: the scorecard's (Targets page) where the figure is wired to one;
  // otherwise the books' own, unless it is still waiting for the owner's approval.
  const fromScorecard = scorecardTarget(slug, def.code);
  if (fromScorecard) {
    const t = fromScorecard(period);
    return t == null ? null : Math.round(t * monthDone(period));
  }
  if (books.unconfirmed_targets?.includes(def.code)) return null;
  const raw = books.targets[def.code];
  const t = Array.isArray(raw) ? raw[Math.floor((Number(period.slice(5, 7)) - 1) / 3)] : raw;
  return t == null ? null : Math.round(t * monthDone(period));
}

/** A target over a span: the monthly targets added up. */
export function headlineTarget(def: HeadlineDef, months: string[], slug: string): number | null {
  const vals = months.map((p) => headlineTargetMonth(def, p, slug)).filter((v): v is number => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}

/** A figure over a span of months: added up, the latest, or the average, as the figure says. */
export function headlineValue(slug: string, def: HeadlineDef, months: string[]): number | null {
  // A margin over several months is total gross income ÷ total sales, not the
  // average of the monthly margins (a small month would count as much as a big one).
  if (def.code === "gross_margin" && months.length > 1) {
    let sales = 0;
    let income = 0;
    for (const p of months) {
      const m = bookMonth(slug, p);
      if (m?.sales == null || m.gross_income == null) continue;
      sales += m.sales;
      income += m.gross_income;
    }
    return sales ? Math.round((income / sales) * 1000) / 10 : null;
  }
  const vals = months.map((p) => headlineMonth(slug, def, p)).filter((v): v is number => v != null);
  return combine(def, vals);
}

export function combine(def: Pick<HeadlineDef, "agg">, vals: number[]): number | null {
  if (!vals.length) return null;
  if (def.agg === "sum") return vals.reduce((a, b) => a + b, 0);
  if (def.agg === "last") return vals[vals.length - 1];
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export interface BreakdownRows {
  title: string;
  unit: "php" | "pct" | "count";
  rows: { label: string; value: number }[];
}

const OTHER = "Everything else";

/** The biggest `n` parts by size, the rest folded into "Everything else". */
function topRows(rows: { label: string; value: number }[], n = 8) {
  const sorted = rows.filter((r) => Math.round(r.value) !== 0).sort((x, y) => y.value - x.value);
  const rest = sorted.slice(n).reduce((a, r) => a + r.value, 0);
  const out = sorted.slice(0, n).map((r) => ({ label: r.label, value: Math.round(r.value / 1000) * 1000 }));
  return Math.round(rest / 1000) ? [...out, { label: OTHER, value: Math.round(rest / 1000) * 1000 }] : out;
}

/**
 * What a figure is made of over a span, from the books: by customer (or
 * client) for sales and gross income, the biggest customers' margins for gross
 * margin, heads by client site for headcount. The books don't split net income
 * by customer, nor anything by product line, type of work or role.
 */
export function headlineBreakdowns(b: BusinessHeadlines, def: HeadlineDef, months: string[]): BreakdownRows[] {
  const real = months.filter((p) => bookMonth(b.slug, p));
  if (!real.length) return [];
  const sums = new Map<string, { revenue: number; income: number }>();
  for (const p of real)
    for (const [name, c] of Object.entries(bookMonth(b.slug, p)!.customers)) {
      const s = sums.get(name) ?? { revenue: 0, income: 0 };
      s.revenue += c.revenue;
      s.income += c.income;
      sums.set(name, s);
    }
  const by = `By ${b.customerWord}`;

  if (def.code === "sales" || def.code === "gross_income") {
    const key = def.code === "sales" ? "revenue" : "income";
    const rows = topRows([...sums].map(([label, s]) => ({ label, value: s[key] })));
    return rows.length ? [{ title: by, unit: "php", rows }] : [];
  }
  if (def.code === "gross_margin") {
    const rows = [...sums]
      .filter(([label, s]) => label !== "Not itemised" && label !== "Other customers" && s.revenue > 0)
      .sort((x, y) => y[1].revenue - x[1].revenue)
      .slice(0, 6)
      .map(([label, s]) => ({ label, value: Math.round((s.income / s.revenue) * 1000) / 10 }))
      .sort((x, y) => y.value - x.value);
    return rows.length ? [{ title: `${by}, biggest six`, unit: "pct", rows }] : [];
  }
  if (def.code === "headcount") {
    const heads = bookMonth(b.slug, real[real.length - 1])!.headcount_by_client ?? {};
    const rows = Object.entries(heads)
      .map(([label, value]) => ({ label, value: Math.round(value) }))
      .filter((r) => r.value > 0)
      .sort((x, y) => y.value - x.value);
    const top = rows.slice(0, 8);
    const rest = rows.slice(8).reduce((a, r) => a + r.value, 0);
    return top.length ? [{ title: "By client site", unit: "count", rows: rest ? [...top, { label: "Other sites", value: rest }] : top }] : [];
  }
  return [];
}
