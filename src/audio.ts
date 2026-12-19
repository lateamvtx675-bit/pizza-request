import backgroundMusicUrl from "./doodle-groove.mp3";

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

/** User-provided Suno soundtrack; short game effects remain procedural and independently muted. */
class GameAudio {
  private context: AudioContext | null = null;
  private music: HTMLAudioElement | null = null;
  private effectsBus: GainNode | null = null;
  private unlocked = false;
  musicMuted = localStorage.getItem("pizza-music-muted") === "true";
  effectsMuted = localStorage.getItem("pizza-muted") === "true";
  async unlock() {
    this.unlocked = true;
    if (!this.music) {
      this.music = new Audio(backgroundMusicUrl);
      this.music.loop = true;
      this.music.volume = 0.18;
      this.music.preload = "none";
    }
    this.syncMusic();
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.effectsBus = this.context.createGain();
        this.effectsBus.connect(this.context.destination);
        this.effectsBus.gain.value = this.effectsMuted ? 0 : 0.5;
      }
      if (this.context.state === "suspended") await this.context.resume();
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
    const music = this.music;
    if (!music || !this.unlocked) return;
    if (this.musicMuted || document.hidden) {
      music.pause();
      return;
    }
    if (music.paused)
      void music.play().catch(() => {
        // A later click retries if the browser blocks autoplay or a request fails.
      });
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
