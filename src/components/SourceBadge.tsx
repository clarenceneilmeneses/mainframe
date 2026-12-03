import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { HEADLINES } from "../lib/headlines";
import { bookMonth, bookOf } from "../lib/books";
import { cn } from "../lib/utils";

/*
 * Says where the figures on screen come from: each business's own books
 * (src/lib/books.ts), and which businesses have nothing for the months shown.
 */

const ALL = HEADLINES.map((b) => b.slug);
const nameOf = (slug: string) => HEADLINES.find((b) => b.slug === slug)?.name ?? slug;

export function figureSource(months: string[], slugs: string[] = ALL) {
  const real = slugs.filter((s) => months.some((p) => bookMonth(s, p)));
  if (!real.length) return { kind: "none" as const, label: "No figures", sentence: "No figures for this period yet." };
  const missing = slugs.filter((s) => !real.includes(s)).map(nameOf);
  if (!missing.length) return { kind: "books" as const, label: "From the books", sentence: "From each business's own books." };
  return {
    kind: "partial" as const,
    label: "From the books",
    sentence: `From each business's own books; ${missing.join(" and ")} ${missing.length > 1 ? "have" : "has"} no figures for this period.`,
  };
}

export function SourceBadge({ months, slugs, className }: { months: string[]; slugs?: string[]; className?: string }) {
  const s = figureSource(months, slugs);
  return (
    <span
      title={s.sentence}
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        s.kind === "none" ? "bg-watch-50 text-watch ring-watch/30" : "bg-brand-50 text-brand-700 ring-brand-200",
        className,
      )}
    >
      {s.label}
    </span>
  );
}

/** What the importer had to decide for a business, while it waits on the business to confirm. */
export function BookNotes({ slug, months, className }: { slug: string; months: string[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const books = bookOf(slug);
  if (!books || !books.notes.length || !months.some((p) => bookMonth(slug, p))) return null;
  return (
    <div className={cn("rounded-2xl border border-watch/30 bg-watch-50/60 px-4 py-3 text-sm", className)}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-watch ring-1 ring-watch/30 ring-inset">To confirm</span>
        <span className="min-w-0 flex-1 truncate text-ink-soft">How these figures were read from {books.file}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-ink-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-soft">
          {books.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
