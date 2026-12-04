import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { chartFrame, useChartBox, useInChartRow } from "./chart-fill";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  Treemap,
  XAxis,
  YAxis,
} from "recharts";
import { format, parseISO } from "date-fns";
import { ArrowDownRight, ArrowUpRight, X } from "lucide-react";
import { compactMoney, money, unitValue } from "../lib/format";
import { BIZ, OTHER_COLOR, bizBySlug, isOther, type Biz } from "../lib/analytics";
import type { Unit } from "../lib/scoring";
import { cn } from "../lib/utils";
import { Card } from "./ui";
import { TipBox, axis } from "./viz";

/*
 * The analytics kit. Every chart reads the page's filters from the address
 * (?b= business, ?c= customer, ?l= line, ?mo= month) and a click on a mark sets
 * one, so the whole page narrows to it — the drill-down. Back undoes a click.
 * Colours follow the entity (a business keeps its colour on every chart), never
 * its rank, and every chart has a legend or labels, so colour is never alone.
 */

const GRID = "#e8eaee";
const AXIS_LINE = { stroke: "#d9dce2" };
const DIM = 0.3;

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export type FilterKey = "b" | "c" | "l" | "mo";

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const get = (k: FilterKey) => params.get(k);
  /** Sets a filter; the same value again clears it. Pushes history so Back steps out of a drill. */
  const set = (k: FilterKey, v: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v == null || next.get(k) === v) next.delete(k);
      else next.set(k, v);
      // A customer or line belongs to a business; changing business drops them.
      if (k === "b") {
        next.delete("c");
        next.delete("l");
      }
      return next;
    });
  /** Several filters at once, e.g. a treemap tile is a business and a customer. */
  const drill = (values: Partial<Record<FilterKey, string | null>>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      // A new business drops the customer and line of the old one, unless they're set here too.
      if ("b" in values) {
        if (!("c" in values)) next.delete("c");
        if (!("l" in values)) next.delete("l");
      }
      for (const [k, v] of Object.entries(values)) {
        if (v == null) next.delete(k);
        else next.set(k, v);
      }
      return next;
    });
  const clear = () =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      (["b", "c", "l", "mo"] as const).forEach((k) => next.delete(k));
      return next;
    });
  return { biz: get("b"), customer: get("c"), line: get("l"), month: get("mo"), set, drill, clear };
}

