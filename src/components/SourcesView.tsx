import { useState } from "react";
import { FileSpreadsheet, Hourglass } from "lucide-react";
import { HEADLINES } from "../lib/headlines";
import { bookOf, bookSpan } from "../lib/books";
import { isWaiting } from "../lib/hidden";
import { monthsIn, type Range } from "../lib/board";
import { monthLabel, unitValue } from "../lib/format";
import { cn } from "../lib/utils";
import { Card, CardHeader, EmptyState } from "./ui";

/*
 * "Where did this number come from?" — for a business: the workbook, what each
 * sheet in it covers, how every figure is read, and month by month the exact
 * Excel cell behind each number, so it can be opened and checked on the spot.
 * Everything comes from the importer (scripts/import-books.mjs).
 */

const EXTRA: Record<string, string> = {
  customers: "Customers",
  gross_margin: "Gross margin",
  po_income: "Estimated income (PO received)",
};

function labelOf(slug: string, code: string) {
  return HEADLINES.find((b) => b.slug === slug)?.figures.find((f) => f.code === code)?.label ?? EXTRA[code] ?? code;
}
function unitOf(slug: string, code: string) {
  return HEADLINES.find((b) => b.slug === slug)?.figures.find((f) => f.code === code)?.unit ?? (code === "gross_margin" ? "pct" : "php");
}

export function SourcesView({ slug, name, range }: { slug: string; name: string; range: Range }) {
  const [all, setAll] = useState(false);
  const books = bookOf(slug);

  if (isWaiting(slug) || !books) {
    return (
      <Card>
        <EmptyState icon={<Hourglass />} title={`Waiting for ${name}'s files`}>
          {isWaiting(slug)
            ? `No figures are shown for ${name} until it sends its income statements. Its own sales system only has 2026, while the other businesses' books are 2025, so those numbers are set aside to keep the years from mixing.`
            : `No workbook has been read for ${name} yet.`}
        </EmptyState>
      </Card>
    );
  }

  const inRange = new Set(monthsIn(range));
  const periods = Object.keys(books.months).sort().reverse();
  const shown = all ? periods : periods.filter((p) => inRange.has(p));
  const codes = [...new Set(periods.flatMap((p) => Object.keys(books.months[p].cells ?? {})))];
  const bySheet = new Map<string, NonNullable<typeof books.sources>>();
  for (const s of books.sources ?? []) bySheet.set(s.sheet, [...(bySheet.get(s.sheet) ?? []), s]);

  return (
    <div className="space-y-6">
      <SourceFileCard slug={slug} name={name} />

      {bySheet.size > 0 && (
        <Card>
          <CardHeader title="How each number is read" description="The row or column of the sheet each figure comes from." />
          <div className="divide-y divide-mist-200">
            {[...bySheet].map(([sheet, list]) => (
              <div key={sheet} className="px-5 py-3">
                <p className="eyebrow mb-1.5">Sheet “{sheet}”</p>
                <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[14rem_1fr]">
                  {list.map((s) => (
                    <div key={s.code} className="contents">
                      <dt className="font-medium text-ink">{labelOf(slug, s.code)}</dt>
                      <dd className="text-ink-soft">{s.how}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Card>
      )}

      {codes.length > 0 && (
        <Card>
          <CardHeader
            title="Cell by cell"
            description="Each month's figure and the Excel cell it was read from. Open the file, go to the sheet and cell, and the number is there."
            action={
              <button
                type="button"
                onClick={() => setAll(!all)}
                className="shrink-0 rounded-full px-3 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-200 ring-inset hover:bg-brand-50"
              >
                {all ? "Only the period picked" : `All ${periods.length} months`}
              </button>
            }
          />
          {shown.length ? (
            <div className="max-lg:overflow-x-auto lg:overflow-clip">
              <table className="w-full text-sm max-lg:min-w-max">
                <thead className="sticky top-(--pin) z-10 bg-mist-50 text-left text-xs text-ink-muted shadow-[0_1px_0_var(--color-mist-200)]">
                  <tr>
                    <th className="px-5 py-2 font-medium">Month</th>
                    {codes.map((c) => (
                      <th key={c} className="px-3 py-2 font-medium">
                        {labelOf(slug, c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-mist-200">
                  {shown.map((p) => {
                    const m = books.months[p];
                    return (
                      <tr key={p} className="align-top">
                        <td className="px-5 py-2.5 font-medium whitespace-nowrap text-ink">{monthLabel(p, "MMM yyyy")}</td>
                        {codes.map((c) => {
                          const v = (m as unknown as Record<string, number | null | undefined>)[c];
                          const ref = m.cells?.[c];
                          return (
                            <td key={c} className="px-3 py-2.5">
                              <span className={cn("tabular-nums", v == null ? "text-ink-muted" : "text-ink")}>
                                {v == null
                                  ? "—"
                                  : unitValue(v, unitOf(slug, c) as never, {
                                      full: true,
                                    })}
                              </span>
                              {ref && <span className="mt-0.5 block max-w-64 font-mono text-[11px] leading-snug break-words text-ink-muted">{ref}</span>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-4 text-sm text-ink-muted">No month of the period picked is in this file. Show all {periods.length} months to see them.</p>
          )}
        </Card>
      )}

      {books.notes.length > 0 && (
        <Card>
          <CardHeader title="To confirm" description="Where the workbook could be read two ways, the choice made, until the business confirms." />
          <ul className="list-disc space-y-1.5 py-4 pr-5 pl-10 text-sm text-ink-soft">
            {books.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** The workbook and every sheet in it, with the dates each covers. */
export function SourceFileCard({ slug, name }: { slug: string; name: string }) {
  const books = bookOf(slug);
  const span = bookSpan(slug);
  if (isWaiting(slug) || !books) {
    return (
      <Card className="px-5 py-4">
        <p className="font-medium text-ink">{name}</p>
        <p className="mt-0.5 text-sm text-watch">Waiting for its files: no figures are shown until they arrive.</p>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title="The file"
        description={
          span
            ? `${name}: figures from ${monthLabel(span.first)} to ${monthLabel(span.last)}. Nothing on the board for ${name} comes from anywhere else.`
            : undefined
        }
      />
      <div className="flex items-center gap-3 px-5 py-4">
        <FileSpreadsheet className="size-5 shrink-0 text-brand-700" />
        <p className="min-w-0 break-words font-medium text-ink">{books.file}</p>
      </div>
      {!!books.inventory?.length && (
        <div className="overflow-clip border-t border-mist-200">
          <table className="w-full text-sm">
            <thead className="sticky top-(--pin) z-10 bg-mist-50 text-left text-xs text-ink-muted shadow-[0_1px_0_var(--color-mist-200)]">
              <tr>
                <th className="px-5 py-2 font-medium">Sheet</th>
                <th className="px-3 py-2 font-medium">Dates in it</th>
                <th className="px-5 py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist-200">
              {books.inventory.map((s) => (
                <tr key={s.sheet} className="align-top">
                  <td className="px-5 py-2.5 font-medium whitespace-nowrap text-ink">
                    {s.sheet}
                    {s.used && (
                      <span
                        title="The board's figures are read from this sheet"
                        className="ml-2 rounded-full bg-good-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-good ring-1 ring-good/25 ring-inset"
                      >
                        Used
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft">{s.covers}</td>
                  <td className="px-5 py-2.5 text-ink-soft">{s.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
