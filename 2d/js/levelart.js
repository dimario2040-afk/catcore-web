// CAT CORE 2D — level art painter.
// Turns an authored level plan into one painted 4800x3200 place. The same
// canvas is used by the camera, the radar and the full field map, so the map
// screen is literally the level, not a graph of collision vertices.

import { TAU } from './config.js';
import { clamp, lerp, dist, rgba, mulberry32 } from './utils.js';

const FONT = "'Russo One', 'Bebas Neue', Impact, 'Arial Black', sans-serif";
const MONO = "'IBM Plex Mono', Consolas, monospace";
const WALL_THICK = 30;

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roundedPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function softShadow(ctx, x, y, w, h, alpha = 0.4, blur = 16) {
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${alpha})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = 8;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.08, y + h * 0.18, Math.max(6, w * 0.55), Math.max(4, h * 0.42), 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function splitWall(w) {
  const horizontal = Math.abs(w.y2 - w.y1) < Math.abs(w.x2 - w.x1);
  const a = horizontal ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
  const b = horizontal ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
  const gaps = (w.gaps || [])
    .map(([g1, g2]) => [Math.max(a, Math.min(g1, g2)), Math.min(b, Math.max(g1, g2))])
    .filter(([g1, g2]) => g2 > g1)
    .sort((p, q) => p[0] - q[0]);
  const out = [];
  let cur = a;
  for (const [g1, g2] of gaps) {
    if (g1 > cur + 8) out.push([cur, g1]);
    cur = Math.max(cur, g2);
  }
  if (b > cur + 8) out.push([cur, b]);
  return out.map(([u1, u2]) => horizontal
    ? { x1: u1, y1: w.y1, x2: u2, y2: w.y2, style: w.style, outdoor: w.outdoor, horizontal: true }
    : { x1: w.x1, y1: u1, x2: w.x2, y2: u2, style: w.style, outdoor: w.outdoor, horizontal: false });
}

const MATERIALS = {
  concrete: { base: '#2a3330', light: '#48534c', dark: '#121917', line: 'rgba(8,13,11,0.5)' },
  ice: { base: '#2b3d43', light: '#7fa4a8', dark: '#101c20', line: 'rgba(180,235,240,0.14)' },
  asphalt: { base: '#1c2221', light: '#383f3b', dark: '#0b0f0e', line: 'rgba(6,9,8,0.55)' },
  wood: { base: '#33261c', light: '#5d4630', dark: '#140e0a', line: 'rgba(10,6,4,0.55)' },
  grass: { base: '#1c2f20', light: '#3c5532', dark: '#0b150d', line: 'rgba(8,16,10,0.45)' },
  sand: { base: '#3a3629', light: '#625b45', dark: '#1b1913', line: 'rgba(20,17,10,0.4)' },
  stone: { base: '#34352d', light: '#5c5d4e', dark: '#171812', line: 'rgba(12,13,10,0.55)' },
  tile: { base: '#283532', light: '#4d5d57', dark: '#101816', line: 'rgba(8,13,12,0.5)' },
  water: { base: '#132f38', light: '#2b5c66', dark: '#081418', line: 'rgba(120,210,220,0.12)' },
  carpet: { base: '#28251e', light: '#48412f', dark: '#100f0b', line: 'rgba(8,7,5,0.45)' },
  dirt: { base: '#2c261c', light: '#4e4230', dark: '#120f0a', line: 'rgba(10,8,5,0.45)' },
};

const WALLS = {
  metal: { base: '#39443f', top: '#637269', edge: '#1a211e', rust: 'rgba(122,72,42,0.4)' },
  brick: { base: '#463730', top: '#6c5344', edge: '#211814', rust: 'rgba(90,50,32,0.35)' },
  stone: { base: '#424235', top: '#6b6a56', edge: '#1e1e18', rust: 'rgba(80,90,50,0.3)' },
  hedge: { base: '#1d3a22', top: '#365f39', edge: '#0c1a0e', rust: 'rgba(80,120,60,0.25)' },
  wood: { base: '#3d2c1e', top: '#624a31', edge: '#1a120b', rust: 'rgba(110,70,40,0.3)' },
  tile: { base: '#34433f', top: '#5b6b64', edge: '#161e1c', rust: 'rgba(100,90,70,0.3)' },
  ice: { base: '#33464b', top: '#6f9296', edge: '#132124', rust: 'rgba(160,220,230,0.18)' },
  fence: { base: '#3a423e', top: '#69736c', edge: '#171c1a', rust: 'rgba(120,80,50,0.4)' },
};

export class LevelArt {
  constructor(renderer, game, level, scale = 0.5) {
    this.r = renderer;
    this.game = game;
    this.level = level;
    this.scale = scale;
    this.canvas = null;
    this.ctx = null;
    this.rng = mulberry32(hashStr(level.id || game.map.id));
    this.patterns = {};
    this.photoPatterns = {};
    this.areaRects = level.areas || [];
  }

  build() {
    const L = this.level;
    const w = this.game.world.w;
    const h = this.game.world.h;
    const s = this.scale;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * s);
    c.height = Math.ceil(h * s);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.scale(s, s);
    this.canvas = c;
    this.ctx = ctx;
    this.patterns = {};

