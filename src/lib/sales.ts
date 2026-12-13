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
