import {
  TAU, MAPS, MAP_BY_ID, SPECIES, ROLES, MODS, PERKS, EVOLUTIONS,
  WAVES, PROTOTYPE_WAVES, RAGE_STAGES, COMBO_TIERS, ACHIEVEMENTS, LORE, MISSIONS,
} from './config.js';
import {
  clamp, lerp, dist, dist2, pick, pickMany, angleDelta, fmtTime, mulberry32, rgba,
} from './utils.js';
import { audio } from './audio.js';
import { music } from './music.js';
import { meta } from './meta.js';
import { LEVELS, segmentsForWall } from './levels.js';

const SAFE_R = 108;
const EXTRACT_R = 96;
const COMBO_TIME = 3.2;

export class Game {
  constructor() {
    this.listeners = {};
    this.phase = 'menu';
    this.mode = 'campaign';
    this.map = MAPS[0];
    this.player = null;
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.texts = [];
    this.rings = [];
    this.slashes = [];
    this.eshots = [];
    this.warnings = [];
    this.allies = [];
    this.caches = [];
    this.supplies = [];
    this.boss = null;
    this.packs = [];
    this.stashOffers = null;
    this.fishRun = 0;
    this.kills = 0;
    this.wave = 1;
    this.waveState = 'fight';
    this.waveTimer = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.extraction = { open: false, progress: 0 };
    this.inSafe = false;
    this.prompt = null;
    this.hitstop = 0;
    this.shake = 0;
    this.glitch = 0;
    this.time = 0;
    this.prototypeT = 0;
    this.directorBudget = 0;
    this.bossSpawned = false;
    this.stats = { hits: 0, crits: 0, heavies: 0, kills: 0, bossKills: 0, caches: 0, packs: 0, allies: 0 };
    this.input = {
      keys: new Set(),
      aim: { x: 600, y: 400 },
      lightHeld: false,
      interactHeld: false,
      touchMode: false,
      move: { x: 0, y: 0, active: false },
    };
    this.interactPressed = false;
    this._rageStage = 0;
    this._comboTier = 0;
    this.achDone = new Set();
    this.comboRewards = new Set();
    this.killWindow = [];
    this.timedFeed = [];
    this.lastFeed = 0;
    this.fogEnabled = true;
    this.autoAim = false;
    this.mapIntroDone = false;
    this.lowHp = false;
    this._alliesCount = 0;
    this._bossShown = false;
    this.sound = true;
    this.runId = 0;
    this.large = false;
    this.world = { w: 1200, h: 800 };
    this.room = { w: 1200, h: 800, cols: 1, rows: 1 };
    this.startRoom = { x: 0, y: 0 };
    this.roomVariants = [];
    this.safeZones = [];
    this.safe = { x: 600, y: 655, r: SAFE_R };
    this.extract = { x: 600, y: 655 };
    this.spawnPoint = { x: 600, y: 655 };
    this.bounds = { x1: 120, y1: 210, x2: 1080, y2: 735 };
    this.obstacles = [];
    this.zones = [];
    this.lights = [];
    this.graffiti = [];
    this.mission = null;
    this.endgameReady = false;
  }

  delay(ms, fn) {
    const id = this.runId;
    setTimeout(() => {
      if (id !== this.runId) return;
      if (this.phase !== 'play' && this.phase !== 'paused' && this.phase !== 'stash') return;
      fn();
    }, ms);
  }

  action(name) {
    if (this.phase === 'paused' || this.phase === 'stash') return;
    switch (name) {
      case 'light': this.lightAttack(false); break;
      case 'heavy': this.heavyAttack(); break;
      case 'dash': this.dash(); break;
      case 'howl': this.howl(); break;
      case 'burrow': this.burrow(); break;
      case 'groom': this.groom(); break;
      case 'flash': this.toggleFlashlight(); break;
      case 'bag': this.openBag(); break;
      default: break;
    }
  }

  on(evt, fn) {
    (this.listeners[evt] ||= []).push(fn);
    return this;
  }

  emit(evt, data) {
    const arr = this.listeners[evt];
    if (arr) for (const fn of arr) fn(data);
  }

  feed(text) {
    this.lastFeed = text;
    this.emit('feed', text);
  }

  toast(text, kind = 'info') {
    this.emit('toast', { text, kind });
  }

  float(text, x, y, opts = {}) {
    this.texts.push({
      text, x, y,
      vy: opts.vy ?? -36,
      life: opts.life ?? 1.0,
      maxLife: opts.life ?? 1.0,
      size: opts.size ?? 22,
      color: opts.color ?? '#d8ff55',
      weight: opts.weight ?? 900,
      rot: opts.rot ?? (Math.random() - 0.5) * 0.24,
      glitch: opts.glitch ?? false,
      wobble: Math.random() * 10,
    });
    if (this.texts.length > 40) this.texts.shift();
  }

  spam(particle) {
    if (this.particles.length > 320) this.particles.shift();
    this.particles.push(particle);
  }

