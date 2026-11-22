import { STYLE_LABEL, type PlayStyle } from "../lib/arrange";
import type { Song } from "../lib/song";
import { OptionGroup } from "./OptionGroup";
import { LevelSlider } from "./Panel";

interface Props {
  song: Song;
  onUpdate: (patch: Partial<Song>, record?: boolean) => void;
}

const STYLE_OPTS = (Object.keys(STYLE_LABEL) as PlayStyle[]).map((s) => [s, STYLE_LABEL[s]] as const);

/** How the chords are played, and their level. Shown under the chord palette. */
export const ChordSound = (p: Props) => (
  <div className="flex flex-col gap-3 border-t pt-3">
    <OptionGroup label="Chords play" options={STYLE_OPTS} value={p.song.style} onChange={(style) => p.onUpdate({ style }, false)} />
    <LevelSlider label="Chords" value={p.song.mix.chords} onChange={(v) => p.onUpdate({ mix: { ...p.song.mix, chords: v } }, false)} />
  </div>
);
