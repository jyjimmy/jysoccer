// Procedural Web Audio API sound effects (zero external assets)

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  _noiseBuffer(duration = 0.5) {
    if (!this.ctx) return null;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  kick(power = 0.6) {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 95 + power * 45;
    osc.frequency.setValueAtTime(baseFreq * 1.5, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.09);
    gain.gain.setValueAtTime(0.32 + power * 0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.12);

    // Subtle leather thud noise
    const buf = this._noiseBuffer(0.06);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 600 + power * 500;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18 + power * 0.25, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(filter).connect(ng).connect(this.master);
      src.start(t);
    }
  }

  whistle(kind = 'short') {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const blast = (offset, dur, freq = 2850) => {
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + offset);
      lfo.frequency.value = 34;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, t + offset);
      gain.gain.linearRampToValueAtTime(0.18, t + offset + 0.02);
      gain.gain.setValueAtTime(0.16, t + offset + dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + dur);
      osc.connect(gain).connect(this.master);
      osc.start(t + offset);
      lfo.start(t + offset);
      osc.stop(t + offset + dur + 0.02);
      lfo.stop(t + offset + dur + 0.02);
    };

    if (kind === 'kickoff') {
      blast(0, 0.36, 2860);
    } else if (kind === 'halftime') {
      blast(0, 0.16, 2780);
      blast(0.24, 0.42, 2880);
    } else if (kind === 'fulltime') {
      blast(0, 0.14, 2780);
      blast(0.2, 0.14, 2780);
      blast(0.4, 0.52, 2860);
    } else {
      blast(0, 0.22, 2840);
    }
  }

  postHit() {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc2.frequency.setValueAtTime(632, t);
    osc.frequency.exponentialRampToValueAtTime(280, t + 0.35);
    osc2.frequency.exponentialRampToValueAtTime(410, t + 0.35);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.master);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.4);
    osc2.stop(t + 0.4);
  }

  goalCheer() {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const buf = this._noiseBuffer(1.9);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.exponentialRampToValueAtTime(980, t + 0.45);
    filter.frequency.exponentialRampToValueAtTime(620, t + 1.85);
    filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.5, t + 0.15);
    gain.gain.setValueAtTime(0.42, t + 0.8);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.88);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);

    // Subtle celebration brass chord
    [261.6, 329.6, 392.0, 523.25].forEach((freq, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t + idx * 0.04);
      g.gain.setValueAtTime(0.001, t + idx * 0.04);
      g.gain.linearRampToValueAtTime(0.07, t + idx * 0.04 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(g).connect(this.master);
      o.start(t + idx * 0.04);
      o.stop(t + 0.92);
    });
  }

  uiClick(confirm = false) {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(confirm ? 660 : 480, t);
    if (confirm) osc.frequency.exponentialRampToValueAtTime(880, t + 0.06);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.09);
  }
}
