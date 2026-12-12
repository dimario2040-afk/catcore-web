import { clamp, store, save } from './utils.js';

const KEY = 'catcore2d.muted';

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.muted = store(KEY, false);
    this.started = false;
    this.intensity = 0.15;
    this.targetIntensity = 0.15;
    this.step = 0;
    this.nextNote = 0;
    this.timer = null;
    this.mode = 'off';
    this.running = false;
    this.lastHit = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.58;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.2;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.55;
    this.sfxGain.connect(this.master);
    this.started = true;
  }

  setMuted(m) {
    this.muted = m;
    save(KEY, m);
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(m ? 0 : 0.58, this.ctx.currentTime, 0.05);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setIntensity(v) {
    this.targetIntensity = clamp(v, 0, 1);
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'game') {
      this.setIntensity(0.25);
    } else if (mode === 'menu') {
      this.setIntensity(0.12);
    } else if (mode === 'off') {
      this.stopMusic();
    }
  }

  startMusic() {
    if (!this.ctx || this.running) return;
    this.running = true;
    this.step = 0;
    this.nextNote = this.ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.schedule(), 40);
  }

  stopMusic() {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  schedule() {
    if (!this.ctx || !this.running) return;
    this.intensity += (this.targetIntensity - this.intensity) * 0.06;
    const bpm = 78 + this.intensity * 62;
    const spb = 60 / bpm / 4; // 16th note
    while (this.nextNote < this.ctx.currentTime + 0.16) {
      this.playStep(this.step, this.nextNote);
      this.step = (this.step + 1) % 64;
      this.nextNote += spb;
    }
  }

  playStep(step, t) {
    const i = this.intensity;
    const s = step % 16;
    const bar = Math.floor(step / 16);
    const roots = [55, 55, 65.41, 49, 55, 73.42, 65.41, 49];
    const root = roots[bar % roots.length];
    // kick
    if (s === 0 || s === 6 || s === 8 || (i > 0.55 && s === 11)) this.kick(t, 0.6 + i * 0.3);
    // snare
    if (s === 4 || s === 12) this.snare(t, 0.18 + i * 0.22);
    // hats
    if (s % 2 === 0 && i > 0.2) this.hat(t, 0.04 + i * 0.05);
    if (i > 0.7 && s % 2 === 1) this.hat(t, 0.03);
    // bass
    if (s === 0 || s === 3 || s === 8 || s === 10 || s === 14) {
      this.bass(t, root, 0.12 + i * 0.2, 0.22);
    }
    // acid arp
    if (i > 0.38 && (s === 2 || s === 5 || s === 7 || s === 10 || s === 13 || s === 15)) {
      const notes = [root * 2, root * 3, root * 2.5, root * 4, root * 3.5];
      const f = notes[(s + bar) % notes.length];
      this.arp(t, f, 0.045 + i * 0.06, 0.11);
    }
    // feral drone
    if (i > 0.75 && bar % 2 === 0 && s === 0) this.drone(t, root * 0.5, 1.9);
  }

  env(node, t, a, d, peak = 1) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    node.connect(g);
    return g;
  }

  kick(t, vol = 0.7) {
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    const g = this.env(o, t, 0.005, 0.18, vol);
    g.connect(this.musicGain);
    o.start(t);
    o.stop(t + 0.25);
  }

  snare(t, vol = 0.2) {
    const b = this.noiseBuffer(0.18);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800;
    f.Q.value = 0.7;
    src.connect(f);
    const g = this.env(f, t, 0.002, 0.14, vol);
    g.connect(this.musicGain);
    src.start(t);
  }

  hat(t, vol = 0.05) {
    const b = this.noiseBuffer(0.05);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    src.connect(f);
    const g = this.env(f, t, 0.001, 0.035, vol);
    g.connect(this.musicGain);
    src.start(t);
  }

  bass(t, freq, vol = 0.2, dur = 0.25) {
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 240 + this.intensity * 500;
    o.connect(f);
    const g = this.env(f, t, 0.01, dur, vol);
    g.connect(this.musicGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  arp(t, freq, vol = 0.06, dur = 0.09) {
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900 + this.intensity * 1200;
    f.Q.value = 3;
    o.connect(f);
    const g = this.env(f, t, 0.001, dur, vol);
    g.connect(this.musicGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  drone(t, freq, dur) {
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    o.connect(f);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.4);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g);
    g.connect(this.musicGain);
    o.start(t);
    o.stop(t + dur);
  }

  noiseBuffer(dur) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // ---- SFX ----
  swipe() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const b = this.noiseBuffer(0.09);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200, t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.08);
    f.Q.value = 1.2;
    src.connect(f);
    const g = this.env(f, t, 0.002, 0.07, 0.16);
    g.connect(this.sfxGain);
    src.start(t);
  }

  hit(crit = false, heavy = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHit < 0.025) return;
    this.lastHit = now;
    const t = now;
    const b = this.noiseBuffer(0.12);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = crit ? 3200 : heavy ? 900 : 1500;
    f.Q.value = crit ? 2.4 : 0.8;
    src.connect(f);
    const g = this.env(f, t, 0.001, heavy ? 0.16 : 0.09, heavy ? 0.5 : crit ? 0.42 : 0.3);
    g.connect(this.sfxGain);
    src.start(t);
    // thump
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(crit ? 220 : 140, t);
    o.frequency.exponentialRampToValueAtTime(crit ? 90 : 55, t + 0.13);
    const og = this.env(o, t, 0.002, 0.13, heavy ? 0.34 : 0.22);
    og.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.18);
    if (crit) this.ring(t, 1200, 0.12);
  }

  ring(t, freq, vol) {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = this.env(o, t, 0.001, 0.18, vol);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.22);
  }

  kill() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.25);
    const g = this.env(o, t, 0.002, 0.24, 0.16);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.3);
  }

  hurt() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.3);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    o.connect(f);
    const g = this.env(f, t, 0.005, 0.28, 0.22);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.36);
  }

  pickup() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [420, 630, 840].forEach((f, i) => this.ring(t + i * 0.045, f, 0.1));
  }

  level() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [330, 392, 494, 660, 784].forEach((f, i) => this.ring(t + i * 0.055, f, 0.11));
  }

  chest() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [660, 880, 1100, 660, 1320].forEach((f, i) => this.ring(t + i * 0.04, f, 0.09));
  }

  yowl() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(720, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.65);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 18;
    const lg = this.ctx.createGain();
    lg.gain.value = 45;
    lfo.connect(lg);
    lg.connect(o.frequency);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1200, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.7);
    f.Q.value = 2;
    o.connect(f);
    const g = this.env(f, t, 0.01, 0.72, 0.3);
    g.connect(this.sfxGain);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.8);
    lfo.stop(t + 0.8);
  }

  roar() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110, t);
    o.frequency.linearRampToValueAtTime(70, t + 1.1);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    o.connect(f);
    const g = this.env(f, t, 0.02, 1.15, 0.35);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + 1.2);
  }

  click() {
    if (!this.ctx) return;
    this.ring(this.ctx.currentTime, 900, 0.05);
  }

  win() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 494, 587, 784, 988].forEach((f, i) => this.ring(t + i * 0.09, f, 0.12));
  }

  lose() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [330, 277, 220, 165].forEach((f, i) => this.ring(t + i * 0.13, f, 0.11));
  }
}

export const audio = new AudioEngine();
