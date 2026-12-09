/**
 * Businesses that stay on the board but show no figures until their own files
 * arrive. NAM Supply's numbers came from its sales system (2026) while the
 * other three are on their 2025 books, so the years never lined up: its synced
 * figures are set aside until NAM Supply sends its income statements. Remove
 * the slug to show the synced figures again.
 */
export const WAITING_FOR_FILES = new Set<string>(["nam-supply"]);

export const isWaiting = (slug: string) => WAITING_FOR_FILES.has(slug);
