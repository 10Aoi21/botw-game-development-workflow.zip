// WebAudio による簡易サウンド（外部ファイル不要）
type Wave = OscillatorType;

class AudioSys {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  noiseBuf: AudioBuffer | null = null;
  windGain: GainNode | null = null;
  rainGain: GainNode | null = null;
  muted = false;
  volume = 1;
  pianoTimer = 3;
  pianoStep = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7 * this.volume;
    this.master.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // 風
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass';
    wf.frequency.value = 500;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(wf).connect(this.windGain).connect(this.master);
    wind.start();

    // 雨
    const rain = ctx.createBufferSource();
    rain.buffer = this.noiseBuf;
    rain.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'highpass';
    rf.frequency.value = 2200;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rain.connect(rf).connect(this.rainGain).connect(this.master);
    rain.start();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7 * this.volume, this.ctx.currentTime, 0.05);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7 * this.volume, this.ctx.currentTime, 0.05);
  }

  tone(freq: number, dur: number, type: Wave = 'sine', vol = 0.15, slideTo?: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  noise(dur: number, vol = 0.2, freq = 1200, type: BiquadFilterType = 'bandpass', delay = 0, q = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t0, Math.random());
    s.stop(t0 + dur + 0.05);
  }

  play(name: string) {
    if (!this.ctx) return;
    switch (name) {
      case 'swing':
        this.noise(0.18, 0.22, 1800, 'bandpass', 0, 0.8);
        break;
      case 'hit':
        this.tone(160, 0.12, 'square', 0.18, 60);
        this.noise(0.1, 0.25, 3000, 'highpass');
        break;
      case 'block':
        this.tone(1200, 0.12, 'square', 0.1, 700);
        this.tone(2400, 0.08, 'triangle', 0.08);
        break;
      case 'hurt':
        this.tone(320, 0.25, 'sawtooth', 0.15, 90);
        break;
      case 'jump':
        this.tone(260, 0.12, 'sine', 0.08, 420);
        break;
      case 'whistle':
        this.tone(2100, 0.16, 'sine', 0.10, 2500);
        this.noise(0.22, 0.05, 2600, 'bandpass', 0, 2);
        break;
      case 'neigh':
        this.tone(420, 0.28, 'sawtooth', 0.10, 720);
        this.tone(650, 0.3, 'sawtooth', 0.06, 380, 0.12);
        break;
      case 'boom':
        this.noise(0.7, 0.6, 160, 'lowpass', 0, 0.4);
        this.tone(90, 0.7, 'sine', 0.5, 30);
        this.noise(0.25, 0.3, 900, 'bandpass', 0, 0.5);
        break;
      case 'freeze':
        this.tone(880, 0.3, 'triangle', 0.12, 1760);
        this.noise(0.4, 0.12, 4000, 'highpass');
        break;
      case 'buy':
        this.tone(1320, 0.09, 'triangle', 0.14);
        this.tone(1760, 0.14, 'triangle', 0.12, undefined, 0.07);
        break;
      case 'land':
        this.noise(0.12, 0.15, 300, 'lowpass');
        break;
      case 'glide':
        this.noise(0.35, 0.12, 900, 'bandpass', 0, 0.6);
        this.tone(500, 0.2, 'triangle', 0.05, 800);
        break;
      case 'pickup':
        this.tone(880, 0.1, 'triangle', 0.12);
        this.tone(1320, 0.18, 'triangle', 0.12, undefined, 0.08);
        break;
      case 'eat':
        this.tone(300, 0.07, 'square', 0.08);
        this.tone(340, 0.07, 'square', 0.08, undefined, 0.1);
        this.tone(660, 0.2, 'triangle', 0.1, 990, 0.2);
        break;
      case 'seed':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.12, undefined, i * 0.08));
        break;
      case 'rupee':
        this.tone(1568, 0.08, 'square', 0.05);
        this.tone(2093, 0.14, 'square', 0.05, undefined, 0.06);
        break;
      case 'orb':
      case 'tower':
        [523, 659, 784, 1047, 1319].forEach((f, i) => {
          this.tone(f, 0.7, 'triangle', 0.12, undefined, i * 0.12);
          this.tone(f / 2, 0.7, 'sine', 0.08, undefined, i * 0.12);
        });
        break;
      case 'talk':
        this.tone(440 + Math.random() * 120, 0.05, 'square', 0.04);
        break;
      case 'enemyDie':
        this.tone(400, 0.35, 'sawtooth', 0.12, 80);
        this.noise(0.3, 0.2, 800, 'lowpass');
        break;
      case 'alert':
        this.tone(660, 0.1, 'square', 0.07);
        this.tone(880, 0.14, 'square', 0.07, undefined, 0.09);
        break;
      case 'chest':
        this.tone(220, 0.15, 'square', 0.08);
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.1, undefined, 0.15 + i * 0.1));
        break;
      case 'die':
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, undefined, i * 0.3));
        break;
      case 'splash':
        this.noise(0.4, 0.25, 700, 'bandpass', 0, 0.5);
        break;
    }
  }

  /** 毎フレーム呼ぶ。環境音とやさしいピアノBGM */
  update(dt: number, wind: number, rain: number, night: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.windGain) this.windGain.gain.setTargetAtTime(Math.min(0.35, wind * 0.35), ctx.currentTime, 0.2);
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(rain * 0.12, ctx.currentTime, 0.5);
    this.pianoTimer -= dt;
    if (this.pianoTimer <= 0 && !this.muted) {
      this.pianoTimer = 2.5 + Math.random() * 5;
      const scale = [0, 2, 4, 7, 9];
      const root = night > 0.5 ? 196 : 261.63;
      const n = 2 + Math.floor(Math.random() * 3);
      let idx = Math.floor(Math.random() * 5);
      for (let i = 0; i < n; i++) {
        idx = Math.max(0, Math.min(9, idx + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2))));
        const semis = scale[idx % 5] + 12 * Math.floor(idx / 5);
        const f = root * Math.pow(2, semis / 12);
        const dly = i * (0.35 + Math.random() * 0.2);
        this.tone(f, 2.2, 'sine', 0.055 * (1 - rain * 0.4), undefined, dly);
        this.tone(f * 2, 1.2, 'triangle', 0.018, undefined, dly);
      }
    }
  }
}

export const audio = new AudioSys();
