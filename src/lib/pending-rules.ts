/**
 * Scorecard measures deliberately left unscored until the business confirms
 * how to work them out, with the reason shown in place of "No figure".
 */
export const PENDING_RULES: Record<string, string> = {
  tr_markup:
    "Not scored yet: waiting for Finance to confirm which costs belong in cost of goods sold. Once confirmed, mark-up = (sales − approved COGS) ÷ approved COGS, against at least 33%. Gross margin stays a separate figure.",
};

/** Scorecard measures filled in from a business's books (measure code → book figure). */
export const FROM_BOOKS: Record<string, Record<string, "sales">> = {
  "nam-trading": { tr_sales_vs_target: "sales" },
};