  burst(x, y, color, n = 8, speed = 90, size = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.8);
      this.spam({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.3 + Math.random() * 0.4, maxLife: 0.7,
        size: size * (0.6 + Math.random()), color,
        kind: Math.random() < 0.25 ? 'square' : 'dot', rot: a,
      });
    }
  }

  ring(x, y, maxR, color, width = 5, life = 0.4) {
    this.rings.push({ x, y, r: 8, maxR, color, width, life, maxLife: life });
  }

  slash(x, y, ang, range, color = '#e8ffb0', side = 1) {
    this.slashes.push({ x, y, ang, range, color, life: 0.18, maxLife: 0.18, side });
  }

  glitchHit(v = 0.35) {
    this.glitch = Math.max(this.glitch, v);
  }

  // ==== world construction ==================================================
  buildWorld() {
    const large = this.mode === 'campaign';
    this.large = large;
    this.roomSeed = Math.floor(Math.random() * 1e9);
    const rng = mulberry32((this.roomSeed ^ (this.map.id.length * 2654435761)) >>> 0);
    this.level = null;
    this.walls = [];
    this.obstacles = [];
    this.zones = [];
    this.lights = [];
    this.graffiti = [];
    this.floorZones = [];
    this.floorDecals = [];
    this.roomVariants = [];
    this.caches = [];
    this.supplies = [];
    this.mission = null;
    this.endgameReady = false;
    this.wallStyle = this.wallStyleFor(this.map.id);

    if (!large) {
      this.world = { w: 1200, h: 800 };
      this.room = { w: 1200, h: 800, cols: 1, rows: 1 };
      this.bounds = { ...this.map.bounds };
      this.spawnPoint = { x: this.map.spawn.x, y: this.map.spawn.y };
      this.safeZones = [{ x: this.map.safe.x, y: this.map.safe.y, r: SAFE_R }];
      this.safe = this.safeZones[0];
      this.extract = { x: this.map.extract.x, y: this.map.extract.y };
      this.obstacles = this.map.obstacles.map((o) => ({ ...o }));
      this.zones = (this.map.zones || []).map((z) => ({ ...z }));
      this.lights = (this.map.lights || []).map((l) => ({ ...l }));
      this.graffiti = (this.map.graffiti || []).map((g) => ({ ...g }));
      this.caches = (this.map.caches || []).map((c, i) => ({ ...c, id: i, dug: false, hold: 0 }));
      this.supplies = (this.map.supplies || []).map((s, i) => ({ ...s, id: i, taken: false, bob: Math.random() * 10 }));
      return;
    }

    this.world = { w: 4800, h: 3200 };
    this.room = { w: 4800, h: 3200, cols: 1, rows: 1 };

    const authored = LEVELS[this.map.id];
    if (authored) {
      this.buildAuthoredWorld(authored);
      return;
    }

    this.bounds = { x1: 80, y1: 80, x2: 4720, y2: 3120 };
    this.spawnPoint = { x: 1150 + rng() * 380, y: 1420 + rng() * 260 };
    this.extract = { x: 3620 + rng() * 500, y: 1980 + rng() * 500 };
    this.safeZones = [
      { x: this.spawnPoint.x, y: this.spawnPoint.y, r: SAFE_R },
      { x: this.extract.x, y: this.extract.y, r: SAFE_R * 0.9 },
    ];
    this.safe = this.safeZones[0];

    this.buildFloor(rng);
    this.buildWallStructures(rng);
    this.buildLongWalls(rng);
    this.buildLargeObstacles(rng);
    this.buildLargeLights(rng);
    this.buildLargeZones(rng);
    this.buildGraffiti(rng);
    this.buildMissionMarkers(rng);
    this.buildLoot(rng);
  }

  buildAuthoredWorld(level) {
    this.level = level;
    this.world = { w: 4800, h: 3200 };
    this.room = { w: 4800, h: 3200, cols: 1, rows: 1 };
    this.startRoom = { x: 0, y: 0 };
    this.bounds = { ...level.bounds };
    this.spawnPoint = { ...level.spawn };
    this.extract = { ...level.extract };
    this.safeZones = [
      { x: level.safe.x, y: level.safe.y, r: SAFE_R },
      { x: level.extract.x, y: level.extract.y, r: SAFE_R * 0.9 },
    ];
    this.safe = this.safeZones[0];
    this.areas = level.areas || [];
    this.walls = (level.walls || []).map((w) => ({ ...w }));
    this.obstacles = [];
    this.floorZones = [];
    this.floorDecals = [];
    this.physRects = [];
    this.flowField = null;
    this.flowTimer = 0;

    // Walls become a chain of soft circle colliders. This keeps the existing
    // enemy steering honest while the artwork can draw a real, thick wall.
    for (const w of this.walls) {
      for (const s of segmentsForWall(w)) {
        const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        if (len < 4) continue;
        const n = Math.max(2, Math.ceil(len / 22));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          this.obstacles.push({
            x: lerp(s.x1, s.x2, t),
            y: lerp(s.y1, s.y2, t),
            r: 23,
            hidden: true,
            wall: true,
          });
        }
      }
    }

    for (const p of level.props || []) {
      if (p.colliders && p.colliders.length) {
        for (const [dx, dy, rr] of p.colliders) {
          this.obstacles.push({
            x: p.x + dx,
            y: p.y + dy,
            r: rr,
            hidden: true,
            prop: p.type,
          });
        }
      } else if (!p.decor && p.r > 0) {
        this.obstacles.push({
          x: p.x,
          y: p.y,
          r: p.r,
          hidden: true,
          prop: p.type,
        });
      }
    }

    this.zones = (level.zones || []).map((z) => ({ ...z }));
    this.lights = [];
    for (const a of this.areas) {
      this.lights.push({
        x: a.x + a.w / 2,
        y: a.y + a.h / 2,
        r: Math.max(a.w, a.h) * 0.48,
        color: a.light || '#d8ff55',
      });
    }
    this.lights.push({ x: this.spawnPoint.x, y: this.spawnPoint.y, r: 220, color: '#9dff9a' });
    this.lights.push({ x: this.extract.x, y: this.extract.y, r: 220, color: '#ffd24a' });
    this.graffiti = (level.annotations || []).map((g) => ({
      x: g.x, y: g.y, text: g.text, rot: g.rot || 0, size: 17, color: 'rgba(216,255,85,0.4)',
    }));

    const def = MISSIONS[this.map.id] || { name: 'СМЕНА', brief: 'Найди метки.', marker: 'МЕТКА' };
    this.mission = {
      ...def,
      total: (level.markers || []).length,
      found: 0,
      complete: false,
      markers: (level.markers || []).map((m, i) => ({
        id: i, x: m.x, y: m.y, taken: false, hold: 0,
        label: m.label || def.marker || 'МЕТКА',
        note: m.note || '',
      })),
    };

    this.caches = (level.caches || []).map((c, i) => ({ ...c, id: i, dug: false, hold: 0 }));
    this.supplies = (level.supplies || []).map((s, i) => ({
      ...s, id: i, taken: false, bob: Math.random() * 10,
    }));
    this.waveSpawns = (level.waveSpawns || []).map((p) => ({ ...p }));
    this.levelNotes = level.annotations || [];
    this.flowWalk = null;
    this.flowNext = null;
    this.flowTimer = 0;
    this.buildObstacleGrid();
    this.endgameReady = false;
  }

  buildObstacleGrid() {
    this.obsCell = 200;
    this.obsGrid = new Map();
    for (const o of this.obstacles) {
      const k = this.obsKey(o.x, o.y);
      let arr = this.obsGrid.get(k);
      if (!arr) { arr = []; this.obsGrid.set(k, arr); }
      arr.push(o);
    }
  }

  obsKey(x, y) {
    return `${Math.floor(x / this.obsCell)},${Math.floor(y / this.obsCell)}`;
  }

  nearObstacles(x, y, rad = 140) {
    if (!this.obsGrid) return this.obstacles;
    const c = this.obsCell;
    const out = [];
    const seen = new Set();
    const x0 = Math.floor((x - rad) / c);
    const x1 = Math.floor((x + rad) / c);
    const y0 = Math.floor((y - rad) / c);
    const y1 = Math.floor((y + rad) / c);
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const arr = this.obsGrid.get(gx + ',' + gy);
        if (!arr) continue;
        for (const o of arr) {
          if (seen.has(o)) continue;
          seen.add(o);
          out.push(o);
        }
      }
    }
    return out;
  }

  isWalkableSpawn(x, y, r = 20) {
    if (x < this.bounds.x1 + r || x > this.bounds.x2 - r) return false;
    if (y < this.bounds.y1 + r || y > this.bounds.y2 - r) return false;
    for (const o of this.nearObstacles(x, y, r + 100)) {
      if (dist(x, y, o.x, o.y) < o.r + r) return false;
    }
    return true;
  }

  buildFlowGrid() {
    const c = 48;
    const cols = Math.ceil(this.world.w / c);
    const rows = Math.ceil(this.world.h / c);
    this.flowCell = c;
    this.flowCols = cols;
    this.flowRows = rows;
    const walk = new Uint8Array(cols * rows);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const x = (gx + 0.5) * c;
        const y = (gy + 0.5) * c;
        if (x < this.bounds.x1 + 16 || x > this.bounds.x2 - 16) continue;
        if (y < this.bounds.y1 + 16 || y > this.bounds.y2 - 16) continue;
        let ok = 1;
        for (const o of this.nearObstacles(x, y, 80)) {
          if (dist2(x, y, o.x, o.y) < (o.r + 20) * (o.r + 20)) { ok = 0; break; }
        }
        walk[gy * cols + gx] = ok;
      }
    }
    this.flowWalk = walk;
    this.flowDist = new Int32Array(cols * rows);
    this.flowNext = new Int32Array(cols * rows);
    this.flowQueue = new Int32Array(cols * rows);
    this.flowTimer = 0;
  }

  updateFlow(dt) {
    if (!this.player || !this.large) return;
    this.flowTimer -= dt;
    if (this.flowTimer > 0) return;
    this.flowTimer = 0.24;
    if (!this.flowWalk) this.buildFlowGrid();
    const cols = this.flowCols;
    const rows = this.flowRows;
    const c = this.flowCell;
    const p = this.player;
    let sgx = clamp(Math.floor(p.x / c), 0, cols - 1);
    let sgy = clamp(Math.floor(p.y / c), 0, rows - 1);
    let start = sgy * cols + sgx;
    if (!this.flowWalk[start]) {
      let found = -1;
      for (let ring = 1; ring <= 4 && found < 0; ring++) {
        for (let oy = -ring; oy <= ring && found < 0; oy++) {
          for (let ox = -ring; ox <= ring; ox++) {
            if (Math.abs(ox) !== ring && Math.abs(oy) !== ring) continue;
            const gx = sgx + ox;
            const gy = sgy + oy;
            if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
            const idx = gy * cols + gx;
            if (this.flowWalk[idx]) { found = idx; break; }
          }
        }
      }
      if (found < 0) return;
      start = found;
    }
    const distA = this.flowDist;
    const nextA = this.flowNext;
    const queue = this.flowQueue;
    distA.fill(-1);
    nextA.fill(-1);
    let head = 0;
    let tail = 0;
    distA[start] = 0;
    nextA[start] = start;
    queue[tail++] = start;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % cols;
      const cd = distA[cur] + 1;
      const neighbors = [];
      if (cx > 0) neighbors.push(cur - 1);
      if (cx < cols - 1) neighbors.push(cur + 1);
      if (cur >= cols) neighbors.push(cur - cols);
      if (cur < cols * (rows - 1)) neighbors.push(cur + cols);
      for (const nb of neighbors) {
        if (!this.flowWalk[nb] || distA[nb] >= 0) continue;
        distA[nb] = cd;
        nextA[nb] = cur;
        queue[tail++] = nb;
      }
    }
  }

  flowDir(x, y) {
    if (!this.flowNext) return null;
    const c = this.flowCell;
    const gx = clamp(Math.floor(x / c), 0, this.flowCols - 1);
    const gy = clamp(Math.floor(y / c), 0, this.flowRows - 1);
    const idx = gy * this.flowCols + gx;
    const ni = this.flowNext[idx];
    if (ni < 0 || ni === idx) return null;
    const nx = (ni % this.flowCols + 0.5) * c;
    const ny = (Math.floor(ni / this.flowCols) + 0.5) * c;
    const dx = nx - x;
    const dy = ny - y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  wallStyleFor(id) {
    const s = {
      warehouse: { type: 'metal', color: '#4e5c57', top: '#84958b', edge: '#27302d' },
      garden: { type: 'hedge', color: '#23432a', top: '#3d6a42', edge: '#142619' },
      aztec: { type: 'stone', color: '#5a5648', top: '#7d7763', edge: '#2f2c25' },
      beach: { type: 'wood', color: '#58452e', top: '#806846', edge: '#2e2418' },
      roof: { type: 'metal', color: '#3e484c', top: '#6d7b80', edge: '#1e2426' },
      metro: { type: 'tile', color: '#495551', top: '#748079', edge: '#242b29' },
      balashikha: { type: 'brick', color: '#4a3a32', top: '#705548', edge: '#261b17' },
    };
    return s[id] || s.warehouse;
  }

  buildFloor(rng) {
    const palettes = {
      warehouse: ['rgba(18,52,46,0.30)', 'rgba(58,38,28,0.22)', 'rgba(8,20,24,0.24)'],
      garden: ['rgba(36,86,44,0.30)', 'rgba(18,52,68,0.26)', 'rgba(86,72,30,0.16)'],
      aztec: ['rgba(66,82,28,0.30)', 'rgba(82,48,20,0.18)', 'rgba(30,52,30,0.22)'],
      beach: ['rgba(96,118,116,0.18)', 'rgba(22,62,82,0.24)', 'rgba(128,100,70,0.12)'],
      roof: ['rgba(96,36,136,0.20)', 'rgba(20,76,78,0.20)', 'rgba(120,60,20,0.12)'],
      metro: ['rgba(28,66,66,0.24)', 'rgba(68,56,28,0.14)', 'rgba(10,22,24,0.24)'],
      balashikha: ['rgba(36,66,62,0.22)', 'rgba(76,56,36,0.18)', 'rgba(18,34,32,0.22)'],
    };
    const pal = palettes[this.map.id] || palettes.warehouse;
    for (let i = 0; i < 9; i++) {
      this.floorZones.push({
        x: 180 + rng() * (this.world.w - 360),
        y: 180 + rng() * (this.world.h - 360),
        rx: 180 + rng() * 320,
        ry: 120 + rng() * 220,
        rot: rng() * Math.PI,
        color: pal[Math.floor(rng() * pal.length)],
      });
    }
    const decalColors = {
      warehouse: ['#2a3b36', '#111d1a', '#4a3a2a', '#a7b8a8'],
      garden: ['#1d3322', '#4f6a32', '#7a5a32', '#3a6a52'],
      aztec: ['#3b4428', '#6f5e38', '#8a3a22', '#25321e'],
      beach: ['#6a7d7c', '#3b5d68', '#b0a07a', '#26383a'],
      roof: ['#3e2a52', '#712e78', '#2a4f52', '#b04a4a'],
      metro: ['#263c3c', '#4d5a50', '#6a5a32', '#122020'],
      balashikha: ['#2e4440', '#5a4632', '#294a44', '#3a2a22'],
    };
    const cols = decalColors[this.map.id] || decalColors.warehouse;
    for (let i = 0; i < 34; i++) {
      const type = ['puddle', 'crack', 'stain', 'moss', 'paint'][Math.floor(rng() * 5)];
      this.floorDecals.push({
        x: 110 + rng() * (this.world.w - 220),
        y: 110 + rng() * (this.world.h - 220),
        rx: 20 + rng() * 100,
        ry: 8 + rng() * 45,
        rot: rng() * Math.PI,
        type,
        color: cols[Math.floor(rng() * cols.length)],
        alpha: 0.12 + rng() * 0.22,
      });
    }
  }

  addWallSegment(x1, y1, x2, y2) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 26) return;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    for (const s of this.safeZones) {
      if (dist(midX, midY, s.x, s.y) < s.r + 80) return;
    }
    if (dist(midX, midY, this.extract.x, this.extract.y) < EXTRACT_R + 90) return;
    const wall = this.wallStyle;
    this.walls.push({ x1, y1, x2, y2, ...wall });
    const n = Math.max(2, Math.ceil(len / 30));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.obstacles.push({
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        r: 20,
        hidden: true,
        wall: true,
      });
    }
  }

  buildWallStructures(rng) {
    const starts = [];
    for (let gy = 0; gy < 3; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        starts.push({
          x: 650 + gx * 1200 + rng() * 380,
          y: 500 + gy * 1000 + rng() * 260,
        });
      }
    }
    for (let i = starts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [starts[i], starts[j]] = [starts[j], starts[i]];
    }

    const placed = [];
    for (const c of starts) {
      if (this.safeZones.some((s) => dist(c.x, c.y, s.x, s.y) < s.r + 560)) continue;
      if (placed.some((p) => dist(c.x, c.y, p.x, p.y) < 620)) continue;
      const kind = ['straight', 'straight', 'L', 'U', 'broken', 'cross'][Math.floor(rng() * 6)];
      const angle = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(rng() * 4)];
      const len = 360 + rng() * 440;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const gap = 110 + rng() * 90;
      if (kind === 'straight') {
        this.addWallSegment(c.x - cos * len / 2, c.y - sin * len / 2, c.x - cos * gap / 2, c.y - sin * gap / 2);
        this.addWallSegment(c.x + cos * gap / 2, c.y + sin * gap / 2, c.x + cos * len / 2, c.y + sin * len / 2);
      } else if (kind === 'broken') {
        for (let k = 0; k < 3; k++) {
          const a = -len / 2 + k * (len / 2.2);
          this.addWallSegment(c.x + cos * a, c.y + sin * a, c.x + cos * (a + len * 0.23), c.y + sin * (a + len * 0.23));
        }
      } else if (kind === 'L') {
        const side = 200 + rng() * 260;
        this.addWallSegment(c.x - cos * len / 2, c.y - sin * len / 2, c.x + cos * len / 2, c.y + sin * len / 2);
        this.addWallSegment(c.x + cos * len / 2, c.y + sin * len / 2, c.x + cos * len / 2 - sin * side, c.y + sin * len / 2 + cos * side);
      } else if (kind === 'U') {
        const side = 170 + rng() * 190;
        this.addWallSegment(c.x - cos * len / 2, c.y - sin * len / 2, c.x + cos * len / 2, c.y + sin * len / 2);
        this.addWallSegment(c.x - cos * len / 2, c.y - sin * len / 2, c.x - cos * len / 2 - sin * side, c.y - sin * len / 2 + cos * side);
        this.addWallSegment(c.x + cos * len / 2, c.y + sin * len / 2, c.x + cos * len / 2 - sin * side, c.y + sin * len / 2 + cos * side);
      } else {
        this.addWallSegment(c.x - cos * len / 2, c.y - sin * len / 2, c.x - cos * gap / 2, c.y - sin * gap / 2);
        this.addWallSegment(c.x + cos * gap / 2, c.y + sin * gap / 2, c.x + cos * len / 2, c.y + sin * len / 2);
        this.addWallSegment(c.x - sin * len / 2, c.y + cos * len / 2, c.x + sin * len / 2, c.y - cos * len / 2);
      }
      placed.push(c);
      if (placed.length >= 12) break;
    }
  }

  buildLongWalls(rng) {
    const verticalX = 1500 + rng() * 700;
    const vGaps = [
      [650 + rng() * 240, 220 + rng() * 120],
      [2100 + rng() * 240, 220 + rng() * 120],
    ];
    let cy = 200;
    for (const [gapStart, gapW] of vGaps) {
      this.addWallSegment(verticalX, cy, verticalX, gapStart);
      cy = gapStart + gapW;
    }
    this.addWallSegment(verticalX, cy, verticalX, 3000);

    const horizontalY = 1450 + rng() * 500;
    const hGaps = [
      [700 + rng() * 220, 240 + rng() * 120],
      [2550 + rng() * 240, 240 + rng() * 120],
      [3850 + rng() * 220, 220 + rng() * 120],
    ];
    let cx = 200;
    for (const [gapStart, gapW] of hGaps) {
      this.addWallSegment(cx, horizontalY, gapStart, horizontalY);
      cx = gapStart + gapW;
    }
    this.addWallSegment(cx, horizontalY, 4600, horizontalY);
  }

  buildLargeObstacles(rng) {
    const baseTypes = [...new Set(this.map.obstacles.filter((o) => !o.hidden).map((o) => o.type || 'crate'))];
    const pools = {
      warehouse: ['crate', 'barrel', 'bench'],
      garden: ['hedge', 'tree', 'stone'],
      aztec: ['pillar', 'stone', 'brazier'],
      beach: ['rock', 'palm', 'barrel'],
      roof: ['ac', 'vent', 'dish'],
      metro: ['pillar', 'bench', 'stone'],
      balashikha: ['garage', 'birch', 'car'],
    };
    const pool = [...new Set([...(pools[this.map.id] || []), ...baseTypes])];
    const cells = 6;
    const cellW = this.world.w / cells;
    const cellH = this.world.h / 4;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const count = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < count; i++) {
          let x = 0;
          let y = 0;
          let ok = false;
          for (let tries = 0; tries < 20; tries++) {
            x = gx * cellW + 80 + rng() * (cellW - 160);
            y = gy * cellH + 80 + rng() * (cellH - 160);
            if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 110)) continue;
            if (dist(x, y, this.extract.x, this.extract.y) < EXTRACT_R + 90) continue;
            if (this.obstacles.some((o) => dist(x, y, o.x, o.y) < o.r + 58)) continue;
            ok = true;
            break;
          }
          if (!ok) continue;
          const type = pool[Math.floor(rng() * pool.length)];
          const rr = type === 'garage' ? 54 : type === 'fountain' ? 60 : type === 'tree' ? 40 : type === 'pillar' ? 32 : type === 'ac' ? 34 : 24;
          this.obstacles.push({ x, y, r: rr, type });
        }
      }
    }
    // a couple of landmarks per location
    const landmarkPool = this.map.obstacles.filter((o) => ['fountain', 'altar', 'garage', 'car', 'dish'].includes(o.type));
    for (let i = 0; i < 3 && landmarkPool.length; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const x = 240 + rng() * (this.world.w - 480);
        const y = 240 + rng() * (this.world.h - 480);
        if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 160)) continue;
        if (dist(x, y, this.extract.x, this.extract.y) < EXTRACT_R + 140) continue;
        if (this.obstacles.some((o) => dist(x, y, o.x, o.y) < o.r + 90)) continue;
        const lm = landmarkPool[Math.floor(rng() * landmarkPool.length)];
        this.obstacles.push({ ...lm, x, y, r: Math.max(40, lm.r || 40) });
        break;
      }
    }
  }

  buildLargeLights(rng) {
    const colors = this.map.lights.map((l) => l.color);
    const cells = 5;
    const cellW = this.world.w / cells;
    const cellH = this.world.h / 4;
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        this.lights.push({
          x: gx * cellW + cellW * (0.25 + rng() * 0.5),
          y: gy * cellH + cellH * (0.25 + rng() * 0.5),
          r: 130 + rng() * 100,
          color: colors[Math.floor(rng() * colors.length)] || '#d8ff55',
        });
      }
    }
    this.lights.push({ x: this.spawnPoint.x, y: this.spawnPoint.y, r: 220, color: '#9dff9a' });
    this.lights.push({ x: this.extract.x, y: this.extract.y, r: 220, color: '#ffd24a' });
  }

  buildLargeZones(rng) {
    const templates = this.map.zones || [];
    for (let i = 0; i < 3 && templates.length; i++) {
      const base = templates[Math.floor(rng() * templates.length)];
      for (let tries = 0; tries < 30; tries++) {
        const x = 200 + rng() * (this.world.w - 400);
        const y = 200 + rng() * (this.world.h - 400);
        if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 180)) continue;
        if (dist(x, y, this.extract.x, this.extract.y) < EXTRACT_R + 160) continue;
        if (this.obstacles.some((o) => dist(x, y, o.x, o.y) < o.r + 100)) continue;
        this.zones.push({ ...base, x, y, r: 80 + rng() * 80 });
        break;
      }
    }
  }

  buildGraffiti(rng) {
    const source = this.map.graffiti || [];
    if (!source.length) return;
    for (let i = 0; i < 12; i++) {
      const g = source[Math.floor(rng() * source.length)];
      this.graffiti.push({
        x: 120 + rng() * (this.world.w - 240),
        y: 120 + rng() * (this.world.h - 240),
        text: g.text,
        rot: -0.25 + rng() * 0.5,
        size: 18 + rng() * 20,
        color: g.color,
      });
    }
  }

  freeSpotWorld(rng, minMarkerDist = 0, markers = []) {
    for (let tries = 0; tries < 200; tries++) {
      const x = 170 + rng() * (this.world.w - 340);
      const y = 170 + rng() * (this.world.h - 340);
      if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 80)) continue;
      if (dist(x, y, this.extract.x, this.extract.y) < EXTRACT_R + 70) continue;
      if (this.obstacles.some((o) => dist(x, y, o.x, o.y) < o.r + 42)) continue;
      if (markers.some((m) => dist(x, y, m.x, m.y) < minMarkerDist)) continue;
      return { x, y };
    }
    return { x: 600, y: 600 };
  }

  buildMissionMarkers(rng) {
    const quadrants = [
      { x1: 200, y1: 200, x2: 2300, y2: 1500 },
      { x1: 2500, y1: 200, x2: 4600, y2: 1500 },
      { x1: 2500, y1: 1700, x2: 4600, y2: 3000 },
      { x1: 200, y1: 1700, x2: 2300, y2: 3000 },
    ];
    const order = [0, 1, 2, 3].sort(() => rng() - 0.5).slice(0, 3);
    const def = MISSIONS[this.map.id] || { name: 'СМЕНА', brief: 'Найди 3 метки', marker: 'МЕТКА' };
    const markers = [];
    for (const qi of order) {
      const q = quadrants[qi];
      let p = null;
      for (let tries = 0; tries < 60; tries++) {
        const x = q.x1 + rng() * (q.x2 - q.x1);
        const y = q.y1 + rng() * (q.y2 - q.y1);
        if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 100)) continue;
        if (dist(x, y, this.extract.x, this.extract.y) < EXTRACT_R + 100) continue;
        if (this.obstacles.some((o) => dist(x, y, o.x, o.y) < o.r + 55)) continue;
        if (markers.some((m) => dist(x, y, m.x, m.y) < 750)) continue;
        p = { x, y };
        break;
      }
      if (p) markers.push({ id: markers.length, x: p.x, y: p.y, taken: false, hold: 0 });
    }
    this.mission = { ...def, total: 3, found: 0, complete: false, markers };
  }

  buildLoot(rng) {
    for (let i = 0; i < 8; i++) {
      const p = this.freeSpotWorld(rng, 600, this.mission ? this.mission.markers : []);
      this.caches.push({ id: i, x: p.x, y: p.y, dug: false, hold: 0 });
    }
    for (let i = 0; i < 10; i++) {
      const p = this.freeSpotWorld(rng, 500, this.mission ? this.mission.markers : []);
      this.supplies.push({
        id: i, x: p.x, y: p.y,
        kind: i % 2 ? 'valerian' : 'milk',
        taken: false, bob: rng() * 10,
      });
    }
  }

  // ==== run lifecycle =======================================================
  start(mode = 'campaign', mapId = 'warehouse') {
    this.mode = mode;
    this.map = MAP_BY_ID[mapId] || MAPS[0];
    this.phase = 'play';
    this.runId++;
    this.time = 0;
    this.hitstop = 0;
    this.shake = 0;
    this.glitch = 0;
    this.enemies = [];
    this.pickups = [];
    this.particles = [];
    this.texts = [];
    this.rings = [];
    this.slashes = [];
    this.eshots = [];
    this.warnings = [];
    this.allies = [];
    this.boss = null;
    this._bossShown = false;
    this.packs = [];
    this.stashOffers = null;
    this.fishRun = 0;
    this.kills = 0;
    this.wave = 1;
    this.waveState = 'fight';
    this.waveTimer = 0;
    this.spawnQueue = [];
    this.spawnTimer = 1.4;
    this.extraction = { open: false, progress: 0 };
    this.inSafe = false;
    this.prompt = null;
    this.prototypeT = 0;
    this.directorBudget = 0;
    this.bossSpawned = false;
    this.stats = { hits: 0, crits: 0, heavies: 0, kills: 0, bossKills: 0, caches: 0, packs: 0, allies: 0 };
    this._rageStage = 0;
    this._comboTier = 0;
    this.achDone = new Set();
    this.comboRewards = new Set();
    this.killWindow = [];
    this.timedFeed = [];
    this.lowHp = false;
    this.autoAim = false;
    this._alliesCount = 0;

    this.buildWorld();
    this.makePlayer();
    this.input.aim.x = this.player.x + 100;
    this.input.aim.y = this.player.y;
    this.syncAllies();

    if (this.mode === 'campaign') {
      meta.visit(this.map.id);
      if (meta.allMapsVisited()) this.unlock('allmaps');
      this.startWave(1, true);
      this.feed(this.map.intro[0]);
      this.timedFeed.push({ at: 11, text: this.map.intro[1] });
      this.feed(`МИССИЯ «${this.mission.name}» · ${this.mission.brief}`);
      this.feed('ЦЕЛЬ: 3 МЕТКИ → 8 ВОЛН → ЭВАКУАЦИЯ.');
    } else {
      this.feed('ПРОТОТИП · 5 МИНУТ · ОДНА АРЕНА · 10 ПЕРКОВ.');
      this.feed(this.map.intro[0]);
      this.timedFeed.push({ at: 9, text: this.map.intro[1] });
      this.timedFeed.push({ at: 170, text: 'ЦЕНТР » Четыре минуты. На складе становится тесно.' });
    }
    this.emit('run-start', { mode: this.mode, map: this.map });
    audio.init();
    audio.setMode('off');
    music.init();
    music.setMuted(audio.muted);
    music.playGame();
    audio.level();
    this.glitchHit(0.6);
  }

  makePlayer() {
    const m = this.map;
    const p = {
      x: this.spawnPoint.x, y: this.spawnPoint.y, r: 15,
      aim: -Math.PI / 2, facing: -Math.PI / 2,
      hp: 100, maxHp: 100, hpShown: 100,
      speed: 238, damage: 24, atkCd: 0, atkRate: 2.55,
      range: 96, arc: 1.85, crit: 0.06, critMult: 2,
      lifesteal: 0, armor: 0, xpMul: 1, dmgMul: 1, atkMul: 1, speedMul: 1,
      level: 1, xp: 0, xpNeed: 10,
      rage: 0, rageIdle: 0, ragePeaked: false, rageCrashT: 0,
      combo: 0, comboT: 0, comboTier: 0,
      heavyCd: 0, dashCd: 0, howlCd: 0, burrowCd: 0, groomCd: 0,
      howlDmg: 45, howlRadius: 195, echo: 0, allyDmg: 12,
      iframe: 0, hurtFlash: 0, slowT: 0, poisonT: 0, poisonTick: 0, stunT: 0,
      valerianT: 0, shield: 0, shieldMax: 40,
      hidden: false, burrowT: 0, groomT: 0, groomHeal: 0,
      flashlight: false, battery: 100,
      nineCharges: 0, nineUsed: false,
      mutations: {}, evolutions: new Set(),
      companions: 0, kills: 0,
      zoneSlow: false, regen: 0, attackAnim: 0, moveAnim: 0,
      dashAnim: 0, howlAnim: 0,
    };
    this.player = p;
    this.recalc(true);
    p.hp = p.maxHp;
    p.hpShown = p.hp;
  }

  recalc(initial = false) {
    const p = this.player;
    if (!p) return;
    const m = p.mutations;
    const e = p.evolutions;
    const campaign = this.mode === 'campaign';
    const perm = (id) => (campaign ? meta.perm(id) : 0);
    const oldMax = p.maxHp;

    p.dmgMul = 1 + 0.2 * (m.blood || 0) + 0.1 * (m.berserk || 0) + perm('dmg') * 0.08 + (e.has('godcat') ? 0.35 : 0);
    p.atkMul = 1 + 0.15 * (m.fast || 0) + 0.1 * (m.berserk || 0);
    p.speedMul = 1 + 0.12 * (m.swift || 0) + 0.05 * (m.adrenaline || 0) + perm('speed') * 0.04;
    p.maxHp = Math.round(100 + 15 * (m.hide || 0) + 25 * (m.nine || 0) + perm('hp') * 10 + (e.has('king') ? 20 : 0));
    p.lifesteal = 2 * (m.vamp || 0) + perm('leech') + (e.has('vampire') ? 2 * (m.vamp || 0) : 0);
    p.crit = Math.min(0.65, 0.06 + 0.1 * (m.crit || 0));
    p.range = 96 * (1 + 0.14 * (m.reach || 0)) + (e.has('storm') ? 30 : 0);
    p.xpMul = 1 + 0.2 * (m.nose || 0) + perm('xp') * 0.06;
    p.armor = Math.min(0.6, 0.12 * (m.armor || 0));
    p.howlDmg = 45 * (1 + 0.3 * (m.howl || 0));
    p.howlRadius = 195 + 55 * (m.wide || 0);
    p.echo = e.has('storm') ? 0.3 : 0;
    p.companions = Math.min(3, (m.companion || 0) + (e.has('king') ? 1 : 0));
    p.allyDmg = 12 * (e.has('king') ? 1.5 : 1);
    p.nineCharges = m.nine || 0;

    if (!initial) {
      const diff = p.maxHp - oldMax;
      p.hp = clamp(p.hp + Math.max(0, diff), 1, p.maxHp);
    }
    p.hp = Math.min(p.hp, p.maxHp);
    this.syncAllies();
  }

  syncAllies() {
    const want = this.player ? this.player.companions : 0;
    if (want === this._alliesCount) return;
    this._alliesCount = want;
    this.allies = [];
    for (let i = 0; i < want; i++) {
      this.allies.push({
        x: this.player.x + Math.cos(i * 2.1) * 46,
        y: this.player.y + Math.sin(i * 2.1) * 46,
        cd: 0.3 + i * 0.22, angle: -Math.PI / 2, anim: Math.random() * 10,
        offset: i * 2.1,
      });
    }
  }

  // ==== update ==============================================================
  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 46);
    this.glitch = Math.max(0, this.glitch - dt * 1.8);
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      this.updateFx(dt * 0.35);
      return;
    }
    if (this.phase !== 'play' || !this.player) {
      this.updateFx(dt);
      return;
    }
    const p = this.player;
    this.time += dt;

    this.updatePlayer(dt);
    this.updateFlow(dt);
    this.updateEnemies(dt);
    this.updateAllies(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateWarnings(dt);
    this.updateDirector(dt);
    this.updateZones(dt);
    this.updateInteract(dt);
    this.updateFx(dt);

    if (p.combo > 0) {
      p.comboT -= dt;
      if (p.comboT <= 0) {
        if (p.combo >= 10) this.feed(`КОМБО ${p.combo} ОБОРВАЛОСЬ.`);
        p.combo = 0;
        p.comboT = 0;
        p.comboTier = 0;
        this.comboRewards.clear();
        this._comboTier = 0;
      }
    }

    if (p.rageCrashT > 0) p.rageCrashT = Math.max(0, p.rageCrashT - dt);
    if (p.rageIdle > 0) p.rageIdle -= dt;
    else if (p.rage > 0) {
      const decay = p.evolutions.has('godcat') ? 4.2 : 7;
      p.rage = Math.max(0, p.rage - decay * dt);
      if (p.rage <= 0 && p.ragePeaked) {
        p.ragePeaked = false;
        p.rageCrashT = 2.8;
        this.feed('CRASH · ЯРОСТЬ ВЫГОРЕЛА');
        this.glitchHit(0.55);
        audio.kill();
      }
    }
    this._rageStage = this.rageStage();

    if (!this.lowHp && p.hp / p.maxHp < 0.28) {
      this.lowHp = true;
      this.feed('ЦЕНТР » Оператор, у тебя всё в крови. Подлечись.');
    } else if (p.hp / p.maxHp > 0.5) this.lowHp = false;

    if (p.companions !== this._alliesCount) this.syncAllies();

    const intensity = clamp(
      0.18 + (p.combo / 30) * 0.42 + (p.rage / 100) * 0.35 + (this.wave / 8) * 0.08,
      0.15, 1
    );
    audio.setIntensity(intensity);
    this.emit('hud', this);
  }

  updatePlayer(dt) {
    const p = this.player;
    const inp = this.input;
    p.atkCd = Math.max(0, p.atkCd - dt);
    p.heavyCd = Math.max(0, p.heavyCd - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.howlCd = Math.max(0, p.howlCd - dt);
    p.burrowCd = Math.max(0, p.burrowCd - dt);
    p.groomCd = Math.max(0, p.groomCd - dt);
    p.iframe = Math.max(0, p.iframe - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt * 3.4);
    p.slowT = Math.max(0, p.slowT - dt);
    p.poisonT = Math.max(0, p.poisonT - dt);
    p.stunT = Math.max(0, p.stunT - dt);
    p.valerianT = Math.max(0, p.valerianT - dt);
    p.attackAnim = Math.max(0, p.attackAnim - dt * 5.5);
    p.dashAnim = Math.max(0, p.dashAnim - dt * 4);
    p.howlAnim = Math.max(0, p.howlAnim - dt * 2.5);
    p.hpShown = lerp(p.hpShown, p.hp, Math.min(1, dt * 8));

    if (p.flashlight) {
      p.battery = Math.max(0, p.battery - dt * 9);
      if (p.battery <= 0) {
        p.flashlight = false;
        this.feed('ФОНАРЬ СЕЛ. КОШАЧЬЕ ЗРЕНИЕ — НАШЕ ВСЁ.');
      }
    } else if (p.battery < 100) {
      p.battery = Math.min(100, p.battery + dt * 7);
    }

    // poison tick
    if (p.poisonT > 0) {
      p.poisonTick -= dt;
      if (p.poisonTick <= 0) {
        p.poisonTick = 0.85;
        this.damagePlayer(4, null, { poison: true });
      }
    }

    if (p.burrowT > 0) {
      p.burrowT -= dt;
      p.hidden = true;
      p.iframe = Math.max(p.iframe, 0.1);
      if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 9 * dt);
      if (p.burrowT <= 0) {
        p.hidden = false;
        p.burrowT = 0;
        this.ring(p.x, p.y, 70, '#c9a76b', 4, 0.4);
        this.burst(p.x, p.y, '#c9a76b', 14, 100, 4);
      }
      this.computeSafe();
      return;
    }
    if (p.groomT > 0) {
      p.groomT -= dt;
      if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 15 * dt);
      if (p.groomT <= 0) {
        this.burst(p.x, p.y, '#ffb3c7', 10, 60, 3);
        this.float('+РАНЫ ЗАЛИЗАНЫ', p.x, p.y - 34, { color: '#ffb3c7', size: 16 });
      }
      this.computeSafe();
      return;
    }
    if (p.stunT > 0) {
      this.computeSafe();
      return;
    }
    if (p.hidden) p.hidden = false;

    // aim
    const ax = inp.aim.x;
    const ay = inp.aim.y;
    p.aim = Math.atan2(ay - p.y, ax - p.x);
    p.facing = p.aim;

    // movement
    let mx = 0;
    let my = 0;
    const k = inp.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (inp.move.active) {
      mx += inp.move.x;
      my += inp.move.y;
    }
    const mag = Math.hypot(mx, my);
    if (mag > 0.01) {
      mx /= mag;
      my /= mag;
      p.moveAnim += dt * 10;
    } else p.moveAnim += dt * 2;
    const rageSpeed = 1 + p.rage * 0.0022;
    const zoneMul = p.zoneSlow ? 0.56 : 1;
    const slowMul = p.slowT > 0 ? 0.55 : 1;
    const valMul = p.valerianT > 0 ? 1.15 : 1;
    let speed = p.speed * p.speedMul * rageSpeed * zoneMul * slowMul * valMul;
    if (p.rageCrashT > 0) speed *= 0.86;
    if (this.inSafe) speed *= 0.75;
    if (mag > 0.01) this.moveCircle(p, mx * speed * dt, my * speed * dt, false);

    // auto attack while holding
    if (inp.lightHeld) this.lightAttack(true);

    // safe regen
    this.computeSafe();
    if (this.inSafe && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 4.5 * dt);
    p.zoneSlow = false;
  }

  computeSafe() {
    const p = this.player;
    this.inSafe = this.safeZones.some((s) => dist2(p.x, p.y, s.x, s.y) < s.r * s.r);
  }

  // ==== attacks =============================================================
  rageStage() {
    const r = this.player ? this.player.rage : 0;
    let s = 0;
    for (let i = 0; i < RAGE_STAGES.length; i++) if (r >= RAGE_STAGES[i].at) s = i;
    return s;
  }

  comboMult() {
    return 1 + Math.min(0.5, (this.player ? this.player.combo : 0) * 0.01);
  }

  comboDmg() {
    return 1 + Math.min(0.4, (this.player ? this.player.combo : 0) * 0.008);
  }

  addRage(amount) {
    const p = this.player;
    if (!p || this.phase !== 'play') return;
    const before = this.rageStage();
    const mult = p.rageCrashT > 0 ? 0.55 : 1;
    p.rage = Math.min(100, p.rage + amount * mult);
    p.rageIdle = 3;
    if (p.rage >= 75) p.ragePeaked = true;
    const after = this.rageStage();
    if (after > before) {
      const st = RAGE_STAGES[after];
      this.float(st.name + '!', p.x, p.y - 50, {
        color: st.color, size: after >= 3 ? 40 : 28, glitch: true, life: 1.1,
      });
      this.feed('ЯРОСТЬ: ' + st.name);
      this.glitchHit(0.35 + after * 0.12);
      if (after >= 2) audio.yowl();
      else audio.click();
      this.emit('rage', after);
      if (after >= 3) this.unlock('feral');
      if (after === 4) {
        this.shake = 10;
        this.ring(p.x, p.y, 230, '#ff3d5a', 8, 0.6);
      }
    }
  }

  addCombo(n = 1) {
    const p = this.player;
    if (!p) return;
    p.combo += n;
    p.comboT = COMBO_TIME;
    let tier = 0;
    for (let i = 0; i < COMBO_TIERS.length; i++) if (p.combo >= COMBO_TIERS[i].at) tier = i + 1;
    if (tier > p.comboTier) {
      p.comboTier = tier;
      const t = COMBO_TIERS[tier - 1];
      this.float(`x${t.at} · ${t.name}`, p.x, p.y - 64, { color: t.color, size: 30, glitch: true, life: 1.15 });
      this.feed(`КОМБО x${t.at} · ${t.name}`);
      this.glitchHit(0.3 + tier * 0.1);
      audio.chest();
      this.comboReward(t.at);
      if (t.at >= 25) this.unlock('combo25');
    }
    this._comboTier = tier;
  }

  comboReward(at) {
    if (this.comboRewards.has(at)) return;
    this.comboRewards.add(at);
    const p = this.player;
    if (at === 5) this.dropPickup('medkit', p.x + 42, p.y + 18);
    else if (at === 10) this.dropPickup('rage', p.x - 42, p.y + 18);
    else if (at === 20) {
      this.dropPickup('medkit', p.x + 48, p.y - 20);
      this.dropPickup('rage', p.x - 48, p.y - 20);
    } else if (at === 30) {
      this.dropPickup('bomb', p.x, p.y + 36);
    }
    this.toast('КОМБО-НАГРАДА НА АРЕНЕ', 'combo');
  }

  lightAttack(fromHold = false) {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.hidden || p.groomT > 0 || p.stunT > 0) return;
    if (p.atkCd > 0) return;
    const atk = p.atkMul * (1 + p.rage * 0.003) * (p.valerianT > 0 ? 1.1 : 1);
    p.atkCd = 0.43 / Math.max(0.25, atk);
    p.attackAnim = 1;
    this.slash(p.x, p.y, p.aim, p.range, '#e8ffb0');
    audio.swipe();

    if (this.autoAim || this.input.touchMode) {
      const near = this.nearestEnemy(p.x, p.y, p.range + 80);
      if (near) {
        p.aim = Math.atan2(near.y - p.y, near.x - p.x);
      }
    }
    const hits = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (this.enemyInCone(e, p.x, p.y, p.aim, p.range + e.r, p.arc / 2)) hits.push(e);
    }
    let any = false;
    for (const e of hits) {
      const crit = Math.random() < this.critChance(e);
      const dmg = this.playerDamage(1, crit, false);
      this.hitEnemy(e, dmg, { crit, heavy: false, ang: p.aim });
      any = true;
    }
    if (any) {
      this.hitstop = Math.max(this.hitstop, hits.some((e) => e.dead) ? 0.055 : 0.035);
      this.shake = Math.max(this.shake, 3.2);
      p.iframe = Math.max(p.iframe, 0.06);
    }
    if (p.echo > 0 && any && Math.random() < p.echo) {
      this.delay(120, () => {
        if (this.phase !== 'play' || !this.player) return;
        const pp = this.player;
        this.slash(pp.x, pp.y, pp.aim, pp.range * 0.9, '#9dff9a', -1);
        for (const e of this.enemies.slice()) {
          if (e.dead) continue;
          if (this.enemyInCone(e, pp.x, pp.y, pp.aim, pp.range * 0.9, pp.arc / 2)) {
            this.hitEnemy(e, this.playerDamage(0.5, false, false), { crit: false, heavy: false, ang: pp.aim, echo: true });
          }
        }
      }, 120);
    }
    if (!fromHold) p.atkCd = Math.min(p.atkCd, 0.12);
  }

  critChance(e) {
    const p = this.player;
    let c = p.crit;
    if (this.rageStage() >= 3) c += 0.1;
    // weak spot: hitting from behind
    const facing = Math.atan2(p.y - e.y, p.x - e.x);
    if (Math.abs(angleDelta(e.facing || 0, facing)) > 2.1) c += 0.12;
    return c;
  }

  playerDamage(mult = 1, crit = false, heavy = false) {
    const p = this.player;
    const combo = this.comboDmg();
    const rage = 1 + p.rage * 0.0025;
    const val = p.valerianT > 0 ? 1.5 : 1;
    const crash = p.rageCrashT > 0 ? 0.88 : 1;
    const base = p.damage * p.dmgMul * combo * rage * val * crash;
    return base * mult * (heavy ? 2.6 : 1) * (crit ? 2 : 1);
  }

  heavyAttack() {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.hidden || p.groomT > 0 || p.stunT > 0) return;
    if (p.heavyCd > 0) return;
    const atk = p.atkMul * (1 + p.rage * 0.003);
    p.heavyCd = 1.55 / Math.max(0.3, atk);
    p.attackAnim = 1;
    p.dashAnim = 1;
    this.stats.heavies++;
    audio.swipe();
    // lunge
    const lx = Math.cos(p.aim);
    const ly = Math.sin(p.aim);
    this.moveCircle(p, lx * 62, ly * 62, false);
    const cx = p.x;
    const cy = p.y;
    this.slash(cx, cy, p.aim, p.range * 1.15, '#ffd24a');
    this.ring(cx, cy, 108, '#ffd24a', 7, 0.28);
    this.hitstop = Math.max(this.hitstop, 0.085);
    this.shake = Math.max(this.shake, 12);
    this.glitchHit(0.18);
    this.delay(20, () => audio.hit(false, true));
    let hitCount = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      const d = dist(cx, cy, e.x, e.y);
      if (d > 106 + e.r) continue;
      const crit = Math.random() < this.critChance(e);
      const dmg = this.playerDamage(1, crit, true);
      this.hitEnemy(e, dmg, { crit, heavy: true, ang: Math.atan2(e.y - cy, e.x - cx), knock: 64 });
      e.stunT = Math.max(e.stunT, e.boss ? 0.15 : 0.5);
      hitCount++;
    }
    if (hitCount) {
      this.addRage(2.5);
      this.burst(cx, cy, '#ffd24a', 18, 160, 4);
    }
    p.iframe = Math.max(p.iframe, 0.18);
  }

  howl() {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.hidden || p.groomT > 0 || p.stunT > 0) return;
    if (p.howlCd > 0) return;
    p.howlCd = Math.max(4, 12 - (p.mutations.howl || 0));
    p.howlAnim = 1;
    this.feed('КРОВАВЫЙ ВОЙ');
    audio.yowl();
    this.glitchHit(0.7);
    this.shake = 14;
    this.hitstop = Math.max(this.hitstop, 0.08);
    this.ring(p.x, p.y, p.howlRadius, '#ff5d48', 9, 0.55);
    this.ring(p.x, p.y, p.howlRadius * 0.7, '#ffd24a', 5, 0.45);
    let hit = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      if (dist(p.x, p.y, e.x, e.y) > p.howlRadius + e.r) continue;
      const crit = Math.random() < this.critChance(e);
      this.hitEnemy(e, this.playerDamage(1.35, crit, false), { crit, heavy: true, ang: Math.atan2(e.y - p.y, e.x - p.x), knock: 120 });
      e.stunT = Math.max(e.stunT, e.boss ? 0.3 : 1.15);
      hit++;
    }
    this.float(`ВОЙ · ${hit} ЦЕЛЕЙ`, p.x, p.y - 56, { color: '#ff5d48', size: 24, glitch: true });
    this.addRage(6);
    p.iframe = Math.max(p.iframe, 0.25);
  }

  dash() {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.hidden || p.groomT > 0 || p.stunT > 0) return;
    if (p.dashCd > 0) return;
    p.dashCd = 2.35;
    p.dashAnim = 1;
    let dx = 0;
    let dy = 0;
    const k = this.input.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) dy -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) dy += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
    if (this.input.move.active) { dx += this.input.move.x; dy += this.input.move.y; }
    if (!dx && !dy) { dx = Math.cos(p.aim); dy = Math.sin(p.aim); }
    const m = Math.hypot(dx, dy) || 1;
    const distDash = 168 + p.rage * 0.55;
    this.moveCircle(p, (dx / m) * distDash, (dy / m) * distDash, false);
    p.iframe = Math.max(p.iframe, 0.22);
    this.burst(p.x, p.y, '#c9ffe0', 12, 110, 3);
    this.ring(p.x, p.y, 46, '#c9ffe0', 4, 0.3);
    audio.swipe();
    this.feed('РЫВОК');
  }

  burrow() {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.groomT > 0 || p.stunT > 0) return;
    if (p.hidden) {
      p.burrowT = 0;
      p.hidden = false;
      this.ring(p.x, p.y, 70, '#c9a76b', 4, 0.4);
      this.burst(p.x, p.y, '#c9a76b', 14, 100, 4);
      return;
    }
    if (p.burrowCd > 0) return;
    p.burrowCd = 22;
    p.burrowT = 2.4;
    p.hidden = true;
    p.iframe = 2.5;
    p.rageIdle = 2.4;
    this.feed('ПРИКОП · ТЫ ЗАРЫЛСЯ. МЯУ-МЯУ.');
    this.toast('ПРИКОП: 2.4 СЕК ПОД ЗЕМЛЁЙ', 'info');
    this.glitchHit(0.2);
    audio.swipe();
  }

  groom() {
    const p = this.player;
    if (!p || this.phase !== 'play' || p.hidden || p.stunT > 0) return;
    if (p.groomCd > 0) return;
    if (p.hp >= p.maxHp) {
      this.feed('ШЕРСТЬ В ПОРЯДКЕ — ЛИЗАТЬ НЕЧЕГО');
      return;
    }
    p.groomCd = 20;
    p.groomT = 1.7;
    p.groomHeal = 0;
    this.feed('ЗАЛИЗЫВАЮ РАНЫ...');
  }

  toggleFlashlight() {
    const p = this.player;
    if (!p || this.phase !== 'play') return;
    if (!p.flashlight && p.battery < 4) {
      this.feed('ФОНАРЬ СЕЛ.');
      return;
    }
    p.flashlight = !p.flashlight;
    audio.click();
    this.feed(p.flashlight ? 'ФОНАРЬ ОШЕЙНИКА — ВКЛ' : 'ФОНАРЬ — ВЫКЛ. КОШАЧЬЕ ЗРЕНИЕ.');
  }

  togglePause() {
    if (this.phase === 'play') {
      this.phase = 'paused';
      this.emit('pause', true);
    } else if (this.phase === 'paused') {
      this.phase = 'play';
      this.emit('pause', false);
    }
  }

  // ==== enemies =============================================================
  updateEnemies(dt) {
    const p = this.player;
    const alive = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.anim += dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 5);
      e.stunT = Math.max(0, e.stunT - dt);
      e.slowT = Math.max(0, e.slowT - dt);
      e.buffT = Math.max(0, e.buffT - dt);
      e.poisonT = Math.max(0, e.poisonT - dt);
      e.atkCd = Math.max(0, e.atkCd - dt);
      e.kx *= Math.pow(0.02, dt);
      e.ky *= Math.pow(0.02, dt);
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      if (e.stunT > 0) {
        this.resolveObstacles(e);
        alive.push(e);
        continue;
      }
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.facing = Math.atan2(dy, dx);
      e.lastDx = dx;
      e.lastDy = dy;

      if (p.hidden) {
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wanderT = 0.6 + Math.random() * 1.2;
          e.wanderAngle += (Math.random() - 0.5) * 2.2;
        }
        this.moveEnemy(e, Math.cos(e.wanderAngle) * e.speed * 0.45, Math.sin(e.wanderAngle) * e.speed * 0.45, dt);
      } else if (e.boss) {
        this.updateBoss(e, dt, dx, dy, d);
      } else {
        this.updateRoleAI(e, dt, dx, dy, d);
      }

      this.resolveObstacles(e);
      this.keepOutOfSafe(e);

      // contact bite
      if (!p.hidden && d < e.r + p.r + 3 && e.atkCd <= 0) {
        e.atkCd = e.boss ? 1.0 : 0.9;
        this.damagePlayer(e.dmg * (e.buffT > 0 ? 1.2 : 1), e, { venom: e.modFlags?.venom });
        if (e.boss) this.shake = Math.max(this.shake, 8);
        if (e.modFlags?.vampiric) e.hp = Math.min(e.maxHp, e.hp + 6);
      }
      alive.push(e);
    }
    this.enemies = alive;
    this.separateEnemies();
  }

  updateRoleAI(e, dt, dx, dy, d) {
    const p = this.player;
    const role = e.roleId;
    e.actT -= dt;
    if (e.actT > 0) {
      if (e.act === 'charge') {
        this.moveEnemy(e, Math.cos(e.actAng) * e.speed * 4.4, Math.sin(e.actAng) * e.speed * 4.4, dt);
      }
      if (e.act === 'windup') {
        // stand still and telegraph
      }
      return;
    }
    if (e.act === 'charge') {
      e.act = 'none';
      e.atkCd = 1.2;
      e.actT = 0;
    }

    const safeTarget = this.inSafe ? this.safeRingPoint(e) : null;
    const tx = safeTarget ? safeTarget.x : p.x;
    const ty = safeTarget ? safeTarget.y : p.y;
    const tdx = tx - e.x;
    const tdy = ty - e.y;
    const td = Math.hypot(tdx, tdy) || 1;
    const ux = tdx / td;
    const uy = tdy / td;

    const speed = e.speed * (e.slowT > 0 ? 0.55 : 1) * (e.buffT > 0 ? 1.12 : 1);

    switch (role) {
      case 'swarm': {
        const wob = Math.sin(e.anim * 6 + e.seed) * 0.55;
        this.moveEnemy(e, (ux + -uy * wob) * speed, (uy + ux * wob) * speed, dt);
        break;
      }
      case 'chaser': {
        this.moveEnemy(e, ux * speed, uy * speed, dt);
        if (d < 210 && !this.inSafe && e.atkCd <= 0) {
          e.act = 'windup';
          e.actT = 0.32;
          e.chargePending = 0.32;
          e.atkCd = 2.7;
          e.actAng = Math.atan2(dy, dx);
          this.delay(320, () => {
            if (e.dead) return;
            e.act = 'charge';
            e.actT = 0.24;
            this.ring(e.x, e.y, 34, '#ffd24a', 3, 0.22);
          });
        }
        break;
      }
      case 'tank': {
        this.moveEnemy(e, ux * speed * 0.78, uy * speed * 0.78, dt);
        if (d < 100 && !this.inSafe && e.atkCd <= 0) {
          e.atkCd = 3.4;
          e.act = 'windup';
          e.actT = 0.58;
          e.slam = { t: 0.58 };
          this.delay(580, () => {
            if (e.dead || !this.player) return;
            this.ring(e.x, e.y, 100, '#ff9a3d', 8, 0.35);
            this.shake = Math.max(this.shake, 8);
            if (dist(e.x, e.y, this.player.x, this.player.y) < 100) {
              this.damagePlayer(e.dmg * 1.4, e, {});
              this.knockPlayer(e.x, e.y, 130);
            }
            audio.hit(false, true);
          });
        }
        break;
      }
      case 'ambusher': {
        if (e.hiddenT > 0) {
          e.hiddenT -= dt;
          e.hidden = true;
          if (d < 260 && e.hiddenT <= 0) {
            e.hidden = false;
            e.act = 'charge';
            e.actT = 0.24;
            e.actAng = Math.atan2(dy, dx);
            this.burst(e.x, e.y, '#8a6a45', 12, 100, 3);
            this.glitchHit(0.18);
          }
          break;
        }
        e.hidden = false;
        this.moveEnemy(e, ux * speed, uy * speed, dt);
        break;
      }
      case 'runner': {
        if (d < 210 && !this.inSafe) {
          this.moveEnemy(e, -ux * speed * 1.25 + -uy * 30, -uy * speed * 1.25 + ux * 30, dt);
        } else {
          let orb = null;
          let best = 400;
          for (const o of this.pickups) {
            if (o.type !== 'xp' || o.taken) continue;
            const dd = dist(e.x, e.y, o.x, o.y);
            if (dd < best) { best = dd; orb = o; }
          }
          if (orb) {
            const oa = Math.atan2(orb.y - e.y, orb.x - e.x);
            this.moveEnemy(e, Math.cos(oa) * speed, Math.sin(oa) * speed, dt);
            if (best < 18) {
              orb.taken = true;
              e.stolen = (e.stolen || 0) + orb.value;
              this.burst(orb.x, orb.y, '#7de8ff', 6, 60, 2);
              this.feed('ВОРИШКА СЪЕЛ ОПЫТ');
            }
          } else {
            this.moveEnemy(e, ux * speed * 0.55, uy * speed * 0.55, dt);
          }
        }
        break;
      }
      case 'ranged': {
        if (d < 160) this.moveEnemy(e, -ux * speed, -uy * speed, dt);
        else if (d > 330) this.moveEnemy(e, ux * speed, uy * speed, dt);
        else this.moveEnemy(e, -uy * speed * 0.55, ux * speed * 0.55, dt);
        if (d < 430 && !this.inSafe && e.atkCd <= 0) {
          e.atkCd = 1.9;
          e.act = 'windup';
          e.actT = 0.38;
          this.telegraphShot(e, 0.38);
          this.delay(380, () => {
            if (e.dead || !this.player) return;
            const a = Math.atan2(this.player.y - e.y, this.player.x - e.x);
            this.eshots.push({
              x: e.x, y: e.y, vx: Math.cos(a) * 255, vy: Math.sin(a) * 255,
              r: 7, dmg: e.dmg * 0.8, life: 2.4, kind: 'spit', color: '#ff7ab8',
            });
            audio.swipe();
          });
        }
        break;
      }
      case 'support': {
        let ally = null;
        let best = 260;
        for (const o of this.enemies) {
          if (o === e || o.dead || o.roleId === 'support') continue;
          const dd = dist(e.x, e.y, o.x, o.y);
          if (dd < best) { best = dd; ally = o; }
        }
        if (ally && best > 90) {
          const a = Math.atan2(ally.y - e.y, ally.x - e.x);
          this.moveEnemy(e, Math.cos(a) * speed, Math.sin(a) * speed, dt);
        } else if (d < 130 && !this.inSafe) {
          this.moveEnemy(e, -ux * speed, -uy * speed, dt);
        } else {
          this.moveEnemy(e, ux * speed * 0.25, uy * speed * 0.25, dt);
        }
        e.pulseT = (e.pulseT || 0) - dt;
        if (e.pulseT <= 0) {
          e.pulseT = 2.7;
          this.ring(e.x, e.y, 165, '#7dff9c', 5, 0.45);
          for (const o of this.enemies) {
            if (o === e || o.dead) continue;
            if (dist(e.x, e.y, o.x, o.y) < 165) {
              o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.1);
              o.buffT = 4;
              this.burst(o.x, o.y, '#7dff9c', 4, 40, 2);
            }
          }
        }
        break;
      }
      case 'controller': {
        if (d < 170) this.moveEnemy(e, -ux * speed, -uy * speed, dt);
        else if (d > 300) this.moveEnemy(e, ux * speed, uy * speed, dt);
        else this.moveEnemy(e, -uy * speed * 0.4, ux * speed * 0.4, dt);
        e.castT = (e.castT || 0) - dt;
        if (e.castT <= 0 && !this.inSafe) {
          e.castT = 3.8;
          const px = this.player.x;
          const py = this.player.y;
          this.warnings.push({ kind: 'slowfield', x: px, y: py, t: 0.7, spec: null, radius: 105 });
          this.delay(700, () => {
            this.rings.push({ x: px, y: py, r: 8, maxR: 105, color: '#c78cff', width: 7, life: 0.4, maxLife: 0.4 });
            this.zonesActive = this.zonesActive || [];
            this.zonesActive.push({ x: px, y: py, r: 105, life: 2.2, type: 'controllerslow' });
          });
        }
        break;
      }
    }
  }

  safeRingPoint(e) {
    let best = this.safeZones[0];
    let bd = Infinity;
    for (const s of this.safeZones) {
      const d = dist2(e.x, e.y, s.x, s.y);
      if (d < bd) { bd = d; best = s; }
    }
    const a = Math.atan2(e.y - best.y, e.x - best.x);
    return { x: best.x + Math.cos(a) * (best.r + 28), y: best.y + Math.sin(a) * (best.r + 28) };
  }

  telegraphShot(e, t) {
    this.rings.push({
      x: e.x + Math.cos(this.player ? Math.atan2(this.player.y - e.y, this.player.x - e.x) : 0) * 40,
      y: e.y + Math.sin(this.player ? Math.atan2(this.player.y - e.y, this.player.x - e.x) : 0) * 40,
      r: 4, maxR: 18, color: '#ff7ab8', width: 2, life: t, maxLife: t,
    });
  }

  updateBoss(e, dt, dx, dy, d) {
    const p = this.player;
    const ratio = e.hp / e.maxHp;
    const phase = ratio < 0.33 ? 3 : ratio < 0.66 ? 2 : 1;
    if (phase !== e.phase) {
      e.phase = phase;
      this.feed(`БОСС · ФАЗА ${phase}`);
      this.glitchHit(0.8);
      this.shake = 12;
      this.ring(e.x, e.y, 190, '#ff3d5a', 9, 0.6);
      audio.roar();
      if (phase === 3) {
        e.speed *= 1.2;
        e.dmg *= 1.2;
      }
    }
    e.actT -= dt;
    e.summonCd -= dt;
    e.attackCd -= dt;

    if (e.act === 'charge') {
      this.moveEnemy(e, Math.cos(e.actAng) * e.speed * 5.2, Math.sin(e.actAng) * e.speed * 5.2, dt);
      if (e.actT <= 0) {
        e.act = 'none';
        this.shake = Math.max(this.shake, 8);
        this.ring(e.x, e.y, 120, '#ff9a3d', 6, 0.35);
        if (d < 170) this.damagePlayer(e.dmg * 1.5, e, {});
      }
      return;
    }
    if (e.actT > 0 && e.act === 'windup') return;
    if (e.act === 'windup') {
      e.act = 'none';
      // choose attack that was stored
      if (e.pending === 'charge') {
        e.act = 'charge';
        e.actT = 0.34;
        e.actAng = Math.atan2(dy, dx);
      } else if (e.pending === 'ring') {
        const n = phase >= 2 ? 16 : 10;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + e.anim;
          this.eshots.push({
            x: e.x, y: e.y, vx: Math.cos(a) * 185, vy: Math.sin(a) * 185,
            r: 8, dmg: e.dmg * 0.6, life: 3.2, kind: 'boss', color: '#ff5d48',
          });
        }
        this.ring(e.x, e.y, 200, '#ff5d48', 6, 0.4);
        audio.roar();
        this.glitchHit(0.5);
      } else if (e.pending === 'slam') {
        this.ring(e.x, e.y, 210, '#ff9a3d', 12, 0.5);
        this.shake = 18;
        this.hitstop = Math.max(this.hitstop, 0.08);
        if (dist(e.x, e.y, p.x, p.y) < 210) {
          this.damagePlayer(e.dmg * 1.6, e, {});
          this.knockPlayer(e.x, e.y, 200);
        }
        audio.hit(false, true);
      }
      return;
    }

    // movement + choose attack
    this.moveEnemy(e, (dx / Math.max(1, d)) * e.speed * 0.62, (dy / Math.max(1, d)) * e.speed * 0.62, dt);
    if (e.attackCd <= 0 && !this.inSafe) {
      e.attackCd = phase >= 3 ? 2.2 : 3.0;
      const opts = ['charge', 'slam'];
      if (phase >= 2) opts.push('ring', 'ring');
      e.pending = pick(opts);
      e.act = 'windup';
      e.actT = 0.62;
      const a = Math.atan2(dy, dx);
      this.rings.push({ x: e.x + Math.cos(a) * 90, y: e.y + Math.sin(a) * 90, r: 6, maxR: 120, color: '#ff5d48', width: 4, life: 0.62, maxLife: 0.62 });
    }
    if (e.summonCd <= 0) {
      e.summonCd = phase >= 3 ? 5.5 : 8;
      const n = phase >= 3 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + e.anim;
        const sx = clamp(e.x + Math.cos(a) * 110, this.bounds.x1, this.bounds.x2);
        const sy = clamp(e.y + Math.sin(a) * 110, this.bounds.y1, this.bounds.y2);
        this.warnSpawn({ species: pick(['mouse', 'rat']), role: pick(['swarm', 'chaser']), fromBoss: true }, sx, sy, 0.5);
      }
    }
  }

  moveEnemy(e, vx, vy, dt) {
    // flow-field assist: only for pursuit movement, never for charges or flee
    const target = this.player;
    const sp = Math.hypot(vx, vy);
    if (target && sp > 2 && sp < e.speed * 1.8) {
      const pd = dist(e.x, e.y, target.x, target.y);
      if (pd > 240) {
        const tx = (target.x - e.x) / pd;
        const ty = (target.y - e.y) / pd;
        const dot = (vx * tx + vy * ty) / sp;
        if (dot > 0.2) {
          const f = this.flowDir(e.x, e.y);
          if (f) {
            vx = lerp(vx, f.x * sp, 0.72);
            vy = lerp(vy, f.y * sp, 0.72);
          }
        }
      }
    }
    // steering away from obstacles
    let ax = 0;
    let ay = 0;
    for (const o of this.nearObstacles(e.x, e.y, e.r + 90)) {
      const dx = e.x - o.x;
      const dy = e.y - o.y;
      const dd = Math.hypot(dx, dy);
      const rr = o.r + e.r + 34;
      if (dd < rr && dd > 0.01) {
        const f = (rr - dd) / rr;
        ax += (dx / dd) * f * 2.4;
        ay += (dy / dd) * f * 2.4;
      }
    }
    e.x += (vx + ax * e.speed) * dt;
    e.y += (vy + ay * e.speed) * dt;
    this.resolveObstacles(e);
    e.x = clamp(e.x, this.bounds.x1, this.bounds.x2);
    e.y = clamp(e.y, this.bounds.y1, this.bounds.y2);
  }

  resolveObstacles(e) {
    for (const o of this.nearObstacles(e.x, e.y, e.r + 110)) {
      const dx = e.x - o.x;
      const dy = e.y - o.y;
      const rr = o.r + e.r;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        e.x = o.x + (dx / d) * rr;
        e.y = o.y + (dy / d) * rr;
      }
    }
    e.x = clamp(e.x, this.bounds.x1, this.bounds.x2);
    e.y = clamp(e.y, this.bounds.y1, this.bounds.y2);
  }

  keepOutOfSafe(e) {
    if (!this.player) return;
    for (const s of this.safeZones) {
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const d = Math.hypot(dx, dy);
      const rr = s.r + e.r + 8;
      if (d < rr && d > 0.01) {
        e.x = s.x + (dx / d) * rr;
        e.y = s.y + (dy / d) * rr;
      }
    }
  }

  separateEnemies() {
    const arr = this.enemies;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        const min = a.r + b.r + 2;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const ux = dx / d;
          const uy = dy / d;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }
  }

  enemyInCone(e, px, py, ang, range, halfArc) {
    const dx = e.x - px;
    const dy = e.y - py;
    const d = Math.hypot(dx, dy);
    if (d > range) return false;
    if (d < 4) return true;
    return Math.abs(angleDelta(ang, Math.atan2(dy, dx))) <= halfArc;
  }

  nearestEnemy(x, y, maxD = 9999) {
    let best = null;
    let bd = maxD;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = dist(x, y, e.x, e.y) - e.r;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  knockPlayer(fromX, fromY, power) {
    const p = this.player;
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    this.moveCircle(p, Math.cos(a) * power, Math.sin(a) * power, false);
    this.shake = Math.max(this.shake, 6);
  }

  damagePlayer(amount, source, opts = {}) {
    const p = this.player;
    if (!p || this.phase !== 'play') return;
    if (this.inSafe || p.hidden || p.iframe > 0) return;
    if (opts.poison) {
      p.hp -= amount;
      p.hurtFlash = 0.4;
      if (p.hp <= 0) this.die();
      return;
    }
    let dmg = amount * (1 - p.armor);
    if (p.valerianT > 0) dmg *= 0.92;
    if (p.shield > 0) {
      const absorb = Math.min(p.shield, dmg);
      p.shield -= absorb;
      dmg -= absorb;
    }
    if (dmg > 0) {
      p.hp -= dmg;
      p.hurtFlash = 1;
      p.iframe = 0.55;
      this.shake = Math.max(this.shake, 7 + dmg * 0.3);
      this.glitchHit(0.25);
      this.emit('flash', { color: '#ff3d3d', alpha: 0.18 });
      audio.hurt();
      this.burst(p.x, p.y, '#ff5d48', 9, 100, 3);
      if (opts.venom) {
        p.poisonT = 4;
        p.poisonTick = 0.7;
      }
      if (p.valerianT > 0) p.valerianT = Math.max(0, p.valerianT - 1.5);
      if (p.groomT > 0) {
        p.groomT = 0;
        this.feed('ЗАЛИЗЫВАНИЕ ПРЕРВАНО');
      }
    }
    if (p.hp <= 0) {
      if (p.nineCharges > 0 && !p.nineUsed) {
        p.nineUsed = true;
        p.hp = 1;
        p.iframe = 1.6;
        this.feed('ДЕВЯТЬ ЖИЗНЕЙ · ОСТАЛОСЬ 1 HP');
        this.float('9 ЖИЗНЕЙ!', p.x, p.y - 40, { color: '#ff7ab8', size: 30, glitch: true });
        audio.level();
        this.glitchHit(0.9);
        return;
      }
      this.die();
    }
  }

  heal(n) {
    const p = this.player;
    if (!p) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + n);
    const excess = n - (p.hp - before);
    if (excess > 0 && p.evolutions.has('vampire')) {
      p.shield = Math.min(p.shieldMax, p.shield + excess);
    }
  }

  hitEnemy(e, dmg, opts = {}) {
    if (e.dead) return;
    let final = dmg;
    if (e.armor) final *= 1 - e.armor;
    if (e.shieldHp > 0) {
      const a = Math.min(e.shieldHp, final);
      e.shieldHp -= a;
      final -= a;
    }
    e.hp -= final;
    e.hitFlash = 0.18;
    this.stats.hits++;
    if (opts.crit) this.stats.crits++;
    const ang = opts.ang ?? 0;
    const knock = opts.knock ?? 18;
    if (!e.boss) {
      e.kx += Math.cos(ang) * knock * (e.roleId === 'tank' ? 0.3 : 1);
      e.ky += Math.sin(ang) * knock * (e.roleId === 'tank' ? 0.3 : 1);
    }
    this.burst(e.x, e.y, opts.crit ? '#ffd24a' : '#c0392b', opts.crit ? 12 : 5, 90, opts.crit ? 4 : 2.5);
    if (opts.crit) {
      this.float(`КРИТ ${Math.round(final)}`, e.x, e.y - 18, { color: '#ffd24a', size: 24, glitch: true });
      this.spam({ x: e.x, y: e.y, vx: 0, vy: -30, life: 0.2, maxLife: 0.2, size: 12, color: '#fff1c0', kind: 'spark' });
    } else if (opts.heavy) {
      this.float(`${Math.round(final)}`, e.x, e.y - 14, { color: '#ffd24a', size: 18 });
    }
    if (this.player.lifesteal > 0) this.heal(this.player.lifesteal);
    this.addRage(opts.crit ? 2 : opts.heavy ? 1.6 : 1.15);
    this.addCombo(1);
    audio.hit(Boolean(opts.crit), Boolean(opts.heavy));
    if (e.hp <= 0) this.killEnemy(e, opts);
  }

  killEnemy(e, opts = {}) {
    if (e.dead) return;
    e.dead = true;
    this.kills++;
    this.stats.kills++;
    this.player.kills++;
    this.addRage(e.boss ? 20 : e.elite ? 12 : 6);
    this.addCombo(2);
    audio.kill();
    this.burst(e.x, e.y, e.boss ? '#ff5d48' : '#8c2b1f', e.boss ? 60 : 16, e.boss ? 240 : 130, e.boss ? 7 : 3.6);
    this.ring(e.x, e.y, e.boss ? 240 : e.r * 3.4, e.elite ? '#ffd24a' : '#a93827', e.boss ? 10 : 3, 0.35);
    this.hitstop = Math.max(this.hitstop, e.boss ? 0.18 : e.elite ? 0.09 : 0.045);
    this.shake = Math.max(this.shake, e.boss ? 24 : e.elite ? 10 : 4);
    this.glitchHit(e.boss ? 1 : e.elite ? 0.4 : 0.12);

    // XP orbs
    const n = e.boss ? 12 : e.elite ? 3 : 1;
    for (let i = 0; i < n; i++) {
      this.pickups.push({
        type: 'xp', value: Math.max(1, Math.round(e.xp / n)),
        x: e.x + (Math.random() - 0.5) * (e.r + 10),
        y: e.y + (Math.random() - 0.5) * (e.r + 10),
        vx: (Math.random() - 0.5) * 50, vy: (Math.random() - 0.5) * 50,
        r: 7, taken: false, bob: Math.random() * 10,
      });
    }
    if (e.stolen) {
      this.pickups.push({ type: 'xp', value: e.stolen, x: e.x, y: e.y, vx: 0, vy: 0, r: 9, taken: false, bob: 0, big: true });
      this.feed('ВОРИШКА ВЫПУСТИЛ УКРАДЕННЫЙ ОПЫТ');
    }
    if (Math.random() < 0.14 || e.elite || e.boss) {
      const val = e.boss ? 30 : e.elite ? 16 : Math.round(4 + Math.random() * 6);
      this.pickups.push({ type: 'fish', value: val, x: e.x, y: e.y, vx: 0, vy: 0, r: 9, taken: false, bob: 0 });
    }
    if (e.elite) {
      this.pickups.push({ type: 'chest', x: e.x, y: e.y, vx: 0, vy: 0, r: 15, taken: false, bob: 0, elite: true });
      this.feed(`${e.name} ПОВЕРЖЕН · СУНДУК`);
    }
    if (e.modFlags?.explode) {
      this.ring(e.x, e.y, 95, '#ffb03d', 6, 0.4);
      if (dist(e.x, e.y, this.player.x, this.player.y) < 95) this.damagePlayer(12, e, {});
    }
    if (e.boss) {
      this.stats.bossKills++;
      this.boss = null;
      this.emit('boss', null);
      this.feed('БОСС ПОВЕРЖЕН. ЭВАКУАЦИЯ СКОРО ОТКРОЕТСЯ.');
      this.float('БОСС ПОВЕРЖЕН', e.x, e.y - 50, { color: '#ff3d5a', size: 40, glitch: true, life: 1.6 });
      this.unlock('boss');
      this.gainPack('boss');
      this.fishRun += 40;
      this.toast('БОСС ПОВЕРЖЕН · +40 РЫБ', 'boss');
      this.emit('flash', { color: '#ff3d5a', alpha: 0.35 });
    }
    if (e.boss || e.elite) {
      this.emit('boss-dead', e);
    }
    // multikill window
    const now = this.time;
    this.killWindow.push(now);
    this.killWindow = this.killWindow.filter((t) => now - t < 0.5);
    if (this.killWindow.length === 2 && !e.boss) this.float('ДВОЙНОЕ МЯСО', e.x, e.y - 46, { color: '#ff3d9a', size: 26, glitch: true });
    else if (this.killWindow.length === 3 && !e.boss) this.float('ТРОЙНАЯ РЕЗНЯ', e.x, e.y - 52, { color: '#ff3d9a', size: 30, glitch: true });

    // achievements
    if (this.kills >= 1) this.unlock('first');
    if (this.kills >= 10) this.unlock('ten');
    if (this.kills >= 50) this.unlock('fifty');
    if (this.kills >= 100) this.unlock('hundred');
    this.checkFogClear(e);
  }

  checkFogClear(e) {
    // no-op hook for render/UI effects
  }

  updateAllies(dt) {
    const p = this.player;
    for (const a of this.allies) {
      a.anim += dt;
      const wantX = p.x + Math.cos(a.offset + this.time * 0.9) * 44;
      const wantY = p.y + Math.sin(a.offset + this.time * 0.9) * 44;
      a.x = lerp(a.x, wantX, Math.min(1, dt * 5));
      a.y = lerp(a.y, wantY, Math.min(1, dt * 5));
      a.cd -= dt;
      if (a.cd <= 0) {
        const target = this.nearestEnemy(a.x, a.y, 150);
        if (target) {
          a.cd = 0.85;
          a.angle = Math.atan2(target.y - a.y, target.x - a.x);
          this.slash(a.x, a.y, a.angle, 48, '#9dff9a');
          this.hitEnemy(target, p.allyDmg * (1 + p.dmgMul * 0.3), { ang: a.angle, knock: 10, ally: true });
        } else a.cd = 0.4;
      }
    }
  }

  updateProjectiles(dt) {
    const p = this.player;
    const live = [];
    for (const s of this.eshots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) continue;
      if (dist(s.x, s.y, p.x, p.y) < s.r + p.r) {
        this.damagePlayer(s.dmg, null, { venom: s.kind === 'boss' && Math.random() < 0.25 });
        if (s.kind === 'web') {
          p.slowT = 2.2;
        }
        this.burst(s.x, s.y, s.color, 8, 70, 3);
        continue;
      }
      live.push(s);
    }
    this.eshots = live;
  }

  updatePickups(dt) {
    const p = this.player;
    const magnet = 150 * (1 + 0.25 * (p.mutations.whiskers || 0));
    for (const o of this.pickups) {
      if (o.taken) continue;
      o.bob += dt;
      if (o.vx || o.vy) {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.vx *= Math.pow(0.001, dt);
        o.vy *= Math.pow(0.001, dt);
      }
      const d = dist(o.x, o.y, p.x, p.y);
      if (o.type === 'xp' || o.type === 'fish') {
        if (d < magnet + 40) {
          const a = Math.atan2(p.y - o.y, p.x - o.x);
          const pull = lerp(90, 560, 1 - clamp(d / (magnet + 40), 0, 1));
          o.x += Math.cos(a) * pull * dt;
          o.y += Math.sin(a) * pull * dt;
        }
        if (d < p.r + 8) this.collect(o);
      } else if (o.type === 'chest') {
        // needs E
      } else if (d < p.r + 12) {
        this.collect(o);
      }
    }
    this.pickups = this.pickups.filter((o) => !o.taken);
    // supplies
    for (const s of this.supplies) {
      if (s.taken) continue;
      s.bob += dt;
      if (dist(s.x, s.y, p.x, p.y) < 30) {
        s.taken = true;
        if (s.kind === 'milk') {
          this.heal(40);
          this.feed('МОЛОКО ВЫЛИЗАНО (+40)');
          this.float('+40 HP', s.x, s.y - 20, { color: '#c9ffe0', size: 18 });
        } else {
          p.valerianT = 20;
          this.feed('ВАЛЕРИАНА! ЗВЕРЬ РАЗЪЯРЁН · 20 С');
          this.float('VALERIANA!', s.x, s.y - 24, { color: '#ffd24a', size: 24, glitch: true });
        }
        audio.pickup();
        this.burst(s.x, s.y, s.kind === 'milk' ? '#e8f4ff' : '#ffd24a', 10, 70, 3);
      }
    }
    // active controller zones
    if (this.zonesActive) {
      for (const z of this.zonesActive) {
        z.life -= dt;
        if (z.life > 0 && p && dist(p.x, p.y, z.x, z.y) < z.r) {
          p.slowT = Math.max(p.slowT, 0.4);
          p.zoneSlow = true;
        }
      }
      this.zonesActive = this.zonesActive.filter((z) => z.life > 0);
    }
  }

  collect(o) {
    const p = this.player;
    if (o.taken) return;
    o.taken = true;
    if (o.type === 'xp') {
      this.gainXp(o.value * this.comboMult());
      audio.pickup();
      this.burst(o.x, o.y, '#d8ff55', 4, 40, 2);
    } else if (o.type === 'fish') {
      this.fishRun += o.value;
      this.float(`+${o.value} РЫБ`, o.x, o.y - 16, { color: '#7de8ff', size: 15 });
      audio.pickup();
    } else if (o.type === 'milk') {
      this.heal(40);
      this.float('+40 HP', o.x, o.y - 18, { color: '#c9ffe0', size: 18 });
      audio.pickup();
    } else if (o.type === 'medkit') {
      this.heal(30);
      this.float('+30 HP', o.x, o.y - 18, { color: '#7dff9c', size: 18 });
      audio.pickup();
      this.feed('АПТЕЧКА · +30 HP');
    } else if (o.type === 'rage') {
      this.addRage(30);
      this.float('+30 RAGE', o.x, o.y - 18, { color: '#ff5d48', size: 18, glitch: true });
      audio.chest();
    } else if (o.type === 'valerian') {
      p.valerianT = 20;
      this.feed('ВАЛЕРИАНА! 20 С');
      audio.pickup();
    } else if (o.type === 'bomb') {
      this.ring(p.x, p.y, 250, '#ff3d9a', 10, 0.6);
      this.shake = 18;
      this.glitchHit(0.8);
      for (const e of this.enemies.slice()) {
        if (e.dead) continue;
        if (dist(p.x, p.y, e.x, e.y) < 250) this.hitEnemy(e, 95, { heavy: true, ang: Math.atan2(e.y - p.y, e.x - p.x), knock: 120 });
      }
      audio.roar();
      this.feed('КОМБО-БОМБА · ВСЁ МЯСО В РАДИУСЕ');
    }
  }

  gainXp(v) {
    const p = this.player;
    p.xp += v;
    let leveled = false;
    while (p.xp >= p.xpNeed) {
      p.xp -= p.xpNeed;
      p.level++;
      p.xpNeed = Math.round(10 + p.level * 8);
      leveled = true;
      this.gainPack('level');
      if (p.level >= 5) this.unlock('lvl5');
      if (p.level >= 10) this.unlock('lvl10');
    }
    if (leveled) {
      audio.level();
      this.float(`УРОВЕНЬ ${p.level}`, p.x, p.y - 48, { color: '#d8ff55', size: 26, glitch: true });
      this.ring(p.x, p.y, 80, '#d8ff55', 5, 0.4);
      this.feed(`УРОВЕНЬ ${p.level} · ПАКЕТ МУТАЦИЙ В СУМКЕ (E)`);
      this.emit('level', p.level);
    }
  }

  dropPickup(type, x, y) {
    this.pickups.push({ type, x: clamp(x, 100, 1100), y: clamp(y, 120, 760), vx: 0, vy: 0, r: 12, taken: false, bob: 0 });
  }

  // ==== waves / director ===================================================
  startWave(w, first = false) {
    this.wave = w;
    this.waveState = 'fight';
    this.waveTimer = 0;
    this.spawnQueue = [];
    this.spawnTimer = first ? 1.2 : 0.9;
    const mod = w <= 1 ? 'СПОКОЙНО' : w % 4 === 0 ? 'ОРДА' : w % 3 === 0 ? 'ТОЛПА' : w % 3 === 1 ? 'ЯРОСТЬ' : 'ГОЛОД';
    this.waveMod = mod;
    const table = WAVES[w - 1] || WAVES[0];
    for (const g of table) {
      const count = Math.ceil(g.n * (1 + (w - 1) * 0.04) * (0.9 + this.map.diff * 0.1));
      for (let i = 0; i < count; i++) {
        this.spawnQueue.push({
          species: g.species, role: g.role, elite: Boolean(g.elite),
          scale: 1 + (w - 1) * 0.15,
        });
      }
    }
    if (w === 8) {
      this.spawnQueue.push({ boss: true });
      this.bossSpawned = true; // prevents prototype boss
    }
    // shuffle except keep boss last-ish
    const boss = this.spawnQueue.find((s) => s.boss);
    const rest = this.spawnQueue.filter((s) => !s.boss);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    this.spawnQueue = rest;
    if (boss) this.spawnQueue.splice(Math.min(this.spawnQueue.length, 6), 0, boss);
    this.feed(`ВОЛНА ${w} · ${mod}`);
    if (w === 8) this.toast('ВОСЬМАЯ ВОЛНА · БОСС ИДЁТ', 'boss');
    if (w >= 3) this.unlock('wave3');
    if (w >= 5) this.unlock('wave5');
    if (w >= 8) this.unlock('wave8');
  }

  updateDirector(dt) {
    // timed radio feed
    for (let i = this.timedFeed.length - 1; i >= 0; i--) {
      if (this.time >= this.timedFeed[i].at) {
        this.feed(this.timedFeed[i].text);
        this.timedFeed.splice(i, 1);
      }
    }

    if (this.mode === 'prototype') {
      this.prototypeT += dt;
      const tier = [...PROTOTYPE_WAVES].reverse().find((t) => this.prototypeT >= t.at) || PROTOTYPE_WAVES[0];
      const heat = 1 + this.prototypeT / 300;
      this.directorBudget += dt * tier.budget * heat * (0.9 + this.map.diff * 0.15);
      const cap = 80;
      while (this.directorBudget >= 1 && this.enemies.length + this.warnings.length < cap) {
        this.directorBudget -= 1;
        const elite = Math.random() < 0.025 + (this.prototypeT / 300) * 0.07;
        const spec = {
          species: pick(tier.species), role: pick(tier.roles), elite,
          scale: 1 + this.prototypeT / 300 * 0.55,
        };
        const pos = this.edgePoint();
        this.warnSpawn(spec, pos.x, pos.y, 0.55);
      }
      if (!this.bossSpawned && this.prototypeT >= 240) {
        this.bossSpawned = true;
        const pos = { x: 600, y: 330 };
        this.warnings.push({ kind: 'boss', x: pos.x, y: pos.y, t: 1.4, spec: { boss: true, scale: 1 } });
        this.feed('ЦЕНТР » На складе что-то большое. Это не крыса.');
        audio.roar();
      }
      if (this.prototypeT >= 300 && !this.extraction.open) this.openExtraction();
      if (this.prototypeT >= 240) this.unlock('wave8');
      return;
    }

    // campaign
    if (this.waveState === 'evac') return;
    if (this.waveState === 'clear') {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        if (this.wave >= 8) this.openExtraction();
        else this.startWave(this.wave + 1);
      }
      return;
    }
    if (this.spawnQueue.length) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const spec = this.spawnQueue.shift();
        const pos = spec.boss ? this.spawnNearPlayer(420) : this.edgePoint();
        this.warnSpawn(spec, pos.x, pos.y, spec.boss ? 1.4 : 0.55);
        this.spawnTimer = spec.boss ? 1.2 : Math.max(0.14, 0.52 - this.wave * 0.03);
      }
    }
    if (
      this.waveState === 'fight' &&
      this.spawnQueue.length === 0 &&
      this.warnings.length === 0 &&
      this.enemies.length === 0
    ) {
      this.waveClear();
    }
  }

  waveClear() {
    if (this.waveState !== 'fight') return;
    const bonus = 5 + this.wave * 2 + (this.wave % 3 === 0 ? 8 : 0);
    this.fishRun += bonus;
    this.feed(`ВОЛНА ${this.wave} ЗАЧИЩЕНА · +${bonus} РЫБ`);
    this.unlock(`wave${this.wave}`);
    this.heal(8);
    if (this.wave % 2 === 0) this.gainPack('wave');
    this.ring(this.player.x, this.player.y, 130, '#d8ff55', 5, 0.6);
    if (this.wave >= 8) {
      this.waveState = 'evac';
      this.endgameReady = true;
      if (!this.mission || this.mission.complete) {
        this.openExtraction();
      } else {
        this.toast('8 ВОЛН ЗАЧИЩЕНЫ · НАЙДИ ОСТАВШИЕСЯ МЕТКИ', 'boss');
        this.feed(`МИССИЯ: осталось ${this.mission.total - this.mission.found} меток. Эвакуация ждёт.`);
      }
    } else {
      this.waveState = 'clear';
      this.waveTimer = 4;
      this.toast(`ВОЛНА ${this.wave} ЗАЧИЩЕНА · ПЕРЕДЫШКА`, 'wave');
      this.feed(`ЦЕНТР » Волна ${this.wave + 1} через несколько секунд. Пополнение и мутации.`);
    }
  }

  openExtraction() {
    if (this.extraction.open) return;
    if (this.mode === 'campaign' && this.mission && !this.mission.complete) {
      this.toast(`СНАЧАЛА НАЙДИ МЕТКИ · ${this.mission.found}/${this.mission.total}`, 'boss');
      return;
    }
    this.extraction.open = true;
    this.extraction.progress = 0;
    this.waveState = 'evac';
    this.feed('ЭВАКУАЦИЯ ОТКРЫТА · БЕГИ НА ТОЧКУ ВХОДА');
    this.toast('ЭВАКУАЦИЯ ОТКРЫТА · ДЕРЖИ E В КРУГЕ', 'boss');
    audio.level();
    this.glitchHit(0.7);
    this.emit('extraction', true);
    this.unlock('wave8');
  }

  edgePoint() {
    const b = this.bounds;
    const p = this.player;
    if (this.waveSpawns && this.waveSpawns.length) {
      const candidates = [];
      for (const s of this.waveSpawns) {
        const d = dist(s.x, s.y, p.x, p.y);
        if (d < 360 || d > 1800) continue;
        if (!this.isWalkableSpawn(s.x, s.y, 22)) continue;
        candidates.push({ x: s.x, y: s.y, d });
      }
      if (candidates.length) {
        candidates.sort((a, c) => a.d - c.d);
        const pickFrom = candidates.slice(0, Math.min(6, candidates.length));
        return pick(pickFrom);
      }
    }
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU;
      const d = this.large ? 430 + Math.random() * 430 : 230 + Math.random() * 300;
      const x = clamp(p.x + Math.cos(a) * d, b.x1 + 24, b.x2 - 24);
      const y = clamp(p.y + Math.sin(a) * d, b.y1 + 24, b.y2 - 24);
      if (dist(x, y, p.x, p.y) < 200) continue;
      if (!this.isWalkableSpawn(x, y, 20)) continue;
      return { x, y };
    }
    return { x: clamp(p.x + 420, b.x1 + 24, b.x2 - 24), y: clamp(p.y - 220, b.y1 + 24, b.y2 - 24) };
  }

  spawnNearPlayer(distance = 420) {
    const p = this.player;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * TAU;
      const x = clamp(p.x + Math.cos(a) * distance, this.bounds.x1 + 30, this.bounds.x2 - 30);
      const y = clamp(p.y + Math.sin(a) * distance, this.bounds.y1 + 30, this.bounds.y2 - 30);
      if (!this.isWalkableSpawn(x, y, 20)) continue;
      if (this.safeZones.some((s) => dist(x, y, s.x, s.y) < s.r + 60)) continue;
      return { x, y };
    }
    return { x: p.x + 300, y: p.y };
  }

  warnSpawn(spec, x, y, delay = 0.55) {
    this.warnings.push({
      kind: spec.boss ? 'boss' : spec.fromBoss ? 'minion' : 'normal',
      x, y, t: delay, spec,
    });
  }

  updateWarnings(dt) {
    const live = [];
    for (const w of this.warnings) {
      w.t -= dt;
      if (w.t <= 0) {
        if (w.spec) {
          if (w.spec.boss) this.spawnBoss(w.x, w.y);
          else this.spawnEnemy(w.spec, w.x, w.y);
          this.burst(w.x, w.y, w.kind === 'boss' ? '#ff3d5a' : '#b48cff', 18, 110, 4);
          this.ring(w.x, w.y, w.kind === 'boss' ? 180 : 60, w.kind === 'boss' ? '#ff3d5a' : '#b48cff', 4, 0.5);
        }
      } else live.push(w);
    }
    this.warnings = live;
  }

  spawnEnemy(spec, x, y) {
    if (this.enemies.length >= 110) return;
    const s = SPECIES[spec.species] || SPECIES.rat;
    const role = ROLES[spec.role] || ROLES.swarm;
    const scale = spec.scale || 1;
    const waveMul = this.mode === 'campaign' ? 1 + (this.wave - 1) * 0.16 : scale;
    const diff = this.map.diff;
    const eliteMul = spec.elite ? 2.1 : 1;
    const e = {
      id: Math.random().toString(36).slice(2),
      species: spec.species || 'rat',
      roleId: spec.role || 'swarm',
      roleName: role.name,
      role,
      elite: Boolean(spec.elite),
      boss: false,
      name: s.name,
      x, y, r: s.radius * (role.radius || 1) * (spec.elite ? 1.22 : 1),
      hp: s.hp * role.hp * diff * eliteMul * waveMul,
      speed: s.speed * role.speed * (0.96 + Math.random() * 0.1),
      dmg: s.dmg * role.dmg * diff * (spec.elite ? 1.2 : 1) * (1 + (this.mode === 'prototype' ? this.prototypeT / 300 * 0.4 : (this.wave - 1) * 0.08)),
      xp: s.xp * (spec.elite ? 3 : 1),
      r: s.radius * (role.radius || 1) * (spec.elite ? 1.22 : 1),
      armor: 0, shieldHp: 0, kx: 0, ky: 0,
      anim: Math.random() * 10, seed: Math.random() * 20,
      facing: 0, hitFlash: 0, stunT: 0, slowT: 0, poisonT: 0, buffT: 0,
      atkCd: 0.4 + Math.random() * 0.4, act: 'none', actT: 0,
      hidden: false, hiddenT: 0, lastDx: 0, lastDy: 0,
      wanderAngle: Math.random() * TAU, wanderT: 0,
      modFlags: {}, modNames: [],
    };
    e.maxHp = e.hp;
    // modifiers: elites get one, deeper waves may add another
    const modPool = Object.keys(MODS);
    const count = spec.elite ? 1 + (Math.random() < 0.35 ? 1 : 0) : (this.mode === 'campaign' && this.wave >= 5 && Math.random() < 0.22 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const id = pick(modPool);
      if (e.modNames.includes(MODS[id].name)) continue;
      const m = MODS[id];
      e.modNames.push(m.name);
      if (m.hp) { e.maxHp *= m.hp; e.hp = e.maxHp; }
      if (m.speed) e.speed *= m.speed;
      if (m.dmg) e.dmg *= m.dmg;
      if (m.radius) e.r *= m.radius;
      if (m.armor) e.armor = Math.max(e.armor, m.armor);
      if (m.shield) e.shieldHp = e.maxHp * m.shield;
      if (m.poison) e.modFlags.venom = true;
      if (m.lifesteal) e.modFlags.vampiric = true;
      if (m.explode) e.modFlags.explode = true;
    }
    if (e.elite) {
      e.name = 'ЭЛИТА · ' + e.name;
      e.hp = e.maxHp;
      e.xp *= 2;
    }
    if (spec.role === 'ambusher') {
      e.hidden = true;
      e.hiddenT = 1.1 + Math.random() * 0.8;
    }
    this.enemies.push(e);
    this.burst(x, y, e.elite ? '#ffd24a' : rgba(s.fur, 0.8), 8, 70, 3);
  }

  spawnBoss(x, y) {
    const b = this.map.boss;
    const s = SPECIES[b.species] || SPECIES.alpha;
    const hpBase = this.mode === 'prototype' ? 850 : 980;
    const e = {
      id: 'boss' + Math.random(),
      species: b.species, roleId: 'boss', roleName: 'BOSS', boss: true, elite: true,
      name: b.name, x, y, r: s.radius * 1.28,
      hp: hpBase * this.map.diff, maxHp: hpBase * this.map.diff,
      speed: s.speed * 0.92, dmg: s.dmg * 1.3 * this.map.diff,
      xp: 160, armor: 0.08, shieldHp: 0, kx: 0, ky: 0,
      anim: 0, seed: 4, facing: Math.PI / 2, hitFlash: 0, stunT: 0, slowT: 0, poisonT: 0, buffT: 0,
      atkCd: 0.8, act: 'none', actT: 2, attackCd: 2.2, summonCd: 7, phase: 1,
      modFlags: {}, modNames: [],
    };
    this.enemies.push(e);
    this.boss = e;
    this.emit('boss', e);
    this.feed(`БОСС · ${b.name}`);
    this.toast(`БОСС: ${b.name}`, 'boss');
    this.ring(x, y, 260, '#ff3d5a', 10, 0.9);
    this.shake = 20;
    this.glitchHit(1);
    audio.roar();
    this.emit('flash', { color: '#ff3d5a', alpha: 0.25 });
  }

  // ==== zones / interact ====================================================
  updateZones(dt) {
    const p = this.player;
    p.zoneSlow = false;
    for (const z of this.zones || []) {
      const d = dist(p.x, p.y, z.x, z.y);
      if (d > z.r) continue;
      if (z.type === 'slow') p.zoneSlow = true;
      if (z.type === 'damage') {
        p.zoneTick = (p.zoneTick || 0) - dt;
        if (p.zoneTick <= 0 && p.iframe <= 0) {
          p.zoneTick = 0.7;
          this.damagePlayer(4, null, {});
          this.feed(`${z.name || 'ОПАСНАЯ ЗОНА'} · НЕ СТОЙ ТУТ`);
        }
      }
    }
  }

  updateInteract(dt) {
    const p = this.player;
    this.prompt = null;
    let target = null;
    const ex = this.extraction;
    if (ex.open && dist(p.x, p.y, this.extract.x, this.extract.y) < EXTRACT_R) {
      target = { type: 'extract' };
    } else if (this.mission && !this.mission.complete) {
      for (const m of this.mission.markers) {
        if (m.taken) continue;
        if (dist(p.x, p.y, m.x, m.y) < 60) { target = { type: 'marker', obj: m }; break; }
      }
      if (!target && this.inSafe && this.packs.length) target = { type: 'bag' };
    } else if (this.inSafe && this.packs.length > 0) {
      target = { type: 'bag' };
    }
    if (!target) {
      for (const o of this.pickups) {
        if (o.type !== 'chest' || o.taken) continue;
        if (dist(p.x, p.y, o.x, o.y) < 54) { target = { type: 'chest', obj: o }; break; }
      }
    }
    if (!target) {
      for (const c of this.caches) {
        if (c.dug) continue;
        if (dist(p.x, p.y, c.x, c.y) < 54) { target = { type: 'cache', obj: c }; break; }
      }
    }

    if (target?.type === 'extract') {
      if (this.input.interactHeld) {
        ex.progress = Math.min(1, ex.progress + dt / 2.4);
        if (ex.progress >= 1) this.finish(true);
      } else ex.progress = Math.max(0, ex.progress - dt * 1.3);
      this.prompt = {
        key: 'E', text: ex.progress > 0.02 ? `ЭВАКУАЦИЯ ${Math.round(ex.progress * 100)}%` : 'ДЕРЖИ E · ЭВАКУАЦИЯ',
        progress: ex.progress, kind: 'extract',
      };
    } else if (target?.type === 'marker') {
      if (this.input.interactHeld) target.obj.hold = Math.min(1, (target.obj.hold || 0) + dt / 0.85);
      else target.obj.hold = Math.max(0, (target.obj.hold || 0) - dt * 2);
      this.prompt = {
        key: 'E',
        text: `ДЕРЖИ E · ${this.mission.marker} ${this.mission.found}/${this.mission.total}`,
        progress: target.obj.hold || 0,
        kind: 'marker',
      };
      if ((target.obj.hold || 0) >= 1) this.collectMissionMarker(target.obj);
    } else if (target?.type === 'bag') {
      this.prompt = { key: 'E', text: `ОТКРЫТЬ СУМКУ · ${this.packs.length}`, kind: 'bag' };
    } else if (target?.type === 'chest') {
      this.prompt = { key: 'E', text: 'ОТКРЫТЬ СУНДУК', kind: 'chest' };
    } else if (target?.type === 'cache') {
      if (this.input.interactHeld) target.obj.hold = Math.min(1, (target.obj.hold || 0) + dt / 0.9);
      else target.obj.hold = Math.max(0, (target.obj.hold || 0) - dt * 2);
      this.prompt = { key: 'E', text: 'ДЕРЖИ E · РАСКОПАТЬ ПРИКОП', progress: target.obj.hold || 0, kind: 'cache' };
      if ((target.obj.hold || 0) >= 1) this.digCache(target.obj);
    } else if (this.waveState === 'clear') {
      this.prompt = { text: 'ПЕРЕДЫШКА · ПОДЛЕЧИСЬ И ОТКРОЙ СУМКУ', kind: 'info' };
    } else if (ex.open) {
      this.prompt = { text: 'ЭВАКУАЦИЯ ОТКРЫТА · БЕГИ К КРУГУ', kind: 'info' };
    }

    if (this.interactPressed) {
      if (target?.type === 'bag') this.openBag();
      else if (target?.type === 'chest') this.openChest(target.obj);
    }
    this.interactPressed = false;
  }

  collectMissionMarker(m) {
    if (!this.mission || m.taken) return;
    m.taken = true;
    this.mission.found++;
    this.fishRun += 14;
    this.gainXp(25);
    this.heal(15);
    audio.chest();
    this.glitchHit(0.4);
    this.shake = 5;
    this.ring(m.x, m.y, 160, '#ffd24a', 7, 0.6);
    this.burst(m.x, m.y, '#ffd24a', 24, 150, 4);
    this.float(`${this.mission.marker} ${this.mission.found}/${this.mission.total}`, m.x, m.y - 36, {
      color: '#ffd24a', size: 22, glitch: true,
    });
    this.feed(`МЕТКА НАЙДЕНА · ${this.mission.marker} ${this.mission.found}/${this.mission.total}`);
    if (this.mission.found >= this.mission.total) {
      this.mission.complete = true;
      this.toast('ЦЕЛЬ МИССИИ ВЫПОЛНЕНА', 'evo');
      this.feed(this.endgameReady
        ? 'ЦЕЛЬ ВЫПОЛНЕНА · ЭВАКУАЦИЯ ОТКРЫТА'
        : 'ЦЕЛЬ ВЫПОЛНЕНА · ЭВАКУАЦИЯ АКТИВИРУЕТСЯ ПОСЛЕ 8-Й ВОЛНЫ');
      this.float('ЦЕЛЬ ВЫПОЛНЕНА', this.player.x, this.player.y - 60, {
        color: '#d8ff55', size: 32, glitch: true, life: 1.6,
      });
      if (this.endgameReady) this.openExtraction();
    } else {
      this.toast(`ОСТАЛОСЬ МЕТОК: ${this.mission.total - this.mission.found}`, 'info');
    }
  }

  openChest(o) {
    if (o.taken) return;
    o.taken = true;
    this.gainPack('chest');
    this.fishRun += 12;
    this.stats.caches++;
    audio.chest();
    this.glitchHit(0.4);
    this.ring(o.x, o.y, 120, '#ffd24a', 6, 0.5);
    this.burst(o.x, o.y, '#ffd24a', 20, 120, 4);
    this.feed('СУНДУК ОТКРЫТ · +12 РЫБ · ПАКЕТ МУТАЦИЙ');
  }

  digCache(c) {
    if (c.dug) return;
    c.dug = true;
    this.stats.caches++;
    this.burst(c.x, c.y, '#c9a76b', 22, 130, 4);
    this.ring(c.x, c.y, 60, '#c9a76b', 4, 0.4);
    const roll = Math.random();
    if (roll < 0.28) {
      const fish = 18 + Math.floor(Math.random() * 18);
      this.fishRun += fish;
      this.feed(`ПРИКОП · РЫБА +${fish}`);
      this.float(`+${fish} РЫБ`, c.x, c.y - 20, { color: '#7de8ff', size: 18 });
    } else if (roll < 0.52) {
      this.heal(35);
      this.feed('ПРИКОП · МОЛОКО +35 HP');
      this.float('+35 HP', c.x, c.y - 20, { color: '#c9ffe0', size: 18 });
    } else if (roll < 0.7) {
      this.player.valerianT = 20;
      this.feed('ПРИКОП · ВАЛЕРИАНА 20 С');
      this.float('VALERIANA!', c.x, c.y - 22, { color: '#ffd24a', size: 22, glitch: true });
    } else if (roll < 0.9) {
      this.gainPack('cache');
      this.feed('ПРИКОП · ПАКЕТ МУТАЦИЙ');
    } else {
      this.fishRun += 15;
      this.feed('ПРИКОП · ЗАСАДА!');
      this.toast('ЗАСАДА ИЗ ПРИКОПА', 'boss');
      this.glitchHit(0.6);
      for (let i = 0; i < 2; i++) {
        this.warnSpawn({ species: 'marten', role: 'ambusher', elite: i === 0, scale: 1.2 }, c.x + (i ? 60 : -60), c.y - 40, 0.2);
      }
    }
    audio.chest();
  }

  // ==== stash / perks =======================================================
  allowedPerks() {
    return Object.entries(PERKS).filter(([, p]) => this.mode === 'campaign' || !p.campaignOnly);
  }

  rollOffers() {
    const p = this.player;
    const allowed = this.allowedPerks();
    const uniqueCount = Object.keys(p.mutations).length;
    let pool;
    if (uniqueCount < 6) {
      pool = allowed.filter(([id, def]) => !p.mutations[id] && (p.mutations[id] || 0) < def.max);
    } else {
      pool = allowed.filter(([id, def]) => (p.mutations[id] || 0) > 0 && (p.mutations[id] || 0) < def.max);
    }
    if (pool.length < 3) {
      for (const [id, def] of allowed) {
        if (!pool.some(([pid]) => pid === id) && (p.mutations[id] || 0) < def.max) pool.push([id, def]);
      }
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3).map(([id]) => id);
  }

  gainPack(reason = '') {
    const offers = this.rollOffers();
    if (!offers.length) {
      this.heal(30);
      this.fishRun += 20;
      this.feed('ВСЕ МУТАЦИИ СОБРАНЫ · ЛЕЧЕНИЕ +30 · РЫБА +20');
      return;
    }
    this.packs.push(offers);
    this.stats.packs++;
    this.emit('pack', this.packs.length);
    this.toast(`ПАКЕТ МУТАЦИЙ В СУМКЕ · ${this.packs.length} (E / TAB)`, 'pack');
    this.glitchHit(0.18);
    audio.chest();
  }

  openBag() {
    if ((this.phase !== 'play' && this.phase !== 'paused') || !this.packs.length) return;
    this._bagReturn = this.phase;
    this.phase = 'stash';
    this.emit('pause', false);
    this.emit('stash', {
      offers: this.packs[0],
      count: this.packs.length,
      level: this.player.level,
      safe: this.inSafe,
    });
  }

  chooseMutation(id) {
    if (this.phase !== 'stash' || !this.packs.length) return;
    const offers = this.packs[0];
    if (!offers.includes(id)) return;
    const p = this.player;
    const def = PERKS[id];
    p.mutations[id] = (p.mutations[id] || 0) + 1;
    this.recalc();
    this.feed(`МУТАЦИЯ: ${def.name}${p.mutations[id] > 1 ? ' ×' + p.mutations[id] : ''}`);
    this.toast(`${def.icon} ${def.name}`, 'mutation');
    audio.level();
    this.glitchHit(0.3);
    this.ring(p.x, p.y, 100, '#d8ff55', 5, 0.45);
    this.checkEvolutions();
    this.packs.shift();
    this.phase = this._bagReturn === 'paused' ? 'paused' : 'play';
    if (this.phase === 'paused') this.emit('pause', true);
    this.emit('stash-close');
    if (this.packs.length) this.toast(`ОСТАЛИСЬ ПАКЕТЫ: ${this.packs.length}`, 'pack');
  }

  checkEvolutions() {
    const p = this.player;
    for (const evo of EVOLUTIONS) {
      if (p.evolutions.has(evo.id)) continue;
      const ok = Object.entries(evo.need).every(([k, n]) => (p.mutations[k] || 0) >= n);
      if (!ok) continue;
      p.evolutions.add(evo.id);
      this.recalc();
      this.toast(`ЭВОЛЮЦИЯ: ${evo.name}`, 'evo');
      this.feed(`ЭВОЛЮЦИЯ · ${evo.name} — ${evo.desc}`);
      this.float(evo.name, p.x, p.y - 60, { color: evo.color, size: 34, glitch: true, life: 1.6 });
      this.ring(p.x, p.y, 160, evo.color, 7, 0.7);
      audio.yowl();
      this.glitchHit(1);
      this.shake = 14;
    }
  }

  // ==== achievements / end ==================================================
  unlock(id) {
    if (this.achDone.has(id)) return;
    this.achDone.add(id);
    const ach = meta.unlock(id);
    if (ach) {
      this.emit('achievement', ach);
      audio.chest();
    }
    if (meta.data.fish >= 500) {
      if (!meta.hasAch('fish500')) {
        const a = meta.unlock('fish500');
        if (a) this.emit('achievement', a);
      }
    }
  }

  die() {
    if (this.phase !== 'play') return;
    this.player.hp = 0;
    this.shake = 22;
    this.glitchHit(1);
    this.emit('flash', { color: '#ff0000', alpha: 0.45 });
    audio.lose();
    this.feed('СИГНАЛ ПОТЕРЯН');
    this.finish(false);
  }

  finish(win) {
    if (this.phase === 'won' || this.phase === 'dead') return;
    this.phase = win ? 'won' : 'dead';
    this.extraction.progress = win ? 1 : this.extraction.progress;
    const p = this.player;
    const packsLeft = this.packs.length;
    const bonus = win ? packsLeft * 6 : 0;
    let payout;
    let score;
    if (this.mode === 'prototype') {
      payout = 0;
      score = Math.round(
        this.kills * 12 + p.level * 55 + Math.max(0, this.prototypeT) * 2 +
        (this.stats.bossKills ? 350 : 0) + this.fishRun * 2
      );
      meta.recordPrototype({ score, kills: this.kills, wave: this.wave, time: this.time, level: p.level, extracted: win });
    } else {
      const base = this.fishRun + this.wave * 3 + p.level * 2 + bonus;
      payout = win ? base : Math.floor(base * 0.25);
      score = Math.round(this.kills * 10 + this.wave * 80 + p.level * 30 + (win ? 500 : 0));
      meta.bank(payout);
      meta.record(this.map.id, {
        wave: this.wave, kills: this.kills, time: this.time, level: p.level,
        extracted: win, score,
      });
      if (win) this.unlock('extract');
      if (meta.data.fish >= 500) this.unlock('fish500');
    }
    music.playMenu();
    if (win) audio.win();
    const summary = {
      win,
      mode: this.mode,
      mapId: this.map.id,
      mapName: this.map.name,
      kills: this.kills,
      wave: this.wave,
      level: p.level,
      time: this.mode === 'prototype' ? this.prototypeT : this.time,
      fish: this.fishRun,
      payout,
      bonus,
      score,
      packs: this.stats.packs,
      packsLeft,
      bosses: this.stats.bossKills,
      caches: this.stats.caches,
      rage: Math.round(p.rage),
      evolutions: [...p.evolutions],
      mutations: { ...p.mutations },
      mission: this.mission ? {
        name: this.mission.name,
        found: this.mission.found,
        total: this.mission.total,
        complete: this.mission.complete,
      } : null,
    };
    this.emit('end', summary);
  }

  abandon() {
    if (this.phase !== 'play' && this.phase !== 'paused') return;
    this.phase = 'play';
    this.finish(false);
  }

  toMenu() {
    this.phase = 'menu';
    this.emit('menu');
    music.playMenu();
  }

  // ==== fx ==================================================================
  updateFx(dt) {
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.08, dt);
      pt.vy *= Math.pow(0.08, dt);
      pt.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const t of this.texts) {
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.2, dt);
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const r of this.rings) {
      r.life -= dt;
      r.r = lerp(r.r, r.maxR, Math.min(1, dt * 10));
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
    if (this.zonesActive) {
      for (const z of this.zonesActive) z.life -= dt;
      this.zonesActive = this.zonesActive.filter((z) => z.life > 0);
    }
  }

  moveCircle(ent, dx, dy, isEnemy) {
    ent.x += dx;
    ent.y += dy;
    for (const o of this.nearObstacles(ent.x, ent.y, ent.r + 110)) {
      const ddx = ent.x - o.x;
      const ddy = ent.y - o.y;
      const rr = o.r + ent.r;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 < rr * rr && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        ent.x = o.x + (ddx / d) * rr;
        ent.y = o.y + (ddy / d) * rr;
      }
    }
    ent.x = clamp(ent.x, this.bounds.x1, this.bounds.x2);
    ent.y = clamp(ent.y, this.bounds.y1, this.bounds.y2);
  }

  // convenience for UI/render
  get rageStageIndex() { return this.rageStage(); }
  get rageName() { return RAGE_STAGES[this.rageStage()].name; }
  get comboName() {
    const c = this.player?.combo || 0;
    let n = '';
    for (const t of COMBO_TIERS) if (c >= t.at) n = t.name;
    return n;
  }
  get isFeral() { return this.player && this.player.rage >= 50; }
  get remaining() { return this.mode === 'prototype' ? Math.max(0, 300 - this.prototypeT) : 0; }
  get objective() {
    if (!this.player) return '';
    if (this.extraction.open) return 'ЭВАКУАЦИЯ ОТКРЫТА';
    if (this.mode === 'prototype') {
      const m = Math.floor(this.prototypeT / 60) + 1;
      return `ПРОТОТИП · МИНУТА ${Math.min(5, m)}/5`;
    }
    if (this.mission) {
      if (!this.mission.complete) {
        return `МИССИЯ «${this.mission.name}» · ${this.mission.found}/${this.mission.total} ${this.mission.marker}`;
      }
      if (!this.endgameReady) return 'ЦЕЛЬ ВЫПОЛНЕНА · ДОЖИВИ ДО 8-Й ВОЛНЫ';
      return 'ЦЕЛЬ ВЫПОЛНЕНА · БЕГИ НА ЭВАКУАЦИЮ';
    }
    if (this.waveState === 'clear') return 'ПЕРЕДЫШКА · ОТКРОЙ СУМКУ';
    return 'ЦЕЛЬ: 8 ВОЛН → ЭВАКУАЦИЯ';
  }
}
