// CAT CORE — character lab.
// Standalone preview for the main cat: old vector vs new 8-direction vector
// vs curated frames from the generated sheets. No gameplay changes.

import { Renderer } from './render.js';
import { clamp, lerp, TAU } from './utils.js';

const canvas = document.getElementById('preview');
const ctx = canvas.getContext('2d');
const readout = document.getElementById('readout');
const modeTabs = document.getElementById('modeTabs');
const stateGrid = document.getElementById('stateGrid');
const frameStrip = document.getElementById('frameStrip');
const snapBox = document.getElementById('snap');
const autoBox = document.getElementById('auto');
const speedRange = document.getElementById('speed');

const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
const DIR_ANG = DIRS.map((_, i) => i * Math.PI / 4);

const S = {
  mode: 'new',
  x: 600,
  y: 430,
  aim: 0,
  aimRaw: 0,
  dir: 0,
  snap: true,
  auto: false,
  speed: 1,
  time: 0,
  walkT: 0,
  moving: false,
  running: false,
  demoMove: 'idle',
  action: 'idle',
  actionT: 0,
  actionDur: 0,
  attackSide: 0,
  combo: 0,
  comboT: 0,
  hitT: 0,
  keys: new Set(),
  pointer: { x: 900, y: 430, active: false },
};

// ---------------------------------------------------------------------------
// old renderer (exact current in-game cat)
// ---------------------------------------------------------------------------
const stubGame = {
  on() {},
  world: { w: 1200, h: 800 },
  map: { id: 'warehouse', file: 'art/warehouse.png' },
  phase: 'play',
  player: null,
  large: false,
  runId: 0,
  mapIntroDone: false,
  fogEnabled: false,
};
const oldRenderer = new Renderer(document.createElement('canvas'), stubGame);

// ---------------------------------------------------------------------------
// curated sprite frames
// ---------------------------------------------------------------------------
const SPRITE_SETS = {
  N: {
    idle: ['s1_r2c1', 's1_r2c3', 's1_r2c4', 's1_r2c5'],
    walk: ['s2_r1c2', 's2_r1c3', 's2_r2c2', 's2_r2c3'],
    run: ['s2_r1c3', 's2_r2c3', 's2_r1c2', 's2_r2c2'],
    attack1: ['s1_r2c7'],
    attack2: ['s1_r2c9'],
    attack3: ['s1_r2c7', 's1_r2c9'],
    heavy: ['s1_r1c10'],
    howl: ['s1_r1c9'],
    hit: ['s1_r2c1'],
  },
  S: {
    idle: ['s1_r3c3', 's1_r3c4', 's1_r3c5', 's1_r3c6'],
    walk: ['s2_r4c6', 's2_r5c6', 's2_r6c6', 's2_r7c6'],
    run: ['s2_r4c6', 's2_r6c6', 's2_r5c6', 's2_r7c6'],
    attack1: ['s1_r3c9'],
    attack2: ['s1_r3c10'],
    attack3: ['s1_r5c10'],
    heavy: ['s1_r4c8'],
    howl: ['s1_r3c3'],
    hit: ['s1_r5c9'],
  },
  W: {
    idle: ['n_r1c1', 'n_r1c2', 'n_r1c3'],
    walk: ['n_r2c1', 'n_r2c2', 'n_r2c3'],
    run: ['n_r6c1', 'n_r6c2', 'n_r6c3'],
    attack1: ['n_r4c1'],
    attack2: ['n_r4c2'],
    attack3: ['n_r4c3'],
    heavy: ['n_r5c3'],
    howl: ['s1_r1c9'],
    hit: ['s1_r4c1'],
  },
  E: {
    idle: ['n_r1c4', 'n_r1c5', 'n_r1c6'],
    walk: ['n_r2c4', 'n_r2c5', 'n_r2c6'],
    run: ['n_r6c4', 'n_r6c5', 'n_r6c6'],
    attack1: ['n_r4c5'],
    attack2: ['n_r4c6'],
    attack3: ['n_r4c10'],
    heavy: ['n_r5c6'],
    howl: ['n_r7c10'],
    hit: ['n_r7c10'],
  },
  SW: {
    idle: ['s1_r6c1', 's1_r6c5'],
    walk: ['s1_r6c1', 's1_r6c5', 's1_r6c7', 's1_r6c8'],
    run: ['s1_r6c1', 's1_r6c7', 's1_r6c5', 's1_r6c8'],
    attack1: ['s1_r6c10'],
    attack2: ['s1_r7c10'],
    attack3: ['s1_r6c10', 's1_r7c10'],
    heavy: ['s1_r6c10'],
    howl: ['s1_r1c9'],
    hit: ['s2_r5c9'],
  },
  SE: {
    idle: ['s1_r6c1', 's1_r6c5'],
    walk: ['s1_r6c1', 's1_r6c5', 's1_r6c7', 's1_r6c8'],
    run: ['s1_r6c1', 's1_r6c7', 's1_r6c5', 's1_r6c8'],
    attack1: ['s1_r6c10'],
    attack2: ['s1_r7c10'],
    attack3: ['s1_r6c10', 's1_r7c10'],
    heavy: ['s1_r6c10'],
    howl: ['s1_r1c9'],
    hit: ['s2_r5c9'],
  },
  NW: {
    idle: ['s1_r2c1', 's1_r2c3', 's1_r2c4', 's1_r2c5'],
    walk: ['s2_r1c2', 's2_r1c3', 's2_r2c2', 's2_r2c3'],
    run: ['s2_r1c3', 's2_r2c3', 's2_r1c2', 's2_r2c2'],
    attack1: ['s1_r2c7'],
    attack2: ['s1_r2c9'],
    attack3: ['s1_r2c7', 's1_r2c9'],
    heavy: ['s1_r1c10'],
    howl: ['s1_r1c9'],
    hit: ['s1_r2c1'],
  },
  NE: {
    idle: ['s1_r2c1', 's1_r2c3', 's1_r2c4', 's1_r2c5'],
    walk: ['s2_r1c2', 's2_r1c3', 's2_r2c2', 's2_r2c3'],
    run: ['s2_r1c3', 's2_r2c3', 's2_r1c2', 's2_r2c2'],
    attack1: ['s1_r2c7'],
    attack2: ['s1_r2c9'],
    attack3: ['s1_r2c7', 's1_r2c9'],
    heavy: ['s1_r1c10'],
    howl: ['s1_r1c9'],
    hit: ['s1_r2c1'],
  },
};

