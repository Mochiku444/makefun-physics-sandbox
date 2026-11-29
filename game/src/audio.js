// audio.js — tiny WebAudio synth: no audio files, everything is oscillators
// and filtered noise. Thuds scale with impact strength, overstretched sticks
// crack, balloons pop, barrels boom, and a little arpeggio marks a win.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.lastThud = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noise(dur, freq, gain, type = 'lowpass', sweepTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  _tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  thud(strength) {
    const now = performance.now();
    if (now - this.lastThud < 60) return;
    this.lastThud = now;
    const s = Math.min(1, strength / 9);
    if (s < 0.12) return;
    this._noise(0.09 + s * 0.08, 240 + s * 120, 0.12 + s * 0.4);
  }

  snap() { this._noise(0.06, 2600, 0.25, 'highpass'); this._tone(190, 0.07, 0.16, 'square', 60); }
  pop() { this._tone(420, 0.12, 0.3, 'sine', 990); this._noise(0.05, 1800, 0.2, 'bandpass'); }
  click() { this._tone(660, 0.04, 0.12, 'square'); }

  boom(power = 1) {
    this._noise(0.55, 900, 0.65 * power, 'lowpass', 60);
    this._tone(130, 0.5, 0.5 * power, 'sine', 32);
  }

  jingle() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((n, i) => this._tone(n, 0.22, 0.22, 'triangle', null, i * 0.11));
  }
}
