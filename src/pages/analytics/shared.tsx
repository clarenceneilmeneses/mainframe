import type { ReactNode } from "react";
import { format, parseISO, subMonths } from "date-fns";
import { monthsIn, previousRange } from "../../lib/board";
import { lastNMonths } from "../../lib/analytics";
import { useFilters } from "../../components/charts";
import { BoardGate, useRange } from "../../components/board-bits";
import { PageHeader } from "../../components/ui";

/**
 * The months an analytics page works on: the period from the top bar, or the
 * one month drilled into; the same number of months just before (for the
 * change); and the trend, at least twelve months ending with the period.
 */
export function useAnalyticsPeriod() {
  const { range, label } = useRange();
  const f = useFilters();
  const rangeMonths = monthsIn(range);
  const months = f.month ? [f.month] : rangeMonths;
  const before = f.month ? [format(subMonths(parseISO(f.month), 1), "yyyy-MM-dd")] : monthsIn(previousRange(range));
  const trend = lastNMonths(range.to, Math.min(24, Math.max(12, rangeMonths.length)));
  const end = f.month ?? range.to;
  return {
    range,
    months,
    before,
    trend,
    end,
    label: f.month ? format(parseISO(f.month), "MMMM yyyy") : label,
    vs: months.length === 1 ? "vs the month before" : "vs the period before",
  };
}

export function monthLabel(m: string, many: boolean) {
  return format(parseISO(m), many ? "MMM yy" : "MMM");
}

export function AnalyticsPage({ title, description, children }: { title: string; description: ReactNode; children: ReactNode }) {
  return (
    <>
      <PageHeader eyebrow="Analytics" title={title} description={description} />
      <BoardGate>{() => children}</BoardGate>
    </>
  );
}

/** Two charts side by side on a wide screen, stacked on a phone. */
export function Row({ children, wide = "even" }: { children: ReactNode; wide?: "even" | "left" | "right" }) {
  const cols = wide === "left" ? "lg:grid-cols-[1.5fr_1fr]" : wide === "right" ? "lg:grid-cols-[1fr_1.5fr]" : "lg:grid-cols-2";
  return <div className={`grid grid-cols-1 gap-4 sm:gap-5 ${cols}`}>{children}</div>;
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-ink-muted">{children}</p>;
}
