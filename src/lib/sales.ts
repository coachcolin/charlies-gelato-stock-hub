export const SHOP_ACCOUNT = "Charlie's Shop";
export const RESTAURANT_ACCOUNT = "Restaurant";

export type SaleMovement = {
  qty: number;
  kind: string;
  note: string | null;
};

/** PostgREST filter: sales plus the freezer-order unticks that reverse them. */
export const SALES_MOVEMENT_OR =
  "kind.in.(removal,wholesale),and(kind.eq.addition,note.ilike.*unticked*)";

/**
 * Positive quantities are sales; an unticked soft/tub freezer line subtracts its sale.
 * Other additions are stock corrections or production and never count as negative sales.
 */
export function saleQuantity(movement: SaleMovement): number {
  if (movement.kind === "removal" || movement.kind === "wholesale") {
    return Math.abs(movement.qty);
  }
  if (
    movement.kind === "addition" &&
    (movement.note === "Soft freezer order (unticked)" ||
      movement.note === "Tub freezer order (unticked)")
  ) {
    return -Math.abs(movement.qty);
  }
  return 0;
}

/** Sales Reports combines all walk-in restaurant purchases under one account. */
export function salesAccount(movement: SaleMovement & { account: string | null }): string {
  if (movement.note?.startsWith("Restaurant order")) return RESTAURANT_ACCOUNT;
  return movement.account ?? (movement.kind === "removal" ? SHOP_ACCOUNT : "Unknown wholesaler");
}

/**
 * One report line per flavour: sales recorded under an earlier name join the flavour's
 * current name. A retired flavour keeps the name on its most recent sale.
 */
export function flavourLabels(
  sales: { flavour_id: string | null; flavour_name: string; created_at: string }[],
  flavours: { id: string; name: string; active: boolean }[],
): Map<string, string> {
  const labels = new Map<string, string>();
  const current = new Set<string>();
  for (const f of flavours) {
    if (!f.active) continue;
    labels.set(f.id, f.name);
    current.add(f.id);
  }
  const newest = new Map<string, string>();
  for (const s of sales) {
    if (!s.flavour_id || current.has(s.flavour_id)) continue;
    const seen = newest.get(s.flavour_id);
    if (!seen || s.created_at > seen) {
      newest.set(s.flavour_id, s.created_at);
      labels.set(s.flavour_id, s.flavour_name);
    }
  }
  return labels;
}

/** Accounts typed with different capitals or spacing are one account, shown in its most used spelling. */
export function accountLabels(names: string[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = name.toLowerCase();
    const spellings = counts.get(key) ?? new Map<string, number>();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    counts.set(key, spellings);
  }
  const labels = new Map<string, string>();
  for (const [key, spellings] of counts) {
    const best = [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (best) labels.set(key, best[0]);
  }
  return labels;
}

export const accountKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** A removal typed in as an adjustment ("Stock adj", "correction", "stock take") is a correction, never a sale. */
export function isAdjustmentAccount(name: string | null | undefined): boolean {
  return /\badj|\bcorrect|stock\s*take/i.test(name ?? "");
}

/** Monday-to-Sunday week containing `now` (weeksBack 0) or an earlier one, in local time. */
export function weekBounds(now: Date, weeksBack = 0): { from: Date; to: Date } {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  from.setDate(from.getDate() - ((from.getDay() + 6) % 7) - 7 * weeksBack);
  const to = new Date(from);
  to.setDate(to.getDate() + 7);
  to.setMilliseconds(-1);
  return { from, to };
}