/** The business chips and the drill path: All › NAM Trading › Kalinaw Steel › Oct 2026. */
export function FilterBar({ lineNoun = "line", noBusiness = false, biz }: { lineNoun?: string; noBusiness?: boolean; biz?: Biz }) {
  const f = useFilters();
  const b = biz ?? bizBySlug(f.biz);
  const crumbs: { key: FilterKey; label: string; value: string }[] = [];
  if (f.customer) crumbs.push({ key: "c", label: b?.customerNoun ?? "Customer", value: f.customer });
  if (f.line) crumbs.push({ key: "l", label: b?.lineNoun ?? lineNoun, value: f.line });
  if (f.month) crumbs.push({ key: "mo", label: "Month", value: format(parseISO(f.month), "MMM yyyy") });
  const chip = "inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full px-3 text-[13px] font-medium transition-colors";

  return (
    <div className={cn("space-y-2.5", (!noBusiness || crumbs.length > 0) && "mb-5")}>
      {!noBusiness && (
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Business">
          <button
            type="button"
            onClick={() => f.set("b", null)}
            aria-pressed={!f.biz}
            className={cn(chip, !f.biz ? "bg-brand-700 text-mist-50 shadow-level-2" : "bg-mist-100 text-ink-soft hover:bg-mist-200")}
          >
            All businesses
          </button>
          {BIZ.map((x) => (
            <button
              key={x.slug}
              type="button"
              onClick={() => f.set("b", x.slug)}
              aria-pressed={f.biz === x.slug}
              className={cn(
                chip,
                f.biz === x.slug ? "bg-white text-ink shadow-level-2 ring-2 ring-inset" : "bg-mist-100 text-ink-soft hover:bg-mist-200",
              )}
              style={f.biz === x.slug ? ({ "--tw-ring-color": x.color } as React.CSSProperties) : undefined}
            >
              <span className="size-2.5 rounded-full" style={{ background: x.color }} aria-hidden />
              {x.name}
            </button>
          ))}
        </div>
      )}
      {crumbs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="text-ink-muted">Drilled into</span>
          {crumbs.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => f.set(c.key, null)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand-50 py-1 pr-2 pl-3 font-medium text-brand-700 hover:bg-brand-100"
              title={`Remove: ${c.label}`}
            >
              <span className="text-brand-700/70">{c.label}:</span> {c.value}
              <X className="size-3.5" />
            </button>
          ))}
          <button type="button" onClick={f.clear} className="cursor-pointer px-2 text-ink-muted hover:text-ink hover:underline">
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Frames
// ---------------------------------------------------------------------------

export function ChartCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    // @container: a chart on its own sizes itself off the card's width (chart-fill.tsx).
    // The body is a column so a chart in a ChartRow can take the height that's left.
    <Card className={cn("@container flex min-w-0 flex-col", className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-medium text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className={cn("flex min-w-0 flex-1 flex-col px-5 pb-5", bodyClassName)}>{children}</div>
    </Card>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? (
            <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} aria-hidden />
          ) : (
            <span className="size-2.5 rounded-[3px]" style={{ background: i.color }} aria-hidden />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** A headline number with its change and a sparkline; links to the page that explains it. */
export function KpiTile({
  label,
  value,
  now,
  before,
  unit,
  spark,
  to,
  lowerIsBetter = false,
  sub,
}: {
  label: string;
  value?: string;
  now: number | null;
  before: number | null;
  unit: Unit;
  spark: number[];
  to?: string;
  lowerIsBetter?: boolean;
  sub?: string;
}) {
  const diff = now != null && before != null ? (unit === "pct" ? now - before : before ? ((now - before) / Math.abs(before)) * 100 : null) : null;
  const good = diff == null ? null : lowerIsBetter ? diff <= 0 : diff >= 0;
  const body = (
    <Card className={cn("lift relative h-full overflow-hidden p-4 sm:p-5", to && "transition-shadow hover:shadow-level-3")}>
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 font-display text-[24px] leading-tight text-ink tabular-nums sm:text-[28px]">{value ?? unitValue(now, unit)}</p>
      <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-1.5 text-xs">
        {diff != null && (
          <span className={cn("inline-flex items-center gap-0.5 font-medium whitespace-nowrap", good ? "text-good" : "text-off")}>
            {diff >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(diff).toFixed(1)}
            {unit === "pct" ? " pts" : "%"}
          </span>
        )}
        <span className="min-w-0 basis-full truncate text-ink-muted sm:basis-auto">{sub ?? "vs the period before"}</span>
      </div>
      {spark.length > 1 && (
        <div className="mt-3 h-10" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark.map((v, i) => ({ i, v }))} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={`spark-${label.replace(/\W/g, "")}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1d5ba4" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="#1d5ba4" stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Area dataKey="v" stroke="#1d5ba4" strokeWidth={2} fill={`url(#spark-${label.replace(/\W/g, "")})`} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
  return to ? (
    <Link to={to} className="block h-full rounded-2xl focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none">
      {body}
    </Link>
  ) : (
    body
  );
}

const fmt = (v: number, unit: Unit) => (unit === "php" ? compactMoney(v) : unitValue(v, unit));
const full = (v: number, unit: Unit) => (unit === "php" ? money(v) : unitValue(v, unit, { full: true }));

// ---------------------------------------------------------------------------
// Donut
// ---------------------------------------------------------------------------

export interface Part {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** Parts of a whole: a donut with the total in the middle, and the legend as a table beside it. */
export function Donut({
  parts,
  unit = "php",
  active,
  onPick,
  centerLabel = "Total",
}: {
  parts: Part[];
  unit?: Unit;
  active?: string | null;
  onPick?: (key: string) => void;
  centerLabel?: string;
}) {
  const sum = parts.reduce((a, p) => a + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="@container">
    <div className="flex flex-col items-center gap-4 @[440px]:flex-row">
      <div className="relative size-[180px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              content={({ active: on, payload }) => {
                if (!on || !payload?.length) return null;
                const p = payload[0].payload as Part;
                return <TipBox title={p.label} rows={[["Value", full(p.value, unit)], ["Share", `${((p.value / sum) * 100).toFixed(1)}%`]]} />;
              }}
            />
            <Pie
              data={shown}
              dataKey="value"
              nameKey="label"
              innerRadius={58}
              outerRadius={86}
              paddingAngle={1.5}
              stroke="#fff"
              strokeWidth={2}
              cornerRadius={4}
              isAnimationActive={false}
              onClick={(d: { payload?: Part }) => d?.payload && onPick?.(d.payload.key)}
              cursor={onPick ? "pointer" : undefined}
            >
              {shown.map((p) => (
                <Cell key={p.key} fill={p.color} fillOpacity={active && active !== p.key ? DIM : 1} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] tracking-[0.12em] text-ink-muted uppercase">{centerLabel}</span>
          <span className="font-display text-lg leading-tight text-ink tabular-nums">{fmt(sum, unit)}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-0.5">
        {shown.map((p) => (
          <li key={p.key}>
            <button
              type="button"
              disabled={!onPick}
              onClick={() => onPick?.(p.key)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors enabled:cursor-pointer enabled:hover:bg-mist-50",
                active && active !== p.key && "opacity-45",
                active === p.key && "bg-mist-50",
              )}
            >
              <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-ink-soft">{p.label}</span>
              <span className="shrink-0 text-ink tabular-nums">{fmt(p.value, unit)}</span>
              <span className="w-10 shrink-0 text-right text-xs text-ink-muted tabular-nums">{sum ? Math.round((p.value / sum) * 100) : 0}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bars
// ---------------------------------------------------------------------------

export interface Series {
  key: string;
  label: string;
  color: string;
}

type MonthRow = { period: string; label: string } & Record<string, number | string | null>;

/** Months along the bottom, one stacked bar each (a segment per series). Click a month to drill into it. */
export function StackedMonths({
  data,
  series,
  unit = "php",
  active,
  onPick,
  height = 260,
  target,
}: {
  data: MonthRow[];
  series: Series[];
  unit?: Unit;
  active?: string | null;
  onPick?: (period: string) => void;
  height?: number;
  target?: number | null;
}) {
  const box = useChartBox(height);
  return (
    <div className={chartFrame}>
      {series.length > 1 && <Legend items={series} />}
      <div className={box.className} style={box.style}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={AXIS_LINE} interval="preserveStartEnd" />
            <YAxis tick={axis} tickLine={false} axisLine={false} width={unit === "php" ? 56 : 40} tickFormatter={(v: number) => fmt(v, unit)} />
            {target != null && <ReferenceLine y={target} stroke="#5d6470" strokeDasharray="5 4" label={{ value: "Target", position: "insideTopRight", fontSize: 10, fill: "#5d6470" }} />}
            <Tooltip
              cursor={{ fill: "rgba(29,91,164,0.06)" }}
              content={({ active: on, payload, label }) => {
                if (!on || !payload?.length) return null;
                const row = payload[0].payload as MonthRow;
                const rows: [string, string][] = series.map((s) => [s.label, full(Number(row[s.key] ?? 0), unit)]);
                if (series.length > 1) rows.push(["Total", full(series.reduce((a, s) => a + Number(row[s.key] ?? 0), 0), unit)]);
                return <TipBox title={String(label)} rows={rows} />;
              }}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="a"
                fill={s.color}
                stroke="#fff"
                strokeWidth={series.length > 1 ? 1 : 0}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={40}
                isAnimationActive={false}
                cursor={onPick ? "pointer" : undefined}
                onClick={(d: { payload?: MonthRow }) => d?.payload && onPick?.(d.payload.period)}
              >
                {data.map((d) => (
                  <Cell key={d.period} fillOpacity={active && active !== d.period ? DIM : 1} />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Ranked horizontal bars, built in HTML so long names wrap neatly on a phone. Click a row to drill into it. */
export function RankBars({
  rows,
  unit = "php",
  active,
  onPick,
  color = "#1d5ba4",
  colorOf,
  share = true,
  target,
  max: maxIn,
}: {
  rows: { label: string; value: number; key?: string; sub?: string }[];
  unit?: Unit;
  active?: string | null;
  onPick?: (key: string) => void;
  color?: string;
  colorOf?: (key: string) => string;
  share?: boolean;
  target?: number;
  max?: number;
}) {
  const max = maxIn ?? Math.max(...rows.map((r) => r.value), target ?? 0, 1);
  const sum = rows.reduce((a, r) => a + r.value, 0);
  // Beside a taller chart, a short list spreads its rows over the card instead of leaving a gap below.
  const inRow = useInChartRow();
  return (
    <ul className={inRow ? "flex flex-1 flex-col justify-evenly gap-1" : "space-y-1"}>
      {rows.map((r) => {
        const key = r.key ?? r.label;
        const c = isOther(r.label) ? OTHER_COLOR : (colorOf?.(key) ?? color);
        return (
          <li key={key}>
            <button
              type="button"
              disabled={!onPick || isOther(r.label)}
              onClick={() => onPick?.(key)}
              className={cn(
                "block w-full rounded-lg px-2 py-1.5 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-mist-50",
                active && active !== key && "opacity-45",
                active === key && "bg-mist-50",
              )}
            >
              <span className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-ink-soft">
                  {r.label}
                  {r.sub && <span className="ml-1.5 text-xs text-ink-muted">{r.sub}</span>}
                </span>
                <span className="shrink-0 text-ink tabular-nums">
                  {fmt(r.value, unit)}
                  {share && unit === "php" && sum > 0 && <span className="ml-1.5 text-xs text-ink-muted">{Math.round((r.value / sum) * 100)}%</span>}
                </span>
              </span>
              <span className="relative block h-2 rounded-full bg-mist-100">
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: c }} />
                {target != null && <span className="absolute -inset-y-1 w-0.5 rounded bg-ink-soft" style={{ left: `${(target / max) * 100}%` }} title={`Target ${fmt(target, unit)}`} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

/** Several series over the months, on one scale. Names sit at the line ends as well as in the legend. */
export function Lines({
  data,
  series,
  unit,
  reference,
  height = 260,
  onPick,
  active,
  dashedKeys = [],
}: {
  data: MonthRow[];
  series: Series[];
  unit: Unit;
  reference?: { value: number; label: string };
  height?: number;
  onPick?: (period: string) => void;
  active?: string | null;
  dashedKeys?: string[];
}) {
  const vals = data.flatMap((d) => series.map((s) => d[s.key])).filter((v): v is number => typeof v === "number");
  // Percentages sit near their range, and go below zero when something shrank (growth).
  const low = Math.min(...vals, reference?.value ?? 100);
  const lo = unit === "pct" ? (low < 0 ? Math.floor(low - 2) : Math.max(0, Math.floor(low - 2))) : Math.min(0, ...vals);
  const hi = unit === "pct" ? Math.min(100, Math.ceil(Math.max(...vals, reference?.value ?? 0) + 1)) : "auto";
  const box = useChartBox(height);
  return (
    <div className={chartFrame}>
      <Legend items={series.map((s) => ({ ...s, dashed: dashedKeys.includes(s.key) }))} />
      <div className={box.className} style={box.style}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(e: { activeLabel?: string | number; activeIndex?: number | string | null }) => {
              const i = Number(e?.activeIndex);
              if (onPick && Number.isFinite(i) && data[i]) onPick(data[i].period);
            }}
          >
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={AXIS_LINE} interval="preserveStartEnd" />
            <YAxis tick={axis} tickLine={false} axisLine={false} width={unit === "php" ? 56 : 40} domain={[lo, hi]} tickFormatter={(v: number) => fmt(v, unit)} />
            {reference && (
              <ReferenceLine y={reference.value} stroke="#5d6470" strokeDasharray="5 4" label={{ value: reference.label, position: "insideBottomRight", fontSize: 10, fill: "#5d6470" }} />
            )}
            {active && <ReferenceLine x={data.find((d) => d.period === active)?.label} stroke="#1d5ba4" strokeOpacity={0.35} strokeWidth={10} />}
            <Tooltip
              cursor={{ stroke: "#9aa1ad", strokeDasharray: "3 3" }}
              content={({ active: on, payload, label }) => {
                if (!on || !payload?.length) return null;
                const row = payload[0].payload as MonthRow;
                return <TipBox title={String(label)} rows={series.map((s) => [s.label, row[s.key] == null ? "—" : full(Number(row[s.key]), unit)])} />;
              }}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={dashedKeys.includes(s.key) ? "5 4" : undefined}
                dot={false}
                activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Waterfall
// ---------------------------------------------------------------------------

/** Revenue, each cost taken off in turn, and what is left. */
export function Waterfall({ start, steps, endLabel, height = 280 }: { start: { label: string; value: number }; steps: { label: string; value: number }[]; endLabel: string; height?: number }) {
  let run = start.value;
  const rows: { label: string; base: number; value: number; kind: "total" | "cost" }[] = [{ label: start.label, base: 0, value: start.value, kind: "total" }];
  for (const s of steps) {
    run -= s.value;
    rows.push({ label: s.label, base: run, value: s.value, kind: "cost" });
  }
  rows.push({ label: endLabel, base: 0, value: run, kind: "total" });
  const box = useChartBox(height);
  return (
    <div className={chartFrame}>
      <Legend items={[{ label: "Totals", color: "#1d5ba4" }, { label: "Costs taken off", color: "#eb6834" }]} />
      <div className={box.className} style={box.style}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="label" tick={{ ...axis, fontSize: 10 }} tickLine={false} axisLine={AXIS_LINE} interval={0} />
            <YAxis tick={axis} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => compactMoney(v)} />
            <Tooltip
              cursor={{ fill: "rgba(29,91,164,0.06)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return (
                  <TipBox
                    title={r.label}
                    rows={[[r.kind === "cost" ? "Taken off" : "Amount", money(r.value)], ["Share of gross sales", `${((r.value / start.value) * 100).toFixed(1)}%`]]}
                  />
                );
              }}
            />
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="value" stackId="w" radius={[4, 4, 4, 4]} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.label} fill={r.kind === "cost" ? "#eb6834" : "#1d5ba4"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Treemap
// ---------------------------------------------------------------------------

interface Tile {
  name: string;
  size: number;
  biz: string;
  color: string;
  [k: string]: unknown;
}

/** Every customer of every business as a tile sized by sales, coloured by its business. Click to drill in. */
export function CustomerTreemap({ tiles, onPick, height = 320 }: { tiles: Tile[]; onPick?: (t: Tile) => void; height?: number }) {
  const sum = tiles.reduce((a, t) => a + t.size, 0);
  const box = useChartBox(height);
  return (
    <div className={chartFrame}>
      <Legend items={[...new Set(tiles.map((t) => t.biz))].map((slug) => ({ label: bizBySlug(slug)?.name ?? slug, color: bizBySlug(slug)?.color ?? OTHER_COLOR }))} />
      <div className={box.className} style={box.style}>
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={tiles}
            dataKey="size"
            nameKey="name"
            aspectRatio={1.6}
            isAnimationActive={false}
            onClick={(n: unknown) => {
              const t = n as Partial<Tile> & { payload?: Tile };
              const tile = t.payload ?? (t as Tile);
              if (onPick && tile?.biz) onPick(tile);
            }}
            content={(props: unknown) => {
              const p = props as { x: number; y: number; width: number; height: number; name?: string; size?: number; color?: string; depth?: number };
              if (p.depth === 0 || !p.color) return <g />;
              const big = p.width > 70 && p.height > 34;
              return (
                <g style={{ cursor: onPick ? "pointer" : undefined }}>
                  <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={6} fill={p.color} stroke="#fff" strokeWidth={2} />
                  {big && (
                    <>
                      <text x={p.x + 8} y={p.y + 18} fill="#fff" fontSize={11.5} fontWeight={600} style={{ pointerEvents: "none" }}>
                        {String(p.name).length > p.width / 7 ? `${String(p.name).slice(0, Math.floor(p.width / 7) - 1)}…` : p.name}
                      </text>
                      {p.height > 46 && (
                        <text x={p.x + 8} y={p.y + 34} fill="#fff" fillOpacity={0.85} fontSize={11} style={{ pointerEvents: "none" }}>
                          {compactMoney(p.size ?? 0)} · {sum ? Math.round(((p.size ?? 0) / sum) * 100) : 0}%
                        </text>
                      )}
                    </>
                  )}
                </g>
              );
            }}
          >
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const t = payload[0].payload as Tile;
                return <TipBox title={t.name} rows={[["Business", bizBySlug(t.biz)?.name ?? t.biz], ["Sales", money(t.size)], ["Share", `${((t.size / sum) * 100).toFixed(1)}%`]]} />;
              }}
            />
          </Treemap>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Heatmap
// ---------------------------------------------------------------------------

const RAMP: [number, number, number][] = [
  [238, 244, 252],
  [205, 226, 251],
  [134, 182, 239],
  [42, 120, 214],
  [28, 92, 171],
  [13, 54, 107],
];

function rampColor(t: number) {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const c = RAMP[i].map((v, k) => Math.round(v + (RAMP[i + 1][k] - v) * f));
  return { bg: `rgb(${c.join(",")})`, dark: t > 0.45 };
}

/** Rows × months, darker for more. Click a cell to drill into that row and month. */
export function Heatmap({
  rows,
  months,
  unit = "php",
  onPick,
  activeRow,
  activeMonth,
}: {
  rows: { key: string; label: string; values: number[] }[];
  months: string[];
  unit?: Unit;
  onPick?: (row: string, month: string) => void;
  activeRow?: string | null;
  activeMonth?: string | null;
}) {
  const all = rows.flatMap((r) => r.values);
  const max = Math.max(...all, 1);
  const min = unit === "pct" ? Math.min(...all) : 0;
  return (
    <div className="no-scrollbar -mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[640px] border-separate border-spacing-[3px] text-[11px]">
        <thead>
          <tr>
            <th className="w-40" />
            {months.map((m) => (
              <th key={m} className={cn("pb-1 font-normal text-ink-muted", activeMonth === m && "font-semibold text-ink")}>
                {format(parseISO(m), "MMM")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={cn(activeRow && activeRow !== r.key && "opacity-45")}>
              <th className="max-w-40 truncate pr-2 text-left text-[12px] font-normal text-ink-soft" title={r.label}>
                {r.label}
              </th>
              {r.values.map((v, i) => {
                const c = rampColor((v - min) / (max - min || 1));
                const on = (!activeMonth || activeMonth === months[i]) && (!activeRow || activeRow === r.key);
                return (
                  <td key={months[i]} className="p-0">
                    <button
                      type="button"
                      disabled={!onPick}
                      onClick={() => onPick?.(r.key, months[i])}
                      title={`${r.label}, ${format(parseISO(months[i]), "MMMM yyyy")}: ${full(v, unit)}`}
                      className={cn("h-8 w-full rounded-md text-center tabular-nums transition-transform enabled:cursor-pointer enabled:hover:scale-[1.06]", !on && "opacity-50")}
                      style={{ background: c.bg, color: c.dark ? "#fff" : "#3a3f48" }}
                    >
                      {unit === "php" ? compactMoney(v).replace("₱", "") : unitValue(v, unit)}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center justify-end gap-2 text-[11px] text-ink-muted">
        Less
        <span className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${RAMP.map((c) => `rgb(${c.join(",")})`).join(",")})` }} />
        More
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

/** Ordered stages as narrowing bars, with how many made it to the next. */
export function Funnel({ stages, colors, by = "value" }: { stages: { label: string; count: number; value: number }[]; colors: string[]; by?: "value" | "count" }) {
  const size = (s: { count: number; value: number }) => (by === "count" ? s.count : s.value);
  const max = Math.max(...stages.map(size), 1);
  return (
    <ol className="space-y-1.5">
      {stages.map((s, i) => (
        <li key={s.label}>
          <div className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-[13px] text-ink-soft">{s.label}</span>
            <div className="flex min-w-0 flex-1 justify-center">
              <div
                className="flex h-9 items-center justify-center rounded-lg text-[12px] font-medium text-white tabular-nums"
                style={{ width: `${Math.max(14, (size(s) / max) * 100)}%`, background: colors[Math.min(i, colors.length - 1)] }}
                title={`${s.label}: ${s.count} quotes, ${money(s.value)}`}
              >
                {by === "count" ? `${s.count.toLocaleString()} quotes` : compactMoney(s.value)}
              </div>
            </div>
            <span className="w-16 shrink-0 text-right text-xs text-ink-muted tabular-nums">{by === "count" ? compactMoney(s.value) : `${s.count.toLocaleString()} quotes`}</span>
          </div>
          {i < stages.length - 1 && (
            <p className="py-0.5 text-center text-[11px] text-ink-muted">↓ {size(stages[i]) ? Math.round((size(stages[i + 1]) / size(stages[i])) * 100) : 0}% move on</p>
          )}
        </li>
      ))}
    </ol>
  );
}

/** A progress bar for a table cell. */
export function Progress({ value, color = "#1d5ba4", className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-mist-100", className)}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value * 100))}%`, background: color }} />
    </div>
  );
}