    this.paintBase(ctx, L);
    this.paintAreas(ctx, L);
    if (L.border === 'city') this.paintCityBorder(ctx, L);
    this.paintPaths(ctx, L);
    this.paintDecals(ctx, L);
    this.paintWallShadows(ctx, L);
    this.paintScene(ctx, L);
    this.paintLights(ctx, L);
    this.paintGrade(ctx, L);
    return this;
  }

  // ---------------------------------------------------------------- textures
  tileFor(name) {
    const rnd = mulberry32(hashStr('tile:' + name));
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const x = c.getContext('2d');
    const M = MATERIALS[name] || MATERIALS.concrete;
    x.fillStyle = M.base;
    x.fillRect(0, 0, 256, 256);

    // fine aggregate / grain
    for (let i = 0; i < 2600; i++) {
      const px = rnd() * 256;
      const py = rnd() * 256;
      const a = 0.035 + rnd() * 0.11;
      x.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(210,220,200,${a * 0.8})`;
      const sz = 0.6 + rnd() * 2.4;
      x.fillRect(px, py, sz, sz);
    }

    if (name === 'stone') {
      // irregular flagstones, not a perfect grid
      const srnd = mulberry32(hashStr('flagstones'));
      let y = 0;
      let row = 0;
      while (y < 256) {
        const hh = 34 + srnd() * 34;
        let sx = row % 2 ? -18 : 0;
        while (sx < 256) {
          const ww = 42 + srnd() * 46;
          sx += srnd() * 14;
          const shade = 0.5 + srnd() * 0.5;
          x.fillStyle = `rgba(${Math.round(52 * shade + 20)},${Math.round(52 * shade + 20)},${Math.round(42 * shade + 16)},0.55)`;
          x.strokeStyle = 'rgba(10,12,9,0.55)';
          x.lineWidth = 1.4;
          x.beginPath();
          x.moveTo(sx + 2, y + 3);
          x.lineTo(sx + ww - 3, y + 1 + srnd() * 3);
          x.lineTo(sx + ww - 1, y + hh - 3);
          x.lineTo(sx + 2 + srnd() * 3, y + hh - 1);
          x.closePath();
          x.fill();
          x.stroke();
          sx = sx + ww + 3;
        }
        y += hh + 2;
        row++;
      }
      for (let i = 0; i < 40; i++) {
        x.fillStyle = `rgba(${60 + srnd() * 40},${90 + srnd() * 40},${50 + srnd() * 30},${0.08 + srnd() * 0.12})`;
        x.beginPath();
        x.ellipse(srnd() * 256, srnd() * 256, 3 + srnd() * 10, 2 + srnd() * 5, srnd() * TAU, 0, TAU);
        x.fill();
      }
    } else if (name === 'tile') {
      x.strokeStyle = M.line;
      x.lineWidth = 2;
      for (let p = 0; p <= 256; p += 42) {
        x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 256); x.stroke();
        x.beginPath(); x.moveTo(0, p); x.lineTo(256, p); x.stroke();
      }
      for (let i = 0; i < 14; i++) {
        x.fillStyle = `rgba(10,14,12,${0.06 + rnd() * 0.16})`;
        x.beginPath();
        x.ellipse(rnd() * 256, rnd() * 256, 8 + rnd() * 30, 4 + rnd() * 16, rnd() * TAU, 0, TAU);
        x.fill();
      }
    } else if (name === 'concrete') {
      // faint, staggered saw-cut joints
      x.strokeStyle = 'rgba(8,13,11,0.28)';
      x.lineWidth = 1.5;
      for (let p = 0; p <= 256; p += 128) {
        x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 256); x.stroke();
        x.beginPath(); x.moveTo(0, p); x.lineTo(256, p); x.stroke();
      }
      for (let i = 0; i < 18; i++) {
        x.strokeStyle = `rgba(5,8,6,${0.1 + rnd() * 0.2})`;
        x.lineWidth = 0.7 + rnd();
        x.beginPath();
        let px = rnd() * 256;
        let py = rnd() * 256;
        x.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (rnd() - 0.5) * 42;
          py += (rnd() - 0.5) * 42;
          x.lineTo(px, py);
        }
        x.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const g = x.createRadialGradient(rnd() * 256, rnd() * 256, 2, rnd() * 256, rnd() * 256, 40 + rnd() * 60);
        g.addColorStop(0, `rgba(190,205,185,${0.04 + rnd() * 0.04})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
      }
    } else if (name === 'wood') {
      x.strokeStyle = 'rgba(10,7,4,0.6)';
      x.lineWidth = 2;
      for (let p = 0; p < 256; p += 32) {
        x.beginPath(); x.moveTo(0, p); x.lineTo(256, p); x.stroke();
        x.strokeStyle = `rgba(110,82,52,${0.08 + rnd() * 0.12})`;
        for (let i = 0; i < 3; i++) {
          x.beginPath();
          const yy = p + 3 + rnd() * 25;
          x.moveTo(0, yy);
          x.bezierCurveTo(80, yy + (rnd() - 0.5) * 5, 170, yy + (rnd() - 0.5) * 5, 256, yy);
          x.stroke();
        }
        x.strokeStyle = 'rgba(10,7,4,0.6)';
      }
      for (let i = 0; i < 12; i++) {
        x.fillStyle = 'rgba(15,10,6,0.5)';
        x.beginPath(); x.arc(rnd() * 256, rnd() * 256, 1.2 + rnd() * 1.4, 0, TAU); x.fill();
      }
    } else if (name === 'grass' || name === 'dirt') {
      for (let i = 0; i < 900; i++) {
        x.strokeStyle = name === 'grass'
          ? (rnd() < 0.5 ? `rgba(90,130,70,${0.12 + rnd() * 0.2})` : `rgba(12,24,14,${0.2 + rnd() * 0.3})`)
          : `rgba(90,72,46,${0.1 + rnd() * 0.2})`;
        x.lineWidth = 0.7 + rnd() * 1.2;
        const px = rnd() * 256;
        const py = rnd() * 256;
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + (rnd() - 0.5) * 7, py - 2 - rnd() * 7);
        x.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const g = x.createRadialGradient(rnd() * 256, rnd() * 256, 1, rnd() * 256, rnd() * 256, 20 + rnd() * 50);
        g.addColorStop(0, `rgba(90,80,45,${0.04 + rnd() * 0.05})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
      }
    } else if (name === 'sand') {
      for (let i = 0; i < 90; i++) {
        x.strokeStyle = `rgba(120,108,78,${0.04 + rnd() * 0.08})`;
        x.lineWidth = 1 + rnd() * 2;
        x.beginPath();
        const yy = rnd() * 256;
        x.moveTo(0, yy);
        x.bezierCurveTo(70, yy - 8 - rnd() * 8, 180, yy + 8 + rnd() * 8, 256, yy);
        x.stroke();
      }
      for (let i = 0; i < 24; i++) {
        x.fillStyle = `rgba(220,210,185,${0.12 + rnd() * 0.2})`;
        x.beginPath(); x.arc(rnd() * 256, rnd() * 256, 1 + rnd() * 2.4, 0, TAU); x.fill();
      }
    } else if (name === 'ice') {
      for (let i = 0; i < 22; i++) {
        x.strokeStyle = `rgba(190,235,240,${0.06 + rnd() * 0.12})`;
        x.lineWidth = 0.8 + rnd() * 1.2;
        x.beginPath();
        let px = rnd() * 256;
        let py = rnd() * 256;
        x.moveTo(px, py);
        for (let k = 0; k < 3; k++) {
          px += (rnd() - 0.5) * 46;
          py += (rnd() - 0.5) * 46;
          x.lineTo(px, py);
        }
        x.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const g = x.createRadialGradient(rnd() * 256, rnd() * 256, 1, rnd() * 256, rnd() * 256, 26 + rnd() * 40);
        g.addColorStop(0, `rgba(190,240,245,${0.08 + rnd() * 0.08})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
      }
    } else if (name === 'asphalt') {
      for (let i = 0; i < 30; i++) {
        x.fillStyle = `rgba(65,68,60,${0.08 + rnd() * 0.12})`;
        x.beginPath();
        const px = rnd() * 256;
        const py = rnd() * 256;
        x.ellipse(px, py, 8 + rnd() * 30, 4 + rnd() * 14, rnd() * TAU, 0, TAU);
        x.fill();
      }
      for (let i = 0; i < 10; i++) {
        x.strokeStyle = `rgba(5,7,6,${0.18 + rnd() * 0.2})`;
        x.lineWidth = 0.7 + rnd();
        x.beginPath();
        let px = rnd() * 256;
        let py = rnd() * 256;
        x.moveTo(px, py);
        for (let k = 0; k < 5; k++) {
          px += (rnd() - 0.5) * 50;
          py += (rnd() - 0.5) * 50;
          x.lineTo(px, py);
        }
        x.stroke();
      }
    } else if (name === 'water') {
      for (let i = 0; i < 55; i++) {
        x.strokeStyle = `rgba(120,200,210,${0.035 + rnd() * 0.08})`;
        x.lineWidth = 1 + rnd() * 1.6;
        x.beginPath();
        const yy = rnd() * 256;
        x.moveTo(0, yy);
        x.bezierCurveTo(80, yy + (rnd() - 0.5) * 10, 180, yy + (rnd() - 0.5) * 10, 256, yy);
        x.stroke();
      }
    } else if (name === 'carpet') {
      for (let i = 0; i < 1800; i++) {
        x.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.1)' : 'rgba(160,150,110,0.05)';
        x.fillRect(rnd() * 256, rnd() * 256, 1, 1);
      }
    }

    // seamless wrap: copy 3px border across
    x.drawImage(c, 0, 0, 256, 3, 0, 253, 256, 3);
    x.drawImage(c, 0, 0, 3, 256, 253, 0, 3, 256);
    return c;
  }

  pattern(ctx, name) {
    if (!this.patterns[name]) {
      this.patterns[name] = ctx.createPattern(this.tileFor(name), 'repeat');
    }
    return this.patterns[name];
  }

  photoPattern(ctx) {
    const id = this.game.map.id;
    if (this.photoPatterns[id] !== undefined) return this.photoPatterns[id];
    const img = this.r.images[id];
    const crop = {
      warehouse: { x: 360, y: 260, w: 600, h: 380 },
      garden: { x: 500, y: 520, w: 420, h: 220 },
      aztec: { x: 80, y: 560, w: 420, h: 200 },
      beach: { x: 80, y: 520, w: 460, h: 240 },
      roof: { x: 300, y: 480, w: 540, h: 240 },
      metro: { x: 280, y: 430, w: 560, h: 260 },
      balashikha: { x: 300, y: 470, w: 540, h: 240 },
    }[id];
    if (!img || !img.complete || !img.naturalWidth || !crop) {
      return null;
    }
    const cw = crop.w;
    const ch = crop.h;
    const tile = document.createElement('canvas');
    tile.width = cw * 2;
    tile.height = ch * 2;
    const tx = tile.getContext('2d');
    const part = (dx, dy, fx, fy) => {
      tx.save();
      tx.translate(dx + cw / 2, dy + ch / 2);
      tx.scale(fx ? -1 : 1, fy ? -1 : 1);
      tx.drawImage(img, crop.x, crop.y, cw, ch, -cw / 2, -ch / 2, cw, ch);
      tx.restore();
    };
    part(0, 0, false, false);
    part(cw, 0, true, false);
    part(0, ch, false, true);
    part(cw, ch, true, true);
    tx.globalAlpha = 0.12;
    for (let i = 0; i < 260; i++) {
      tx.fillStyle = Math.random() < 0.5 ? '#0b1713' : '#c9d2b6';
      tx.fillRect(Math.random() * tile.width, Math.random() * tile.height, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    tx.globalAlpha = 1;
    const pat = ctx.createPattern(tile, 'repeat');
    this.photoPatterns[id] = pat;
    return pat;
  }

  // ------------------------------------------------------------------ floors
  paintBase(ctx, L) {
    const w = this.game.world.w;
    const h = this.game.world.h;
    const photo = this.photoPattern(ctx);
    ctx.fillStyle = this.pattern(ctx, L.ground || 'concrete');
    ctx.fillRect(0, 0, w, h);
    if (photo) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = photo;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = '#5f7456';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    const rnd = this.rng;
    // huge tonal patches so the repeat is not readable
    for (let i = 0; i < 28; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 260 + rnd() * 700;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rnd() < 0.42;
      g.addColorStop(0, light ? 'rgba(130,145,125,0.05)' : 'rgba(0,0,0,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // drains, manholes, utility plates
    for (let i = 0; i < 12; i++) {
      const x = 160 + rnd() * (w - 320);
      const y = 160 + rnd() * (h - 320);
      this.drawDrain(ctx, x, y, 20 + rnd() * 14);
    }
  }

  drawDrain(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath(); ctx.ellipse(0, 3, r * 1.2, r * 0.7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a201e';
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.62, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,130,118,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86, r * 0.5, 0, 0, TAU); ctx.stroke();
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.28, -r * 0.36);
      ctx.lineTo(i * r * 0.28, r * 0.36);
      ctx.stroke();
    }
    ctx.restore();
  }

  areaPath(ctx, a, blob) {
    if (!blob) {
      roundedPath(ctx, a.x, a.y, a.w, a.h, a.indoor ? 10 : 34);
      return;
    }
    const rnd = mulberry32(hashStr('area:' + (a.id || a.name)));
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    const rx = a.w / 2;
    const ry = a.h / 2;
    const n = a.floor === 'water' ? 22 : 18;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU;
      const jitter = a.floor === 'water' ? 0.06 : 0.035;
      const k = 1 - jitter + rnd() * jitter * 2;
      pts.push({
        x: cx + Math.cos(ang) * rx * k,
        y: cy + Math.sin(ang) * ry * k,
      });
    }
    ctx.beginPath();
    ctx.moveTo((pts[0].x + pts[n - 1].x) / 2, (pts[0].y + pts[n - 1].y) / 2);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    ctx.closePath();
  }

  paintAreas(ctx, L) {
    for (const a of L.areas || []) {
      ctx.save();
      const pad = 0;
      const x = a.x + pad;
      const y = a.y + pad;
      const w = a.w - pad * 2;
      const h = a.h - pad * 2;
      const blob = !a.indoor && a.floor !== 'stone' && a.floor !== 'tile' && a.floor !== 'wood';
      this.areaPath(ctx, { ...a, x, y, w, h }, blob);
      ctx.clip();
      ctx.globalAlpha = 0.92;
      const primary = {
        warehouse: 'concrete', garden: 'grass', aztec: 'stone',
        beach: 'sand', roof: 'asphalt', metro: 'tile', balashikha: 'asphalt',
      }[this.game.map.id];
      const usePhoto = a.floor === primary ? this.photoPattern(ctx) : null;
      if (usePhoto) {
        ctx.fillStyle = this.pattern(ctx, a.floor || 'concrete');
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = usePhoto;
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.92;
      } else {
        ctx.fillStyle = this.pattern(ctx, a.floor || 'concrete');
        ctx.fillRect(x, y, w, h);
      }
      if (usePhoto) {
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.1;
        ctx.fillStyle = '#5f7456';
        ctx.fillRect(x, y, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = 1;

      // large-scale tonal variation inside the area
      const grd = ctx.createRadialGradient(x + w * 0.5, y + h * 0.45, 0, x + w * 0.5, y + h * 0.45, Math.max(w, h) * 0.62);
      grd.addColorStop(0, rgba(a.light || '#d8ff55', 0.05));
      grd.addColorStop(0.55, 'rgba(0,0,0,0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.2)');
      ctx.fillStyle = grd;
      ctx.fillRect(x, y, w, h);

      // indoor perimeter shadow, like light falling away from the walls
      if (a.indoor) {
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 26;
        roundedPath(ctx, x + 8, y + 8, w - 16, h - 16, 8);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(180,200,180,0.035)';
        ctx.lineWidth = 2;
        roundedPath(ctx, x + 2, y + 2, w - 4, h - 4, 9);
        ctx.stroke();
      }
      ctx.restore();

      if (a.floor === 'water') {
        ctx.save();
        ctx.globalAlpha = 0.45;
        this.areaPath(ctx, { ...a, x, y, w, h }, true);
        ctx.strokeStyle = 'rgba(150,225,230,0.22)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.globalAlpha = 0.2;
        ctx.strokeStyle = 'rgba(220,245,240,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  paintCityBorder(ctx, L) {
    const b = L.bounds;
    const w = this.game.world.w;
    const h = this.game.world.h;
    const rnd = mulberry32(0xc17b0);
    const bands = [
      { x: 0, y: 0, w, h: b.y1 },
      { x: 0, y: b.y2, w, h: h - b.y2 },
      { x: 0, y: b.y1, w: b.x1, h: b.y2 - b.y1 },
      { x: b.x2, y: b.y1, w: w - b.x2, h: b.y2 - b.y1 },
    ];
    ctx.save();
    for (const band of bands) {
      ctx.fillStyle = '#05080a';
      ctx.fillRect(band.x, band.y, band.w, band.h);
    }
    // building tops below the roof
    for (let i = 0; i < 80; i++) {
      const side = Math.floor(rnd() * 4);
      let x = 0;
      let y = 0;
      let bw = 0;
      let bh = 0;
      if (side === 0) { x = rnd() * w; y = rnd() * (b.y1 - 40); bw = 40 + rnd() * 120; bh = 30 + rnd() * 60; }
      else if (side === 1) { x = rnd() * w; y = b.y2 + 20 + rnd() * (h - b.y2 - 60); bw = 40 + rnd() * 120; bh = 30 + rnd() * 60; }
      else if (side === 2) { x = rnd() * (b.x1 - 40); y = b.y1 + rnd() * (b.y2 - b.y1); bw = 30 + rnd() * 60; bh = 40 + rnd() * 120; }
      else { x = b.x2 + 20 + rnd() * (w - b.x2 - 60); y = b.y1 + rnd() * (b.y2 - b.y1); bw = 30 + rnd() * 60; bh = 40 + rnd() * 120; }
      ctx.fillStyle = `rgba(${10 + rnd() * 14},${14 + rnd() * 16},${18 + rnd() * 18},0.95)`;
      ctx.fillRect(x, y, bw, bh);
      // neon windows
      const cols = Math.max(1, Math.floor(bw / 14));
      const rows = Math.max(1, Math.floor(bh / 14));
      for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
          if (rnd() > 0.22) continue;
          ctx.fillStyle = rnd() < 0.4 ? 'rgba(255,210,120,0.5)' : rnd() < 0.5 ? 'rgba(255,93,210,0.45)' : 'rgba(125,232,255,0.4)';
          ctx.fillRect(x + 4 + gx * 14, y + 4 + gy * 14, 4, 3);
        }
      }
    }
    // roof edge shadow / parapet base
    const edge = ctx.createLinearGradient(0, b.y1, 0, b.y1 + 80);
    edge.addColorStop(0, 'rgba(0,0,0,0.5)');
    edge.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edge;
    ctx.fillRect(b.x1, b.y1, b.x2 - b.x1, 80);
    const edge2 = ctx.createLinearGradient(0, b.y2, 0, b.y2 - 80);
    edge2.addColorStop(0, 'rgba(0,0,0,0.5)');
    edge2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = edge2;
    ctx.fillRect(b.x1, b.y2 - 80, b.x2 - b.x1, 80);
    ctx.restore();
  }

  paintPaths(ctx, L) {
    const pts = L.route || [];
    if (pts.length < 2) return;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 3; pass++) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = pass === 0 ? 'rgba(10,14,12,0.18)' : pass === 1 ? 'rgba(150,158,138,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.lineWidth = pass === 0 ? 150 : pass === 1 ? 110 : 60;
      ctx.stroke();
    }
    // tyre marks on the main route only
    if (L.ground === 'concrete' || L.ground === 'asphalt') {
      for (let lane = -1; lane <= 1; lane += 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x + lane * 26, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x + lane * 26, pts[i].y);
        ctx.strokeStyle = 'rgba(5,8,6,0.16)';
        ctx.lineWidth = 9;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  paintDecals(ctx, L) {
    const rnd = this.rng;
    const decals = [];
    for (const a of L.areas || []) {
      const n = Math.round((a.w * a.h) / 16000) + 18;
      for (let i = 0; i < n; i++) {
        decals.push({
          x: a.x + 30 + rnd() * (a.w - 60),
          y: a.y + 30 + rnd() * (a.h - 60),
          floor: a.floor || 'concrete',
          type: this.decalType(a.floor, rnd),
        });
      }
    }
    for (const d of decals) this.drawDecal(ctx, d, rnd);

    // wall base grime
    for (const w of L.walls || []) {
      for (const s of splitWall(w)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 42;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1 + 8);
        ctx.lineTo(s.x2, s.y2 + 8);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  decalType(floor, rnd) {
    const lists = {
      concrete: ['stain', 'crack', 'puddle', 'oil', 'debris', 'paint', 'blood'],
      ice: ['frost', 'crack', 'stain', 'ice'],
      asphalt: ['stain', 'puddle', 'crack', 'paint', 'debris', 'bone'],
      grass: ['tuft', 'flower', 'dirt', 'leaf', 'moss', 'stone'],
      sand: ['ripple', 'shell', 'footprint', 'seaweed', 'stone'],
      stone: ['crack', 'moss', 'rubble', 'stain', 'blood'],
      wood: ['scratch', 'stain', 'blood', 'paper', 'dust'],
      tile: ['stain', 'crack', 'trash', 'puddle', 'grim'],
      water: ['ripple', 'foam'],
      carpet: ['stain', 'dust', 'paper', 'blood'],
      dirt: ['tuft', 'stone', 'dirt', 'bone', 'puddle'],
    };
    const arr = lists[floor] || lists.concrete;
    return arr[Math.floor(rnd() * arr.length)];
  }

  drawDecal(ctx, d, rnd) {
    const x = d.x;
    const y = d.y;
    const rot = rnd() * TAU;
    const sz = 6 + rnd() * 34;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    switch (d.type) {
      case 'stain': {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, sz);
        g.addColorStop(0, `rgba(8,12,10,${0.12 + rnd() * 0.22})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * (0.35 + rnd() * 0.35), 0, 0, TAU); ctx.fill();
        break;
      }
      case 'oil': {
        ctx.fillStyle = `rgba(6,8,9,${0.24 + rnd() * 0.26})`;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.9, sz * 0.5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(90,120,120,0.12)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.75, sz * 0.4, 0, 0, TAU); ctx.stroke();
        break;
      }
      case 'blood': {
        ctx.fillStyle = `rgba(74,12,14,${0.24 + rnd() * 0.3})`;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 0.75, sz * 0.32, 0, 0, TAU); ctx.fill();
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc((rnd() - 0.5) * sz * 1.8, (rnd() - 0.5) * sz, 1 + rnd() * 2.2, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case 'crack': {
        ctx.strokeStyle = `rgba(4,7,6,${0.18 + rnd() * 0.3})`;
        ctx.lineWidth = 0.8 + rnd() * 1.2;
        ctx.beginPath();
        ctx.moveTo(-sz, 0);
        for (let i = 1; i <= 5; i++) ctx.lineTo(-sz + (sz * 2 / 5) * i, (i % 2 ? 1 : -1) * sz * 0.28);
        ctx.stroke();
        break;
      }
      case 'puddle': {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, sz);
        g.addColorStop(0, 'rgba(30,70,78,0.3)');
        g.addColorStop(0.7, 'rgba(14,38,44,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 1.2, sz * 0.55, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(160,230,235,0.09)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(0, 0, sz * 1.05, sz * 0.46, 0, 0, TAU); ctx.stroke();
        break;
      }
      case 'paint': {
        ctx.strokeStyle = rnd() < 0.5 ? 'rgba(216,255,85,0.12)' : 'rgba(255,210,74,0.1)';
        ctx.lineWidth = 3 + rnd() * 5;
        ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.lineTo(sz, 0); ctx.stroke();
        break;
      }
      case 'debris': {
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = `rgba(${90 + rnd() * 60},${80 + rnd() * 50},${55 + rnd() * 40},${0.14 + rnd() * 0.2})`;
          ctx.fillRect((rnd() - 0.5) * sz * 1.6, (rnd() - 0.5) * sz, 2 + rnd() * 5, 1 + rnd() * 3);
        }
        break;
      }
      case 'moss': {
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = `rgba(${40 + rnd() * 30},${80 + rnd() * 40},${36 + rnd() * 20},${0.14 + rnd() * 0.2})`;
          ctx.beginPath();
          ctx.arc((rnd() - 0.5) * sz, (rnd() - 0.5) * sz, sz * 0.18, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case 'tuft': {
        for (let i = 0; i < 8; i++) {
          ctx.strokeStyle = `rgba(${50 + rnd() * 50},${85 + rnd() * 60},${40 + rnd() * 30},${0.16 + rnd() * 0.2})`;
          ctx.lineWidth = 0.7 + rnd();
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo((rnd() - 0.5) * 12, -4 - rnd() * 10);
          ctx.stroke();
        }
        break;
      }
      case 'flower': {
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = rnd() < 0.5 ? 'rgba(180,70,90,0.25)' : 'rgba(210,190,120,0.2)';
          ctx.beginPath();
          ctx.arc((rnd() - 0.5) * 18, (rnd() - 0.5) * 14, 1.4 + rnd() * 1.8, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case 'leaf': {
        ctx.fillStyle = `rgba(${90 + rnd() * 50},${80 + rnd() * 40},${40 + rnd() * 20},0.18)`;
        ctx.beginPath(); ctx.ellipse(0, 0, 3 + rnd() * 5, 1.4 + rnd() * 2, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'dirt': {
        ctx.fillStyle = `rgba(30,24,16,${0.1 + rnd() * 0.16})`;
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.4, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'stone': {
        ctx.fillStyle = 'rgba(85,85,74,0.22)';
        ctx.beginPath(); ctx.ellipse(0, 0, 2 + rnd() * 5, 1.5 + rnd() * 4, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'rubble': {
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = `rgba(${75 + rnd() * 40},${75 + rnd() * 40},${62 + rnd() * 30},0.24)`;
          ctx.fillRect((rnd() - 0.5) * 26, (rnd() - 0.5) * 20, 3 + rnd() * 6, 2 + rnd() * 4);
        }
        break;
      }
      case 'shell': {
        ctx.strokeStyle = 'rgba(220,210,180,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, 2 + rnd() * 3, 0, Math.PI); ctx.stroke();
        break;
      }
      case 'footprint': {
        ctx.fillStyle = 'rgba(12,10,7,0.18)';
        ctx.beginPath(); ctx.ellipse(0, 0, 2.4, 4.4, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'seaweed': {
        ctx.strokeStyle = 'rgba(40,70,40,0.2)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-sz, 0);
        ctx.bezierCurveTo(-sz * 0.4, -6, sz * 0.2, 6, sz, 0);
        ctx.stroke();
        break;
      }
      case 'frost': {
        ctx.strokeStyle = 'rgba(200,240,245,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-sz, 0); ctx.lineTo(sz, 0); ctx.stroke();
        break;
      }
      case 'ice': {
        ctx.fillStyle = 'rgba(180,230,235,0.06)';
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.5, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'scratch': {
        ctx.strokeStyle = 'rgba(10,6,4,0.2)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-sz + i * 4, -sz * 0.3);
          ctx.lineTo(sz + i * 4, sz * 0.3);
          ctx.stroke();
        }
        break;
      }
      case 'paper': {
        ctx.fillStyle = 'rgba(200,195,170,0.16)';
        ctx.fillRect(-5, -6, 10 + rnd() * 8, 7 + rnd() * 5);
        break;
      }
      case 'dust': {
        ctx.fillStyle = 'rgba(150,145,120,0.06)';
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.4, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'trash': {
        ctx.fillStyle = 'rgba(180,180,160,0.15)';
        ctx.fillRect(-3, -2, 6, 4);
        ctx.fillStyle = 'rgba(120,100,70,0.2)';
        ctx.fillRect(2, 1, 4, 3);
        break;
      }
      case 'grim': {
        ctx.fillStyle = 'rgba(10,15,12,0.12)';
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.4, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'ripple': {
        ctx.strokeStyle = 'rgba(140,220,225,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.35, 0, 0, TAU); ctx.stroke();
        break;
      }
      case 'foam': {
        ctx.fillStyle = 'rgba(220,240,235,0.1)';
        ctx.beginPath(); ctx.ellipse(0, 0, sz, sz * 0.25, 0, 0, TAU); ctx.fill();
        break;
      }
      case 'bone': {
        ctx.strokeStyle = 'rgba(200,195,170,0.18)';
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------- walls
  styleFor(name, outdoor) {
    if (name && WALLS[name]) return name;
    if (outdoor) return 'fence';
    return this.level.wallStyle || 'metal';
  }

  paintWallShadows(ctx, L) {
    for (const w of L.walls || []) {
      for (const s of splitWall(w)) {
        const style = this.styleFor(s.style, s.outdoor);
        if (style === 'fence') continue;
        ctx.save();
        ctx.translate(18, 22);
        ctx.strokeStyle = 'rgba(0,0,0,0.38)';
        ctx.lineWidth = WALL_THICK * 1.35;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  paintScene(ctx, L) {
    const list = [];
    for (const w of L.walls || []) {
      for (const s of splitWall(w)) {
        const horizontal = Math.abs(s.y2 - s.y1) < 1;
        const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
        const chunks = Math.max(1, Math.ceil(len / 150));
        for (let i = 0; i < chunks; i++) {
          const t1 = i / chunks;
          const t2 = (i + 1) / chunks;
          list.push({
            kind: 'wall',
            z: horizontal ? s.y1 + 10 : lerp(s.y1, s.y2, t2) + 10,
            s: {
              x1: lerp(s.x1, s.x2, t1), y1: lerp(s.y1, s.y2, t1),
              x2: lerp(s.x1, s.x2, t2), y2: lerp(s.y1, s.y2, t2),
              style: s.style, outdoor: s.outdoor,
            },
          });
        }
      }
    }
    for (const p of L.props || []) {
      list.push({ kind: 'prop', z: p.y + (p.h ? p.h / 2 : p.r || 0) * 0.6, p });
    }
    list.sort((a, b) => a.z - b.z);
    for (const it of list) {
      if (it.kind === 'wall') this.drawWall(ctx, it.s);
      else this.paintProp(ctx, it.p);
    }
  }

  drawWall(ctx, s) {
    const style = this.styleFor(s.style, s.outdoor);
    const W = WALLS[style] || WALLS.metal;
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    if (len < 2) return;
    ctx.save();
    ctx.translate((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2);
    ctx.rotate(Math.atan2(dy, dx));

    if (style === 'fence') {
      this.drawFence(ctx, len, W);
      ctx.restore();
      return;
    }

    // body
    ctx.fillStyle = W.edge;
    ctx.fillRect(-len / 2 - 2, -WALL_THICK / 2 - 1, len + 4, WALL_THICK + 2);
    ctx.fillStyle = W.base;
    ctx.fillRect(-len / 2, -WALL_THICK / 2, len, WALL_THICK);
    // top face
    ctx.fillStyle = W.top;
    ctx.fillRect(-len / 2, -WALL_THICK / 2 - 4, len, 9);
    // top highlight
    ctx.fillStyle = 'rgba(220,235,220,0.12)';
    ctx.fillRect(-len / 2, -WALL_THICK / 2 - 5, len, 2);
    // bottom edge occlusion
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-len / 2, WALL_THICK / 2 - 4, len, 6);
    // south face: gives the wall a little height
    const face = ctx.createLinearGradient(0, WALL_THICK / 2, 0, WALL_THICK / 2 + 22);
    face.addColorStop(0, 'rgba(0,0,0,0.35)');
    face.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = face;
    ctx.fillRect(-len / 2, WALL_THICK / 2, len, 22);
    // side shading
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(-len / 2, WALL_THICK / 2 - 8, len, 4);

    // panel seams / material detail
    const step = style === 'brick' ? 34 : style === 'wood' ? 30 : style === 'stone' ? 54 : 42;
    for (let x = -len / 2 + step; x < len / 2; x += step) {
      ctx.strokeStyle = 'rgba(6,9,7,0.3)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, -WALL_THICK / 2 + 2);
      ctx.lineTo(x, WALL_THICK / 2 - 2);
      ctx.stroke();
    }
    if (style === 'brick') {
      ctx.strokeStyle = 'rgba(20,12,10,0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.lineTo(len / 2, 0);
      ctx.stroke();
    }
    if (style === 'stone') {
      for (let x = -len / 2 + 12; x < len / 2; x += 46) {
        ctx.fillStyle = 'rgba(90,86,70,0.2)';
        ctx.fillRect(x, -WALL_THICK / 2 + 4, 28, 8);
      }
      for (let i = 0; i < Math.floor(len / 70); i++) {
        ctx.fillStyle = 'rgba(60,90,50,0.16)';
        ctx.beginPath();
        ctx.arc(-len / 2 + (i * 97) % Math.max(20, len), WALL_THICK / 2 - 6, 5 + (i % 4) * 3, 0, TAU);
        ctx.fill();
      }
      // carved glyphs
      for (let i = 0; i < Math.floor(len / 110); i++) {
        const gx = -len / 2 + 34 + i * 110;
        ctx.strokeStyle = 'rgba(210,180,110,0.16)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(gx, 0, 6, 0, TAU);
        ctx.moveTo(gx - 8, 0); ctx.lineTo(gx - 2, 0);
        ctx.moveTo(gx + 2, 0); ctx.lineTo(gx + 8, 0);
        ctx.moveTo(gx, -8); ctx.lineTo(gx, -2);
        ctx.stroke();
      }
    }
    if (style === 'hedge') {
      for (let x = -len / 2 + 8; x < len / 2; x += 16) {
        ctx.fillStyle = (x / 16) % 2 ? 'rgba(50,100,58,0.5)' : 'rgba(28,62,34,0.5)';
        ctx.beginPath();
        ctx.arc(x, -4 + Math.sin(x * 0.09) * 3, 8 + (Math.abs(x) % 5), 0, TAU);
        ctx.fill();
      }
    }
    if (style === 'wood') {
      for (let x = -len / 2 + 8; x < len / 2; x += 28) {
        ctx.strokeStyle = 'rgba(20,12,8,0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, -WALL_THICK / 2 + 2); ctx.lineTo(x, WALL_THICK / 2 - 2); ctx.stroke();
      }
    }
    if (style === 'metal' || style === 'tile' || style === 'ice') {
      // rivets and rust streaks
      for (let x = -len / 2 + 18; x < len / 2; x += 42) {
        ctx.fillStyle = 'rgba(210,230,210,0.18)';
        ctx.beginPath(); ctx.arc(x, -WALL_THICK / 2 + 3, 1.3, 0, TAU); ctx.fill();
      }
      const rnd = this.rng;
      for (let i = 0; i < Math.max(1, Math.floor(len / 160)); i++) {
        ctx.fillStyle = W.rust;
        const rx = -len / 2 + rnd() * len;
        ctx.fillRect(rx, -WALL_THICK / 2 + 4, 2 + rnd() * 3, 10 + rnd() * 12);
      }
    }

    // posters / marks
    if (len > 140) {
      const rnd = this.rng;
      if (rnd() < 0.4) {
        ctx.save();
        ctx.translate((rnd() - 0.5) * len * 0.65, -WALL_THICK / 2 + 2);
        ctx.rotate((rnd() - 0.5) * 0.08);
        ctx.fillStyle = 'rgba(190,180,150,0.13)';
        ctx.fillRect(-18, -10, 36, 24);
        ctx.fillStyle = 'rgba(30,30,25,0.35)';
        ctx.fillRect(-12, -5, 24, 2);
        ctx.fillRect(-12, 0, 17, 2);
        ctx.restore();
      }
      if (rnd() < 0.55) {
        // bullet holes
        for (let i = 0; i < 2; i++) {
          const bx = -len / 2 + 20 + rnd() * Math.max(1, len - 40);
          ctx.fillStyle = 'rgba(4,5,4,0.7)';
          ctx.beginPath(); ctx.arc(bx, (rnd() - 0.5) * 10, 1.5 + rnd() * 2, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(190,200,180,0.12)';
          ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.arc(bx, (rnd() - 0.5) * 10, 3 + rnd() * 2, 0, TAU); ctx.stroke();
        }
      }
    }

    // end caps
    ctx.fillStyle = W.top;
    ctx.fillRect(-len / 2 - 2, -WALL_THICK / 2 - 3, 4, WALL_THICK + 6);
    ctx.fillRect(len / 2 - 2, -WALL_THICK / 2 - 3, 4, WALL_THICK + 6);
    ctx.restore();
  }

  drawFence(ctx, len, W) {
    const step = 62;
    // chain link mesh
    ctx.strokeStyle = 'rgba(150,165,155,0.18)';
    ctx.lineWidth = 1;
    for (let x = -len / 2; x < len / 2; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, -12); ctx.lineTo(x + 12, 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 12, -12); ctx.lineTo(x, 12); ctx.stroke();
    }
    // rails
    ctx.strokeStyle = W.base;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-len / 2, -13); ctx.lineTo(len / 2, -13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-len / 2, 13); ctx.lineTo(len / 2, 13); ctx.stroke();
    // posts
    for (let x = -len / 2; x <= len / 2; x += step) {
      ctx.fillStyle = W.top;
      ctx.fillRect(x - 2.5, -16, 5, 32);
      ctx.fillStyle = 'rgba(210,230,210,0.18)';
      ctx.fillRect(x - 1, -16, 1.5, 32);
    }
    // barbed top
    ctx.strokeStyle = 'rgba(170,185,170,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-len / 2, -17); ctx.lineTo(len / 2, -17); ctx.stroke();
  }

  // ------------------------------------------------------------------- props
  paintProp(ctx, p) {
    const draw = this['p_' + (p.type || 'crate')];
    if (draw) draw.call(this, ctx, p);
    else this.r['prop' + (p.type ? p.type[0].toUpperCase() + p.type.slice(1) : 'Crate')]?.call(this.r, ctx, p);
  }

  p_crate(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.3, o.r * 0.8);
    const w = o.r * 1.35;
    const h = o.r;
    ctx.fillStyle = '#3d2d1d';
    ctx.fillRect(-w, -h, w * 2, h * 1.25);
    ctx.fillStyle = '#5a452c';
    ctx.beginPath();
    ctx.moveTo(-w, -h);
    ctx.lineTo(-w * 0.65, -h * 1.35);
    ctx.lineTo(w * 0.9, -h * 1.25);
    ctx.lineTo(w, -h * 0.92);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(14,9,5,0.7)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-w, -h, w * 2, h * 1.2);
    ctx.beginPath();
    ctx.moveTo(-w, -h);
    ctx.lineTo(w * 0.9, -h * 1.25);
    ctx.moveTo(-w, -h * 0.45);
    ctx.lineTo(w, -h * 0.45);
    ctx.stroke();
    ctx.fillStyle = 'rgba(216,255,85,0.18)';
    ctx.font = `700 ${Math.max(7, o.r * 0.25)}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('МЯСО', 0, -h * 0.35);
    ctx.restore();
  }

  p_barrel(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#3c3020';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.5, o.r, o.r * 0.36, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4c3b26';
    ctx.fillRect(-o.r, -o.r * 0.5, o.r * 2, o.r * 0.9);
    ctx.fillStyle = '#635036';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.55, o.r, o.r * 0.36, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(20,14,8,0.5)';
    ctx.lineWidth = 1.2;
    for (let y = -o.r * 0.2; y < o.r * 0.4; y += o.r * 0.3) {
      ctx.beginPath(); ctx.ellipse(0, y, o.r, o.r * 0.25, 0, 0, Math.PI); ctx.stroke();
    }
    ctx.restore();
  }

  p_pallet(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    this.shadowEllipse(ctx, { r: Math.max(o.w, o.h) * 0.45 }, o.w * 0.55, o.h * 0.5);
    ctx.fillStyle = '#4a3824';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#5b452b' : '#3b2b1a';
      ctx.fillRect(-o.w / 2 + 4, -o.h / 2 + 6 + i * (o.h - 12) / 5, o.w - 8, (o.h - 12) / 5 - 3);
    }
    ctx.strokeStyle = 'rgba(12,8,4,0.5)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.restore();
  }

  p_rack(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#242b28';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#465049';
      g.fillRect(-w / 2, -h / 2, w, h * 0.32);
      g.fillStyle = 'rgba(0,0,0,0.28)';
      for (let i = 0; i < 5; i++) g.fillRect(-w / 2 + i * w / 5, -h / 2, 3, h);
      // hanging hooks / meat
      for (let i = 0; i < Math.floor(w / 60); i++) {
        const hx = -w / 2 + 30 + i * 60;
        g.strokeStyle = 'rgba(190,200,190,0.35)';
        g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(hx, -h / 2 + 4); g.lineTo(hx, -h / 2 + 22); g.stroke();
        g.fillStyle = 'rgba(100,32,34,0.55)';
        g.beginPath(); g.ellipse(hx, -h / 2 + 27, 7, 13, 0, 0, TAU); g.fill();
      }
    });
  }

  p_shelf(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
      g.fillStyle = '#2b3330';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#414d47';
      g.fillRect(-w / 2, -h / 2, w * 0.14, h);
      g.fillRect(w / 2 - w * 0.14, -h / 2, w * 0.14, h);
      const rows = Math.max(2, Math.round(h / 100));
      for (let r = 0; r < rows; r++) {
        const yy = -h / 2 + 16 + r * (h - 32) / rows;
        g.fillStyle = '#56645b';
        g.fillRect(-w / 2 + 3, yy, w - 6, 5);
        for (let i = 0; i < Math.floor(w / 44); i++) {
          g.fillStyle = i % 3 === 0 ? '#6a5335' : i % 3 === 1 ? '#4b5a42' : '#5c4a30';
          g.fillRect(-w / 2 + 10 + i * 44, yy - 18 - (i % 2) * 4, 28, 18 + (i % 2) * 4);
          g.fillStyle = 'rgba(0,0,0,0.22)';
          g.fillRect(-w / 2 + 10 + i * 44, yy - 6, 28, 6);
        }
      }
      g.strokeStyle = 'rgba(8,12,10,0.5)';
      g.lineWidth = 1.2;
      g.strokeRect(-w / 2, -h / 2, w, h);
    });
  }

  p_truck(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      // trailer
      g.fillStyle = '#2a3331';
      g.fillRect(-w / 2, -h / 2, w * 0.72, h);
      g.fillStyle = '#3e4a46';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w * 0.72 - 8, h - 8);
      // tarp ribs
      g.strokeStyle = 'rgba(8,12,10,0.45)';
      g.lineWidth = 1.4;
      for (let x = -w / 2 + 16; x < -w / 2 + w * 0.72; x += 34) {
        g.beginPath(); g.moveTo(x, -h / 2 + 4); g.lineTo(x, h / 2 - 4); g.stroke();
      }
      // cab
      g.fillStyle = '#4b3525';
      g.fillRect(w / 2 - w * 0.28, -h * 0.42, w * 0.28, h * 0.84);
      g.fillStyle = '#20302f';
      g.fillRect(w / 2 - w * 0.25, -h * 0.34, w * 0.19, h * 0.68);
      g.fillStyle = 'rgba(160,220,220,0.22)';
      g.fillRect(w / 2 - w * 0.23, -h * 0.3, w * 0.15, h * 0.24);
      // wheels
      g.fillStyle = '#0e1211';
      for (const wx of [-w * 0.3, -w * 0.1, w * 0.2]) {
        g.beginPath(); g.ellipse(wx, -h / 2, 14, 6, 0, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(wx, h / 2, 14, 6, 0, 0, TAU); g.fill();
      }
      g.fillStyle = 'rgba(255,210,74,0.2)';
      g.fillRect(w / 2 - w * 0.27, -h * 0.1, w * 0.2, 3);
    });
  }

  p_forklift(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#7a5a1f';
      g.fillRect(-w / 2, -h / 2, w * 0.7, h);
      g.fillStyle = '#b18a2a';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w * 0.64, h - 6);
      g.fillStyle = '#1a211f';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, w * 0.22, h - 16);
      g.fillStyle = '#3b4741';
      g.fillRect(-w / 2 + w * 0.36, -h * 0.28, w * 0.26, h * 0.56);
      // forks
      g.fillStyle = '#3d4743';
      g.fillRect(w / 2 - 4, -h * 0.34, w * 0.34, 6);
      g.fillRect(w / 2 - 4, h * 0.28, w * 0.34, 6);
      g.fillStyle = '#0d1110';
      g.beginPath(); g.ellipse(-w * 0.22, -h / 2, 10, 5, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-w * 0.22, h / 2, 10, 5, 0, 0, TAU); g.fill();
    });
  }

  p_conveyor(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#242e2b';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#384641';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      for (let y = -h / 2 + 12; y < h / 2; y += 22) {
        g.fillStyle = 'rgba(12,17,15,0.5)';
        g.fillRect(-w / 2 + 6, y, w - 12, 4);
      }
      g.fillStyle = 'rgba(110,28,30,0.35)';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.ellipse(-w / 2 + 20 + (i * 47) % Math.max(20, w - 40), -h / 2 + 30 + i * (h - 60) / 4, 13, 7, 0.4, 0, TAU);
        g.fill();
      }
    });
  }

  p_cage(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = 'rgba(160,175,160,0.55)';
      g.lineWidth = 2;
      for (let x = -w / 2; x <= w / 2; x += 14) {
        g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x, h / 2); g.stroke();
      }
      for (let y = -h / 2; y <= h / 2; y += 14) {
        g.beginPath(); g.moveTo(-w / 2, y); g.lineTo(w / 2, y); g.stroke();
      }
      g.strokeStyle = 'rgba(220,230,215,0.28)';
      g.lineWidth = 3;
      g.strokeRect(-w / 2, -h / 2, w, h);
      g.fillStyle = 'rgba(180,190,170,0.22)';
      g.font = `700 9px ${MONO}`;
      g.textAlign = 'center';
      g.fillText('КОТ', 0, 3);
    });
  }

  p_manifestTable(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#4a3826';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#665039';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.fillStyle = 'rgba(210,205,175,0.6)';
      g.fillRect(-w * 0.2, -h * 0.25, w * 0.42, h * 0.5);
      g.fillStyle = 'rgba(40,35,25,0.45)';
      for (let i = 0; i < 4; i++) g.fillRect(-w * 0.17, -h * 0.18 + i * h * 0.12, w * 0.33, 1.4);
    });
  }

  p_desk(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a3024';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#554634';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.fillStyle = '#202826';
      g.fillRect(-w * 0.22, -h * 0.26, w * 0.26, h * 0.5);
      g.fillStyle = 'rgba(125,232,255,0.16)';
      g.fillRect(-w * 0.2, -h * 0.22, w * 0.2, h * 0.4);
      g.fillStyle = 'rgba(210,205,175,0.4)';
      g.fillRect(w * 0.05, -h * 0.18, w * 0.2, h * 0.36);
    });
  }

  p_cabinet(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#39423d';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#515d56';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.strokeStyle = 'rgba(10,14,12,0.5)';
      g.lineWidth = 1;
      const n = Math.max(2, Math.round(h / 60));
      for (let i = 1; i < n; i++) {
        g.beginPath(); g.moveTo(-w / 2 + 4, -h / 2 + i * h / n); g.lineTo(w / 2 - 4, -h / 2 + i * h / n); g.stroke();
      }
      g.fillStyle = 'rgba(210,230,210,0.25)';
      g.fillRect(-2, -h * 0.4, 4, 8);
    });
  }

  p_safe(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#242b28';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#3d4a44';
      g.fillRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
      g.strokeStyle = 'rgba(210,230,210,0.2)';
      g.lineWidth = 1.5;
      g.strokeRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20);
      g.fillStyle = '#b18a2a';
      g.beginPath(); g.arc(w * 0.15, 0, 8, 0, TAU); g.fill();
      g.fillStyle = '#1a211f';
      g.beginPath(); g.arc(w * 0.15, 0, 3, 0, TAU); g.fill();
    });
  }

  p_chair(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.7);
    ctx.fillStyle = '#2e352f';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.75, 0, TAU); ctx.fill();
    ctx.fillStyle = '#454e45';
    ctx.beginPath(); ctx.arc(0, -2, o.r * 0.62, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_radio(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = '#2a302d';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.fillStyle = 'rgba(125,232,255,0.3)';
    ctx.fillRect(-o.w * 0.32, -o.h * 0.2, o.w * 0.3, o.h * 0.4);
    ctx.strokeStyle = 'rgba(200,220,200,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(o.w * 0.2, -o.h / 2); ctx.lineTo(o.w * 0.2, -o.h / 2 - 18); ctx.stroke();
    ctx.restore();
  }

  p_bloodTrail(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.strokeStyle = 'rgba(70,10,12,0.35)';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-90, -12);
    ctx.bezierCurveTo(-30, 18, 30, -22, 100, 8);
    ctx.stroke();
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      ctx.fillStyle = `rgba(80,12,14,${0.2 + (i % 3) * 0.08})`;
      ctx.beginPath();
      ctx.arc(-90 + t * 190, 0 + Math.sin(t * 9) * 8, 1.5 + (i % 4), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  p_hook(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.strokeStyle = 'rgba(190,200,190,0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(0, 6); ctx.stroke();
    ctx.strokeStyle = 'rgba(190,200,190,0.5)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(4, 8, 7, -0.4, 3.4); ctx.stroke();
    ctx.restore();
  }

  p_meat(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = 'rgba(95,28,30,0.6)';
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 22, 0.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(170,70,62,0.3)';
    ctx.beginPath(); ctx.ellipse(-3, -5, 6, 11, 0.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_freezerDoor(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = '#465755';
    ctx.fillRect(-70, -12, 140, 24);
    ctx.fillStyle = 'rgba(190,230,235,0.25)';
    ctx.fillRect(-66, -8, 132, 6);
    ctx.strokeStyle = 'rgba(10,15,15,0.5)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-70, -12, 140, 24);
    ctx.restore();
  }

  p_rollDoor(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = '#2f3a37';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.strokeStyle = 'rgba(150,165,155,0.2)';
    ctx.lineWidth = 1;
    for (let y = -o.h / 2 + 8; y < o.h / 2; y += 12) {
      ctx.beginPath(); ctx.moveTo(-o.w / 2, y); ctx.lineTo(o.w / 2, y); ctx.stroke();
    }
    ctx.restore();
  }

  p_dumpster(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#24332c';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#354b3f';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h * 0.2);
      g.strokeStyle = 'rgba(8,11,9,0.5)';
      g.lineWidth = 1.2;
      g.strokeRect(-w / 2, -h / 2, w, h);
    });
  }

  p_dogHouse(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2c1e';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#56402a';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = '#17120d';
      g.beginPath();
      g.ellipse(0, h * 0.12, w * 0.18, h * 0.32, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(210,190,150,0.15)';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, 12, h - 16);
    });
  }

  p_kennel(ctx, o) {
    this.p_cage(ctx, o);
  }

  p_bonePile(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    for (let i = 0; i < 9; i++) {
      const a = i * 1.9;
      const r = 8 + (i % 4) * 9;
      ctx.save();
      ctx.translate(Math.cos(a) * r, Math.sin(a) * r * 0.5);
      ctx.rotate(a);
      ctx.strokeStyle = 'rgba(205,198,170,0.32)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  p_chain(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.strokeStyle = 'rgba(180,190,180,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-30, -14);
    ctx.bezierCurveTo(0, 10, 20, -20, 60, 10);
    ctx.stroke();
    ctx.restore();
  }

  p_carWreck(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#352d2c';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#563b35';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = '#1b2424';
      g.beginPath(); g.ellipse(-w * 0.2, 0, w * 0.15, h * 0.3, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(w * 0.2, 0, w * 0.15, h * 0.3, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(210,100,80,0.22)';
      g.fillRect(w * 0.2, -h * 0.1, w * 0.2, 4);
    });
  }

  p_garage(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#333b36';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4a544d';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.strokeStyle = 'rgba(10,14,12,0.5)';
      g.lineWidth = 1.2;
      for (let x = -w / 2 + 8; x < w / 2; x += 18) {
        g.beginPath(); g.moveTo(x, -h / 2 + 6); g.lineTo(x, h / 2 - 6); g.stroke();
      }
    });
  }

  p_tree(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.8, o.r * 0.9);
    ctx.fillStyle = '#2b2016';
    ctx.fillRect(-o.r * 0.12, -o.r * 1.2, o.r * 0.24, o.r * 1.2);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      const x = Math.cos(a) * o.r * 0.62;
      const y = -o.r * 1.45 + Math.sin(a) * o.r * 0.45;
      ctx.fillStyle = i % 2 ? '#1d3a26' : '#24482d';
      ctx.beginPath(); ctx.arc(x, y, o.r * 0.62, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(157,255,154,0.08)';
    ctx.beginPath(); ctx.arc(0, -o.r * 1.5, o.r * 0.85, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_hedge(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.4, o.r * 0.7);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#1c3a24' : '#22472a';
      ctx.beginPath();
      ctx.arc((i - 2.5) * o.r * 0.38, -o.r * (0.2 + (i % 2) * 0.16), o.r * 0.55, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  p_fountain(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.5, o.r * 0.9);
    ctx.fillStyle = '#4e5048';
    ctx.beginPath(); ctx.ellipse(0, 0, o.r, o.r * 0.58, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2f5d68';
    ctx.beginPath(); ctx.ellipse(0, -4, o.r * 0.82, o.r * 0.42, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#77786a';
    ctx.fillRect(-6, -o.r * 0.9, 12, o.r * 0.9);
    ctx.fillStyle = 'rgba(200,240,240,0.28)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.95, 12, 5, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_pillar(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32(hashStr('pillar:' + Math.floor(o.x) + ':' + Math.floor(o.y)));
    const hh = o.r * (1.5 + rnd() * 0.9);
    const broken = rnd() < 0.3;
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#4a473a';
    ctx.fillRect(-o.r * 0.5, -hh, o.r, hh);
    ctx.fillStyle = '#6a6552';
    ctx.fillRect(-o.r * 0.7, -hh - o.r * 0.25, o.r * 1.4, o.r * 0.28);
    if (broken) {
      ctx.fillStyle = '#3b382c';
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.7, -hh - o.r * 0.25);
      ctx.lineTo(-o.r * 0.1, -hh - o.r * 0.55);
      ctx.lineTo(o.r * 0.35, -hh - o.r * 0.15);
      ctx.lineTo(o.r * 0.7, -hh - o.r * 0.3);
      ctx.lineTo(o.r * 0.7, -hh - o.r * 0.05);
      ctx.lineTo(-o.r * 0.7, -hh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#332f26';
    ctx.fillRect(-o.r * 0.8, -o.r * 0.1, o.r * 1.6, o.r * 0.25);
    // vertical crack
    if (rnd() < 0.6) {
      ctx.strokeStyle = 'rgba(12,12,8,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      let cx = (rnd() - 0.5) * o.r * 0.6;
      ctx.moveTo(cx, -hh * 0.1);
      for (let k = 0; k < 4; k++) {
        cx += (rnd() - 0.5) * 6;
        ctx.lineTo(cx, -hh * 0.1 - (k + 1) * hh * 0.2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  p_altar(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.4, o.r * 0.8);
    ctx.fillStyle = '#3f3a30';
    ctx.beginPath();
    ctx.moveTo(-o.r, 0); ctx.lineTo(-o.r * 0.75, -o.r * 0.9);
    ctx.lineTo(o.r * 0.75, -o.r * 0.9); ctx.lineTo(o.r, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5b5545';
    ctx.fillRect(-o.r * 0.85, -o.r * 1.1, o.r * 1.7, o.r * 0.24);
    ctx.fillStyle = 'rgba(255,90,50,0.35)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 1.16, o.r * 0.34, o.r * 0.12, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_stone(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#4b4b42';
    ctx.beginPath();
    ctx.moveTo(-o.r, 0); ctx.lineTo(-o.r * 0.7, -o.r * 0.8);
    ctx.lineTo(o.r * 0.2, -o.r * 1.05); ctx.lineTo(o.r, -o.r * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#626257';
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.7, -o.r * 0.8); ctx.lineTo(o.r * 0.2, -o.r * 1.05);
    ctx.lineTo(o.r * 0.4, -o.r * 0.55); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  p_brazier(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.6);
    ctx.fillStyle = '#30281f';
    ctx.fillRect(-o.r * 0.18, -o.r * 0.9, o.r * 0.36, o.r * 0.9);
    ctx.fillStyle = '#524634';
    ctx.beginPath(); ctx.ellipse(0, -o.r, o.r, o.r * 0.35, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,40,0.65)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 1.3, o.r * 0.35, o.r * 0.55, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_palm(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.7, o.r * 0.8);
    ctx.strokeStyle = '#4a3925';
    ctx.lineWidth = o.r * 0.16;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-o.r * 0.3, -o.r * 1.2, -o.r * 0.08, -o.r * 2.1); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      ctx.strokeStyle = i % 2 ? '#2b5a37' : '#1e432a';
      ctx.lineWidth = o.r * 0.11;
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.08, -o.r * 2.1);
      ctx.quadraticCurveTo(Math.cos(a) * o.r * 0.9, -o.r * 2.3 + Math.sin(a) * o.r * 0.5, Math.cos(a) * o.r * 1.5, -o.r * 1.9 + Math.sin(a) * o.r * 0.95);
      ctx.stroke();
    }
    ctx.restore();
  }

  p_rock(ctx, o) { this.p_stone(ctx, o); }

  p_umbrella(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.4, o.r * 0.8);
    ctx.strokeStyle = '#4c3c2a';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -o.r * 1.8); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(110,36,40,0.85)' : 'rgba(190,180,150,0.8)';
      ctx.beginPath();
      ctx.moveTo(0, -o.r * 1.8);
      ctx.arc(0, -o.r * 1.8, o.r * 1.4, Math.PI + (i / 6) * Math.PI, Math.PI + ((i + 1) / 6) * Math.PI);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  p_ac(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.3, o.r * 0.7);
    ctx.fillStyle = '#3c443f';
    ctx.fillRect(-o.r, -o.r * 0.8, o.r * 2, o.r);
    ctx.fillStyle = '#56625a';
    ctx.fillRect(-o.r * 0.9, -o.r * 1.0, o.r * 1.8, o.r * 0.28);
    ctx.strokeStyle = '#252b28';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(0, -o.r * 0.24, o.r * 0.44, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-o.r * 0.3, -o.r * 0.24); ctx.lineTo(o.r * 0.3, -o.r * 0.24); ctx.stroke();
    ctx.fillStyle = 'rgba(255,93,210,0.4)';
    ctx.font = `700 8px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('AC-04', 0, -o.r * 0.58);
    ctx.restore();
  }

  p_vent(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.6);
    ctx.fillStyle = '#323a36';
    ctx.fillRect(-o.r, -o.r * 0.4, o.r * 2, o.r * 0.7);
    ctx.strokeStyle = '#1c211e';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.8 + i * o.r * 0.4, -o.r * 0.35);
      ctx.lineTo(-o.r * 0.8 + i * o.r * 0.4, o.r * 0.25);
      ctx.stroke();
    }
    ctx.restore();
  }

  p_dish(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.strokeStyle = '#4a544e';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -o.r * 1.4); ctx.stroke();
    ctx.fillStyle = '#68756d';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 1.5, o.r, o.r * 0.5, -0.25, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2e3632';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 1.48, o.r * 0.34, o.r * 0.18, -0.25, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_bench(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.3, o.r * 0.7);
    ctx.fillStyle = '#3a2c1c';
    ctx.fillRect(-o.r, -o.r * 0.3, o.r * 2, o.r * 0.6);
    ctx.fillStyle = '#59442c';
    ctx.fillRect(-o.r, -o.r * 0.38, o.r * 2, o.r * 0.3);
    ctx.fillStyle = '#24201a';
    ctx.fillRect(-o.r * 0.8, o.r * 0.2, 4, o.r * 0.5);
    ctx.fillRect(o.r * 0.8 - 4, o.r * 0.2, 4, o.r * 0.5);
    ctx.restore();
  }

  p_birch(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.4, o.r * 0.8);
    ctx.fillStyle = '#c8c8b4';
    ctx.fillRect(-o.r * 0.1, -o.r * 1.8, o.r * 0.2, o.r * 1.8);
    ctx.fillStyle = 'rgba(30,30,25,0.6)';
    for (let i = 0; i < 5; i++) ctx.fillRect(-o.r * 0.1, -o.r * (1.7 - i * 0.3), o.r * 0.2, 2);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      ctx.fillStyle = i % 2 ? '#294a2c' : '#335a34';
      ctx.beginPath(); ctx.arc(Math.cos(a) * o.r * 0.55, -o.r * 1.75 + Math.sin(a) * o.r * 0.4, o.r * 0.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  p_car(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3b3330';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#5c453c';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.fillStyle = '#1b2525';
      g.beginPath(); g.ellipse(-w * 0.16, 0, w * 0.16, h * 0.32, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(w * 0.2, 0, w * 0.14, h * 0.32, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(220,210,150,0.18)';
      g.fillRect(w / 2 - 12, -h * 0.3, 6, h * 0.22);
    });
  }

  p_playground(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.6, o.r * 0.8);
    ctx.strokeStyle = '#4c5a50';
    ctx.lineWidth = 3;
    ctx.strokeRect(-o.r, -o.r * 0.7, o.r * 2, o.r * 1.4);
    ctx.strokeStyle = '#7a6a42';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-o.r, -o.r * 0.7); ctx.lineTo(o.r, o.r * 0.7); ctx.stroke();
    ctx.fillStyle = 'rgba(180,100,60,0.4)';
    ctx.beginPath(); ctx.arc(o.r * 0.4, -o.r * 0.2, o.r * 0.3, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_garageBig(ctx, o) { this.p_garage(ctx, o); }
  p_flowerBed(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.fillStyle = 'rgba(52,40,24,0.6)';
    ctx.beginPath(); ctx.ellipse(0, 0, o.r * 1.4, o.r * 0.7, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 3 ? 'rgba(150,60,80,0.35)' : 'rgba(200,180,100,0.3)';
      ctx.beginPath(); ctx.arc((Math.random() - 0.5) * o.r * 2.2, (Math.random() - 0.5) * o.r, 1.5 + Math.random() * 2.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  p_fern(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 131 + o.y * 977) % 100000) + 7) >>> 0);
    this.shadowEllipse(ctx, o, o.r * 1.5, o.r * 0.7);
    const n = 9 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rnd() * 0.25;
      const len = o.r * (0.8 + rnd() * 0.8);
      const bend = (rnd() - 0.5) * 0.6;
      const ex = Math.cos(a) * len;
      const ey = Math.sin(a) * len * 0.75 - o.r * 0.3;
      ctx.strokeStyle = 'rgba(12,28,16,0.7)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a + bend) * len * 0.55, Math.sin(a + bend) * len * 0.42 - o.r * 0.25, ex, ey);
      ctx.stroke();
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(105,160,80,0.55)' : i % 3 === 1 ? 'rgba(62,115,60,0.6)' : 'rgba(38,82,44,0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a + bend) * len * 0.5, Math.sin(a + bend) * len * 0.38 - o.r * 0.2, ex, ey);
      ctx.stroke();
      // leaflets
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        const lx = Math.cos(a + bend * t) * len * t;
        const ly = Math.sin(a + bend * t) * len * t * 0.72 - o.r * 0.22 * t;
        const side = k % 2 ? 1 : -1;
        ctx.strokeStyle = `rgba(${50 + k * 10},${95 + k * 12},${45 + k * 8},0.5)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + Math.cos(a + side * 1.1) * o.r * 0.32, ly + Math.sin(a + side * 1.1) * o.r * 0.22);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  p_bush(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 313 + o.y * 719) % 100000) + 11) >>> 0);
    this.shadowEllipse(ctx, o, o.r * 1.7, o.r * 0.85);
    const layers = [
      ['rgba(12,32,18,0.9)', 1.0],
      ['rgba(28,62,34,0.9)', 0.82],
      ['rgba(44,88,44,0.85)', 0.62],
      ['rgba(72,125,58,0.75)', 0.42],
    ];
    for (const [col, scale] of layers) {
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const rr = rnd() * o.r * 0.55;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * rr, Math.sin(a) * rr * 0.6 - o.r * 0.2, o.r * scale * (0.4 + rnd() * 0.25), o.r * scale * (0.28 + rnd() * 0.2), rnd() * TAU, 0, TAU);
        ctx.fill();
      }
    }
    // tiny highlights
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = 'rgba(160,200,110,0.22)';
      ctx.beginPath();
      ctx.arc((rnd() - 0.5) * o.r * 1.4, (rnd() - 0.8) * o.r * 0.7, 1 + rnd() * 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  p_canopy(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 191 + o.y * 547) % 100000) + 3) >>> 0);
    ctx.globalAlpha = 0.9;
    const g = ctx.createRadialGradient(0, 0, o.r * 0.2, 0, 0, o.r);
    g.addColorStop(0, 'rgba(4,12,7,0.32)');
    g.addColorStop(1, 'rgba(4,12,7,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, o.r, 0, TAU); ctx.fill();
    for (let i = 0; i < 22; i++) {
      const a = rnd() * TAU;
      const rr = o.r * (0.2 + rnd() * 0.8);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(22,50,28,0.4)' : i % 3 === 1 ? 'rgba(14,35,20,0.35)' : 'rgba(8,22,13,0.4)';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * rr, Math.sin(a) * rr * 0.7, o.r * 0.28 * (0.6 + rnd()), o.r * 0.18 * (0.6 + rnd()), rnd() * TAU, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  p_vine(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 71 + o.y * 389) % 100000) + 5) >>> 0);
    ctx.strokeStyle = 'rgba(34,70,36,0.6)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const sx = (rnd() - 0.5) * o.r;
      ctx.beginPath();
      ctx.moveTo(sx, -o.r);
      ctx.bezierCurveTo(sx + (rnd() - 0.5) * 30, -o.r * 0.3, sx + (rnd() - 0.5) * 40, o.r * 0.4, sx + (rnd() - 0.5) * 30, o.r);
      ctx.stroke();
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = 'rgba(70,120,55,0.4)';
        ctx.beginPath();
        ctx.ellipse(sx + (rnd() - 0.5) * 30, -o.r + k * o.r * 0.5, 1.6 + rnd() * 2, 1 + rnd(), rnd() * TAU, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  p_totem(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#4a4536';
    ctx.fillRect(-o.r * 0.42, -o.r * 2.6, o.r * 0.84, o.r * 2.6);
    ctx.fillStyle = '#615945';
    ctx.fillRect(-o.r * 0.34, -o.r * 2.5, o.r * 0.68, o.r * 0.7);
    ctx.fillStyle = '#2b2a20';
    ctx.beginPath(); ctx.arc(-o.r * 0.12, -o.r * 2.25, 2.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(o.r * 0.12, -o.r * 2.25, 2.2, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,50,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-o.r * 0.2, -o.r * 2.05); ctx.lineTo(o.r * 0.2, -o.r * 2.05); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = 'rgba(20,18,12,0.4)';
      ctx.beginPath(); ctx.moveTo(-o.r * 0.4, -o.r * (1.8 - i * 0.4)); ctx.lineTo(o.r * 0.4, -o.r * (1.75 - i * 0.4)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(70,110,50,0.3)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.4, o.r * 0.5, o.r * 0.3, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_pyramid(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      const layers = 4;
      for (let l = layers - 1; l >= 0; l--) {
        const inset = l * Math.min(w, h) * 0.075;
        const lw = w - inset * 2;
        const lh = h - inset * 2;
        g.fillStyle = l === 0 ? '#2a2a21' : l % 2 ? '#3b3a2d' : '#434235';
        g.fillRect(-lw / 2, -lh / 2, lw, lh);
        g.fillStyle = l % 2 ? '#57533f' : '#625d48';
        g.fillRect(-lw / 2, -lh / 2, lw, lh * 0.22);
        g.strokeStyle = 'rgba(10,12,8,0.45)';
        g.lineWidth = 2;
        g.strokeRect(-lw / 2, -lh / 2, lw, lh);
      }
      // stairs on the south face
      const sw = w * 0.22;
      const sh = h * 0.3;
      g.fillStyle = '#6b644c';
      g.fillRect(-sw / 2, h / 2 - sh, sw, sh);
      g.strokeStyle = 'rgba(20,20,14,0.55)';
      g.lineWidth = 1.2;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(-sw / 2, h / 2 - sh + i * sh / 9);
        g.lineTo(sw / 2, h / 2 - sh + i * sh / 9);
        g.stroke();
      }
      // altar on top
      g.fillStyle = '#5b4230';
      g.fillRect(-w * 0.09, -h * 0.09, w * 0.18, h * 0.12);
      g.fillStyle = 'rgba(255,90,50,0.5)';
      g.beginPath(); g.ellipse(0, -h * 0.1, w * 0.04, h * 0.02, 0, 0, TAU); g.fill();
      // vines and moss
      const rnd = mulberry32((Math.floor((o.x + o.y) % 100000) + 17) >>> 0);
      for (let i = 0; i < 18; i++) {
        g.fillStyle = `rgba(${40 + rnd() * 40},${80 + rnd() * 50},${40 + rnd() * 30},0.26)`;
        g.beginPath();
        g.ellipse((rnd() - 0.5) * w * 0.9, (rnd() - 0.5) * h * 0.9, 4 + rnd() * 10, 2 + rnd() * 6, rnd() * TAU, 0, TAU);
        g.fill();
      }
      // braziers at corners of the top
      for (const sx of [-1, 1]) {
        g.fillStyle = 'rgba(255,140,60,0.6)';
        g.beginPath(); g.arc(sx * w * 0.06, -h * 0.18, 4, 0, TAU); g.fill();
      }
    });
  }

  p_mural(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-o.w / 2 + 4, -o.h / 2 + 5, o.w, o.h);
    ctx.fillStyle = '#46432f';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.strokeStyle = 'rgba(180,160,100,0.22)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-o.w / 2 + 5, -o.h / 2 + 5, o.w - 10, o.h - 10);
    const rnd = mulberry32((Math.floor((o.x + o.y * 7) % 100000) + 23) >>> 0);
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = 'rgba(200,170,90,0.18)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const x = -o.w / 2 + 12 + i * (o.w - 24) / 6;
      ctx.moveTo(x, -o.h / 2 + 14);
      ctx.lineTo(x + (rnd() - 0.5) * 10, o.h / 2 - 14);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(60,100,50,0.3)';
    ctx.beginPath(); ctx.ellipse(0, o.h * 0.2, o.w * 0.4, o.h * 0.2, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_idol(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#3a372a';
    ctx.fillRect(-o.r * 0.6, -o.r * 0.2, o.r * 1.2, o.r * 0.5);
    ctx.fillStyle = '#5c5743';
    ctx.fillRect(-o.r * 0.4, -o.r * 1.5, o.r * 0.8, o.r * 1.3);
    ctx.fillStyle = '#6e6850';
    ctx.beginPath(); ctx.arc(0, -o.r * 1.65, o.r * 0.32, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a2820';
    ctx.beginPath(); ctx.arc(-o.r * 0.1, -o.r * 1.7, 1.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(o.r * 0.1, -o.r * 1.7, 1.8, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_sacrifice(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3b382b';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#595340';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(70,12,14,0.35)';
      g.beginPath(); g.ellipse(0, 0, w * 0.3, h * 0.26, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(200,190,160,0.3)';
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-w * 0.24, -h * 0.1); g.lineTo(w * 0.2, h * 0.12); g.stroke();
      g.beginPath(); g.moveTo(-w * 0.2, h * 0.16); g.lineTo(w * 0.24, -h * 0.14); g.stroke();
    });
  }

  p_bridge(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2b1c';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#57402a';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.strokeStyle = 'rgba(14,9,5,0.5)';
      g.lineWidth = 1.2;
      for (let x = -w / 2 + 10; x < w / 2; x += 16) {
        g.beginPath(); g.moveTo(x, -h / 2 + 4); g.lineTo(x, h / 2 - 4); g.stroke();
      }
      g.strokeStyle = 'rgba(120,100,70,0.5)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(-w / 2, -h / 2 + 2); g.lineTo(w / 2, -h / 2 + 2); g.stroke();
      g.beginPath(); g.moveTo(-w / 2, h / 2 - 2); g.lineTo(w / 2, h / 2 - 2); g.stroke();
    });
  }

  p_gazebo(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.7, o.r * 0.9);
    ctx.fillStyle = '#2f2b22';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 1.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a4232';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.95, 0, TAU); ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.fillStyle = '#6b5c42';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * o.r * 0.85, Math.sin(a) * o.r * 0.85, o.r * 0.12, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#3d3122';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(216,255,85,0.12)';
    ctx.beginPath(); ctx.arc(0, -o.r * 0.1, o.r * 0.28, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_greenhouse(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = 'rgba(60,80,72,0.4)';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = 'rgba(150,180,160,0.4)';
      g.lineWidth = 2;
      for (let x = -w / 2; x <= w / 2; x += w / 4) {
        g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x, h / 2); g.stroke();
      }
      for (let y = -h / 2; y <= h / 2; y += h / 5) {
        g.beginPath(); g.moveTo(-w / 2, y); g.lineTo(w / 2, y); g.stroke();
      }
      g.fillStyle = 'rgba(30,60,32,0.5)';
      for (let i = 0; i < 8; i++) {
        g.beginPath();
        g.ellipse(-w * 0.3 + (i % 4) * w * 0.2, -h * 0.2 + Math.floor(i / 4) * h * 0.4, w * 0.09, h * 0.08, 0, 0, TAU);
        g.fill();
      }
    });
  }

  p_statue(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.3, o.r * 0.8);
    ctx.fillStyle = '#3b3a31';
    ctx.fillRect(-o.r * 0.7, -o.r * 0.2, o.r * 1.4, o.r * 0.5);
    ctx.fillStyle = '#5c5a4b';
    ctx.fillRect(-o.r * 0.35, -o.r * 1.6, o.r * 0.7, o.r * 1.4);
    ctx.fillStyle = '#6d6a58';
    ctx.beginPath(); ctx.arc(0, -o.r * 1.75, o.r * 0.26, 0, TAU); ctx.fill();
    ctx.fillStyle = '#26251e';
    ctx.beginPath(); ctx.arc(0, -o.r * 1.75, o.r * 0.1, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_pier(ctx, o) {
    this.p_bridge(ctx, o);
  }

  p_boat(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2c22';
      g.beginPath();
      g.moveTo(-w / 2, -h * 0.1);
      g.quadraticCurveTo(-w * 0.2, -h / 2, w / 2, -h * 0.15);
      g.quadraticCurveTo(w * 0.3, h / 2, -w / 2 + 10, h * 0.4);
      g.closePath();
      g.fill();
      g.fillStyle = '#5b4632';
      g.beginPath();
      g.moveTo(-w / 2 + 10, -h * 0.08);
      g.quadraticCurveTo(-w * 0.1, -h * 0.36, w / 2 - 10, -h * 0.12);
      g.quadraticCurveTo(w * 0.2, h * 0.34, -w / 2 + 16, h * 0.3);
      g.closePath();
      g.fill();
      g.fillStyle = '#24201a';
      g.fillRect(-w * 0.1, -h * 0.05, w * 0.18, h * 0.2);
      g.strokeStyle = 'rgba(200,190,160,0.3)';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.35, -h * 0.2); g.stroke();
    });
  }

  p_bar(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2b1e';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#5b4229';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(45,32,20,0.7)';
      g.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h * 0.4);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i % 2 ? 'rgba(70,120,70,0.5)' : 'rgba(150,110,60,0.5)';
        g.fillRect(-w / 2 + 16 + i * (w - 32) / 5, -h / 2 + 14, 6, 16);
      }
      g.fillStyle = 'rgba(216,255,85,0.25)';
      g.font = `700 8px ${MONO}`;
      g.textAlign = 'center';
      g.fillText('BAR', 0, -h / 2 + 48);
    });
  }

  p_lifeguard(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#4a3a26';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#6b5436';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = '#1a2423';
      g.fillRect(-w * 0.35, -h * 0.35, w * 0.7, h * 0.45);
      g.fillStyle = 'rgba(255,210,74,0.35)';
      g.fillRect(-w * 0.3, -h * 0.3, w * 0.6, 3);
      g.strokeStyle = 'rgba(200,210,180,0.3)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(w / 2 - 6, -h / 2); g.lineTo(w / 2 - 6, -h / 2 - 26); g.stroke();
      g.fillStyle = 'rgba(255,93,72,0.5)';
      g.fillRect(w / 2 - 18, -h / 2 - 24, 22, 10);
    });
  }

  p_neon(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.fillStyle = '#1a1d20';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.strokeStyle = 'rgba(255,93,210,0.75)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255,93,210,0.8)';
    ctx.shadowBlur = 16;
    ctx.strokeRect(-o.w / 2 + 8, -o.h / 2 + 8, o.w - 16, o.h - 16);
    ctx.strokeStyle = 'rgba(125,232,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-o.w * 0.3, 0); ctx.lineTo(-o.w * 0.05, -o.h * 0.25);
    ctx.lineTo(o.w * 0.12, o.h * 0.2); ctx.lineTo(o.w * 0.3, -o.h * 0.15);
    ctx.stroke();
    ctx.restore();
  }

  p_waterTower(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.8, o.r * 0.9);
    ctx.fillStyle = '#2e3532';
    for (const [dx, dy] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]]) {
      ctx.fillRect(dx * o.r - 3, dy * o.r - 3, 6, o.r * 0.7);
    }
    ctx.fillStyle = '#3e4a45';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.1, o.r * 0.85, o.r * 0.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#58665f';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.4, o.r * 0.75, o.r * 0.42, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(10,14,12,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.4, o.r * 0.75, o.r * 0.42, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  p_antenna(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.6);
    ctx.strokeStyle = '#4e5a54';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -o.r * 2.4); ctx.stroke();
    for (let i = 1; i <= 3; i++) {
      ctx.strokeStyle = 'rgba(130,150,140,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-o.r * 0.5, -o.r * i * 0.6); ctx.lineTo(o.r * 0.5, -o.r * i * 0.6); ctx.stroke();
    }
    ctx.fillStyle = '#68756d';
    ctx.beginPath(); ctx.ellipse(-o.r * 0.4, -o.r * 1.2, o.r * 0.32, o.r * 0.16, -0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,93,210,0.55)';
    ctx.beginPath(); ctx.arc(0, -o.r * 2.4, 2.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_train(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#262f2c';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#3b4a44';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = '#1a2220';
      for (let x = -w / 2 + 18; x < w / 2 - 20; x += 52) {
        g.fillRect(x, -h * 0.3, 36, h * 0.6);
        g.fillStyle = 'rgba(125,232,255,0.12)';
        g.fillRect(x + 3, -h * 0.26, 30, h * 0.52);
        g.fillStyle = '#1a2220';
      }
      g.fillStyle = 'rgba(216,255,85,0.3)';
      g.fillRect(-w * 0.2, -h / 2 + 2, 16, 4);
      g.fillStyle = 'rgba(255,93,72,0.4)';
      g.fillRect(w * 0.1, -h / 2 + 2, 10, 4);
    });
  }

  p_turnstile(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2c3531';
      g.fillRect(-w / 2, -h / 2, w, h);
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + 16 + i * (w - 32) / 4;
        g.fillStyle = '#5a665e';
        g.fillRect(x, -h / 2 + 4, 5, h - 8);
        g.fillStyle = 'rgba(216,255,85,0.3)';
        g.beginPath(); g.arc(x + 2, 0, 2, 0, TAU); g.fill();
      }
    });
  }

  p_ticket(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2d3834';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#46564f';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = '#15201d';
      g.fillRect(-w * 0.3, -h * 0.28, w * 0.6, h * 0.4);
      g.fillStyle = 'rgba(125,232,255,0.2)';
      g.fillRect(-w * 0.26, -h * 0.24, w * 0.52, h * 0.32);
      g.fillStyle = 'rgba(255,210,74,0.35)';
      g.fillRect(-w * 0.2, -h / 2 + 8, w * 0.4, 3);
    });
  }

  p_apartment(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2f2b26';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4b4238';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      const cols = Math.max(2, Math.round(w / 90));
      const rows = Math.max(1, Math.round(h / 80));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = (r * 7 + c * 3) % 5 === 0;
          g.fillStyle = lit ? 'rgba(255,200,110,0.3)' : 'rgba(12,18,18,0.6)';
          g.fillRect(-w / 2 + 16 + c * (w - 32) / cols, -h / 2 + 14 + r * (h - 28) / rows, (w - 32) / cols - 8, (h - 28) / rows - 8);
        }
      }
      g.fillStyle = '#191b18';
      g.fillRect(-w * 0.08, h / 2 - 18, w * 0.16, 18);
    });
  }

  p_swing(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.5, o.r * 0.8);
    ctx.strokeStyle = '#4d5a50';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-o.r, -o.r * 0.6); ctx.lineTo(-o.r, o.r * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.r, -o.r * 0.6); ctx.lineTo(o.r, o.r * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-o.r, -o.r * 0.6); ctx.lineTo(o.r, -o.r * 0.6); ctx.stroke();
    ctx.strokeStyle = 'rgba(180,180,160,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-o.r * 0.3, -o.r * 0.6); ctx.lineTo(-o.r * 0.3, o.r * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.r * 0.3, -o.r * 0.6); ctx.lineTo(o.r * 0.3, o.r * 0.3); ctx.stroke();
    ctx.fillStyle = '#3a2c1e';
    ctx.fillRect(-o.r * 0.45, o.r * 0.2, o.r * 0.3, 6);
    ctx.fillRect(o.r * 0.15, o.r * 0.2, o.r * 0.3, 6);
    ctx.restore();
  }

  p_reeds(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 97 + o.y * 613) % 100000) + 31) >>> 0);
    for (let i = 0; i < 26; i++) {
      const x = (rnd() - 0.5) * 110;
      const y = (rnd() - 0.5) * 60;
      const h = 14 + rnd() * 34;
      ctx.strokeStyle = rnd() < 0.5 ? 'rgba(70,110,60,0.45)' : 'rgba(100,140,75,0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rnd() - 0.5) * 10, y - h * 0.6, x + (rnd() - 0.5) * 14, y - h);
      ctx.stroke();
      if (rnd() < 0.25) {
        ctx.fillStyle = 'rgba(80,110,50,0.5)';
        ctx.beginPath();
        ctx.ellipse(x + (rnd() - 0.5) * 8, y - h * 0.75, 2, 5, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  p_cherry(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    const rnd = mulberry32((Math.floor((o.x * 173 + o.y * 881) % 100000) + 13) >>> 0);
    this.shadowEllipse(ctx, o, o.r * 1.9, o.r * 0.9);
    ctx.fillStyle = '#2b2018';
    ctx.fillRect(-o.r * 0.12, -o.r * 1.3, o.r * 0.24, o.r * 1.3);
    ctx.strokeStyle = 'rgba(50,30,22,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -o.r * 0.8); ctx.lineTo(-o.r * 0.4, -o.r * 1.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -o.r * 0.8); ctx.lineTo(o.r * 0.4, -o.r * 1.25); ctx.stroke();
    for (let i = 0; i < 9; i++) {
      const a = rnd() * TAU;
      const rr = rnd() * o.r * 0.6;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(180,80,110,0.65)' : i % 3 === 1 ? 'rgba(220,120,150,0.55)' : 'rgba(240,170,190,0.45)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rr, -o.r * 1.45 + Math.sin(a) * rr * 0.55, o.r * (0.28 + rnd() * 0.16), 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,220,230,0.18)';
    ctx.beginPath(); ctx.arc(0, -o.r * 1.7, o.r * 0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_lantern(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.7);
    ctx.fillStyle = '#4a4a3d';
    ctx.fillRect(-o.r * 0.32, -o.r * 0.2, o.r * 0.64, o.r * 0.3);
    ctx.fillRect(-o.r * 0.22, -o.r * 1.0, o.r * 0.44, o.r * 0.8);
    ctx.fillStyle = '#6b6a54';
    ctx.fillRect(-o.r * 0.4, -o.r * 1.1, o.r * 0.8, o.r * 0.18);
    ctx.fillStyle = 'rgba(255,190,90,0.5)';
    ctx.beginPath(); ctx.arc(0, -o.r * 0.7, o.r * 0.16, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_film(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.7);
    ctx.fillStyle = '#2b2b27';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.45, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6b5c3d';
    ctx.beginPath(); ctx.arc(0, -o.r * 0.1, o.r * 0.3, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(220,210,170,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -o.r * 0.1, o.r * 0.18, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  p_sunbed(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2f24';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#6a5a45';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(200,190,160,0.16)';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h * 0.3);
    });
  }

  p_net(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.strokeStyle = 'rgba(160,170,150,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-o.w / 2, -o.h / 2); ctx.lineTo(-o.w / 2, o.h / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.w / 2, -o.h / 2); ctx.lineTo(o.w / 2, o.h / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(190,200,180,0.18)';
    ctx.lineWidth = 1;
    for (let x = -o.w / 2; x <= o.w / 2; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, -o.h / 2); ctx.lineTo(x, o.h / 2); ctx.stroke();
    }
    for (let y = -o.h / 2; y <= o.h / 2; y += 12) {
      ctx.beginPath(); ctx.moveTo(-o.w / 2, y); ctx.lineTo(o.w / 2, y); ctx.stroke();
    }
    ctx.restore();
  }

  p_buoy(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.7);
    ctx.fillStyle = '#b04a2a';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d8d0b0';
    ctx.beginPath(); ctx.arc(0, 0, o.r * 0.42, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(-o.r * 0.15, -o.r * 0.15, o.r * 0.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_sharkFin(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.strokeStyle = 'rgba(180,230,235,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 0, o.r * 2.2, o.r * 0.7, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(22,34,36,0.75)';
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.6, o.r * 0.2);
    ctx.lineTo(o.r * 0.4, -o.r * 0.7);
    ctx.lineTo(o.r * 0.8, o.r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  p_towel(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = 'rgba(120,40,44,0.6)';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = 'rgba(200,190,150,0.18)';
      for (let i = 0; i < 5; i++) g.fillRect(-w / 2 + 4 + i * w / 5, -h / 2, 3, h);
    });
  }

  p_lampPost(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.6);
    ctx.strokeStyle = '#4a544d';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -o.r * 3.2); ctx.stroke();
    ctx.fillStyle = '#5f6b62';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 3.3, o.r * 0.55, o.r * 0.25, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,120,0.6)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 3.25, o.r * 0.3, o.r * 0.14, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_pierBox(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#4a3826';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#665039';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.strokeStyle = 'rgba(12,8,4,0.5)';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, h / 2); g.stroke();
      g.beginPath(); g.moveTo(w / 2, -h / 2); g.lineTo(-w / 2, h / 2); g.stroke();
    });
  }

  p_cave(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3b3b32';
      g.beginPath();
      g.ellipse(0, 0, w * 0.55, h * 0.55, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#171b18';
      g.beginPath();
      g.ellipse(0, h * 0.08, w * 0.3, h * 0.28, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(120,130,110,0.25)';
      g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, TAU); g.stroke();
    });
  }

  p_stage(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2b2620';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#443a2c';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(255,93,210,0.18)';
      g.fillRect(-w * 0.3, -h * 0.3, w * 0.6, h * 0.5);
      g.fillStyle = '#1a1d1b';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, 18, h - 16);
      g.fillRect(w / 2 - 26, -h / 2 + 8, 18, h - 16);
      g.fillStyle = 'rgba(216,255,85,0.25)';
      g.font = `700 8px ${MONO}`;
      g.textAlign = 'center';
      g.fillText('ДАСТ', 0, -h / 2 + 22);
    });
  }

  p_skylight(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#1b2224';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = 'rgba(40,70,80,0.7)';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(125,232,255,0.18)';
      g.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
      g.strokeStyle = 'rgba(160,190,190,0.35)';
      g.lineWidth = 2;
      g.strokeRect(-w / 2, -h / 2, w, h);
      g.beginPath(); g.moveTo(0, -h / 2 + 4); g.lineTo(0, h / 2 - 4); g.stroke();
    });
  }

  p_billboard(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#20252a';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#3a2f2a';
      g.fillRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
      g.fillStyle = 'rgba(216,255,85,0.25)';
      g.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h * 0.2);
      g.fillStyle = 'rgba(255,93,210,0.3)';
      g.beginPath(); g.arc(-w * 0.2, h * 0.1, w * 0.08, 0, TAU); g.fill();
      g.fillStyle = 'rgba(125,232,255,0.3)';
      g.fillRect(w * 0.1, h * 0.05, w * 0.16, h * 0.1);
      g.strokeStyle = 'rgba(255,210,74,0.4)';
      g.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(-w / 2 + 10 + i * 12, -h / 2 + 4);
        g.lineTo(-w / 2 + 10 + i * 12, -h / 2 - 8);
        g.stroke();
      }
    });
  }

  p_pergola(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.6, o.r * 0.8);
    ctx.strokeStyle = '#3f3426';
    ctx.lineWidth = 4;
    const r = o.r;
    for (const [x, y] of [[-r * 0.7, -r * 0.5], [r * 0.7, -r * 0.5], [-r * 0.7, r * 0.5], [r * 0.7, r * 0.5]]) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - r * 1.3); ctx.stroke();
    }
    ctx.fillStyle = '#52432e';
    ctx.fillRect(-r * 0.8, -r * 0.85, r * 1.6, r * 0.1);
    ctx.strokeStyle = 'rgba(255,210,120,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      const x = -r * 0.7 + i * r * 0.23;
      ctx.beginPath(); ctx.moveTo(x, -r * 0.82); ctx.lineTo(x, -r * 0.72); ctx.stroke();
      ctx.fillStyle = 'rgba(255,210,120,0.55)';
      ctx.beginPath(); ctx.arc(x, -r * 0.7, 1.6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  p_planter(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#342a1e';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4a3c2a';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      for (let i = 0; i < 7; i++) {
        g.fillStyle = i % 2 ? 'rgba(40,90,44,0.9)' : 'rgba(60,120,58,0.8)';
        g.beginPath();
        g.ellipse(-w * 0.35 + (i % 4) * w * 0.23, -h * 0.15 + Math.floor(i / 4) * h * 0.25, w * 0.1, h * 0.14, 0, 0, TAU);
        g.fill();
      }
    });
  }

  p_cable(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.strokeStyle = 'rgba(18,22,20,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-o.w / 2, 0);
    ctx.bezierCurveTo(-o.w * 0.2, o.h, o.w * 0.2, -o.h, o.w / 2, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,160,140,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-o.w / 2, -1);
    ctx.bezierCurveTo(-o.w * 0.2, o.h - 1, o.w * 0.2, -o.h - 1, o.w / 2, -1);
    ctx.stroke();
    ctx.restore();
  }

  p_fireEscape(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.strokeStyle = 'rgba(120,135,125,0.5)';
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const y = -h / 2 + i * h / 5;
        g.beginPath(); g.moveTo(-w / 2, y); g.lineTo(w / 2, y); g.stroke();
      }
      g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(-w / 2, h / 2); g.stroke();
      g.beginPath(); g.moveTo(w / 2, -h / 2); g.lineTo(w / 2, h / 2); g.stroke();
      g.fillStyle = 'rgba(18,22,20,0.5)';
      g.fillRect(-w / 2, -h / 2, w, h);
    });
  }

  p_pipes(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    ctx.strokeStyle = 'rgba(90,100,92,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-o.w / 2, -o.h / 2); ctx.lineTo(o.w / 2, -o.h / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(150,165,150,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-o.w / 2, -o.h / 2 - 2); ctx.lineTo(o.w / 2, -o.h / 2 - 2); ctx.stroke();
    ctx.fillStyle = 'rgba(120,130,120,0.5)';
    for (let x = -o.w / 2 + 20; x < o.w / 2; x += 60) {
      ctx.fillRect(x, -o.h / 2 - 4, 6, 8);
    }
    ctx.restore();
  }

  p_generator(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2d3531';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#46534b';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(12,16,14,0.6)';
      for (let i = 0; i < 4; i++) g.fillRect(-w / 2 + 12 + i * (w - 24) / 4, -h / 2 + 12, (w - 30) / 4, h - 24);
      g.fillStyle = 'rgba(255,210,74,0.5)';
      g.fillRect(-w / 2 + 8, h / 2 - 12, w * 0.4, 5);
      g.fillStyle = 'rgba(255,93,72,0.7)';
      g.beginPath(); g.arc(w * 0.32, -h * 0.28, 3, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(20,25,22,0.6)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(-w * 0.2, h / 2); g.bezierCurveTo(-w * 0.1, h / 2 + 30, w * 0.2, h / 2 + 20, w * 0.3, h / 2 + 40); g.stroke();
    });
  }

  p_locker(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2c3a36';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#41544c';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      const n = Math.max(2, Math.round(h / 55));
      for (let i = 1; i < n; i++) {
        g.strokeStyle = 'rgba(10,16,14,0.5)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(-w / 2 + 4, -h / 2 + i * h / n); g.lineTo(w / 2 - 4, -h / 2 + i * h / n); g.stroke();
        g.fillStyle = 'rgba(210,230,210,0.2)';
        g.fillRect(-2, -h / 2 + i * h / n - 10, 3, 7);
      }
    });
  }

  p_vending(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#252d2a';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#3c4a45';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(125,232,255,0.3)';
      g.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h * 0.45);
      g.fillStyle = 'rgba(255,210,74,0.35)';
      g.fillRect(-w / 2 + 10, h * 0.05, w - 20, 4);
      g.fillStyle = '#111917';
      g.fillRect(-w / 2 + 10, h * 0.22, w - 20, h * 0.2);
    });
  }

  p_kiosk(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#332c22';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4d4231';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(255,210,120,0.25)';
      g.fillRect(-w * 0.3, -h * 0.2, w * 0.6, h * 0.35);
      g.fillStyle = 'rgba(180,170,140,0.25)';
      g.fillRect(-w * 0.3, -h * 0.38, w * 0.6, h * 0.12);
    });
  }

  p_fusebox(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2e3532';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4a544d';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = i === 2 ? 'rgba(255,93,72,0.7)' : 'rgba(160,180,160,0.35)';
        g.fillRect(-w / 2 + 8 + i * (w - 16) / 5, -h * 0.15, 5, h * 0.3);
      }
      g.strokeStyle = 'rgba(20,26,22,0.6)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(0, h / 2 + 18); g.stroke();
    });
  }

  p_cart(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#2c3330';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#48544d';
      g.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      g.fillStyle = 'rgba(12,16,14,0.6)';
      g.fillRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20);
      g.fillStyle = '#161b19';
      g.beginPath(); g.ellipse(-w * 0.25, h / 2, 12, 5, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(w * 0.25, h / 2, 12, 5, 0, 0, TAU); g.fill();
    });
  }

  p_nest(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.3;
      const r = (i % 5) * 8;
      ctx.strokeStyle = i % 2 ? 'rgba(90,74,54,0.4)' : 'rgba(60,48,34,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r * 0.5);
      ctx.quadraticCurveTo(Math.cos(a + 1) * (r + 14), Math.sin(a + 1) * (r + 10), Math.cos(a + 2) * (r + 24), Math.sin(a + 2) * (r + 6));
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(200,195,170,0.25)';
    ctx.beginPath(); ctx.ellipse(0, 4, 10, 4, 0.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_rails(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    for (const off of [-o.h / 2, o.h / 2]) {
      ctx.strokeStyle = 'rgba(150,160,155,0.4)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-o.w / 2, off); ctx.lineTo(o.w / 2, off); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,230,220,0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-o.w / 2, off - 2); ctx.lineTo(o.w / 2, off - 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60,46,30,0.45)';
    ctx.lineWidth = 8;
    for (let x = -o.w / 2; x < o.w / 2; x += 42) {
      ctx.beginPath(); ctx.moveTo(x, -o.h / 2 - 8); ctx.lineTo(x, o.h / 2 + 8); ctx.stroke();
    }
    ctx.restore();
  }

  p_slide(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.4, o.r * 0.8);
    ctx.strokeStyle = '#4d5a50';
    ctx.lineWidth = 3;
    ctx.strokeRect(-o.r * 0.3, -o.r * 0.8, o.r * 0.3, o.r * 1.4);
    ctx.fillStyle = '#5b6b5e';
    ctx.beginPath();
    ctx.moveTo(o.r * 0.1, -o.r * 0.6);
    ctx.lineTo(o.r * 1.2, o.r * 0.7);
    ctx.lineTo(o.r * 0.9, o.r * 0.9);
    ctx.lineTo(-o.r * 0.1, -o.r * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(216,255,85,0.2)';
    ctx.fillRect(o.r * 0.2, -o.r * 0.2, o.r * 0.8, 4);
    ctx.restore();
  }

  p_shrine(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#3b3328';
    ctx.fillRect(-o.r * 0.6, -o.r * 0.2, o.r * 1.2, o.r * 0.5);
    ctx.fillStyle = '#5c4d36';
    ctx.fillRect(-o.r * 0.45, -o.r * 0.9, o.r * 0.9, o.r * 0.7);
    ctx.fillStyle = 'rgba(255,190,90,0.55)';
    ctx.beginPath(); ctx.arc(-o.r * 0.22, -o.r * 0.95, 2.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(o.r * 0.22, -o.r * 0.95, 2.5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(190,60,70,0.4)';
    ctx.beginPath(); ctx.ellipse(0, -o.r * 0.55, o.r * 0.22, o.r * 0.1, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  p_clothesline(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.strokeStyle = 'rgba(120,110,90,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-o.w / 2, 0); ctx.lineTo(o.w / 2, 0); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(170,160,140,0.3)' : 'rgba(90,120,130,0.3)';
      ctx.fillRect(-o.w * 0.35 + i * o.w * 0.22, 0, o.w * 0.14, o.h * 0.5);
    }
    ctx.strokeStyle = '#4a3c2a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-o.w / 2, 0); ctx.lineTo(-o.w / 2, o.h * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.w / 2, 0); ctx.lineTo(o.w / 2, o.h * 0.5); ctx.stroke();
    ctx.restore();
  }

  p_table(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#3a2c1e';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#5b4530';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      g.fillStyle = 'rgba(180,170,140,0.2)';
      g.fillRect(-w * 0.3, -h * 0.2, w * 0.25, h * 0.4);
      g.fillStyle = 'rgba(60,120,80,0.3)';
      g.fillRect(w * 0.05, -h * 0.15, 5, 10);
    });
  }

  p_sandbox(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#4a3a26';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = 'rgba(120,108,80,0.6)';
      g.fillRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);
      g.strokeStyle = 'rgba(30,22,14,0.4)';
      g.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        g.beginPath(); g.moveTo(-w / 2 + 6, -h / 2 + 6 + i * (h - 12) / 4); g.lineTo(w / 2 - 6, -h / 2 + 6 + i * (h - 12) / 4); g.stroke();
      }
    });
  }

  p_pot(ctx, o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    this.shadowEllipse(ctx, o, o.r * 1.1, o.r * 0.7);
    ctx.fillStyle = '#4a3524';
    ctx.beginPath();
    ctx.ellipse(0, 0, o.r * 0.6, o.r * 0.45, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#6b4c30';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.25, o.r * 0.5, o.r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,12,8,0.6)';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.3, o.r * 0.32, o.r * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  p_mailboxes(ctx, o) {
    this.rectProp(ctx, o, (g, w, h) => {
      g.fillStyle = '#333b36';
      g.fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle = '#4a554d';
      g.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6);
      const cols = Math.max(2, Math.round(w / 28));
      const rows = Math.max(2, Math.round(h / 24));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          g.fillStyle = 'rgba(12,16,14,0.55)';
          g.fillRect(-w / 2 + 6 + c * (w - 12) / cols, -h / 2 + 5 + r * (h - 10) / rows, (w - 12) / cols - 3, (h - 10) / rows - 3);
          g.fillStyle = 'rgba(200,210,180,0.18)';
          g.fillRect(-w / 2 + 8 + c * (w - 12) / cols, -h / 2 + 7 + r * (h - 10) / rows, 4, 2);
        }
      }
    });
  }

  shadowEllipse(ctx, o, w, h) {
    ctx.save();
    // tight contact shadow directly under the prop
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 1, Math.max(3, w * 0.44), Math.max(2, h * 0.26), 0, 0, TAU);
    ctx.fill();
    // longer directional shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(w * 0.2, h * 0.42, w * 0.95, h * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  rectProp(ctx, o, fn) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot || 0);
    // contact + directional shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fillRect(-o.w / 2 + 8, -o.h / 2 + 10, o.w, o.h);
    fn(ctx, o.w, o.h);
    ctx.restore();
  }

  // ------------------------------------------------------------------ lights
  paintLights(ctx, L) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const a of L.areas || []) {
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      const r = Math.max(a.w, a.h) * 0.42;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(a.light || '#d8ff55', 0.09));
      g.addColorStop(0.5, rgba(a.light || '#d8ff55', 0.035));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    for (const l of L.lights || []) {
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      g.addColorStop(0, rgba(l.color, 0.18));
      g.addColorStop(0.55, rgba(l.color, 0.065));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    }
    for (const p of L.props || []) {
      if (p.type === 'brazier') {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 150);
        g.addColorStop(0, 'rgba(255,140,60,0.18)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - 150, p.y - 150, 300, 300);
      }
    }
    ctx.restore();
  }

  paintGrade(ctx, L) {
    const w = this.game.world.w;
    const h = this.game.world.h;
    ctx.save();
    // cool shadows / warm highlights
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(48,72,68,0.1)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    // grain
    const rnd = this.rng;
    ctx.globalAlpha = 0.04;
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      ctx.fillStyle = rnd() < 0.5 ? '#000' : '#d8e0cc';
      ctx.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
    // big dark corners
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // ------------------------------------------------------------------ render
  draw(ctx, cam) {
    if (!this.canvas) return;
    const s = this.scale;
    const sx = clamp((cam.x - 600) * s, 0, this.canvas.width);
    const sy = clamp((cam.y - 400) * s, 0, this.canvas.height);
    const sw = Math.min(1200 * s, this.canvas.width - sx);
    const sh = Math.min(800 * s, this.canvas.height - sy);
    ctx.drawImage(this.canvas, sx, sy, sw, sh, sx / s, sy / s, sw / s, sh / s);
  }

  // ---------------------------------------------------------------- overview
  routePath(game, route) {
    if (!route || route.length < 2) return route || [];
    if (!game.flowWalk) {
      try { game.buildFlowGrid(); } catch { return route; }
    }
    const c = game.flowCell;
    const cols = game.flowCols;
    const rows = game.flowRows;
    const walk = game.flowWalk;
    if (!walk) return route;
    const nearest = (x, y) => {
      let gx = clamp(Math.floor(x / c), 0, cols - 1);
      let gy = clamp(Math.floor(y / c), 0, rows - 1);
      if (walk[gy * cols + gx]) return gy * cols + gx;
      for (let ring = 1; ring <= 5; ring++) {
        for (let oy = -ring; oy <= ring; oy++) {
          for (let ox = -ring; ox <= ring; ox++) {
            if (Math.abs(ox) !== ring && Math.abs(oy) !== ring) continue;
            const nx = gx + ox;
            const ny = gy + oy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            if (walk[ny * cols + nx]) return ny * cols + nx;
          }
        }
      }
      return -1;
    };
    const full = [];
    for (let s = 0; s < route.length - 1; s++) {
      const a = route[s];
      const b = route[s + 1];
      const start = nearest(a.x, a.y);
      const end = nearest(b.x, b.y);
      if (start < 0 || end < 0) { full.push(a, b); continue; }
      const prev = new Int32Array(cols * rows).fill(-1);
      const seen = new Uint8Array(cols * rows);
      const q = new Int32Array(cols * rows);
      let head = 0;
      let tail = 0;
      q[tail++] = start;
      seen[start] = 1;
      let found = false;
      while (head < tail) {
        const cur = q[head++];
        if (cur === end) { found = true; break; }
        const cx = cur % cols;
        const nb = [];
        if (cx > 0) nb.push(cur - 1);
        if (cx < cols - 1) nb.push(cur + 1);
        if (cur >= cols) nb.push(cur - cols);
        if (cur < cols * (rows - 1)) nb.push(cur + cols);
        for (const n of nb) {
          if (!walk[n] || seen[n]) continue;
          seen[n] = 1;
          prev[n] = cur;
          q[tail++] = n;
        }
      }
      if (!found) { full.push(a, b); continue; }
      const cells = [];
      let cur = end;
      while (cur !== start && cur >= 0) {
        cells.push(cur);
        cur = prev[cur];
      }
      cells.push(start);
      cells.reverse();
      full.push(a);
      for (const idx of cells) {
        full.push({ x: (idx % cols + 0.5) * c, y: (Math.floor(idx / cols) + 0.5) * c });
      }
      full.push(b);
    }
    // Chaikin smoothing, so the route looks drawn rather than gridded
    let pts = full;
    for (let pass = 0; pass < 2; pass++) {
      if (pts.length < 3) break;
      const out = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    return pts;
  }

  drawOverview(target, game) {
    const ctx = target.getContext('2d');
    const W = target.width;
    const H = target.height;
    const L = this.level;
    ctx.clearRect(0, 0, W, H);

    // paper / board
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#111a16');
    bg.addColorStop(1, '#070c0a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const padX = 34;
    const padTop = 74;
    const padBottom = 58;
    const iw = W - padX * 2;
    const ih = H - padTop - padBottom;
    const worldW = game.world.w;
    const worldH = game.world.h;
    const sc = Math.min(iw / worldW, ih / worldH);
    const mw = worldW * sc;
    const mh = worldH * sc;
    const mx = padX + (iw - mw) / 2;
    const my = padTop + (ih - mh) / 2;

    // map plate shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#050907';
    ctx.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
    ctx.restore();

    if (this.canvas) {
      ctx.save();
      ctx.filter = 'brightness(1.22) contrast(1.06) saturate(1.06)';
      ctx.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, mx, my, mw, mh);
      ctx.restore();
    }
    // unified night grade over the miniature
    ctx.fillStyle = 'rgba(4,10,8,0.06)';
    ctx.fillRect(mx, my, mw, mh);

    // thin double frame
    ctx.strokeStyle = 'rgba(216,255,85,0.4)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4);
    ctx.strokeStyle = 'rgba(150,172,158,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mx + 6, my + 6, mw - 12, mh - 12);

    // area labels
    ctx.textAlign = 'left';
    for (const a of L.areas || []) {
      const cx = mx + (a.x + a.w / 2) * sc;
      const cy = my + (a.y + a.h * 0.34) * sc;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(5,10,8,0.62)';
      const label = a.name;
      ctx.font = `700 ${Math.max(8, Math.min(11, W / 105))}px ${MONO}`;
      const tw = ctx.measureText(label).width;
      ctx.fillRect(cx - tw / 2 - 5, cy - 10, tw + 10, 15);
      ctx.fillStyle = 'rgba(216,255,85,0.72)';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + 1);
      if (a.note) {
        ctx.font = `500 ${Math.max(6, Math.min(9, W / 150))}px ${MONO}`;
        ctx.fillStyle = 'rgba(190,210,180,0.55)';
        let note = a.note;
        if (note.length > 38) note = note.slice(0, 36) + '…';
        ctx.fillText(note, cx, cy + 12);
      }
      ctx.restore();
    }

    // route
    if (L.route && L.route.length > 1) {
      const route = this.routePath(game, L.route);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,210,74,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.moveTo(mx + route[0].x * sc, my + route[0].y * sc);
      for (let i = 1; i < route.length; i++) {
        ctx.lineTo(mx + route[i].x * sc, my + route[i].y * sc);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // arrow heads along the smoothed route
      for (let i = 8; i < route.length - 6; i += 18) {
        const a = route[i - 6];
        const b = route[i + 6];
        const x1 = mx + a.x * sc;
        const y1 = my + a.y * sc;
        const x2 = mx + b.x * sc;
        const y2 = my + b.y * sc;
        const ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.save();
        ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(255,210,74,0.4)';
        ctx.beginPath();
        ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // markers
    const markers = (game.mission && game.mission.markers) || L.markers || [];
    markers.forEach((m, i) => {
      const xx = mx + m.x * sc;
      const yy = my + m.y * sc;
      const taken = !!m.taken;
      ctx.save();
      ctx.translate(xx, yy);
      ctx.fillStyle = taken ? 'rgba(125,255,156,0.8)' : '#ffd24a';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(10, 0); ctx.lineTo(0, 10); ctx.lineTo(-10, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#10140f';
      ctx.font = `700 10px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), 0, 3.5);
      ctx.restore();

      if (m.label) {
        ctx.save();
        ctx.font = `600 8px ${MONO}`;
        ctx.textAlign = 'left';
        const txt = m.taken ? '✓ ' + m.label : m.label;
        const tw = ctx.measureText(txt).width;
        const ox = i % 2 === 0 ? 15 : -15 - tw;
        ctx.fillStyle = 'rgba(5,10,8,0.72)';
        ctx.fillRect(xx + ox - 3, yy - 6, tw + 6, 12);
        ctx.fillStyle = m.taken ? 'rgba(125,255,156,0.8)' : 'rgba(255,210,74,0.8)';
        ctx.fillText(txt, xx + ox, yy + 7);
        ctx.restore();
      }
    });

    // extraction + safe
    const ex = mx + game.extract.x * sc;
    const ey = my + game.extract.y * sc;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,210,74,0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(ex, ey, 11, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,210,74,0.9)';
    ctx.font = `700 9px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('ЭВАК', ex + 15, ey + 3);
    ctx.restore();
    for (const z of game.safeZones || []) {
      ctx.strokeStyle = 'rgba(125,255,156,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mx + z.x * sc, my + z.y * sc, Math.max(5, z.r * sc), 0, TAU); ctx.stroke();
    }

    // player arrow
    if (game.player) {
      const px = mx + game.player.x * sc;
      const py = my + game.player.y * sc;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(game.player.aim + Math.PI / 2);
      ctx.fillStyle = '#d8ff55';
      ctx.shadowColor = 'rgba(216,255,85,0.8)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 5); ctx.lineTo(-7, 8); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // ---------------------------------------------------------- field-map wear
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, mw, mh);
    ctx.clip();
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.045)';
    for (let y = my; y < my + mh; y += 3) ctx.fillRect(mx, y, mw, 1);
    // paper grain
    const prnd = mulberry32(0x5eed42);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = prnd() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(220,235,200,0.04)';
      ctx.fillRect(mx + prnd() * mw, my + prnd() * mh, 1 + prnd() * 2, 1);
    }
    // fold creases
    ctx.strokeStyle = 'rgba(220,235,200,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mx + mw * 0.5, my); ctx.lineTo(mx + mw * 0.5, my + mh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx, my + mh * 0.5); ctx.lineTo(mx + mw, my + mh * 0.5); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.moveTo(mx + mw * 0.5 + 1, my); ctx.lineTo(mx + mw * 0.5 + 1, my + mh); ctx.stroke();
    // old coffee ring
    ctx.strokeStyle = 'rgba(120,86,50,0.1)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(mx + mw * 0.82, my + mh * 0.18, 42, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,86,50,0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx + mw * 0.82 + 5, my + mh * 0.18 + 3, 42, 0, TAU); ctx.stroke();
    ctx.restore();

    // tape corners
    ctx.save();
    ctx.fillStyle = 'rgba(196,184,140,0.28)';
    const tape = (x, y, rot) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.fillRect(-30, -9, 60, 18);
      ctx.restore();
    };
    tape(mx + 18, my + 18, -0.72);
    tape(mx + mw - 18, my + 18, 0.72);
    tape(mx + 18, my + mh - 18, 0.72);
    tape(mx + mw - 18, my + mh - 18, -0.72);
    ctx.restore();

    // handwritten red circles around objective markers
    ctx.save();
    ctx.strokeStyle = 'rgba(255,93,72,0.5)';
    ctx.lineWidth = 1.6;
    markers.forEach((m, i) => {
      if (m.taken) return;
      const xx = mx + m.x * sc;
      const yy = my + m.y * sc;
      ctx.beginPath();
      ctx.ellipse(xx + 2, yy + 1, 17 + (i % 2) * 3, 13, -0.2, 0.2, TAU - 0.1);
      ctx.stroke();
    });
    ctx.restore();

    // mission checklist panel
    const panelW = Math.min(300, mw * 0.32);
    const panelH = 112;
    const panelX = mx + 12;
    const panelY = my + mh - panelH - 12;
    ctx.save();
    ctx.fillStyle = 'rgba(5,10,8,0.68)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.strokeStyle = 'rgba(216,255,85,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(panelX, panelY, panelW, panelH);
    ctx.fillStyle = 'rgba(216,255,85,0.85)';
    ctx.font = `700 9px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('ЗАДАЧИ СМЕНЫ', panelX + 10, panelY + 16);
    ctx.font = `500 8px ${MONO}`;
    const mlist = (game.mission && game.mission.markers) || [];
    const areaAt = (x, y) => (L.areas || []).find((a) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h);
    mlist.slice(0, 3).forEach((m, i) => {
      const yy = panelY + 32 + i * 17;
      ctx.fillStyle = m.taken ? 'rgba(125,255,156,0.9)' : 'rgba(255,210,74,0.85)';
      ctx.fillText(m.taken ? '✓' : '□', panelX + 10, yy);
      ctx.fillStyle = 'rgba(230,240,220,0.8)';
      const ar = areaAt(m.x, m.y);
      let label = (m.label || 'МЕТКА') + (ar ? ' · ' + ar.name : ' ' + (i + 1));
      if (label.length > 28) label = label.slice(0, 26) + '…';
      ctx.fillText(label, panelX + 24, yy);
      ctx.fillStyle = m.taken ? 'rgba(125,255,156,0.65)' : 'rgba(150,172,158,0.55)';
      ctx.textAlign = 'right';
      ctx.fillText(m.taken ? 'ЕСТЬ' : 'ИСКАТЬ', panelX + panelW - 10, yy);
      ctx.textAlign = 'left';
    });
    const eLineY = panelY + 32 + 3 * 17;
    ctx.fillStyle = 'rgba(255,210,74,0.85)';
    ctx.fillText(game.extraction && game.extraction.open ? '✓' : '□', panelX + 10, eLineY);
    ctx.fillStyle = 'rgba(230,240,220,0.8)';
    ctx.fillText('ЭВАКУАЦИЯ', panelX + 24, eLineY);
    ctx.textAlign = 'right';
    ctx.fillStyle = game.extraction && game.extraction.open ? 'rgba(125,255,156,0.7)' : 'rgba(150,172,158,0.55)';
    ctx.fillText(game.extraction && game.extraction.open ? 'ОТКРЫТА' : 'ЗАКРЫТА', panelX + panelW - 10, eLineY);
    ctx.restore();

    // top title plate
    ctx.save();
    ctx.fillStyle = 'rgba(5,10,8,0.86)';
    ctx.fillRect(padX - 4, 16, W - padX * 2 + 8, 46);
    ctx.strokeStyle = 'rgba(216,255,85,0.32)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padX - 4, 16, W - padX * 2 + 8, 46);
    ctx.fillStyle = '#d8ff55';
    ctx.font = `700 ${Math.min(24, W / 50)}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('КАРТА ОБЪЕКТА', padX + 12, 47);
    ctx.fillStyle = 'rgba(230,240,220,0.8)';
    ctx.font = `600 ${Math.min(12, W / 95)}px ${MONO}`;
    ctx.textAlign = 'right';
    const mapName = game.map ? game.map.name : (L.name || 'СЕКТОР');
    ctx.fillText(`${mapName} · ${game.mission ? game.mission.name : ''}`, W - padX - 10, 40);
    ctx.fillStyle = 'rgba(150,172,158,0.7)';
    ctx.font = `500 ${Math.min(10, W / 120)}px ${MONO}`;
    ctx.fillText(`МАСШТАБ 1:${Math.round(4800 / mw * 10)} · ${L.areas ? L.areas.length : 0} ЗОН · ${(game.mission && game.mission.markers ? game.mission.markers.length : 3)} МЕТКИ`, W - padX - 10, 54);
    ctx.restore();

    // bottom legend
    ctx.save();
    ctx.fillStyle = 'rgba(5,10,8,0.8)';
    ctx.fillRect(padX - 4, H - 46, W - padX * 2 + 8, 34);
    ctx.font = `600 9px ${MONO}`;
    ctx.textAlign = 'left';
    let lx = padX + 10;
    const legend = [
      ['#d8ff55', 'ТЫ ЗДЕСЬ'],
      ['#ffd24a', 'МЕТКИ / ЭВАК'],
      ['#7dff9c', 'БЕЗОПАСНО'],
      ['rgba(150,172,158,0.7)', 'СТЕНЫ'],
    ];
    for (const [col, text] of legend) {
      ctx.fillStyle = col;
      ctx.fillRect(lx, H - 36, 8, 8);
      ctx.fillStyle = 'rgba(230,240,220,0.75)';
      ctx.fillText(text, lx + 13, H - 29);
      lx += 14 + ctx.measureText(text).width + 22;
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(150,172,158,0.6)';
    ctx.fillText('ОШЕЙНИКОВАЯ КАМЕРА · ЗАПИСЬ 047', W - padX - 10, H - 22);
    ctx.restore();

    // scale bar
    ctx.save();
    const barLen = 500 * sc;
    const bx = W - padX - 34 - barLen;
    const by = H - 72;
    ctx.strokeStyle = 'rgba(230,240,220,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + barLen, by);
    ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4);
    ctx.moveTo(bx + barLen, by - 4); ctx.lineTo(bx + barLen, by + 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(230,240,220,0.6)';
    ctx.font = `500 8px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('500 М', bx + barLen / 2, by - 8);
    ctx.restore();

    // compass
    ctx.save();
    ctx.translate(W - padX - 28, H - 70);
    ctx.strokeStyle = 'rgba(216,255,85,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(216,255,85,0.7)';
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(4, 2); ctx.lineTo(0, -1); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill();
    ctx.font = `700 7px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -22);
    ctx.restore();

    // handwritten notes
    ctx.save();
    ctx.font = `500 ${Math.min(11, W / 105)}px ${MONO}`;
    ctx.textAlign = 'left';
    for (const n of L.annotations || []) {
      const xx = mx + n.x * sc;
      const yy = my + n.y * sc;
      ctx.save();
      ctx.translate(xx, yy);
      ctx.rotate(n.rot || 0);
      ctx.fillStyle = 'rgba(216,255,85,0.4)';
      ctx.fillText(n.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();

    // stamp
    ctx.save();
    ctx.translate(W - padX - 92, 112);
    ctx.rotate(-0.12);
    ctx.strokeStyle = 'rgba(255,93,72,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-46, -14, 92, 28);
    ctx.fillStyle = 'rgba(255,93,72,0.7)';
    ctx.font = `700 11px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('СЕКТОР 047', 0, 4);
    ctx.restore();
  }
}
