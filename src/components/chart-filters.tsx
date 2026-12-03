import { useEffect, useRef, useState, type ReactNode } from "react";
import { addMonths, format, parseISO } from "date-fns";
import { ChevronRight, CornerLeftUp, RotateCcw, SlidersHorizontal } from "lucide-react";
import { compactMoney, money, unitValue } from "../lib/format";
import { BIZ, MEASURES, type Measure } from "../lib/analytics";
import type { Unit } from "../lib/scoring";
import { cn } from "../lib/utils";

/*
 * Each chart's own filters, the Power BI way. A chart lists the sections that
 * make sense for it (F.measure(), F.pick("Customers", …), F.top(), …) and the
 * Filters button opens just those. They touch only that chart, and the button
 * counts how many differ from the chart's defaults. Drilling is the other
 * half: a click on a slice, bar or year goes one level down inside the chart,
 * and the path above it steps back up.
 */

// ---------------------------------------------------------------------------
// State: one flat record per chart
// ---------------------------------------------------------------------------

export type View = "chart" | "table";
type Value = string | string[];

/** The keys every chart shares; anything else a chart names itself (e.g. "customers", "top"). */
export interface ChartOptions {
  measure: Measure;
  /** Business slugs shown; all of them when empty. */
  biz: string[];
  /** Months back from the period's last month. */
  window: number;
  split: string;
  compare: boolean;
  view: View;
  /** Whatever else the chart's own sections hold, by key. */
  x: Record<string, Value>;
}

const BASE: Omit<ChartOptions, "x"> = { measure: "revenue", biz: [], window: 12, split: "biz", compare: true, view: "chart" };

/** One chart's filters, kept while the page is open. `extra` holds the chart's own defaults (e.g. { top: "10", group: "month" }). */
export function useChartOptions(defaults: Partial<Omit<ChartOptions, "x">> = {}, extra: Record<string, Value> = {}) {
  const start: ChartOptions = { ...BASE, ...defaults, x: extra };
  const [o, setO] = useState<ChartOptions>(start);
  const set = <K extends keyof Omit<ChartOptions, "x">>(k: K, v: ChartOptions[K]) => setO((p) => ({ ...p, [k]: v }));
  const setX = (k: string, v: Value) => setO((p) => ({ ...p, x: { ...p.x, [k]: v } }));
  const keys = Object.keys(BASE) as (keyof typeof BASE)[];
  const changed =
    keys.filter((k) => JSON.stringify(o[k]) !== JSON.stringify(start[k])).length +
    Object.keys({ ...start.x, ...o.x }).filter((k) => JSON.stringify(o.x[k] ?? null) !== JSON.stringify(start.x[k] ?? null)).length;
  /** A single choice the chart named. */
  const pick = (k: string) => String(o.x[k] ?? "");
  /** A multi-pick the chart named; an empty list means all. */
  const picks = (k: string) => (Array.isArray(o.x[k]) ? (o.x[k] as string[]) : []);
  return { o, set, setX, pick, picks, reset: () => setO(start), changed };
}

export type Options = ReturnType<typeof useChartOptions>;

/** The businesses a chart shows, in the fixed order (so colours never move). */
export const shownBiz = (o: ChartOptions) => (o.biz.length ? BIZ.filter((b) => o.biz.includes(b.slug)) : BIZ);

/** Keeps the items a multi-pick allows (all when nothing is picked). */
export const keep = <T,>(list: T[], picked: string[], key: (t: T) => string) => (picked.length ? list.filter((t) => picked.includes(key(t))) : list);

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
// Sections a chart can ask for
// ---------------------------------------------------------------------------

type Item = { value: string; label: string; color?: string; disabled?: boolean };

export type SectionDef =
  | { kind: "measure"; label?: string; items?: { value: Measure; label: string }[] }
  | { kind: "biz" }
  | { kind: "window"; items: number[] }
  | { kind: "split"; items: Item[] }
  | { kind: "compare"; label?: string; on?: string }
  | { kind: "view" }
  | { kind: "choice"; key: string; label: string; items: Item[] }
  | { kind: "picks"; key: string; label: string; items: Item[] };

