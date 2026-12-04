import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { cn } from "../lib/utils";

/*
 * Charts that size themselves.
 *
 * - In a ChartRow (two cards side by side) the cards share one height: the
 *   row is as tall as its taller card, and a chart in the shorter card grows
 *   to fill the room, so neither card is left with a hole. A chart never
 *   shrinks below its own `height`, which is its minimum.
 * - On its own, a chart's height follows its card's width (a wide card gets a
 *   taller chart, never shorter than `height` nor more than ~1.45× it), so it
 *   reads the same on a laptop and a wide monitor.
 * - A row stacks when it is too narrow for two (measured on the row itself,
 *   not the screen, so an open sidebar counts).
 */

const Fill = createContext(false);

/** Two charts side by side that share a height. `wide` gives one side more room. */
export function ChartRow({ children, wide = "even", className }: { children: ReactNode; wide?: "even" | "left" | "right"; className?: string }) {
  const cols = wide === "left" ? "@4xl:grid-cols-[1.5fr_1fr]" : wide === "right" ? "@4xl:grid-cols-[1fr_1.5fr]" : "@4xl:grid-cols-2";
  return (
    <div className={cn("@container", className)}>
      <div className={cn("grid grid-cols-1 gap-4 sm:gap-5", cols)}>
        <Fill.Provider value={true}>{children}</Fill.Provider>
      </div>
    </div>
  );
}

/** The box a chart draws in: fills its card inside a ChartRow, follows the card's width otherwise. */
export function useChartBox(height: number): { className: string; style: CSSProperties } {
  const fill = useContext(Fill);
  if (fill) return { className: "min-h-0 flex-1", style: { minHeight: height } };
  return { className: "", style: { height: `clamp(${height}px, 28cqw, ${Math.round(height * 1.45)}px)` } };
}

/** Is this inside a ChartRow (where a card may be stretched taller than its content)? */
export const useInChartRow = () => useContext(Fill);

/** The wrapper around a chart and its legend, so the chart part can take the room that's left. */
export const chartFrame = "flex min-h-0 flex-1 flex-col";
