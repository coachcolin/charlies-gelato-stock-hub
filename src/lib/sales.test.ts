import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RESTAURANT_ACCOUNT, SHOP_ACCOUNT, accountKey, accountLabels, flavourLabels, saleQuantity, salesAccount, isAdjustmentAccount, weekBounds } from "./sales";

const removal = { qty: -1, kind: "removal", note: "Soft freezer order" };

describe("sales quantities", () => {
  it("subtracts the two unticked trays from five Cookies & Cream removals", () => {
    const movements = [
      ...Array.from({ length: 5 }, () => removal),
      { qty: 1, kind: "addition", note: "Soft freezer order (unticked)" },
      { qty: 1, kind: "addition", note: "Soft freezer order (unticked)" },
    ];
    assert.equal(movements.reduce((total, movement) => total + saleQuantity(movement), 0), 3);
  });

  it("subtracts tub freezer unticks but ignores ordinary stock additions", () => {
    assert.equal(saleQuantity({ qty: 4, kind: "addition", note: "Tub freezer order (unticked)" }), -4);
    assert.equal(saleQuantity({ qty: 8, kind: "addition", note: "Manual stock addition" }), 0);
    assert.equal(saleQuantity({ qty: 8, kind: "adjustment", note: "Correct stock" }), 0);
  });
});

describe("sales accounts", () => {
  it("groups named restaurant orders as Restaurant instead of Charlie's Shop", () => {
    assert.equal(
      salesAccount({ qty: -1, kind: "wholesale", note: "Restaurant order — Warkworth Hotel", account: "Warkworth Hotel" }),
      RESTAURANT_ACCOUNT,
    );
  });

  it("keeps ordinary shop removals under Charlie's Shop", () => {
    assert.equal(salesAccount({ ...removal, account: null }), SHOP_ACCOUNT);
  });
});

describe("report lines", () => {
  const sale = (flavour_id: string, flavour_name: string, created_at: string) => ({ flavour_id, flavour_name, created_at });

  it("shows sales recorded as Pineapple under the flavour's current name, Pineapple Sorbetto", () => {
    const labels = flavourLabels(
      [sale("sorbetto", "Pineapple", "2026-11-16"), sale("sorbetto", "Pineapple Sorbetto", "2026-12-15"), sale("lump", "Pineapple Lump", "2026-12-06")],
      [{ id: "sorbetto", name: "Pineapple Sorbetto", active: true }, { id: "lump", name: "Pineapple Lump", active: true }],
    );
    assert.equal(labels.get("sorbetto"), "Pineapple Sorbetto");
    assert.equal(labels.get("lump"), "Pineapple Lump");
  });

  it("keeps a retired flavour under the name on its latest sale", () => {
    const labels = flavourLabels(
      [sale("old", "Amarena Cherry", "2026-11-18"), sale("old", "Amarena", "2026-10-06")],
      [{ id: "old", name: "I", active: false }],
    );
    assert.equal(labels.get("old"), "Amarena Cherry");
  });

  it("treats scrunchy Millers and Scrunchy Millers as one account", () => {
    const labels = accountLabels(["Scrunchy Millers", "scrunchy Millers", "Scrunchy Millers", "Charlie Browns"]);
    assert.equal(labels.size, 2);
    assert.equal(labels.get(accountKey("scrunchy Millers ")), "Scrunchy Millers");
  });
});

describe("sales periods and adjustments", () => {
  it("keeps two weekly orders sent six days apart in separate weeks", () => {
    const now = new Date(2026, 11, 16, 11, 12); // Wed 16 Dec
    const sentLast = new Date(2026, 11, 9, 20, 41); // Wed 9 Dec
    const sentThis = new Date(2026, 11, 15, 20, 15); // Tue 15 Dec
    const thisWeek = weekBounds(now);
    const lastWeek = weekBounds(now, 1);
    assert.equal(thisWeek.from.getDay(), 1);
    assert.ok(sentThis >= thisWeek.from && sentThis <= thisWeek.to);
    assert.ok(sentLast < thisWeek.from);
    assert.ok(sentLast >= lastWeek.from && sentLast <= lastWeek.to);
    assert.ok(sentThis > lastWeek.to);
  });
  it("treats a removal typed as a stock adjustment as a correction", () => {
    assert.equal(isAdjustmentAccount("Stock adj"), true);
    assert.equal(isAdjustmentAccount("stock correction"), true);
    assert.equal(isAdjustmentAccount("Charlie's Shop"), false);
    assert.equal(isAdjustmentAccount("Charlie Browns"), false);
  });
});
