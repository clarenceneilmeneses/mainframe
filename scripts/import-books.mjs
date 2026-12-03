#!/usr/bin/env node
/*
 * Reads the businesses' own income-statement workbooks into the monthly
 * figures the board shows, and saves them to the database (company_books,
 * supabase/04_books.sql), never into the site's code: these are real books.
 *
 *   node scripts/import-books.mjs --builders "<ALM … 2025.xlsx>" --opc "<NAM Trading IS … 2025.xlsx>" --alm "<ASCOM_Income Statement … 2025.xlsx>" [--write] [--out data/books.json]
 *
 * Without --write it only prints the yearly totals (a dry run). --write saves
 * them with SUPABASE_SECRET_KEY from .env.local. --out also writes a local
 * copy (keep it out of git; data/ is ignored), e.g. for the dev snapshot.
 *
 * The workbooks keep the old owners' names: the file called "ALM" is NAM
 * Builders, the one called "ASCOM" is ALM Management, "NAM Trading" is NAM OPC.
 *
 * Where a workbook can be read two ways, this takes one and says so in the
 * business's notes (shown on the board as "To confirm"):
 *  - NAM Builders: gross sales = P.O. received (contract value) and gross
 *    income = actual income, from the sheet's own monthly summary, because the
 *    "Contract net fee" line holds contract value Jan–Jun and only income after.
 *    Net income = that income less the indirect (G&A) costs.
 *  - NAM OPC: the commission line marked "ON HOLD" under expenses is left out,
 *    as the same commissions are already in cost of sales.
 *  - ALM Management: the "IS-2025" sheet (all 12 months), not "IS-2025 with
 *    income", which counts separation pay and tax balances collected as income.
 *
 * xlsx is not a dependency of the board; point XLSX_MODULE at any copy
 * (e.g. another project's node_modules/xlsx) or `npm i --no-save xlsx`.
 */
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const XLSX = require(process.env.XLSX_MODULE || "xlsx");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
for (const k of ["builders", "opc", "alm"]) if (!args[k]) throw new Error(`--${k} <file.xlsx> is required`);

const rowsOf = (file, sheet) => {
  const wb = XLSX.readFile(file);
  const ws = wb.Sheets[sheet];
  if (!ws) throw new Error(`${path.basename(file)} has no sheet "${sheet}"`);
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
};
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const txt = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const peso = (v) => (v == null ? null : Math.round(v));
const month = (year, m) => `${year}-${String(m + 1).padStart(2, "0")}-01`;
const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

/** The row whose label (any of the first few cells) matches. */
function findRow(rows, re, from = 0, cols = 4) {
  for (let i = from; i < rows.length; i++) {
    const r = rows[i];
    if (r && r.slice(0, cols).some((c) => re.test(txt(c)))) return i;
  }
  return -1;
}
/** Twelve monthly values from a row, starting at the January column. */
const twelve = (row, jan, step = 1) => Array.from({ length: 12 }, (_, m) => num(row?.[jan + m * step]));

/** Group customer spellings ("KINPO FPIP", "Kinpo Lima", "CHANGHONG TECH PHIL CORP") under one name. */
const CANON = [
  [/^nam ?builders/i, "NAM Builders (group)"],
  [/^nam trading|^nam\b/i, "NAM OPC (group)"],
  [/^alm\b|^a\.l\.m/i, "ALM Management (group)"],
  [/^ascom/i, "ALM Management (group)"],
  [/changhong/i, "Changhong Technology"],
  [/^asti/i, "ASTI Manufacturing"],
  [/mybrush/i, "MyBrush Technology"],
  [/sanko/i, "Sanko Gosei"],
  [/enslp/i, "ENSLP"],
  [/^t\.? ?e\.? ?op?o?to/i, "TE OptoElectronics"],
  [/youngshin/i, "Youngshin Starlink"],
  [/glades/i, "Glades International"],
  [/kinpo/i, "Kinpo Electronics"],
  [/football/i, "Philippine Football Federation"],
  [/daiho/i, "Daiho Phils."],
  [/ezconn/i, "Ezconn Technology"],
  [/enkei/i, "Enkei Phils."],
  [/^ykk/i, "YKK Philippines"],
  [/^c ?(and|&) ?u/i, "C and U"],
  [/^agi\b/i, "AGI"],
  [/^itc/i, "ITC Philippines"],
  [/gaolin/i, "Gaolin Technology"],
  [/sansyu/i, "Sansyu Precision"],
  [/maruichi/i, "Maruichi Steel Tube"],
  [/bocheng/i, "Bocheng"],
  [/litt?[le]+fuse/i, "Littelfuse"],
  [/amplefield/i, "Amplefield"],
  [/amcor/i, "Amcor"],
  [/^k ?(&|and) ?k\b/i, "K&K"],
  [/uni ?president/i, "Uni-President"],
  [/eco ?verde/i, "Eco Verde"],
  [/pueblo de oro/i, "Pueblo de Oro"],
  [/posco/i, "POSCO"],
  [/fort ?wayne/i, "Fort Wayne"],
  [/naigai/i, "Naigai"],
  [/chiyoda/i, "Chiyoda"],
];
function customerName(raw) {
  const s = txt(raw).replace(/^\(?smt\)?\s*/i, "");
  for (const [re, name] of CANON) if (re.test(s)) return name;
  const head = s.split(/\s+-\s+|,/)[0];
  return head
    .toLowerCase()
    .replace(/\b(phils?|philippines?|inc|corp|corporation|co)\b\.?/g, "")
    .replace(/[.,]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const add = (map, key, field, v) => {
  const o = (map[key] ??= {});
  o[field] = (o[field] ?? 0) + v;
};
const tidyCustomers = (m) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([f, x]) => [f, Math.round(x)]))]));

