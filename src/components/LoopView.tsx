import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { totalBeats, type Chord, type Song } from "../lib/song";
import { analyzeChord } from "../lib/theory";
import { degreeColor } from "../lib/colors";
import { engine } from "../lib/audio";
import { barsPerRow, rowSegments, rowSpot, type Layer, type Segment } from "../lib/lanes";
import { useItemDrag } from "@/hooks/useItemDrag";
import { RomanNumeral } from "./RomanNumeral";
import { ChordTile } from "./ChordTile";
import { ChordsIcon } from "./ChordsIcon";
import type { Selection } from "../state";
import { cn } from "@/lib/utils";

export const LAYER_ICON: Record<Layer, typeof ChordsIcon> = { chords: ChordsIcon };

/** Pieces narrower than this (px) have no resize grip: three grip widths, so most of the tile still moves it. */
const GRIP_MIN_TILE = 36;
/** Pieces narrower than this (px), about a fingertip, show the numeral only. */
const LABEL_MIN_TILE = 44;

interface Props {
  song: Song;
  sel: Selection;
  cursor: number;
  playhead: number;
  playing: boolean;
  /** Tapping the loop shows the chord tools. */
  onLayer: (layer: Layer) => void;
  onSelectChord: (id: string) => void;
  onDelete: () => void;
  onSetCursor: (beat: number) => void;
  onSetPlayhead: (beat: number) => void;
  onEdit: (kind: "chord" | "note", id: string, start: number, dur: number) => void;
}

/**
 * The loop as a chord chart: rows of bars, read left to right and top to bottom. Each row has a
 * thin ruler (tap to set where playback starts) over the chords (tap to set where the next chord
 * goes). Long loops scroll up and down; nothing scrolls sideways.
 */
