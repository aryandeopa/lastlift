import type { Light } from '../config';

/** Every sound in the game, made with Web Audio. Nothing is downloaded. */
export class Sound {
  private ctx?: AudioContext;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private hum?: GainNode;
  private rooms?: Record<Light, GainNode>;
  private room: Light | null = null;

  constructor(private muted: boolean) {}

  /** Browsers only allow sound after a tap, so this is called from the first one. */
  start() {
    if (this.ctx) return void this.ctx.resume();
    if (!('AudioContext' in window)) return;
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    const limit = ctx.createDynamicsCompressor();
    this.out.connect(limit).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.hum = this.makeHum();
    this.rooms = { day: this.makeDay(), night: this.makeNight() };
    setInterval(() => this.wildlife(), 1300);
    if (this.room) this.ambience(this.room);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.glide(this.out?.gain, muted ? 0 : 1, 0.05);
  }

  sleep() { void this.ctx?.suspend(); }
  wake() { void this.ctx?.resume(); }

  ambience(light: Light | null) {
    this.room = light;
    if (!this.rooms) return;
    this.glide(this.rooms.day.gain, light === 'day' ? 1 : 0, 0.4);
    this.glide(this.rooms.night.gain, light === 'night' ? 1 : 0, 0.4);
  }

  riding(on: boolean) { this.glide(this.hum?.gain, on ? 0.16 : 0, on ? 0.12 : 0.18); }

  /** A rush of air as a floor goes by, and the soft knock of stopping level with the next. */
  passFloor() { this.hiss(260, 0.42, 0.22, 900); }
  land() { this.slide(74, 44, 0.22, 0.28); this.hiss(240, 0.1, 0.12); }

  ding() { this.tone(1318, 0.9, 0.1); this.tone(2637, 0.5, 0.03); }
  chime() { [659, 831, 988].forEach((f, i) => this.tone(f, 0.8, 0.09, i * 0.075)); }
  bonus() { [988, 1319, 1661, 1976].forEach((f, i) => this.tone(f, 0.7, 0.07, 0.25 + i * 0.08)); }
  thud() { this.slide(130, 48, 0.24, 0.5); this.hiss(320, 0.12, 0.25); }
  despair() { this.slide(440, 196, 0.7, 0.12); this.slide(554, 233, 0.8, 0.08); }
  squish() { this.slide(520, 130, 0.22, 0.2); this.hiss(700, 0.12, 0.12); }
  pop() { this.slide(180, 760, 0.13, 0.22); this.tone(988, 0.25, 0.05, 0.1); }
  shake() { this.slide(92, 38, 0.6, 0.45); this.hiss(170, 0.55, 0.5); }
  doors(opening: boolean) { this.hiss(opening ? 900 : 1500, 0.34, 0.07, opening ? 1700 : 700); }
  cheer() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 1.1, 0.08, i * 0.11)); }
  over() { [392, 330, 262].forEach((f, i) => this.tone(f, 0.9, 0.09, i * 0.2)); }
  tap() { this.tone(520, 0.08, 0.06); }

  /** Plays while the doors are shut and the lift light turns warm or cool. */
  lightChange(to: Light) {
    const [from, end] = to === 'night' ? [440, 294] : [294, 440];
    this.slide(from, end, 0.7, 0.05);
    this.slide(from * 1.5, end * 1.5, 0.7, 0.03);
  }

  private glide(param: AudioParam | undefined, to: number, seconds: number) {
    if (this.ctx && param) param.setTargetAtTime(to, this.ctx.currentTime, seconds / 3);
  }

  /** A bell: quick start, long ring. */
  private tone(hz: number, seconds: number, level: number, delay = 0, to: AudioNode | undefined = this.out) {
    if (!this.ctx || !to) return;
    const at = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(to);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  private slide(from: number, end: number, seconds: number, level: number) {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(end, at + seconds * 0.8);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(this.out);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }

  private hiss(hz: number, seconds: number, level: number, endHz = hz) {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.noise;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(hz, at);
    filter.frequency.linearRampToValueAtTime(endHz, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(at, Math.random());
    src.stop(at + seconds + 0.05);
  }

  private silent() {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    g.connect(this.out);
    return g;
  }

  private airTo(gain: GainNode, hz: number, level: number) {
    const src = this.ctx!.createBufferSource(), filter = this.ctx!.createBiquadFilter(), g = this.ctx!.createGain();
    src.buffer = this.noise;
    src.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = hz;
    g.gain.value = level;
    src.connect(filter).connect(g).connect(gain);
    src.start();
  }

  private makeHum() {
    const g = this.silent();
    for (const [hz, level] of [[55, 1], [110.6, 0.45], [165, 0.16]]) {
      const osc = this.ctx!.createOscillator(), part = this.ctx!.createGain();
      osc.frequency.value = hz;
      part.gain.value = level;
      osc.connect(part).connect(g);
      osc.start();
    }
    this.airTo(g, 240, 0.35);
    return g;
  }

  private makeDay() {
    const g = this.silent();
    this.airTo(g, 500, 0.012);
    return g;
  }

  private makeNight() {
    const g = this.silent();
    this.airTo(g, 220, 0.03);
    return g;
  }

  /** Now and then a bird by day, a cricket by night. */
  private wildlife() {
    if (!this.rooms || !this.room || this.ctx!.state !== 'running') return;
    if (this.room === 'night') for (let i = 0; i < 4; i++) this.tone(4300, 0.05, 0.007, i * 0.07, this.rooms.night);
    else if (Math.random() < 0.35) [2500, 2900, 2700].forEach((f, i) => this.tone(f + Math.random() * 200, 0.1, 0.008, i * 0.12, this.rooms!.day));
  }
}
