import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { combinedCounts, defaultKeeps, stockTakePayload, parseStockTakeDraft, sortTotals } from "./stock-take";
import type { Flavour } from "./gelato";

const flavour = { id: "cherry", name: "Cherry", stock_qty: 3, tub_qty: 8 } as Flavour;
const ids = ["container", "back", "kitchen"];
describe("overall stock take", () => {
  it("combines three freezer counts against overall trays and tubs", () => {
    const rows = combinedCounts([flavour], ids, { container: { tray: { cherry: 1 }, tub: { cherry: 3 } }, back: { tray: { cherry: 2 }, tub: {} }, kitchen: { tray: {}, tub: { cherry: 5 } } });
    assert.equal(rows[0]?.tray, 3);
    assert.equal(rows[0]?.tub, 8);
    assert.deepEqual(rows[0]?.before, { tray: 3, tub: 8 });
    assert.equal(rows[0]?.seenTray, true);
  });
  it("does not mark stock missing when it was counted in another freezer", () => {
    const row = combinedCounts([flavour], ids, { kitchen: { tray: { cherry: 3 }, tub: {} } })[0];
    assert.equal(row?.seenTray, true);
    assert.equal(row?.seenTub, false);
  });
  it("keeps an unseen overall total, not an inaccurate per-freezer total", () => {
    const rows = combinedCounts([flavour], ids, {});
    const payload = stockTakePayload(rows, ids, {}, [{ flavour_id: "cherry", freezer_id: "container", stock_qty: 10, tub_qty: 0, counted_at: null }], { "cherry|tray": true });
    assert.equal(payload.reduce((s, f) => s + (f.counts[0]?.tray ?? 0), 0), 3);
    assert.equal(payload.reduce((s, f) => s + (f.counts[0]?.tub ?? 0), 0), 0);
  });
  it("restores counts and finished freezers after reopening", () => {
    const draft = { counts: { kitchen: { tray: { cherry: 3 }, tub: {} } }, completed: ["kitchen"] };
    assert.deepEqual(parseStockTakeDraft(JSON.stringify(draft)), draft);
    assert.equal(parseStockTakeDraft('{"completed":[],"counts":{"kitchen":{"tray":{"cherry":-1},"tub":{}}}}'), null);
  });
  it("defaults to keeping a unit that was never counted anywhere, e.g. a tub-only take", () => {
    const rows = combinedCounts([flavour], ids, { kitchen: { tray: {}, tub: { cherry: 8 } } });
    const keeps = defaultKeeps(rows);
    assert.equal(keeps["cherry|tray"], true);
    assert.equal(keeps["cherry|tub"], undefined);
  });
  it("does not default-keep a unit that was counted in any freezer", () => {
    const rows = combinedCounts([flavour], ids, { container: { tray: { cherry: 3 }, tub: {} } });
    const keeps = defaultKeeps(rows);
    assert.equal(keeps["cherry|tray"], undefined);
    assert.equal(keeps["cherry|tub"], true);
  });
  it("keeps nothing by default when both units were counted", () => {
    const rows = combinedCounts([flavour], ids, { container: { tray: { cherry: 3 }, tub: { cherry: 8 } } });
    assert.deepEqual(defaultKeeps(rows), {});
  });
});
describe("sortTotals", () => {
  const f = (name: string, stock_qty: number, tub_qty = 0, priority = false) => ({ name, stock_qty, tub_qty, priority });
  const list = [f("A", 10), f("B", 2, 5, true), f("C", 6, 1)];
  const mins: Record<string, number> = { A: 4, B: 3, C: 12 };
  it("furthest below minimum comes first", () => {
    assert.deepEqual(sortTotals(list, "belowMin", (x) => mins[x.name] ?? 0).map((x) => x.name), ["C", "B", "A"]);
  });
  it("fewest trays first", () => assert.deepEqual(sortTotals(list, "trayLow", () => 0).map((x) => x.name), ["B", "C", "A"]));
  it("popular first", () => assert.equal(sortTotals(list, "popular", () => 0)[0]?.name, "B"));
});

import { totalVariances, sortVariances } from "./stock-take";
describe("variance report", () => {
  it("reports totals, not single-freezer levels", () => {
    const r = totalVariances([{ name: "Mint", unit: "tub", before: 1, after: 3, diff: 2 }, { name: "Mint", unit: "tub", before: 0, after: 1, diff: 1 }], [{ name: "Mint", stock_qty: 5, tub_qty: 10 }]);
    assert.deepEqual(r, [{ name: "Mint", unit: "tub", before: 10, after: 13, diff: 3 }]);
  });
  const v = [{ name: "B", unit: "tray" as const, before: 9, after: 8, diff: -1 }, { name: "A", unit: "tray" as const, before: 1, after: 5, diff: 4 }, { name: "C", unit: "tray" as const, before: 20, after: 12, diff: -8 }];
  it("sorts by biggest change", () => assert.deepEqual(sortVariances(v, "change").map((x) => x.name), ["C", "A", "B"]));
  it("sorts by most in stock", () => assert.deepEqual(sortVariances(v, "stock").map((x) => x.name), ["C", "B", "A"]));
  it("sorts alphabetically", () => assert.deepEqual(sortVariances(v, "alpha").map((x) => x.name), ["A", "B", "C"]));
});
import { fullVarianceReport } from "./stock-take";
describe("full variance report", () => {
  it("includes unchanged flavours alongside changes", () => {
    const r = fullVarianceReport([{ name: "Mint", unit: "tray", before: 4, after: 6, diff: 2 }], [{ name: "Mint", stock_qty: 4, tub_qty: 0 }, { name: "Lemon", stock_qty: 3, tub_qty: 2 }]);
    assert.deepEqual(r.map((v) => `${v.name}|${v.unit}|${v.diff}`), ["Mint|tray|2", "Lemon|tray|0", "Lemon|tub|0"]);
  });
});
describe("counted flavours in the report", () => {
  it("keeps a counted flavour even when unchanged, with its count", () => {
    const r = totalVariances([{ name: "Fig", unit: "tub", before: 7, after: 7, diff: 0, counted: 3, other: 4 }], [{ name: "Fig", stock_qty: 0, tub_qty: 7 }]);
    assert.equal(r[0]?.counted, 3);
    assert.equal(r[0]?.after, 7);
  });
});
import { mergeTubCounts, tubTotal } from "./stock-take";
describe("tub stock take voice notes", () => {
  it("a flavour in two notes adds together and keeps both counts so it can be flagged", () => {
    const c = mergeTubCounts({ mint: [3], fig: [2] }, { mint: 2, mango: 1 });
    assert.deepEqual(c, { mint: [3, 2], fig: [2], mango: [1] });
    assert.equal(tubTotal(c["mint"]), 5);
  });
});
