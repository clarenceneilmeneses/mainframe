import { GROUP_CODES, HEADLINES, headlineTarget, headlineValue, type BusinessHeadlines, type HeadlineDef } from "./headlines";

/*
 * The group score, as the CEO set it on 2026-12-03: every business carries
 * 25% of the group, and inside it three KPIs, gross sales, gross income and
 * net income, each judged against its target. 4 businesses × 3 KPIs = 12
 * percentages; hitting all twelve is 100.
 *
 * A KPI scores its % of target, capped at 100 so a big month in one can't hide
 * a miss in another. A business's score is the average of its three; the
 * group's is the average of the four businesses (25% each).
 */

export interface GroupKpi {
  def: HeadlineDef;
  actual: number | null;
  target: number | null;
  /** Actual ÷ target × 100, not capped (what the screen shows). */
  pct: number | null;
  /** The same, capped at 100 (what the score counts). */
  scored: number | null;
}

export interface BusinessKpis {
  b: BusinessHeadlines;
  kpis: GroupKpi[];
  /** Average of the three scored KPIs, 0–100; null when none has a figure. */
  score: number | null;
}

export function businessKpis(b: BusinessHeadlines, months: string[]): BusinessKpis {
  const kpis = GROUP_CODES.map((code) => b.figures.find((f) => f.code === code))
    .filter((d): d is HeadlineDef => Boolean(d))
    .map((def) => {
      const actual = headlineValue(b.slug, def, months);
      const target = headlineTarget(def, months, b.slug);
      const pct = actual != null && target ? (actual / target) * 100 : null;
      return { def, actual, target, pct, scored: pct == null ? null : Math.min(100, Math.max(0, pct)) };
    });
  const scored = kpis.map((k) => k.scored).filter((v): v is number => v != null);
  return { b, kpis, score: scored.length ? scored.reduce((a, v) => a + v, 0) / scored.length : null };
}

export function groupKpis(months: string[]) {
  const businesses = HEADLINES.map((b) => businessKpis(b, months));
  const scored = businesses.map((x) => x.score).filter((v): v is number => v != null);
  // Until every one of the 12 has an actual AND a target, the score is only an
  // average of what came in, so the board calls it provisional and says how many are in.
  const ready = businesses.flatMap((x) => x.kpis).filter((k) => k.scored != null).length;
  const total = HEADLINES.length * GROUP_CODES.length;
  return {
    businesses,
    score: scored.length ? scored.reduce((a, v) => a + v, 0) / scored.length : null,
    ready,
    total,
    provisional: ready < total,
  };
}
