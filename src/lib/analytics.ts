import { format, parseISO, subMonths, subYears } from "date-fns";
import {
  ALM_CLIENTS,
  COST_TYPES,
  HEADLINES,
  OWED_AGE,
  PIPE_STAGES,
  PROJECTS,
  PROJECT_STAGES,
  ROLES,
  SITES,
  SUPPLY_CUSTOMERS,
  SUPPLY_LINES,
  TRADE_CUSTOMERS,
  TRADE_LINES,
  WORK_TYPES,
  headlineMonth,
  rand,
  weights,
} from "./sample";
import { bookMonth, monthSource, NOT_SPLIT } from "./books";

/*
 * The analytics pages' sample figures: a small "cube" of revenue and income by
 * business × customer × line × month, plus collections, pipeline, projects and
 * manpower. Built on the same seeded sample as the board's top four, so a
 * business's revenue here is the same number its card shows on the board.
 * Swap these functions for real queries once the businesses report.
 */

const iso = (d: Date) => format(d, "yyyy-MM-dd");

export interface Biz {
  slug: string;
  name: string;
  /** Categorical slot, fixed per business so a filter never repaints the others. */
  color: string;
  /** The board's top-four code that is this business's revenue. */
  revenueCode: string;
  customerNoun: string;
  lineNoun: string;
  customers: string[];
  lines: string[];
  /** Share of cost by COST_TYPES. */
  costMix: number[];
  /** Typical share of what falls due that comes in on time. */
  collectRate: number;
}

/** Validated categorical order (dataviz validator, light surface): NAM blue, orange, aqua, violet. */
export const BIZ: Biz[] = [
  {
    slug: "nam-builders",
    name: "NAM Builders",
    color: "#1d5ba4",
    revenueCode: "sales",
    customerNoun: "Client",
    lineNoun: "Type of work",
    customers: PROJECTS,
    lines: WORK_TYPES,
    costMix: [0.42, 0.24, 0.2, 0.08, 0.06],
    collectRate: 90.5,
  },
  {
    slug: "nam-trading",
    name: "NAM OPC",
    color: "#eb6834",
    revenueCode: "sales",
    customerNoun: "Customer",
    lineNoun: "Product line",
    customers: TRADE_CUSTOMERS,
    lines: TRADE_LINES,
    costMix: [0.83, 0.07, 0.01, 0.03, 0.06],
    collectRate: 89,
  },
  {
    slug: "nam-supply",
    name: "NAM Supply",
    color: "#1baf7a",
    revenueCode: "sales",
    customerNoun: "Customer",
    lineNoun: "Product line",
    customers: SUPPLY_CUSTOMERS,
    lines: SUPPLY_LINES,
    costMix: [0.8, 0.09, 0.01, 0.04, 0.06],
    collectRate: 93,
  },
  {
    slug: "alm-management",
    name: "ALM Management",
    color: "#6250d6",
    revenueCode: "sales",
    customerNoun: "Client",
    lineNoun: "Role",
    customers: ALM_CLIENTS,
    lines: ROLES,
    costMix: [0.02, 0.86, 0.01, 0.02, 0.09],
    collectRate: 95.5,
  },
];

/** Five more slots for parts of a whole (product lines, cost types, roles); the sixth part folds into grey. */
export const PART_COLORS = ["#1d5ba4", "#eb6834", "#1baf7a", "#6250d6", "#e87ba4"];
export const OTHER_COLOR = "#b4b9c2";
/** An ordinal blue ramp for ordered stages (aging, funnel): step 250 → 700, so the lightest still shows on white. */
export const ORDINAL = ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#0d366b"];

export const bizBySlug = (slug: string | null | undefined) => BIZ.find((b) => b.slug === slug) ?? null;
export const isOther = (label: string) => label === "Everything else" || label === "Other sites";

// ---------------------------------------------------------------------------
// Revenue and income by customer × line × month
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

const factCache = new Map<string, Fact[]>();

