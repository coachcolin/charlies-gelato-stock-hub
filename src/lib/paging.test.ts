import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages } from "./paging";

describe("fetchAllPages", () => {
  it("keeps reading past the first page so later rows are not dropped", async () => {
    const rows = Array.from({ length: 1048 }, (_, i) => i);
    const result = await fetchAllPages(async (from, to) => rows.slice(from, to + 1), 500);
    assert.equal(result.length, 1048);
    assert.equal(result.at(-1), 1047);
  });

  it("continues from the number of rows received and stops on a short page", async () => {
    const rows = Array.from({ length: 25 }, (_, i) => i);
    const calls: number[] = [];
    const result = await fetchAllPages(async (from, to) => {
      calls.push(from);
      return rows.slice(from, to + 1);
    }, 10);
    assert.deepEqual(result, rows);
    assert.deepEqual(calls, [0, 10, 20]);
  });
});
