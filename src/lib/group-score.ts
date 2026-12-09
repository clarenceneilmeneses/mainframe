/*
 * The group score's arithmetic and its "why is this blank" wording, kept free
 * of data imports so it can be tested on its own (group-score.test.ts).
 * group-kpi.ts feeds it the real figures and targets.
 *
 * A KPI scores its % of target, capped at 100. Each business is 25% of the
 * group, split equally across its three KPIs. A business's own score is the
 * average of the KPIs it has. The group score is only given once every KPI
 * can be scored (owner's rule, 2026-12-09); until then it is blank and the
 * board shows the coverage ("5 of 12 KPIs scored"), never a re-weighted
 * average of whoever reported.
 */

export interface KpiScore {
  actual: number | null;
  target: number | null;
  /** Actual ÷ target × 100, not capped (what the screen shows). */
  pct: number | null;
  /** The same, capped at 0–100 (what the score counts). */
  scored: number | null;
  /** Why there is no %: null when there is one. A reported 0 is a figure, not a gap. */
  reason: string | null;
  /** The same reason, short enough for a narrow tile. */
  short: string | null;
}

/**
 * Why a KPI has no %. There is deliberately no "awaiting Finance close":
 * nothing in the data says whether a month is closed, and a missing figure
 * is not proof that it isn't.
 */
export function missingReason(actual: number | null, target: number | null): { reason: string; short: string } | null {
  if (actual == null && target == null) return { reason: "Actual and approved target are missing for this period.", short: "Missing" };
  if (actual == null) return { reason: "Actual not reported for this period.", short: "Not reported" };
  if (target == null) return { reason: "No approved target recorded for this period.", short: "No target" };
  return null;
}

export function scoreKpi(actual: number | null, target: number | null): KpiScore {
  // A zero target is break-even: reached (100) at zero or more, missed (0) below.
  const pct = actual == null || target == null ? null : target === 0 ? (actual >= 0 ? 100 : 0) : (actual / target) * 100;
  const why = missingReason(actual, target);
  return {
    actual,
    target,
    pct,
    scored: pct == null ? null : Math.min(100, Math.max(0, pct)),
    reason: why?.reason ?? null,
    short: why?.short ?? null,
  };
}

const average = (vals: number[]) => (vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : null);

/** One line for a business with no score at all: what its KPIs are missing. */
export function blankReason(kpis: KpiScore[]): string | null {
  if (!kpis.length) return "No KPIs set up for this business.";
  if (kpis.some((k) => k.scored != null)) return null;
  const noActual = kpis.every((k) => k.actual == null);
  const noTarget = kpis.every((k) => k.target == null);
  if (noActual && noTarget) return "Actuals and approved targets are missing for this period.";
  if (noActual) return "Actuals not reported for this period.";
  if (noTarget) return "No approved targets recorded for this period.";
  return "No KPI has both an actual and an approved target for this period.";
}

export function scoreBusiness(kpis: KpiScore[]) {
  const score = average(kpis.map((k) => k.scored).filter((v): v is number => v != null));
  return { score, reason: blankReason(kpis) };
}

export function scoreGroup(businesses: { score: number | null; kpis: KpiScore[] }[], total: number) {
  const kpis = businesses.flatMap((x) => x.kpis);
  const ready = kpis.filter((k) => k.scored != null).length;
  // Every KPI in: each business 25%, its KPIs equal inside it (= the average of the business averages).
  const score = ready === total && total > 0 ? average(businesses.map((x) => x.score).filter((v): v is number => v != null)) : null;
  const notReported = kpis.filter((k) => k.actual == null).length;
  const noTarget = kpis.filter((k) => k.target == null).length;
  // For a blank group score: what is holding it up, counted.
  const blockers = [notReported && `${notReported} not reported`, noTarget && `${noTarget} without an approved target`].filter(Boolean).join(", ");
  return {
    score,
    ready,
    total,
    provisional: ready < total,
    reason:
      score != null
        ? null
        : ready
          ? `${ready} of ${total} KPIs scored. The group score is given once all ${total} are${blockers ? ` (${blockers})` : ""}.`
          : blockers
            ? `No KPI can be scored yet: ${blockers}.`
            : "No KPI can be scored yet.",
  };
}