/** Section builders, so a chart reads as a list of what it can be cut by. */
export const F = {
  measure: (items?: { value: Measure; label: string }[], label = "Show"): SectionDef => ({ kind: "measure", items, label }),
  biz: (): SectionDef => ({ kind: "biz" }),
  months: (items = [6, 12, 24]): SectionDef => ({ kind: "window", items }),
  split: (items: Item[]): SectionDef => ({ kind: "split", items }),
  compare: (on = "A year earlier", label = "Compare"): SectionDef => ({ kind: "compare", on, label }),
  view: (): SectionDef => ({ kind: "view" }),
  /** One of a few options, stored under `key`. */
  choice: (key: string, label: string, items: Item[]): SectionDef => ({ kind: "choice", key, label, items }),
  /** Tick the ones to show, stored under `key` (none ticked off = all). */
  picks: (key: string, label: string, items: Item[] | string[]): SectionDef => ({
    kind: "picks",
    key,
    label,
    items: items.map((i) => (typeof i === "string" ? { value: i, label: i } : i)),
  }),
  /** Top 5 / 10 / all, stored under "top". */
  top: (label = "Show"): SectionDef => ({
    kind: "choice",
    key: "top",
    label,
    items: [
      { value: "5", label: "Top 5" },
      { value: "10", label: "Top 10" },
      { value: "all", label: "All" },
    ],
  }),
  /** Biggest first / smallest first / A–Z, stored under "sort". */
  sort: (big = "Biggest first", small = "Smallest first"): SectionDef => ({
    kind: "choice",
    key: "sort",
    label: "Sort",
    items: [
      { value: "desc", label: big },
      { value: "asc", label: small },
      { value: "az", label: "A–Z" },
    ],
  }),
  /** Month or quarter, stored under "group". */
  group: (): SectionDef => ({
    kind: "choice",
    key: "group",
    label: "Group by",
    items: [
      { value: "month", label: "Month" },
      { value: "quarter", label: "Quarter" },
    ],
  }),
};

// ---------------------------------------------------------------------------
// The Filters button and its panel
// ---------------------------------------------------------------------------

