import { useSearchParams } from "react-router-dom";
import { PageHeader, PinnedBar, Tabs } from "../components/ui";
import { BoardGate, useRange } from "../components/board-bits";
import { FiguresCoverage } from "../components/FiguresCoverage";
import { SourceFileCard, SourcesView } from "../components/SourcesView";
import type { BoardData, Range } from "../lib/board";

/*
 * One place to show where every number comes from: which dates each
 * business's file covers, and per business the sheet and Excel cell behind
 * each figure. Built to be opened in front of whoever asks.
 */
export default function Sources() {
  const { range } = useRange();
  return (
    <>
      <PageHeader
        eyebrow="Proof"
        title="Where the numbers come from"
        description="Every figure on the board, traced to the file the business sent, the sheet and the Excel cell."
      />
      <BoardGate>{(d) => <Body data={d} range={range} />}</BoardGate>
    </>
  );
}

function Body({ data, range }: { data: BoardData; range: Range }) {
  const [params, setParams] = useSearchParams();
  const slugs = data.companies.map((c) => c.slug);
  const b = params.get("b");
  const view = b && slugs.includes(b) ? b : "all";
  const set = (v: string) => {
    const next = new URLSearchParams(params);
    if (v === "all") next.delete("b");
    else next.set("b", v);
    setParams(next, { replace: true });
  };
  const company = data.companies.find((c) => c.slug === view);
  return (
    <>
      <PinnedBar title="Sources">
        <Tabs<string>
          value={view}
          onChange={set}
          items={[{ value: "all", label: "All businesses" }, ...data.companies.map((c) => ({ value: c.slug, label: c.name }))]}
        />
      </PinnedBar>
      {company ? (
        <SourcesView slug={company.slug} name={company.name} range={range} />
      ) : (
        <div className="space-y-6">
          <FiguresCoverage data={data} linkTo={(slug) => `/sources?b=${slug}`} />
          {data.companies.map((c) => (
            <SourceFileCard key={c.id} slug={c.slug} name={c.name} />
          ))}
        </div>
      )}
    </>
  );
}
