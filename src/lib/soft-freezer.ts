import { supabase } from "@/integrations/supabase/client";
import type { Unit } from "./gelato";

/** Which order a collection belongs to: the tray+tub "Soft Freezer order" or the tubs-only one. */
export type FreezerKind = "soft" | "tub" | "restaurant";

export function orderTitle(kind: FreezerKind): string {
  return kind === "restaurant" ? "Restaurant Order" : kind === "tub" ? "Tub Freezer Order" : "Soft Freezer Order";
}

export type CollectionItem = {
  id: string;
  order_id: string;
  flavour_id: string;
  flavour_name: string;
  qty: number;
  unit: Unit;
  position: number;
  collected_at: string | null;
};

export type CollectionOrder = {
  id: string;
  kind: FreezerKind;
  status: "active" | "completed";
  created_at: string;
  completed_at: string | null;
  staff_name: string | null;
  restaurant_name: string | null;
  items: CollectionItem[];
};

/** Which units an order type may contain: the tub freezer order is tubs only. */
export function unitsForKind(kind: FreezerKind): Unit[] {
  return kind === "tub" ? ["tub"] : ["tray", "tub"];
}

export async function fetchCollectionOrders(kind: FreezerKind | "all", limit = 20): Promise<CollectionOrder[]> {
  let query = supabase.from("soft_freezer_orders").select("*, soft_freezer_order_items(*)");
  if (kind !== "all") query = query.eq("kind", kind);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map(({ soft_freezer_order_items, ...order }) => ({
    ...order,
    kind: order.kind === "restaurant" ? "restaurant" as const : order.kind === "tub" ? "tub" as const : "soft" as const,
    status: order.status === "completed" ? "completed" : "active",
    items: soft_freezer_order_items.map((item) => ({ ...item, unit: item.unit === "tub" ? "tub" as const : "tray" as const }))
      .sort((a, b) => a.position - b.position),
  }));
}

export async function startCollection(requestId: string, items: { flavour_id: string; qty: number; unit: Unit }[], kind: FreezerKind, staffName: string, restaurantName = "") {
  if (kind === "restaurant") {
    const { data, error } = await supabase.rpc("start_restaurant_order", {
      _request_id: requestId, _items: items, _staff_name: staffName.trim(), _restaurant_name: restaurantName.trim(),
    });
    if (error) throw new Error(error.message);
    return data;
  }
  const { data, error } = await supabase.rpc("start_soft_freezer_order", {
    _request_id: requestId, _items: items, _kind: kind, _staff_name: staffName.trim(),
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function collectItem(id: string) {
  const { data, error } = await supabase.rpc("collect_soft_freezer_item", { _item_id: id });
  if (error) throw new Error(error.message);
  return data;
}

export async function uncollectItem(id: string) {
  const { data, error } = await supabase.rpc("uncollect_soft_freezer_item", { _item_id: id });
  if (error) throw new Error(error.message);
  return data;
}

export async function finishCollection(id: string) {
  const { data, error } = await supabase.rpc("finish_soft_freezer_order", { _order_id: id });
  if (error) throw new Error(error.message);
  return data;
}
export async function setCollectionItem(args: { orderId: string; flavourId: string; unit: Unit; qty: number }) {
  const { error } = await supabase.rpc("set_soft_freezer_item", {
    _order_id: args.orderId, _flavour_id: args.flavourId, _unit: args.unit, _qty: args.qty,
  });
  if (error) throw new Error(error.message);
}
