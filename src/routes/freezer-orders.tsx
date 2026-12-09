import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { formatTraysTubs } from "@/lib/gelato";
import { fetchCollectionOrders, orderTitle, type CollectionOrder, type FreezerKind } from "@/lib/soft-freezer";

export const Route = createFileRoute("/freezer-orders")({
  head: () => ({
    meta: [
      { title: "Freezer Order Reports — Charlie's Gelato" },
      { name: "description", content: "Review past soft freezer, tub freezer and restaurant orders, who did them and what was collected." },
      { property: "og:title", content: "Freezer Order Reports — Charlie's Gelato" },
      { property: "og:description", content: "Past freezer and restaurant orders with staff and restaurant names." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FreezerOrders,
});

const FILTERS: { key: FreezerKind | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "soft", label: "Soft freezer" },
  { key: "tub", label: "Tub freezer" },
  { key: "restaurant", label: "Restaurants" },
];
const when = (iso: string) => new Date(iso).toLocaleString("en-NZ", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function FreezerOrders() {
  const [filter, setFilter] = useState<FreezerKind | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const orders = useQuery({ queryKey: ["soft-freezer-orders", "reports", filter], queryFn: () => fetchCollectionOrders(filter, 200) });

  return (
    <AppShell title="Freezer Order Reports" subtitle="Soft, tub & restaurant orders, newest first">
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>{f.label}</Button>)}
      </div>
      {orders.isPending && <p className="text-muted-foreground">Loading orders…</p>}
      {orders.isError && <div><p className="mb-3 text-destructive">{orders.error.message}</p><Button variant="outline" onClick={() => orders.refetch()}>Try again</Button></div>}
      {orders.data && !orders.data.length && <p className="py-8 text-center text-muted-foreground">No freezer orders yet.</p>}
      <div className="space-y-2">
        {orders.data?.map((o) => <OrderCard key={o.id} order={o} open={open === o.id} onToggle={() => setOpen(open === o.id ? null : o.id)} />)}
      </div>
    </AppShell>
  );
}

function OrderCard({ order, open, onToggle }: { order: CollectionOrder; open: boolean; onToggle: () => void }) {
  const sum = (items: CollectionOrder["items"]) => formatTraysTubs(
    items.filter((i) => i.unit === "tray").reduce((s, i) => s + i.qty, 0),
    items.filter((i) => i.unit === "tub").reduce((s, i) => s + i.qty, 0));
  const collected = order.items.filter((i) => i.collected_at);
  return (
    <div className="surface">
      <button type="button" onClick={onToggle} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 text-left">
        <div className="min-w-0">
          <p className="font-display">{orderTitle(order.kind)} · {when(order.created_at)}</p>
          {order.restaurant_name && <p className="font-display">{order.restaurant_name}</p>}
          <p className="text-sm text-muted-foreground">{order.staff_name ? `By ${order.staff_name}` : "Name not recorded"} · collected {sum(collected)} of {sum(order.items)}</p>
        </div>
        <span className={`rounded-full px-2 py-1 text-xs font-display ${order.status === "active" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{order.status === "active" ? "In progress" : "Finished"}</span>
      </button>
      {open && <div className="border-t border-border px-4 py-2">
        {order.items.map((i) => <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 py-1.5 text-sm">
          <span className="min-w-0 break-words">{i.flavour_name}</span>
          <span>{i.qty} {i.unit === "tub" ? "tubs" : "trays"}</span>
          <span className={i.collected_at ? "text-foreground" : "text-muted-foreground"}>{i.collected_at ? "✓ Collected" : "Not collected"}</span>
        </div>)}
        {order.completed_at && <p className="pt-2 text-xs text-muted-foreground">Finished {when(order.completed_at)}</p>}
      </div>}
    </div>
  );
}
