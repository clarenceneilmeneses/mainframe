import { useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ArrowRight, ClipboardPen, SearchX } from "lucide-react";
import {
  companyScore,
  DEV_SNAPSHOT,
  headlineMeasure,
  scorecardName,
  trendMonths,
  useBoard,
  useCompanyTrend,
  type BoardData,
  type Company,
  type Range,
} from "../lib/board";
import { statusOf, targetFor } from "../lib/scoring";
import { canEdit, useAuth } from "../lib/auth";
import { cn } from "../lib/utils";
import { useWithPeriod } from "../components/board-bits";
import { Card, CardHeader, EmptyState, PageHeader, PinnedBar, Tabs } from "../components/ui";
import { BoardGate, rangeNoun, useRange } from "../components/board-bits";
import { ScoreSummary, useDrill } from "../components/Drilldown";
import { ScoreLedger } from "../components/ScoreLedger";
import { AmountVsTarget, ScoreTrend, WeightVsEarned } from "../components/viz";
import { BusinessOverview } from "../components/AtAGlance";
import { HEADLINES } from "../lib/headlines";
import { BusinessCharts, hasFiguresAround, NoFigures } from "../components/BusinessCharts";
import { CompanyLogo } from "../components/CompanyLogo";
import { SourcesView } from "../components/SourcesView";

export default function CompanyPage() {
  const { slug } = useParams();
  const { data } = useBoard();
  const { range, label } = useRange();
  const company = data?.companies.find((c) => c.slug === slug);
  const { role } = useAuth();
  const editable = DEV_SNAPSHOT || canEdit(role);

  return (
    <>
      <PageHeader
        eyebrow="Scorecard"
        title={company?.name ?? "Business"}
        logo={company ? <CompanyLogo slug={company.slug} name={company.name} className="size-16 shadow-level-1 sm:size-[72px]" /> : undefined}
        description={`${label}${company?.description ? ` · ${company.description}` : ""}`}
        actions={
          <>
            {editable && company && (
              <Link
                to={`/entry?c=${company.slug}&m=${range.to.slice(0, 7)}`}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-medium text-mist-50 shadow-level-1 hover:bg-brand-700/90"
              >
                <ClipboardPen className="size-4" /> Record results
              </Link>
            )}
          </>
        }
      />
      <BoardGate>
        {(d) =>
          company ? (
            <Body data={d} company={company} range={range} />
          ) : (
            <EmptyState icon={<SearchX />} title="No such business">
              It may have been renamed. Pick one from the menu.
            </EmptyState>
          )
        }
      </BoardGate>
    </>
  );
}

type View = "scorecard" | "numbers" | "sources";

/**
 * A business's page, in two tabs like Malaya's admin: Scorecard first — the
 * score, then their own scorecard with each row opening onto the figures
 * behind it — Numbers, the top four and the charts — and Sources, the file
 * and Excel cell behind every figure.
 */
function Body({ data, company, range }: { data: BoardData; company: Company; range: Range }) {
  const [params, setParams] = useSearchParams();
  const v = params.get("view");
  const view: View = v === "numbers" || v === "sources" ? v : "scorecard";
  const setView = (v: View) => {
    const next = new URLSearchParams(params);
    next.delete("hl");
    if (v === "scorecard") next.delete("view");
    else next.set("view", v);
    setParams(next, { replace: true });
  };
  return (
    <>
      <PinnedBar title={<><CompanyLogo slug={company.slug} name={company.name} className="size-6" />{company.name}</>}>
        <Tabs<View>
          value={view}
          onChange={setView}
          items={[
            { value: "scorecard", label: "Scorecard" },
            { value: "numbers", label: "Numbers" },
            { value: "sources", label: "Sources" },
          ]}
        />
      </PinnedBar>
      {view === "scorecard" ? (
        <ScorecardView data={data} company={company} range={range} />
      ) : view === "numbers" ? (
        <NumbersView data={data} company={company} range={range} />
      ) : (
        <SourcesView slug={company.slug} name={company.name} range={range} />
      )}
    </>
  );
}

