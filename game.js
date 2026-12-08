(() => {
  "use strict";

  // =========================================================================
  // CONSTANTS & UTILITIES
  // =========================================================================
  const CANVAS_W = 1200;
  const CANVAS_H = 720;
  const PLAYFIELD = { minX: 70, maxX: 1130, minY: 65, maxY: 655 };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, t) => a + (b - a) * t;

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function angleDiff(a, b) {
    return Math.abs(normalizeAngle(a - b));
  }

  function reflectPointAcrossAxis(pt, origin, axisAngle) {
    const ux = Math.cos(axisAngle);
    const uy = Math.sin(axisAngle);
    const dx = pt.x - origin.x;
    const dy = pt.y - origin.y;
    const dot = dx * ux + dy * uy;
    return {
      x: origin.x + 2 * dot * ux - dx,
      y: origin.y + 2 * dot * uy - dy
    };
  }

  function reflectAngleAcrossAxis(alpha, axisAngle) {
    return normalizeAngle(2 * axisAngle - alpha);
  }

  // =========================================================================
  // SYNTHESIZED WORKSHOP AUDIO (Web Audio API, no external files)
  // =========================================================================
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.lastClink = 0;
      this.lastReel = 0;
    }

    ensure() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    tone(freq, duration, type = "sine", gainVal = 0.08, endFreq = null) {
      try {
        const ctx = this.ensure();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (endFreq !== null) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
        }
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch (_) {
        // Ignore audio errors when autoplay policy blocks sound
      }
    }

    select() {
      this.tone(540, 0.07, "triangle", 0.06, 720);
    }

    clink() {
      const now = performance.now();
      if (now - this.lastClink < 180) return;
      this.lastClink = now;
      this.tone(1180, 0.09, "sine", 0.05, 860);
    }

    reelTick() {
      const now = performance.now();
      if (now - this.lastReel < 140) return;
      this.lastReel = now;
      this.tone(190, 0.06, "sawtooth", 0.03, 240);
    }

    lockShard() {
      this.tone(523.25, 0.16, "triangle", 0.08);
      setTimeout(() => this.tone(659.25, 0.2, "sine", 0.08), 65);
    }

    seamComplete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        setTimeout(() => this.tone(f, 0.34, "sine", 0.075), idx * 70);
      });
    }

    invalid() {
      this.tone(175, 0.18, "sawtooth", 0.07, 130);
    }

    tideShift(isFlood) {
      this.tone(isFlood ? 160 : 240, 0.45, "sine", 0.06, isFlood ? 260 : 150);
    }

    victory() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.45, "triangle", 0.08), i * 90);
      });
    }

    gameOver() {
      [330, 293.66, 246.94, 196].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.35, "sawtooth", 0.06), i * 110);
      });
    }
  }

  // =========================================================================
  // SHARD SHAPES & COLOR PALETTES
  // =========================================================================
  const SHARD_SHAPES = {
    kite: [
      { x: 34, y: 0 },
      { x: 4, y: 20 },
      { x: -28, y: 0 },
      { x: 4, y: -20 }
    ],
    lancet: [
      { x: 38, y: 0 },
      { x: 10, y: 15 },
      { x: -30, y: 12 },
