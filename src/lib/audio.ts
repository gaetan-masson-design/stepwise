import * as Tone from "tone";
import { chordMidi, midiToFreq, type ChordSpec, type Mode } from "./theory";
import { totalBeats, type Arrangement } from "./song";
import { arrangeChords, DEFAULT_MIX, type Mix } from "./arrange";

type PartEvent =
  | { kind: "pad"; time: string; notes: number[]; durTicks: number }
  | { kind: "click"; time: string; accent: boolean };

/** Base pad level in dB; the level slider scales it. */
const PAD_LEVEL = -11;
/**
 * The pads sound an octave above the exported MIDI (which sits around C3), so phone speakers,
 * which drop out below about 200 Hz, can carry them.
 */
const PAD_OCTAVE_UP = 12;
const padFreqs = (notes: number[]) => notes.map((n) => midiToFreq(n + PAD_OCTAVE_UP));
/**
 * Each chord lets go this long (seconds, at most a quarter of the chord) before the next one, so
 * a chord followed by the same chord is heard as struck again rather than one long chord.
 */
const PAD_GAP = 0.08;
const toDb = (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));

/**
 * Wraps Tone.js: the pad synth and a click, plus the Transport, which keeps musical time.
 * The song is turned into a Tone.Part; editing during playback reloads the part
 * without stopping the Transport.
 */
class Engine {
  private ready = false;
  private pad!: Tone.PolySynth;
  private click!: Tone.Synth;
  private part: Tone.Part<PartEvent> | null = null;
  private endEvent: number | null = null;
  private mix: Mix = DEFAULT_MIX;
  private lastPreview = 0;

  /** Space previews slightly apart so fast taps never start two at the same instant. */
  private previewTime() {
    this.lastPreview = Math.max(Tone.now(), this.lastPreview + 0.01);
    return this.lastPreview;
  }
  onEnd: (() => void) | null = null;

  private get transport() {
    return Tone.getTransport();
  }
  private get ppq() {
    return this.transport.PPQ;
  }

  /** Must run after a user gesture (browsers block audio until then). */
  async init() {
    await Tone.start();
    if (this.ready) return;
    const out = new Tone.Compressor(-18, 3).toDestination();
    const padFilter = new Tone.Filter(3200, "lowpass").connect(out);
    // A soft swell and a slow fade, so held chords sound like pads rather than stabs.
    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fatsawtooth", count: 3, spread: 20 },
      envelope: { attack: 0.02, decay: 0.3, sustain: 0.8, release: 0.35 },
      volume: PAD_LEVEL,
    }).connect(padFilter);
    this.click = new Tone.Synth({
      oscillator: { type: "sine" },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
      volume: -8,
    }).connect(out);
    this.ready = true;
    this.setMix(this.mix);
  }

  /**
   * Unlocks audio from inside a tap or key press (iOS and most browsers keep it silent until
   * then). Resolves true once sound can play.
   */
  async unlock() {
    try {
      await this.init();
    } catch {
      return false;
    }
    return Tone.getContext().state === "running";
  }

  /** iOS suspends audio when the app goes to the background; wake it when it's back. */
  resume() {
    if (this.ready && Tone.getContext().state !== "running") void Tone.getContext().resume();
  }

  /** Sets track levels (0..1). Can be called before audio starts. */
  setMix(mix: Mix) {
    this.mix = mix;
    if (!this.ready) return;
    this.pad.volume.value = PAD_LEVEL + toDb(mix.chords);
  }

  private ticks(beats: number) {
    return Math.round(beats * this.ppq);
  }

  /** Rebuilds the scheduled events from the song. Safe to call while playing. */
  load(song: Arrangement) {
    if (!this.ready) return;
    const t = this.transport;
    t.bpm.value = song.bpm;
    t.timeSignature = song.beatsPerBar;
    const end = this.ticks(totalBeats(song));

    const events: PartEvent[] = [];
    for (const h of arrangeChords(song))
      events.push({ kind: "pad", time: `${this.ticks(h.start)}i`, notes: h.notes, durTicks: this.ticks(h.dur) });
    if (song.metronome) {
      for (let b = 0; b < totalBeats(song); b++)
        events.push({ kind: "click", time: `${this.ticks(b)}i`, accent: b % song.beatsPerBar === 0 });
    }

    this.part?.dispose();
    this.part = new Tone.Part<PartEvent>((time, ev) => this.trigger(ev, time), events).start(0);

    t.loop = song.loop;
    t.loopStart = 0;
    t.loopEnd = `${end}i`;

    if (this.endEvent !== null) t.clear(this.endEvent);
    this.endEvent = song.loop
      ? null
      : t.scheduleOnce((time) => Tone.getDraw().schedule(() => this.onEnd?.(), time), `${end}i`);
  }

  private trigger(ev: PartEvent, time: number) {
    const secs = (ticks: number) => Tone.Ticks(ticks).toSeconds();
    if (ev.kind === "pad") {
      const dur = secs(ev.durTicks);
      this.pad.triggerAttackRelease(padFreqs(ev.notes), dur - Math.min(PAD_GAP, dur / 4), time);
    } else if (ev.kind === "click") {
      this.click.triggerAttackRelease(ev.accent ? 1760 : 1100, 0.04, time);
    }
  }

  async play(song: Arrangement, fromBeat: number) {
    await this.init();
    this.load(song);
    const start = fromBeat >= totalBeats(song) ? 0 : fromBeat;
    this.transport.start("+0.05", `${this.ticks(start)}i`);
  }

  stop() {
    if (!this.ready) return;
    this.transport.stop();
    this.pad.releaseAll();
  }

  /** Stops playback and frees everything this engine scheduled or created. */
  dispose() {
    if (!this.ready) return;
    this.transport.stop();
    if (this.endEvent !== null) this.transport.clear(this.endEvent);
    this.part?.dispose();
    this.pad.dispose();
    this.click.dispose();
    this.part = null;
    this.ready = false;
  }

  get playing() {
    return this.ready && this.transport.state === "started";
  }

  /** Current position in beats. */
  get position() {
    return this.ready ? this.transport.ticks / this.ppq : 0;
  }

  async previewChord(c: ChordSpec, key: number, mode: Mode) {
    await this.init();
    this.pad.triggerAttackRelease(padFreqs(chordMidi(c, key, mode).notes), 0.9, this.previewTime());
  }
}

export const engine = new Engine();

// In development, editing this file loads a fresh engine. Silence the old one, or its loop keeps
// playing on the shared Transport alongside the new one.
import.meta.hot?.dispose(() => engine.dispose());
