import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ArrowUpRight } from "lucide-react";
import { monthsIn, type Range } from "../lib/board";
import { compactMoney } from "../lib/format";
import { groupKpis } from "../lib/group-kpi";
import { BIZ } from "../lib/analytics";
import { CompanyLogo } from "./CompanyLogo";
import { useWithPeriod } from "./board-bits";

/** What each business does, under its name in the banner. */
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
  const g = groupKpis(monthsIn(range));
  const sum = (code: string) =>
    g.businesses.reduce((a, x) => a + (x.kpis.find((k) => k.def.code === code)?.actual ?? 0), 0);
  const stats = [
    { label: "Group score", value: g.score == null ? "—" : `${Math.round(g.score)}`, unit: "/ 100" },
    { label: "Gross sales", value: compactMoney(sum("sales")) },
    { label: "Net income", value: compactMoney(sum("net_income")) },
  ];

  return (
    <header className="relative mb-6 overflow-hidden rounded-3xl bg-navy text-white shadow-level-2">
      {/* Depth: a lit corner, a fine grid, and the NAM mark as a watermark. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_0%,oklch(0.46_0.13_255/0.75),transparent_60%)]" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:32px_32px] [mask-image:linear-gradient(90deg,transparent,black_70%)]"
        aria-hidden
      />
      <img
        src="/nam-mark.svg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-20 hidden size-[340px] opacity-[0.06] [filter:brightness(0)_invert(1)] lg:block"
        draggable={false}
      />

      <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-white shadow-level-1">
              <img src="/nam-mark.svg" alt="NAM Group" className="size-9" draggable={false} />
            </span>
            <div className="leading-tight">
              <p className="text-[11px] font-semibold tracking-[0.28em] text-white/90">NAM GROUP OF COMPANIES</p>
              <p className="text-[11px] tracking-[0.16em] text-white/55">EXECUTIVE KPI BOARD</p>
            </div>
          </div>

          <h1 className="mt-6 font-display text-[28px] font-medium leading-tight sm:text-4xl">{greeting(now)}.</h1>
          <p className="mt-1.5 text-sm text-white/70">
            {format(now, "EEEE, d MMMM yyyy")} <span className="text-white/35">·</span> Reporting {period}
          </p>

          <dl className="mt-7 grid max-w-xl grid-cols-3 divide-x divide-white/15">
            {stats.map((s, i) => (
              <div key={s.label} className={i ? "pl-4 sm:pl-6" : "pr-4 sm:pr-6"}>
                <dt className="text-[11px] tracking-[0.14em] text-white/55 uppercase">{s.label}</dt>
                <dd className="mt-1 font-display text-2xl font-medium tabular-nums sm:text-[30px]">
                  {s.value}
                  {s.unit && <span className="ml-1 text-sm text-white/50">{s.unit}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="min-w-0">
          {actions && <div className="mb-4 flex flex-wrap justify-start gap-2 lg:justify-end">{actions}</div>}
          <p className="mb-2 text-[11px] tracking-[0.14em] text-white/55 uppercase">The group</p>
          <ul className="grid grid-cols-2 gap-2">
            {BIZ.map((b) => (
              <li key={b.slug}>
                <Link
                  to={withPeriod(`/c/${b.slug}`)}
                  className="group flex items-center gap-3 rounded-2xl bg-white/[0.07] p-2.5 ring-1 ring-white/10 transition hover:bg-white/[0.12]"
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