const SPRITE_META = {
  E: { flip: false, rot: 0 },
  SE: { flip: true, rot: 0.28 },
  S: { flip: false, rot: 0 },
  SW: { flip: false, rot: 0 },
  W: { flip: false, rot: 0 },
  NW: { flip: false, rot: -0.3 },
  N: { flip: false, rot: 0 },
  NE: { flip: false, rot: 0.3 },
};

const spriteImages = {};
function spriteSrc(name) {
  return (name.startsWith('n_') ? 'charframes_new/' : 'charframes/') + name + '.png';
}
function preloadSprites() {
  const names = new Set();
  for (const set of Object.values(SPRITE_SETS)) {
    for (const arr of Object.values(set)) for (const n of arr) names.add(n);
  }
  for (const name of names) {
    const img = new Image();
    img.src = spriteSrc(name);
    spriteImages[name] = img;
  }
}
preloadSprites();

// ---------------------------------------------------------------------------
// sprite atlases: catframes_v3, catframes_v4, ... — 8 directions x
// (walk + attack) frames, 512x512, bottom-center pivot at y=501
// ---------------------------------------------------------------------------
function makeAtlas(base, opts = {}) {
  const A = {
    base,
    atlas: null,
    images: {},
    ready: false,
    rotateNS: opts.rotateNS !== false,
  };
  fetch(base + '/atlas.json')
    .then((r) => r.json())
    .then((atlas) => {
      A.atlas = atlas;
      A.ready = true;
      const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
      for (const dir of dirs) {
        const anims = atlas.animations[dir];
        if (!anims) continue;
        for (const anim of ['walk', 'attack']) {
          const data = anims[anim];
          if (!data) continue;
          for (let i = 0; i < data.frames; i++) atlasImage(A, dir, anim, i);
        }
      }
    })
    .catch(() => {});
  return A;
}

const V3 = makeAtlas('catframes_v3');
const V4 = makeAtlas('catframes_v4');
const V5 = makeAtlas('catframes_v5');

function atlasPath(A, dir, anim, idx) {
  return `${A.base}/frames/${anim}_${dir}/${String(idx).padStart(2, '0')}.png`;
}

function atlasImage(A, dir, anim, idx) {
  const key = `${anim}_${dir}_${idx}`;
  let img = A.images[key];
  if (!img) {
    img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let top = c.height, bottom = 0;
        for (let y = 0; y < c.height; y++) {
          for (let xx = 0; xx < c.width; xx++) {
            if (d[(y * c.width + xx) * 4 + 3] > 18) {
              if (y < top) top = y;
              if (y > bottom) bottom = y;
              break;
            }
          }
        }
        img._catH = Math.max(1, bottom - top + 1);
      } catch {
        img._catH = 320;
      }
    };
    img.src = atlasPath(A, dir, anim, idx);
    A.images[key] = img;
  }
  return img;
}

// ---------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const c = e.code;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) {
    S.keys.add(c);
    e.preventDefault();
    return;
  }
  if (c === 'KeyJ') light();
  else if (c === 'KeyK') heavy();
  else if (c === 'KeyL') dash();
  else if (c === 'KeyH') howl();
  else if (c === 'Space') hit();
  else if (c === 'KeyG') initBoxes();
  else if (c === 'Tab') {
    e.preventDefault();
    const order = ['old', 'new', 'sprite2', 'sprite3', 'sprite4', 'sprite5'];
    setMode(order[(order.indexOf(S.mode) + 1) % order.length]);
  } else if (/^Digit[1-8]$/.test(c)) {
    const i = Number(c.slice(-1)) - 1;
    S.aimRaw = DIR_ANG[i];
    S.aim = DIR_ANG[i];
  }
});
window.addEventListener('keyup', (e) => S.keys.delete(e.code));

canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  S.pointer.x = (e.clientX - r.left) / r.width * 1200;
  S.pointer.y = (e.clientY - r.top) / r.height * 800;
  S.pointer.active = true;
});
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture?.(e.pointerId);
  const r = canvas.getBoundingClientRect();
  S.pointer.x = (e.clientX - r.left) / r.width * 1200;
  S.pointer.y = (e.clientY - r.top) / r.height * 800;
  S.pointer.active = true;
  const hit = BOXES.find((b) => Math.hypot(b.x - S.pointer.x, b.y - S.pointer.y) < b.size * 1.5);
  if (hit) {
    const a = Math.atan2(hit.y - S.y, hit.x - S.x);
    hit.vx += Math.cos(a) * 420;
    hit.vy += Math.sin(a) * 420;
    hit.vr += (Math.random() - 0.5) * 8;
    hit.lift = 1;
    return;
  }
  light();
});

// ---------------------------------------------------------------------------
// actions
// ---------------------------------------------------------------------------
function startAction(name, dur, side = 0) {
  S.action = name;
  S.actionT = 0;
  S.actionDur = dur;
  S.attackSide = side;
}

function light() {
  if (S.action.startsWith('light') && S.actionT < S.actionDur * 0.62) return;
  S.combo = S.comboT > 0 ? (S.combo % 3) + 1 : 1;
  S.comboT = 0.72;
  const side = S.combo === 1 ? -1 : S.combo === 2 ? 1 : 0;
  startAction('light' + S.combo, S.combo === 3 ? 0.48 : 0.3, side);
  kickBoxes(S.combo === 3 ? 640 : 420);
}

function heavy() { startAction('heavy', 0.62, 0); kickBoxes(760); }
function dash() { startAction('dash', 0.38, 0); kickBoxes(240); }
function howl() { startAction('howl', 0.9, 0); }
function hit() { startAction('hit', 0.36, 0); }

