import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, BookOpen, CheckCircle2, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  isDelivered,
  matchFlavour,
  normaliseProductName,
  parseOrderCsv,
  type ParsedOrder,
} from "@/lib/csv";

import {
  applyMovements,
  db,
  fetchFlavours,
  fetchOrders,
  formatTraysTubs,
  type Flavour,
  type Unit,
} from "@/lib/gelato";

export const Route = createFileRoute("/wholesale")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Wholesale Orders — Charlie's Gelato" },
      {
        name: "description",
        content:
          "Import wholesale gelato orders from a CSV export, check stock cover, and mark orders complete at Charlie's Gelato.",
      },
      { property: "og:title", content: "Wholesale Orders — Charlie's Gelato" },
      {
        property: "og:description",
        content: "Import, edit and complete bulk gelato orders with live stock cover.",
      },
    ],
  }),
  component: WholesalePage,
});

const EXPORT_STEPS = [
  "Open Upstock and go to 'Reports' tab (found on the menu on the left hand side of the screen)",
  "Select 'Orders Export Report'",
  "Export the orders you would like using the date filter",
];

async function fetchFlavourAliases() {
  const res = await db.from("flavour_aliases").select("alias,normalized_alias,flavour_id");
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

function WholesalePage() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ParsedOrder[] | null>(null);
  const [delivered, setDelivered] = useState<ParsedOrder[] | null>(null);
  const [openOrders, setOpenOrders] = useState<ParsedOrder[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [exportHelpOpen, setExportHelpOpen] = useState(false);

  const flavours = useQuery({ queryKey: ["flavours"], queryFn: fetchFlavours });
  const aliases = useQuery({ queryKey: ["flavour-aliases"], queryFn: fetchFlavourAliases });
  const orders = useQuery({ queryKey: ["orders"], queryFn: fetchOrders });

  const activeOrders = (orders.data ?? []).filter((o) => o.status === "active");
  const doneOrders = (orders.data ?? []).filter((o) => o.status === "completed");

  const importOrders = useMutation({
    mutationFn: async ({ list, due }: { list: ParsedOrder[]; due: string }) => {
      const known = flavours.data ?? [];
      const learnedAliases = await qc.ensureQueryData({
        queryKey: ["flavour-aliases"],
        queryFn: fetchFlavourAliases,
      });
      const existingRefs = new Set(
        (orders.data ?? []).map((o) => o.reference).filter(Boolean) as string[],
      );
      let created = 0;
      let unmatched = 0;
      let duplicates = 0;

      for (const po of list) {
        const ref = po.orderNumber ?? po.reference;
        if (ref && existingRefs.has(ref)) {
          duplicates++;
          continue;
        }
        const items = po.rows.map((r) => {
          const match = matchFlavour(r.name, known, learnedAliases);
          if (!match) unmatched++;
          return {
            flavour_id: match?.id ?? null,
            flavour_name: match?.name ?? r.name,
            source_name: r.name,
            qty: r.qty,
            unit: r.unit,
          };
        });
        const orderRes = await db
          .from("wholesale_orders")
          .insert({
            wholesaler: po.customer,
            reference: ref,
            is_future: true,
            send_date: due,
          })
          .select("id")
          .single();
        if (orderRes.error) throw new Error(orderRes.error.message);
        const itemsRes = await db
          .from("wholesale_order_items")
          .insert(items.map((i) => ({ ...i, order_id: orderRes.data.id as string })));
        if (itemsRes.error) throw new Error(itemsRes.error.message);
        created++;
      }
      return { created, unmatched, duplicates };
    },
    onSuccess: (r) => {
      qc.invalidateQueries();
      setPending(null);
      toast.success(
        `Imported ${r.created} order${r.created === 1 ? "" : "s"}` +
          (r.unmatched ? ` · ${r.unmatched} lines need matching` : "") +
          (r.duplicates ? ` · ${r.duplicates} already imported` : ""),
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell title="Wholesale Orders" subtitle={`${activeOrders.length} active`}>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const parsed = parseOrderCsv(await file.text());
          if (parsed.orders.length === 0) {
            toast.error("Couldn't find any flavour/quantity rows in that file.");
            return;
          }
          const open = parsed.orders.filter((o) => !isDelivered(o));
          const done = parsed.orders.filter(isDelivered);
          setDueDate(
            parsed.orders.find((o) => o.deliveryDate)?.deliveryDate ??
              new Date().toISOString().slice(0, 10),
          );
          if (done.length > 0) {
            setOpenOrders(open);
            setDelivered(done);
          } else {
            setPending(open);
          }
        }}
      />
      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button
          className="h-16 min-w-0 gap-1 rounded-2xl px-2 text-sm sm:gap-2 sm:text-lg"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="size-5 shrink-0" /> <span className="whitespace-normal">Import order (CSV)</span>
        </Button>
        <Button
          variant="outline"
          className="h-16 min-w-0 gap-1 rounded-2xl px-2 text-sm sm:gap-2 sm:text-lg"
          onClick={() => setManualOpen(true)}
        >
          <Plus className="size-5 shrink-0" /> <span className="whitespace-normal">Enter order</span>
        </Button>
      </div>

      <button
        type="button"
        onClick={() => setExportHelpOpen(true)}
        className="mb-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-input bg-card px-4 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted"
      >
        <BookOpen className="size-4" /> How to export from Upstock
      </button>

      <Dialog open={exportHelpOpen} onOpenChange={setExportHelpOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">How to export from Upstock</DialogTitle>
            <DialogDescription>
              Then bring the file back here and tap Import order (CSV).
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3">
            {EXPORT_STEPS.map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm text-primary-foreground">
                  {i + 1}
                </span>
                <span className="pt-1 text-sm leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>

      <ManualOrderDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        flavours={flavours.data ?? []}
        onSaved={() => qc.invalidateQueries()}
      />

      <Dialog
        open={Boolean(delivered)}
        onOpenChange={(o) => {
          if (o) return;
          // Closing the dialog counts as excluding the delivered orders.
          setDelivered(null);
          if (openOrders.length > 0) setPending(openOrders);
        }}
      >
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              {delivered?.length === 1 ? "This order says" : "These orders say"} Delivered
            </DialogTitle>
            <DialogDescription>
              Delivered orders have usually already gone out of stock. Would you like to
              exclude {delivered?.length === 1 ? "it" : "them"}?
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-52 space-y-1 overflow-y-auto text-sm">
            {(delivered ?? []).map((o) => (
              <p key={o.orderNumber ?? o.customer} className="flex justify-between gap-3">
                <span className="truncate">{o.customer}</span>
                <span className="shrink-0 text-muted-foreground">
                  {formatTraysTubs(
                    o.rows.filter((r) => r.unit !== "tub").reduce((s, r) => s + r.qty, 0),
                    o.rows.filter((r) => r.unit === "tub").reduce((s, r) => s + r.qty, 0),
                  )}
                </span>
              </p>
            ))}
          </div>
          <div className="flex flex-col gap-2">
            <Button
              className="h-14 w-full rounded-2xl text-base"
              onClick={() => {
                setDelivered(null);
                if (openOrders.length > 0) setPending(openOrders);
                else toast.success("Delivered orders excluded — nothing else to import.");
              }}
            >
              Exclude {delivered?.length === 1 ? "it" : "them"}
            </Button>
            <Button
              variant="outline"
              className="h-14 w-full rounded-2xl text-base"
              onClick={() => {
                setPending([...openOrders, ...(delivered ?? [])]);
                setDelivered(null);
              }}
            >
              Import anyway
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(pending)} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              {pending?.length ?? 0} order{pending?.length === 1 ? "" : "s"} to import
            </DialogTitle>
            <DialogDescription>
              Check the orders below, pick a due date, then import.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-52 space-y-1 overflow-y-auto text-sm">
            {(pending ?? []).map((o) => (
              <p key={o.orderNumber ?? o.customer} className="flex justify-between gap-3">
                <span className="truncate">{o.customer}</span>
                <span className="shrink-0 text-muted-foreground">
                  {formatTraysTubs(
                    o.rows.filter((r) => r.unit !== "tub").reduce((s, r) => s + r.qty, 0),
                    o.rows.filter((r) => r.unit === "tub").reduce((s, r) => s + r.qty, 0),
                  )}
                </span>
              </p>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="due-date">Due date</Label>
            <Input
              id="due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-12"
            />
          </div>
          <Button
            className="h-14 w-full rounded-2xl text-base"
            disabled={!dueDate || importOrders.isPending}
            onClick={() => pending && importOrders.mutate({ list: pending, due: dueDate })}
          >
            {importOrders.isPending ? "Importing…" : "Import orders"}
          </Button>
        </DialogContent>
      </Dialog>


      <Tabs defaultValue="active">
        <TabsList className="mb-4 grid h-12 w-full grid-cols-2 rounded-2xl">
          <TabsTrigger value="active" className="h-10 rounded-xl">
            Active ({activeOrders.length})
          </TabsTrigger>
          <TabsTrigger value="completed" className="h-10 rounded-xl">
            Completed ({doneOrders.length})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="active" className="space-y-4">
          {activeOrders.map((o) => (
            <ActiveOrderCard key={o.id} order={o} flavours={flavours.data ?? []} />
          ))}
          {activeOrders.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No active orders. Import a CSV export to get started.
            </p>
          ) : null}
        </TabsContent>
        <TabsContent value="completed" className="space-y-3">
          {doneOrders.map((o) => (
            <div key={o.id} className="surface p-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-4 text-sky" />
                <p className="font-display text-base">{o.wholesaler}</p>
                <span className="ml-auto text-xs text-muted-foreground">
                  {o.completed_at ? new Date(o.completed_at).toLocaleDateString() : ""}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {itemsTotal(o.items)} ·{" "}
                {o.items
                  .map((i) => `${i.flavour_name} ×${i.qty}${i.unit === "tub" ? " tubs" : ""}`)
                  .join(", ")}
              </p>
            </div>
          ))}
          {doneOrders.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Completed orders will be kept here.
            </p>
          ) : null}
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

type OrderWithItems = Awaited<ReturnType<typeof fetchOrders>>[number];

function ActiveOrderCard({ order, flavours }: { order: OrderWithItems; flavours: Flavour[] }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries();
  const [flavourPicker, setFlavourPicker] = useState<string | null>(null);
  const [flavourSearch, setFlavourSearch] = useState("");
  const [newQty, setNewQty] = useState(1);
  const [newUnit, setNewUnit] = useState<Unit>("tray");
  const pickerMatches = flavours.filter((f) => f.active &&
    f.name.toLowerCase().includes(flavourSearch.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const openPicker = (id: string) => {
    setFlavourSearch("");
    setNewQty(1);
    setNewUnit("tray");
    setFlavourPicker(id);
  };

  const stockOf = (id: string | null, unit: Unit = "tray") => {
    const f = id ? flavours.find((x) => x.id === id) : undefined;
    if (!f) return 0;
    return unit === "tub" ? (f.tub_qty ?? 0) : f.stock_qty;
  };

  const shortfalls = useMemo(
    () => order.items.filter((i) => i.flavour_id && i.qty > stockOf(i.flavour_id, i.unit)),
    [order.items, flavours],
  );

  // The same flavour on two lines usually means two different products were matched to one flavour.
  const repeated = useMemo(() => {
    const seen = new Map<string, number>();
    for (const i of order.items) {
      if (!i.flavour_id) continue;
      const k = `${i.flavour_id}:${i.unit}`;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
  }, [order.items]);

  const patchOrder = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      const res = await db.from("wholesale_orders").update(patch).eq("id", order.id);
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const patchItem = useMutation({
    mutationFn: async ({ id, ...patch }: { id: string; qty?: number; unit?: Unit }) => {
      const res = await db.from("wholesale_order_items").update(patch).eq("id", id);
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const removeItem = useMutation({
    mutationFn: async (id: string) => {
      const res = await db.from("wholesale_order_items").delete().eq("id", id);
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const setItemFlavour = useMutation({
    mutationFn: async ({ id, flavour }: { id: string; flavour: Flavour }) => {
      const sourceName = order.items.find((item) => item.id === id)?.source_name;
      const normalisedAlias = sourceName ? normaliseProductName(sourceName) : "";
      const res = await db.rpc("set_wholesale_item_flavour", {
        _item_id: id,
        _flavour_id: flavour.id,
        _normalised_alias: normalisedAlias || null,
      });
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: async (_, { id, flavour }) => {
      await refresh();
      setFlavourPicker(null);
      const sourceName = order.items.find((item) => item.id === id)?.source_name;
      toast.success(sourceName
        ? `Flavour changed — “${sourceName}” will now match ${flavour.name}.`
        : "Flavour changed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addItem = useMutation({
    mutationFn: async (flavour: Flavour) => {
      const { error } = await db.from("wholesale_order_items").insert({
        order_id: order.id, flavour_id: flavour.id, flavour_name: flavour.name,
        qty: newQty, unit: newUnit,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { refresh(); setFlavourPicker(null); },
    onError: (e: Error) => toast.error(e.message),
  });

  const complete = useMutation({
    mutationFn: async () => {
      if (!order.items.length || order.items.some((i) => !i.flavour_id || i.qty <= 0)) {
        throw new Error("Choose a flavour and a positive quantity for every line before sending.");
      }
      const lines = order.items
        .filter((i) => i.flavour_id)
        .map((i) => ({ flavour_id: i.flavour_id as string, qty: -i.qty, unit: i.unit }));
      await applyMovements(
        lines,
        "wholesale",
        `Wholesale: ${order.wholesaler}`,
        order.id,
      );
      const res = await db
        .from("wholesale_orders")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", order.id);
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: () => {
      refresh();
      toast.success("Order completed and stock deducted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteOrder = useMutation({
    mutationFn: async () => {
      await db.from("wholesale_order_items").delete().eq("order_id", order.id);
      const res = await db.from("wholesale_orders").delete().eq("id", order.id);
      if (res.error) throw new Error(res.error.message);
    },
    onSuccess: refresh,
  });

  const saving = patchItem.isPending || removeItem.isPending || setItemFlavour.isPending ||
    addItem.isPending || patchOrder.isPending;
  const unresolved = order.items.some((i) => !i.flavour_id || i.qty <= 0);

  return (
    <div className="surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          defaultValue={order.wholesaler}
          onBlur={(e) =>
            e.target.value.trim() && patchOrder.mutate({ wholesaler: e.target.value.trim() })
          }
          className="h-11 max-w-[16rem] flex-1 font-display text-base"
          aria-label="Wholesaler"
        />
        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
          {itemsTotal(order.items)}
        </span>
      </div>
      {order.reference ? (
        <p className="mt-1 text-xs text-muted-foreground">Ref {order.reference}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-muted px-3 py-2.5">
        <Label htmlFor={`future-${order.id}`} className="text-sm">
          Future order
        </Label>
        <Switch
          id={`future-${order.id}`}
          checked={order.is_future}
          onCheckedChange={(v) =>
            patchOrder.mutate({ is_future: v, send_date: v ? order.send_date : null })
          }
        />
        {order.is_future ? (
          <Input
            type="date"
            value={order.send_date ?? ""}
            onChange={(e) => patchOrder.mutate({ send_date: e.target.value || null })}
            className="h-10 w-auto"
            aria-label="Send date"
          />
        ) : null}
      </div>

      {shortfalls.length > 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-accent px-3 py-2 text-sm text-accent-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          Not enough stock for{" "}
          {shortfalls
            .map((s) => `${s.flavour_name}${s.unit === "tub" ? " (tubs)" : ""}`)
            .join(", ")}
          .
        </p>
      ) : null}

      {repeated.size > 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-accent px-3 py-2 text-sm text-accent-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {[...new Set(order.items
            .filter((i) => repeated.has(`${i.flavour_id}:${i.unit}`))
            .map((i) => i.flavour_name))].join(", ")}{" "}
          is listed twice — check each line is the right flavour.
        </p>
      ) : null}

      <div className="mt-3 space-y-2">
        {order.items.map((i) => {
          const stock = stockOf(i.flavour_id, i.unit);
          const short = Boolean(i.flavour_id) && i.qty > stock;
          return (
            <div key={i.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <Button variant="ghost" className="h-auto max-w-full justify-start gap-2 px-0 py-1 text-left text-sm"
                  disabled={saving || complete.isPending}
                  aria-label={`Change flavour for ${i.flavour_name}`}
                  onClick={() => openPicker(i.id)}>
                  <span className="min-w-0 whitespace-normal">{i.flavour_name}</span>
                  <Pencil className="size-3.5 shrink-0 text-muted-foreground" />
                </Button>
                {i.source_name && i.source_name !== i.flavour_name ? (
                  <span className="block text-xs text-muted-foreground">
                    Uploaded as “{i.source_name}”
                  </span>
                ) : null}
                {i.flavour_id ? (
                  <span
                    className={`block text-xs ${short ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {stock} {i.unit === "tub" ? "tubs" : "trays"} in stock
                  </span>
                ) : (
                  <span className="block text-xs text-primary">Needs matching</span>
                )}
              </span>
              <UnitToggle
                unit={i.unit}
                disabled={saving || complete.isPending}
                onChange={(unit) => patchItem.mutate({ id: i.id, unit })}
              />
              <Input
                type="number"
                disabled={saving || complete.isPending}
                inputMode="numeric"
                defaultValue={i.qty}
                onBlur={(e) =>
                  patchItem.mutate({ id: i.id, qty: Math.max(0, Number(e.target.value) || 0) })
                }
                className="h-11 w-20 text-center font-display"
                aria-label={`${i.flavour_name} quantity`}
              />
              <Button
                variant="ghost" size="icon"
                disabled={saving || complete.isPending}
                onClick={() => removeItem.mutate(i.id)}
                className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                aria-label={`Remove ${i.flavour_name}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          );
        })}
      </div>

      <Button variant="outline" className="mt-3 w-full" disabled={saving || complete.isPending}
        onClick={() => openPicker("new")}><Plus className="size-4" /> Add flavour</Button>
      {unresolved ? <p className="mt-3 text-sm text-primary">Some lines need a flavour or quantity.</p> : null}

      <Dialog open={flavourPicker !== null} onOpenChange={(open) => !open && setFlavourPicker(null)}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{flavourPicker === "new" ? "Add flavour" : "Change flavour"}</DialogTitle>
            <DialogDescription>{order.wholesaler}</DialogDescription>
          </DialogHeader>
          <Input aria-label="Search order flavours" placeholder="Search flavours…" value={flavourSearch}
            onChange={(e) => setFlavourSearch(e.target.value)} />
          {flavourPicker === "new" ? <div className="flex items-center gap-3">
            <UnitToggle unit={newUnit} onChange={setNewUnit} disabled={addItem.isPending} />
            <Input aria-label="New line quantity" type="number" inputMode="numeric" min={1} value={newQty}
              onChange={(e) => setNewQty(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
          </div> : null}
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {pickerMatches.map((f) => <Button key={f.id} variant="ghost"
              className="h-auto min-h-11 w-full justify-start whitespace-normal text-left"
              disabled={setItemFlavour.isPending || addItem.isPending}
              onClick={() => {
                if (flavourPicker === "new") addItem.mutate(f);
                else if (flavourPicker) setItemFlavour.mutate({ id: flavourPicker, flavour: f });
              }}>{f.name}</Button>)}
            {!pickerMatches.length ? <p className="py-4 text-sm text-muted-foreground">No flavours found.</p> : null}
          </div>
        </DialogContent>
      </Dialog>

      <div className="mt-4 flex gap-2">
        <Button
          className="h-13 flex-1 rounded-2xl"
          disabled={complete.isPending || saving || unresolved || !order.items.length}
          onClick={() => complete.mutate()}
        >
          Mark as sent
        </Button>
        <Button
          variant="outline"
          className="h-13 rounded-2xl"
          onClick={() => deleteOrder.mutate()}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </div>
  );
}

function ManualOrderDialog({
  open,
  onOpenChange,
  flavours,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  flavours: Flavour[];
  onSaved: () => void;
}) {
  const [customer, setCustomer] = useState("");
  const [reference, setReference] = useState("");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [picked, setPicked] = useState<{ flavour: Flavour; qty: number; unit: Unit }[]>([]);
  const [isFuture, setIsFuture] = useState(false);
  const [sendDate, setSendDate] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setCustomer("");
      setReference("");
      setQuery("");
      setPicked([]);
      setIsFuture(false);
      setSendDate("");
    }
  }, [open]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return flavours
      .filter((f) => f.active)
      .filter((f) => !q || f.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [flavours, query]);

  const save = useMutation({
    mutationFn: async () => {
      const orderRes = await db
        .from("wholesale_orders")
        .insert({
          wholesaler: customer.trim(),
          reference: reference.trim() || null,
          is_future: isFuture,
          send_date: isFuture && sendDate ? sendDate : null,
        })
        .select("id")
        .single();
      if (orderRes.error) throw new Error(orderRes.error.message);
      const itemsRes = await db.from("wholesale_order_items").insert(
        picked.map((p) => ({
          order_id: orderRes.data.id as string,
          flavour_id: p.flavour.id,
          flavour_name: p.flavour.name,
          qty: p.qty,
          unit: p.unit,
        })),
      );
      if (itemsRes.error) throw new Error(itemsRes.error.message);
    },
    onSuccess: () => {
      onSaved();
      onOpenChange(false);
      toast.success("Order added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const totalLabel = itemsTotal(picked);
  const canSave = customer.trim().length > 0 && picked.length > 0 && picked.every((p) => p.qty > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Enter order manually</DialogTitle>
          <DialogDescription>
            Add a wholesale order by hand — pick the customer, flavours and quantities.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="manual-customer">Customer</Label>
            <Input
              id="manual-customer"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="e.g. Moore Wilson's"
              className="h-12"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-ref">Reference (optional)</Label>
            <Input
              id="manual-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Order # or PO"
              className="h-12"
            />
          </div>

          <div className="space-y-1.5" ref={wrapRef}>
            <Label htmlFor="manual-flavour">Add flavours</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="manual-flavour"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setMenuOpen(true);
                }}
                onFocus={() => setMenuOpen(true)}
                placeholder="Type a flavour…"
                className="h-12 pl-9"
              />
            </div>
            {menuOpen && matches.length > 0 ? (
              <div className="surface max-h-52 overflow-y-auto rounded-xl p-1">
                {matches.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setPicked((p) => [...p, { flavour: f, qty: 1, unit: "tray" }]);
                      setQuery("");
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted"
                  >
                    {f.name}
                    <Plus className="size-4 text-muted-foreground" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {picked.length > 0 ? (
            <div className="space-y-2">
              {picked.map((p, idx) => (
                <div key={`${p.flavour.id}-${idx}`} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {p.flavour.name}
                  </span>
                  <UnitToggle
                    unit={p.unit}
                    onChange={(unit) =>
                      setPicked((list) => list.map((x, j) => (j === idx ? { ...x, unit } : x)))
                    }
                  />
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={p.qty}
                    onChange={(e) =>
                      setPicked((list) =>
                        list.map((x, j) =>
                          j === idx
                            ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) }
                            : x,
                        ),
                      )
                    }
                    className="h-11 w-20 text-center font-display"
                    aria-label={`${p.flavour.name} quantity`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPicked((list) => list.filter((_, j) => j !== idx))
                    }
                    className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                    aria-label={`Remove ${p.flavour.name}`}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted px-3 py-2.5">
            <Label htmlFor="manual-future" className="text-sm">
              Future order
            </Label>
            <Switch id="manual-future" checked={isFuture} onCheckedChange={setIsFuture} />
            {isFuture ? (
              <Input
                type="date"
                value={sendDate}
                onChange={(e) => setSendDate(e.target.value)}
                className="h-10 w-auto"
                aria-label="Send date"
              />
            ) : null}
          </div>

          <Button
            className="h-14 w-full rounded-2xl text-base"
            disabled={!canSave || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending
              ? "Saving…"
              : `Save order${picked.length ? ` · ${totalLabel}` : ""}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function itemsTotal(items: { qty: number; unit: Unit }[]) {
  return formatTraysTubs(
    items.filter((i) => i.unit !== "tub").reduce((s, i) => s + i.qty, 0),
    items.filter((i) => i.unit === "tub").reduce((s, i) => s + i.qty, 0),
  );
}

function UnitToggle({ unit, onChange, disabled = false }: { unit: Unit; onChange: (u: Unit) => void; disabled?: boolean }) {
  return (
    <Button
      variant="ghost"
      disabled={disabled}
      onClick={() => onChange(unit === "tub" ? "tray" : "tub")}
      className={`h-11 shrink-0 rounded-xl px-3 font-display text-sm ${
        unit === "tub" ? "bg-sky text-sky-foreground" : "bg-cream text-cream-foreground"
      }`}
      aria-label="Switch between trays and tubs"
    >
      {unit === "tub" ? "Tubs" : "Trays"}
    </Button>
  );
}
