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
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
  // sheet_to_json starts at the sheet's used range, not A1: keep the offset so a
  // figure can name the exact Excel cell it came from.
  const range = XLSX.utils.decode_range(ws["!ref"]);
  rows.sheet = sheet;
  rows.r0 = range.s.r;
  rows.c0 = range.s.c;
  return rows;
};
/** The Excel address ("E45") of rows[i][j]. */
const addr = (rows, i, j) => XLSX.utils.encode_cell({ r: i + rows.r0, c: j + rows.c0 });
/** "'IS 2025'!E45" */
const cellRef = (rows, i, j) => `'${rows.sheet}'!${addr(rows, i, j)}`;
/** Several cells in one column: "'IS 2025'!Z15, Z16, Z19". */
const cellList = (rows, is, j) => (is.length ? `'${rows.sheet}'!${is.map((i) => addr(rows, i, j)).join(", ")}` : null);
/** A row's label as typed in the sheet, for the sources list. */
const rowLabel = (rows, i) => (i < 0 ? "" : txt((rows[i] ?? []).slice(0, 4).find((c) => txt(c)) ?? ""));
const row1 = (rows, i) => i + rows.r0 + 1;
const colLetter = (rows, j) => XLSX.utils.encode_col(j + rows.c0);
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
  const used = {}; // month → the project rows summed into it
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
    (used[p] ??= []).push(i);
    mo.sales += contract;
    mo.po_income += expected;
    mo.gross_income += income;
    const c = customerName(r[2]);
    add(mo.customers, c, "revenue", contract);
    add(mo.customers, c, "income", income);
  }

  const gaAt = findRow(rows, /^total general & administrative expenses/i);
  const niAt = findRow(rows, /^net income after tax/i);
  const gaRow = rows[gaAt];
  const niRow = rows[niAt];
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
      cells: {
        sales: cellList(rows, used[p] ?? [], pc),
        po_income: cellList(rows, used[p] ?? [], ti),
        gross_income: cellList(rows, used[p] ?? [], ai),
        net_income: `gross income less ${cellRef(rows, gaAt, jan + i)} (office and admin costs)`,
      },
    };
  }
  const project = (j) => `column ${colLetter(rows, j)} ("${txt(rows[sr][j])}"), the project rows under each month's heading, from row ${row1(rows, sr) + 1}`;
  const sources = [
    { code: "sales", sheet: "IS 2025", how: `Sum of ${project(pc)}.` },
    { code: "po_income", sheet: "IS 2025", how: `Sum of ${project(ti)}.` },
    { code: "gross_income", sheet: "IS 2025", how: `Sum of ${project(ai)}.` },
    { code: "net_income", sheet: "IS 2025", how: `Gross income less row ${row1(rows, gaAt)} ("${rowLabel(rows, gaAt)}"), January in column ${colLetter(rows, jan)}. The sheet's own net income is row ${row1(rows, niAt)}.` },
  ];
  return { months: out, sources };
}

