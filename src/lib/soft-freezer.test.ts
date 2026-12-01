import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unitsForKind } from "./soft-freezer";

describe("freezer order types", () => {
  it("lets the soft freezer order take trays and tubs", () => {
    assert.deepEqual(unitsForKind("soft"), ["tray", "tub"]);
  });
  it("keeps the tub freezer order to tubs only", () => {
    assert.deepEqual(unitsForKind("tub"), ["tub"]);
  });
});
