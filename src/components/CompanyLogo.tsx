import { forwardRef } from "react";
import { cn } from "../lib/utils";

/*
 * Each business's own logo, from public/logos/<slug>.png (square, white
 * background). NAM OPC keeps the slug nam-trading. Swap a file to change a
 * logo; nothing else needs touching.
 */

export const logoSrc = (slug: string) => `/logos/${slug}.png`;

/** The logo in a round white badge, sized by className (e.g. "size-8"). */
export function CompanyLogo({ slug, name, className }: { slug: string; name?: string; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-white ring-1 ring-mist-200", className)}>
      <img src={logoSrc(slug)} alt={name ? `${name} logo` : ""} className="size-[86%] object-contain" draggable={false} />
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