// ---------------------------------------------------------------------------
// NAM OPC (the workbook titled "NAM Trading IS")
// ---------------------------------------------------------------------------
function opc(file) {
  const out = {};
  const sources = [];

  // 2024: June to December, totals only.
  {
    const rows = rowsOf(file, "IS 2024.");
    const jan = rows[findRow(rows, /^january$/i, 0, 8)].findIndex((c) => /^january$/i.test(txt(c)));
    const sAt = findRow(rows, /^total sales$/i);
    const gAt = findRow(rows, /^total revenues:?$/i);
    const nAt = findRow(rows, /^net income after tax$/i);
    const sales = twelve(rows[sAt], jan);
    const gi = twelve(rows[gAt], jan);
    const ni = twelve(rows[nAt], jan);
    sources.push(
      { code: "sales", sheet: rows.sheet, how: `Row ${row1(rows, sAt)} ("${rowLabel(rows, sAt)}"), January in column ${colLetter(rows, jan)}. 2024 starts in June.` },
      { code: "gross_income", sheet: rows.sheet, how: `Row ${row1(rows, gAt)} ("${rowLabel(rows, gAt)}").` },
      { code: "net_income", sheet: rows.sheet, how: `Row ${row1(rows, nAt)} ("${rowLabel(rows, nAt)}").` },
    );
    for (let i = 0; i < 12; i++) {
      if (!sales[i]) continue;
      out[month(2024, i)] = {
        sales: peso(sales[i]),
        gross_income: peso(gi[i]),
        net_income: peso(ni[i]),
        gross_margin: sales[i] ? Math.round(((gi[i] ?? 0) / sales[i]) * 1000) / 10 : null,
        customers: { "Not itemised": { revenue: peso(sales[i]), income: peso(gi[i]) } },
        cells: { sales: cellRef(rows, sAt, jan + i), gross_income: cellRef(rows, gAt, jan + i), net_income: cellRef(rows, nAt, jan + i), gross_margin: "gross income ÷ gross sales" },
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
    const gAt = findRow(rows, /^gross financial income$/i, lastSales);
    const nAt = findRow(rows, /^net income after tax$/i, lastSales);
    const hAt = findRow(rows, /^commission expenses$/i, lastSales);
    const sales = twelve(rows[lastSales], jan);
    const gi = twelve(rows[gAt], jan);
    const ni = twelve(rows[nAt], jan);
    const onHold = twelve(rows[hAt], jan);
    sources.push(
      { code: "sales", sheet: rows.sheet, how: `Row ${row1(rows, lastSales)} ("${rowLabel(rows, lastSales)}", the last one on the sheet), January in column ${colLetter(rows, jan)}.` },
      { code: "gross_income", sheet: rows.sheet, how: `Row ${row1(rows, gAt)} ("${rowLabel(rows, gAt)}").` },
      { code: "net_income", sheet: rows.sheet, how: `Row ${row1(rows, nAt)} ("${rowLabel(rows, nAt)}") plus row ${row1(rows, hAt)} ("${rowLabel(rows, hAt)}", the ON HOLD commission), added back because it is already in cost of sales.` },
      { code: "gross_margin", sheet: rows.sheet, how: "Gross income ÷ gross sales." },
      { code: "customers", sheet: rows.sheet, how: `The P.O. list from row ${row1(rows, hr) + 1}: P.O. amount in the month's column, income = column ${colLetter(rows, amt)} less column ${colLetter(rows, pur)} ("TOTAL PURCHASE"), scaled to the month's gross income.` },
    );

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
        cells: {
          sales: cellRef(rows, lastSales, jan + i),
          gross_income: cellRef(rows, gAt, jan + i),
          net_income: `${cellRef(rows, nAt, jan + i)} + ${addr(rows, hAt, jan + i)}`,
          gross_margin: "gross income ÷ gross sales",
        },
      };
    }
  }
  return { months: out, sources };
}

// ---------------------------------------------------------------------------
// ALM Management (the workbook titled "ASCOM_Income Statement")
// ---------------------------------------------------------------------------
function alm(file) {
  const out = {};
  const sources = [];
  for (const [sheet, year] of [
    ["IS-2023", 2023],
    ["IS-2024", 2024],
    ["IS-2025", 2025],
  ]) {
    const rows = rowsOf(file, sheet);
    const hr = findRow(rows, /^jan$/i, 0, 8);
    const jan = rows[hr].findIndex((c) => /^jan$/i.test(txt(c))); // the month's amount column; HC and WD sit just before it
    const svc = rows.findIndex((r) => r && /^sub total:?$/i.test(txt(r[1])));
    const rAt = findRow(rows, /^total revenues:?$/i);
    const gAt = findRow(rows, /^gross profit$/i);
    const nAt = findRow(rows, /^net income \(loss\) after tax$/i);
    const rev = twelve(rows[rAt], jan, 3);
    const gp = twelve(rows[gAt], jan, 3);
    const ni = twelve(rows[nAt], jan, 3);
    sources.push(
      { code: "sales", sheet, how: `Row ${row1(rows, rAt)} ("${rowLabel(rows, rAt)}"), January in column ${colLetter(rows, jan)}, every third column after.` },
      { code: "gross_income", sheet, how: `Row ${row1(rows, gAt)} ("${rowLabel(rows, gAt)}").` },
      { code: "net_income", sheet, how: `Row ${row1(rows, nAt)} ("${rowLabel(rows, nAt)}").` },
      { code: "headcount", sheet, how: `Row ${row1(rows, svc)} ("${rowLabel(rows, svc)}" of the service income), the HC column before each month (January in ${colLetter(rows, jan - 2)}).` },
      { code: "working_days", sheet, how: `Same row, the WD column (January in ${colLetter(rows, jan - 1)}).` },
    );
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
        cells: {
          sales: cellRef(rows, rAt, jan + m * 3),
          gross_income: cellRef(rows, gAt, jan + m * 3),
          net_income: cellRef(rows, nAt, jan + m * 3),
          headcount: cellRef(rows, svc, jan - 2 + m * 3),
          working_days: cellRef(rows, svc, jan - 1 + m * 3),
        },
      };
    }
  }
  return { months: out, sources };
}

const B = builders(args.builders);
const O = opc(args.opc);
const A = alm(args.alm);

/*
 * What each workbook holds, sheet by sheet, with the dates in it (checked by
 * hand 2026-12-09), so the board can answer "where did this come from?".
 * used: true marks the sheets the figures are read from.
 */
