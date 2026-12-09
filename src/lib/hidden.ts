/**
 * Businesses kept off the board until their own files arrive. NAM Supply's
 * figures came from its sales system (2026) while the other three are on
 * their 2025 books, so the years never lined up: it stays hidden until NAM
 * Supply sends its income statements. Remove the slug to bring it back.
 */
export const HIDDEN_BUSINESSES = new Set<string>(["nam-supply"]);

export const isShown = (slug: string) => !HIDDEN_BUSINESSES.has(slug);
