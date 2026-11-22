/** The loop's lanes. Only the chords for now; other layers may come back later. */
export type Layer = "chords";
export const LAYER_LABEL: Record<Layer, string> = { chords: "Chords" };

/**
 * How many bars fit on one row of the loop, read like a chord chart: 2 on a phone, 4 on a
 * tablet, 8 on a wide screen. Each bar stays wide enough to tap a one-beat chord.
 */
export const barsPerRow = (width: number) => (width < 480 ? 2 : width < 960 ? 4 : 8);

/** One row's piece of an item that may wrap across rows. Times are in beats. */
export interface Segment {
  row: number;
  /** Start within the row. */
  start: number;
  dur: number;
  /** The item starts in this piece (round its left side, show its label). */
  first: boolean;
  /** The item ends in this piece (round its right side, put the resize grip here). */
  last: boolean;
}

/** Splits [start, start + dur) into one piece per row it crosses. */
export function rowSegments(start: number, dur: number, rowBeats: number): Segment[] {
  const end = start + dur;
  const out: Segment[] = [];
  for (let row = Math.floor(start / rowBeats); row * rowBeats < end; row++) {
    const a = Math.max(start, row * rowBeats);
    const b = Math.min(end, (row + 1) * rowBeats);
    out.push({ row, start: a - row * rowBeats, dur: b - a, first: a === start, last: b === end });
  }
  return out;
}

/**
 * Where a point in time sits on the rows. A beat on a row break belongs to the start of the next
 * row, except the very end of the loop, which stays at the end of the last row.
 */
export function rowSpot(beat: number, rowBeats: number, total: number) {
  const row = beat >= total ? Math.max(0, Math.ceil(total / rowBeats) - 1) : Math.floor(beat / rowBeats);
  return { row, x: beat - row * rowBeats };
}