// ---------------------------------------------------------------------------
// update
// ---------------------------------------------------------------------------
function update(dt) {
  const d = Math.min(0.033, dt) * S.speed;
  S.time += d;

  // aim
  let raw = S.aimRaw;
  if (S.pointer.active) raw = Math.atan2(S.pointer.y - S.y, S.pointer.x - S.x);
  S.aimRaw = raw;
  const target = S.snap ? Math.round(raw / (Math.PI / 4)) * (Math.PI / 4) : raw;
  S.aim = lerpAngle(S.aim, target, 1 - Math.pow(0.0005, d));
  S.dir = ((Math.round(S.aim / (Math.PI / 4)) % 8) + 8) % 8;

  // movement
  let mx = 0;
  let my = 0;
  if (S.keys.has('KeyA') || S.keys.has('ArrowLeft')) mx -= 1;
  if (S.keys.has('KeyD') || S.keys.has('ArrowRight')) mx += 1;
  if (S.keys.has('KeyW') || S.keys.has('ArrowUp')) my -= 1;
  if (S.keys.has('KeyS') || S.keys.has('ArrowDown')) my += 1;
  S.running = S.keys.has('ShiftLeft') || S.keys.has('ShiftRight');
  S.moving = mx !== 0 || my !== 0;
  if (S.moving) {
    const m = Math.hypot(mx, my) || 1;
    const speed = (S.running ? 290 : 175) * S.speed;
    S.catVX = (mx / m) * speed;
    S.catVY = (my / m) * speed;
    S.x = clamp(S.x + (mx / m) * speed * d, 90, 1110);
    S.y = clamp(S.y + (my / m) * speed * d, 120, 700);
    S.walkT += d * (S.running ? 14 : 8.5);
  } else {
    S.catVX = 0;
    S.catVY = 0;
    S.walkT += d * (S.demoMove === 'run' ? 14 : S.demoMove === 'walk' ? 8.5 : 2.2);
  }

  updateBoxes(d);

  // action
  if (S.action !== 'idle') {
    S.actionT += d;
    if (S.actionT >= S.actionDur) {
      S.action = 'idle';
      S.actionT = 0;
      S.actionDur = 0;
      S.attackSide = 0;
    }
  }
  if (S.comboT > 0) {
    S.comboT -= d;
    if (S.comboT <= 0) S.combo = 0;
  }

  // auto combo
  if (S.auto) {
    S.autoT = (S.autoT || 0) + d;
    if (S.autoT > 1.05) {
      S.autoT = 0;
      light();
    }
  } else S.autoT = 0;

  updateReadout();
}

function lerpAngle(a, b, k) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * k;
}

// ---------------------------------------------------------------------------
// drawing
// ---------------------------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = 1200 * dpr;
  canvas.height = 800 * dpr;
  canvas.style.width = 'min(100vw, 150vh)';
  canvas.style.height = 'auto';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function drawArena(t) {
  ctx.clearRect(0, 0, 1200, 800);
  const g = ctx.createLinearGradient(0, 0, 0, 800);
  g.addColorStop(0, '#0a1410');
  g.addColorStop(0.55, '#07100c');
  g.addColorStop(1, '#030706');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1200, 800);

  // concrete grid
  ctx.save();
  ctx.strokeStyle = 'rgba(150,175,155,0.055)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 1200; x += 80) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 800); ctx.stroke();
  }
  for (let y = 0; y <= 800; y += 80) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1200, y); ctx.stroke();
  }
  // large stains
  for (let i = 0; i < 18; i++) {
    const x = (i * 197) % 1200;
    const y = (i * 311) % 800;
    const r = 30 + (i * 37) % 90;
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(0,0,0,0.16)');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();

  // spotlight
  const lx = S.x;
  const ly = S.y;
  const lg = ctx.createRadialGradient(lx, ly, 20, lx, ly, 380);
  lg.addColorStop(0, 'rgba(216,255,120,0.10)');
  lg.addColorStop(0.5, 'rgba(160,210,130,0.035)');
  lg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(lx - 420, ly - 420, 840, 840);

  // vignette
  const vg = ctx.createRadialGradient(600, 400, 240, 600, 400, 760);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, 1200, 800);

  // a few context props
  drawCrate(140, 620, 58, 0.1);
  drawCrate(1080, 640, 46, -0.2);
  drawBarrel(1010, 180, 24);
  drawBarrel(180, 160, 22);
  drawYarn(330, 250, 22);
  drawBowl(870, 610, 30);
  drawSmallBox(980, 330, 34, 0.18);
  drawYarn(760, 160, 16);
}

