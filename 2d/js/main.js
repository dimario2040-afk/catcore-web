import { Game } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { audio } from './audio.js';
import { music } from './music.js';

const canvas = document.getElementById('game');
const game = new Game();
const renderer = new Renderer(canvas, game);
const ui = new UI(game, renderer);
window.__game = game;
window.__renderer = renderer;

let joystick = null;
let attackPointer = null;

function updateAim(clientX, clientY) {
  const p = renderer.screenToWorld(clientX, clientY);
  game.input.aim.x = p.x;
  game.input.aim.y = p.y;
}

function setJoystick(clientX, clientY) {
  if (!joystick) return;
  const dx = (clientX - joystick.ox) / 64;
  const dy = (clientY - joystick.oy) / 64;
  const m = Math.hypot(dx, dy);
  const k = m > 1 ? 1 / m : 1;
  game.input.move.x = dx * k;
  game.input.move.y = dy * k;
  game.input.move.active = m > 0.16;
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (ui.mapOpen) {
    if (code === 'KeyV' || code === 'Escape') {
      ui.closeMap();
      e.preventDefault();
    }
    return;
  }
  const blocked = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'];
  if (blocked.includes(code)) e.preventDefault();
  if (e.repeat) {
    return;
  }
  const k = game.input.keys;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
    k.add(code);
    return;
  }
  if (code === 'Escape') {
    if (game.phase === 'stash') return;
    if (!ui.dom.lore.classList.contains('hidden') || !ui.dom.home.classList.contains('hidden') || !ui.dom.help.classList.contains('hidden')) {
      ui.closeScreens();
      return;
    }
    if (game.phase === 'play' || game.phase === 'paused') game.togglePause();
    return;
  }
  if (game.phase === 'menu') {
    if (code === 'Enter' || code === 'Space') ui.startRun('prototype', 'warehouse');
    return;
  }
  if (game.phase === 'won' || game.phase === 'dead') {
    if (code === 'Enter') {
      ui.dom.end.classList.add('hidden');
      game.start(game.mode, game.map.id);
    }
    return;
  }
  switch (code) {
    case 'Tab':
      if (game.packs.length) game.openBag();
      else ui.showToast('СУМКА ПУСТА · ПАКЕТЫ ПАДАЮТ С ЭЛИТ И УРОВНЕЙ', 'info');
      break;
    case 'KeyP':
      game.togglePause();
      break;
    case 'Space':
      game.action('dash');
      break;
    case 'KeyQ':
      game.action('howl');
      break;
    case 'KeyB':
      game.action('burrow');
      break;
    case 'KeyR':
      game.action('groom');
      break;
    case 'KeyF':
      game.action('flash');
      break;
    case 'KeyE':
      game.input.interactHeld = true;
      game.interactPressed = true;
      break;
    case 'KeyM':
      ui.toggleSound();
      break;
    case 'KeyV':
      ui.toggleMap();
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (e) => {
  game.input.keys.delete(e.code);
  if (e.code === 'KeyE') game.input.interactHeld = false;
});

function releaseAll() {
  game.input.keys.clear();
  game.input.lightHeld = false;
  game.input.interactHeld = false;
  game.input.move.active = false;
  joystick = null;
  attackPointer = null;
}
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseAll();
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  audio.init();
  updateAim(e.clientX, e.clientY);
  if (game.phase !== 'play') return;
  if (e.pointerType === 'touch') {
    game.input.touchMode = true;
    if (e.clientX < window.innerWidth * 0.46 && !joystick) {
      joystick = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
      game.input.move.active = false;
      canvas.setPointerCapture?.(e.pointerId);
      return;
    }
    attackPointer = e.pointerId;
    game.input.lightHeld = true;
    game.action('light');
    return;
  }
  if (e.button === 2) {
    game.action('heavy');
    return;
  }
  if (e.button === 0) {
    game.input.lightHeld = true;
    game.action('light');
  }
});

canvas.addEventListener('pointermove', (e) => {
  updateAim(e.clientX, e.clientY);
  if (joystick && e.pointerId === joystick.id) {
    setJoystick(e.clientX, e.clientY);
  }
});

window.addEventListener('pointermove', (e) => {
  if (e.target === canvas) return;
  if (joystick && e.pointerId === joystick.id) setJoystick(e.clientX, e.clientY);
});

function pointerEnd(e) {
  if (joystick && e.pointerId === joystick.id) {
    joystick = null;
    game.input.move.x = 0;
    game.input.move.y = 0;
    game.input.move.active = false;
  }
  if (attackPointer === e.pointerId) {
    attackPointer = null;
    game.input.lightHeld = false;
  }
  if (e.pointerType !== 'touch' && e.button === 0) game.input.lightHeld = false;
  if (e.pointerType !== 'touch' && e.button === 2) game.input.lightHeld = game.input.lightHeld;
}
window.addEventListener('pointerup', pointerEnd);
window.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('pointerleave', () => {
  // keep mouse attack if held; release only touch aim
});

window.addEventListener('resize', () => renderer.resize());

document.getElementById('rotatePlay')?.addEventListener('click', () => {
  document.body.classList.add('portrait-play');
  renderer.resize();
});

// prevent page scroll on touch
window.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

let last = performance.now();
let started = false;

function frame(now) {
  const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
  last = now;
  if (!started) {
    started = true;
    requestAnimationFrame(frame);
    return;
  }
  if (ui.mapOpen) {
    ui.tick(dt);
    requestAnimationFrame(frame);
    return;
  }
  game.update(dt);
  renderer.draw(dt);
  ui.tick(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// menu audio context is unlocked by the first click (UI buttons call audio.init)
window.__catcore = { game, renderer, ui, audio, music };
