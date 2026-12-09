import { Link } from "react-router-dom";
import { FileSpreadsheet } from "lucide-react";
import type { BoardData } from "../lib/board";
import { bookOf, bookSpan } from "../lib/books";
import { isWaiting } from "../lib/hidden";
import { monthLabel } from "../lib/format";
import { Card } from "./ui";
import { CompanyLogo } from "./CompanyLogo";

/*
 * On the board, before any number: which months each business's file covers
 * and the sheets they come from, so "why does it show that year?" is answered
 * on screen. Each business opens its Sources tab for the cell-by-cell proof.
 */
export function FiguresCoverage({ data, linkTo = (slug) => `/sources?b=${slug}` }: { data: BoardData; linkTo?: (slug: string) => string }) {
  return (
    <Card className="px-5 py-4">
      <div className="mb-3 flex items-center gap-2">
        <FileSpreadsheet className="size-4 text-brand-700" />
        <h2 className="font-display text-base font-medium text-ink">Which dates are on this board</h2>
      </div>
      <p className="mb-3 text-xs text-ink-muted">
        Only what is in the files each business sent. A year shows here because a sheet for it is in that business's file. Tap a business to see the sheet and
        Excel cell behind every number.
      </p>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {data.companies.map((c) => {
          const books = bookOf(c.slug);
          const span = bookSpan(c.slug);
          const waiting = isWaiting(c.slug) || !books || !span;
          const sheets = (books?.inventory ?? []).filter((s) => s.used).map((s) => s.sheet);
          return (
            <Link key={c.id} to={linkTo(c.slug)} className="flex items-start gap-3 rounded-xl border border-mist-200 px-3 py-2.5 hover:bg-mist-50">
              <CompanyLogo slug={c.slug} name={c.name} className="mt-0.5 size-7 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{c.name}</p>
                {waiting ? (
                  <p className="text-xs text-watch">Waiting for its files: no figures yet</p>
                ) : (
                  <>
                    <p className="text-xs text-ink-soft">
                      {monthLabel(span.first, "MMM yyyy")} – {monthLabel(span.last, "MMM yyyy")}
                    </p>
                    {sheets.length > 0 && (
                      <p className="truncate text-[11px] text-ink-muted" title={books.file}>
                        Sheets {sheets.join(", ")}
                      </p>
                    )}
                  </>
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}
