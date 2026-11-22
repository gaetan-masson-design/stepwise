import { describe, expect, it } from "vitest";
import { arrangeChords, type PlayStyle } from "./arrange";
import { blankSong } from "./song";

const song = (style: PlayStyle) =>
  blankSong({ style, chords: [{ id: "a", start: 0, dur: 2, degree: 1, type: "triad", inv: 0, borrowed: false, applied: 0 }] });

describe("arrangeChords", () => {
  it("holds block chords for their full length", () => {
    expect(arrangeChords(song("block"))).toEqual([{ start: 0, dur: 2, notes: [48, 52, 55] }]);
  });
  it("repeats pulse chords every eighth", () => {
    expect(arrangeChords(song("pulse")).map((h) => h.start)).toEqual([0, 0.5, 1, 1.5]);
  });
});