// ---------------------------------------------------------------------------
// NAM Builders (the workbook titled "ALM Income Statement and CDB")
// ---------------------------------------------------------------------------
function builders(file) {
  const rows = rowsOf(file, "IS 2025");
  const head = findRow(rows, /^january$/i, 0, 8);
  const jan = rows[head].findIndex((c) => /^january$/i.test(txt(c)));
  // The monthly summary beside the project list: contract value ("PROJECT COST", summed as
  // P.O. RECEIVED), the income expected from it, and the income actually made.
  const sr = rows.findIndex((r) => r && r.some((c) => txt(c) === "PROJECT COST"));
  const pc = rows[sr].findIndex((c) => txt(c) === "PROJECT COST");
  const ti = rows[sr].findIndex((c) => txt(c) === "TARGET INCOME");
  const ai = rows[sr].findIndex((c) => txt(c) === "ACTUAL INCOME");

  const months = {};
  let m = -1;
  for (let i = sr + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    if (/^total contract net fee/i.test(txt(r[1]))) break;
    const label = txt(r[pc - 1]).toUpperCase();
    const found = MONTHS.findIndex((x) => label.startsWith(x));
    if (found >= 0) m = found;
    if (typeof r[1] !== "number" || !txt(r[2]) || m < 0) continue;
    const contract = num(r[pc]) ?? 0;
    const expected = num(r[ti]) ?? 0;
    const income = num(r[ai]) ?? 0;
    if (!contract && !income) continue;
    const p = month(2025, m);
    const mo = (months[p] ??= { sales: 0, po_income: 0, gross_income: 0, customers: {} });
    mo.sales += contract;
    mo.po_income += expected;
    mo.gross_income += income;
    const c = customerName(r[2]);
    add(mo.customers, c, "revenue", contract);
    add(mo.customers, c, "income", income);
  }

  const gaRow = rows[findRow(rows, /^total general & administrative expenses/i)];
  const niRow = rows[findRow(rows, /^net income after tax/i)];
  const ga = twelve(gaRow, jan);
  const sheetNet = twelve(niRow, jan);
  const out = {};
  for (let i = 0; i < 12; i++) {
    const p = month(2025, i);
    const mo = months[p] ?? { sales: 0, po_income: 0, gross_income: 0, customers: {} };
    out[p] = {
      sales: peso(mo.sales),
      gross_income: peso(mo.gross_income),
      net_income: peso(mo.gross_income - (ga[i] ?? 0)),
      po_income: peso(mo.po_income),
      customers: tidyCustomers(mo.customers),
      _sheet_net: peso(sheetNet[i]),
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// NAM OPC (the workbook titled "NAM Trading IS")
// ---------------------------------------------------------------------------
function opc(file) {
  const out = {};

  // 2024: June to December, totals only.
  {
    const rows = rowsOf(file, "IS 2024.");
    const jan = rows[findRow(rows, /^january$/i, 0, 8)].findIndex((c) => /^january$/i.test(txt(c)));
    const sales = twelve(rows[findRow(rows, /^total sales$/i)], jan);
    const gi = twelve(rows[findRow(rows, /^total revenues:?$/i)], jan);
    const ni = twelve(rows[findRow(rows, /^net income after tax$/i)], jan);
    for (let i = 0; i < 12; i++) {
      if (!sales[i]) continue;
      out[month(2024, i)] = {
        sales: peso(sales[i]),
        gross_income: peso(gi[i]),
        net_income: peso(ni[i]),
        gross_margin: sales[i] ? Math.round(((gi[i] ?? 0) / sales[i]) * 1000) / 10 : null,
        customers: { "Not itemised": { revenue: peso(sales[i]), income: peso(gi[i]) } },
      };
    }
  }

  // 2025: the whole year; customers from the P.O. list (April on).
  {
    const rows = rowsOf(file, "IS 2025");
    const jan = rows[findRow(rows, /^january$/i, 0, 8)].findIndex((c) => /^january$/i.test(txt(c)));
    const hr = rows.findIndex((r) => r && r.some((c) => txt(c) === "P.O. AMOUNT"));
    const amt = rows[hr].findIndex((c) => txt(c) === "P.O. AMOUNT");
    const pur = rows[hr].findIndex((c) => txt(c) === "TOTAL PURCHASE");

    const lastSales = (() => {
      let k = -1;
      rows.forEach((r, i) => r && r.slice(0, 4).some((c) => /^total sales$/i.test(txt(c))) && (k = i));
      return k;
    })();
    const sales = twelve(rows[lastSales], jan);
    const gi = twelve(rows[findRow(rows, /^gross financial income$/i, lastSales)], jan);
    const ni = twelve(rows[findRow(rows, /^net income after tax$/i, lastSales)], jan);
    const onHold = twelve(rows[findRow(rows, /^commission expenses$/i, lastSales)], jan);

    const byMonth = {};
    for (let i = hr + 1; i < lastSales; i++) {
      const r = rows[i];
      if (!r || typeof r[0] !== "number") continue;
      let m = -1;
      for (let k = 0; k < 12; k++) if (num(r[jan + k])) m = k;
      if (m < 0) continue;
      const revenue = num(r[jan + m]) ?? 0;
      const margin = revenue - (num(r[pur]) ?? 0);
      const c = customerName(r[2]);
      add((byMonth[m] ??= {}), c, "revenue", revenue);
      add(byMonth[m], c, "income", margin);
    }

    for (let i = 0; i < 12; i++) {
      const p = month(2025, i);
      // The P.O. margins don't include the other costs of sales (commissions,
      // delivery), so each customer's income is scaled to the month's gross income.
      let customers = byMonth[i];
      if (customers) {
        const raw = Object.values(customers).reduce((a, c) => a + c.income, 0);
        const k = raw ? (gi[i] ?? 0) / raw : 0;
        Object.values(customers).forEach((c) => (c.income *= k));
        customers = tidyCustomers(customers);
      } else customers = { "Not itemised": { revenue: peso(sales[i]), income: peso(gi[i]) } };
      out[p] = {
        sales: peso(sales[i]),
        gross_income: peso(gi[i]),
        net_income: peso((ni[i] ?? 0) + (onHold[i] ?? 0)),
        gross_margin: sales[i] ? Math.round(((gi[i] ?? 0) / sales[i]) * 1000) / 10 : null,
        customers,
        _sheet_net: peso(ni[i]),
        _on_hold_commission: peso(onHold[i]),
      };
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// ALM Management (the workbook titled "ASCOM_Income Statement")
// ---------------------------------------------------------------------------
function alm(file) {
  const out = {};
  for (const [sheet, year] of [
    ["IS-2023", 2023],
    ["IS-2024", 2024],
    ["IS-2025", 2025],
  ]) {
    const rows = rowsOf(file, sheet);
    const hr = findRow(rows, /^jan$/i, 0, 8);
    const jan = rows[hr].findIndex((c) => /^jan$/i.test(txt(c))); // the month's amount column; HC and WD sit just before it
    const svc = rows.findIndex((r) => r && /^sub total:?$/i.test(txt(r[1])));
    const rev = twelve(rows[findRow(rows, /^total revenues:?$/i)], jan, 3);
    const gp = twelve(rows[findRow(rows, /^gross profit$/i)], jan, 3);
    const ni = twelve(rows[findRow(rows, /^net income \(loss\) after tax$/i)], jan, 3);
    const hc = twelve(rows[svc], jan - 2, 3);
    const wd = twelve(rows[svc], jan - 1, 3);
    const fee = twelve(rows[svc], jan, 3);

    for (let m = 0; m < 12; m++) {
      if (!rev[m]) continue;
      const customers = {};
      const heads = {};
      for (let i = hr + 1; i < svc; i++) {
        const r = rows[i];
        if (!r || typeof r[0] !== "number" || !txt(r[1])) continue;
        const v = num(r[jan + m * 3]);
        const h = num(r[jan - 2 + m * 3]);
        const c = customerName(r[1]);
        if (v) add(customers, c, "revenue", v);
        if (h) heads[c] = (heads[c] ?? 0) + h;
      }
      const other = (rev[m] ?? 0) - (fee[m] ?? 0);
      if (Math.round(other)) add(customers, "Other income", "revenue", other);
      // Income per client: the month's gross profit spread by billing.
      const k = rev[m] ? (gp[m] ?? 0) / rev[m] : 0;
      Object.values(customers).forEach((c) => (c.income = c.revenue * k));
      out[month(year, m)] = {
        sales: peso(rev[m]),
        gross_income: peso(gp[m]),
        net_income: peso(ni[m]),
        headcount: hc[m] == null ? null : Math.round(hc[m]),
        working_days: wd[m] == null ? null : Math.round(wd[m] * 10) / 10,
        customers: tidyCustomers(customers),
        headcount_by_client: Object.fromEntries(Object.entries(heads).map(([c, h]) => [c, Math.round(h * 10) / 10])),
      };
    }
  }
  return out;
}

const books = {
  businesses: {
    "nam-builders": {
      file: path.basename(args.builders),
      months: builders(args.builders),
      targets: { sales: 250_000, gross_income: 37_500 },
      notes: [
        "Gross sales is P.O. received (contract value) and gross income is actual income, from the sheet's own monthly summary: the Contract net fee line holds contract value Jan–Jun but only income from July.",
        "Net income is that income less the office and admin costs: −₱607k for 2025 against the sheet's own −₱298k. Most of the gap is December's Uni-President job, which is in the sheet's revenue line (₱312k) but has no actual income filled in yet.",
        "Target read as ₱3M a year (₱2M Industrial + ₱1M Housing) at 15%, so ₱250k sales and ₱37.5k income a month. To confirm: per year or per month?",
      ],
    },
    "nam-trading": {
      file: path.basename(args.opc),
      months: opc(args.opc),
      targets: { sales: 1_000_000, gross_income: 200_000, net_income: 36_630 },
      notes: [
        "Commissions are counted once: the second commission line under expenses (marked ON HOLD, ₱321,740 for 2025) is left out. To confirm it was cancelled.",
        "Customers come from the P.O. list, April on; January to March are not itemised.",
        "About ₱761k of 2025 sales went to the group's own companies; the group totals still include them.",
        "Targets from the 2025 TARGET sheet: ₱1M sales, ₱200k gross income, ₱36,630 net income a month.",
      ],
    },
    "alm-management": {
      file: path.basename(args.alm),
      months: alm(args.alm),
      targets: {},
      notes: [
        "Taken from the IS-2025 sheet (all 12 months, net loss ₱738,524). The IS-2025 with income sheet shows a profit of ₱767,823 for January to October because it counts separation pay, health cards and tax balances collected as income. To confirm which is official.",
        "No target in the workbook yet.",
      ],
    },
  },
};


for (const [slug, b] of Object.entries(books.businesses)) {
  const ms = Object.entries(b.months);
  const by = {};
  for (const [p, v] of ms) {
    const y = p.slice(0, 4);
    const t = (by[y] ??= { months: 0, sales: 0, gross_income: 0, net_income: 0, sheet_net: 0 });
    t.months++;
    t.sales += v.sales ?? 0;
    t.gross_income += v.gross_income ?? 0;
    t.net_income += v.net_income ?? 0;
    t.sheet_net += v._sheet_net ?? v.net_income ?? 0;
  }
  console.log(slug, by);
}

if (args.out) {
  writeFileSync(args.out, JSON.stringify(books.businesses, null, 1) + "\n");
  console.log("wrote", args.out);
}

if (process.argv.includes("--write")) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const envFile = path.join(root, ".env.local");
  if (existsSync(envFile))
    for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].trim();
    }
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("--write needs VITE_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  const rows = Object.entries(books.businesses).map(([company_slug, data]) => ({ company_slug, data, updated_at: new Date().toISOString() }));
  const res = await fetch(`${url}/rest/v1/company_books?on_conflict=company_slug`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(/company_books/.test(text) ? `No company_books table yet: run supabase/04_books.sql first. (${res.status})` : `${res.status} ${text}`);
  }
  console.log(`saved ${rows.length} businesses to company_books`);
} else console.log("dry run: add --write to save to the database");
