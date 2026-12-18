import { TAU, MAPS, SPECIES, ROLES, PERKS, COMBO_TIERS, RAGE_STAGES } from './config.js';
import { clamp, lerp, dist, dist2, rgba, mulberry32, tearPolygon, angleDelta } from './utils.js';
import { LevelArt } from './levelart.js';

const FONT = "'Russo One', 'Bebas Neue', Impact, 'Arial Black', sans-serif";
const MONO = "'IBM Plex Mono', Consolas, monospace";
const SAFE_R = 108;
const EXTRACT_R = 96;

function depthScale(y) {
  const local = ((y % 800) + 800) % 800;
  return 0.88 + (local / 800) * 0.24;
}

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.images = {};
    this.ready = false;
    this.floorPatterns = {};
    this.cssW = 1200;
    this.cssH = 800;
    this.dpr = 1;
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.explored = document.createElement('canvas');
    this.explored.width = 600;
    this.explored.height = 400;
    this.ec = this.explored.getContext('2d');
    this.vis = document.createElement('canvas');
    this.vis.width = 600;
    this.vis.height = 400;
    this.vc = this.vis.getContext('2d');
    this.noise = this.makeNoise();
    this.time = 0;
    this.runToken = -1;
    this._bossId = null;
    this.cam = { x: 600, y: 400 };
    this.camReady = false;
    this.levelArt = null;
    this.resize();
    this.loadImages();
    this.catV5 = this.loadCatAtlas('catframes_v5');
    this.catV3 = this.loadCatAtlas('catframes_v3');
    this._lastPlayer = { x: 0, y: 0, valid: false };
    game.on('run-start', () => {
      this.camReady = false;
      this.resetFog();
      this.levelArt = null;
      if (game.large && game.level) {
        this.levelArt = new LevelArt(this, game, game.level, 0.5).build();
      }
    });
    game.on('end', () => {});
  }

  loadImages() {
    let left = MAPS.length;
    for (const m of MAPS) {
      const img = new Image();
      img.onload = () => {
        left--;
        if (left <= 0) this.ready = true;
      };
      img.onerror = () => {
        left--;
        if (left <= 0) this.ready = true;
      };
      img.src = m.file;
      this.images[m.id] = img;
    }
  }

  loadCatAtlas(base) {
    const A = { base, atlas: null, images: {}, ready: false };
    fetch(base + '/atlas.json')
      .then((r) => r.json())
      .then((atlas) => {
        A.atlas = atlas;
        A.ready = true;
        for (const dir of Object.keys(atlas.animations || {})) {
          for (const anim of Object.keys(atlas.animations[dir])) {
            const data = atlas.animations[dir][anim];
            for (let i = 0; i < data.frames; i++) this.catImage(A, dir, anim, i);
          }
        }
      })
      .catch(() => {});
    return A;
  }

  catImage(A, dir, anim, idx) {
    const key = anim + '_' + dir + '_' + idx;
    let img = A.images[key];
    if (!img) {
      img = new Image();
      img.src = A.base + '/frames/' + anim + '_' + dir + '/' + String(idx).padStart(2, '0') + '.png';
      A.images[key] = img;
    }
    return img;
  }

  makeNoise() {
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 120;
    const x = c.getContext('2d');
    const d = x.createImageData(120, 120);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() * 255;
      d.data[i] = v;
      d.data[i + 1] = v;
      d.data[i + 2] = v;
      d.data[i + 3] = 18;
    }
    x.putImageData(d, 0, 0);
    return c;
  }

  resize() {
    this.cssW = window.innerWidth;
    this.cssH = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.cssW * this.dpr);
    this.canvas.height = Math.floor(this.cssH * this.dpr);
    this.canvas.style.width = this.cssW + 'px';
    this.canvas.style.height = this.cssH + 'px';
    this.scale = Math.max(this.cssW / 1200, this.cssH / 800);
    if (document.body.classList.contains('portrait-play') && this.cssH > this.cssW) {
      this.scale = Math.min(this.cssW / 1200, this.cssH / 800);
    }
    this.ox = (this.cssW - 1200 * this.scale) / 2;
    this.oy = (this.cssH - 800 * this.scale) / 2;
    this.applyTransform();
  }

  applyTransform() {
    this.ctx.setTransform(
      this.dpr * this.scale, 0, 0, this.dpr * this.scale,
      this.dpr * this.ox, this.dpr * this.oy
    );
  }

  screenToStage(clientX, clientY) {
    return {
      x: (clientX - this.ox) / this.scale,
      y: (clientY - this.oy) / this.scale,
    };
  }

  screenToWorld(clientX, clientY) {
    const s = this.screenToStage(clientX, clientY);
    return { x: s.x + this.cam.x - 600, y: s.y + this.cam.y - 400 };
  }

  resetFog() {
    const g = this.game;
    this.fogScale = g.world.w > 1200 ? 0.25 : 0.5;
    const w = Math.max(1, Math.ceil(g.world.w * this.fogScale));
    const h = Math.max(1, Math.ceil(g.world.h * this.fogScale));
    if (this.explored.width !== w || this.explored.height !== h) {
      this.explored.width = w;
      this.explored.height = h;
    }
    this.ec.setTransform(1, 0, 0, 1, 0, 0);
    this.ec.clearRect(0, 0, w, h);
    this.runToken = g.runId;
  }

  draw(dt) {
    this.time += dt;
    const ctx = this.ctx;
    const g = this.game;
    const p = g.player;
    this.applyTransform();
    ctx.clearRect(0, 0, 1200, 800);
    if (!p || g.phase === 'menu') {
      this.drawMenuBg();
      return;
    }
    if (this.runToken !== g.runId) this.resetFog();
    this.updateCamera(g);

    ctx.save();
    if (g.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
    }

    ctx.save();
    ctx.translate(600 - this.cam.x, 400 - this.cam.y);
    this.drawBackground(ctx, g);
    this.drawZones(ctx, g);
    this.drawWalls(ctx, g);
    this.drawGraffiti(ctx, g);
    this.drawCaches(ctx, g);
    this.drawSupplies(ctx, g);
    this.drawPickups(ctx, g);
    this.drawMissionMarkers(ctx, g);
    this.drawProps(ctx, g);
    this.drawLiveProps(ctx, g);
    this.drawWarnings(ctx, g);
    this.drawEntities(ctx, g);
    this.drawSlashes(ctx, g);
    this.drawProjectiles(ctx, g);
    this.drawParticles(ctx, g);
    this.drawRings(ctx, g);
    this.drawTexts(ctx, g);
    ctx.restore();

    this.drawFog(ctx, g, p);
    this.drawAfterFog(ctx, g, p);
    this.drawCompass(ctx, g, p);
    this.drawReticle(ctx, g, p);
    ctx.restore();
  }

  updateCamera(g) {
    const p = g.player;
    if (!p || g.phase === 'menu') return;
    const vw = 1200;
    const vh = 800;
    const tx = g.world.w <= vw ? g.world.w / 2 : clamp(p.x, vw / 2, g.world.w - vw / 2);
    const ty = g.world.h <= vh ? g.world.h / 2 : clamp(p.y, vh / 2, g.world.h - vh / 2);
    if (!this.camReady) {
      this.cam.x = tx;
      this.cam.y = ty;
      this.camReady = true;
    } else {
      this.cam.x += (tx - this.cam.x) * 0.18;
      this.cam.y += (ty - this.cam.y) * 0.18;
    }
  }

  worldToScreen(x, y) {
    return { x: x - this.cam.x + 600, y: y - this.cam.y + 400 };
  }

  drawMenuBg() {
    const ctx = this.ctx;
    const g = this.game;
    const map = g.map || MAPS[0];
    const img = this.images[map.id];
    if (img && img.complete && img.naturalWidth) {
      const s = Math.max(1200 / img.width, 800 / img.height);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(img, (1200 - img.width * s) / 2, (800 - img.height * s) / 2, img.width * s, img.height * s);
      ctx.globalAlpha = 1;
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, 800);
      grad.addColorStop(0, '#0a1411');
      grad.addColorStop(1, '#040807');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1200, 800);
    }
    ctx.fillStyle = 'rgba(3,8,7,0.55)';
    ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = 'rgba(216,255,85,0.5)';
    ctx.font = `600 10px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('ОШЕЙНИКОВАЯ КАМЕРА · ЗАПИСЬ №047', 600, 735);
  }

  getFloorPattern(mapId) {
    if (this.floorPatterns[mapId]) return this.floorPatterns[mapId];
    const img = this.images[mapId];
    const crop = {
      warehouse: { x: 360, y: 260, w: 600, h: 380 },
      garden: { x: 500, y: 520, w: 420, h: 220 },
      aztec: { x: 80, y: 560, w: 420, h: 200 },
      beach: { x: 80, y: 520, w: 460, h: 240 },
      roof: { x: 300, y: 480, w: 540, h: 240 },
      metro: { x: 280, y: 430, w: 560, h: 260 },
      balashikha: { x: 300, y: 470, w: 540, h: 240 },
    }[mapId];
    if (!img || !img.complete || !img.naturalWidth || !crop) {
      return null;
    }
    const cw = crop.w;
    const ch = crop.h;
    const tile = document.createElement('canvas');
    tile.width = cw * 2;
    tile.height = ch * 2;
    const tx = tile.getContext('2d');
    const drawPart = (sx, sy, w, h, dx, dy, flipX, flipY) => {
      tx.save();
      tx.translate(dx + w / 2, dy + h / 2);
      tx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      tx.drawImage(img, sx, sy, w, h, -w / 2, -h / 2, w, h);
      tx.restore();
    };
    drawPart(crop.x, crop.y, cw, ch, 0, 0, false, false);
    drawPart(crop.x, crop.y, cw, ch, cw, 0, true, false);
    drawPart(crop.x, crop.y, cw, ch, 0, ch, false, true);
    drawPart(crop.x, crop.y, cw, ch, cw, ch, true, true);
    // subtle grit to hide the mirror pattern
    tx.globalAlpha = 0.14;
    for (let i = 0; i < 340; i++) {
      const x = Math.random() * tile.width;
      const y = Math.random() * tile.height;
      const s = 1 + Math.random() * 3;
      tx.fillStyle = Math.random() < 0.5 ? '#0b1713' : '#c9d2b6';
      tx.fillRect(x, y, s, s);
    }
    tx.globalAlpha = 1;
    const pattern = this.ctx.createPattern(tile, 'repeat');
    this.floorPatterns[mapId] = pattern;
    return pattern;
  }

  drawBackground(ctx, g) {
    if (!g.large) {
      const img = this.images[g.map.id];
      if (img && img.complete && img.naturalWidth) {
        const s = Math.max(1200 / img.width, 800 / img.height);
        ctx.drawImage(img, (1200 - img.width * s) / 2, (800 - img.height * s) / 2, img.width * s, img.height * s);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, 800);
        grad.addColorStop(0, '#0b1713');
        grad.addColorStop(1, '#050a08');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1200, 800);
      }
      ctx.fillStyle = 'rgba(3,10,9,0.22)';
      ctx.fillRect(0, 0, 1200, 800);
      for (const l of g.lights) {
        if (l.x < this.cam.x - 900 || l.x > this.cam.x + 900) continue;
        const grd = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
        grd.addColorStop(0, rgba(l.color, 0.16));
        grd.addColorStop(1, rgba(l.color, 0));
        ctx.fillStyle = grd;
        ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      }
      return;
    }

    if (g.large && this.levelArt) {
      this.levelArt.draw(ctx, this.cam);
      // dynamic accent light, very low so the baked art stays readable
      for (const l of g.lights) {
        if (Math.abs(l.x - this.cam.x) > 760 || Math.abs(l.y - this.cam.y) > 560) continue;
        const pulse = 0.85 + Math.sin(this.time * 1.7 + l.x * 0.01) * 0.15;
        const grd = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * 0.7);
        grd.addColorStop(0, rgba(l.color, 0.035 * pulse));
        grd.addColorStop(1, rgba(l.color, 0));
        ctx.fillStyle = grd;
        ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      }
      return;
    }

    const pattern = this.getFloorPattern(g.map.id);
    const vx = this.cam.x - 760;
    const vy = this.cam.y - 560;
    const vw = 1520;
    const vh = 1120;
    ctx.fillStyle = pattern || '#0b1512';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.fillStyle = 'rgba(3,10,9,0.35)';
    ctx.fillRect(vx, vy, vw, vh);

    // soft floor zones
    for (const z of g.floorZones) {
      ctx.save();
      ctx.translate(z.x, z.y);
      ctx.rotate(z.rot || 0);
      const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(z.rx, z.ry));
      grd.addColorStop(0, z.color);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.ellipse(0, 0, z.rx, z.ry, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // floor decals
    for (const d of g.floorDecals) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = d.alpha;
      if (d.type === 'puddle') {
        ctx.fillStyle = 'rgba(24,64,78,0.8)';
        ctx.beginPath();
        ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,230,240,0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (d.type === 'crack') {
        ctx.strokeStyle = 'rgba(8,12,10,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-d.rx, 0);
        for (let i = 1; i <= 5; i++) {
          ctx.lineTo(-d.rx + (d.rx * 2 / 5) * i, (i % 2 ? 1 : -1) * d.ry * 0.5);
        }
        ctx.stroke();
      } else if (d.type === 'moss') {
        ctx.fillStyle = d.color;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(Math.cos(i * 1.7) * d.rx * 0.6, Math.sin(i * 1.7) * d.ry * 0.6, d.rx * 0.22, 0, TAU);
          ctx.fill();
        }
      } else if (d.type === 'paint') {
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-d.rx, 0);
        ctx.lineTo(d.rx, 0);
        ctx.stroke();
        ctx.lineWidth = 2;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * d.rx * 0.4 - 6, -d.ry);
          ctx.lineTo(i * d.rx * 0.4 + 6, 0);
          ctx.lineTo(i * d.rx * 0.4 - 6, d.ry);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // perimeter wall band
    this.drawPerimeter(ctx, g);

    // baked light pools
    for (const l of g.lights) {
      if (l.x < this.cam.x - 900 || l.x > this.cam.x + 900 || l.y < this.cam.y - 700 || l.y > this.cam.y + 700) continue;
      const grd = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      grd.addColorStop(0, rgba(l.color, 0.15));
      grd.addColorStop(1, rgba(l.color, 0));
      ctx.fillStyle = grd;
      ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    }
  }

  drawPerimeter(ctx, g) {
    const w = 46;
    const b = g.bounds;
    const style = g.wallStyle || { color: '#3d4a44', top: '#5f6d64', edge: '#1e2622' };
    ctx.save();
    ctx.fillStyle = style.edge;
    ctx.fillRect(0, 0, g.world.w, w);
    ctx.fillRect(0, g.world.h - w, g.world.w, w);
    ctx.fillRect(0, 0, w, g.world.h);
    ctx.fillRect(g.world.w - w, 0, w, g.world.h);
    ctx.fillStyle = style.color;
    ctx.fillRect(0, w * 0.55, g.world.w, w * 0.45);
    ctx.fillRect(0, g.world.h - w, g.world.w, w * 0.45);
    ctx.fillRect(w * 0.55, 0, w * 0.45, g.world.h);
    ctx.fillRect(g.world.w - w, 0, w * 0.45, g.world.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(w * 0.55, w * 0.55, g.world.w - w * 1.1, g.world.h - w * 1.1);
    ctx.restore();
  }

  drawWalls(ctx, g) {
    if (this.levelArt) return;
    if (!g.large || !g.walls || !g.walls.length) return;
    for (const w of g.walls) {
      if (w.x1 < this.cam.x - 900 && w.x2 < this.cam.x - 900) continue;
      if (w.x1 > this.cam.x + 900 && w.x2 > this.cam.x + 900) continue;
      if (w.y1 < this.cam.y - 700 && w.y2 < this.cam.y - 700) continue;
      if (w.y1 > this.cam.y + 700 && w.y2 > this.cam.y + 700) continue;
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const len = Math.hypot(dx, dy);
      if (len < 20) continue;
      ctx.save();
      ctx.translate((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2);
      ctx.rotate(Math.atan2(dy, dx));
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(-len / 2 + 7, -7, len, 18);
      // dark base
      ctx.fillStyle = w.edge || '#1e2622';
      ctx.fillRect(-len / 2, -11, len, 22);
      // body
      ctx.fillStyle = w.color;
      ctx.fillRect(-len / 2, -10, len, 17);
      // top face
      ctx.fillStyle = w.top;
      ctx.fillRect(-len / 2, -13, len, 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-len / 2, -13, len, 26);
      // material details
      if (w.type === 'hedge') {
        for (let x = -len / 2 + 8; x < len / 2; x += 18) {
          ctx.fillStyle = 'rgba(50,100,58,0.45)';
          ctx.beginPath();
          ctx.arc(x, -5 + Math.sin(x * 0.1) * 4, 9, 0, TAU);
          ctx.fill();
        }
      } else if (w.type === 'metal' || w.type === 'tile') {
        ctx.strokeStyle = 'rgba(15,20,18,0.45)';
        for (let x = -len / 2; x <= len / 2; x += 42) {
          ctx.beginPath();
          ctx.moveTo(x, -10);
          ctx.lineTo(x, 6);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(210,230,200,0.18)';
        for (let x = -len / 2 + 10; x < len / 2; x += 42) {
          ctx.beginPath();
          ctx.arc(x, -1, 1.5, 0, TAU);
          ctx.fill();
        }
      } else if (w.type === 'brick') {
        ctx.strokeStyle = 'rgba(20,12,10,0.45)';
        for (let x = -len / 2; x <= len / 2; x += 34) {
          ctx.beginPath();
          ctx.moveTo(x, -10);
          ctx.lineTo(x, 5);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(-len / 2, -2);
        ctx.lineTo(len / 2, -2);
        ctx.stroke();
      } else if (w.type === 'wood') {
        ctx.strokeStyle = 'rgba(30,20,10,0.5)';
        for (let x = -len / 2; x <= len / 2; x += 28) {
          ctx.beginPath();
          ctx.moveTo(x, -9);
          ctx.lineTo(x, 5);
          ctx.stroke();
        }
      } else if (w.type === 'stone') {
        for (let x = -len / 2 + 16; x < len / 2; x += 36) {
          ctx.fillStyle = 'rgba(90,86,72,0.55)';
          ctx.fillRect(x - 14, -8, 28, 12);
        }
      }
      // end caps
      ctx.fillStyle = w.top;
      ctx.fillRect(-len / 2 - 3, -15, 6, 30);
      ctx.fillRect(len / 2 - 3, -15, 6, 30);
      ctx.restore();
    }
  }

  drawZones(ctx, g) {
    for (const z of g.zones || []) {
      const slow = z.type === 'slow';
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.r, z.r * 0.62, 0, 0, TAU);
      ctx.fillStyle = slow ? 'rgba(30,90,110,0.35)' : 'rgba(255,80,40,0.13)';
      ctx.fill();
      ctx.strokeStyle = slow ? 'rgba(110,230,255,0.32)' : 'rgba(255,110,60,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 7]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!slow) {
        ctx.globalAlpha = 0.5 + Math.sin(this.time * 4) * 0.2;
        ctx.fillStyle = '#ff6a3d';
        ctx.font = `700 10px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText((z.name || 'ОПАСНО') + ' · НЕ СТОЙ', z.x, z.y + 4);
      }
      ctx.restore();
    }
    for (const z of g.zonesActive || []) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.r, z.r * 0.62, 0, 0, TAU);
      ctx.fillStyle = `rgba(160,90,255,${0.22 * Math.min(1, z.life)})`;
      ctx.strokeStyle = 'rgba(200,140,255,0.8)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawGraffiti(ctx, g) {
    for (const gr of g.graffiti || []) {
      ctx.save();
      ctx.translate(gr.x, gr.y);
      ctx.rotate(gr.rot || 0);
      ctx.globalAlpha = 0.68;
      // torn dark tag background
      ctx.fillStyle = 'rgba(8,12,10,0.55)';
      tearPolygon(ctx, 0, 0, gr.size * 4.2, gr.size * 1.5, gr.size * 13.7, 5);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.font = `900 ${gr.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(2, gr.size * 0.08);
      ctx.strokeStyle = 'rgba(5,8,7,0.9)';
      ctx.strokeText(gr.text, 0, gr.size * 0.34);
      ctx.fillStyle = gr.color;
      ctx.shadowColor = gr.color;
      ctx.shadowBlur = gr.size * 0.4;
      ctx.fillText(gr.text, 0, gr.size * 0.34);
      ctx.shadowBlur = 0;
      // drips
      ctx.strokeStyle = gr.color;
      ctx.lineWidth = Math.max(1.5, gr.size * 0.045);
      ctx.globalAlpha = 0.5;
      for (let i = 0; i < 4; i++) {
        const dx = (i - 1.5) * gr.size * 0.6;
        const h = gr.size * (0.4 + ((i * 17) % 10) * 0.06);
        ctx.beginPath();
        ctx.moveTo(dx, gr.size * 0.35);
        ctx.quadraticCurveTo(dx + 2, gr.size * 0.35 + h * 0.5, dx - 1, gr.size * 0.35 + h);
        ctx.stroke();
      }
      ctx.restore();
    }
    // paw prints
    const rnd = mulberry32(77);
    ctx.save();
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 8; i++) {
      const x = 120 + rnd() * 960;
      const y = 240 + rnd() * 500;
      const a = rnd() * TAU;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = '#d8ff55';
      ctx.beginPath();
      ctx.ellipse(0, 0, 5, 4, 0, 0, TAU);
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const aa = -0.6 + k * 0.6;
        ctx.beginPath();
        ctx.ellipse(Math.cos(aa) * 7, Math.sin(aa) * 7, 2.4, 2, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  drawCaches(ctx, g) {
    for (const c of g.caches) {
      ctx.save();
      ctx.translate(c.x, c.y);
      const bob = Math.sin(this.time * 1.6 + c.id) * 1.5;
      if (c.dug) {
        ctx.fillStyle = 'rgba(20,15,10,0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 24, 12, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(90,66,40,0.8)';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(-18 + i * 9, Math.sin(i * 2.1) * 6, 3.5, 0, TAU);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(2, 5, 30, 12, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#5b4228';
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 11, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#6d5132';
        ctx.beginPath();
        ctx.ellipse(-3, -3 + bob, 19, 8, 0, 0, TAU);
        ctx.fill();
        // glimmer
        const near = g.player && dist(c.x, c.y, g.player.x, g.player.y) < 260;
        if (near) {
          ctx.globalAlpha = 0.5 + Math.sin(this.time * 3 + c.id) * 0.25;
          ctx.fillStyle = '#d8ff55';
          ctx.beginPath();
          ctx.arc(11, -6 + bob, 2.3, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 0.25;
          ctx.strokeStyle = '#d8ff55';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, 34, 15, 0, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  drawSupplies(ctx, g) {
    for (const s of g.supplies) {
      if (s.taken) continue;
      const bob = Math.sin(this.time * 2 + s.bob) * 3;
      ctx.save();
      ctx.translate(s.x, s.y + bob);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 9, 14, 5, 0, 0, TAU);
      ctx.fill();
      if (s.kind === 'milk') {
        ctx.fillStyle = '#d9d7cd';
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#f4f2ea';
        ctx.beginPath();
        ctx.ellipse(0, -3, 9, 4, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = '#7a5a2c';
        ctx.fillRect(-5, -10, 10, 15);
        ctx.fillStyle = '#d8b25d';
        ctx.fillRect(-4, -12, 8, 4);
        ctx.fillStyle = 'rgba(255,210,74,0.3)';
        ctx.beginPath();
        ctx.arc(0, -3, 17, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawPickups(ctx, g) {
    for (const o of g.pickups) {
      if (o.taken) continue;
      const bob = Math.sin(this.time * 5 + o.bob) * 2;
      ctx.save();
      ctx.translate(o.x, o.y + bob);
      if (o.type === 'xp') {
        const big = o.big;
        ctx.shadowColor = '#d8ff55';
        ctx.shadowBlur = big ? 22 : 10;
        ctx.fillStyle = big ? '#f4ff9e' : '#d8ff55';
        ctx.beginPath();
        ctx.moveTo(0, big ? -11 : -7);
        ctx.lineTo(big ? 9 : 6, 0);
        ctx.lineTo(0, big ? 11 : 7);
        ctx.lineTo(big ? -9 : -6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (o.type === 'fish') {
        ctx.shadowColor = '#7de8ff';
        ctx.shadowBlur = 14;
        ctx.fillStyle = '#bdf4ff';
        ctx.beginPath();
        ctx.ellipse(0, 0, 11, 6, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(15, -6);
        ctx.lineTo(15, 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#082028';
        ctx.beginPath();
        ctx.arc(-4, -1, 1.5, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (o.type === 'chest') {
        const pulse = 0.5 + Math.sin(this.time * 4) * 0.2;
        ctx.shadowColor = '#ffd24a';
        ctx.shadowBlur = 20 + pulse * 10;
        ctx.fillStyle = '#7a4d22';
        ctx.fillRect(-16, -10, 32, 20);
        ctx.fillStyle = '#a8702f';
        ctx.fillRect(-16, -14, 32, 7);
        ctx.fillStyle = '#2a1a0c';
        ctx.fillRect(-3, -5, 6, 10);
        ctx.fillStyle = '#ffd24a';
        ctx.fillRect(-2, -4, 4, 7);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,210,74,0.5)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-18, -16, 36, 28);
      } else if (o.type === 'medkit') {
        ctx.shadowColor = '#7dff9c';
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#e9fff0';
        ctx.fillRect(-9, -7, 18, 14);
        ctx.fillStyle = '#2ecf63';
        ctx.fillRect(-2, -6, 4, 12);
        ctx.fillRect(-6, -2, 12, 4);
        ctx.shadowBlur = 0;
      } else if (o.type === 'rage') {
        ctx.shadowColor = '#ff5d48';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#3a1210';
        ctx.fillRect(-7, -10, 14, 20);
        ctx.fillStyle = '#ff5d48';
        ctx.fillRect(-4, -7, 8, 13);
        ctx.fillStyle = '#ffd24a';
        ctx.fillRect(-2, -12, 4, 3);
        ctx.shadowBlur = 0;
      } else if (o.type === 'bomb') {
        ctx.shadowColor = '#ff3d9a';
        ctx.shadowBlur = 22;
        ctx.fillStyle = '#ff3d9a';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffe4f4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8, -8);
        ctx.quadraticCurveTo(16, -16, 10, -20);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    }
  }

  drawMissionMarkers(ctx, g) {
    if (!g.mission) return;
    for (const m of g.mission.markers) {
      if (m.taken) continue;
      if (m.x < this.cam.x - 700 || m.x > this.cam.x + 700 || m.y < this.cam.y - 500 || m.y > this.cam.y + 500) continue;
      const pulse = 0.5 + Math.sin(this.time * 3.2 + m.id) * 0.25;
      ctx.save();
      ctx.translate(m.x, m.y);
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 34, 12, 0, 0, TAU);
      ctx.fill();
      // beam
      const beam = ctx.createLinearGradient(0, -120, 0, 0);
      beam.addColorStop(0, 'rgba(255,210,74,0)');
      beam.addColorStop(1, `rgba(255,210,74,${0.22 + pulse * 0.12})`);
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.lineTo(13, 0);
      ctx.lineTo(7, -150);
      ctx.lineTo(-7, -150);
      ctx.closePath();
      ctx.fill();
      // ring
      ctx.strokeStyle = `rgba(255,210,74,${0.45 + pulse * 0.35})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 4, 36, 16, 0, 0, TAU);
      ctx.stroke();
      // case
      ctx.fillStyle = '#1b2420';
      ctx.fillRect(-22, -22, 44, 28);
      ctx.strokeStyle = '#ffd24a';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-22, -22, 44, 28);
      ctx.fillStyle = `rgba(255,210,74,${0.35 + pulse * 0.4})`;
      ctx.fillRect(-15, -16, 30, 13);
      ctx.fillStyle = '#d8ff55';
      ctx.fillRect(-15, -3, 30, 3);
      // antenna / tag
      ctx.strokeStyle = '#9aa694';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(0, -42);
      ctx.stroke();
      ctx.fillStyle = '#ff5d48';
      ctx.beginPath();
      ctx.arc(0, -44, 3.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,241,190,0.9)';
      ctx.font = `700 10px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(g.mission.marker, 0, -58);
      if (m.hold > 0.02) {
        ctx.strokeStyle = '#ffd24a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 2, 46, -Math.PI / 2, -Math.PI / 2 + TAU * m.hold);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawLiveProps(ctx, g) {
    if (!g.level || !g.level.props || !g.level.props.length) return;
    const t = this.time;
    for (const p of g.level.props) {
      if (Math.abs(p.x - this.cam.x) > 760 || Math.abs(p.y - this.cam.y) > 580) continue;
      if (p.type === 'brazier') {
        const flick = 0.85 + Math.sin(t * 13 + p.x * 0.03) * 0.1 + Math.sin(t * 27 + p.y) * 0.05;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grd = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 120 * flick);
        grd.addColorStop(0, 'rgba(255,140,50,0.18)');
        grd.addColorStop(1, 'rgba(255,140,50,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(p.x - 130, p.y - 130, 260, 260);
        ctx.fillStyle = 'rgba(255,190,90,0.65)';
        ctx.beginPath();
        ctx.ellipse(p.x + Math.sin(t * 17 + p.y) * 2, p.y - p.r * 1.4, p.r * 0.28 * flick, p.r * 0.52 * flick, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,90,30,0.5)';
        ctx.beginPath();
        ctx.ellipse(p.x + Math.cos(t * 12 + p.x) * 2, p.y - p.r * 1.2, p.r * 0.36 * flick, p.r * 0.3, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'vent') {
        ctx.save();
        ctx.globalAlpha = 0.1;
        ctx.fillStyle = '#b8d0c8';
        for (let i = 0; i < 3; i++) {
          const yy = p.y - ((t * 20 + i * 22) % 60);
          ctx.beginPath();
          ctx.ellipse(p.x + Math.sin(t + i) * 5, yy, 10 + i * 4, 4, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else if (p.type === 'neon') {
        const on = 0.7 + Math.sin(t * 9 + p.x) * 0.12;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const grd = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 220);
        grd.addColorStop(0, `rgba(255,93,210,${0.08 * on})`);
        grd.addColorStop(1, 'rgba(255,93,210,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(p.x - 220, p.y - 220, 440, 440);
        ctx.restore();
      }
    }
  }

  drawProps(ctx, g) {
    if (this.levelArt) return;
    for (const o of g.obstacles) {      if (o.hidden) continue;
      if (o.x < this.cam.x - 700 || o.x > this.cam.x + 700 || o.y < this.cam.y - 500 || o.y > this.cam.y + 500) continue;
      ctx.save();
      ctx.translate(o.x, o.y);
      const s = depthScale(o.y);
      ctx.scale(s, s);
      const type = o.type || 'crate';
      switch (type) {
        case 'crate': this.propCrate(ctx, o); break;
        case 'barrel': this.propBarrel(ctx, o); break;
        case 'tree': this.propTree(ctx, o); break;
        case 'hedge': this.propHedge(ctx, o); break;
        case 'fountain': this.propFountain(ctx, o); break;
        case 'pillar': this.propPillar(ctx, o); break;
        case 'altar': this.propAltar(ctx, o); break;
        case 'stone': this.propStone(ctx, o); break;
        case 'brazier': this.propBrazier(ctx, o); break;
        case 'palm': this.propPalm(ctx, o); break;
        case 'rock': this.propRock(ctx, o); break;
        case 'umbrella': this.propUmbrella(ctx, o); break;
        case 'ac': this.propAc(ctx, o); break;
        case 'vent': this.propVent(ctx, o); break;
        case 'dish': this.propDish(ctx, o); break;
        case 'bench': this.propBench(ctx, o); break;
        case 'garage': this.propGarage(ctx, o); break;
        case 'birch': this.propBirch(ctx, o); break;
        case 'car': this.propCar(ctx, o); break;
        case 'playground': this.propPlayground(ctx, o); break;
        case 'dumpster': this.propDumpster(ctx, o); break;
        default: this.propCrate(ctx, o);
      }
      ctx.restore();
    }
  }

  shadow(ctx, w, h) {
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(0, h * 0.28, w, h * 0.32, 0, 0, TAU);
    ctx.fill();
  }

  propCrate(ctx, o) {
    const w = o.r * 1.4;
    const h = o.r * 1.05;
    this.shadow(ctx, w * 0.95, h);
    ctx.fillStyle = '#4b3a25';
    ctx.fillRect(-w, -h, w * 2, h * 1.2);
    ctx.fillStyle = '#6d573a';
    ctx.beginPath();
    ctx.moveTo(-w, -h);
    ctx.lineTo(-w * 0.7, -h * 1.35);
    ctx.lineTo(w * 0.9, -h * 1.25);
    ctx.lineTo(w, -h * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,14,8,0.8)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w, -h, w * 2, h * 1.2);
    ctx.beginPath();
    ctx.moveTo(-w, -h);
    ctx.lineTo(w * 0.9, -h * 1.25);
    ctx.moveTo(-w, -h + h * 0.55);
    ctx.lineTo(w, -h + h * 0.55);
    ctx.stroke();
    ctx.fillStyle = 'rgba(216,255,85,0.22)';
    ctx.font = `700 ${Math.max(9, o.r * 0.3)}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('МЯСО', 0, -h * 0.36);
  }

  propBarrel(ctx, o) {
    this.shadow(ctx, o.r * 1.1, o.r);
    ctx.fillStyle = '#5b4a30';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.7, o.r, o.r * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3f3220';
    ctx.fillRect(-o.r, -o.r * 0.7, o.r * 2, o.r);
    ctx.fillStyle = '#6f5a36';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.7, o.r, o.r * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8a6e42';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.22, o.r, o.r * 0.4, 0, 0, Math.PI);
    ctx.stroke();
  }

  propTree(ctx, o) {
    this.shadow(ctx, o.r * 1.4, o.r * 0.8);
    ctx.fillStyle = '#3b2b1e';
    ctx.fillRect(-o.r * 0.14, -o.r * 1.4, o.r * 0.28, o.r * 1.4);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const x = Math.cos(a) * o.r * 0.6;
      const y = -o.r * 1.5 + Math.sin(a) * o.r * 0.5;
      ctx.fillStyle = i % 2 ? '#1d3a26' : '#24482d';
      ctx.beginPath();
      ctx.arc(x, y, o.r * 0.62, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(157,255,154,0.12)';
    ctx.beginPath();
    ctx.arc(0, -o.r * 1.6, o.r * 0.9, 0, TAU);
    ctx.fill();
    // hanging lantern
    ctx.fillStyle = '#ffcf5d';
    ctx.beginPath();
    ctx.arc(o.r * 0.55, -o.r * 0.6, 3.2, 0, TAU);
    ctx.fill();
  }

  propHedge(ctx, o) {
    this.shadow(ctx, o.r * 1.3, o.r * 0.7);
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * o.r * 0.45;
      const y = -o.r * (0.3 + (i % 2) * 0.2);
      ctx.fillStyle = i % 2 ? '#1c3a24' : '#22472a';
      ctx.beginPath();
      ctx.arc(x, y, o.r * 0.55, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(157,255,154,0.1)';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.6, o.r, o.r * 0.5, 0, 0, TAU);
    ctx.fill();
  }

  propFountain(ctx, o) {
    this.shadow(ctx, o.r * 1.3, o.r * 0.8);
    ctx.fillStyle = '#5c5c50';
    ctx.beginPath();
    ctx.ellipse(0, 0, o.r, o.r * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3d6f7a';
    ctx.beginPath();
    ctx.ellipse(0, -3, o.r * 0.78, o.r * 0.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#d6d2bf';
    ctx.fillRect(-5, -o.r * 0.9, 10, o.r * 0.9);
    ctx.fillStyle = 'rgba(200,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.9, 10 + Math.sin(this.time * 3) * 3, 4, 0, 0, TAU);
    ctx.fill();
  }

  propPillar(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.8);
    ctx.fillStyle = '#5c584b';
    ctx.fillRect(-o.r * 0.55, -o.r * 2.2, o.r * 1.1, o.r * 2.2);
    ctx.fillStyle = '#736f5e';
    ctx.fillRect(-o.r * 0.75, -o.r * 2.3, o.r * 1.5, o.r * 0.35);
    ctx.fillStyle = '#403d34';
    ctx.fillRect(-o.r * 0.8, 0, o.r * 1.6, o.r * 0.28);
    ctx.strokeStyle = 'rgba(255,196,93,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.2, -o.r * 1.8);
    ctx.lineTo(o.r * 0.2, -o.r * 1.5);
    ctx.lineTo(-o.r * 0.1, -o.r * 0.7);
    ctx.stroke();
  }

  propAltar(ctx, o) {
    this.shadow(ctx, o.r * 1.3, o.r * 0.8);
    ctx.fillStyle = '#4f4b40';
    ctx.beginPath();
    ctx.moveTo(-o.r, 0);
    ctx.lineTo(-o.r * 0.8, -o.r * 0.9);
    ctx.lineTo(o.r * 0.8, -o.r * 0.9);
    ctx.lineTo(o.r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6c6655';
    ctx.fillRect(-o.r * 0.9, -o.r * 1.1, o.r * 1.8, o.r * 0.25);
    ctx.fillStyle = 'rgba(255,90,50,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 1.15, o.r * 0.35, o.r * 0.12, 0, 0, TAU);
    ctx.fill();
  }

  propStone(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#5b5a50';
    ctx.beginPath();
    ctx.moveTo(-o.r, 0);
    ctx.lineTo(-o.r * 0.7, -o.r * 0.8);
    ctx.lineTo(o.r * 0.2, -o.r * 1.05);
    ctx.lineTo(o.r, -o.r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#757468';
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.7, -o.r * 0.8);
    ctx.lineTo(o.r * 0.2, -o.r * 1.05);
    ctx.lineTo(o.r * 0.4, -o.r * 0.55);
    ctx.closePath();
    ctx.fill();
  }

  propBrazier(ctx, o) {
    this.shadow(ctx, o.r * 0.9, o.r * 0.6);
    ctx.fillStyle = '#3a3128';
    ctx.fillRect(-o.r * 0.2, -o.r * 0.9, o.r * 0.4, o.r * 0.9);
    ctx.fillStyle = '#5d5140';
    ctx.beginPath();
    ctx.ellipse(0, -o.r, o.r, o.r * 0.4, 0, 0, TAU);
    ctx.fill();
    const f = 0.7 + Math.sin(this.time * 9 + o.x) * 0.3;
    ctx.fillStyle = 'rgba(255,120,40,0.7)';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 1.35, o.r * 0.4 * f, o.r * 0.7 * f, 0, 0, TAU);
    ctx.fill();
    const grd = ctx.createRadialGradient(0, -o.r * 1.3, 0, 0, -o.r * 1.3, o.r * 2.2);
    grd.addColorStop(0, 'rgba(255,140,60,0.3)');
    grd.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(-o.r * 2.2, -o.r * 3.5, o.r * 4.4, o.r * 4.4);
  }

  propPalm(ctx, o) {
    this.shadow(ctx, o.r * 1.5, o.r * 0.8);
    ctx.strokeStyle = '#5a4830';
    ctx.lineWidth = o.r * 0.18;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-o.r * 0.35, -o.r * 1.2, -o.r * 0.1, -o.r * 2.1);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.strokeStyle = i % 2 ? '#2b5a37' : '#1e432a';
      ctx.lineWidth = o.r * 0.12;
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.1, -o.r * 2.1);
      ctx.quadraticCurveTo(Math.cos(a) * o.r * 0.9, -o.r * 2.3 + Math.sin(a) * o.r * 0.5, Math.cos(a) * o.r * 1.4, -o.r * 1.9 + Math.sin(a) * o.r * 0.9);
      ctx.stroke();
    }
  }

  propRock(ctx, o) {
    this.propStone(ctx, o);
  }

  propUmbrella(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.7);
    ctx.strokeStyle = '#5c4a36';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -o.r * 1.8);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#7a2c30' : '#d9cbb0';
      ctx.beginPath();
      ctx.moveTo(0, -o.r * 1.8);
      ctx.quadraticCurveTo(
        Math.cos(Math.PI + (i / 4) * Math.PI) * o.r * 1.4,
        -o.r * 1.4,
        Math.cos(Math.PI + ((i + 1) / 4) * Math.PI) * o.r * 1.4,
        -o.r * 1.2
      );
      ctx.fill();
    }
  }

  propAc(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#4b5250';
    ctx.fillRect(-o.r, -o.r * 0.8, o.r * 2, o.r * 1.0);
    ctx.fillStyle = '#697370';
    ctx.fillRect(-o.r * 0.9, -o.r * 1.0, o.r * 1.8, o.r * 0.3);
    ctx.strokeStyle = '#2e3432';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -o.r * 0.25, o.r * 0.45, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.3, -o.r * 0.25);
    ctx.lineTo(o.r * 0.3, -o.r * 0.25);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,93,210,0.5)';
    ctx.font = `700 8px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('AC-04', 0, -o.r * 0.6);
  }

  propVent(ctx, o) {
    this.shadow(ctx, o.r, o.r * 0.6);
    ctx.fillStyle = '#3f4643';
    ctx.fillRect(-o.r, -o.r * 0.4, o.r * 2, o.r * 0.7);
    ctx.strokeStyle = '#232826';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.8 + i * o.r * 0.4, -o.r * 0.35);
      ctx.lineTo(-o.r * 0.8 + i * o.r * 0.4, o.r * 0.25);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(200,220,215,0.07)';
    for (let i = 0; i < 3; i++) {
      const yy = -o.r * (0.5 + i * 0.35) - (this.time * 12 + i * 20) % 40;
      ctx.beginPath();
      ctx.ellipse(Math.sin(this.time + i) * 6, yy, 10 + i * 3, 4, 0, 0, TAU);
      ctx.fill();
    }
  }

  propDish(ctx, o) {
    this.shadow(ctx, o.r, o.r * 0.6);
    ctx.strokeStyle = '#5d6662';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -o.r * 1.4);
    ctx.stroke();
    ctx.fillStyle = '#7a8782';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 1.5, o.r, o.r * 0.5, -0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3d4642';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 1.48, o.r * 0.35, o.r * 0.2, -0.25, 0, TAU);
    ctx.fill();
  }

  propBench(ctx, o) {
    this.shadow(ctx, o.r * 1.3, o.r * 0.5);
    ctx.fillStyle = '#4d3a26';
    ctx.fillRect(-o.r, -o.r * 0.3, o.r * 2, o.r * 0.35);
    ctx.fillRect(-o.r, -o.r * 0.7, o.r * 2, o.r * 0.15);
    ctx.fillStyle = '#2e2a24';
    ctx.fillRect(-o.r * 0.8, -o.r * 0.1, o.r * 0.15, o.r * 0.4);
    ctx.fillRect(o.r * 0.65, -o.r * 0.1, o.r * 0.15, o.r * 0.4);
  }

  propGarage(ctx, o) {
    this.shadow(ctx, o.r * 1.4, o.r * 0.9);
    ctx.fillStyle = '#4c5049';
    ctx.fillRect(-o.r * 1.2, -o.r * 1.3, o.r * 2.4, o.r * 1.5);
    ctx.fillStyle = '#5d625a';
    ctx.beginPath();
    ctx.moveTo(-o.r * 1.3, -o.r * 1.3);
    ctx.lineTo(-o.r * 0.8, -o.r * 1.7);
    ctx.lineTo(o.r * 0.8, -o.r * 1.7);
    ctx.lineTo(o.r * 1.3, -o.r * 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2e322d';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(-o.r, -o.r * 0.2 + i * o.r * 0.2);
      ctx.lineTo(o.r, -o.r * 0.2 + i * o.r * 0.2);
      ctx.stroke();
    }
    ctx.fillStyle = '#d8ff55';
    ctx.font = `900 ${o.r * 0.42}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('БАЛ.', 0, -o.r * 0.45);
  }

  propBirch(ctx, o) {
    this.shadow(ctx, o.r * 0.8, o.r * 0.5);
    ctx.fillStyle = '#d8d6c7';
    ctx.fillRect(-o.r * 0.12, -o.r * 1.9, o.r * 0.24, o.r * 1.9);
    ctx.fillStyle = '#2a2a26';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-o.r * 0.12, -o.r * (1.6 - i * 0.35), o.r * 0.14, 2);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      ctx.fillStyle = i % 2 ? '#365a33' : '#2a4a2a';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * o.r * 0.45, -o.r * 1.9 + Math.sin(a) * o.r * 0.4, o.r * 0.5, 0, TAU);
      ctx.fill();
    }
  }

  propCar(ctx, o) {
    this.shadow(ctx, o.r * 1.5, o.r * 0.8);
    ctx.fillStyle = '#4a2d2d';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.1, o.r * 1.4, o.r * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#6e3c3c';
    ctx.beginPath();
    ctx.ellipse(0, -o.r * 0.35, o.r * 0.85, o.r * 0.45, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1e2422';
    ctx.beginPath();
    ctx.arc(-o.r * 0.8, 0, o.r * 0.22, 0, TAU);
    ctx.arc(o.r * 0.8, 0, o.r * 0.22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,220,120,0.25)';
    ctx.fillRect(-o.r * 1.3, -o.r * 0.2, o.r * 0.3, 3);
  }

  propPlayground(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.6);
    ctx.strokeStyle = '#6d5a3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-o.r, 0);
    ctx.lineTo(-o.r * 0.7, -o.r * 1.3);
    ctx.moveTo(o.r, 0);
    ctx.lineTo(o.r * 0.7, -o.r * 1.3);
    ctx.lineTo(-o.r * 0.7, -o.r * 1.3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(216,255,85,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-o.r * 0.6, -o.r * 1.25);
    ctx.lineTo(o.r * 0.6, -o.r * 1.25);
    ctx.stroke();
  }

  propDumpster(ctx, o) {
    this.shadow(ctx, o.r * 1.2, o.r * 0.7);
    ctx.fillStyle = '#33493d';
    ctx.fillRect(-o.r, -o.r * 0.7, o.r * 2, o.r * 0.85);
    ctx.fillStyle = '#456253';
    ctx.fillRect(-o.r, -o.r * 0.85, o.r * 2, o.r * 0.25);
    ctx.fillStyle = '#202b25';
    ctx.fillRect(-o.r * 0.75, -o.r * 0.2, o.r * 1.5, o.r * 0.08);
  }

  drawWarnings(ctx, g) {
    for (const w of g.warnings) {
      const pulse = 0.5 + Math.sin(this.time * 14) * 0.3;
      if (w.kind === 'slowfield') {
        ctx.strokeStyle = `rgba(199,140,255,${0.35 + pulse * 0.3})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(w.x, w.y, w.radius || 105, (w.radius || 105) * 0.62, 0, 0, TAU);
        ctx.stroke();
        continue;
      }
      ctx.save();
      ctx.translate(w.x, w.y);
      const big = w.kind === 'boss';
      ctx.strokeStyle = big ? `rgba(255,61,90,${0.5 + pulse * 0.4})` : `rgba(180,140,255,${0.4 + pulse * 0.4})`;
      ctx.lineWidth = big ? 5 : 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, big ? 90 : 34, big ? 56 : 21, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, 8);
      ctx.moveTo(8, -8);
      ctx.lineTo(-8, 8);
      ctx.stroke();
      if (big) {
        ctx.fillStyle = `rgba(255,61,90,${0.5 + pulse * 0.4})`;
        ctx.font = `900 20px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('БОСС', 0, -70);
      }
      ctx.restore();
    }
  }

  drawEntities(ctx, g) {
    const list = [];
    for (const e of g.enemies) {
      if (e.dead) continue;
      list.push({ y: e.y, kind: 'enemy', e });
    }
    for (const a of g.allies) list.push({ y: a.y, kind: 'ally', a });
    if (g.player) list.push({ y: g.player.y, kind: 'player', p: g.player });
    list.sort((a, b) => a.y - b.y);
    for (const item of list) {
      if (item.kind === 'enemy') this.drawEnemy(ctx, item.e, g);
      else if (item.kind === 'ally') this.drawAlly(ctx, item.a, g.player);
      else this.drawPlayer(ctx, item.p, g);
    }
  }

  drawPlayer(ctx, p, g) {
    const s = depthScale(p.y);
    ctx.save();
    ctx.translate(p.x, p.y);
    // flashlight cone on the ground
    if (p.flashlight && p.battery > 0) {
      const grd = ctx.createRadialGradient(0, 0, 10, 0, 0, 330);
      grd.addColorStop(0, 'rgba(220,255,220,0.22)');
      grd.addColorStop(1, 'rgba(220,255,220,0)');
      ctx.save();
      ctx.rotate(p.aim);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 330, -0.42, 0.42);
      ctx.closePath();
      ctx.fillStyle = grd;
      ctx.fill();
      ctx.restore();
    }
    // rage aura
    if (p.rage >= 25) {
      const st = RAGE_STAGES[g.rageStage()];
      const rr = 22 + (p.rage / 100) * 18;
      const grd = ctx.createRadialGradient(0, 0, rr * 0.3, 0, 0, rr * 1.9);
      grd.addColorStop(0, rgba(st.color, 0.0));
      grd.addColorStop(0.7, rgba(st.color, 0.1 + p.rage / 800));
      grd.addColorStop(1, rgba(st.color, 0));
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(0, 0, rr * 1.9, 0, TAU);
      ctx.fill();
    }
    ctx.scale(s, s);
    if (!this.drawPlayerSprite(ctx, p)) {
      this.drawCat(ctx, 0, 0, 1, p.aim, 'rgba(228,222,197,1)', 1, {
        rage: p.rage, anim: p.moveAnim, attack: p.attackAnim, iframe: p.iframe,
        hidden: p.hidden, shield: p.shield, valerian: p.valerianT > 0,
        hurt: p.hurtFlash, flashlight: p.flashlight,
      });
    }
    if (p.burrowT > 0) {
      ctx.fillStyle = 'rgba(40,28,16,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 26, 12, 0, 0, TAU);
      ctx.fill();
      // ears peeking
      ctx.fillStyle = '#e4dec5';
      ctx.beginPath();
      ctx.moveTo(-9, 2); ctx.lineTo(-13, -8); ctx.lineTo(-4, -3); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, -3); ctx.lineTo(13, -8); ctx.lineTo(9, 2); ctx.fill();
    }
    if (p.groomT > 0) {
      ctx.fillStyle = '#ffb3c7';
      for (let i = 0; i < 3; i++) {
        const t = this.time * 2 + i * 2;
        ctx.globalAlpha = 0.5 + Math.sin(t) * 0.3;
        ctx.font = `16px ${FONT}`;
        ctx.fillText('♥', -14 + i * 13, -30 - (this.time * 20 + i * 8) % 20);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawPlayerSprite(ctx, p) {
    const v5 = this.catV5;
    const v3 = this.catV3;
    if (!v5 || !v5.ready || !v5.atlas || !v3 || !v3.ready || !v3.atlas) return false;

    if (!this._lastPlayer.valid) this._lastPlayer = { x: p.x, y: p.y, valid: true };
    const moved = Math.hypot(p.x - this._lastPlayer.x, p.y - this._lastPlayer.y) > 0.4;
    this._lastPlayer.x = p.x;
    this._lastPlayer.y = p.y;

    // shadow, same footprint as the vector cat
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 16, 6, 0, 0, TAU);
    ctx.fill();
    if (p.hidden) return true;

    const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
    let di = Math.round(p.aim / (Math.PI / 4));
    di = ((di % 8) + 8) % 8;
    const dir = dirs[di];
    const attack = p.attackAnim > 0.001;

    let atlas = v5;
    let srcDir = dir;
    let anim = 'walk';
    let rot = 0;
    if (attack) {
      anim = 'attack';
      // N/S attack art is side-on; borrow the diagonal swipe and rotate it
      if (dir === 'N') { srcDir = 'NE'; rot = -Math.PI / 4; }
      else if (dir === 'S') { srcDir = 'SE'; rot = Math.PI / 4; }
    }
    let data = atlas.atlas.animations[srcDir] && atlas.atlas.animations[srcDir][anim];
    if (!data) {
      atlas = v3;
      data = atlas.atlas.animations[srcDir] && atlas.atlas.animations[srcDir][anim];
    }
    if (!data) return false;

    let idx;
    if (attack) {
      const ap = clamp(1 - p.attackAnim, 0, 0.999);
      idx = Math.min(data.frames - 1, Math.floor(ap * data.frames));
    } else if (moved) {
      idx = Math.floor(p.moveAnim) % data.frames;
    } else {
      idx = 0;
    }

    const img = this.catImage(atlas, srcDir, anim, idx);
    if (!img.complete || !img.naturalWidth) return false;

    const s = 0.18;
    const flash = p.iframe > 0 && Math.floor(this.time * 20) % 2 === 0;
    const bob = moved ? Math.abs(Math.sin(p.moveAnim * 0.9)) * 1.5 : Math.sin(this.time * 2.1) * 1.2;
    // the back view has almost no leg motion in the atlas; a small sway keeps
    // it alive without looking like the whole body is rolling
    const sway = moved && dir === 'N' ? Math.sin(p.moveAnim * 1.4) * 0.045 : 0;
    ctx.save();
    ctx.globalAlpha = flash ? 0.8 : 1;
    ctx.translate(0, -bob);
    ctx.rotate(rot + sway);
    // the arena is dark and the atlas is tone-matched to it — lift the hero so
    // he reads as a solid bright cat instead of a ghost
    ctx.filter = 'brightness(1.7)';
    ctx.drawImage(img, -256 * s, -501 * s, 512 * s, 512 * s);
    ctx.restore();

    if (p.shield > 0.5) {
      ctx.strokeStyle = `rgba(125,232,255,${0.35 + Math.sin(this.time * 6) * 0.15})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, TAU);
      ctx.stroke();
    }
    if (p.valerianT > 0) {
      ctx.strokeStyle = `rgba(255,210,74,${0.4 + Math.sin(this.time * 8) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, TAU);
      ctx.stroke();
    }
    if (p.hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,80,60,${p.hurtFlash * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 17, 0, 0, TAU);
      ctx.fill();
    }
    return true;
  }

  drawCat(ctx, x, y, scale, ang, fur, alpha = 1, opts = {}) {
    // Top-down cat: the body always faces "north" and walks on four paws.
    // Only the head turns toward the aim; this keeps the animal upright instead
    // of rolling its whole sprite around the arena.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha * (opts.iframe > 0 && Math.floor(this.time * 20) % 2 === 0 ? 0.55 : 1);

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 16, 6, 0, 0, TAU);
    ctx.fill();
    if (opts.hidden) {
      ctx.restore();
      return;
    }

    const anim = opts.anim || 0;
    const step = Math.sin(anim * 5.2) * 2.6;
    const step2 = Math.sin(anim * 5.2 + Math.PI) * 2.6;
    const bob = Math.abs(Math.sin(anim * 5.2)) * 0.8;
    const relAim = angleDelta(-Math.PI / 2, ang);
    const face = Math.pow((1 - Math.cos(relAim)) / 2, 0.75); // 0 = back of head, 1 = face
    const faceAlpha = Math.pow(face, 0.6);
    const headAng = Math.sin(relAim) * 0.42;
    // slight lean toward the aim, but never a full body spin
    const lean = Math.sin(relAim) * 0.12;
    ctx.rotate(lean);

    // tail
    const tw = Math.sin(anim * 2.4) * 0.6;
    ctx.strokeStyle = fur;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.bezierCurveTo(10 + tw * 6, 18, 18 + tw * 7, 10, 16 + tw * 9, 1);
    ctx.stroke();

    // four paws (back pair first, then body, then front pair)
    const drawPaw = (px, py, phase) => {
      ctx.fillStyle = '#9b9580';
      ctx.beginPath();
      ctx.ellipse(px, py + phase, 4.2, 5.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6e6958';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(px + i * 2.2, py + phase + 3.1, 0.85, 0, TAU);
        ctx.fill();
      }
    };
    drawPaw(-13, 7, step2);
    drawPaw(13, 7, step);
    drawPaw(-13, -6, step);
    drawPaw(13, -6, step2);

    // body
    const grad = ctx.createLinearGradient(-12, -16, 12, 15);
    grad.addColorStop(0, '#f0ead2');
    grad.addColorStop(0.55, fur);
    grad.addColorStop(1, '#b9b39a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -bob * 0.4, 11, 15, 0, 0, TAU);
    ctx.fill();

    // stripes
    ctx.strokeStyle = 'rgba(50,48,38,0.4)';
    ctx.lineWidth = 2.3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, -8 + i * 6, 8.5, 0.35, Math.PI - 0.35);
      ctx.stroke();
    }

    // head group (turns toward aim but never flips the body)
    ctx.save();
    ctx.translate(0, -13 - bob * 0.5);
    ctx.rotate(headAng);

    // ears
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.moveTo(-8, -5);
    ctx.lineTo(-9.5, -15);
    ctx.lineTo(-2.5, -9);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(3, -9);
    ctx.lineTo(9.5, -15);
    ctx.lineTo(8, -5);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.15 + 0.85 * face;
    ctx.fillStyle = 'rgba(240,160,170,0.55)';
    ctx.beginPath();
    ctx.moveTo(-7, -7.2);
    ctx.lineTo(-8, -12.2);
    ctx.lineTo(-4.2, -8.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // head
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.arc(0, 0, 9.2, 0, TAU);
    ctx.fill();

    // nape stripes are visible when the cat looks away from the camera
    if (face < 0.85) {
      ctx.save();
      ctx.globalAlpha = (1 - face) * 0.55;
      ctx.strokeStyle = 'rgba(50,48,38,0.75)';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 2.9, -8.2);
        ctx.quadraticCurveTo(i * 3.4, -3.5, i * 2.4, 1.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (faceAlpha > 0.03) {
      ctx.save();
      ctx.globalAlpha = faceAlpha;

      // cheek fur
      ctx.fillStyle = '#f0ead2';
      ctx.beginPath();
      ctx.ellipse(0, 4, 5.8, 4.4, 0, 0, TAU);
      ctx.fill();

      // eyes
      const rage = opts.rage || 0;
      ctx.fillStyle = rage > 50 ? '#ff3d3d' : '#baff59';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.ellipse(-3.4, -1.2, 2.1, 2.6, 0.12, 0, TAU);
      ctx.ellipse(3.4, -1.2, 2.1, 2.6, -0.12, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;

      // pupils glance toward the aim
      const lookX = clamp(Math.sin(relAim) * 1.4, -1.4, 1.4);
      const lookY = clamp(-Math.cos(relAim) * 0.7, -0.7, 0.7);
      if (rage < 50) {
        ctx.fillStyle = 'rgba(18,26,16,0.9)';
        ctx.beginPath();
        ctx.ellipse(-3.4 + lookX, -1.2 + lookY, 0.6, 1.9, 0.12, 0, TAU);
        ctx.ellipse(3.4 + lookX, -1.2 + lookY, 0.6, 1.9, -0.12, 0, TAU);
        ctx.fill();
      }

      // nose & whiskers
      ctx.fillStyle = '#d98a92';
      ctx.beginPath();
      ctx.moveTo(0, 4.6);
      ctx.lineTo(1.5, 5.8);
      ctx.lineTo(-1.5, 5.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,234,210,0.65)';
      ctx.lineWidth = 0.8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 3.2, 5.4);
        ctx.lineTo(s * 10.5, 4.2);
        ctx.moveTo(s * 3.2, 6.2);
        ctx.lineTo(s * 10.5, 7.2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();

    // paw swipe toward the aim (absolute direction, not affected by head turn)
    const atk = opts.attack || 0;
    if (atk > 0) {
      ctx.save();
      ctx.rotate(-lean + ang);
      ctx.fillStyle = '#f4f0d6';
      ctx.beginPath();
      ctx.ellipse(16, 0, 5.2, 4, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#fffbe8';
      ctx.lineWidth = 2.3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(19, -2.8 + i * 2.8);
        ctx.quadraticCurveTo(25, -3.5 + i * 3.2, 30, -2.2 + i * 2.2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // shield
    if (opts.shield > 0.5) {
      ctx.strokeStyle = `rgba(125,232,255,${0.35 + Math.sin(this.time * 6) * 0.15})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, TAU);
      ctx.stroke();
    }
    // valerian aura
    if (opts.valerian) {
      ctx.strokeStyle = `rgba(255,210,74,${0.4 + Math.sin(this.time * 8) * 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, TAU);
      ctx.stroke();
    }
    if (opts.hurt > 0) {
      ctx.fillStyle = `rgba(255,80,60,${opts.hurt * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 17, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }


  drawAlly(ctx, a, p) {
    const s = depthScale(a.y);
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(s, s);
    this.drawCat(ctx, 0, 0, 0.7, a.angle, 'rgba(151,196,160,1)', 0.95, { anim: a.anim, rage: 0 });
    ctx.restore();
  }

  drawEnemy(ctx, e, g) {
    const s = depthScale(e.y);
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.hidden) {
      // ambush mound
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 5, e.r * 1.15, e.r * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4d3a28';
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r * 0.9, e.r * 0.36, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2a2018';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc((i - 1.5) * e.r * 0.35, Math.sin(this.time * 8 + i) * 2, 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    ctx.scale(s, s);
    const role = ROLES[e.roleId] || ROLES.swarm;
    const scale = e.boss ? 1.24 : e.elite ? 1.18 : 1.12;
    ctx.save();
    ctx.scale(scale, scale);
    // role rim helps read silhouettes on the dark floor
    ctx.strokeStyle = rgba(role.color, 0.16);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, e.r * 1.16, e.r * 1.38, 0, 0, TAU);
    ctx.stroke();
    // aura for support / controller
    if (e.roleId === 'support') {
      ctx.strokeStyle = `rgba(125,255,156,${0.25 + Math.sin(this.time * 4) * 0.12})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.r + 16, 0, TAU);
      ctx.stroke();
    }
    if (e.buffT > 0) {
      ctx.strokeStyle = 'rgba(125,255,156,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.r + 6, 0, TAU);
      ctx.stroke();
    }
    this.drawAnimal(ctx, e);
    ctx.restore();
    // hit flash
    if (e.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.65, e.hitFlash * 3);
      ctx.fillStyle = '#fff4d8';
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r * 1.05, e.r * 1.2, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,0)';
    }
    // slow tint
    if (e.slowT > 0) {
      ctx.strokeStyle = 'rgba(125,232,255,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, e.r + 4, 0, TAU);
      ctx.stroke();
    }
    // stun stars
    if (e.stunT > 0) {
      ctx.fillStyle = '#ffd24a';
      for (let i = 0; i < 3; i++) {
        const a = this.time * 5 + (i / 3) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (e.r + 9), Math.sin(a) * (e.r + 9) - 7, 2, 0, TAU);
        ctx.fill();
      }
    }
    // elite crown / boss markers
    if (e.elite || e.boss) {
      ctx.fillStyle = e.boss ? '#ff3d5a' : '#ffd24a';
      ctx.font = `900 ${e.boss ? 18 : 13}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('♛', 0, -e.r * 1.55 - 8);
    }
    // role marker
    if (e.roleId !== 'swarm' && e.roleId !== 'chaser' && !e.boss) {
      ctx.fillStyle = role.color;
      ctx.globalAlpha = 0.6 + Math.sin(this.time * 2 + e.seed) * 0.15;
      ctx.font = `700 12px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(role.marker, 0, -e.r * 1.55 - 20);
      ctx.globalAlpha = 1;
    }
    // hp bar
    if (e.hp < e.maxHp || e.elite || e.boss) {
      const w = e.boss ? 90 : Math.max(26, e.r * 2.2);
      const yb = e.boss ? -e.r * 2.15 : -e.r * 1.5 - (e.elite ? 26 : 10);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(-w / 2, yb, w, e.boss ? 6 : 3.5);
      ctx.fillStyle = e.boss ? '#ff3d5a' : e.elite ? '#ffd24a' : '#ff5d48';
      ctx.fillRect(-w / 2, yb, w * clamp(e.hp / e.maxHp, 0, 1), e.boss ? 6 : 3.5);
      if (e.shieldHp > 0) {
        ctx.fillStyle = 'rgba(125,232,255,0.7)';
        ctx.fillRect(-w / 2, yb - 3, w * clamp(e.shieldHp / e.maxHp, 0, 1), 2);
      }
      if (e.boss) {
        ctx.fillStyle = '#ffe6e6';
        ctx.font = `700 9px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(e.name, 0, yb - 7);
      }
    }
    // weak spot glow in rage
    if (g.player && g.player.rage >= 50) {
      ctx.fillStyle = 'rgba(255,61,90,0.75)';
      ctx.beginPath();
      ctx.arc(-e.r * 0.5, 0, 2.6 + Math.sin(this.time * 7) * 1.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawAnimal(ctx, e) {
    // Every animal is drawn as a little top-down critter on four paws.
    // The body stays upright; only the head turns toward its target.
    const sp = e.species;
    const base = SPECIES[sp] || SPECIES.rat;
    const fur = base.fur || '#8a7a63';
    const r = e.r;
    const boss = !!e.boss;
    const walk = Math.sin(e.anim * 8.5 + e.seed);
    const walk2 = Math.sin(e.anim * 8.5 + e.seed + Math.PI);
    const step = walk * r * 0.2;
    const step2 = walk2 * r * 0.2;
    const bob = Math.abs(walk) * r * 0.035;
    const rel = angleDelta(-Math.PI / 2, e.facing || 0);
    const face = Math.pow((1 - Math.cos(rel)) / 2, 0.75);
    const faceAlpha = Math.pow(face, 0.6);
    const headAng = Math.sin(rel) * 0.32 * (boss ? 0.8 : 1);
    const shapes = {
      mouse: { rx: 0.62, ry: 0.86, hr: 0.58, hy: 0.82, tail: '#b09078', eyes: '#ff4d4d', ears: 'round' },
      rat: { rx: 0.74, ry: 0.98, hr: 0.6, hy: 0.9, tail: '#c99a9a', eyes: '#ff4d4d', ears: 'round' },
      squirrel: { rx: 0.7, ry: 0.9, hr: 0.62, hy: 0.85, tail: '#9a5a32', eyes: '#ffd24a', ears: 'tuft' },
      beaver: { rx: 0.92, ry: 1.0, hr: 0.64, hy: 0.88, tail: '#4a3624', eyes: '#ff5d48', ears: 'round' },
      marten: { rx: 0.68, ry: 1.08, hr: 0.56, hy: 0.96, tail: '#6d4b30', eyes: '#ffd24a', ears: 'round' },
      dog: { rx: 0.94, ry: 1.08, hr: 0.68, hy: 0.92, tail: fur, eyes: '#ff3d3d', ears: 'floppy' },
      cat: { rx: 0.72, ry: 1.0, hr: 0.62, hy: 0.92, tail: fur, eyes: '#d8ff55', ears: 'point' },
      alpha: { rx: 1.0, ry: 1.12, hr: 0.72, hy: 0.92, tail: fur, eyes: '#ff3d3d', ears: 'floppy' },
      ratking: { rx: 0.78, ry: 1.02, hr: 0.64, hy: 0.92, tail: '#9a8a72', eyes: '#ff3d5a', ears: 'round' },
      martenmat: { rx: 0.72, ry: 1.1, hr: 0.6, hy: 0.98, tail: '#6d4b30', eyes: '#ffd24a', ears: 'round' },
    };
    const shape = shapes[sp] || { rx: 0.7, ry: 0.95, hr: 0.6, hy: 0.9, tail: fur, eyes: '#ff4d4d', ears: 'round' };
    const rx = r * shape.rx;
    const ry = r * shape.ry;
    const hr = r * shape.hr;
    const hy = -r * shape.hy;

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(0, ry * 0.58, rx * 1.2, ry * 0.42, 0, 0, TAU);
    ctx.fill();

    // the body leans toward its prey, but never rolls over
    ctx.rotate(Math.sin(rel) * 0.14 * (boss ? 0.6 : 1));

    // tail / back end
    ctx.save();
    ctx.strokeStyle = shape.tail;
    ctx.fillStyle = shape.tail;
    ctx.lineCap = 'round';
    const tw = Math.sin(e.anim * 3.2 + e.seed) * 0.5;
    if (sp === 'squirrel') {
      ctx.fillStyle = '#9a5a32';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.25, ry * 0.8, rx * 0.58, ry * 0.68, -0.25 + tw * 0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.28)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.22, ry * 0.76, rx * 0.3, ry * 0.44, -0.25, 0, TAU);
      ctx.fill();
    } else if (sp === 'beaver') {
      ctx.fillStyle = '#4a3624';
      ctx.beginPath();
      ctx.ellipse(0, ry * 0.92, rx * 0.74, ry * 0.32, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,14,8,0.5)';
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-rx * 0.5, ry * 0.92 + i * ry * 0.08);
        ctx.lineTo(rx * 0.5, ry * 0.92 + i * ry * 0.08);
        ctx.stroke();
      }
    } else if (sp === 'ratking') {
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(-rx * 0.4, ry * 0.8);
        ctx.quadraticCurveTo(
          -rx * (1.1 + i * 0.15),
          ry * (1.0 + Math.sin(i + e.anim) * 0.12),
          -rx * (1.2 + i * 0.12),
          ry * (0.4 + i * 0.12)
        );
        ctx.stroke();
      }
    } else {
      const tailK = (sp === 'mouse' || sp === 'rat') ? 1.55 : (sp === 'marten' || sp === 'martenmat') ? 1.25 : 1.0;
      ctx.lineWidth = Math.max(2.2, r * 0.18);
      ctx.beginPath();
      ctx.moveTo(0, ry * 0.8);
      ctx.bezierCurveTo(
        rx * 0.9 * tailK + tw * r, ry * (0.9 + 0.3 * tailK),
        rx * 1.5 * tailK + tw * r * 1.4, ry * 0.8,
        rx * 1.35 * tailK + tw * r * 1.6, -ry * 0.08
      );
      ctx.stroke();
      if (sp === 'rat' || sp === 'mouse') {
        ctx.strokeStyle = '#c99a9a';
        ctx.lineWidth = Math.max(1.2, r * 0.12);
        ctx.beginPath();
        ctx.moveTo(rx * 1.35 * tailK, -ry * 0.1);
        ctx.lineTo(rx * 1.55 * tailK, -ry * 0.16);
        ctx.stroke();
      }
    }
    ctx.restore();

    // four paws
    const pawW = Math.max(2.2, r * 0.2);
    const pawH = Math.max(2.8, r * 0.26);
    const drawPaw = (px, py, stepOff) => {
      ctx.fillStyle = 'rgba(24,20,15,0.68)';
      ctx.beginPath();
      ctx.ellipse(px, py + stepOff, pawW, pawH, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(236,226,200,0.55)';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(px + i * pawW * 0.48, py + stepOff + (py < 0 ? -pawH * 0.5 : pawH * 0.5), Math.max(0.6, pawW * 0.16), 0, TAU);
        ctx.fill();
      }
    };
    const pawX = rx * 0.92 + pawW * 0.7;
    drawPaw(-pawX, ry * 0.55, step2);
    drawPaw(pawX, ry * 0.55, step);
    drawPaw(-pawX, -ry * 0.35, step);
    drawPaw(pawX, -ry * 0.35, step2);

    // body
    const grad = ctx.createLinearGradient(-rx, -ry, rx, ry);
    grad.addColorStop(0, fur);
    grad.addColorStop(1, 'rgba(12,10,8,0.55)');
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(0, -bob * 0.3, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, -bob * 0.3, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(10,8,6,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, -bob * 0.3, rx, ry, 0, 0, TAU);
    ctx.stroke();

    // species markings on the back
    if (sp === 'squirrel' || sp === 'beaver') {
      ctx.fillStyle = 'rgba(240,226,190,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, ry * 0.18, rx * 0.56, ry * 0.5, 0, 0, TAU);
      ctx.fill();
    }
    if (sp === 'dog' || sp === 'alpha') {
      ctx.fillStyle = 'rgba(45,30,20,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, -ry * 0.05, rx * 0.82, ry * 0.72, 0, 0, TAU);
      ctx.fill();
    }
    if (sp === 'cat' || sp === 'ratking') {
      ctx.strokeStyle = 'rgba(40,36,30,0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, -ry * 0.25 + i * ry * 0.28, rx * 0.78, 0.35, Math.PI - 0.35);
        ctx.stroke();
      }
    }
    if (sp === 'marten' || sp === 'martenmat') {
      ctx.fillStyle = 'rgba(236,214,176,0.5)';
      ctx.beginPath();
      ctx.ellipse(0, ry * 0.15, rx * 0.34, ry * 0.5, 0, 0, TAU);
      ctx.fill();
    }

    // head
    ctx.save();
    ctx.translate(0, hy - bob * 0.4);
    ctx.rotate(headAng);
    const ears = shape.ears;

    // ears behind the head
    ctx.fillStyle = fur;
    if (ears === 'point') {
      ctx.beginPath();
      ctx.moveTo(-hr * 0.68, -hr * 0.42);
      ctx.lineTo(-hr * 0.95, -hr * 1.25);
      ctx.lineTo(-hr * 0.18, -hr * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hr * 0.22, -hr * 0.86);
      ctx.lineTo(hr * 0.95, -hr * 1.25);
      ctx.lineTo(hr * 0.68, -hr * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(240,150,160,' + (0.15 + 0.85 * face) * 0.5 + ')';
      ctx.beginPath();
      ctx.moveTo(-hr * 0.62, -hr * 0.52);
      ctx.lineTo(-hr * 0.78, -hr * 1.0);
      ctx.lineTo(-hr * 0.3, -hr * 0.76);
      ctx.closePath();
      ctx.fill();
    } else if (ears === 'tuft') {
      ctx.beginPath();
      ctx.moveTo(-hr * 0.65, -hr * 0.35);
      ctx.lineTo(-hr * 1.05, -hr * 1.25);
      ctx.lineTo(-hr * 0.12, -hr * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hr * 0.18, -hr * 0.8);
      ctx.lineTo(hr * 1.0, -hr * 1.2);
      ctx.lineTo(hr * 0.65, -hr * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(240,150,160,' + (0.15 + 0.85 * face) * 0.45 + ')';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.5, -hr * 0.55, hr * 0.2, hr * 0.25, -0.2, 0, TAU);
      ctx.fill();
    } else if (ears === 'floppy') {
      // long dog ears hanging down beside the head
      ctx.fillStyle = fur;
      ctx.beginPath();
      ctx.moveTo(-hr * 0.58, -hr * 0.55);
      ctx.bezierCurveTo(-hr * 1.5, -hr * 0.35, -hr * 1.35, hr * 0.55, -hr * 0.82, hr * 0.5);
      ctx.bezierCurveTo(-hr * 0.62, hr * 0.28, -hr * 0.5, -hr * 0.1, -hr * 0.58, -hr * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(hr * 0.58, -hr * 0.55);
      ctx.bezierCurveTo(hr * 1.5, -hr * 0.35, hr * 1.35, hr * 0.55, hr * 0.82, hr * 0.5);
      ctx.bezierCurveTo(hr * 0.62, hr * 0.28, hr * 0.5, -hr * 0.1, hr * 0.58, -hr * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(240,150,160,' + (0.15 + 0.85 * face) * 0.32 + ')';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.98, hr * 0.15, hr * 0.16, hr * 0.34, 0.22, 0, TAU);
      ctx.ellipse(hr * 0.98, hr * 0.15, hr * 0.16, hr * 0.34, -0.22, 0, TAU);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(-hr * 0.72, -hr * 0.5, hr * 0.45, 0, TAU);
      ctx.arc(hr * 0.72, -hr * 0.5, hr * 0.45, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(240,150,160,' + (0.15 + 0.85 * face) * 0.45 + ')';
      ctx.beginPath();
      ctx.arc(-hr * 0.72, -hr * 0.5, hr * 0.24, 0, TAU);
      ctx.arc(hr * 0.72, -hr * 0.5, hr * 0.24, 0, TAU);
      ctx.fill();
    }

    // head base
    ctx.fillStyle = fur;
    if (sp === 'dog' || sp === 'alpha') {
      ctx.beginPath();
      ctx.ellipse(0, 0, hr * 0.92, hr * 0.82, 0, 0, TAU);
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, hr, hr * 0.96, 0, 0, TAU);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,8,6,0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // back-of-head fur when the animal looks away from the camera
    if (face < 0.85) {
      ctx.save();
      ctx.globalAlpha = (1 - face) * 0.5;
      ctx.strokeStyle = 'rgba(24,20,16,0.7)';
      ctx.lineWidth = 1.3;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * hr * 0.24, -hr * 0.72);
        ctx.quadraticCurveTo(i * hr * 0.34, -hr * 0.1, i * hr * 0.2, hr * 0.38);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (faceAlpha > 0.03) {
      ctx.save();
      ctx.globalAlpha = faceAlpha;

    // dog / alpha black mask + long muzzle
    if (sp === 'dog' || sp === 'alpha') {
      ctx.fillStyle = 'rgba(35,24,18,0.72)';
      ctx.beginPath();
      ctx.ellipse(0, -hr * 0.12, hr * 0.82, hr * 0.62, 0, 0, TAU);
      ctx.fill();
      // long canine snout sticking out past the head
      ctx.fillStyle = '#e5c9a8';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.92, hr * 0.46, hr * 0.68, 0, 0, TAU);
      ctx.fill();
      // bridge of the snout
      ctx.fillStyle = 'rgba(160,120,80,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.4, hr * 0.2, hr * 0.45, 0, 0, TAU);
      ctx.fill();
      // big wet nose at the tip
      ctx.fillStyle = '#1e1611';
      ctx.beginPath();
      ctx.ellipse(0, hr * 1.48, hr * 0.24, hr * 0.17, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.06, hr * 1.44, hr * 0.07, hr * 0.04, -0.3, 0, TAU);
      ctx.fill();
      // mouth
      ctx.strokeStyle = 'rgba(30,20,15,0.75)';
      ctx.lineWidth = Math.max(1, hr * 0.04);
      ctx.beginPath();
      ctx.arc(0, hr * 1.28, hr * 0.26, 0.2, Math.PI - 0.2);
      ctx.stroke();
      if (boss) {
        // alpha's tongue and a scarred grin
        ctx.fillStyle = '#d96570';
        ctx.beginPath();
        ctx.ellipse(0, hr * 1.62, hr * 0.16, hr * 0.26, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,90,80,0.45)';
        ctx.beginPath();
        ctx.moveTo(-hr * 0.62, -hr * 0.5);
        ctx.lineTo(-hr * 0.35, -hr * 0.15);
        ctx.stroke();
      }
    }

    if (sp === 'beaver') {
      ctx.fillStyle = '#e7dcc2';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.44, hr * 0.48, hr * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f7f0cf';
      ctx.fillRect(-hr * 0.22, hr * 0.48, hr * 0.17, hr * 0.38);
      ctx.fillRect(hr * 0.05, hr * 0.48, hr * 0.17, hr * 0.38);
      ctx.fillStyle = '#7a4a3a';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.44, hr * 0.11, hr * 0.08, 0, 0, TAU);
      ctx.fill();
    } else if (sp === 'mouse' || sp === 'rat' || sp === 'squirrel' || sp === 'marten' || sp === 'martenmat' || sp === 'ratking') {
      ctx.fillStyle = '#e7dcc2';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.4, hr * 0.4, hr * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#d98a92';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.68, hr * 0.12, hr * 0.08, 0, 0, TAU);
      ctx.fill();
    } else {
      // cat
      ctx.fillStyle = '#f0ead2';
      ctx.beginPath();
      ctx.ellipse(0, hr * 0.36, hr * 0.46, hr * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#d98a92';
      ctx.beginPath();
      ctx.moveTo(0, hr * 0.42);
      ctx.lineTo(hr * 0.12, hr * 0.54);
      ctx.lineTo(-hr * 0.12, hr * 0.54);
      ctx.closePath();
      ctx.fill();
    }

    // eyes
    const eyeColor = shape.eyes;
    ctx.fillStyle = eyeColor;
    ctx.shadowColor = eyeColor;
    ctx.shadowBlur = boss ? 10 : 6;
    const eyeY = (sp === 'dog' || sp === 'alpha') ? -hr * 0.18 : -hr * 0.02;
    ctx.beginPath();
    ctx.ellipse(-hr * 0.34, eyeY, Math.max(1.6, hr * 0.16), Math.max(2, hr * 0.2), 0.1, 0, TAU);
    ctx.ellipse(hr * 0.34, eyeY, Math.max(1.6, hr * 0.16), Math.max(2, hr * 0.2), -0.1, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    // slit pupils
    if (sp === 'cat') {
      ctx.fillStyle = 'rgba(10,20,10,0.9)';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.34, eyeY, Math.max(0.5, hr * 0.04), Math.max(1.2, hr * 0.12), 0.1, 0, TAU);
      ctx.ellipse(hr * 0.34, eyeY, Math.max(0.5, hr * 0.04), Math.max(1.2, hr * 0.12), -0.1, 0, TAU);
      ctx.fill();
    }

    // forehead stripes for cats
    if (sp === 'cat') {
      ctx.strokeStyle = 'rgba(40,36,30,0.55)';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * hr * 0.25, -hr * 0.45);
        ctx.lineTo(i * hr * 0.3, -hr * 0.7);
        ctx.stroke();
      }
    }

    // whiskers
    if (sp === 'cat' || sp === 'mouse' || sp === 'rat' || sp === 'marten' || sp === 'martenmat') {
      ctx.strokeStyle = 'rgba(240,234,210,0.55)';
      ctx.lineWidth = 0.8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * hr * 0.3, hr * 0.35);
        ctx.lineTo(s * hr * 1.1, hr * 0.22);
        ctx.moveTo(s * hr * 0.3, hr * 0.42);
        ctx.lineTo(s * hr * 1.1, hr * 0.5);
        ctx.stroke();
      }
    }

      ctx.restore();
    }

    ctx.restore();

    // elite / boss aura details
    if (boss) {
      ctx.strokeStyle = 'rgba(255,61,90,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.2, ry * 1.15, 0, 0, TAU);
      ctx.stroke();
    }
  }

  drawSlashes(ctx, g) {
    for (const s of g.slashes) {
      const a = 1 - s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.ang);
      ctx.globalAlpha = (1 - a) * 0.9;
      const grd = ctx.createLinearGradient(0, 0, s.range, 0);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.5, s.color);
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = grd;
      ctx.lineWidth = 6 + (1 - a) * 5;
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.65, -0.7 + a * 0.5, 0.7 + a * 0.5);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, s.range * 0.65, -0.55 + a * 0.5, 0.55 + a * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawProjectiles(ctx, g) {
    for (const s of g.eshots) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(0, 0, s.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff6e0';
      ctx.beginPath();
      ctx.arc(0, 0, s.r * 0.4, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  drawParticles(ctx, g) {
    for (const p of g.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'square') {
        const s = p.size * (0.5 + a);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      } else if (p.kind === 'spark') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-p.size, -1, p.size * 2, 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawRings(ctx, g) {
    for (const r of g.rings) {
      const a = clamp(r.life / r.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * a;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.62, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = a * 0.25;
      ctx.lineWidth = r.width * 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawTexts(ctx, g) {
    for (const t of g.texts) {
      const a = clamp(t.life / t.maxLife, 0, 1);
      const pop = 1 + (1 - a) * 0.35;
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.rot);
      ctx.scale(pop, pop);
      ctx.globalAlpha = a;
      ctx.font = `${t.weight} ${t.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (t.glitch) {
        ctx.globalAlpha = a * 0.6;
        ctx.fillStyle = '#ff2d6f';
        ctx.fillText(t.text, -2 - Math.sin(t.wobble + this.time * 30) * 2, 1);
        ctx.fillStyle = '#2de8ff';
        ctx.fillText(t.text, 2 + Math.sin(t.wobble + this.time * 27) * 2, -1);
        ctx.globalAlpha = a;
      }
      ctx.lineWidth = Math.max(3, t.size * 0.12);
      ctx.strokeStyle = 'rgba(4,8,6,0.9)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.shadowColor = t.color;
      ctx.shadowBlur = t.glitch ? 18 : 8;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }

  drawFog(ctx, g, p) {
    if (!g.fogEnabled) return;
    const fs = this.fogScale || 0.5;
    const sight = (p.flashlight && p.battery > 0 ? 520 : 400) * (1 + 0.25 * (p.mutations.whiskers || 0));
    const maskPoint = (x, y) => ({
      x: (x - this.cam.x + 600) * 0.5,
      y: (y - this.cam.y + 400) * 0.5,
    });

    // exploration stamp
    const ec = this.ec;
    ec.save();
    ec.setTransform(fs, 0, 0, fs, 0, 0);
    ec.globalCompositeOperation = 'lighter';
    const grdE = ec.createRadialGradient(p.x, p.y, sight * 0.2, p.x, p.y, sight);
    grdE.addColorStop(0, 'rgba(255,255,255,0.5)');
    grdE.addColorStop(1, 'rgba(255,255,255,0)');
    ec.fillStyle = grdE;
    ec.beginPath();
    ec.arc(p.x, p.y, sight, 0, TAU);
    ec.fill();
    for (const l of g.lights) {
      const lg = ec.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r * 0.8);
      lg.addColorStop(0, 'rgba(255,255,255,0.18)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ec.fillStyle = lg;
      ec.beginPath();
      ec.arc(l.x, l.y, l.r * 0.8, 0, TAU);
      ec.fill();
    }
    for (const s of g.safeZones) {
      const sg = ec.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 1.4);
      sg.addColorStop(0, 'rgba(255,255,255,0.22)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ec.fillStyle = sg;
      ec.beginPath();
      ec.arc(s.x, s.y, s.r * 1.4, 0, TAU);
      ec.fill();
    }
    ec.restore();

    const vc = this.vc;
    vc.setTransform(1, 0, 0, 1, 0, 0);
    vc.globalCompositeOperation = 'source-over';
    vc.globalAlpha = 1;
    vc.clearRect(0, 0, 600, 400);
    vc.fillStyle = 'rgba(2,7,6,0.78)';
    vc.fillRect(0, 0, 600, 400);
    vc.globalCompositeOperation = 'destination-out';

    // explored areas: dim reveal
    vc.save();
    vc.globalAlpha = 0.72;
    vc.setTransform(
      (0.5 / fs), 0, 0, (0.5 / fs),
      (600 - this.cam.x) * 0.5,
      (400 - this.cam.y) * 0.5
    );
    vc.drawImage(this.explored, 0, 0);
    vc.restore();

    // current sight
    const sp = maskPoint(p.x, p.y);
    const sr = sight * 0.5;
    const vis = vc.createRadialGradient(sp.x, sp.y, sr * 0.25, sp.x, sp.y, sr);
    vis.addColorStop(0, 'rgba(255,255,255,1)');
    vis.addColorStop(0.7, 'rgba(255,255,255,0.95)');
    vis.addColorStop(1, 'rgba(255,255,255,0)');
    vc.fillStyle = vis;
    vc.beginPath();
    vc.arc(sp.x, sp.y, sr, 0, TAU);
    vc.fill();

    // flashlight cone
    if (p.flashlight && p.battery > 0) {
      const cone = 0.44;
      const far = sight * 1.55 * 0.5;
      const coneGrad = vc.createRadialGradient(sp.x, sp.y, sr * 0.2, sp.x, sp.y, far);
      coneGrad.addColorStop(0, 'rgba(255,255,255,0.9)');
      coneGrad.addColorStop(1, 'rgba(255,255,255,0)');
      vc.save();
      vc.beginPath();
      vc.moveTo(sp.x, sp.y);
      vc.arc(sp.x, sp.y, far, p.aim - cone, p.aim + cone);
      vc.closePath();
      vc.fillStyle = coneGrad;
      vc.fill();
      vc.restore();
    }

    // lights and safe pockets
    for (const l of g.lights) {
      if (l.x < this.cam.x - 900 || l.x > this.cam.x + 900 || l.y < this.cam.y - 700 || l.y > this.cam.y + 700) continue;
      const lp = maskPoint(l.x, l.y);
      const lr = l.r * 0.5;
      const lg = vc.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, lr);
      lg.addColorStop(0, 'rgba(255,255,255,0.5)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      vc.fillStyle = lg;
      vc.beginPath();
      vc.arc(lp.x, lp.y, lr, 0, TAU);
      vc.fill();
    }
    for (const s of g.safeZones) {
      if (s.x < this.cam.x - 900 || s.x > this.cam.x + 900 || s.y < this.cam.y - 700 || s.y > this.cam.y + 700) continue;
      const zp = maskPoint(s.x, s.y);
      const zr = s.r * 1.4 * 0.5;
      const zg = vc.createRadialGradient(zp.x, zp.y, 0, zp.x, zp.y, zr);
      zg.addColorStop(0, 'rgba(255,255,255,0.55)');
      zg.addColorStop(1, 'rgba(255,255,255,0)');
      vc.fillStyle = zg;
      vc.beginPath();
      vc.arc(zp.x, zp.y, zr, 0, TAU);
      vc.fill();
    }
    vc.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(this.vis, 0, 0, 1200, 800);
    ctx.restore();
  }

  drawAfterFog(ctx, g, p) {
    const view = (x, y) => this.worldToScreen(x, y);
    const onScreen = (s) => s.x > -80 && s.x < 1280 && s.y > -80 && s.y < 880;
    const sight = (p.flashlight && p.battery > 0 ? 520 : 400) * (1 + 0.25 * (p.mutations.whiskers || 0));

    // glowing eyes in the dark
    for (const e of g.enemies) {
      if (e.dead || e.hidden) continue;
      const d = dist(e.x, e.y, p.x, p.y);
      if (d < sight) continue;
      if (d > sight * 1.9) continue;
      const sp = view(e.x, e.y);
      if (!onScreen(sp)) continue;
      const a = clamp(1 - (d - sight) / (sight * 0.9), 0, 0.8);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.shadowColor = e.boss ? '#ff3d5a' : '#ff5d48';
      ctx.shadowBlur = e.boss ? 18 : 8;
      ctx.fillStyle = e.boss ? '#ff3d5a' : '#ff5d48';
      const off = 5;
      const fx = Math.cos(e.facing);
      const fy = Math.sin(e.facing);
      ctx.beginPath();
      ctx.arc(sp.x + fx * 4 - fy * off, sp.y + fy * 4 + fx * off, e.boss ? 3 : 1.7, 0, TAU);
      ctx.arc(sp.x + fx * 4 + fy * off, sp.y + fy * 4 - fx * off, e.boss ? 3 : 1.7, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // safe pockets (the extraction pad has its own marker)
    for (const s of g.safeZones) {
      if (g.safeZones.length > 1 && dist(s.x, s.y, g.extract.x, g.extract.y) < 20) continue;
      const sp = view(s.x, s.y);
      if (!onScreen(sp)) continue;
      this.drawZoneMarker(ctx, sp.x, sp.y, s.r, '#7dff9c', 'БЕЗОПАСНО', false, this.time);
      if (g.inSafe) {
        ctx.strokeStyle = `rgba(125,255,156,${0.4 + Math.sin(this.time * 5) * 0.2})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, s.r, s.r * 0.62, 0, 0, TAU);
        ctx.stroke();
      }
    }

    // extraction pad
    const ep = view(g.extract.x, g.extract.y);
    if (onScreen(ep)) {
      this.drawZoneMarker(
        ctx, ep.x, ep.y, EXTRACT_R,
        g.extraction.open ? '#ffd24a' : '#5c6b5a',
        g.extraction.open ? 'ЭВАКУАЦИЯ' : '',
        true, this.time
      );
    }

    // mission markers are visible through the fog as faint gold signals
    if (g.mission && !g.mission.complete) {
      for (const m of g.mission.markers) {
        if (m.taken) continue;
        const sp = view(m.x, m.y);
        if (!onScreen(sp)) continue;
        const d = dist(m.x, m.y, p.x, p.y);
        const a = clamp(1.15 - d / 900, 0.18, 0.8);
        ctx.save();
        ctx.globalAlpha = a * (0.75 + Math.sin(this.time * 3 + m.id) * 0.2);
        ctx.fillStyle = '#ffd24a';
        ctx.shadowColor = '#ffd24a';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 42);
        ctx.lineTo(sp.x + 8, sp.y - 30);
        ctx.lineTo(sp.x, sp.y - 18);
        ctx.lineTo(sp.x - 8, sp.y - 30);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,241,190,0.8)';
        ctx.font = `700 9px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${g.mission.marker}`, sp.x, sp.y - 52);
        ctx.restore();
      }
    }

    // flashlight cone tint
    if (p.flashlight && p.battery > 0) {
      const pp = view(p.x, p.y);
      ctx.save();
      ctx.translate(pp.x, pp.y);
      ctx.rotate(p.aim);
      const grd = ctx.createRadialGradient(0, 0, 12, 0, 0, 420);
      grd.addColorStop(0, 'rgba(220,255,220,0.12)');
      grd.addColorStop(1, 'rgba(220,255,220,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 420, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // cache glimmers
    for (const c of g.caches) {
      if (c.dug) continue;
      const d = dist(c.x, c.y, p.x, p.y);
      if (d >= 340) continue;
      const sp = view(c.x, c.y);
      if (!onScreen(sp)) continue;
      ctx.save();
      ctx.globalAlpha = clamp(1 - d / 340, 0, 0.7) * (0.5 + Math.sin(this.time * 3 + c.id) * 0.3);
      ctx.fillStyle = '#d8ff55';
      ctx.shadowColor = '#d8ff55';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 6, 2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCompass(ctx, g, p) {
    let target = null;
    if (g.mission && !g.mission.complete) {
      let best = Infinity;
      for (const m of g.mission.markers) {
        if (m.taken) continue;
        const d = dist2(m.x, m.y, p.x, p.y);
        if (d < best) { best = d; target = { x: m.x, y: m.y, kind: 'marker' }; }
      }
    }
    if (!target && g.extraction.open) target = { x: g.extract.x, y: g.extract.y, kind: 'extract' };
    if (!target) return;
    const sp = this.worldToScreen(target.x, target.y);
    if (sp.x > 46 && sp.x < 1154 && sp.y > 46 && sp.y < 754) return;
    const a = Math.atan2(sp.y - 400, sp.x - 600);
    const cx = 600 + Math.cos(a) * 430;
    const cy = 400 + Math.sin(a) * 290;
    const d = Math.round(dist(target.x, target.y, p.x, p.y));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = target.kind === 'extract' ? '#ffd24a' : '#d8ff55';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#f1eedc';
    ctx.font = `700 11px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${target.kind === 'extract' ? 'ЭВАК' : 'ЦЕЛЬ'} · ${d} М`, cx, cy + 24);
    ctx.restore();
  }

  drawZoneMarker(ctx, x, y, r, color, label, isExtract, time) {
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash(isExtract ? [10, 6] : [7, 5]);
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.35 + Math.sin(time * 2) * 0.12;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.8, r * 0.5, 0, 0, TAU);
    ctx.stroke();
    if (label) {
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = color;
      ctx.font = `700 10px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, x, y - r * 0.78);
    }
    ctx.restore();
  }

  drawOverview(target, g) {
    if (this.levelArt) {
      this.levelArt.drawOverview(target, g);
      return;
    }
    const ctx = target.getContext('2d');
    const W = target.width;
    const H = target.height;
    const s = Math.min(W / g.world.w, H / g.world.h);
    const ox = (W - g.world.w * s) / 2;
    const oy = (H - g.world.h * s) / 2;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#050a08';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);

    ctx.fillStyle = '#101a16';
    ctx.fillRect(0, 0, g.world.w, g.world.h);
    for (const z of g.floorZones || []) {
      const grd = ctx.createRadialGradient(z.x, z.y, 0, z.x, z.y, Math.max(z.rx, z.ry));
      grd.addColorStop(0, z.color);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.rx, z.ry, z.rot || 0, 0, TAU);
      ctx.fill();
    }
    // perimeter
    ctx.strokeStyle = 'rgba(130,150,138,0.8)';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, g.world.w - 20, g.world.h - 20);
    // walls
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#93a79a';
    for (const w of g.walls || []) {
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
    }
    // obstacles
    for (const o of g.obstacles || []) {
      if (o.hidden) continue;
      const colors = {
        crate: '#7a5a34', barrel: '#6b5838', tree: '#2f5a35', hedge: '#284d2e',
        pillar: '#77705c', stone: '#6a6a5e', rock: '#5c5c54', ac: '#586460',
        vent: '#465450', dish: '#69746d', bench: '#5b4228', garage: '#59604f',
        birch: '#8f9078', car: '#6b3535', playground: '#6c5a3c', dumpster: '#3b4d42',
        brazier: '#9a5428', fountain: '#4e7d86', umbrella: '#7a2c30',
        altar: '#6c6655', palm: '#3a6640',
      };
      ctx.fillStyle = colors[o.type] || '#58685c';
      ctx.beginPath();
      ctx.arc(o.x, o.y, Math.max(18, o.r || 22), 0, TAU);
      ctx.fill();
    }
    // safe zones
    for (const z of g.safeZones || []) {
      ctx.strokeStyle = '#7dff9c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r, 0, TAU);
      ctx.stroke();
    }
    // extraction
    ctx.strokeStyle = '#ffd24a';
    ctx.lineWidth = 5;
    ctx.setLineDash([24, 14]);
    ctx.beginPath();
    ctx.arc(g.extract.x, g.extract.y, 96, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    // mission markers
    if (g.mission) {
      for (const m of g.mission.markers) {
        if (m.taken) continue;
        ctx.fillStyle = '#ffd24a';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - 42);
        ctx.lineTo(m.x + 30, m.y);
        ctx.lineTo(m.x, m.y + 42);
        ctx.lineTo(m.x - 30, m.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    // enemies
    for (const e of g.enemies || []) {
      if (e.dead) continue;
      ctx.fillStyle = e.boss ? '#ff3d5a' : e.elite ? '#ffd24a' : '#ff5d48';
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.boss ? 28 : 10, 0, TAU);
      ctx.fill();
    }
    // player
    if (g.player) {
      ctx.save();
      ctx.translate(g.player.x, g.player.y);
      ctx.rotate(g.player.aim + Math.PI / 2);
      ctx.fillStyle = '#d8ff55';
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.lineTo(28, 34);
      ctx.lineTo(0, 20);
      ctx.lineTo(-28, 34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // current camera window
      const cam = this.cam;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 12]);
      ctx.strokeRect(cam.x - 600, cam.y - 400, 1200, 800);
      ctx.setLineDash([]);
    }
    ctx.restore();

    // legend / labels
    ctx.fillStyle = 'rgba(5,10,8,0.82)';
    ctx.fillRect(18, 18, 330, 104);
    ctx.fillStyle = '#d8ff55';
    ctx.font = "700 20px 'IBM Plex Mono', monospace";
    ctx.fillText('ПОЛНАЯ КАРТА', 32, 48);
    ctx.fillStyle = '#d8ff55';
    ctx.font = "500 12px 'IBM Plex Mono', monospace";
    ctx.fillText(`МИССИЯ: ${g.mission ? g.mission.name : '—'}`, 32, 72);
    ctx.fillText(`РАЗМЕР: ${g.world.w} × ${g.world.h}`, 32, 90);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(18, 18, 330, 104);
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd24a';
    ctx.font = "500 11px 'IBM Plex Mono', monospace";
    ctx.fillText('★ метки', 18, 150);
    ctx.fillStyle = '#7dff9c';
    ctx.fillText('● безопасно', 110, 150);
    ctx.fillStyle = '#ffd24a';
    ctx.fillText('◌ эвакуация', 230, 150);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText('пунктир — текущий экран камеры', 18, 170);
  }

  drawReticle(ctx, g, p) {
    if (g.phase === 'menu') return;
    const sp = this.worldToScreen(g.input.aim.x, g.input.aim.y);
    const ax = sp.x;
    const ay = sp.y;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = g.isFeral ? '#ff5d48' : '#d8ff55';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 7 + Math.sin(this.time * 6) * 1.2, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(-4, 0);
    ctx.moveTo(12, 0);
    ctx.lineTo(4, 0);
    ctx.moveTo(0, -12);
    ctx.lineTo(0, -4);
    ctx.moveTo(0, 12);
    ctx.lineTo(0, 4);
    ctx.stroke();
    ctx.restore();
  }
}
