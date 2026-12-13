import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planDays, popularIds, type Flavour, type Movement, type PlanItem } from "./gelato";

const item = (id: string, group: PlanItem["group"], trays = 4): PlanItem => ({
  flavour_id: id, trays, tubs: 0, group,
});

const flavour = (id: string): Flavour => ({
  id, name: id, active: true, priority: false, category: "gelato", image_url: null,
  stock_qty: 0, tub_qty: 0, desired_peak: 0, desired_mid: 0, desired_low: 0,
  contains_gluten: false, contains_nuts: false,
});

const movement = (flavourId: string, kind: Movement["kind"], note: string): Movement => ({
  id: `${flavourId}-${kind}-${note}`, flavour_id: flavourId, flavour_name: flavourId,
  qty: kind === "addition" ? 1 : -1, kind, note, session_id: null, order_id: null,
  unit: "tray", created_at: new Date().toISOString(),
});

describe("popular flavours", () => {
  it("does not let two unticks inflate five removals above four genuine sales", () => {
    const movements = [
      ...Array.from({ length: 5 }, () => movement("cookies", "removal", "Soft freezer order")),
      ...Array.from({ length: 2 }, () => movement("cookies", "addition", "Soft freezer order (unticked)")),
      ...Array.from({ length: 4 }, () => movement("other", "removal", "Soft freezer order")),
    ];
    assert.deepEqual(popularIds([flavour("cookies"), flavour("other")], movements, 1), ["other"]);
  });
});

describe("planDays", () => {
  it("puts sorbetti, gluten and nuts on three different days", () => {
    const plan = planDays([item("s", "sorbetto"), item("g", "gluten"), item("n", "nuts")], 3, 2);
    assert.equal(plan["s"], 2);
    assert.equal(new Set([plan["s"], plan["g"], plan["n"]]).size, 3);
  });
  it("keeps nuts and gluten off the sorbetto day", () => {
    const plan = planDays([item("s", "sorbetto"), item("g", "gluten"), item("n", "nuts")], 4, 1);
    assert.notEqual(plan["g"], 1);
    assert.notEqual(plan["n"], 1);
    assert.notEqual(plan["g"], plan["n"]);
  });
  it("puts plain gelato on the least-full day", () => {
    const plan = planDays([item("s", "sorbetto", 40), item("p", "plain", 8)], 2, 1);
    assert.equal(plan["p"], 2);
  });
});
