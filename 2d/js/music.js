// Background soundtrack: dark disco / synth-house, CC BY 4.0.
// Tracks by Kevin MacLeod (incompetech.com), trimmed and normalized for the game.
const TRACKS = {
  menu: 'audio/menu_hard_boiled.mp3',
  game: [
    'audio/game_newer_wave.mp3',
    'audio/game_laser_groove.mp3',
    'audio/game_edm_detection.mp3',
  ],
};

class MusicPlayer {
  constructor() {
    this.ready = false;
    this.current = null;
    this.menuTrack = null;
    this.gameTracks = [];
    this.muted = false;
    this.enabled = true;
    this.volume = 0.42;
    this.fadeTimers = new Map();
    this.gameIndex = 0;
  }

  init() {
    if (this.ready) return;
    this.ready = true;
    const make = (src) => {
      const a = new Audio(src);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      a.crossOrigin = 'anonymous';
      a.addEventListener('error', () => {}, { once: true });
      a.load();
      return a;
    };
    this.menuTrack = make(TRACKS.menu);
    this.gameTracks = TRACKS.game.map(make);
    this.setMuted(this.muted);
  }

  targetVolume() {
    return this.muted || !this.enabled ? 0 : this.volume;
  }

  fadeTo(track, target, ms = 900) {
    if (!track) return;
    const oldTimer = this.fadeTimers.get(track);
    if (oldTimer) clearInterval(oldTimer);
    const from = track.volume;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      track.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k >= 1) {
        clearInterval(timer);
        this.fadeTimers.delete(track);
        if (target <= 0.001) {
          try { track.pause(); } catch { /* noop */ }
        }
      }
    };
    const timer = setInterval(() => step(performance.now()), 50);
    this.fadeTimers.set(track, timer);
  }

  play(track, force = false) {
    if (!this.ready) this.init();
    if (!track) return;
    if (this.current === track && !force) {
      if (track.paused) track.play().catch(() => {});
      this.fadeTo(track, this.targetVolume());
      return;
    }
    const old = this.current;
    this.current = track;
    if (old && old !== track) {
      this.fadeTo(old, 0, 900);
    }
    if (track.paused) {
      try { track.currentTime = 0; } catch { /* noop */ }
      track.play().catch(() => {});
    }
    this.fadeTo(track, this.targetVolume(), 1200);
  }

  playMenu() {
    if (!this.ready) this.init();
    this.play(this.menuTrack);
  }

  playGame() {
    if (!this.ready) this.init();
    if (!this.gameTracks.length) return;
    this.gameIndex = (this.gameIndex + 1 + Math.floor(Math.random() * (this.gameTracks.length - 1))) % this.gameTracks.length;
    this.play(this.gameTracks[this.gameIndex]);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.ready) return;
    if (this.current) this.fadeTo(this.current, this.targetVolume(), 350);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.ready) return;
    if (this.current) this.fadeTo(this.current, this.targetVolume(), 400);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(0.8, v));
    if (this.current) this.fadeTo(this.current, this.targetVolume(), 250);
  }
}

export const music = new MusicPlayer();