function drawYarn(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(5, 7, r * 1.2, r * 0.55, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#b04a5a';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(240,170,180,0.35)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.35 + i * 0.15), i * 0.8, i * 0.8 + Math.PI * 1.2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(180,60,80,0.8)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(r * 0.7, r * 0.5);
  ctx.bezierCurveTo(r * 1.6, r * 0.8, r * 1.8, -r * 0.3, r * 2.4, r * 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawBowl(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(4, 7, r * 1.2, r * 0.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5a665c';
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.42, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c9b07a';
  ctx.beginPath(); ctx.ellipse(0, -2, r * 0.78, r * 0.3, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7a5a32';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc((i - 2) * r * 0.2, -2 + (i % 2) * 2, r * 0.1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawSmallBox(x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-r + 5, -r * 0.6 + 7, r * 2, r * 1.2);
  ctx.fillStyle = '#6b5234';
  ctx.fillRect(-r, -r * 0.6, r * 2, r * 1.2);
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath();
  ctx.moveTo(-r, -r * 0.6);
  ctx.lineTo(-r * 0.7, -r * 0.9);
  ctx.lineTo(r * 0.8, -r * 0.8);
  ctx.lineTo(r, -r * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.5)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-r, -r * 0.6, r * 2, r * 1.2);
  ctx.restore();
}

function drawCrate(x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(-r + 8, -r * 0.7 + 10, r * 2, r * 1.4);
  ctx.fillStyle = '#3d2d1d';
  ctx.fillRect(-r, -r * 0.7, r * 2, r * 1.4);
  ctx.fillStyle = '#5a452c';
  ctx.beginPath();
  ctx.moveTo(-r, -r * 0.7);
  ctx.lineTo(-r * 0.7, -r);
  ctx.lineTo(r * 0.9, -r * 0.9);
  ctx.lineTo(r, -r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(14,9,5,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-r, -r * 0.7, r * 2, r * 1.4);
  ctx.restore();
}

function drawBarrel(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(6, 8, r * 1.2, r * 0.7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3c3020';
  ctx.beginPath(); ctx.ellipse(0, -r * 0.5, r, r * 0.36, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4c3b26';
  ctx.fillRect(-r, -r * 0.5, r * 2, r * 0.9);
  ctx.fillStyle = '#635036';
  ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r, r * 0.36, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// physics boxes (preview only)
// ---------------------------------------------------------------------------
const BOXES = [];
const BOX_SPOTS = [
  [260, 250], [940, 220], [300, 610], [900, 620],
  [600, 200], [600, 660], [1060, 470], [150, 470],
];

function initBoxes() {
  BOXES.length = 0;
  for (let i = 0; i < BOX_SPOTS.length; i++) {
    const [x, y] = BOX_SPOTS[i];
    BOXES.push({
      x, y,
      vx: (Math.random() - 0.5) * 150,
      vy: (Math.random() - 0.5) * 150,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 3,
      size: 20 + Math.random() * 15,
      lift: 0,
      color: i % 3 === 0 ? '#7a5a34' : i % 3 === 1 ? '#6b4f2e' : '#83613c',
    });
  }
}
initBoxes();

function kickBoxes(power) {
  for (const b of BOXES) {
    const dx = b.x - S.x;
    const dy = b.y - S.y;
    const d = Math.hypot(dx, dy);
    if (d > 135 + b.size) continue;
    const a = Math.atan2(dy, dx);
    const diff = Math.atan2(Math.sin(a - S.aim), Math.cos(a - S.aim));
    if (Math.abs(diff) > 1.1) continue;
    b.vx += Math.cos(S.aim) * power + (Math.random() - 0.5) * 90;
    b.vy += Math.sin(S.aim) * power + (Math.random() - 0.5) * 90;
    b.vr += (Math.random() - 0.5) * 8;
    b.lift = 1;
  }
}

function updateBoxes(dt) {
  const minX = 40;
  const maxX = 1160;
  const minY = 70;
  const maxY = 730;
  for (const b of BOXES) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.rot += b.vr * dt;
    b.vx *= Math.pow(0.988, dt * 60);
    b.vy *= Math.pow(0.988, dt * 60);
    b.vr *= Math.pow(0.985, dt * 60);
    b.lift = Math.max(0, b.lift - dt * 2.8);

    if (b.x < minX + b.size) { b.x = minX + b.size; b.vx = Math.abs(b.vx) * 0.82; b.vr += 0.4; }
    if (b.x > maxX - b.size) { b.x = maxX - b.size; b.vx = -Math.abs(b.vx) * 0.82; b.vr -= 0.4; }
    if (b.y < minY + b.size) { b.y = minY + b.size; b.vy = Math.abs(b.vy) * 0.82; b.vr += 0.4; }
    if (b.y > maxY - b.size) { b.y = maxY - b.size; b.vy = -Math.abs(b.vy) * 0.82; b.vr -= 0.4; }

    // cat bumps the box
    const dx = b.x - S.x;
    const dy = b.y - S.y;
    const d = Math.hypot(dx, dy);
    const rr = b.size + 26;
    if (d < rr && d > 0.01) {
      const nx = dx / d;
      const ny = dy / d;
      b.x = S.x + nx * rr;
      b.y = S.y + ny * rr;
      b.vx += nx * 90 + (S.catVX || 0) * 0.8;
      b.vy += ny * 90 + (S.catVY || 0) * 0.8;
      b.lift = Math.max(b.lift, 0.35);
    }

    // gentle drift so boxes keep floating around the arena
    if (Math.abs(b.vx) + Math.abs(b.vy) < 18) {
      b.vx += (Math.random() - 0.5) * 16;
      b.vy += (Math.random() - 0.5) * 16;
    }
  }

  for (let i = 0; i < BOXES.length; i++) {
    for (let j = i + 1; j < BOXES.length; j++) {
      const a = BOXES[i];
      const b = BOXES[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const rr = a.size + b.size;
      if (d < rr && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        const push = (rr - d) * 0.5;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const av = a.vx * nx + a.vy * ny;
        const bv = b.vx * nx + b.vy * ny;
        const transfer = (bv - av) * 0.7;
        a.vx += nx * transfer; a.vy += ny * transfer;
        b.vx -= nx * transfer; b.vy -= ny * transfer;
        a.vr += (Math.random() - 0.5) * 2;
        b.vr += (Math.random() - 0.5) * 2;
      }
    }
  }
}

function drawPhysicsBox(b) {
  const lift = b.lift;
  // shadow on the ground
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.32 - lift * 0.12})`;
  ctx.beginPath();
  ctx.ellipse(b.x + 5, b.y + 8, b.size * (1.1 - lift * 0.25), b.size * 0.45, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(b.x, b.y - lift * 26);
  ctx.rotate(b.rot);
  ctx.scale(1 + lift * 0.12, 1 + lift * 0.12);
  const w = b.size * 1.7;
  const h = b.size * 1.3;
  ctx.fillStyle = b.color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = 'rgba(255,235,190,0.12)';
  ctx.fillRect(-w / 2, -h / 2, w, h * 0.3);
  ctx.strokeStyle = 'rgba(25,16,8,0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  // tape
  ctx.fillStyle = 'rgba(210,190,150,0.45)';
  ctx.fillRect(-w * 0.08, -h / 2, w * 0.16, h);
  // label
  ctx.fillStyle = 'rgba(30,20,10,0.45)';
  ctx.font = '700 9px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('МЯУ', 0, 3);
  ctx.restore();
}

function drawBoxes() {
  for (const b of BOXES) drawPhysicsBox(b);
}

function drawDirectionRing() {
  if (S.mode.startsWith('sprite')) return;
  ctx.save();
  ctx.translate(S.x, S.y);
  ctx.strokeStyle = 'rgba(216,255,85,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, 108, 0, TAU); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = DIR_ANG[i];
    const active = i === S.dir;
    const rr = active ? 108 : 100;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = active ? '#d8ff55' : 'rgba(150,175,155,0.35)';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(216,255,85,0.5)';
  ctx.font = '700 9px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(DIRS[S.dir], 0, -126);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// new 8-direction vector cat
// ---------------------------------------------------------------------------
function drawNewCat(x, y, scale, ang, s, t) {
  const moving = s.moving || s.demoMove !== 'idle';
  const run = s.running || s.demoMove === 'run';
  const walk = s.walkT;
  const stride = moving ? (run ? 4.8 : 3.3) : 0;
  const bob = moving ? Math.abs(Math.sin(walk)) * 1.4 : Math.sin(t * 2.1) * 0.55;
  const actionP = s.action !== 'idle' ? clamp(s.actionT / s.actionDur, 0, 1) : 0;
  const isLight = s.action.startsWith('light');
  const isHeavy = s.action === 'heavy';
  const isDash = s.action === 'dash';
  const isHowl = s.action === 'howl';
  const isHit = s.action === 'hit';
  const attack = isLight || isHeavy;
  const strikeP = attack ? clamp((actionP - 0.12) / 0.88, 0, 1) : 0;
  const reach = attack ? Math.sin(strikeP * Math.PI) : 0;
  const windup = attack ? Math.max(0, 1 - actionP * 3) : 0;
  const follow = attack ? Math.max(0, actionP - 0.38) : 0;
  const lunge = attack ? Math.sin(strikeP * Math.PI) * (isHeavy ? 14 : 7) : isDash ? Math.sin(actionP * Math.PI) * 10 : 0;
  const shake = isHit ? (1 - actionP) : 0;
  const sx = x + Math.cos(ang) * lunge + (Math.random() - 0.5) * shake * 5;
  const sy = y + Math.sin(ang) * lunge + (Math.random() - 0.5) * shake * 5;

  const fur = '#737a6d';
  const furLight = '#a3aa97';
  const furDark = '#4b5149';
  const outline = 'rgba(15,20,16,0.8)';
  const stripe = 'rgba(30,34,29,0.55)';

  // shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(sx, sy + 11, 24, 9, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ang + Math.PI / 2);
  ctx.scale(
    scale * (1 + (isDash ? 0.08 : 0) + windup * 0.06 + follow * 0.02),
    scale * (1 - (isDash ? 0.04 : 0) + (isHowl ? 0.04 : 0) - windup * 0.05 + follow * 0.04)
  );
  const attackLean = attack ? (isHeavy ? -0.16 : -0.1) * reach : 0;
  ctx.rotate(attackLean);
  if (attack) ctx.translate(0, -reach * 2.2);

  // tail
  const sway = Math.sin(t * 2.8 + walk * 0.4) * 0.6;
  const sway2 = Math.sin(t * 3.6 + walk * 0.8 + 1.2) * 0.5;
  const tailLift = attack ? 0.3 : 0;
  const tailTipX = 13 + sway * 17 + sway2 * 6;
  const tailTipY = 34 + tailLift * 4 - sway2 * 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.bezierCurveTo(10 + sway * 10, 20, 17 + sway * 12, 27 + tailLift * 6, tailTipX, tailTipY);
  ctx.stroke();
  ctx.strokeStyle = fur;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.bezierCurveTo(10 + sway * 10, 20, 17 + sway * 12, 27 + tailLift * 6, tailTipX, tailTipY);
  ctx.stroke();
  ctx.strokeStyle = furLight;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(1, 15);
  ctx.bezierCurveTo(10 + sway * 10, 21, 16 + sway * 12, 27 + tailLift * 6, tailTipX - 1, tailTipY - 1);
  ctx.stroke();
  ctx.fillStyle = 'rgba(225,228,205,0.65)';
  ctx.beginPath();
  ctx.ellipse(tailTipX, tailTipY, 2.4, 3.2, 0.3, 0, TAU);
  ctx.fill();

  // back legs
  const fl = Math.sin(walk) * stride;
  const fr = Math.sin(walk + Math.PI) * stride;
  const bl = fr;
  const br = fl;
  paw(-9, 11 + bl, 4.4, 5.2, furDark);
  paw(9, 11 + br, 4.4, 5.2, furDark);

  // body
  const bodyGrad = ctx.createLinearGradient(-11, -16, 12, 16);
  bodyGrad.addColorStop(0, furLight);
  bodyGrad.addColorStop(0.5, fur);
  bodyGrad.addColorStop(1, furDark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, -bob * 0.4, 11.5, 17, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // stripes follow the body contour
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i++) {
    const yy = -4 + i * 7;
    ctx.beginPath();
    ctx.moveTo(-9.4, yy - 2.2);
    ctx.quadraticCurveTo(-4.2, yy - 4.4, 0, yy - 1.2);
    ctx.quadraticCurveTo(4.2, yy + 1.8, 9.4, yy - 2.2);
    ctx.stroke();
  }
  // chest patch
  ctx.fillStyle = 'rgba(220,222,200,0.55)';
  ctx.beginPath();
  ctx.ellipse(0, -11, 5.8, 4.4, 0, 0, TAU);
  ctx.fill();

  // neck ambient occlusion under the head
  const neckAO = ctx.createRadialGradient(0, -15, 2, 0, -15, 13);
  neckAO.addColorStop(0, 'rgba(0,0,0,0.24)');
  neckAO.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neckAO;
  ctx.fillRect(-16, -28, 32, 26);

  // front legs
  paw(-9, -8 + fl, 4.6, 5.4, fur);
  paw(9, -8 + fr, 4.6, 5.4, fur);

  // neck / chest
  ctx.fillStyle = fur;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -13, 8, 6.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // head
  ctx.save();
  ctx.translate(0, -22 - bob * 0.5);
  const headTilt = isHowl ? -0.18 : attack ? 0.06 : 0;
  ctx.rotate(headTilt);

  // ears: sides of the skull, tips slightly forward, not covering the snout
  for (const side of [-1, 1]) {
    ctx.fillStyle = fur;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 7.4, 2.6);
    ctx.lineTo(side * 11.2, -2.4);
    ctx.lineTo(side * 2.6, 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(120,70,78,0.28)';
    ctx.beginPath();
    ctx.moveTo(side * 7.6, 1.6);
    ctx.lineTo(side * 9.6, -1.6);
    ctx.lineTo(side * 4.4, 0.8);
    ctx.closePath();
    ctx.fill();
  }

  // head base — slightly longer front-to-back
  const headGrad = ctx.createLinearGradient(-9, -8, 9, 10);
  headGrad.addColorStop(0, furLight);
  headGrad.addColorStop(0.55, fur);
  headGrad.addColorStop(1, furDark);
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(0, -0.5, 8.8, 9.8, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // forehead stripes (between eyes and body)
  ctx.strokeStyle = 'rgba(30,34,29,0.5)';
  ctx.lineWidth = 1.2;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 2.6, 2.2);
    ctx.quadraticCurveTo(i * 3.0, -0.4, i * 2.0, -2.4);
    ctx.stroke();
  }

  // tapered snout — this is the leading edge
  ctx.fillStyle = 'rgba(222,222,200,0.72)';
  ctx.beginPath();
  ctx.moveTo(-3.6, -6.2);
  ctx.quadraticCurveTo(-2.8, -10.6, 0, -11.2);
  ctx.quadraticCurveTo(2.8, -10.6, 3.6, -6.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(35,30,25,0.25)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // eyes on the forward half
  ctx.fillStyle = isHit ? '#ff5d48' : '#d8ff55';
  ctx.shadowColor = ctx.fillStyle;
  ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.ellipse(-3.9, -4.7, 2.1, 2.6, 0.1, 0, TAU);
  ctx.ellipse(3.9, -4.7, 2.1, 2.6, -0.1, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(15,20,16,0.9)';
  ctx.beginPath();
  ctx.ellipse(-3.8, -4.6, 0.7, 1.9, 0.1, 0, TAU);
  ctx.ellipse(3.8, -4.6, 0.7, 1.9, -0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,230,0.7)';
  ctx.beginPath(); ctx.arc(-4.5, -5.6, 0.55, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(3.1, -5.6, 0.55, 0, TAU); ctx.fill();

  // nose + mouth at the snout tip
  ctx.fillStyle = '#d98a92';
  ctx.beginPath();
  ctx.moveTo(0, -11.0);
  ctx.lineTo(1.4, -9.7);
  ctx.lineTo(-1.4, -9.7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(35,30,25,0.6)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, -9.7);
  ctx.lineTo(0, -8.2);
  ctx.stroke();
  if (isHowl) {
    ctx.fillStyle = 'rgba(30,15,16,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, -8.0, 2.4, 3.2, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(-2.0, -8.3);
    ctx.quadraticCurveTo(-1, -7.3, 0, -8.2);
    ctx.quadraticCurveTo(1, -7.3, 2.0, -8.3);
    ctx.stroke();
  }

  // whiskers from the snout
  ctx.strokeStyle = 'rgba(235,235,215,0.6)';
  ctx.lineWidth = 0.8;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 3.6, -8.0);
    ctx.lineTo(side * 12.6, -9.4);
    ctx.moveTo(side * 3.6, -6.8);
    ctx.lineTo(side * 12.6, -5.8);
    ctx.stroke();
  }

  ctx.restore();

  // attack arm + claw trails
  if (attack) {
    const side = s.attackSide;
    const sides = side === 0 ? [-1, 1] : [side];
    for (const sd of sides) {
      const shoulderX = sd * 7;
      const shoulderY = -9;
      const elbowX = sd * (11 + reach * 2);
      const elbowY = -17 - reach * 2;
      const px = sd * (10 + reach * 3);
      const py = -26 - reach * 9;
      // upper arm + forearm with a joint
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.quadraticCurveTo(elbowX, elbowY, px, py);
      ctx.stroke();
      ctx.strokeStyle = fur;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.quadraticCurveTo(elbowX, elbowY, px, py);
      ctx.stroke();
      // elbow / shoulder highlights
      ctx.fillStyle = furLight;
      ctx.beginPath(); ctx.arc(elbowX, elbowY, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(20,24,20,0.35)';
      ctx.beginPath(); ctx.arc(shoulderX, shoulderY, 3.2, 0, TAU); ctx.fill();
      // paw
      ctx.fillStyle = furLight;
      ctx.beginPath();
      ctx.ellipse(px, py, 5.2, 4.6, sd * 0.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // claws
      ctx.strokeStyle = 'rgba(245,248,220,0.92)';
      ctx.lineWidth = 1.2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(px + i * 2.4, py - 2);
        ctx.lineTo(px + i * 3.2 + sd * 2, py - 8 - reach * 4);
        ctx.stroke();
      }
      // claw flash at the leading edge
      if (reach > 0.15) {
        const glow = ctx.createRadialGradient(px, py, 0, px, py, 16);
        glow.addColorStop(0, `rgba(255,255,220,${0.45 * reach})`);
        glow.addColorStop(1, 'rgba(255,255,220,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 16, 0, TAU);
        ctx.fill();
      }
      // claw trails fan out from the paw
      ctx.strokeStyle = 'rgba(232,255,176,0.75)';
      ctx.lineWidth = 1.8;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(px + i * 2.2, py - 3);
        ctx.quadraticCurveTo(px + sd * 8, py - 8 + i * 2, px + sd * 15, py - 2 + i * 3.5);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(232,255,176,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, 7.5, -0.9, 0.9);
      ctx.stroke();
    }
  }

  // dash streaks
  if (isDash) {
    ctx.strokeStyle = 'rgba(216,255,85,0.3)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const yy = 12 + i * 4;
      ctx.beginPath();
      ctx.moveTo(-12, yy);
      ctx.lineTo(-30 - i * 5, yy);
      ctx.stroke();
    }
  }

  // howl rings
  if (isHowl) {
    ctx.strokeStyle = `rgba(216,255,85,${0.5 - actionP * 0.4})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, -22, 22 + i * 10 + actionP * 14, 0, TAU);
      ctx.stroke();
    }
  }

  // hit flash
  if (isHit) {
    ctx.fillStyle = `rgba(255,70,50,${0.35 * (1 - actionP)})`;
    ctx.beginPath();
    ctx.ellipse(0, -4, 16, 22, 0, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function paw(x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,20,16,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // toes pointing forward (-y)
  ctx.fillStyle = 'rgba(225,228,205,0.55)';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.ellipse(x + i * 2.0, y - ry * 0.42, rx * 0.28, ry * 0.3, 0, 0, TAU);
    ctx.fill();
  }
  // central pad
  ctx.fillStyle = 'rgba(35,30,28,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y + ry * 0.2, rx * 0.34, ry * 0.3, 0, 0, TAU);
  ctx.fill();
}

// ---------------------------------------------------------------------------
// old + sprite draw
// ---------------------------------------------------------------------------
function isAttack() {
  return S.action.startsWith('light') || S.action === 'heavy';
}

function drawV3Sprite() {
  drawAtlasSprite(V3);
}

function drawV4Sprite() {
  if (!V4.ready || !V4.atlas) {
    drawV3Sprite();
    return;
  }
  const dir = DIRS[S.dir];
  const anims = V4.atlas.animations[dir];
  // V4 is filled direction by direction. Until a direction exists (and until
  // V4 attack frames exist for it), borrow V3 art.
  if (!anims || (isAttack() && !anims.attack)) {
    drawV3Sprite();
    return;
  }
  drawAtlasSprite(V4);
}

function drawV5Sprite() {
  if (!V5.ready || !V5.atlas) {
    drawV3Sprite();
    return;
  }
  const dir = DIRS[S.dir];
  const anims = V5.atlas.animations[dir];
  if (!anims || (isAttack() && !anims.attack)) {
    drawV3Sprite();
    return;
  }
  drawAtlasSprite(V5);
}

function drawAtlasSprite(A) {
  if (!A.ready || !A.atlas) return;
  const dir = DIRS[S.dir];
  const attack = isAttack();
  let sourceDir = dir;
  let rot = 0;
  let anim = 'walk';
  if (attack) {
    anim = 'attack';
    // N/S attack art in V3 is side-on and crooked. Borrow the diagonal
    // attack and rotate it so the leading paw points straight up/down.
    if (A.rotateNS && dir === 'N') { sourceDir = 'NE'; rot = -Math.PI / 4; }
    else if (A.rotateNS && dir === 'S') { sourceDir = 'SE'; rot = Math.PI / 4; }
  }
  const anims = A.atlas.animations[sourceDir];
  if (!anims) return;
  const data = anims[anim];
  if (!data) return;

  const idle = !S.moving && S.demoMove === 'idle' && !attack && S.action === 'idle';
  const actionP = attack ? clamp(S.actionT / S.actionDur, 0, 1) : 0;
  let idx;
  if (attack) {
    idx = Math.min(data.frames - 1, Math.floor(actionP * 0.999 * data.frames));
  } else if (S.action === 'dash' || S.action === 'howl' || S.action === 'hit') {
    idx = Math.floor(clamp(S.actionT / S.actionDur, 0, 0.999) * data.frames);
  } else if (idle) {
    idx = 0;
  } else {
    const fps = S.moving ? (S.running ? 18 : 11) : (S.demoMove === 'run' ? 18 : S.demoMove === 'walk' ? 11 : 3);
    idx = Math.floor(S.time * fps) % data.frames;
  }

  const img = atlasImage(A, sourceDir, anim, idx);
  if (!img || !img.complete || !img.naturalWidth) return;

  // One global scale for every direction. No horizontal squash: the previous
  // version squeezed E/W and made the cat look like a pancake.
  const s = 0.30;
  const base = 512 * s;
  const walkPhase = S.time * (S.running ? 18 : 11);
  const bob = idle ? Math.sin(S.time * 2.1) * 1.4 : (S.moving || S.demoMove !== 'idle') ? Math.abs(Math.sin(walkPhase)) * 1.6 : 0;
  const sway = (S.moving || S.demoMove !== 'idle') ? Math.sin(walkPhase) * 0.018 : 0;

  // tiny dust under the paws, sells the gait without covering the sprite
  if ((S.moving || S.demoMove !== 'idle') && !attack) {
    ctx.save();
    ctx.fillStyle = 'rgba(180,195,165,0.07)';
    for (const side of [-1, 1]) {
      const off = Math.sin(walkPhase + (side > 0 ? 0 : Math.PI)) * 7;
      ctx.beginPath();
      ctx.ellipse(S.x + side * 18 + off, S.y + 5, 7, 3, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(S.x, S.y + 5, 26, 9, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(S.x, S.y - bob);
  ctx.rotate(rot + sway);
  ctx.drawImage(img, -256 * s, -502 * s, base, base);
  ctx.restore();

  // howl rings (no fake attack overlays)
  if (S.action === 'howl') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(216,255,85,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(S.x, S.y - 30, 24 + i * 10 + p * 18, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (S.action === 'hit') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(255,70,50,0.35)';
    ctx.beginPath();
    ctx.ellipse(S.x, S.y - 8, 30, 38, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (S.action === 'dash') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.rotate(S.aim);
    ctx.strokeStyle = 'rgba(216,255,85,0.75)';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-30, i * 8);
      ctx.lineTo(-64 - i * 6, i * 8);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawOldCat() {
  oldRenderer.time = S.time;
  oldRenderer.drawCat(
    ctx, S.x, S.y, 2.35, S.aim, '#e4dec5', 1,
    { anim: S.walkT, attack: isAttack() ? 1 : 0, rage: 0, iframe: 0 }
  );
}

function drawSpriteCat() {
  const key = DIRS[S.dir];
  const set = SPRITE_SETS[key] || SPRITE_SETS.E;
  const meta = SPRITE_META[key] || { flip: false, rot: 0 };
  let stateKey = 'idle';
  if (isAttack()) {
    if (S.action === 'heavy') stateKey = 'heavy';
    else if (S.action === 'light1') stateKey = 'attack1';
    else if (S.action === 'light2') stateKey = 'attack2';
    else stateKey = 'attack3';
  } else if (S.action === 'dash') stateKey = 'run';
  else if (S.action === 'howl') stateKey = 'howl';
  else if (S.action === 'hit') stateKey = 'hit';
  else if (S.moving || S.demoMove !== 'idle') stateKey = (S.running || S.demoMove === 'run') ? 'run' : 'walk';
  let list = set[stateKey] || set.idle;
  const actionFrame = stateKey.startsWith('attack') || stateKey === 'heavy' || stateKey === 'howl' || stateKey === 'hit' || stateKey === 'dash';
  let idx;
  if (actionFrame) {
    const p = clamp(S.actionT / S.actionDur, 0, 0.999);
    idx = Math.floor(p * list.length);
  } else if (stateKey === 'walk' || stateKey === 'run') {
    idx = Math.floor(S.walkT * 0.72) % list.length;
  } else {
    idx = Math.floor(S.time * 2.1) % list.length;
  }
  const name = list[Math.max(0, Math.min(list.length - 1, idx))];
  const img = spriteImages[name];
  if (!img || !img.complete || !img.naturalWidth) return;

  const targetH = 112;
  const sc = targetH / img.naturalHeight;
  const flip = meta.flip || key === 'SE';
  const rot = meta.rot || 0;

  // shadow
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(S.x, S.y + 10, 24, 9, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(S.x, S.y);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -img.naturalWidth * sc / 2, -img.naturalHeight * sc, img.naturalWidth * sc, img.naturalHeight * sc);
  ctx.restore();

  // claw arc for attacks, in aim direction
  if (isAttack()) {
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.rotate(S.aim);
    ctx.strokeStyle = 'rgba(255,210,74,0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 34 + i * 5, -0.65, 0.65);
      ctx.stroke();
    }
    ctx.restore();
  }

  // howl rings
  if (S.action === 'howl') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.strokeStyle = `rgba(216,255,85,${0.55 - p * 0.45})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(S.x, S.y - 26, 22 + i * 10 + p * 18, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  // hit flash
  if (S.action === 'hit') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.fillStyle = `rgba(255,70,50,${0.35 * (1 - p)})`;
    ctx.beginPath();
    ctx.ellipse(S.x, S.y - 6, 28, 36, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // dash speed lines
  if (S.action === 'dash') {
    const p = clamp(S.actionT / S.actionDur, 0, 1);
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.rotate(S.aim);
    ctx.strokeStyle = `rgba(216,255,85,${0.35 * (1 - p)})`;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-28, i * 8);
      ctx.lineTo(-58 - i * 6, i * 8);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// HUD / UI
// ---------------------------------------------------------------------------
function updateReadout() {
  const state = S.action !== 'idle' ? S.action.toUpperCase() : (S.moving ? (S.running ? 'RUN' : 'WALK') : S.demoMove.toUpperCase());
  const modeLabel = S.mode === 'sprite2' ? 'SPRITES V2' : S.mode === 'sprite3' ? 'SPRITES V3' : S.mode === 'sprite4' ? 'SPRITES V4' : S.mode === 'sprite5' ? 'SPRITES V5' : S.mode.toUpperCase();
  readout.textContent = `MODE: ${modeLabel} · STATE: ${state} · DIR: ${DIRS[S.dir]} · COMBO: ${S.combo}`;
  for (const b of stateGrid.querySelectorAll('button')) {
    const st = b.dataset.state;
    const active = (st === 'idle' && S.action === 'idle' && S.demoMove === 'idle' && !S.moving) ||
      (st === 'walk' && S.demoMove === 'walk') ||
      (st === 'run' && S.demoMove === 'run') ||
      (st === 'light' && S.action.startsWith('light')) ||
      (st === S.action);
    b.classList.toggle('active', active);
  }
  // frame strip
  if ((S.mode === 'sprite3' || S.mode === 'sprite4' || S.mode === 'sprite5')) {
    let A = S.mode === 'sprite5' ? V5 : S.mode === 'sprite4' ? V4 : V3;
    const dir = DIRS[S.dir];
    let anim = isAttack() ? 'attack' : 'walk';
    if (!A.ready || !A.atlas.animations[dir] || !A.atlas.animations[dir][anim]) {
      A = V3;
      anim = isAttack() ? 'attack' : 'walk';
    }
    if (A.ready && A.atlas.animations[dir] && A.atlas.animations[dir][anim]) {
      const data = A.atlas.animations[dir][anim];
      const list = [];
      for (let i = 0; i < data.frames; i++) list.push(atlasPath(A, dir, anim, i));
      const sig = A.base + ':' + dir + ':' + anim;
      if (frameStrip.dataset.sig !== sig) {
        frameStrip.dataset.sig = sig;
        frameStrip.innerHTML = '';
        for (const src of list) {
          const img = document.createElement('img');
          img.src = src;
          img.alt = src.split('/').slice(-2).join('/');
          img.title = img.alt;
          frameStrip.appendChild(img);
        }
      }
    }
    return;
  }

  const key = DIRS[S.dir];
  const set = SPRITE_SETS[key] || SPRITE_SETS.E;
  let list;
  if (isAttack()) {
    list = S.action === 'heavy' ? set.heavy : S.action === 'light1' ? set.attack1 : S.action === 'light2' ? set.attack2 : set.attack3;
  } else if (S.action === 'howl') list = set.howl;
  else if (S.action === 'hit') list = set.hit;
  else if (S.action === 'dash') list = set.run;
  else if (S.moving || S.demoMove !== 'idle') list = (S.running || S.demoMove === 'run') ? set.run : set.walk;
  else list = set.idle;
  if (!list || !list.length) list = set.idle;
  const sig = key + ':' + list.join(',');
  if (frameStrip.dataset.sig !== sig) {
    frameStrip.dataset.sig = sig;
    frameStrip.innerHTML = '';
    for (const n of list) {
      const img = document.createElement('img');
      img.src = spriteSrc(n);
      img.alt = n;
      img.title = n;
      frameStrip.appendChild(img);
    }
  }
}

function setMode(mode) {
  S.mode = mode;
  for (const b of modeTabs.querySelectorAll('button')) b.classList.toggle('active', b.dataset.mode === mode);
  updateReadout();
}

modeTabs.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) setMode(b.dataset.mode);
});

stateGrid.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const st = b.dataset.state;
  S.demoMove = 'idle';
  if (st === 'idle') { S.action = 'idle'; S.actionT = 0; S.actionDur = 0; }
  else if (st === 'walk') S.demoMove = 'walk';
  else if (st === 'run') S.demoMove = 'run';
  else if (st === 'light') light();
  else if (st === 'heavy') heavy();
  else if (st === 'dash') dash();
  else if (st === 'howl') howl();
  else if (st === 'hit') hit();
  updateReadout();
});

snapBox.addEventListener('change', () => { S.snap = snapBox.checked; });
autoBox.addEventListener('change', () => { S.auto = autoBox.checked; });
speedRange.addEventListener('input', () => { S.speed = Number(speedRange.value); });

// ---------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  drawArena(S.time);
  drawBoxes();
  if (S.mode === 'old') drawOldCat();
  else if (S.mode === 'sprite2') drawSpriteCat();
  else if (S.mode === 'sprite3') {
    if (V3.ready) drawV3Sprite();
    else drawSpriteCat();
  }
  else if (S.mode === 'sprite4') {
    if (V4.ready) drawV4Sprite();
    else if (V3.ready) drawV3Sprite();
    else drawSpriteCat();
  }
  else if (S.mode === 'sprite5') {
    if (V5.ready) drawV5Sprite();
    else if (V3.ready) drawV3Sprite();
    else drawSpriteCat();
  }
  else drawNewCat(S.x, S.y, 2.55, S.aim, S, S.time);
  drawDirectionRing();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__charPreview = { S, V3, V4, V5, BOXES, initBoxes, setMode, light, heavy, dash, howl, hit };

