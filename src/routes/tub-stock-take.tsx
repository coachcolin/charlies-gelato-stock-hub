import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft, Check, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useVoiceStockTake } from "@/components/VoiceStockTake";
import { fetchFlavours, totalTubStockTake } from "@/lib/gelato";
import { fullVarianceReport, mergeTubCounts, parseTubDraft, sortVariances, tubTotal, type StockVariance, type TubCounts, VARIANCE_SORT_LABELS, type VarianceSort } from "@/lib/stock-take";

export const Route = createFileRoute("/tub-stock-take")({
  head: () => ({ meta: [
    { title: "Tub Stock Take — Charlie's Gelato" },
    { name: "description", content: "Count total tubs at Charlie's Gelato with one or more voice notes." },
    { property: "og:title", content: "Tub Stock Take — Charlie's Gelato" },
    { property: "og:description", content: "Count total tubs with one or more voice notes." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: TubStockTake,
});
const KEY = "charlies-tub-stock-take-v2";

function TubStockTake() {
  const qc = useQueryClient();
  const flavours = useQuery({ queryKey: ["flavours"], queryFn: fetchFlavours });
  const all = flavours.data ?? [];
  const [counts, setCountsRaw] = useState<TubCounts>({});
  const [q, setQ] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [report, setReport] = useState<StockVariance[] | null>(null);
  const [vSort, setVSort] = useState<VarianceSort>("change");
  useEffect(() => { try { setCountsRaw(parseTubDraft(localStorage.getItem(KEY))); } catch { /* ignore */ } }, []);
  const setCounts = (next: TubCounts) => { setCountsRaw(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { toast.error("Counts could not be saved on this device. Keep this page open."); } };
  const voice = useVoiceStockTake(all, (c) => setCounts(mergeTubCounts(counts, c.tub)), { persistKey: "tub-total", unit: "tub", applyLabel: "Add to count", hint: "Speak tub counts, e.g. “three mint, two mango”. Record as many voice notes as you like — each one adds to the count. Count the full number of tubs in the shop." });
  const counted = all.filter((f) => counts[f.id] !== undefined);
  const twice = counted.filter((f) => (counts[f.id]?.length ?? 0) > 1);
  const save = useMutation({
    mutationFn: async () => {
      const fresh = await qc.fetchQuery({ queryKey: ["flavours"], queryFn: fetchFlavours, staleTime: 0 });
      return totalTubStockTake(counted.map((f) => ({ flavour_id: f.id, qty: tubTotal(counts[f.id]), expected: fresh.find((x) => x.id === f.id)?.tub_qty ?? f.tub_qty })));
    },
    onSuccess: (r) => {
      const before = all.map((f) => ({ name: f.name, stock_qty: f.stock_qty, tub_qty: f.tub_qty }));
      setReport(fullVarianceReport(r.variances, before).filter((v) => v.unit === "tub"));
      setCounts({}); setReviewing(false); qc.invalidateQueries(); toast.success("Tub stock take saved");
    },
    onError: (e: Error) => { qc.invalidateQueries(); toast.error(e.message); },
  });
  const row = (v: StockVariance) => <div key={v.name} className="surface grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 px-3 py-3">
    <div className="min-w-0"><p className="break-words font-display">{v.name}</p><p className="text-xs text-muted-foreground">{v.counted !== undefined ? "Counted" : "Not counted — unchanged"}</p></div>
    <div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Was</p><p>{v.before}</p></div>
    <div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Now</p><p className="font-display text-lg">{v.after}</p></div>
    <span className={`min-w-12 rounded-full px-2 py-1 text-center font-display ${v.diff < 0 ? "bg-primary text-primary-foreground" : v.diff > 0 ? "bg-sky text-sky-foreground" : "bg-muted text-muted-foreground"}`}>{v.diff > 0 ? "+" : ""}{v.diff}</span>
  </div>;
  if (report) return <AppShell title="Tub Stock Take Report">
    <div className="mb-4 flex flex-wrap gap-4 font-display"><span>{report.filter((v) => v.counted !== undefined).length} counted</span><span>{report.filter((v) => v.diff !== 0).length} changed</span><span>Tubs: {report.reduce((s, v) => s + v.diff, 0)}</span></div>
    <div className="mb-3 flex gap-2">{(Object.keys(VARIANCE_SORT_LABELS) as VarianceSort[]).map((k) => <Button key={k} size="sm" variant={vSort === k ? "default" : "outline"} onClick={() => setVSort(k)}>{VARIANCE_SORT_LABELS[k]}</Button>)}</div>
    <div className="space-y-2">{[...sortVariances(report.filter((v) => v.counted !== undefined), vSort), ...sortVariances(report.filter((v) => v.counted === undefined), vSort)].map(row)}</div>
    <Button className="mt-6 h-14 w-full" onClick={() => setReport(null)}>Done</Button>
  </AppShell>;
  if (flavours.isPending) return <AppShell title="Tub Stock Take"><p>Loading stock…</p></AppShell>;
  if (flavours.isError) return <AppShell title="Tub Stock Take"><p>Stock could not be loaded.</p><Button onClick={() => qc.invalidateQueries()}>Try again</Button></AppShell>;
  if (reviewing) return <AppShell title="Review Tub Stock Take" subtitle="Total tubs in the shop">
    <div className="space-y-2 pb-28">
      {twice.length > 0 && <div className="surface flex gap-2 border-2 border-primary px-4 py-3"><AlertTriangle className="size-5 shrink-0 text-primary" /><p className="text-sm">{twice.length} flavour{twice.length === 1 ? " was" : "s were"} counted more than once and added together. Check they weren't counted twice by mistake.</p></div>}
      {counted.map((f) => { const parts = counts[f.id] ?? []; const now = tubTotal(parts); const diff = now - f.tub_qty; return <div key={f.id} className={`surface grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-3 px-3 py-3 ${parts.length > 1 ? "border-2 border-primary" : ""}`}>
        <div className="min-w-0"><p className="break-words font-display">{f.name}</p>{parts.length > 1 && <p className="text-xs font-semibold text-primary">Counted {parts.length} times: {parts.join(" + ")}</p>}</div>
        <div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Was</p><p>{f.tub_qty}</p></div>
        <div className="text-center"><p className="text-[10px] uppercase text-muted-foreground">Now</p><p className="font-display text-lg">{now}</p></div>
        <span className={`min-w-12 rounded-full px-2 py-1 text-center font-display ${diff < 0 ? "bg-primary text-primary-foreground" : diff > 0 ? "bg-sky text-sky-foreground" : "bg-muted text-muted-foreground"}`}>{diff > 0 ? "+" : ""}{diff}</span>
      </div>; })}
      <p className="pt-2 text-sm text-muted-foreground">Flavours you didn't count keep their tub stock.</p>
    </div>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 p-4 backdrop-blur"><div className="mx-auto flex max-w-4xl gap-3"><Button variant="outline" className="h-14" disabled={save.isPending} onClick={() => setReviewing(false)}><ArrowLeft className="mr-2 size-4" />Back</Button><Button className="h-14 flex-1" disabled={save.isPending} onClick={() => save.mutate()}><Check className="mr-2 size-5" />{save.isPending ? "Saving…" : "Save tub stock take"}</Button></div></div>
  </AppShell>;
  const shown = all.filter((f) => f.active || f.tub_qty !== 0 || counts[f.id] !== undefined).filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return <AppShell title="Tub Stock Take" subtitle={`${counted.length} flavours counted`}>
    <Link to="/edit-stock" className="mb-3 inline-flex items-center text-sm text-muted-foreground"><ArrowLeft className="mr-2 size-4" />Total stock</Link>
    {voice.panel}
    <p className="my-3 text-sm text-muted-foreground">Enter the total tubs of each flavour in the shop. Leave blank if you didn't count it; type 0 for none.</p>
    <div className="relative mb-3"><Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" /><Input className="h-13 pl-12" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search flavours…" /></div>
    <div className="space-y-2 pb-44">{shown.map((f) => { const parts = counts[f.id]; return <div key={f.id} className={`surface flex items-center gap-2 px-3 py-3 ${parts && parts.length > 1 ? "border-2 border-primary" : ""}`}>
      <span className="min-w-0 flex-1"><span className="block break-words font-display">{f.name}</span><span className="text-xs text-muted-foreground">On record: {f.tub_qty} tubs</span>{parts && parts.length > 1 && <span className="block text-xs font-semibold text-primary">Counted twice: {parts.join(" + ")} — check</span>}</span>
      <Input type="number" inputMode="numeric" aria-label={`${f.name} tubs`} className="h-12 w-20 text-center font-display text-lg" value={parts === undefined ? "" : tubTotal(parts)} onFocus={(e) => e.target.select()}
        onChange={(e) => { const v = e.target.value; const next = { ...counts }; if (v === "") delete next[f.id]; else next[f.id] = [Math.max(0, Math.round(Number(v) || 0))]; setCounts(next); }} />
    </div>; })}</div>
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 p-4 backdrop-blur"><div className="mx-auto flex max-w-4xl gap-3">
      {counted.length > 0 && <Button variant="outline" className="h-16" onClick={() => { if (confirm("Clear all tub counts?")) setCounts({}); }}>Clear</Button>}
      <Button className="h-16 flex-1 text-lg" onClick={() => { if (voice.hasPending) { toast.error("Tap \"Add to count\" on your recording first, or discard it."); window.scrollTo({ top: 0, behavior: "smooth" }); return; } if (!counted.length) { toast.error("Count at least one flavour first."); return; } setReviewing(true); window.scrollTo({ top: 0 }); }}>Review ({counted.length})</Button>
    </div></div>
  </AppShell>;
}
