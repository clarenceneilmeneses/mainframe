import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, CornerLeftUp, RotateCcw, SlidersHorizontal } from "lucide-react";
import { compactMoney, money, unitValue } from "../lib/format";
import { BIZ, MEASURES, type Measure } from "../lib/analytics";
import type { Unit } from "../lib/scoring";
import { cn } from "../lib/utils";

/*
 * Each chart's own filters, the Power BI way: a Filters button on the chart
 * opens what that chart can be cut by (what to add up, which businesses, how
 * many months, how to split, chart or table). They touch only that chart, and
 * the button shows how many are changed from the default. Drilling is the
 * other half: a click on a slice, bar or year goes one level down inside the
 * chart, and the path above it steps back up.
 */

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export type View = "chart" | "table";

export interface ChartOptions {
  measure: Measure;
  /** Business slugs shown; all of them when empty. */
  biz: string[];
  /** Months back from the period's last month. */
  window: number;
  split: string;
  compare: boolean;
  view: View;
}

const BASE: ChartOptions = { measure: "revenue", biz: [], window: 12, split: "biz", compare: true, view: "chart" };

/** One chart's filters, kept while the page is open. */
export function useChartOptions(defaults: Partial<ChartOptions> = {}) {
  const start = { ...BASE, ...defaults };
  const [o, setO] = useState<ChartOptions>(start);
  const set = <K extends keyof ChartOptions>(k: K, v: ChartOptions[K]) => setO((x) => ({ ...x, [k]: v }));
  const changed = (Object.keys(start) as (keyof ChartOptions)[]).filter((k) => JSON.stringify(o[k]) !== JSON.stringify(start[k])).length;
  return { o, set, reset: () => setO(start), changed };
}

export type Options = ReturnType<typeof useChartOptions>;

/** The businesses a chart shows, in the fixed order (so colours never move). */
export const shownBiz = (o: ChartOptions) => (o.biz.length ? BIZ.filter((b) => o.biz.includes(b.slug)) : BIZ);

/** A drill path: the levels clicked into, top first. */
export function useDrillPath<T>() {
  const [path, setPath] = useState<T[]>([]);
  return {
    path,
    depth: path.length,
    down: (step: T) => setPath((p) => [...p, step]),
    up: () => setPath((p) => p.slice(0, -1)),
    to: (n: number) => setPath((p) => p.slice(0, n)),
    reset: () => setPath([]),
  };
}

// ---------------------------------------------------------------------------
// The Filters button and its panel
// ---------------------------------------------------------------------------

type Section = "measure" | "biz" | "window" | "split" | "compare" | "view";

