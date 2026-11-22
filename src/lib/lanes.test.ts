import { describe, expect, it } from "vitest";
import { barsPerRow, rowSegments, rowSpot } from "./lanes";

describe("laying the loop out in rows", () => {
  it("fits 2 bars per row on a phone, 4 on a tablet, 8 on a wide screen", () => {
    expect([barsPerRow(343), barsPerRow(700), barsPerRow(1200)]).toEqual([2, 4, 8]);
  });
  it("keeps a chord that fits in a row in one piece", () => {
    expect(rowSegments(2, 4, 8)).toEqual([{ row: 0, start: 2, dur: 4, first: true, last: true }]);
  });
  it("splits a chord that crosses a row break", () => {
    expect(rowSegments(6, 8, 8)).toEqual([
      { row: 0, start: 6, dur: 2, first: true, last: false },
      { row: 1, start: 0, dur: 6, first: false, last: true },
    ]);
    expect(rowSegments(8, 8, 8)).toEqual([{ row: 1, start: 0, dur: 8, first: true, last: true }]);
  });
  it("puts a beat on a row break at the start of the next row, but keeps the loop's end on the last row", () => {
    expect(rowSpot(8, 8, 32)).toEqual({ row: 1, x: 0 });
    expect(rowSpot(9.5, 8, 32)).toEqual({ row: 1, x: 1.5 });
    expect(rowSpot(32, 8, 32)).toEqual({ row: 3, x: 8 });
    expect(rowSpot(20, 8, 20)).toEqual({ row: 2, x: 4 });
  });
});
