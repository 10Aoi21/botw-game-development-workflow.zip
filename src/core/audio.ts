/** 効果音・環境音・BGM（すべてWebAudioで合成。音源ファイル不使用） */

type Wave = OscillatorType;

class AudioSys {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private bgmBus!: GainNode;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  muted = false;
  volume = 0.8;
  private started = false;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 1;
    this.sfxBus.connect(this.master);
    this.bgmBus = ctx.createGain();
    this.bgmBus.gain.value = 0.32;
    this.bgmBus.connect(this.master);
    this.startAmbient();
    this.startBgm();
    this.started = true;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.volume;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.master && !this.muted) this.master.gain.value = v;
  }

  private tone(freq: number, dur: number, type: Wave = "sine", vol = 0.15, slideTo?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, vol = 0.2, freq = 1200, type: BiquadFilterType = "bandpass", delay = 0, q = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t0);
  }

  play(name: string) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case "swing":
        this.noise(0.16, 0.1, 2400, "bandpass", 0, 1.4);
        break;
      case "hit":
        this.tone(160, 0.12, "square", 0.16, 70);
        this.noise(0.1, 0.14, 900);
        break;
      case "hurt":
        this.tone(300, 0.22, "sawtooth", 0.16, 120);
        break;
      case "block":
        this.tone(880, 0.09, "square", 0.14, 440);
        this.noise(0.08, 0.12, 3600, "bandpass");
        break;
      case "parry":
        this.tone(1320, 0.14, "triangle", 0.2, 660);
        this.tone(1760, 0.2, "sine", 0.14, 880, 0.03);
        break;
      case "jump":
        this.tone(330, 0.14, "sine", 0.12, 520);
        break;
      case "land":
        this.noise(0.12, 0.16, 300, "lowpass");
        break;
      case "splash":
        this.noise(0.3, 0.2, 1400, "bandpass");
        this.tone(500, 0.2, "sine", 0.08, 200);
        break;
      case "glide":
        this.noise(0.5, 0.1, 700, "bandpass");
        break;
      case "climb":
        this.noise(0.08, 0.07, 2000, "bandpass");
        break;
      case "pickup":
        this.tone(660, 0.09, "sine", 0.14);
        this.tone(990, 0.12, "sine", 0.14, undefined, 0.07);
        break;
      case "heart":
        this.tone(523, 0.12, "triangle", 0.16);
        this.tone(659, 0.12, "triangle", 0.16, undefined, 0.1);
        this.tone(784, 0.2, "triangle", 0.16, undefined, 0.2);
        break;
      case "break":
        this.noise(0.25, 0.22, 2600, "highpass");
        this.tone(220, 0.2, "square", 0.1, 60);
        break;
      case "bomb":
        this.noise(0.5, 0.3, 220, "lowpass");
        this.tone(90, 0.4, "sine", 0.24, 40);
        break;
      case "freeze":
        this.tone(1400, 0.25, "sine", 0.14, 2200);
        this.noise(0.2, 0.1, 5200, "highpass");
        break;
      case "fire":
        this.noise(0.3, 0.1, 900, "bandpass");
        break;
      case "bow":
        this.noise(0.12, 0.12, 1800, "bandpass");
        this.tone(700, 0.1, "triangle", 0.08, 300);
        break;
      case "arrowHit":
        this.tone(200, 0.1, "square", 0.12, 90);
        break;
      case "activate":
        this.tone(392, 0.16, "triangle", 0.16);
        this.tone(523, 0.16, "triangle", 0.16, undefined, 0.12);
        this.tone(659, 0.16, "triangle", 0.16, undefined, 0.24);
        this.tone(784, 0.34, "triangle", 0.18, undefined, 0.36);
        break;
      case "shrine":
        this.tone(523, 0.2, "sine", 0.14);
        this.tone(784, 0.3, "sine", 0.14, undefined, 0.15);
        this.tone(1046, 0.4, "sine", 0.12, undefined, 0.3);
        break;
      case "chest":
        this.tone(440, 0.1, "triangle", 0.15);
        this.tone(554, 0.1, "triangle", 0.15, undefined, 0.09);
        this.tone(659, 0.22, "triangle", 0.16, undefined, 0.18);
        break;
      case "toast":
        this.tone(740, 0.07, "sine", 0.1);
        break;
      case "select":
        this.tone(880, 0.06, "sine", 0.1);
        break;
      case "warp":
        this.tone(440, 0.5, "sine", 0.16, 1400);
        this.noise(0.4, 0.1, 3000, "highpass");
        break;
      case "enemyAlert":
        this.tone(700, 0.1, "square", 0.1, 980);
        break;
      case "die":
        this.tone(220, 0.5, "sawtooth", 0.16, 55);
        break;
      case "magnet":
        this.tone(180, 0.3, "sawtooth", 0.1, 420);
        break;
      default:
        break;
    }
  }

  /** 風・雨の環境ノイズ（volumeはループから更新） */
  private startAmbient() {
    const ctx = this.ctx;
    if (!ctx) return;
    const mkLoop = (freq: number, q: number, vol: number) => {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      src.start();
      return g;
    };
    this.windGain = mkLoop(420, 0.6, 0.05);
    this.rainGain = mkLoop(2600, 0.4, 0);
  }

  /** BGMのタイマーだけ止める（アンビエントは残す） */
  stopBgm() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  updateAmbient(wind: number, rain: number) {
    if (this.windGain) this.windGain.gain.value = 0.02 + wind * 0.09;
    if (this.rainGain) this.rainGain.gain.value = rain * 0.11;
  }

  /** ゆっくりとしたピアノ風の生成BGM（ペンタトニックの散らばり） */
  private startBgm() {
    const ctx = this.ctx;
    if (!ctx) return;
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
    let step = 0;
    const playNote = () => {
      if (!this.ctx || this.muted) return;
      // ランダムウォークで静かにメロディを紡ぐ
      step += Math.floor(Math.random() * 3) - 1;
      step = Math.max(0, Math.min(scale.length - 1, step));
      const f = scale[step] * (Math.random() < 0.18 ? 0.5 : 1);
      const t0 = this.ctx!.currentTime;
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      const fl = this.ctx!.createBiquadFilter();
      fl.type = "lowpass";
      fl.frequency.value = 2200;
      o.type = "triangle";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.7);
      o.connect(fl);
      fl.connect(g);
      g.connect(this.bgmBus);
      o.start(t0);
      o.stop(t0 + 1.8);
      // 低い音の土台を時々
      if (Math.random() < 0.3) {
        const o2 = this.ctx!.createOscillator();
        const g2 = this.ctx!.createGain();
        o2.type = "sine";
        o2.frequency.value = f / 4;
        g2.gain.setValueAtTime(0.0001, t0);
        g2.gain.exponentialRampToValueAtTime(0.07, t0 + 0.05);
        g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);
        o2.connect(g2);
        g2.connect(this.bgmBus);
        o2.start(t0);
        o2.stop(t0 + 2.5);
      }
    };
    playNote();
    this.bgmTimer = window.setInterval(() => {
      if (Math.random() < 0.75) playNote();
    }, 1400);
  }

  dispose() {
    if (this.bgmTimer !== null) window.clearInterval(this.bgmTimer);
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.started = false;
  }

  get running() {
    return this.started;
  }
}

export const audio = new AudioSys();
