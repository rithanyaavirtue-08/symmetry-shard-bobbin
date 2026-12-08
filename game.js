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
