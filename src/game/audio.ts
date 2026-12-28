export class DeepAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ambientRunning = false;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private oceanNoise: AudioBufferSourceNode | null = null;
  private oceanGain: GainNode | null = null;
  private heartTimer = 0;

  isMuted() {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx && this.engineGain && this.oceanGain) {
      const t = this.ctx.currentTime;
      if (this.muted) {
        this.engineGain.gain.setTargetAtTime(0, t, 0.08);
        this.oceanGain.gain.setTargetAtTime(0, t, 0.08);
      }
    }
    return this.muted;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  startAmbient() {
    this.unlock();
    if (!this.ctx || this.ambientRunning) return;
    this.ambientRunning = true;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Muffled submersible engine thrum
    const engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    engineOsc.frequency.setValueAtTime(52, t);

    const engineSub = ctx.createOscillator();
    engineSub.type = "sine";
    engineSub.frequency.setValueAtTime(34, t);

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = "lowpass";
    engFilter.frequency.setValueAtTime(115, t);
    engFilter.Q.setValueAtTime(2.0, t);

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.001, t);

    engineOsc.connect(engFilter);
    engineSub.connect(engFilter);
    engFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start(t);
    engineSub.start(t);

    this.engineOsc = engineOsc;
    this.engineSub = engineSub;
    this.engineGain = engineGain;

    // Deep abyssal hydrophone bed (brown-ish noise)
    const bufLen = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.025 * w) / 1.025;
      data[i] = last * 3.0;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = "bandpass";
    oceanFilter.frequency.setValueAtTime(140, t);
    oceanFilter.Q.setValueAtTime(0.8, t);

    const oceanGain = ctx.createGain();
    oceanGain.gain.setValueAtTime(this.muted ? 0 : 0.06, t);

    noise.connect(oceanFilter);
    oceanFilter.connect(oceanGain);
    oceanGain.connect(ctx.destination);
    noise.start(t);

    this.oceanNoise = noise;
    this.oceanGain = oceanGain;
  }

  stopAmbient() {
    if (!this.ambientRunning) return;
    this.ambientRunning = false;
    try { this.engineOsc?.stop(); } catch {}
    try { this.engineSub?.stop(); } catch {}
    try { this.oceanNoise?.stop(); } catch {}
    this.engineOsc = null;
    this.engineSub = null;
    this.engineGain = null;
    this.oceanNoise = null;
    this.oceanGain = null;
  }

  updateAmbient(dt: number, speed01: number, silent: boolean, depth01: number, danger01: number) {
    if (!this.ctx || !this.ambientRunning || !this.engineGain || !this.oceanGain || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.oceanGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }
    const targetEng = silent ? 0.002 : 0.032 + speed01 * 0.048;
    const targetFreq = silent ? 38 : 48 + speed01 * 28;
    this.engineGain.gain.setTargetAtTime(targetEng, t, 0.14);
    this.engineOsc.frequency.setTargetAtTime(targetFreq, t, 0.14);
    this.oceanGain.gain.setTargetAtTime(0.045 + depth01 * 0.04 + danger01 * 0.03, t, 0.2);

    // Subtle heartbeat thump when leviathan is dangerously close
    if (danger01 > 0.35) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.playHeartbeat(danger01);
        this.heartTimer = 1.05 - danger01 * 0.55;
      }
    }
  }

  private playHeartbeat(intensity: number) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [0, 0.18].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(idx === 0 ? 58 : 48, t + offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + offset + 0.13);
      g.gain.setValueAtTime(0.0001, t + offset);
      g.gain.linearRampToValueAtTime(0.08 * intensity, t + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + offset + 0.16);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.18);
    });
  }

  playSonarPing(echoBoost = 1) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Iconic submarine sonar ping + 3 underwater reverb echoes
    const taps = [
      { delay: 0, gain: 0.22, freq: 1320, dur: 1.15 },
      { delay: 0.26, gain: 0.095 * echoBoost, freq: 1312, dur: 1.05 },
      { delay: 0.58, gain: 0.048 * echoBoost, freq: 1296, dur: 0.95 },
      { delay: 0.96, gain: 0.022 * echoBoost, freq: 1278, dur: 0.85 },
    ];
    for (const tap of taps) {
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(tap.freq, t + tap.delay);
      osc.frequency.exponentialRampToValueAtTime(tap.freq * 0.985, t + tap.delay + tap.dur);

      over.type = "triangle";
      over.frequency.setValueAtTime(tap.freq * 1.5, t + tap.delay);

      bp.type = "bandpass";
      bp.frequency.setValueAtTime(tap.freq, t + tap.delay);
      bp.Q.setValueAtTime(6.0, t + tap.delay);

      g.gain.setValueAtTime(0.0001, t + tap.delay);
      g.gain.linearRampToValueAtTime(tap.gain, t + tap.delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + tap.delay + tap.dur);

      const overG = ctx.createGain();
      overG.gain.setValueAtTime(0.18, t + tap.delay);

      osc.connect(bp);
      over.connect(overG);
      overG.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);

      osc.start(t + tap.delay);
      over.start(t + tap.delay);
      osc.stop(t + tap.delay + tap.dur + 0.04);
      over.stop(t + tap.delay + tap.dur + 0.04);
    }
  }

  playPressureGroan(intensity = 0.7) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.linearRampToValueAtTime(64, t + 1.4);

    lfo.frequency.setValueAtTime(4.2, t);
    lfoG.gain.setValueAtTime(9, t);
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(220, t);
    filter.Q.setValueAtTime(5.5, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075 * intensity, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);

    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);

    osc.start(t);
    lfo.start(t);
    osc.stop(t + 1.6);
    lfo.stop(t + 1.6);
  }

  playLeviathanRumble(proximity01 = 0.7) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(56, t);
    osc.frequency.exponentialRampToValueAtTime(27, t + 2.2);

    osc2.type = "sine";
    osc2.frequency.setValueAtTime(84, t);
    osc2.frequency.exponentialRampToValueAtTime(40, t + 2.2);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(175, t);
    filter.Q.setValueAtTime(3.2, t);

    const vol = 0.08 + proximity01 * 0.14;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.35);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 2.4);
    osc2.stop(t + 2.4);
  }

  playBeaconLock() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t + i * 0.085);
      g.gain.setValueAtTime(0.0001, t + i * 0.085);
      g.gain.linearRampToValueAtTime(0.13, t + i * 0.085 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.085 + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + i * 0.085);
      osc.stop(t + i * 0.085 + 0.48);
    });
  }

  playStealthToggle(silent: boolean) {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(silent ? 440 : 220, t);
    osc.frequency.exponentialRampToValueAtTime(silent ? 140 : 480, t + 0.22);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  playStealthEscape() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [392, 587.33].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t + idx * 0.09);
      g.gain.setValueAtTime(0.0001, t + idx * 0.09);
      g.gain.linearRampToValueAtTime(0.09, t + idx * 0.09 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.09 + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.6);
    });
  }

  playHullHit() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.42);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.48);
  }

  playVictory() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [392, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f, t + i * 0.11);
      g.gain.setValueAtTime(0.0001, t + i * 0.11);
      g.gain.linearRampToValueAtTime(0.13, t + i * 0.11 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.7);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + i * 0.11);
      osc.stop(t + i * 0.11 + 0.75);
    });
  }

  playGameOver() {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [220, 185, 146.83, 110].forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t + i * 0.16);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(340, t + i * 0.16);
      g.gain.setValueAtTime(0.0001, t + i * 0.16);
      g.gain.linearRampToValueAtTime(0.12, t + i * 0.16 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.65);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ctx.destination);
      osc.start(t + i * 0.16);
      osc.stop(t + i * 0.16 + 0.7);
    });
  }
}
