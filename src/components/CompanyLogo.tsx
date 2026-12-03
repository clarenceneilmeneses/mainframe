import { forwardRef } from "react";
import { cn } from "../lib/utils";

/*
 * Each business's own logo, from public/logos. The three NAM companies are
 * the NAM vector mark with the outer ring recoloured (Builders blue, Supply
 * green, OPC orange, the same as their chart colours); ALM is its own symbol,
 * redrawn. NAM OPC keeps the slug nam-trading. Full logos with the names are
 * in the CEO hand-off folder, not served.
 */

const FILES: Record<string, string> = {
  "nam-builders": "/logos/nam-builders.svg",
  "nam-supply": "/logos/nam-supply.svg",
  "nam-trading": "/logos/nam-trading.svg",
  "alm-management": "/logos/alm-management.png",
};

export const logoSrc = (slug: string) => FILES[slug] ?? "/nam-mark.svg";
/** ALM's picture has a wide white margin; it is drawn bigger so it fills its badge like the NAM marks. */
const FILL: Record<string, string> = { "alm-management": "size-[112%]" };

/** The logo in a round white badge, sized by className (e.g. "size-8"). */
export function CompanyLogo({ slug, name, className }: { slug: string; name?: string; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ring-1 ring-mist-200", className)}>
      <img src={logoSrc(slug)} alt={name ? `${name} logo` : ""} className={cn(FILL[slug] ?? "size-[86%]", "max-w-none object-contain")} draggable={false} />
    </span>
  );
}

type IconLike = ReturnType<typeof makeIcon>;
const icons = new Map<string, IconLike>();

/** The logo in the shape of a menu icon (takes className like an icon does). One component per business, made once. */
export function logoIcon(slug: string): IconLike {
  let hit = icons.get(slug);
  if (!hit) icons.set(slug, (hit = makeIcon(slug)));
  return hit;
}

function makeIcon(slug: string) {
  const Logo = forwardRef<HTMLImageElement, { className?: string; strokeWidth?: number }>(({ className }, ref) => (
    <img ref={ref} src={logoSrc(slug)} alt="" className={cn("rounded-full object-contain", className)} draggable={false} />
  ));
  Logo.displayName = `Logo(${slug})`;
  return Logo;
}