export function LoopView(p: Props) {
  const { song } = p;
  const T = totalBeats(song);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [width, setWidth] = useState(0);
  const rowBeats = barsPerRow(width) * song.beatsPerBar;
  const rowCount = Math.ceil(T / rowBeats);
  // Floor to a hundredth of a pixel so rounding never makes a row a hair wider than the view.
  const BW = width > 0 ? Math.floor((width / rowBeats) * 100) / 100 : 0;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const analyses = useMemo(
    () => new Map(song.chords.map((c) => [c.id, analyzeChord(c, song.key, song.mode)])),
    [song.chords, song.key, song.mode],
  );

  // Playhead: moved directly, not through React, on every frame. It jumps from row to row and
  // keeps its row in view when the loop is taller than the screen allows.
  useEffect(() => {
    const head = headRef.current;
    if (!head) return;
    let lastRow = -1;
    const place = (beat: number) => {
      const { row, x } = rowSpot(beat, rowBeats, T);
      const rowEl = rowRefs.current[row];
      if (!rowEl) return;
      head.style.left = `${x * BW}px`;
      head.style.top = `${rowEl.offsetTop}px`;
      head.style.height = `${rowEl.offsetHeight}px`;
      const view = scrollRef.current;
      if (p.playing && view && row !== lastRow) {
        const bottom = rowEl.offsetTop + rowEl.offsetHeight;
        if (rowEl.offsetTop < view.scrollTop || bottom > view.scrollTop + view.clientHeight) view.scrollTop = rowEl.offsetTop;
      }
      lastRow = row;
    };
    if (!p.playing) {
      place(p.playhead);
      head.hidden = p.playhead === 0;
      return;
    }
    head.hidden = false;
    let raf = 0;
    const frame = () => {
      place(engine.position % T);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [p.playing, p.playhead, BW, T, rowBeats, rowCount]);

  const { handlers, shown, draggingId } = useItemDrag({
    beatWidth: BW || 1,
    rowHeight: rowRefs.current[0]?.offsetHeight || 1,
    rowBeats,
    total: T,
    chords: song.chords,
    notes: [],
    onSelect: (_, id) => { p.onLayer("chords"); p.onSelectChord(id); },
    onPreviewStep: () => {},
    onEdit: (kind, id, start, dur) => p.onEdit(kind, id, start, dur),
  });

  // Each chord's pieces, grouped by row. Pieces are keyed by their index within the chord, so the
  // piece being dragged stays the same element (and keeps the pointer) when it changes row.
  const byRow: { c: Chord; seg: Segment; i: number }[][] = Array.from({ length: rowCount }, () => []);
  for (const c of shown(song.chords, "chord"))
    rowSegments(c.start, c.dur, rowBeats).forEach((seg, i) => byRow[seg.row]?.push({ c, seg, i }));

  const cursor = rowSpot(p.cursor, rowBeats, T);
  const xBeat = (e: MouseEvent) => (e.clientX - e.currentTarget.getBoundingClientRect().left) / BW;
  const vars = { "--bw": `${BW}px`, "--bar": `${BW * song.beatsPerBar}px` } as CSSProperties;

  return (
    <div ref={scrollRef} className="relative max-h-(--loop-max-h) overflow-y-auto overscroll-contain rounded-lg border bg-surface select-none">
      <div className="relative" style={vars}>
        {Array.from({ length: rowCount }, (_, r) => {
          const rowStart = r * rowBeats;
          const beats = Math.min(rowBeats, T - rowStart);
          const firstBar = rowStart / song.beatsPerBar;
          return (
            <div key={r} ref={(el) => { rowRefs.current[r] = el; }} className="border-t first:border-t-0">
              {/* Ruler: tap to set where playback starts */}
              <div
                className="relative h-6 cursor-pointer ruler-ticks"
                style={{ width: beats * BW }}
                aria-label="Set where playback starts"
                onClick={(e) => p.onSetPlayhead(rowStart + Math.max(0, Math.min(beats - 0.5, Math.floor(xBeat(e) * 2) / 2)))}
              >
                {Array.from({ length: beats / song.beatsPerBar }, (_, b) => (
                  <div key={b} className="absolute inset-y-0 border-l border-muted-foreground pl-1 font-mono text-xs leading-6 text-muted-foreground" style={{ left: b * song.beatsPerBar * BW }}>
                    {firstBar + b + 1}
                  </div>
                ))}
              </div>

              {/* Chords: tap empty space to set where the next chord goes */}
              <div
                title="Chords: tap to place the next chord here"
                className="relative h-16 cursor-pointer grid-beats"
                style={{ width: beats * BW }}
                onClick={(e) => { p.onLayer("chords"); p.onSetCursor(rowStart + Math.round(xBeat(e))); }}
              >
                {byRow[r]?.map(({ c, seg, i }) => {
                  const a = analyses.get(c.id)!;
                  const selected = p.sel?.id === c.id;
                  const left = seg.start * BW + (seg.first ? 1 : 0);
                  const w = Math.max(4, seg.dur * BW - (seg.first ? 1 : 0) - (seg.last ? 1 : 0));
                  return (
                    <ChordTile
                      key={`${c.id}:${i}`}
                      color={degreeColor(c.degree)}
                      borrowed={c.borrowed}
                      applied={!!c.applied}
                      className={cn(
                        "group absolute inset-y-1.5 touch-none flex-col justify-between overflow-hidden rounded-md px-1 py-1 sm:px-1.5",
                        !seg.first && "rounded-l-none",
                        !seg.last && "rounded-r-none",
                        selected && "z-3 outline-2 outline-offset-1 outline-foreground",
                        draggingId === c.id && "z-4 cursor-grabbing opacity-85",
                      )}
                      style={{ left, width: w }}
                      title={a.name}
                      data-selected={selected || undefined}
                      {...handlers("chord", c)}
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={p.onDelete}
                    >
                      <RomanNumeral a={a} className={cn("text-lg", !seg.first && "opacity-60")} />
                      {seg.first && w >= LABEL_MIN_TILE && <span className="truncate font-mono text-xs font-semibold opacity-85">{a.name}</span>}
                      {/* Narrow pieces get no grip, so a drag always moves them. */}
                      {seg.last && w >= GRIP_MIN_TILE && <span data-grip aria-hidden className="absolute inset-y-0 right-0 w-2 cursor-ew-resize pointer-coarse:w-3" />}
                    </ChordTile>
                  );
                })}
                {cursor.row === r && (
                  <div className="pointer-events-none absolute inset-y-0.5 -ml-px w-0.75 animate-blink rounded-full bg-cursor motion-reduce:animate-none" style={{ left: cursor.x * BW }} />
                )}
              </div>
            </div>
          );
        })}

        <div ref={headRef} className="playhead playhead-cap" />
      </div>
    </div>
  );
}
