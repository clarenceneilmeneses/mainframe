import { GROUP_CODES, HEADLINES, headlineTarget, headlineValue, type BusinessHeadlines, type HeadlineDef } from "./headlines";
import { scoreBusiness, scoreGroup, scoreKpi, type KpiScore } from "./group-score";

/*
 * The group score, as the CEO set it on 2026-12-03: every business carries
 * 25% of the group, and inside it three KPIs, gross sales, gross income and
 * net income, each judged against its target. 4 businesses × 3 KPIs = 12
 * percentages; hitting all twelve is 100.
 *
 * A KPI scores its % of target, capped at 100 so a big month in one can't hide
 * a miss in another. A business's score is the average of its three; the
 * group's is the average of the four businesses (25% each). The arithmetic
 * and the "why is it blank" wording live in group-score.ts.
 */

export interface GroupKpi extends KpiScore {
  def: HeadlineDef;
}

export interface BusinessKpis {
  b: BusinessHeadlines;
  kpis: GroupKpi[];
  /** Average of the scored KPIs, 0–100; null when none can be scored. */
  score: number | null;
  /** When score is null: why, summed up from its KPIs. */
  reason: string | null;
}

export function businessKpis(b: BusinessHeadlines, months: string[]): BusinessKpis {
  const kpis = GROUP_CODES.map((code) => b.figures.find((f) => f.code === code))
    .filter((d): d is HeadlineDef => Boolean(d))
    .map((def) => ({ def, ...scoreKpi(headlineValue(b.slug, def, months), headlineTarget(def, months, b.slug)) }));
  return { b, kpis, ...scoreBusiness(kpis) };
}

export function groupKpis(months: string[]) {
  const businesses = HEADLINES.map((b) => businessKpis(b, months));
  return { businesses, ...scoreGroup(businesses, HEADLINES.length * GROUP_CODES.length) };
}
