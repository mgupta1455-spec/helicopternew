/*
 * SkyRift - procedural sound effects.
 * Every sound is synthesised live with the Web Audio API,
 * so the game ships with zero audio files.
 */
(function () {
  'use strict';

  class SoundFX {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noise = null;
      this.rotor = null;
      this.muted = false;
      this.volume = 0.8;
    }

    /** Must be called from a user gesture (click / tap / key) - browsers block audio otherwise. */
    init() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);

        // 2 seconds of white noise, reused by several effects
        const len = this.ctx.sampleRate * 2;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noise = buf;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    get ready() { return !!this.ctx; }

    setMuted(m) {
      this.muted = m;
      if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }

    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

    /* ---------- Helicopter rotor loop ---------- */
    startRotor() {
      if (!this.ctx || this.rotor) return;
      const c = this.ctx, t = c.currentTime;

      // Low buzzing engine tone
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 46;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      lp.Q.value = 4;

      // Air / blade noise
      const ns = c.createBufferSource();
      ns.buffer = this.noise;
      ns.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 600;
      bp.Q.value = 0.8;
      const nG = c.createGain();
      nG.gain.value = 0.3;

      // "Chop" - an LFO that pulses the volume like rotor blades
      const chop = c.createGain();
      chop.gain.value = 0.55;
      const lfo = c.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 14;
      const lfoG = c.createGain();
      lfoG.gain.value = 0.45;
      lfo.connect(lfoG);
      lfoG.connect(chop.gain);

      const out = c.createGain();
      out.gain.setValueAtTime(0, t);
      out.gain.linearRampToValueAtTime(0.26, t + 0.5);

      osc.connect(lp); lp.connect(chop);
      ns.connect(bp); bp.connect(nG); nG.connect(chop);
      chop.connect(out); out.connect(this.master);

      osc.start(); lfo.start(); ns.start();
      this.rotor = { osc, lp, lfo, bp, out, ns };
    }

    setThrust(on) {
      if (!this.rotor) return;
      const t = this.ctx.currentTime, r = this.rotor;
      r.osc.frequency.setTargetAtTime(on ? 60 : 46, t, 0.12);
      r.lfo.frequency.setTargetAtTime(on ? 19 : 14, t, 0.12);
      r.lp.frequency.setTargetAtTime(on ? 640 : 320, t, 0.1);
      r.bp.frequency.setTargetAtTime(on ? 1100 : 600, t, 0.1);
      r.out.gain.setTargetAtTime(on ? 0.34 : 0.24, t, 0.1);
    }

    stopRotor() {
      if (!this.rotor) return;
      const r = this.rotor, t = this.ctx.currentTime;
      r.out.gain.cancelScheduledValues(t);
      r.out.gain.setTargetAtTime(0, t, 0.08);
      [r.osc, r.lfo, r.ns].forEach(n => { try { n.stop(t + 0.6); } catch (e) { /* already stopped */ } });
      this.rotor = null;
    }

    /* ---------- One-shot helpers ---------- */
    tone(freq, dur, type = 'sine', vol = 0.2, delay = 0, slideTo = null) {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    }

    noiseBurst(dur, vol, fromHz, toHz, type = 'lowpass', delay = 0) {
      if (!this.ctx) return;
      const c = this.ctx, t = c.currentTime + delay;
      const s = c.createBufferSource();
      s.buffer = this.noise;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(fromHz, t);
      f.frequency.exponentialRampToValueAtTime(toHz, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t); s.stop(t + dur + 0.05);
    }

    /* ---------- Game sounds ---------- */
    click() { this.tone(620, 0.07, 'triangle', 0.16, 0, 940); }

    coin() {
      this.tone(988, 0.07, 'square', 0.09);
      this.tone(1480, 0.2, 'square', 0.09, 0.06);
      this.tone(2960, 0.18, 'sine', 0.05, 0.06);
    }

    crash() {
      this.noiseBurst(1.4, 0.9, 3000, 60);
      this.noiseBurst(0.35, 0.5, 6000, 800, 'highpass');
      this.tone(140, 0.8, 'sine', 0.7, 0, 30);
      this.tone(70, 1.1, 'triangle', 0.4, 0.05, 25);
    }

    levelUp() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.16, i * 0.085));
      this.tone(1046.5, 0.9, 'sine', 0.1, 0.42);
      this.tone(1568, 0.9, 'sine', 0.06, 0.42);
      this.noiseBurst(0.6, 0.12, 9000, 2000, 'highpass', 0.4);
    }

    start() {
      this.tone(392, 0.12, 'triangle', 0.14);
      this.tone(587.3, 0.18, 'triangle', 0.14, 0.09);
    }
  }

  window.SoundFX = SoundFX;
})();