export function FilterMenu({ opts, sections }: { opts: Options; sections: SectionDef[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { o, set, setX, picks, reset, changed } = opts;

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

  /** Ticking: never down to none; all ticked is the same as no filter. */
  const toggle = (all: string[], current: string[], v: string, save: (next: string[]) => void) => {
    const on = current.length ? current : all;
    const next = on.includes(v) ? on.filter((s) => s !== v) : [...on, v];
    if (next.length === 0) return;
    save(next.length === all.length ? [] : all.filter((s) => next.includes(s)));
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
        <div className="absolute top-10 right-0 z-30 max-h-[70vh] w-[280px] space-y-4 overflow-y-auto rounded-2xl bg-white p-4 shadow-level-3 ring-1 ring-mist-200">
          {sections.map((s, i) => {
            switch (s.kind) {
              case "measure":
                return (
                  <Group key={i} label={s.label ?? "Show"}>
                    <Pills value={o.measure} onChange={(v) => set("measure", v)} items={s.items ?? MEASURES} />
                  </Group>
                );
              case "biz":
                return (
                  <Group key={i} label="Businesses">
                    <Checks
                      items={BIZ.map((b) => ({ value: b.slug, label: b.name, color: b.color }))}
                      picked={o.biz}
                      onToggle={(v) => toggle(BIZ.map((b) => b.slug), o.biz, v, (n) => set("biz", n))}
                    />
                  </Group>
                );
              case "window":
                return (
                  <Group key={i} label="Months shown">
                    <Pills value={String(o.window)} onChange={(v) => set("window", Number(v))} items={s.items.map((n) => ({ value: String(n), label: String(n) }))} />
                  </Group>
                );
              case "split":
                return (
                  <Group key={i} label="Split by">
                    <Pills value={o.split} onChange={(v) => set("split", v)} items={s.items} />
                  </Group>
                );
              case "compare":
                return (
                  <Group key={i} label={s.label ?? "Compare"}>
                    <Pills
                      value={o.compare ? "y" : "n"}
                      onChange={(v) => set("compare", v === "y")}
                      items={[
                        { value: "y", label: s.on ?? "A year earlier" },
                        { value: "n", label: "Off" },
                      ]}
                    />
                  </Group>
                );
              case "view":
                return (
                  <Group key={i} label="View as">
                    <Pills
                      value={o.view}
                      onChange={(v) => set("view", v as View)}
                      items={[
                        { value: "chart", label: "Chart" },
                        { value: "table", label: "Table" },
                      ]}
                    />
                  </Group>
                );
              case "choice":
                return (
                  <Group key={i} label={s.label}>
                    <Pills value={String(o.x[s.key] ?? "")} onChange={(v) => setX(s.key, v)} items={s.items} />
                  </Group>
                );
              case "picks": {
                const all = s.items.filter((it) => !it.disabled).map((it) => it.value);
                const cur = picks(s.key);
                return (
                  <Group
                    key={i}
                    label={s.label}
                    action={
                      cur.length > 0 && (
                        <button type="button" onClick={() => setX(s.key, [])} className="cursor-pointer text-[11px] font-medium text-brand-700 hover:underline">
                          All
                        </button>
                      )
                    }
                  >
                    <Checks items={s.items} picked={cur} onToggle={(v) => toggle(all, cur, v, (n) => setX(s.key, n))} />
                  </Group>
                );
              }
            }
          })}
          <div className="flex items-center justify-between border-t border-mist-200 pt-3">
            <button
              type="button"
              onClick={reset}
              disabled={!changed}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-ink-muted enabled:hover:text-ink disabled:cursor-default disabled:opacity-40"
            >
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

function Group({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold tracking-[0.1em] text-ink-muted uppercase">{label}</p>
        {action}
      </div>
      {children}
    </div>
  );
}

function Checks({ items, picked, onToggle }: { items: Item[]; picked: string[]; onToggle: (v: string) => void }) {
  return (
    <ul className="space-y-0.5">
      {items.map((it) => (
        <li key={it.value}>
          <label className={cn("flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13px] text-ink-soft", it.disabled ? "opacity-40" : "cursor-pointer hover:bg-mist-50")}>
            <input
              type="checkbox"
              disabled={it.disabled}
              checked={!it.disabled && (!picked.length || picked.includes(it.value))}
              onChange={() => onToggle(it.value)}
              className="size-4 accent-brand-700"
            />
            {it.color && <span className="size-2.5 shrink-0 rounded-full" style={{ background: it.color }} aria-hidden />}
            <span className="min-w-0 truncate">{it.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function Pills({ value, onChange, items }: { value: string; onChange: (v: never) => void; items: Item[] | { value: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {(items as Item[]).map((it) => (
        <button
          key={it.value}
          type="button"
          disabled={it.disabled}
          onClick={() => (onChange as (v: string) => void)(it.value)}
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
// Helpers charts share
// ---------------------------------------------------------------------------

/** Top N of a list already in order; "all" keeps everything. */
export const topOf = <T,>(rows: T[], top: string) => (top && top !== "all" ? rows.slice(0, Number(top)) : rows);

/** Sorts rows by value or name; "Everything else" stays last. */
export function sortRows<T extends { label: string; value: number }>(rows: T[], sort: string) {
  const other = (l: string) => l === "Everything else" || l === "Other sites";
  const named = rows.filter((r) => !other(r.label));
  named.sort((a, b) => (sort === "asc" ? a.value - b.value : sort === "az" ? a.label.localeCompare(b.label) : b.value - a.value));
  return [...named, ...rows.filter((r) => other(r.label))];
}

/**
 * Months, or the same months grouped into quarters: each bucket keeps its months
 * so values can be summed or recomputed. Quarters start whole: the first one is
 * filled back to its first month, so it never shows as a stub.
 */
export function buckets(monthsIn: string[], group: string) {
  let months = monthsIn;
  if (group === "quarter" && months.length) {
    const first = parseISO(months[0]);
    const back = first.getMonth() % 3;
    months = [...Array.from({ length: back }, (_, i) => format(addMonths(first, i - back), "yyyy-MM-dd")), ...months];
  }
  if (group !== "quarter") return months.map((m) => ({ period: m, label: format(parseISO(m), "MMM"), long: format(parseISO(m), "MMM yyyy"), months: [m] }));
  const out: { period: string; label: string; long: string; months: string[] }[] = [];
  for (const m of months) {
    const d = parseISO(m);
    const label = `Q${Math.floor(d.getMonth() / 3) + 1} ${format(d, "yy")}`;
    const last = out[out.length - 1];
    if (last?.label === label) last.months.push(m);
    else out.push({ period: m, label, long: `Q${Math.floor(d.getMonth() / 3) + 1} ${format(d, "yyyy")}`, months: [m] });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Drill path and the "what's on" line
// ---------------------------------------------------------------------------

/** All businesses › NAM Supply › Kalinaw Steel, each step clickable, with Up. */
export function DrillPath({ root, steps, onTo }: { root: string; steps: string[]; onTo: (depth: number) => void }) {
  if (!steps.length) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1 text-[12px]">
      <button
        type="button"
        onClick={() => onTo(steps.length - 1)}
        className="mr-1 inline-flex cursor-pointer items-center gap-1 rounded-full bg-mist-100 px-2 py-0.5 font-medium text-ink-soft hover:bg-mist-200"
        title="Drill up"
      >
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

const shortName = (n: string) => n.replace(/^NAM /, "").replace(/ Management$/, "");

/** A short line saying which filters are on, so a changed chart never passes for the default. */
export function filterNote(o: ChartOptions, picked: { label: string; values: string[] }[] = []) {
  const bits: string[] = [];
  if (o.biz.length) bits.push(shownBiz(o).map((b) => shortName(b.name)).join(", "));
  for (const p of picked) if (p.values.length) bits.push(p.values.length <= 2 ? p.values.join(", ") : `${p.values.length} ${p.label.toLowerCase()}`);
  return bits.join(" · ");
}

/** Joins a description and its filter note. */
export const describe = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");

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
            <tr key={r.key} onClick={onPick ? () => onPick(r.key) : undefined} className={cn("border-b border-mist-100", onPick && "cursor-pointer hover:bg-mist-50")}>
              <td className="px-5 py-2 text-ink-soft">{r.label}</td>
              {r.values.map((v, i) => (
                <td key={i} className="px-3 py-2 text-right text-ink tabular-nums last:pr-5" title={v != null && unit === "php" ? money(v) : undefined}>
                  {fmt(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {total && (unit === "php" || unit === "count") && rows.length > 1 && (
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
