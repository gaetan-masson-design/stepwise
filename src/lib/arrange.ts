import { chordMidi } from "./theory";
import type { Arrangement } from "./song";

export type PlayStyle = "block" | "pulse";

export const STYLE_LABEL: Record<PlayStyle, string> = {
  block: "Block",
  pulse: "Pulse",
};

export interface Mix {
  chords: number; // 0..1
  bass: number;
  melody: number;
}

export const DEFAULT_MIX: Mix = { chords: 0.8, bass: 0.8, melody: 0.8 };

/** A sounding event, in beats. */
export interface Hit {
  start: number;
  dur: number;
  notes: number[];
}

/** Subdivision for pulse, in beats (eighth notes). */
const SUB = 0.5;

/**
 * Turns the chord track into what the pads actually play, so playback and MIDI export agree.
 * Block holds each chord; pulse repeats it on every eighth.
 */
export function arrangeChords(song: Arrangement): Hit[] {
  const pad: Hit[] = [];
  for (const c of song.chords) {
    const { notes } = chordMidi(c, song.key, song.mode);
    if (song.style !== "pulse") {
      pad.push({ start: c.start, dur: c.dur, notes });
      continue;
    }
    const n = Math.max(1, Math.round(c.dur / SUB));
    for (let i = 0; i < n; i++) {
      const start = c.start + i * SUB;
      const dur = Math.min(SUB, c.start + c.dur - start);
      if (dur <= 0) break;
      pad.push({ start, dur: dur * 0.8, notes });
    }
  }
  return pad;
}
