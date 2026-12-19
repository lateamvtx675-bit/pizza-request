export type SoundName =
  | "click"
  | "cart"
  | "error"
  | "promo"
  | "rotation"
  | "win"
  | "lose"
  | "countdown"
  | "start"
  | "tick"
  | "ad"
  | "boost"
  | "signal"
  | "virus";

/** Original procedural soundtrack: a quiet 78 BPM electric-piano loop. No audio files or third-party songs. */
class GameAudio {
  private context: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private scheduler: number | undefined;
  private nextBeat = 0;
  private step = 0;
  musicMuted = localStorage.getItem("pizza-music-muted") === "true";
  effectsMuted = localStorage.getItem("pizza-muted") === "true";
  async unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.musicBus = this.context.createGain();
        this.effectsBus = this.context.createGain();
        const filter = this.context.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 2400;
        this.musicBus.connect(filter);
        filter.connect(this.context.destination);
        this.effectsBus.connect(this.context.destination);
        this.musicBus.gain.value = this.musicMuted ? 0 : 0.28;
        this.effectsBus.gain.value = this.effectsMuted ? 0 : 0.5;
      }
      if (this.context.state === "suspended") await this.context.resume();
      this.syncMusic();
    } catch {
      /* Audio remains optional when the browser blocks it. */
    }
  }
  setMusicMuted(value: boolean) {
    this.musicMuted = value;
    localStorage.setItem("pizza-music-muted", String(value));
    this.syncMusic();
  }
  setEffectsMuted(value: boolean) {
    this.effectsMuted = value;
    localStorage.setItem("pizza-muted", String(value));
    if (this.context && this.effectsBus)
      this.effectsBus.gain.setTargetAtTime(
        value ? 0 : 0.5,
        this.context.currentTime,
        0.025,
      );
  }
  visibility() {
    this.syncMusic();
  }
  private syncMusic() {
    const ctx = this.context;
    if (!ctx || !this.musicBus) return;
    const playing = !this.musicMuted && !document.hidden;
    this.musicBus.gain.setTargetAtTime(
      playing ? 0.28 : 0,
      ctx.currentTime,
      0.08,
    );
    if (!playing) {
      if (this.scheduler !== undefined) clearInterval(this.scheduler);
      this.scheduler = undefined;
      return;
    }
    if (this.scheduler !== undefined || ctx.state !== "running") return;
    this.nextBeat = ctx.currentTime + 0.08;
    this.scheduler = window.setInterval(() => {
      if (!this.context) return;
      while (this.nextBeat < ctx.currentTime + 0.16) {
        this.beat(this.nextBeat, this.step++);
        this.nextBeat += 60 / 78 / 2;
      }
    }, 70);
  }
  private tone(
    freq: number,
    time: number,
    length: number,
    volume: number,
    bus: GainNode,
    type: OscillatorType = "sine",
    end?: number,
  ) {
    const ctx = this.context!;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (end)
      osc.frequency.exponentialRampToValueAtTime(end, time + length * 0.8);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + length + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
  private noise(
    time: number,
    length: number,
    volume: number,
    frequency: number,
  ) {
    const ctx = this.context!,
      buffer = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * length),
        ctx.sampleRate,
      ),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = frequency;
    gain.gain.value = volume;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus!);
    source.start(time);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
  private beat(time: number, step: number) {
    const chords = [
      [220, 261.63, 329.63, 392],
      [146.83, 220, 261.63, 329.63],
      [196, 246.94, 293.66, 369.99],
      [130.81, 196, 246.94, 329.63],
    ];
    const chord = chords[Math.floor(step / 16) % 4],
      beat = step % 16,
      bus = this.musicBus!;
    if (beat === 0 || beat === 8)
      chord.forEach((f, i) =>
        this.tone(
          f,
          time + i * 0.018,
          2.1,
          beat === 0 ? 0.025 : 0.014,
          bus,
          "sine",
        ),
      );
    if ([0, 6, 8, 14].includes(beat))
      this.tone(chord[0] / 2, time, 0.65, 0.045, bus, "triangle");
    if ([3, 10, 14].includes(beat))
      this.tone(
        chord[(Math.floor(step / 4) + 1) % 4] * 2,
        time + 0.025,
        0.55,
        0.018,
        bus,
        "sine",
      );
    if (beat === 0 || beat === 8)
      this.tone(88, time, 0.14, 0.065, bus, "sine", 42);
    if (beat === 4 || beat === 12) this.noise(time, 0.11, 0.015, 1500);
    if (beat % 2 === 1) this.noise(time + 0.025, 0.04, 0.011, 6500);
  }
  sfx(name: SoundName) {
    const ctx = this.context,
      bus = this.effectsBus;
    if (
      !ctx ||
      !bus ||
      ctx.state !== "running" ||
      this.effectsMuted ||
      document.hidden
    )
      return;
    const t = ctx.currentTime;
    const notes = (freqs: number[], length = 0.13, volume = 0.07) =>
      freqs.forEach((f, i) => this.tone(f, t + i * 0.09, length, volume, bus));
    if (name === "win")
      return notes([523.25, 659.25, 783.99, 1046.5], 0.3, 0.07);
    if (name === "lose") return notes([392, 329.63, 261.63, 196], 0.25, 0.065);
    if (name === "boost") return notes([440, 554.37, 659.25, 880], 0.18, 0.06);
    if (name === "signal") return notes([660, 780], 0.07, 0.035);
    if (name === "virus") return notes([330, 155, 415, 180], 0.12, 0.045);
    if (name === "error") {
      this.tone(160, t, 0.25, 0.085, bus, "triangle", 80);
      return;
    }
    if (name === "rotation") {
      notes([330, 440, 660, 880], 0.14, 0.055);
      return;
    }
    if (name === "promo" || name === "ad") {
      notes(name === "promo" ? [660, 880, 660] : [700, 520], 0.12, 0.06);
      return;
    }
    if (name === "countdown" || name === "start") {
      notes([name === "start" ? 880 : 440], 0.15, 0.065);
      return;
    }
    if (name === "tick") {
      this.tone(1100, t, 0.045, 0.025, bus);
      return;
    }
    this.tone(
      name === "cart" ? 520 : 700,
      t,
      0.09,
      0.045,
      bus,
      "sine",
      name === "cart" ? 760 : 480,
    );
  }
}
export const gameAudio = new GameAudio();
