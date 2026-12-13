import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RESTAURANT_ACCOUNT, SHOP_ACCOUNT, saleQuantity, salesAccount } from "./sales";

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
