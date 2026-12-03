import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { HEADLINES } from "../lib/sample";
import { bookOf, monthSource } from "../lib/books";
import { cn } from "../lib/utils";

/*
 * Says where the figures on screen come from: the businesses' own books
 * (src/lib/books.ts), the sample, or both, for the businesses and months shown.
 */

const ALL = HEADLINES.map((b) => b.slug);
const nameOf = (slug: string) => HEADLINES.find((b) => b.slug === slug)?.name ?? slug;

export function figureSource(months: string[], slugs: string[] = ALL) {
  const real = slugs.filter((s) => months.some((p) => monthSource(s, p) === "books"));
  const sample = slugs.filter((s) => months.some((p) => monthSource(s, p) === "sample"));
  if (!real.length) return { kind: "sample" as const, label: "Sample figures", sentence: "Sample figures." };
  if (!sample.length) return { kind: "books" as const, label: "From the books", sentence: "From each business's own income statement." };
  const names = sample.filter((s) => !real.includes(s)).map(nameOf);
  const partly = sample.filter((s) => real.includes(s)).length > 0;
  const tail = [names.length ? `${names.join(" and ")} ${names.length > 1 ? "are" : "is"} sample` : "", partly ? "months after the books are sample" : ""].filter(Boolean).join("; ");
  return { kind: "mixed" as const, label: "Books + sample", sentence: `From the businesses' income statements; ${tail}.` };
}

export function SourceBadge({ months, slugs, className }: { months: string[]; slugs?: string[]; className?: string }) {
  const s = figureSource(months, slugs);
  return (
    <span
      title={s.sentence}
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        s.kind === "sample" ? "bg-watch-50 text-watch ring-watch/30" : "bg-brand-50 text-brand-700 ring-brand-200",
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
  if (!books || !months.some((p) => monthSource(slug, p) === "books")) return null;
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
