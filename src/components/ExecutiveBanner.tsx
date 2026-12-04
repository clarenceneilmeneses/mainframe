import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ArrowUpRight } from "lucide-react";
import { monthsIn, useBoard, type Range } from "../lib/board";
import { compactMoney } from "../lib/format";
import { groupKpis } from "../lib/group-kpi";
import { BIZ } from "../lib/analytics";
import { CompanyLogo } from "./CompanyLogo";
import { useWithPeriod } from "./board-bits";

/** What each business does, under its name in the banner. */
/** Banner artwork; ?art=wide shows the other GPT version for comparing. */
const BANNER_ART = new URLSearchParams(location.search).get("art") === "wide" ? "/banner/group-dusk-wide.webp" : "/banner/group-dusk.webp";

const SECTOR: Record<string, string> = {
  "nam-builders": "Construction",
  "nam-supply": "Industrial supply",
  "nam-trading": "Trading",
  "alm-management": "Manpower services",
};

function greeting(now: Date) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/**
 * The board's masthead: the group's name, the period, and the three numbers
 * an executive opens the board for (group score, gross sales, net income),
 * with the four companies beside it. The colour stripe along the bottom is
 * the four businesses at 25% each, the way the group score weighs them.
 */
export function ExecutiveBanner({ range, period, actions }: { range: Range; period: string; actions?: ReactNode }) {
  const withPeriod = useWithPeriod();
  const now = new Date();
  // Private or still loading: no figures to judge, so show dashes and no
  // "not reported" reasons (the page under the banner says which it is).
  const { data } = useBoard();
  const loaded = Boolean(data);
  const g = groupKpis(monthsIn(range));
  /** The group total of a figure; null when no business reported it (a reported 0 still counts). */
  const sum = (code: string) => {
    const vals = g.businesses.map((x) => x.kpis.find((k) => k.def.code === code)?.actual).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, v) => a + v, 0) : null;
  };
  const money = (v: number | null) => (loaded && v != null ? compactMoney(v) : "—");
  const stats = [
    {
      label: loaded && g.provisional ? "Group score · provisional" : "Group score",
      value: loaded && g.score != null ? `${Math.round(g.score)}` : "—",
      unit: "/ 100",
      note: loaded ? (g.reason ?? (g.provisional ? `${g.ready} of ${g.total} KPIs in` : undefined)) : undefined,
    },
    { label: "Gross sales", value: money(sum("sales")) },
    { label: "Net income", value: money(sum("net_income")) },
  ];

  return (
    <header className="relative mb-6 overflow-hidden rounded-3xl bg-navy text-white shadow-level-2">
      {/* The group at dusk (GPT artwork, public/banner): building, supply, port and crew. Shaded
          from the left so the greeting and numbers stay readable. */}
      <img
        src={BANNER_ART}
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 size-full object-cover object-[right_40%]"
        draggable={false}
      />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,var(--color-navy)_0%,oklch(0.235_0.045_258/0.8)_32%,transparent_62%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,oklch(0.235_0.045_258/0.7),transparent_35%)]" aria-hidden />


      <div className="relative p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-white shadow-level-1">
              <img src="/nam-mark.svg" alt="NAM Group" className="size-9" draggable={false} />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold tracking-[0.28em] text-white/90">NAM GROUP OF COMPANIES</p>
              <p className="text-[11px] tracking-[0.16em] text-white/55">EXECUTIVE KPI BOARD</p>
            </div>
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>

        <div className="max-w-xl">
          <h1 className="mt-8 font-display text-[28px] font-medium leading-tight sm:text-4xl">{greeting(now)}.</h1>
          <p className="mt-1.5 text-sm text-white/70">
            {format(now, "EEEE, d MMMM yyyy")} <span className="text-white/35">·</span> Reporting {period}
          </p>

          <dl className="mt-7 grid grid-cols-3 divide-x divide-white/15">
            {stats.map((s, i) => (
              <div key={s.label} className={i ? "pl-4 sm:pl-6" : "pr-4 sm:pr-6"}>
                <dt className="text-[11px] tracking-[0.14em] text-white/55 uppercase">{s.label}</dt>
                <dd className="mt-1 font-display text-2xl font-medium tabular-nums sm:text-[30px]">
                  {s.value}
                  {s.unit && <span className="ml-1 text-sm text-white/50">{s.unit}</span>}
                </dd>
                {"note" in s && s.note && <dd className="mt-0.5 text-[11px] text-white/55">{s.note}</dd>}
              </div>
            ))}
          </dl>
        </div>

        <ul className="mt-8 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="The group">
            {BIZ.map((b) => (
              <li key={b.slug}>
                <Link
                  to={withPeriod(`/c/${b.slug}`)}
                  className="group flex items-center gap-3 rounded-2xl bg-navy/45 p-2.5 ring-1 ring-white/15 backdrop-blur-md transition hover:bg-navy/65"
                >
                  <CompanyLogo slug={b.slug} name={b.name} className="size-10 ring-0" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-[13px] font-medium">{b.name}</span>
                    <span className="block truncate text-[11px] text-white/55">{SECTOR[b.slug]}</span>
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-white/40 transition group-hover:text-white" />
                </Link>
              </li>
            ))}
        </ul>
      </div>

      <div className="relative flex h-1.5" aria-hidden>
        {BIZ.map((b) => (
          <span key={b.slug} className="flex-1" style={{ background: b.color }} />
        ))}
      </div>
    </header>
  );
}

/** A button styled for the dark banner. */
export const bannerButton =
  "inline-flex h-9 items-center gap-2 rounded-xl bg-white/10 px-3.5 text-[13px] font-medium text-white ring-1 ring-white/15 transition hover:bg-white/20";