export function FilterMenu({
  opts,
  show,
  splits,
  windows = [6, 12, 24],
  measures = MEASURES,
}: {
  opts: Options;
  show: Section[];
  splits?: { value: string; label: string; disabled?: boolean }[];
  windows?: number[];
  measures?: { value: Measure; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { o, set, reset, changed } = opts;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggleBiz = (slug: string) => {
    const all = o.biz.length ? o.biz : BIZ.map((b) => b.slug);
    const next = all.includes(slug) ? all.filter((s) => s !== slug) : [...all, slug];
    // Never none; all of them is the same as no filter.
    if (next.length === 0) return;
    set("biz", next.length === BIZ.length ? [] : BIZ.map((b) => b.slug).filter((s) => next.includes(s)));
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
          changed ? "bg-brand-50 text-brand-700 ring-1 ring-brand-200 ring-inset" : "text-ink-muted ring-1 ring-mist-200 ring-inset hover:bg-mist-50 hover:text-ink",
        )}
      >
        <SlidersHorizontal className="size-3.5" />
        Filters
        {changed > 0 && <span className="grid size-4 place-items-center rounded-full bg-brand-700 text-[10px] text-white">{changed}</span>}
      </button>
      {open && (
        <div className="absolute top-10 right-0 z-30 w-[272px] space-y-4 rounded-2xl bg-white p-4 shadow-level-3 ring-1 ring-mist-200">
          {show.includes("measure") && (
            <Group label="Show">
              <Pills value={o.measure} onChange={(v) => set("measure", v)} items={measures} />
            </Group>
          )}
          {show.includes("biz") && (
            <Group label="Businesses">
              <ul className="space-y-1">
                {BIZ.map((b) => {
                  const on = !o.biz.length || o.biz.includes(b.slug);
                  return (
                    <li key={b.slug}>
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13px] text-ink-soft hover:bg-mist-50">
                        <input type="checkbox" checked={on} onChange={() => toggleBiz(b.slug)} className="size-4 accent-brand-700" />
                        <span className="size-2.5 rounded-full" style={{ background: b.color }} aria-hidden />
                        {b.name}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Group>
          )}
          {show.includes("split") && splits && (
            <Group label="Split by">
              <Pills value={o.split} onChange={(v) => set("split", v)} items={splits} />
            </Group>
          )}
          {show.includes("window") && (
            <Group label="Months shown">
              <Pills value={String(o.window)} onChange={(v) => set("window", Number(v))} items={windows.map((n) => ({ value: String(n), label: `${n}` }))} />
            </Group>
          )}
          {show.includes("compare") && (
            <Group label="Compare">
              <Pills
                value={o.compare ? "y" : "n"}
                onChange={(v) => set("compare", v === "y")}
                items={[
                  { value: "y", label: "A year earlier" },
                  { value: "n", label: "Off" },
                ]}
              />
            </Group>
          )}
          {show.includes("view") && (
            <Group label="View as">
              <Pills
                value={o.view}
                onChange={(v) => set("view", v as View)}
                items={[
                  { value: "chart", label: "Chart" },
                  { value: "table", label: "Table" },
                ]}
              />
            </Group>
          )}
          <div className="flex items-center justify-between border-t border-mist-200 pt-3">
            <button type="button" onClick={reset} disabled={!changed} className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-ink-muted enabled:hover:text-ink disabled:cursor-default disabled:opacity-40">
              <RotateCcw className="size-3.5" /> Reset
            </button>
            <button type="button" onClick={() => setOpen(false)} className="cursor-pointer rounded-full bg-brand-700 px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-brand-700/90">
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold tracking-[0.1em] text-ink-muted uppercase">{label}</p>
      {children}
    </div>
  );
}

function Pills<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; disabled?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          disabled={it.disabled}
          onClick={() => onChange(it.value)}
          aria-pressed={value === it.value}
          className={cn(
            "cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35",
            value === it.value ? "bg-brand-700 text-white" : "bg-mist-100 text-ink-soft enabled:hover:bg-mist-200",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Drill path and the "what's on" line
// ---------------------------------------------------------------------------

/** All businesses › NAM Supply › Kalinaw Steel, each step clickable, with Up. */
export function DrillPath({ root, steps, onTo }: { root: string; steps: string[]; onTo: (depth: number) => void }) {
  if (!steps.length) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1 text-[12px]">
      <button type="button" onClick={() => onTo(steps.length - 1)} className="mr-1 inline-flex cursor-pointer items-center gap-1 rounded-full bg-mist-100 px-2 py-0.5 font-medium text-ink-soft hover:bg-mist-200" title="Drill up">
        <CornerLeftUp className="size-3" /> Up
      </button>
      <button type="button" onClick={() => onTo(0)} className="cursor-pointer text-brand-700 hover:underline">
        {root}
      </button>
      {steps.map((s, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          <ChevronRight className="size-3 text-ink-muted" />
          {i === steps.length - 1 ? (
            <span className="font-medium text-ink">{s}</span>
          ) : (
            <button type="button" onClick={() => onTo(i + 1)} className="cursor-pointer text-brand-700 hover:underline">
              {s}
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

/** A short line under the title saying which filters are on, so a changed chart never passes for the default. */
export function filterNote(o: ChartOptions, extra: string[] = []) {
  const bits = [...extra];
  if (o.biz.length) bits.push(shownBiz(o).map((b) => b.name.replace(/^NAM /, "").replace(/ Management$/, "")).join(", "));
  return bits.join(" · ");
}

// ---------------------------------------------------------------------------
// Table view
// ---------------------------------------------------------------------------

/** The chart's numbers as a table: one row per label, one column per series, a total when it adds up. */
export function DataTable({
  rows,
  columns,
  unit = "php",
  total = true,
  onPick,
}: {
  rows: { key: string; label: string; values: (number | null)[] }[];
  columns: string[];
  unit?: Unit;
  total?: boolean;
  onPick?: (key: string) => void;
}) {
  const fmt = (v: number | null) => (v == null ? "—" : unit === "php" ? compactMoney(v) : unitValue(v, unit));
  const sums = columns.map((_, i) => rows.reduce((a, r) => a + (r.values[i] ?? 0), 0));
  return (
    <div className="no-scrollbar -mx-5 max-h-[340px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-white">
          <tr className="border-b border-mist-200 text-left text-xs text-ink-muted">
            <th className="px-5 py-2 font-medium"></th>
            {columns.map((c) => (
              <th key={c} className="px-3 py-2 text-right font-medium whitespace-nowrap last:pr-5">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.key}
              onClick={onPick ? () => onPick(r.key) : undefined}
              className={cn("border-b border-mist-100", onPick && "cursor-pointer hover:bg-mist-50")}
            >
              <td className="px-5 py-2 text-ink-soft">{r.label}</td>
              {r.values.map((v, i) => (
                <td key={i} className="px-3 py-2 text-right text-ink tabular-nums last:pr-5" title={v != null && unit === "php" ? money(v) : undefined}>
                  {fmt(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && unit === "php" && rows.length > 1 && (
          <tfoot>
            <tr className="font-medium">
              <td className="px-5 py-2 text-ink">Total</td>
              {sums.map((v, i) => (
                <td key={i} className="px-3 py-2 text-right text-ink tabular-nums last:pr-5">
                  {fmt(v)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
