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
      { x: -22, y: 0 },
      { x: -30, y: -12 },
      { x: 10, y: -15 }
    ],
    petal: [
      { x: 36, y: 0 },
      { x: 14, y: 19 },
      { x: -16, y: 16 },
      { x: -32, y: 0 },
      { x: -16, y: -16 },
      { x: 14, y: -19 }
    ],
    diamond: [
      { x: 32, y: 0 },
      { x: 0, y: 22 },
      { x: -32, y: 0 },
      { x: 0, y: -22 }
    ]
  };

  const GLASS_COLORS = {
    sapphire: { light: "#7dd3fc", mid: "#0284c7", dark: "#1e3a8a", glow: "rgba(56, 189, 248, 0.65)" },
    amber: { light: "#fde68a", mid: "#f59e0b", dark: "#92400e", glow: "rgba(251, 191, 36, 0.65)" },
    emerald: { light: "#6ee7b7", mid: "#10b981", dark: "#065f46", glow: "rgba(52, 211, 153, 0.65)" },
    ruby: { light: "#fda4af", mid: "#e11d48", dark: "#881337", glow: "rgba(251, 113, 133, 0.65)" },
    amethyst: { light: "#e9d5ff", mid: "#a855f7", dark: "#581c87", glow: "rgba(192, 132, 252, 0.65)" },
    teal: { light: "#99f6e4", mid: "#0d9488", dark: "#134e4a", glow: "rgba(45, 212, 191, 0.65)" }
  };

  // =========================================================================
  // LEVEL DEFINITIONS (10 PROGRESSIVE LEVELS)
  // =========================================================================
  const TOTAL_LEVELS = 10;

  const LEVEL_SUMMARIES = [
    { num: 1, shortName: "Training", fullName: "Rose Window Training" },
    { num: 2, shortName: "Tidal Challenge", fullName: "Tidal Symmetry Challenge" },
    { num: 3, shortName: "Twin Lanterns", fullName: "Twin Lanterns" },
    { num: 4, shortName: "Sapphire Crown", fullName: "Sapphire Crown" },
    { num: 5, shortName: "Drifting Mullions", fullName: "Drifting Mullions" },
    { num: 6, shortName: "Tri-Axis Prism", fullName: "Tri-Axis Prism" },
    { num: 7, shortName: "Storm Breakwater", fullName: "Storm Breakwater" },
    { num: 8, shortName: "Gothic Starburst", fullName: "Gothic Starburst" },
    { num: 9, shortName: "Tempest Loom", fullName: "Tempest Loom" },
    { num: 10, shortName: "Grand Finale", fullName: "Grand Cathedral Finale" }
  ];

  function buildSymmetricPairs(axes, pairSpecs) {
    const shards = [];
    for (const spec of pairSpecs) {
      const axis = axes.find((a) => a.id === spec.axisId);
      const targetB = {
        ...reflectPointAcrossAxis(spec.targetA, axis.origin, axis.angle),
        angle: reflectAngleAcrossAxis(spec.targetA.angle, axis.angle)
      };
      const restLen = spec.restLength || 130;
      const maxLen = spec.maxLength || 215;

      shards.push({
        id: `${spec.pairId}A`,
        name: `${spec.name} A`,
        pairId: spec.pairId,
        partnerId: `${spec.pairId}B`,
        axisId: spec.axisId,
        shape: spec.shape,
        palette: spec.palette,
        x: spec.spawnA.x,
        y: spec.spawnA.y,
        angle: spec.spawnA.angle,
        target: spec.targetA,
        bobbinIds: spec.bobbinsA,
        restLength: spec.bobbinsA.length > 1 ? restLen + 18 : restLen,
        maxLength: spec.bobbinsA.length > 1 ? maxLen + 22 : maxLen
      });

      shards.push({
        id: `${spec.pairId}B`,
        name: `${spec.name} B`,
        pairId: spec.pairId,
        partnerId: `${spec.pairId}A`,
        axisId: spec.axisId,
        shape: spec.shape,
        palette: spec.palette,
        x: spec.spawnB.x,
        y: spec.spawnB.y,
        angle: spec.spawnB.angle,
        target: targetB,
        bobbinIds: spec.bobbinsB,
        restLength: spec.bobbinsB.length > 1 ? restLen + 18 : restLen,
        maxLength: spec.bobbinsB.length > 1 ? maxLen + 22 : maxLen
      });
    }
    return shards;
  }

  function buildLevelConfig(levelNum) {
    const cx = 600;
    const cy = 360;

    if (levelNum === 1) {
      // Level 1: Rose Window Training (1 vertical axis, 2 bobbins, 4 shards, calm tide)
      const axis1 = {
        id: "axis-1",
        label: "AXIS I",
        origin: { x: cx, y: cy },
        angle: Math.PI / 2,
        color: "#f5c45e"
      };
      return {
        levelNumber: 1,
        title: "1 / 10 — Training",
        roseCenter: { x: cx, y: cy },
        roseRadius: 235,
        petals: 8,
        spoolMax: 1000,
        posTolerance: 28,
        rotTolerance: 0.3,
        hint: "Level 1: Select Bobbin (1/2) + WASD, press Space to reel shards!",
        tide: {
          cycles: false,
          cycleDuration: 999,
          ebbForce: { x: 16, y: 4 },
          floodForce: { x: -16, y: -4 }
        },
        axes: [axis1],
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 205, y: 345, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 995, y: 375, radius: 22, color: "#4ce0d2" }
        ],
        bridgeThreads: [[1, 2]],
        shards: buildSymmetricPairs([axis1], [
          {
            pairId: 1,
            name: "Sapphire Kite",
            axisId: "axis-1",
            shape: "kite",
            palette: "sapphire",
            targetA: { x: cx - 108, y: cy - 72, angle: 0.48 },
            spawnA: { x: 245, y: 205, angle: -0.35 },
            spawnB: { x: 955, y: 215, angle: -2.4 },
            bobbinsA: [1],
            bobbinsB: [2],
            restLength: 135,
            maxLength: 215
          },
          {
            pairId: 2,
            name: "Amber Petal",
            axisId: "axis-1",
            shape: "petal",
            palette: "amber",
            targetA: { x: cx - 122, y: cy + 84, angle: -0.45 },
            spawnA: { x: 235, y: 505, angle: 0.45 },
            spawnB: { x: 965, y: 515, angle: 2.35 },
            bobbinsA: [1],
            bobbinsB: [2],
            restLength: 135,
            maxLength: 215
          }
        ])
      };
    }

    if (levelNum === 2) {
      // Level 2: Tidal Symmetry Challenge
      const axes = [
        { id: "axis-1", label: "AXIS I (+22°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 0.38, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (-34°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - 0.59, color: "#4ce0d2" }
      ];
      return {
        levelNumber: 2,
        title: "2 / 10 — Tidal Challenge",
        roseCenter: { x: cx, y: cy },
        roseRadius: 268,
        petals: 12,
        spoolMax: 660,
        posTolerance: 26,
        rotTolerance: 0.28,
        hint: "Level 2: Watch reversing Ebb/Flood tides & manage your spool!",
        tide: { cycles: true, cycleDuration: 8.5, ebbForce: { x: 86, y: 26 }, floodForce: { x: -102, y: -32 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 185, y: 245, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1015, y: 265, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 605, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Emerald Lancet", axisId: "axis-1", shape: "lancet", palette: "emerald",
            targetA: { x: cx - 135, y: cy - 125, angle: 0.72 },
            spawnA: { x: 200, y: 155, angle: -0.25 }, spawnB: { x: 990, y: 195, angle: 2.35 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Ruby Petal", axisId: "axis-2", shape: "petal", palette: "ruby",
            targetA: { x: cx - 140, y: cy + 60, angle: -0.62 },
            spawnA: { x: 190, y: 440, angle: 0.4 }, spawnB: { x: 995, y: 430, angle: 2.5 },
            bobbinsA: [1, 3], bobbinsB: [2], restLength: 127, maxLength: 208
          },
          {
            pairId: 3, name: "Amethyst Kite", axisId: "axis-2", shape: "kite", palette: "amethyst",
            targetA: { x: cx + 15, y: cy + 185, angle: -1.18 },
            spawnA: { x: 410, y: 590, angle: -0.4 }, spawnB: { x: 825, y: 555, angle: -2.15 },
            bobbinsA: [3], bobbinsB: [2, 3], restLength: 127, maxLength: 208
          }
        ])
      };
    }

    if (levelNum === 3) {
      // Level 3: Twin Lanterns (Orthogonal Cross Axes)
      const axes = [
        { id: "axis-1", label: "AXIS I (VERT)", origin: { x: cx, y: cy }, angle: Math.PI / 2, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (HORIZ)", origin: { x: cx, y: cy }, angle: 0, color: "#4ce0d2" }
      ];
      return {
        levelNumber: 3,
        title: "3 / 10 — Twin Lanterns",
        roseCenter: { x: cx, y: cy },
        roseRadius: 258,
        petals: 8,
        spoolMax: 720,
        posTolerance: 26,
        rotTolerance: 0.28,
        hint: "Level 3: Vertical & horizontal symmetry axes cross the rose window!",
        tide: { cycles: true, cycleDuration: 7.8, ebbForce: { x: 94, y: -30 }, floodForce: { x: -108, y: 34 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 190, y: 240, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1010, y: 240, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 605, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Sapphire Lancet", axisId: "axis-1", shape: "lancet", palette: "sapphire",
            targetA: { x: cx - 105, y: cy - 135, angle: 0.55 },
            spawnA: { x: 215, y: 140, angle: -0.3 }, spawnB: { x: 985, y: 145, angle: 2.6 },
            bobbinsA: [1], bobbinsB: [2], restLength: 128, maxLength: 210
          },
          {
            pairId: 2, name: "Amber Petal", axisId: "axis-2", shape: "petal", palette: "amber",
            targetA: { x: cx - 185, y: cy + 72, angle: -0.42 },
            spawnA: { x: 180, y: 465, angle: 0.55 }, spawnB: { x: 255, y: 315, angle: 1.2 },
            bobbinsA: [1, 3], bobbinsB: [1], restLength: 126, maxLength: 208
          },
          {
            pairId: 3, name: "Emerald Kite", axisId: "axis-1", shape: "kite", palette: "emerald",
            targetA: { x: cx - 110, y: cy + 145, angle: -0.78 },
            spawnA: { x: 390, y: 585, angle: 0.2 }, spawnB: { x: 830, y: 575, angle: -2.2 },
            bobbinsA: [3], bobbinsB: [2, 3], restLength: 128, maxLength: 210
          }
        ])
      };
    }

    if (levelNum === 4) {
      // Level 4: Sapphire Crown (4 pairs = 8 shards, 2 symmetric diagonal axes)
      const axes = [
        { id: "axis-1", label: "AXIS I (+35°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 0.61, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (-35°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - 0.61, color: "#4ce0d2" }
      ];
      return {
        levelNumber: 4,
        title: "4 / 10 — Sapphire Crown",
        roseCenter: { x: cx, y: cy },
        roseRadius: 270,
        petals: 10,
        spoolMax: 1050,
        posTolerance: 26,
        rotTolerance: 0.27,
        hint: "Level 4: 4 symmetrical seams! Keep dual-tethered bobbins balanced.",
        tide: { cycles: true, cycleDuration: 7.2, ebbForce: { x: 102, y: 34 }, floodForce: { x: -116, y: -38 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 180, y: 240, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1020, y: 240, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 610, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Sapphire Kite", axisId: "axis-1", shape: "kite", palette: "sapphire",
            targetA: { x: cx - 165, y: cy - 120, angle: 0.65 },
            spawnA: { x: 175, y: 135, angle: -0.2 }, spawnB: { x: 960, y: 470, angle: -1.8 },
            bobbinsA: [1], bobbinsB: [2, 3], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Ruby Petal", axisId: "axis-2", shape: "petal", palette: "ruby",
            targetA: { x: cx - 175, y: cy + 95, angle: -0.4 },
            spawnA: { x: 185, y: 455, angle: 0.6 }, spawnB: { x: 995, y: 145, angle: 2.4 },
            bobbinsA: [1, 3], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Amber Lancet", axisId: "axis-1", shape: "lancet", palette: "amber",
            targetA: { x: cx + 85, y: cy - 55, angle: -1.3 },
            spawnA: { x: 430, y: 600, angle: -0.3 }, spawnB: { x: 350, y: 160, angle: 1.1 },
            bobbinsA: [3], bobbinsB: [1], restLength: 125, maxLength: 205
          },
          {
            pairId: 4, name: "Teal Diamond", axisId: "axis-2", shape: "diamond", palette: "teal",
            targetA: { x: cx - 10, y: cy + 125, angle: 1.25 },
            spawnA: { x: 785, y: 135, angle: 0.1 }, spawnB: { x: 820, y: 585, angle: -2.4 },
            bobbinsA: [2], bobbinsB: [3], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    if (levelNum === 5) {
      // Level 5: Drifting Mullions (2 OFFSET axes, 4 pairs = 8 shards)
      const axes = [
        { id: "axis-1", label: "AXIS I (OFFSET -36)", origin: { x: cx - 36, y: cy }, angle: Math.PI / 2 + 0.18, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (OFFSET +36)", origin: { x: cx + 36, y: cy }, angle: Math.PI / 2 - 0.32, color: "#4ce0d2" }
      ];
      return {
        levelNumber: 5,
        title: "5 / 10 — Drifting Mullions",
        roseCenter: { x: cx, y: cy },
        roseRadius: 270,
        petals: 12,
        spoolMax: 1080,
        posTolerance: 25,
        rotTolerance: 0.27,
        hint: "Level 5: Off-center symmetry axes! Watch where each mirror slot lands.",
        tide: { cycles: true, cycleDuration: 6.6, ebbForce: { x: 110, y: 36 }, floodForce: { x: -124, y: -40 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 175, y: 320, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1025, y: 320, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 610, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Emerald Kite", axisId: "axis-1", shape: "kite", palette: "emerald",
            targetA: { x: cx - 175, y: cy - 95, angle: 0.5 },
            spawnA: { x: 190, y: 165, angle: -0.3 }, spawnB: { x: 870, y: 175, angle: 2.3 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Amethyst Petal", axisId: "axis-2", shape: "petal", palette: "amethyst",
            targetA: { x: cx - 135, y: cy + 105, angle: -0.5 },
            spawnA: { x: 200, y: 495, angle: 0.5 }, spawnB: { x: 990, y: 470, angle: 2.4 },
            bobbinsA: [1, 3], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Sapphire Lancet", axisId: "axis-1", shape: "lancet", palette: "sapphire",
            targetA: { x: cx - 100, y: cy + 15, angle: -0.9 },
            spawnA: { x: 380, y: 590, angle: -0.2 }, spawnB: { x: 785, y: 585, angle: -2.1 },
            bobbinsA: [3], bobbinsB: [2, 3], restLength: 125, maxLength: 205
          },
          {
            pairId: 4, name: "Amber Diamond", axisId: "axis-2", shape: "diamond", palette: "amber",
            targetA: { x: cx - 45, y: cy - 105, angle: 0.9 },
            spawnA: { x: 420, y: 130, angle: -0.1 }, spawnB: { x: 950, y: 160, angle: 2.2 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    if (levelNum === 6) {
      // Level 6: Tri-Axis Prism (3 Hexagonal Symmetry Axes, 3 pairs = 6 shards)
      const axes = [
        { id: "axis-1", label: "AXIS I (90°)", origin: { x: cx, y: cy }, angle: Math.PI / 2, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (+60°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + Math.PI / 3, color: "#4ce0d2" },
        { id: "axis-3", label: "AXIS III (-60°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - Math.PI / 3, color: "#c084fc" }
      ];
      return {
        levelNumber: 6,
        title: "6 / 10 — Tri-Axis Prism",
        roseCenter: { x: cx, y: cy },
        roseRadius: 272,
        petals: 12,
        spoolMax: 840,
        posTolerance: 25,
        rotTolerance: 0.27,
        hint: "Level 6: Three hexagonal symmetry axes! Track each shard's axis color.",
        tide: { cycles: true, cycleDuration: 6.2, ebbForce: { x: 118, y: -28 }, floodForce: { x: -132, y: 32 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 190, y: 245, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1010, y: 245, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 610, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Amber Kite", axisId: "axis-1", shape: "kite", palette: "amber",
            targetA: { x: cx - 125, y: cy - 135, angle: 0.65 },
            spawnA: { x: 205, y: 145, angle: -0.2 }, spawnB: { x: 995, y: 150, angle: 2.5 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Teal Lancet", axisId: "axis-2", shape: "lancet", palette: "teal",
            targetA: { x: cx - 175, y: cy + 55, angle: -0.35 },
            spawnA: { x: 175, y: 445, angle: 0.5 }, spawnB: { x: 435, y: 590, angle: -1.1 },
            bobbinsA: [1, 3], bobbinsB: [3], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Amethyst Petal", axisId: "axis-3", shape: "petal", palette: "amethyst",
            targetA: { x: cx + 175, y: cy + 55, angle: 2.75 },
            spawnA: { x: 1005, y: 455, angle: 2.1 }, spawnB: { x: 775, y: 585, angle: -2.0 },
            bobbinsA: [2, 3], bobbinsB: [3], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    if (levelNum === 7) {
      // Level 7: Storm Breakwater (Skewed axes, rapid 5.6s tide, 4 pairs = 8 shards)
      const axes = [
        { id: "axis-1", label: "AXIS I (+18°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 0.31, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (-52°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - 0.91, color: "#4ce0d2" }
      ];
      return {
        levelNumber: 7,
        title: "7 / 10 — Storm Breakwater",
        roseCenter: { x: cx, y: cy },
        roseRadius: 272,
        petals: 14,
        spoolMax: 1120,
        posTolerance: 25,
        rotTolerance: 0.26,
        hint: "Level 7: Rapid 5.6s storm surges! Ride the tide instead of fighting it.",
        tide: { cycles: true, cycleDuration: 5.6, ebbForce: { x: 126, y: 42 }, floodForce: { x: -140, y: -46 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 175, y: 260, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1025, y: 260, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 610, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Ruby Lancet", axisId: "axis-1", shape: "lancet", palette: "ruby",
            targetA: { x: cx - 165, y: cy - 120, angle: 0.6 },
            spawnA: { x: 185, y: 145, angle: -0.3 }, spawnB: { x: 965, y: 245, angle: 2.3 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Teal Petal", axisId: "axis-2", shape: "petal", palette: "teal",
            targetA: { x: cx - 155, y: cy + 115, angle: -0.5 },
            spawnA: { x: 190, y: 455, angle: 0.6 }, spawnB: { x: 875, y: 145, angle: 2.1 },
            bobbinsA: [1, 3], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Sapphire Kite", axisId: "axis-1", shape: "kite", palette: "sapphire",
            targetA: { x: cx + 95, y: cy + 55, angle: -1.4 },
            spawnA: { x: 790, y: 585, angle: -0.5 }, spawnB: { x: 350, y: 560, angle: -2.2 },
            bobbinsA: [2, 3], bobbinsB: [3], restLength: 125, maxLength: 205
          },
          {
            pairId: 4, name: "Amber Diamond", axisId: "axis-2", shape: "diamond", palette: "amber",
            targetA: { x: cx + 55, y: cy - 105, angle: 1.1 },
            spawnA: { x: 430, y: 130, angle: 0.1 }, spawnB: { x: 1005, y: 445, angle: -2.1 },
            bobbinsA: [1], bobbinsB: [2, 3], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    if (levelNum === 8) {
      // Level 8: Gothic Starburst (3 axes, 4 pairs = 8 shards, tighter tolerances)
      const axes = [
        { id: "axis-1", label: "AXIS I (90°)", origin: { x: cx, y: cy }, angle: Math.PI / 2, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (+30°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 0.52, color: "#4ce0d2" },
        { id: "axis-3", label: "AXIS III (-30°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - 0.52, color: "#c084fc" }
      ];
      return {
        levelNumber: 8,
        title: "8 / 10 — Gothic Starburst",
        roseCenter: { x: cx, y: cy },
        roseRadius: 274,
        petals: 16,
        spoolMax: 1160,
        posTolerance: 24,
        rotTolerance: 0.26,
        hint: "Level 8: Precision Gothic Starburst! Tighten position & angle before Enter.",
        tide: { cycles: true, cycleDuration: 5.2, ebbForce: { x: 132, y: -38 }, floodForce: { x: -148, y: 42 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 180, y: 250, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1020, y: 250, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 615, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Emerald Kite", axisId: "axis-1", shape: "kite", palette: "emerald",
            targetA: { x: cx - 125, y: cy - 160, angle: 0.8 },
            spawnA: { x: 220, y: 135, angle: -0.2 }, spawnB: { x: 980, y: 135, angle: 2.3 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Ruby Lancet", axisId: "axis-2", shape: "lancet", palette: "ruby",
            targetA: { x: cx - 195, y: cy + 55, angle: -0.1 },
            spawnA: { x: 170, y: 390, angle: 0.6 }, spawnB: { x: 890, y: 485, angle: -2.0 },
            bobbinsA: [1, 3], bobbinsB: [2, 3], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Sapphire Petal", axisId: "axis-3", shape: "petal", palette: "sapphire",
            targetA: { x: cx + 110, y: cy + 55, angle: 3.0 },
            spawnA: { x: 1020, y: 390, angle: 2.2 }, spawnB: { x: 310, y: 495, angle: 0.4 },
            bobbinsA: [2, 3], bobbinsB: [1, 3], restLength: 125, maxLength: 205
          },
          {
            pairId: 4, name: "Amethyst Diamond", axisId: "axis-1", shape: "diamond", palette: "amethyst",
            targetA: { x: cx - 115, y: cy + 155, angle: -1.1 },
            spawnA: { x: 425, y: 605, angle: -0.3 }, spawnB: { x: 775, y: 605, angle: -2.4 },
            bobbinsA: [3], bobbinsB: [3], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    if (levelNum === 9) {
      // Level 9: Tempest Loom (3 misaligned offset axes, 5 pairs = 10 shards!)
      const axes = [
        { id: "axis-1", label: "AXIS I (+14°)", origin: { x: cx - 24, y: cy }, angle: Math.PI / 2 + 0.24, color: "#f5c45e" },
        { id: "axis-2", label: "AXIS II (-42°)", origin: { x: cx + 24, y: cy }, angle: Math.PI / 2 - 0.73, color: "#4ce0d2" },
        { id: "axis-3", label: "AXIS III (HORIZ)", origin: { x: cx, y: cy - 18 }, angle: 0.1, color: "#c084fc" }
      ];
      return {
        levelNumber: 9,
        title: "9 / 10 — Tempest Loom",
        roseCenter: { x: cx, y: cy },
        roseRadius: 275,
        petals: 16,
        spoolMax: 1380,
        posTolerance: 24,
        rotTolerance: 0.26,
        hint: "Level 9: 5 symmetrical seams in a surging tempest! Plan bobbin paths carefully.",
        tide: { cycles: true, cycleDuration: 4.9, ebbForce: { x: 138, y: 44 }, floodForce: { x: -154, y: -48 } },
        axes,
        bobbins: [
          { id: 1, label: "Bobbin 1", x: 175, y: 245, radius: 22, color: "#f5c45e" },
          { id: 2, label: "Bobbin 2", x: 1025, y: 245, radius: 22, color: "#4ce0d2" },
          { id: 3, label: "Bobbin 3", x: 600, y: 615, radius: 22, color: "#c084fc" }
        ],
        bridgeThreads: [[1, 2], [2, 3], [3, 1]],
        shards: buildSymmetricPairs(axes, [
          {
            pairId: 1, name: "Sapphire Kite", axisId: "axis-1", shape: "kite", palette: "sapphire",
            targetA: { x: cx - 155, y: cy - 140, angle: 0.7 },
            spawnA: { x: 190, y: 130, angle: -0.2 }, spawnB: { x: 960, y: 195, angle: 2.4 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 2, name: "Ruby Petal", axisId: "axis-2", shape: "petal", palette: "ruby",
            targetA: { x: cx - 185, y: cy + 50, angle: -0.1 },
            spawnA: { x: 165, y: 380, angle: 0.5 }, spawnB: { x: 940, y: 130, angle: 2.0 },
            bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 3, name: "Amber Lancet", axisId: "axis-3", shape: "lancet", palette: "amber",
            targetA: { x: cx + 165, y: cy + 135, angle: 2.8 },
            spawnA: { x: 1025, y: 455, angle: 2.2 }, spawnB: { x: 1020, y: 315, angle: -2.4 },
            bobbinsA: [2, 3], bobbinsB: [2], restLength: 125, maxLength: 205
          },
          {
            pairId: 4, name: "Emerald Diamond", axisId: "axis-1", shape: "diamond", palette: "emerald",
            targetA: { x: cx - 100, y: cy + 25, angle: -0.8 },
            spawnA: { x: 255, y: 575, angle: 0.2 }, spawnB: { x: 775, y: 575, angle: -2.1 },
            bobbinsA: [1, 3], bobbinsB: [3], restLength: 125, maxLength: 205
          },
          {
            pairId: 5, name: "Teal Kite", axisId: "axis-2", shape: "kite", palette: "teal",
            targetA: { x: cx + 10, y: cy + 195, angle: -1.4 },
            spawnA: { x: 520, y: 605, angle: -0.3 }, spawnB: { x: 430, y: 130, angle: 1.0 },
            bobbinsA: [3], bobbinsB: [1], restLength: 125, maxLength: 205
          }
        ])
      };
    }

    // Level 10: Grand Cathedral Finale (3 grand oblique axes, 5 pairs = 10 shards, fierce rapid tides)
    const axes = [
      { id: "axis-1", label: "AXIS I (+15°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 0.26, color: "#f5c45e" },
      { id: "axis-2", label: "AXIS II (-45°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 - 0.785, color: "#4ce0d2" },
      { id: "axis-3", label: "AXIS III (+75°)", origin: { x: cx, y: cy }, angle: Math.PI / 2 + 1.31, color: "#c084fc" }
    ];
    return {
      levelNumber: 10,
      title: "10 / 10 — Grand Finale",
      roseCenter: { x: cx, y: cy },
      roseRadius: 276,
      petals: 18,
      spoolMax: 1450,
      posTolerance: 24,
      rotTolerance: 0.25,
      hint: "Final Stage: Restore the 18-petal Grand Rose Window before your spool runs dry!",
      tide: { cycles: true, cycleDuration: 4.6, ebbForce: { x: 145, y: -45 }, floodForce: { x: -160, y: 50 } },
      axes,
      bobbins: [
        { id: 1, label: "Bobbin 1", x: 175, y: 245, radius: 22, color: "#f5c45e" },
        { id: 2, label: "Bobbin 2", x: 1025, y: 245, radius: 22, color: "#4ce0d2" },
        { id: 3, label: "Bobbin 3", x: 600, y: 615, radius: 22, color: "#c084fc" }
      ],
      bridgeThreads: [[1, 2], [2, 3], [3, 1]],
      shards: buildSymmetricPairs(axes, [
        {
          pairId: 1, name: "Amber Lancet", axisId: "axis-1", shape: "lancet", palette: "amber",
          targetA: { x: cx - 155, y: cy - 145, angle: 0.65 },
          spawnA: { x: 180, y: 130, angle: -0.2 }, spawnB: { x: 960, y: 190, angle: 2.4 },
          bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
        },
        {
          pairId: 2, name: "Sapphire Petal", axisId: "axis-2", shape: "petal", palette: "sapphire",
          targetA: { x: cx - 205, y: cy + 55, angle: -0.2 },
          spawnA: { x: 170, y: 405, angle: 0.5 }, spawnB: { x: 895, y: 135, angle: 2.0 },
          bobbinsA: [1], bobbinsB: [2], restLength: 125, maxLength: 205
        },
        {
          pairId: 3, name: "Ruby Kite", axisId: "axis-3", shape: "kite", palette: "ruby",
          targetA: { x: cx - 25, y: cy - 210, angle: 1.2 },
          spawnA: { x: 450, y: 125, angle: 0.1 }, spawnB: { x: 650, y: 585, angle: -1.5 },
          bobbinsA: [1], bobbinsB: [3], restLength: 125, maxLength: 205
        },
        {
          pairId: 4, name: "Emerald Diamond", axisId: "axis-1", shape: "diamond", palette: "emerald",
          targetA: { x: cx - 85, y: cy + 45, angle: -0.9 },
          spawnA: { x: 265, y: 580, angle: 0.2 }, spawnB: { x: 810, y: 575, angle: -2.1 },
          bobbinsA: [1, 3], bobbinsB: [2, 3], restLength: 125, maxLength: 205
        },
        {
          pairId: 5, name: "Amethyst Lancet", axisId: "axis-3", shape: "lancet", palette: "amethyst",
          targetA: { x: cx + 115, y: cy - 70, angle: 2.75 },
          spawnA: { x: 1020, y: 455, angle: 2.1 }, spawnB: { x: 1015, y: 315, angle: -2.4 },
          bobbinsA: [2, 3], bobbinsB: [2], restLength: 125, maxLength: 205
        }
      ])
    };
  }

  // =========================================================================
  // MAIN GAME ENGINE
  // =========================================================================
  class SymmetryShardGame {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.sfx = new SoundFX();

      // DOM References
      this.dom = {
        hudLevel: document.getElementById("hud-level"),
        hudScore: document.getElementById("hud-score"),
        hudSeams: document.getElementById("hud-seams"),
        hudSpoolText: document.getElementById("hud-spool-text"),
        hudSpoolBar: document.getElementById("hud-spool-bar"),
        tideBadge: document.getElementById("tide-indicator"),
        tideArrow: document.getElementById("tide-arrow"),
        hudTide: document.getElementById("hud-tide"),
        hudTideBar: document.getElementById("hud-tide-bar"),
        hudShard: document.getElementById("hud-shard"),
        hudBobbin: document.getElementById("hud-bobbin"),
        hudFocus: document.getElementById("hud-focus"),
        hudSymmetry: document.getElementById("hud-symmetry"),
        feedback: document.getElementById("feedback-banner"),
        btnPause: document.getElementById("btn-pause"),
        btnRestart: document.getElementById("btn-restart"),
        overlays: {
          start: document.getElementById("overlay-start"),
          pause: document.getElementById("overlay-pause"),
          levelComplete: document.getElementById("overlay-level-complete"),
          gameOver: document.getElementById("overlay-gameover"),
          victory: document.getElementById("overlay-victory")
        },
        btnStartGame: document.getElementById("btn-start-game"),
        btnStartL2: document.getElementById("btn-start-level2"),
        levelSelectGrid: document.getElementById("level-select-grid"),
        btnResume: document.getElementById("btn-resume"),
        btnPauseRestart: document.getElementById("btn-pause-restart"),
        btnPauseMenu: document.getElementById("btn-pause-menu"),
        btnNextLevel: document.getElementById("btn-next-level"),
        btnReplayL1: document.getElementById("btn-replay-l1"),
        btnLcMenu: document.getElementById("btn-lc-menu"),
        levelCompleteTitle: document.getElementById("level-complete-title"),
        levelCompleteDesc: document.getElementById("level-complete-desc"),
        btnGameOverRestart: document.getElementById("btn-gameover-restart"),
        btnGameOverMenu: document.getElementById("btn-gameover-menu"),
        btnVictoryReplay: document.getElementById("btn-victory-replay"),
        btnVictoryL2: document.getElementById("btn-victory-l2"),
        lcScore: document.getElementById("lc-score"),
        lcSeams: document.getElementById("lc-seams"),
        lcSpool: document.getElementById("lc-spool"),
        goLevel: document.getElementById("go-level"),
        goSeams: document.getElementById("go-seams"),
        goScore: document.getElementById("go-score"),
        vicScore: document.getElementById("vic-score"),
        vicSeams: document.getElementById("vic-seams"),
        vicSpool: document.getElementById("vic-spool")
      };

      // Persistent Progression across 10 levels
      this.maxUnlockedLevel = 1;
      this.unlockedLevel2 = false;
      this.completedLevels = new Set();
      this.carryScore = 0;

      // Runtime State
      this.screenState = "START"; // START | PLAYING | PAUSED | LEVEL_COMPLETE | GAME_OVER | VICTORY
      this.currentLevelNum = 1;
      this.level = null;
      this.score = 0;
      this.spoolRemaining = 0;
      this.completedSeams = 0;
      this.totalSeams = 0;
      this.seams = []; // { pairId, shardAId, shardBId, axisId, completed, glowTimer }

      this.bobbins = [];
      this.shards = [];
      this.threads = [];
      this.particles = [];
      this.tideMotes = [];

      // Selection & Input State
      this.selectedShardId = null;
      this.activeBobbinId = 1;
      this.controlFocus = "BOBBIN"; // BOBBIN | SHARD
      this.keys = new Set();
      this.reelBurstTimer = 0;
      this.pointer = {
        down: false,
        x: 0,
        y: 0,
        dragShardId: null,
        dragBobbinId: null
      };

      // Tide Simulation
      this.tideState = "EBB"; // EBB | FLOOD
      this.tideTimer = 0;
      this.currentForce = { x: 0, y: 0 };

      // Visual & Feedback Timers
      this.globalTime = 0;
      this.feedbackTimer = 0;
      this.screenShake = 0;
      this.lastFrameTime = performance.now();

      this.initTideMotes();
      this.loadLevel(1, false);
      this.bindEvents();
      this.showOverlay("start");
      requestAnimationFrame((ts) => this.loop(ts));
    }

    initTideMotes() {
      this.tideMotes = [];
      for (let i = 0; i < 65; i++) {
        this.tideMotes.push({
          x: Math.random() * CANVAS_W,
          y: Math.random() * CANVAS_H,
          len: 18 + Math.random() * 28,
          speedMul: 0.7 + Math.random() * 0.65,
          alpha: 0.14 + Math.random() * 0.24
        });
      }
    }

    loadLevel(levelNum, resetCarryScore = false) {
      if (resetCarryScore) {
        this.carryScore = 0;
      }
      this.currentLevelNum = levelNum;
      this.level = buildLevelConfig(levelNum);
      this.score = this.carryScore;
      this.spoolRemaining = this.level.spoolMax;
      this.completedSeams = 0;

      // Initialize Bobbins
      this.bobbins = this.level.bobbins.map((b) => ({
        ...b,
        vx: 0,
        vy: 0,
        spinAngle: 0,
        reeling: false,
        pulseGlow: 0
      }));

      // Initialize Shards
      this.shards = this.level.shards.map((s) => ({
        ...s,
        vx: 0,
        vy: 0,
        angVel: 0,
        radius: 28,
        locked: false,
        invalidFlash: 0,
        lockFlash: 0,
        isNearTarget: false,
        distToTarget: 999,
        angleToTarget: 999
      }));

      // Build Threads (Bobbin -> Shard)
      this.threads = [];
      for (const shard of this.shards) {
        for (const bid of shard.bobbinIds) {
          this.threads.push({
            bobbinId: bid,
            shardId: shard.id,
            restLength: shard.restLength,
            maxLength: shard.maxLength,
            tension: 0,
            currentLength: 0
          });
        }
      }

      // Build Seams (Symmetrical Pairs)
      const pairMap = new Map();
      for (const s of this.shards) {
        if (!pairMap.has(s.pairId)) pairMap.set(s.pairId, []);
        pairMap.get(s.pairId).push(s);
      }
      this.seams = [];
      for (const [pairId, pairShards] of pairMap.entries()) {
        if (pairShards.length === 2) {
          this.seams.push({
            pairId,
            shardAId: pairShards[0].id,
            shardBId: pairShards[1].id,
            axisId: pairShards[0].axisId,
            completed: false,
            glowTimer: 0
          });
        }
      }
      this.totalSeams = this.seams.length;

      // Reset Selection & Tide
      this.selectedShardId = this.shards[0] ? this.shards[0].id : null;
      this.activeBobbinId = this.bobbins[0] ? this.bobbins[0].id : 1;
      this.controlFocus = "BOBBIN";
      this.keys.clear();
      this.reelBurstTimer = 0;
      this.pointer.down = false;
      this.pointer.dragShardId = null;
      this.pointer.dragBobbinId = null;
      this.particles = [];

      this.tideState = "EBB";
      this.tideTimer = 0;
      this.currentForce = { ...this.level.tide.ebbForce };
      this.screenShake = 0;
      this.hideFeedback();
      this.updateHUD();
    }

    // =========================================================================
    // INPUT & UI EVENTS
    // =========================================================================
    bindEvents() {
      window.addEventListener("keydown", (e) => this.handleKeyDown(e));
      window.addEventListener("keyup", (e) => this.handleKeyUp(e));

      this.canvas.addEventListener("mousedown", (e) => this.handlePointerDown(e));
      window.addEventListener("mousemove", (e) => this.handlePointerMove(e));
      window.addEventListener("mouseup", () => this.handlePointerUp());

      // Touch support for responsive play
      this.canvas.addEventListener("touchstart", (e) => {
        if (e.touches.length > 0) {
          e.preventDefault();
          this.handlePointerDown(e.touches[0]);
        }
      }, { passive: false });
      window.addEventListener("touchmove", (e) => {
        if (this.pointer.down && e.touches.length > 0) {
          e.preventDefault();
          this.handlePointerMove(e.touches[0]);
        }
      }, { passive: false });
      window.addEventListener("touchend", () => this.handlePointerUp());

      // HUD & Modal Buttons
      this.dom.btnStartGame.addEventListener("click", () => {
        this.sfx.ensure();
        this.startLevel(1, true);
      });
      this.dom.btnStartL2.addEventListener("click", () => {
        if (this.maxUnlockedLevel < 2) return;
        this.sfx.ensure();
        this.startLevel(this.maxUnlockedLevel, false);
      });
      this.dom.btnPause.addEventListener("click", () => this.togglePause());
      this.dom.btnResume.addEventListener("click", () => this.togglePause());
      this.dom.btnRestart.addEventListener("click", () => this.restartCurrentLevel());
      this.dom.btnPauseRestart.addEventListener("click", () => this.restartCurrentLevel());
      this.dom.btnPauseMenu.addEventListener("click", () => this.returnToMenu());
      this.dom.btnNextLevel.addEventListener("click", () => {
        const nextNum = Math.min(TOTAL_LEVELS, this.currentLevelNum + 1);
        this.carryScore = this.score;
        this.startLevel(nextNum, false);
      });
      this.dom.btnReplayL1.addEventListener("click", () => {
        this.startLevel(this.currentLevelNum, this.currentLevelNum === 1);
      });
      this.dom.btnLcMenu.addEventListener("click", () => this.returnToMenu());
      this.dom.btnGameOverRestart.addEventListener("click", () => this.restartCurrentLevel());
      this.dom.btnGameOverMenu.addEventListener("click", () => this.returnToMenu());
      this.dom.btnVictoryReplay.addEventListener("click", () => this.startLevel(1, true));
      this.dom.btnVictoryL2.addEventListener("click", () => this.startLevel(TOTAL_LEVELS, false));
    }

    returnToMenu() {
      this.loadLevel(1, true);
      this.screenState = "START";
      this.showOverlay("start");
    }

    startLevel(levelNum, resetCarry) {
      this.loadLevel(levelNum, resetCarry);
      this.screenState = "PLAYING";
      this.showOverlay(null);
      this.showFeedback(this.level.hint, "info", 3.4);
    }

    restartCurrentLevel() {
      this.loadLevel(this.currentLevelNum, this.currentLevelNum === 1);
      this.screenState = "PLAYING";
      this.showOverlay(null);
      this.showFeedback(`Level ${this.currentLevelNum} restarted`, "info", 1.8);
    }

    togglePause() {
      if (this.screenState === "PLAYING") {
        this.screenState = "PAUSED";
        this.keys.clear();
        this.showOverlay("pause");
      } else if (this.screenState === "PAUSED") {
        this.screenState = "PLAYING";
        this.showOverlay(null);
      }
    }

    renderLevelSelector() {
      const grid = this.dom.levelSelectGrid;
      if (!grid) return;
      grid.innerHTML = "";
      for (const meta of LEVEL_SUMMARIES) {
        const isUnlocked = meta.num <= this.maxUnlockedLevel;
        const isDone = this.completedLevels.has(meta.num);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `level-tile ${isDone ? "completed" : isUnlocked ? "unlocked" : "locked"}`;
        btn.disabled = !isUnlocked;
        btn.dataset.level = String(meta.num);
        btn.title = isUnlocked
          ? `Play Level ${meta.num}: ${meta.fullName}`
          : `Complete Level ${meta.num - 1} to unlock`;
        btn.innerHTML = `
          <span class="level-tile-num">LVL ${meta.num}</span>
          <span class="level-tile-name">${meta.shortName}</span>
          <span class="level-tile-badge">${isDone ? "★ Restored" : isUnlocked ? "Play" : "Locked"}</span>
        `;
        btn.addEventListener("click", () => {
          if (!isUnlocked) return;
          this.sfx.ensure();
          this.startLevel(meta.num, meta.num === 1);
        });
        grid.appendChild(btn);
      }
    }

    showOverlay(name) {
      Object.entries(this.dom.overlays).forEach(([key, el]) => {
        el.classList.toggle("active", key === name);
      });
      if (name === "start") {
        this.renderLevelSelector();
        if (this.maxUnlockedLevel >= 2) {
          const meta = LEVEL_SUMMARIES[this.maxUnlockedLevel - 1];
          this.dom.btnStartL2.disabled = false;
          this.dom.btnStartL2.textContent = `Continue Level ${meta.num}: ${meta.fullName}`;
        } else {
          this.dom.btnStartL2.disabled = true;
          this.dom.btnStartL2.textContent = "Level 2: Tidal Symmetry (Locked)";
        }
      }
    }

    canvasCoords(clientEvt) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientEvt.clientX - rect.left) / rect.width) * CANVAS_W,
        y: ((clientEvt.clientY - rect.top) / rect.height) * CANVAS_H
      };
    }

    handlePointerDown(evt) {
      if (this.screenState !== "PLAYING") return;
      this.sfx.ensure();
      const pt = this.canvasCoords(evt);
      this.pointer.down = true;
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
      this.pointer.dragShardId = null;
      this.pointer.dragBobbinId = null;

      // Check Shard hit first (unlocked shards prioritized)
      for (let i = this.shards.length - 1; i >= 0; i--) {
        const s = this.shards[i];
        if (dist(pt, s) <= s.radius + 10) {
          this.selectedShardId = s.id;
          this.controlFocus = "SHARD";
          if (!s.locked) {
            this.pointer.dragShardId = s.id;
          }
          this.sfx.select();
          this.updateHUD();
          return;
        }
      }

      // Check Bobbin hit
      for (const b of this.bobbins) {
        if (dist(pt, b) <= b.radius + 14) {
          this.activeBobbinId = b.id;
          this.controlFocus = "BOBBIN";
          this.pointer.dragBobbinId = b.id;
          this.sfx.select();
          this.updateHUD();
          return;
        }
      }
    }

    handlePointerMove(evt) {
      if (!this.pointer.down) return;
      const pt = this.canvasCoords(evt);
      this.pointer.x = pt.x;
      this.pointer.y = pt.y;
    }

    handlePointerUp() {
      this.pointer.down = false;
      this.pointer.dragShardId = null;
      this.pointer.dragBobbinId = null;
    }

    handleKeyDown(e) {
      const code = e.code;

      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code) &&
        this.screenState === "PLAYING"
      ) {
        e.preventDefault();
      }

      if (code === "KeyP") {
        if (this.screenState === "PLAYING" || this.screenState === "PAUSED") {
          this.togglePause();
        }
        return;
      }

      if (code === "KeyR") {
        if (this.screenState !== "START") {
          this.restartCurrentLevel();
        }
        return;
      }

      if (this.screenState !== "PLAYING") return;
      this.sfx.ensure();

      this.keys.add(code);

      // Select Bobbin Nodes 1 / 2 / 3
      if (code === "Digit1" || code === "Digit2" || code === "Digit3") {
        const num = Number(code.replace("Digit", ""));
        if (this.bobbins.some((b) => b.id === num)) {
          this.activeBobbinId = num;
          this.controlFocus = "BOBBIN";
          this.sfx.select();
          this.updateHUD();
        }
      }

      // Space activates bobbin movement burst + hold
      if (code === "Space") {
        this.reelBurstTimer = 0.45;
      }

      // Tab cycles unlocked shards conveniently
      if (code === "Tab") {
        e.preventDefault();
        const unlocked = this.shards.filter((s) => !s.locked);
        if (unlocked.length > 0) {
          const idx = unlocked.findIndex((s) => s.id === this.selectedShardId);
          const next = unlocked[(idx + 1) % unlocked.length];
          this.selectedShardId = next.id;
          this.controlFocus = "SHARD";
          this.sfx.select();
          this.updateHUD();
        }
      }

      // Enter confirms shard alignment
      if (code === "Enter") {
        e.preventDefault();
        this.attemptConfirmAlignment();
      }
    }

    handleKeyUp(e) {
      this.keys.delete(e.code);
    }

    // =========================================================================
    // ALIGNMENT CONFIRMATION & SEAM COMPLETION
    // =========================================================================
    attemptConfirmAlignment() {
      const shard = this.getSelectedShard();
      if (!shard) return;

      if (shard.locked) {
        const nextUnlocked = this.shards.find((s) => !s.locked);
        if (nextUnlocked) {
          this.selectedShardId = nextUnlocked.id;
          this.updateHUD();
        }
        return;
      }

      this.evaluateShardAlignment(shard);

      if (shard.isNearTarget) {
        // Lock shard cleanly into rose window lead came
        shard.locked = true;
        shard.x = shard.target.x;
        shard.y = shard.target.y;
        shard.angle = shard.target.angle;
        shard.vx = 0;
        shard.vy = 0;
        shard.angVel = 0;
        shard.lockFlash = 1.0;

        this.score += 120;
        this.spawnSparkles(shard.x, shard.y, GLASS_COLORS[shard.palette].light, 18);

        // Check partner seam completion
        const partner = this.shards.find((s) => s.id === shard.partnerId);
        const seam = this.seams.find((sm) => sm.pairId === shard.pairId);

        if (partner && partner.locked && seam && !seam.completed) {
          seam.completed = true;
          seam.glowTimer = 1.0;
          this.completedSeams += 1;
          this.score += 250;
          this.sfx.seamComplete();

          const axis = this.level.axes.find((a) => a.id === seam.axisId);
          if (axis) {
            const mid = {
              x: (shard.x + partner.x) * 0.5,
              y: (shard.y + partner.y) * 0.5
            };
            this.spawnSparkles(mid.x, mid.y, "#fde68a", 28);
          }

          this.showFeedback(
            `Symmetrical Seam ${this.completedSeams} / ${this.totalSeams} Restored! (+370 pts)`,
            "success",
            2.4
          );

          // Select next unlocked shard
          const next = this.shards.find((s) => !s.locked);
          if (next) this.selectedShardId = next.id;

          this.checkWinCondition();
        } else {
          this.sfx.lockShard();
          this.showFeedback(
            `${shard.name} locked! Now align ${partner ? partner.name : "mirrored shard"}.`,
            "success",
            2.2
          );
          if (partner && !partner.locked) {
            this.selectedShardId = partner.id;
          }
        }
      } else {
        // Invalid placement feedback
        shard.invalidFlash = 1.0;
        this.screenShake = 6;
        this.sfx.invalid();
        const px = Math.round(shard.distToTarget);
        const deg = Math.round((shard.angleToTarget * 180) / Math.PI);
        this.showFeedback(
          `Invalid Placement: ${px}px off target, ${deg}° off angle`,
          "error",
          2.0
        );
      }

      this.updateHUD();
    }

    checkWinCondition() {
      if (this.completedSeams < this.totalSeams) return;

      const spoolBonus = Math.round(this.spoolRemaining * 0.5);
      this.score += spoolBonus;
      this.completedLevels.add(this.currentLevelNum);

      if (this.currentLevelNum < TOTAL_LEVELS) {
        const nextNum = this.currentLevelNum + 1;
        this.maxUnlockedLevel = Math.max(this.maxUnlockedLevel, nextNum);
        this.unlockedLevel2 = this.maxUnlockedLevel >= 2;
        this.carryScore = this.score;
        this.screenState = "LEVEL_COMPLETE";

        const nextMeta = LEVEL_SUMMARIES[nextNum - 1];
        this.dom.levelCompleteTitle.textContent = `Level ${this.currentLevelNum} Restored!`;
        this.dom.levelCompleteDesc.textContent = `Every symmetrical seam gleams in the workshop light. Level ${nextNum} (${nextMeta.fullName}) is now unlocked!`;
        this.dom.btnNextLevel.textContent = `Start Level ${nextNum}: ${nextMeta.fullName}`;
        this.dom.btnReplayL1.textContent = `Replay Level ${this.currentLevelNum}`;
        this.dom.lcScore.textContent = String(this.score);
        this.dom.lcSeams.textContent = `${this.completedSeams} / ${this.totalSeams}`;
        this.dom.lcSpool.textContent = `${Math.round(this.spoolRemaining)}`;
        this.sfx.victory();
        this.showOverlay("levelComplete");
      } else {
        this.screenState = "VICTORY";
        this.dom.vicScore.textContent = String(this.score);
        this.dom.vicSeams.textContent = `${this.completedSeams} / ${this.totalSeams}`;
        this.dom.vicSpool.textContent = `${Math.round(this.spoolRemaining)}`;
        this.sfx.victory();
        this.showOverlay("victory");
      }
      this.updateHUD();
    }

    triggerGameOver() {
      if (this.screenState !== "PLAYING") return;
      this.spoolRemaining = 0;
      this.screenState = "GAME_OVER";
      this.dom.goLevel.textContent = String(this.currentLevelNum);
      this.dom.goSeams.textContent = `${this.completedSeams} / ${this.totalSeams}`;
      this.dom.goScore.textContent = String(this.score);
      this.sfx.gameOver();
      this.showOverlay("gameOver");
      this.updateHUD();
    }

    // =========================================================================
    // SIMULATION STEP
    // =========================================================================
    loop(now) {
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(rawDt, 0.033);

      if (this.screenState === "PLAYING") {
        this.update(dt);
      } else {
        // Keep ambient visual animations subtly alive
        this.globalTime += dt;
        this.updateParticles(dt);
        this.updateTideMotes(dt);
      }

      this.render();
      requestAnimationFrame((ts) => this.loop(ts));
    }

    update(dt) {
      this.globalTime += dt;
      if (this.feedbackTimer > 0) {
        this.feedbackTimer -= dt;
        if (this.feedbackTimer <= 0) this.hideFeedback();
      }
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 24);
      }
      if (this.reelBurstTimer > 0) {
        this.reelBurstTimer = Math.max(0, this.reelBurstTimer - dt);
      }

      this.updateTide(dt);
      this.updateControlsAndBobbins(dt);
      this.updateShardsAndThreads(dt);
      this.resolveShardCollisions();
      this.updateParticles(dt);
      this.updateTideMotes(dt);

      // Evaluate symmetry status for all shards
      for (const s of this.shards) {
        this.evaluateShardAlignment(s);
        if (s.invalidFlash > 0) s.invalidFlash = Math.max(0, s.invalidFlash - dt * 2.2);
        if (s.lockFlash > 0) s.lockFlash = Math.max(0, s.lockFlash - dt * 1.4);
      }

      for (const sm of this.seams) {
        if (sm.glowTimer > 0) sm.glowTimer = Math.max(0, sm.glowTimer - dt * 0.8);
      }

      if (this.spoolRemaining <= 0 && this.completedSeams < this.totalSeams) {
        this.triggerGameOver();
        return;
      }

      this.updateHUD();
    }

    updateTide(dt) {
      const cfg = this.level.tide;
      if (!cfg.cycles) {
        this.tideState = "EBB";
        this.currentForce = { ...cfg.ebbForce };
        return;
      }

      this.tideTimer += dt;
      if (this.tideTimer >= cfg.cycleDuration) {
        this.tideTimer -= cfg.cycleDuration;
        this.tideState = this.tideState === "EBB" ? "FLOOD" : "EBB";
        this.sfx.tideShift(this.tideState === "FLOOD");
        this.showFeedback(
          this.tideState === "FLOOD"
            ? "Tide Reversed: FLOOD Surge Pushing Northwest!"
            : "Tide Reversed: EBB Current Flowing Southeast!",
          "info",
          2.0
        );
      }

      const targetForce = this.tideState === "EBB" ? cfg.ebbForce : cfg.floodForce;
      // Smooth wave oscillation + transition blend
      const wave = 1 + 0.14 * Math.sin(this.globalTime * 2.2);
      this.currentForce.x = lerp(this.currentForce.x, targetForce.x * wave, dt * 3.5);
      this.currentForce.y = lerp(this.currentForce.y, targetForce.y * wave, dt * 3.5);
    }

    updateControlsAndBobbins(dt) {
      const activeBobbin = this.getActiveBobbin();
      const selectedShard = this.getSelectedShard();

      // Input directional vector (WASD + Up/Down Arrows, plus Left/Right Arrows if Bobbin focus?
      // Wait: Left/Right Arrows rotate selected shard per spec, while WASD moves in all 4 directions!)
      let moveX = 0;
      let moveY = 0;
      if (this.keys.has("KeyA")) moveX -= 1;
      if (this.keys.has("KeyD")) moveX += 1;
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveY -= 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveY += 1;

      const mag = Math.hypot(moveX, moveY);
      if (mag > 0) {
        moveX /= mag;
        moveY /= mag;
      }

      // Rotate selected shard with Left / Right Arrow (and Q / E convenience)
      let rotDir = 0;
      if (this.keys.has("ArrowLeft") || this.keys.has("KeyQ")) rotDir -= 1;
      if (this.keys.has("ArrowRight") || this.keys.has("KeyE")) rotDir += 1;

      if (selectedShard && !selectedShard.locked && rotDir !== 0) {
        selectedShard.angVel += rotDir * 7.8 * dt;
      }

      // Determine active bobbin reeling state (Space held or burst)
      const isReeling = this.keys.has("Space") || this.reelBurstTimer > 0;
      for (const b of this.bobbins) {
        b.reeling = isReeling && activeBobbin && b.id === activeBobbin.id;
      }

      // Bobbin movement via keyboard (when in BOBBIN focus) or pointer drag
      const bobbinAccel = 760;
      for (const b of this.bobbins) {
        let ax = 0;
        let ay = 0;

        if (this.controlFocus === "BOBBIN" && activeBobbin && b.id === activeBobbin.id && mag > 0) {
          ax += moveX * bobbinAccel;
          ay += moveY * bobbinAccel;
        }

        if (this.pointer.down && this.pointer.dragBobbinId === b.id) {
          const dx = this.pointer.x - b.x;
          const dy = this.pointer.y - b.y;
          ax += clamp(dx * 8, -720, 720);
          ay += clamp(dy * 8, -720, 720);
        }

        // Subtle bridge-thread coupling between bobbins
        for (const [id1, id2] of this.level.bridgeThreads) {
          if (id1 === b.id || id2 === b.id) {
            const otherId = id1 === b.id ? id2 : id1;
            const other = this.bobbins.find((ob) => ob.id === otherId);
            if (other) {
              const d = dist(b, other);
              if (d > 920) {
                const ux = (other.x - b.x) / d;
                const uy = (other.y - b.y) / d;
                ax += ux * (d - 920) * 1.6;
                ay += uy * (d - 920) * 1.6;
              }
            }
          }
        }

        b.vx = (b.vx + ax * dt) * Math.exp(-5.5 * dt);
        b.vy = (b.vy + ay * dt) * Math.exp(-5.5 * dt);

        const prevX = b.x;
        const prevY = b.y;
        b.x = clamp(b.x + b.vx * dt, PLAYFIELD.minX + 10, PLAYFIELD.maxX - 10);
        b.y = clamp(b.y + b.vy * dt, PLAYFIELD.minY + 10, PLAYFIELD.maxY - 10);

        const movedDist = Math.hypot(b.x - prevX, b.y - prevY);
        if (movedDist > 0.15) {
          // Moving bobbins consumes spool thread proportional to travel
          this.consumeSpool(movedDist * 0.15);
          b.spinAngle += movedDist * 0.09;
        }

        if (b.reeling) {
          b.spinAngle += 9.5 * dt;
          b.pulseGlow = Math.min(1, b.pulseGlow + dt * 5);
          this.consumeSpool(16 * dt);
          this.sfx.reelTick();
        } else {
          b.pulseGlow = Math.max(0, b.pulseGlow - dt * 4);
        }
      }

      // Shard direct keyboard nudge (when in SHARD focus)
      if (this.controlFocus === "SHARD" && selectedShard && !selectedShard.locked && mag > 0) {
        const nudgeForce = 260; // Gentle workshop nudge; cannot overpower taut threads alone
        selectedShard.vx += moveX * nudgeForce * dt;
        selectedShard.vy += moveY * nudgeForce * dt;
      }
    }

    consumeSpool(amount) {
      if (amount <= 0) return;
      this.spoolRemaining = Math.max(0, this.spoolRemaining - amount);
    }

    updateShardsAndThreads(dt) {
      // Reset per-frame thread measurements
      for (const s of this.shards) {
        if (s.locked) continue;

        let fx = this.currentForce.x;
        let fy = this.currentForce.y;

        // Mouse drag applies a capped workshop-caliper force (cannot bypass bobbin tethers!)
        if (this.pointer.down && this.pointer.dragShardId === s.id) {
          const dx = this.pointer.x - s.x;
          const dy = this.pointer.y - s.y;
          const d = Math.hypot(dx, dy);
          if (d > 2) {
            const maxDragForce = 285;
            const pull = Math.min(maxDragForce, d * 5.2);
            fx += (dx / d) * pull;
            fy += (dy / d) * pull;
          }
        }

        // Apply tension from all threads attached to this shard
        const attachedThreads = this.threads.filter((t) => t.shardId === s.id);
        for (const th of attachedThreads) {
          const b = this.bobbins.find((bob) => bob.id === th.bobbinId);
          if (!b) continue;

          const dx = b.x - s.x;
          const dy = b.y - s.y;
          const d = Math.hypot(dx, dy);
          th.currentLength = d;

          const ux = d > 0.001 ? dx / d : 0;
          const uy = d > 0.001 ? dy / d : 0;

          // Effective rest length shortens when the connected bobbin is actively reeling!
          const effectiveRest = b.reeling ? th.restLength * 0.42 : th.restLength;

          if (d > effectiveRest) {
            const stretch = d - effectiveRest;
            const springK = b.reeling ? 6.2 : 3.9;
            let tensionForce = stretch * springK;

            // Strong elastic tether barrier beyond maxLength so player MUST position bobbins
            if (d > th.maxLength) {
              const over = d - th.maxLength;
              tensionForce += over * 13.5;
            }

            fx += ux * tensionForce;
            fy += uy * tensionForce;
            th.tension = clamp((d - effectiveRest) / Math.max(1, th.maxLength - effectiveRest), 0, 1.4);
          } else {
            th.tension = 0;
          }

          // Active bobbin reel impulse along thread
          if (b.reeling && d > 28) {
            const reelPull = 330;
            fx += ux * reelPull;
            fy += uy * reelPull;
            th.tension = Math.max(th.tension, 0.72);
          }
        }

        // Integrate velocity & angular velocity with glass-in-water damping
        s.vx = (s.vx + fx * dt) * Math.exp(-3.1 * dt);
        s.vy = (s.vy + fy * dt) * Math.exp(-3.1 * dt);
        s.angVel *= Math.exp(-7.5 * dt);

        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.angle = normalizeAngle(s.angle + s.angVel * dt);

        // Boundary collision detection
        const minX = PLAYFIELD.minX + s.radius;
        const maxX = PLAYFIELD.maxX - s.radius;
        const minY = PLAYFIELD.minY + s.radius;
        const maxY = PLAYFIELD.maxY - s.radius;

        if (s.x < minX) {
          s.x = minX;
          s.vx = Math.abs(s.vx) * 0.5;
        } else if (s.x > maxX) {
          s.x = maxX;
          s.vx = -Math.abs(s.vx) * 0.5;
        }
        if (s.y < minY) {
          s.y = minY;
          s.vy = Math.abs(s.vy) * 0.5;
        } else if (s.y > maxY) {
          s.y = maxY;
          s.vy = -Math.abs(s.vy) * 0.5;
        }
      }

      // Update thread length telemetry even for locked shards
      for (const th of this.threads) {
        const s = this.shards.find((sh) => sh.id === th.shardId);
        const b = this.bobbins.find((bob) => bob.id === th.bobbinId);
        if (s && b) {
          th.currentLength = dist(s, b);
          if (s.locked) th.tension = 0.18;
        }
      }
    }

    resolveShardCollisions() {
      for (let i = 0; i < this.shards.length; i++) {
        for (let j = i + 1; j < this.shards.length; j++) {
          const a = this.shards[i];
          const b = this.shards[j];
          // Locked shards sit recessed inside the window frame; collide loose shards against each other
          if (a.locked || b.locked) continue;

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius - 4;

          if (d < minDist && d > 0.001) {
            const nx = dx / d;
            const ny = dy / d;
            const overlap = minDist - d;

            a.x -= nx * overlap * 0.5;
            a.y -= ny * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.y += ny * overlap * 0.5;

            // Elastic impulse along normal
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const restitution = 0.55;
              const jImpulse = -(1 + restitution) * velAlongNormal;
              a.vx -= jImpulse * 0.5 * nx;
              a.vy -= jImpulse * 0.5 * ny;
              b.vx += jImpulse * 0.5 * nx;
              b.vy += jImpulse * 0.5 * ny;
              if (Math.abs(velAlongNormal) > 35) {
                this.sfx.clink();
                this.spawnSparkles((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, "#e0f2fe", 6);
              }
            }
          }
        }
      }
    }

    evaluateShardAlignment(shard) {
      shard.distToTarget = dist(shard, shard.target);
      shard.angleToTarget = angleDiff(shard.angle, shard.target.angle);
      shard.isNearTarget =
        !shard.locked &&
        shard.distToTarget <= this.level.posTolerance &&
        shard.angleToTarget <= this.level.rotTolerance;
    }

    // =========================================================================
    // PARTICLES & FEEDBACK
    // =========================================================================
    spawnSparkles(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 30 + Math.random() * 130;
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.45 + Math.random() * 0.45,
          maxLife: 0.9,
          size: 2 + Math.random() * 3.5,
          color
        });
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.95;
        p.vy *= 0.95;
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    }

    updateTideMotes(dt) {
      const fx = this.currentForce.x;
      const fy = this.currentForce.y;
      const fMag = Math.hypot(fx, fy) || 1;
      const speedBase = 24 + fMag * 1.15;
      const ux = fx / fMag;
      const uy = fy / fMag;

      for (const m of this.tideMotes) {
        m.x += ux * speedBase * m.speedMul * dt;
        m.y += uy * speedBase * m.speedMul * dt;
        if (m.x > CANVAS_W + 40) m.x = -40;
        if (m.x < -40) m.x = CANVAS_W + 40;
        if (m.y > CANVAS_H + 40) m.y = -40;
        if (m.y < -40) m.y = CANVAS_H + 40;
      }
    }

    showFeedback(text, kind = "info", duration = 2.0) {
      this.dom.feedback.textContent = text;
      this.dom.feedback.className = `feedback-banner ${kind}`;
      this.feedbackTimer = duration;
    }

    hideFeedback() {
      this.dom.feedback.classList.add("hidden");
    }

    // =========================================================================
    // HUD UPDATES
    // =========================================================================
    getSelectedShard() {
      return this.shards.find((s) => s.id === this.selectedShardId) || null;
    }

    getActiveBobbin() {
      return this.bobbins.find((b) => b.id === this.activeBobbinId) || null;
    }

    updateHUD() {
      if (!this.level) return;

      this.dom.hudLevel.textContent = this.level.title;
      this.dom.hudScore.textContent = String(this.score);
      this.dom.hudSeams.textContent = `${this.completedSeams} / ${this.totalSeams}`;

      const pct = clamp((this.spoolRemaining / this.level.spoolMax) * 100, 0, 100);
      this.dom.hudSpoolText.textContent = `${Math.ceil(this.spoolRemaining)} / ${this.level.spoolMax}`;
      this.dom.hudSpoolBar.style.width = `${pct.toFixed(1)}%`;
      this.dom.hudSpoolBar.classList.toggle("low", pct < 22);

      // Tide HUD
      const isFlood = this.tideState === "FLOOD";
      this.dom.tideBadge.classList.toggle("tide-flood", isFlood);
      this.dom.tideArrow.textContent = isFlood ? "↖" : "↘";
      this.dom.hudTide.textContent = this.level.tide.cycles
        ? isFlood
          ? "FLOOD SURGE"
          : "EBB FLOW"
        : "CALM EBB";

      const cyclePct = this.level.tide.cycles
        ? (this.tideTimer / this.level.tide.cycleDuration) * 100
        : 0;
      this.dom.hudTideBar.style.width = `${cyclePct.toFixed(1)}%`;

      // Selection & Symmetry Status
      const selShard = this.getSelectedShard();
      const actBobbin = this.getActiveBobbin();

      this.dom.hudShard.textContent = selShard
        ? `${selShard.id} — ${selShard.name}${selShard.locked ? " (Locked)" : ""}`
        : "None";

      this.dom.hudBobbin.textContent = actBobbin
        ? `${actBobbin.label}${actBobbin.reeling ? " (REELING)" : " (Ready)"}`
        : "None";

      this.dom.hudFocus.textContent =
        this.controlFocus === "BOBBIN"
          ? `Bobbin ${this.activeBobbinId} (WASD Moves, Space Reels)`
          : `Shard ${this.selectedShardId} (Drag/WASD Nudge, ←/→ Rotate)`;

      this.dom.hudSymmetry.className = "hud-value";
      if (this.completedSeams >= this.totalSeams) {
        this.dom.hudSymmetry.textContent = "All Symmetrical Seams Complete!";
        this.dom.hudSymmetry.classList.add("status-complete");
      } else if (selShard) {
        if (selShard.locked) {
          this.dom.hudSymmetry.textContent = "Shard Locked — Select partner shard (Tab / Click)";
          this.dom.hudSymmetry.classList.add("status-complete");
        } else if (selShard.isNearTarget) {
          this.dom.hudSymmetry.textContent = "ALIGNED! Press ENTER to Lock & Solder Seam";
          this.dom.hudSymmetry.classList.add("status-aligned");
        } else {
          const px = Math.round(selShard.distToTarget);
          const deg = Math.round((selShard.angleToTarget * 180) / Math.PI);
          this.dom.hudSymmetry.textContent = `Offset: ${px}px, ${deg}° — Steer with Bobbin + Space, rotate ←/→`;
          if (selShard.invalidFlash > 0) {
            this.dom.hudSymmetry.classList.add("status-error");
          }
        }
      }
    }

    // =========================================================================
    // CANVAS RENDERING
    // =========================================================================
    render() {
      const ctx = this.ctx;
      ctx.save();

      if (this.screenShake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * this.screenShake,
          (Math.random() - 0.5) * this.screenShake
        );
      }

      this.drawWorkshopBackground(ctx);
      this.drawTideCurrents(ctx);
      this.drawRoseWindow(ctx);
      this.drawSymmetryAxes(ctx);
      this.drawTargetSlots(ctx);
      this.drawSeams(ctx);
      this.drawBridgeThreads(ctx);
      this.drawShardThreads(ctx);
      this.drawShards(ctx);
      this.drawBobbins(ctx);
      this.drawParticles(ctx);

      ctx.restore();
    }

    drawWorkshopBackground(ctx) {
      // Deep stained-glass workshop chamber
      const bgGrad = ctx.createRadialGradient(600, 360, 40, 600, 360, 740);
      bgGrad.addColorStop(0, "#122745");
      bgGrad.addColorStop(0.55, "#0b182d");
      bgGrad.addColorStop(1, "#050b16");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle workshop stone grid & brass frame border
      ctx.strokeStyle = "rgba(148, 197, 255, 0.05)";
      ctx.lineWidth = 1;
      for (let x = 70; x <= 1130; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 65);
        ctx.lineTo(x, 655);
        ctx.stroke();
      }
      for (let y = 65; y <= 655; y += 60) {
        ctx.beginPath();
        ctx.moveTo(70, y);
        ctx.lineTo(1130, y);
        ctx.stroke();
      }

      // Workshop Playfield Frame
      ctx.strokeStyle = "rgba(201, 154, 73, 0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        PLAYFIELD.minX,
        PLAYFIELD.minY,
        PLAYFIELD.maxX - PLAYFIELD.minX,
        PLAYFIELD.maxY - PLAYFIELD.minY
      );
    }

    drawTideCurrents(ctx) {
      const isFlood = this.tideState === "FLOOD";
      const fx = this.currentForce.x;
      const fy = this.currentForce.y;
      const fMag = Math.hypot(fx, fy) || 1;
      const ux = fx / fMag;
      const uy = fy / fMag;

      // Ambient water wash tint
      ctx.save();
      const wash = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
      if (isFlood) {
        wash.addColorStop(0, "rgba(129, 140, 248, 0.09)");
        wash.addColorStop(1, "rgba(56, 189, 248, 0.03)");
      } else {
        wash.addColorStop(0, "rgba(56, 189, 248, 0.03)");
        wash.addColorStop(1, "rgba(56, 189, 248, 0.09)");
      }
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Animated current streaks & chevrons
      ctx.lineCap = "round";
      for (const m of this.tideMotes) {
        ctx.strokeStyle = isFlood
          ? `rgba(165, 180, 252, ${m.alpha})`
          : `rgba(103, 232, 249, ${m.alpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - ux * m.len, m.y - uy * m.len);
        ctx.stroke();
      }

      // Corner current direction glyphs
      const angle = Math.atan2(uy, ux);
      const glyphSpots = [
        { x: 118, y: 108 },
        { x: 1082, y: 108 },
        { x: 118, y: 612 },
        { x: 1082, y: 612 }
      ];
      for (const gs of glyphSpots) {
        ctx.save();
        ctx.translate(gs.x, gs.y);
        ctx.rotate(angle);
        ctx.strokeStyle = isFlood ? "rgba(129, 140, 248, 0.45)" : "rgba(56, 189, 248, 0.4)";
        ctx.lineWidth = 2.2;
        for (let k = -1; k <= 1; k++) {
          const offset = ((this.globalTime * 22) % 16) + k * 14 - 8;
          ctx.beginPath();
          ctx.moveTo(offset - 6, -6);
          ctx.lineTo(offset + 2, 0);
          ctx.lineTo(offset - 6, 6);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    drawRoseWindow(ctx) {
      const { x: cx, y: cy } = this.level.roseCenter;
      const R = this.level.roseRadius;
      const petals = this.level.petals;

      ctx.save();

      // Backlit cathedral glow behind the rose window
      const glow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.15);
      glow.addColorStop(0, "rgba(245, 196, 94, 0.14)");
      glow.addColorStop(0.55, "rgba(56, 189, 248, 0.08)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Outer stone/lead casing ring
      ctx.beginPath();
      ctx.arc(cx, cy, R + 12, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8, 14, 26, 0.72)";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#5c4d35";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(201, 154, 73, 0.7)";
      ctx.stroke();

      // Inner stained-glass tracery rings
      [0.36, 0.68, 0.88].forEach((ratio, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, R * ratio, 0, Math.PI * 2);
        ctx.lineWidth = idx === 1 ? 2.2 : 1.4;
        ctx.strokeStyle = "rgba(186, 230, 253, 0.16)";
        ctx.stroke();
      });

      // Radial gothic petals & mullions
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2;
        const aNext = ((i + 0.5) / petals) * Math.PI * 2;

        // Mullion spoke
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (R * 0.16), cy + Math.sin(a) * (R * 0.16));
        ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(186, 230, 253, 0.14)";
        ctx.stroke();

        // Decorative outer trefoil arch
        const arcX = cx + Math.cos(aNext) * (R * 0.82);
        const arcY = cy + Math.sin(aNext) * (R * 0.82);
        ctx.beginPath();
        ctx.arc(arcX, arcY, R * 0.14, 0, Math.PI * 2);
        ctx.fillStyle =
          i % 2 === 0 ? "rgba(56, 189, 248, 0.06)" : "rgba(245, 196, 94, 0.06)";
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
        ctx.stroke();
      }

      // Central Rosette Medallion
      const progress = this.totalSeams > 0 ? this.completedSeams / this.totalSeams : 0;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(245, 196, 94, ${0.12 + progress * 0.28})`;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = progress >= 1 ? "#fde68a" : "rgba(201, 154, 73, 0.65)";
      ctx.stroke();

      ctx.restore();
    }

    drawSymmetryAxes(ctx) {
      const selShard = this.getSelectedShard();
      const R = this.level.roseRadius + 34;

      for (const axis of this.level.axes) {
        const isActiveAxis = selShard && selShard.axisId === axis.id;
        const ux = Math.cos(axis.angle);
        const uy = Math.sin(axis.angle);

        ctx.save();
        ctx.setLineDash([10, 7]);
        ctx.lineDashOffset = -this.globalTime * 18;
        ctx.beginPath();
        ctx.moveTo(axis.origin.x - ux * R, axis.origin.y - uy * R);
        ctx.lineTo(axis.origin.x + ux * R, axis.origin.y + uy * R);
        ctx.lineWidth = isActiveAxis ? 3 : 1.8;
        ctx.strokeStyle = axis.color;
        ctx.globalAlpha = isActiveAxis ? 0.9 : 0.45;
        ctx.stroke();
        ctx.setLineDash([]);

        // Label at axis end
        const lx = axis.origin.x - ux * (R + 18);
        const ly = axis.origin.y - uy * (R + 18);
        ctx.globalAlpha = isActiveAxis ? 1 : 0.7;
        ctx.fillStyle = axis.color;
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(axis.label, lx, ly);
        ctx.restore();
      }
    }

    drawTargetSlots(ctx) {
      const selShard = this.getSelectedShard();

      for (const s of this.shards) {
        if (s.locked) continue;

        const isSelected = selShard && selShard.id === s.id;
        const isPartnerOfSelected = selShard && selShard.partnerId === s.id;
        const pal = GLASS_COLORS[s.palette];

        ctx.save();
        ctx.translate(s.target.x, s.target.y);
        ctx.rotate(s.target.angle);

        const poly = SHARD_SHAPES[s.shape];
        ctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();

        if (s.isNearTarget) {
          ctx.fillStyle = "rgba(253, 230, 138, 0.28)";
          ctx.strokeStyle = "#fde68a";
          ctx.lineWidth = 3;
        } else if (isSelected) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
          ctx.strokeStyle = pal.light;
          ctx.lineWidth = 2.4;
          ctx.setLineDash([5, 4]);
        } else if (isPartnerOfSelected) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
          ctx.strokeStyle = "rgba(245, 196, 94, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 5]);
        } else {
          ctx.fillStyle = "rgba(255, 255, 255, 0.025)";
          ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 5]);
        }

        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        // Orientation tip marker inside target slot
        ctx.beginPath();
        ctx.moveTo(poly[0].x - 4, 0);
        ctx.lineTo(poly[0].x - 16, -6);
        ctx.lineTo(poly[0].x - 16, 6);
        ctx.closePath();
        ctx.fillStyle = s.isNearTarget ? "#fde68a" : isSelected ? pal.light : "rgba(255,255,255,0.28)";
        ctx.fill();

        ctx.restore();

        // Draw target label / readiness badge for selected shard
        if (isSelected) {
          ctx.save();
          ctx.font = "700 11px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          if (s.isNearTarget) {
            ctx.fillStyle = "#fde68a";
            ctx.fillText("ALIGNED — PRESS ENTER", s.target.x, s.target.y - 34);
          } else {
            ctx.fillStyle = pal.light;
            ctx.fillText(`TARGET ${s.id}`, s.target.x, s.target.y - 32);
          }
          ctx.restore();
        }
      }

      // Live Mirror Reflection Ghost across Symmetry Axis when dragging/moving selected shard
      if (selShard && !selShard.locked) {
        const axis = this.level.axes.find((a) => a.id === selShard.axisId);
        if (axis) {
          const mirrorPos = reflectPointAcrossAxis(selShard, axis.origin, axis.angle);
          const mirrorAng = reflectAngleAcrossAxis(selShard.angle, axis.angle);
          ctx.save();
          ctx.translate(mirrorPos.x, mirrorPos.y);
          ctx.rotate(mirrorAng);
          const poly = SHARD_SHAPES[selShard.shape];
          ctx.beginPath();
          poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath();
          ctx.strokeStyle = "rgba(245, 196, 94, 0.32)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 4]);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    drawSeams(ctx) {
      for (const sm of this.seams) {
        if (!sm.completed) continue;
        const a = this.shards.find((s) => s.id === sm.shardAId);
        const b = this.shards.find((s) => s.id === sm.shardBId);
        const axis = this.level.axes.find((ax) => ax.id === sm.axisId);
        if (!a || !b || !axis) continue;

        // Compute intersection midpoint on symmetry axis for elegant glowing arc
        const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
        const pulse = 0.65 + 0.35 * Math.sin(this.globalTime * 4 + sm.pairId);

        ctx.save();
        ctx.shadowColor = "#fde68a";
        ctx.shadowBlur = 16 + sm.glowTimer * 20;
        ctx.strokeStyle = `rgba(253, 230, 138, ${0.7 + pulse * 0.3})`;
        ctx.lineWidth = 3.5 + sm.glowTimer * 3;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mid.x, mid.y - 18, b.x, b.y);
        ctx.stroke();

        // Soldered symmetry node on axis
        ctx.beginPath();
        ctx.arc(mid.x, mid.y, 6 + sm.glowTimer * 4, 0, Math.PI * 2);
        ctx.fillStyle = "#fffbeb";
        ctx.fill();
        ctx.restore();
      }
    }

    drawBridgeThreads(ctx) {
      for (const [id1, id2] of this.level.bridgeThreads) {
        const b1 = this.bobbins.find((b) => b.id === id1);
        const b2 = this.bobbins.find((b) => b.id === id2);
        if (!b1 || !b2) continue;

        ctx.save();
        ctx.strokeStyle = "rgba(148, 197, 255, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawShardThreads(ctx) {
      for (const th of this.threads) {
        const b = this.bobbins.find((bob) => bob.id === th.bobbinId);
        const s = this.shards.find((sh) => sh.id === th.shardId);
        if (!b || !s) continue;

        ctx.save();
        if (s.locked) {
          ctx.strokeStyle = "rgba(245, 196, 94, 0.2)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        // Color transitions from aqua (slack) -> gold (taut) -> coral (max tether!)
        const t = th.tension;
        let strokeColor = "rgba(76, 224, 210, 0.72)";
        if (b.reeling) {
          strokeColor = "#fde68a";
        } else if (t > 0.92) {
          strokeColor = "#f87171";
        } else if (t > 0.45) {
          strokeColor = "#fbbf24";
        }

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = b.reeling ? 3.2 : 1.8 + t * 1.4;
        if (b.reeling || t > 0.85) {
          ctx.shadowColor = strokeColor;
          ctx.shadowBlur = 10;
        }

        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        if (t < 0.15 && !b.reeling) {
          // Gentle slack catenary sag
          const midX = (b.x + s.x) * 0.5;
          const midY = (b.y + s.y) * 0.5 + 16;
          ctx.quadraticCurveTo(midX, midY, s.x, s.y);
        } else {
          ctx.lineTo(s.x, s.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    drawShards(ctx) {
      const ordered = [...this.shards].sort((a, b) => Number(b.locked) - Number(a.locked));
      for (const s of ordered) {
        const pal = GLASS_COLORS[s.palette];
        const poly = SHARD_SHAPES[s.shape];
        const isSelected = s.id === this.selectedShardId;

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);

        // Selection or alignment aura
        if (isSelected || s.isNearTarget || s.invalidFlash > 0 || s.lockFlash > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(0, 0, s.radius + 9, 0, Math.PI * 2);
          if (s.invalidFlash > 0) {
            ctx.strokeStyle = `rgba(248, 113, 113, ${s.invalidFlash})`;
            ctx.lineWidth = 4;
          } else if (s.isNearTarget) {
            ctx.strokeStyle = "#fde68a";
            ctx.lineWidth = 3.2;
          } else if (s.lockFlash > 0) {
            ctx.strokeStyle = `rgba(52, 211, 153, ${s.lockFlash})`;
            ctx.lineWidth = 4;
          } else {
            ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
            ctx.lineWidth = 2.2;
            ctx.setLineDash([4, 4]);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Translucent Stained-Glass Gradient Body
        const grad = ctx.createLinearGradient(-28, -22, 32, 22);
        grad.addColorStop(0, pal.light);
        grad.addColorStop(0.5, pal.mid);
        grad.addColorStop(1, pal.dark);

        ctx.beginPath();
        poly.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();

        ctx.shadowColor = s.locked ? "#fde68a" : pal.glow;
        ctx.shadowBlur = s.locked ? 16 : isSelected ? 14 : 7;
        ctx.fillStyle = grad;
        ctx.globalAlpha = s.locked ? 0.94 : 0.84;
        ctx.fill();

        // Lead came border
        ctx.globalAlpha = 1;
        ctx.lineWidth = s.locked ? 3 : 2.2;
        ctx.strokeStyle = s.locked ? "#fde68a" : "#0f172a";
        ctx.stroke();

        // Internal stained-glass facet lines + golden directional tip chevron
        ctx.beginPath();
        ctx.moveTo(poly[0].x * 0.75, 0);
        ctx.lineTo(-14, 0);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(poly[0].x - 3, 0);
        ctx.lineTo(poly[0].x - 14, -5);
        ctx.lineTo(poly[0].x - 14, 5);
        ctx.closePath();
        ctx.fillStyle = "#fef3c7";
        ctx.fill();

        ctx.restore();

        // Upright ID tag
        ctx.save();
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = s.locked ? "#fde68a" : "#e2e8f0";
        ctx.fillText(s.id, s.x, s.y + s.radius + 14);
        ctx.restore();
      }
    }

    drawBobbins(ctx) {
      for (const b of this.bobbins) {
        const isActive = b.id === this.activeBobbinId;

        ctx.save();
        ctx.translate(b.x, b.y);

        // Active selection ring
        if (isActive) {
          ctx.beginPath();
          ctx.arc(0, 0, b.radius + 9 + b.pulseGlow * 5, 0, Math.PI * 2);
          ctx.strokeStyle = b.reeling ? "#fde68a" : b.color;
          ctx.lineWidth = b.reeling ? 3.5 : 2.2;
          ctx.setLineDash(b.reeling ? [] : [5, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Gear teeth rim
        ctx.save();
        ctx.rotate(b.spinAngle);
        const teeth = 10;
        ctx.fillStyle = "#926c35";
        for (let i = 0; i < teeth; i++) {
          ctx.save();
          ctx.rotate((i / teeth) * Math.PI * 2);
          ctx.fillRect(b.radius - 3, -3, 7, 6);
          ctx.restore();
        }

        // Brass spool disc
        const discGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, b.radius);
        discGrad.addColorStop(0, "#fde68a");
        discGrad.addColorStop(0.55, b.color);
        discGrad.addColorStop(1, "#452e11");
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
        ctx.fillStyle = discGrad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#fef08a";
        ctx.stroke();

        // Inner wound thread coils
        ctx.beginPath();
        ctx.arc(0, 0, b.radius * 0.58, 0, Math.PI * 2);
        ctx.fillStyle = "#0f1e36";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#4ce0d2";
        ctx.stroke();
        ctx.restore();

        // Bobbin Node Number
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 13px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(b.id), 0, 1);

        // Label below bobbin
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.fillStyle = isActive ? "#fde68a" : "#94a3b8";
        ctx.fillText(b.reeling ? `BOBBIN ${b.id} [REEL]` : `BOBBIN ${b.id}`, 0, b.radius + 17);

        ctx.restore();
      }
    }

    drawParticles(ctx) {
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // Expose instance for inspection/debugging if needed & boot game
  window.addEventListener("DOMContentLoaded", () => {
    window.__game = new SymmetryShardGame();
  });
})();
