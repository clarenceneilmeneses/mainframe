import raw from "./books.json";

/*
 * The businesses' real monthly figures, read from their own income-statement
 * workbooks by scripts/import-books.mjs (src/lib/books.json). For a business
 * with books, a month in the books shows the real figure; a month before its
 * books shows nothing (no made-up history); a month after them still shows the
 * sample until that month is reported.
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
}

export interface BookBusiness {
  file: string;
  months: Record<string, BookMonth>;
  /** Monthly targets from the workbooks, by figure code. A figure without one has no target. */
  targets: Record<string, number>;
  notes: string[];
}

const BOOKS = raw as unknown as { source: string; businesses: Record<string, BookBusiness> };

export const NOT_ITEMISED = "Not itemised";
export const NOT_SPLIT = "Not broken down";

export function bookOf(slug: string): BookBusiness | null {
  return BOOKS.businesses[slug] ?? null;
}

export function hasBooks(slug: string) {
  return bookOf(slug) != null;
}

const spans = new Map<string, { first: string; last: string }>();
/** The first and last month in a business's books. */
export function bookSpan(slug: string) {
  const hit = spans.get(slug);
  if (hit) return hit;
  const b = bookOf(slug);
  if (!b) return null;
  const ps = Object.keys(b.months).sort();
  const s = { first: ps[0], last: ps[ps.length - 1] };
  spans.set(slug, s);
  return s;
}

export function bookMonth(slug: string, period: string): BookMonth | null {
  return bookOf(slug)?.months[period] ?? null;
}

/** A figure from the books: the month's own value, or worked out (gross margin) when the sheet has none. */
export function bookFigure(m: BookMonth, code: string): number | null {
  const v = (m as unknown as Record<string, unknown>)[code];
  if (typeof v === "number") return v;
  if (code === "gross_margin" && m.sales && m.gross_income != null) return Math.round((m.gross_income / m.sales) * 1000) / 10;
  return null;
}

/** Real, sample or none for one business and month. */
export function monthSource(slug: string, period: string): "books" | "sample" | "none" {
  const span = bookSpan(slug);
  if (!span) return "sample";
  if (bookMonth(slug, period)) return "books";
  return period < span.first ? "none" : "sample";
}

/** Do any of these months, for any of these businesses, come from the books? */
export function anyBooks(slugs: string[], months: string[]) {
  return slugs.some((s) => months.some((p) => monthSource(s, p) === "books"));
}
export function anySample(slugs: string[], months: string[]) {
  return slugs.some((s) => months.some((p) => monthSource(s, p) === "sample"));
}