function ScorecardView({ data, company, range }: { data: BoardData; company: Company; range: Range }) {
  const s = companyScore(data, company.id, range);
  const [params] = useSearchParams();
  const highlight = params.get("hl");
  const trend = useCompanyTrend(data, company.id, range);
  const drill = useDrill();
  const withPeriod = useWithPeriod();
  const { setRange } = useRange();
  const pickMonth = (p: string) => setRange({ from: p, to: p });

  return (
    <div className="space-y-6">
      <ScoreSummary
        data={data}
        company={company}
        s={s}
        range={range}
        slug={company.slug}
        action={
          <Link
            to={withPeriod(`/c/${company.slug}/kpi/score`)}
            className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-xl border border-mist-300 bg-white px-4 text-sm font-medium text-ink shadow-level-1 hover:bg-mist-100 sm:self-center"
          >
            Where the score comes from <ArrowRight className="size-4" />
          </Link>
        }
      />

      <Card className="overflow-clip">
        <CardHeader
          title={`${company.name} — ${scorecardName(data, company.id)}`}
          description={`Results for ${rangeNoun(range)}. Click a row to see the figures behind it and where they came from.`}
        />
        <ScoreLedger key={`${range.from}-${range.to}`} data={data} company={company} s={s} range={range} highlight={highlight} />
      </Card>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[2fr_3fr]">
        <Card>
          <CardHeader title="Weight vs earned" description="Each bar is as long as the area's weight; the fill is what it earned. Click one to open it." />
          <div className="px-5 py-4">
            <WeightVsEarned
              onPick={(code) => drill.open(company.slug, code)}
              rows={s.categories.map((c) => ({
                code: c.def.code,
                name: c.def.name,
                weight: Number(c.def.weight),
                earned: c.points,
                status: statusOf(c.attainment == null ? null : c.attainment * 100),
                applicable: c.applicable,
              }))}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Score by month" description="The dashed line is 95, on target. Click a month to look at just that month." />
          <div className="px-3 pt-4 pb-3">
            {trend.some((p) => p.score != null) ? (
              <ScoreTrend data={trend} onPick={pickMonth} />
            ) : (
              <p className="px-2 pb-3 text-sm text-ink-muted">No month in this view has a scorecard figure yet, so there is nothing to chart.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function NumbersView({ data, company, range }: { data: BoardData; company: Company; range: Range }) {
  const { setRange } = useRange();
  const pickMonth = (p: string) => setRange({ from: p, to: p });

  // The scorecard's main peso measure (sales, or ALM's revenue) month by month against its target.
  const sales = useMemo(() => {
    const def = headlineMeasure(data, company.id);
    if (!def) return { def, pts: [], target: null, any: false };
    const cm = data.companyMeasures.find((x) => x.company_id === company.id && x.measure_code === def.code);
    const pts = trendMonths(range).map((p) => {
      const row = data.actuals.find((a) => a.company_id === company.id && a.measure_code === def.code && a.period === p) ?? null;
      return {
        period: p,
        label: format(parseISO(p), "MMM"),
        value: row ? Number(row.actual) : null,
        target: targetFor(def, cm, row, p),
      };
    });
    return { def, pts, target: targetFor(def, cm, null, range.to), any: pts.some((p) => p.value != null) };
  }, [data, company.id, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const glance = HEADLINES.find((b) => b.slug === company.slug);
  if (!hasFiguresAround(company.slug, range)) return <NoFigures slug={company.slug} name={company.name} />;

  return (
    <div className="space-y-6">
      {glance && <BusinessOverview b={glance} data={data} range={range} />}
      <div className={cn("grid grid-cols-1 gap-6", !sales.any && "hidden")}>
        {sales.any && (
          <Card>
            <CardHeader
              title={sales.def?.name ?? "Sales vs monthly target"}
              description="Per month. The dashed line is the target. Click a month to look at just that month."
            />
            <div className="px-3 pt-4 pb-3">
              <AmountVsTarget data={sales.pts} target={sales.target} name={sales.def?.name.replace(/ vs .*$/, "") ?? "Sales"} onPick={pickMonth} />
            </div>
          </Card>
        )}
      </div>
      <BusinessCharts slug={company.slug} />
    </div>
  );
}