const INVENTORY = {
  "nam-builders": [
    { sheet: "IS 2025", covers: "January to December 2025", used: true, note: "Every month filled in. Title reads \"For the year ended December 2025\"." },
    { sheet: "January'2025 … Dec'25 (12 sheets)", covers: "Payments 3 Jan 2025 to mid-Dec 2025", note: "The cash book. A loan interest line dated January 29, 2024 is copied onto every month; a few dates are typos (2026, 2027, 2034 in May and June)." },
    { sheet: "REPRESENTATION", covers: "May to December 2025", note: "Year-end party budget." },
    { sheet: "Investment List Final - Jan'25", covers: "January 2024 to November 2025" },
    { sheet: "—", covers: "No 2026", note: "Nothing in this file is from 2026." },
  ],
  "nam-trading": [
    { sheet: "IS 2024.", covers: "June to December 2024", used: true, note: "The business starts in June 2024; January to May are blank." },
    { sheet: "IS 2025", covers: "January to December 2025", used: true, note: "\"Period covered: as of December 2025\". December is thinner than the other months." },
    { sheet: "2025 TARGET", covers: "January 2025 only", note: "Where the monthly targets come from." },
    { sheet: "INVESTORS", covers: "2019 to 2023", note: "Interest as of 2024." },
    { sheet: "SALARY", covers: "2025" },
    { sheet: "—", covers: "No 2026", note: "Nothing in this file is from 2026." },
  ],
  "alm-management": [
    { sheet: "IS-2023", covers: "January to December 2023", used: true },
    { sheet: "IS-2024", covers: "January to December 2024", used: true, note: "There is also an \"IS-2024 with other income\" version." },
    { sheet: "IS-2025", covers: "January to December 2025", used: true, note: "Its title still says \"FOR THE YEAR ENDED DECEMBER 31, 2024\" (copied from the year before); the figures are 2025." },
    { sheet: "IS-2025 with income", covers: "January to October 2025", note: "November and December almost empty. Not used: counts separation pay and tax balances as income." },
    { sheet: "IS 2026", covers: "Empty", note: "A template: only two January bonus lines (₱30,000 and ₱20,000). Its title also says 2024." },
    { sheet: "AOEP 2026", covers: "January 2026 only", note: "Dated 30 January 2026, only January started." },
    { sheet: "SUMMARY OF 3 BUSINESS", covers: "2024", note: "Net profit 2024 of the three businesses." },
    { sheet: "HMO-OI", covers: "2025", note: "ASCOM PF 2025, by month." },
    { sheet: "GOV DUES PENALTY", covers: "November 2023 to May 2024" },
    { sheet: "OTHER INCOME", covers: "2023, as of November" },
    { sheet: "Daily Monitoring", covers: "January to February 2023", note: "Headcount monitoring 2023." },
  ],
};

const books = {
  businesses: {
    "nam-builders": {
      file: path.basename(args.builders),
      months: B.months,
      sources: B.sources,
      inventory: INVENTORY["nam-builders"],
      targets: { sales: 250_000, gross_income: 37_500 },
      unconfirmed_targets: ["sales", "gross_income"],
      notes: [
        "Gross sales is P.O. received (contract value) and gross income is actual income, from the sheet's own monthly summary: the Contract net fee line holds contract value Jan–Jun but only income from July.",
        "Net income is that income less the office and admin costs: −₱607k for 2025 against the sheet's own −₱298k. Most of the gap is December's Uni-President job, which is in the sheet's revenue line (₱312k) but has no actual income filled in yet.",
        "Proposed target, not yet scored: ₱3M a year (₱2M Industrial + ₱1M Housing) at 15%, so ₱250k sales and ₱37.5k income a month. Scored once the owner confirms per year or per month.",
      ],
    },
    "nam-trading": {
      file: path.basename(args.opc),
      months: O.months,
      sources: O.sources,
      inventory: INVENTORY["nam-trading"],
      // Sales is judged against the scorecard's own target (Targets page, ₱3M/₱4.2M a quarter):
      // see TARGET_FROM_SCORECARD in src/lib/books.ts. These two wait for the owner's approval.
      targets: { gross_income: 200_000, net_income: 36_630 },
      unconfirmed_targets: ["gross_income", "net_income"],
      notes: [
        "Commissions are counted once: the second commission line under expenses (marked ON HOLD, ₱321,740 for 2025) is left out. To confirm it was cancelled.",
        "Customers come from the P.O. list, April on; January to March are not itemised.",
        "About ₱761k of 2025 sales went to the group's own companies; the group totals still include them.",
        "Sales target: the scorecard's own (Targets page), ₱3,000,000 a month in Q1–Q2 and ₱4,200,000 a month in Q3–Q4. The board and the scorecard read the same one.",
        "Proposed, not yet scored: gross income ₱200k and net income ₱36,630 a month, from the 2025 TARGET sheet, which only filled in January. Scored once the owner approves them.",
      ],
    },
    "alm-management": {
      file: path.basename(args.alm),
      months: A.months,
      sources: A.sources,
      inventory: INVENTORY["alm-management"],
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