function factsFor(b: Biz, month: string): Fact[] {
  const key = `${b.slug}|${month}`;
  const hit = factCache.get(key);
  if (hit) return hit;
  const revDef = defOf(b.slug, b.revenueCode);
  const incDef = defOf(b.slug, "gross_income");
  const rev = revDef ? headlineMonth(b.slug, revDef, month) : null;
  const inc = incDef ? headlineMonth(b.slug, incDef, month) : null;
  const netDef = defOf(b.slug, "net_income");
  const net = netDef ? headlineMonth(b.slug, netDef, month) : null;
  if (rev == null || inc == null) {
    factCache.set(key, []);
    return [];
  }
  // A month in the business's books: its real customers. The books don't split by line.
  const book = monthSource(b.slug, month) === "books" ? bookMonth(b.slug, month) : null;
  if (book) {
    const cells: Fact[] = Object.entries(book.customers).map(([customer, c]) => ({
      biz: b.slug,
      month,
      customer,
      line: NOT_SPLIT,
      revenue: c.revenue,
      income: c.income,
      // Net income spread like gross income, so the customers add up to the month's net.
      net: inc ? ((net ?? 0) * c.income) / inc : 0,
    }));
    factCache.set(key, cells);
    return cells;
  }
  const wc = weights(`${b.slug}|an|cust`, b.customers, [month]);
  const wl = weights(`${b.slug}|an|line`, b.lines, [month]);
  const cells: Fact[] = [];
  let rawIncome = 0;
  b.customers.forEach((customer, i) =>
    b.lines.forEach((line, j) => {
      const revenue = rev * wc[i] * wl[j];
      // Some customers and some lines simply earn more per peso.
      const m = (0.75 + rand(`${b.slug}|mc|${customer}`) * 0.5) * (0.65 + rand(`${b.slug}|ml|${line}`) * 0.7);
      const income = revenue * m;
      rawIncome += income;
      cells.push({ biz: b.slug, month, customer, line, revenue, income, net: 0 });
    }),
  );
  const scale = rawIncome ? inc / rawIncome : 0;
  const netShare = inc && net != null ? net / inc : 0;
  cells.forEach((c) => {
    c.income *= scale;
    c.net = c.income * netShare;
  });
  factCache.set(key, cells);
  return cells;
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

/** A total, or null when the month has no figures (before the sample starts). */
export function totalOrNull(rows: Fact[], key: Measure) {
  return rows.length ? total(rows, key) : null;
}

/** Revenue and income by customer and line together, for the margin view. */
export function marginBy(rows: Fact[], dim: "biz" | "customer" | "line") {
  const rev = new Map(sumBy(rows, dim, "revenue").map((r) => [r.label, r.value]));
  return sumBy(rows, dim, "income")
    .map((r) => ({ label: r.label, value: rev.get(r.label) ? (r.value / rev.get(r.label)!) * 100 : 0, revenue: rev.get(r.label) ?? 0 }))
    .sort((a, b) => b.value - a.value);
}

/** The months of a trend: the twelve ending at `to`, or the range when longer. */
export function yearAgo(month: string) {
  return iso(subYears(parseISO(month), 1));
}

export function lastNMonths(to: string, n: number) {
  return Array.from({ length: n }, (_, i) => iso(subMonths(parseISO(to), n - 1 - i)));
}

// ---------------------------------------------------------------------------
// Costs
// ---------------------------------------------------------------------------

/** Where the money went between revenue and income, by cost type. */
export function costSplit(months: string[], f: Filter = {}) {
  const bizes = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;
  const sums = COST_TYPES.map(() => 0);
  for (const b of bizes)
    for (const m of months) {
      const rows = facts([m], { ...f, biz: b.slug });
      const cost = total(rows, "revenue") - total(rows, "income");
      const mix = b.costMix.map((w, i) => w * (0.85 + rand(`${b.slug}|cost|${COST_TYPES[i]}|${m}`) * 0.3));
      const s = mix.reduce((a, c) => a + c, 0);
      mix.forEach((w, i) => (sums[i] += (cost * w) / s));
    }
  return COST_TYPES.map((label, i) => ({ label, value: sums[i] }));
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

export interface Collection {
  due: number;
  collected: number;
  rate: number;
}

/** What fell due in a month (last month's billing) and what came in on time. */
export function collections(months: string[], f: Filter = {}): Collection {
  const bizes = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;
  let due = 0;
  let collected = 0;
  for (const b of bizes)
    for (const m of months) {
      const prev = iso(subMonths(parseISO(m), 1));
      const billed = facts([prev], { ...f, biz: b.slug });
      for (const c of new Set(billed.map((x) => x.customer))) {
        const d = total(billed.filter((x) => x.customer === c), "revenue") * 0.95;
        const r = Math.min(100, b.collectRate + (rand(`${b.slug}|col|${c}`) - 0.55) * 14 + (rand(`${b.slug}|col|${c}|${m}`) - 0.5) * 6);
        due += d;
        collected += (d * r) / 100;
      }
    }
  return { due, collected, rate: due ? (collected / due) * 100 : 0 };
}

export function collectionsByCustomer(months: string[], f: Filter = {}) {
  const b = bizBySlug(f.biz);
  const names = b ? b.customers : [...new Set(BIZ.flatMap((x) => x.customers))];
  return names
    .map((c) => ({ label: c, ...collections(months, { ...f, customer: c }) }))
    .filter((x) => x.due > 0);
}

/** What is still owed at the end of `month`, by how late it is. */
export function aging(month: string, f: Filter = {}) {
  const bizes = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;
  return bizes.map((b) => {
    const recent = lastNMonths(month, 3);
    const c = collections(recent, { ...f, biz: b.slug });
    const billedNow = total(facts([month], { ...f, biz: b.slug }), "revenue");
    const owed = billedNow * 0.9 + (c.due - c.collected) * 1.4;
    const ws = OWED_AGE.map((a, i) => (i === 0 ? 3.2 : 1 / (i + 0.4)) * (0.8 + rand(`${b.slug}|age|${a}|${month}`) * 0.4));
    const s = ws.reduce((x, y) => x + y, 0);
    return { biz: b, parts: OWED_AGE.map((label, i) => ({ label, value: (owed * ws[i]) / s })), owed };
  });
}

/** Top customers by what they still owe at the end of `month`. */
export function owedByCustomer(month: string, f: Filter = {}) {
  const bizes = f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ;
  const m = new Map<string, number>();
  for (const b of bizes) {
    const owed = aging(month, { ...f, biz: b.slug })[0]?.owed ?? 0;
    const byCust = sumBy(facts(lastNMonths(month, 2), { ...f, biz: b.slug }), "customer", "revenue");
    const lateness = byCust.map((r) => r.value * (0.6 + (1 - b.collectRate / 100) * 6 * rand(`${b.slug}|late|${r.label}`)));
    const s = lateness.reduce((a, c) => a + c, 0);
    byCust.forEach((r, i) => m.set(r.label, (m.get(r.label) ?? 0) + (s ? (owed * lateness[i]) / s : 0)));
  }
  const list = [...m].map(([label, value]) => ({ label, value }));
  return [...list.filter((x) => !isOther(x.label)).sort((a, b) => b.value - a.value), ...list.filter((x) => isOther(x.label))];
}

// ---------------------------------------------------------------------------
// Pipeline and projects
// ---------------------------------------------------------------------------

/** Quotes moving through the stages in the months, for the businesses that quote. */
export function funnel(months: string[], f: Filter = {}) {
  const bizes = (f.biz ? BIZ.filter((b) => b.slug === f.biz) : BIZ).filter((b) => b.slug !== "alm-management");
  const stages = [...PIPE_STAGES, "Won"];
  const pass = [1, 0.64, 0.41, 0.27, 0.21];
  const out = stages.map((label) => ({ label, count: 0, value: 0 }));
  for (const b of bizes)
    for (const m of months) {
      const won = total(facts([m], { ...f, biz: b.slug }), "revenue");
      const avg = b.slug === "nam-builders" ? 2_400_000 : 85_000;
      const enquiryValue = won / pass[4];
      stages.forEach((s, i) => {
        const r = i === 0 ? 1 : pass[i] * (0.9 + rand(`${b.slug}|fun|${s}|${m}`) * 0.2);
        out[i].value += enquiryValue * r;
        out[i].count += Math.round(((enquiryValue * r) / avg) * (0.9 + rand(`${b.slug}|funn|${s}|${m}`) * 0.2));
      });
    }
  return out;
}

export interface Project {
  name: string;
  stage: string;
  contract: number;
  complete: number;
  billed: number;
  budget: number;
  spent: number;
  workType: string;
}

/** NAM Builders' live projects at the end of `month`. */
export function projects(month: string): Project[] {
  const t = Number(format(parseISO(month), "yyyy")) * 12 + Number(format(parseISO(month), "M"));
  return PROJECTS.filter((p) => !isOther(p)).map((name, i) => {
    const contract = Math.round((8 + rand(`proj|${name}|size`) * 52) * 1_000_000 / 100_000) * 100_000;
    const start = 24_300 + Math.floor(rand(`proj|${name}|start`) * 18);
    const len = 14 + Math.floor(rand(`proj|${name}|len`) * 14);
    const complete = Math.max(0.04, Math.min(0.99, (t - start) / len));
    const stage = PROJECT_STAGES[Math.min(3, Math.floor(complete * 4))];
    const budget = contract * (0.8 + rand(`proj|${name}|bud`) * 0.06);
    const drift = 0.92 + rand(`proj|${name}|drift`) * 0.18 + (i === 2 ? 0.05 : 0);
    return {
      name,
      stage,
      contract,
      complete,
      billed: contract * Math.max(0, complete - 0.06 * rand(`proj|${name}|lag|${month}`)),
      budget,
      spent: budget * complete * drift,
      workType: WORK_TYPES[i % WORK_TYPES.length],
    };
  });
}

// ---------------------------------------------------------------------------
// People (ALM Management's manpower)
// ---------------------------------------------------------------------------

export function headcount(month: string) {
  const def = defOf("alm-management", "headcount");
  const total = def ? (headlineMonth("alm-management", def, month) ?? 0) : 0;
  const book = monthSource("alm-management", month) === "books" ? bookMonth("alm-management", month) : null;
  if (book?.headcount_by_client) {
    const rows = Object.entries(book.headcount_by_client)
      .map(([label, value]) => ({ label, value: Math.round(value) }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
    const rest = rows.slice(5).reduce((a, r) => a + r.value, 0);
    return { total, byRole: [{ label: NOT_SPLIT, value: total }], bySite: rest ? [...rows.slice(0, 5), { label: "Other sites", value: rest }] : rows.slice(0, 5) };
  }
  const wr = weights("alm|hc|role", ROLES, [month]);
  const ws = weights("alm|hc|site", SITES, [month]);
  return {
    total,
    byRole: ROLES.map((label, i) => ({ label, value: Math.round(total * wr[i]) })),
    bySite: SITES.map((label, i) => ({ label, value: Math.round(total * ws[i]) })),
  };
}

export function attendance(month: string) {
  const t = Number(format(parseISO(month), "M"));
  return Math.min(99.5, 94.2 + rand(`alm|att|${month}`) * 3.4 + (t === 12 ? -1.2 : 0));
}

export function overtimeHours(month: string) {
  return Math.round(headcount(month).total * (5 + rand(`alm|ot|${month}`) * 6));
}

/** People who left in the month, as a share of headcount. */
export function turnover(month: string) {
  return 1.4 + rand(`alm|to|${month}`) * 2.6;
}
