import {
  MAPS, PERKS, EVOLUTIONS, RAGE_STAGES, COMBO_TIERS, ACHIEVEMENTS,
  META_UPGRADES, LORE, ACH_BY_ID,
} from './config.js';
import { meta } from './meta.js';
import { audio } from './audio.js';
import { music } from './music.js';
import { fmtTime, fmtNum, clamp, rgba, TAU, dist } from './utils.js';

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

export class UI {
  constructor(game, renderer) {
    this.game = game;
    this.renderer = renderer;
    this.dom = {
      title: $('titleScreen'), hud: $('hud'), lore: $('loreScreen'), home: $('homeScreen'),
      help: $('helpScreen'), perk: $('perkModal'), pause: $('pauseScreen'), end: $('endScreen'),
      toast: $('toast'), achToast: $('achToast'), achToastName: $('achToastName'),
      flash: $('flash'), mapStrip: $('mapStrip'), bestLine: $('bestLine'),
      clock: $('clock'), clockLabel: $('clockLabel'), objective: $('objective'),
      waveLabel: $('waveLabel'), kills: $('kills'), healthFill: $('healthFill'),
      healthGhost: $('healthGhost'), healthText: $('healthText'), xpFill: $('xpFill'),
      levelText: $('levelText'), rageFill: $('rageFill'), rageText: $('rageText'),
      batteryFill: $('batteryFill'), batteryText: $('batteryText'), packBadge: $('packBadge'),
      statusChips: $('statusChips'), bossBar: $('bossBar'), bossFill: $('bossFill'),
      bossName: $('bossName'), comboWrap: $('comboWrap'), comboMult: $('comboMult'),
      comboName: $('comboName'), comboFill: $('comboFill'), comboHint: $('comboHint'),
      feed: $('feed'), prompt: $('prompt'), promptKey: $('promptKey'),
      promptText: $('promptText'), promptProgress: $('promptProgress'),
      abilities: $('abilities'), mutationBar: $('mutationBar'), hudSticker: $('hudSticker'),
      radar: $('radar'), radarRange: $('radarRange'), touchHint: $('touchHint'),
      perkLevel: $('perkLevel'), perkPack: $('perkPack'), perkList: $('upgradeList'),
      perkNote: $('perkNote'), pauseStats: $('pauseStats'), pauseMutations: $('pauseMutations'),
      pauseBag: $('pauseBag'), optFog: $('optFog'), optSound: $('optSound'),
      optMuteMusic: $('optMuteMusic'), endKicker: $('endKicker'), endTitle: $('endTitle'),
      endSub: $('endSub'), endStats: $('endStats'), endPayout: $('endPayout'),
      fishBalance: $('fishBalance'), runCount: $('runCount'), killTotal: $('killTotal'),
      upgradeListHome: $('upgradeListHome'), recordList: $('recordList'),
      achCount: $('achCount'), achList: $('achList'), loreGrid: $('loreGrid'),
      titleMute: $('titleMute'), hudMode: $('hudMode'),
      cdLight: $('cdLight'), cdHeavy: $('cdHeavy'), cdDash: $('cdDash'),
      cdHowl: $('cdHowl'), cdBurrow: $('cdBurrow'), cdGroom: $('cdGroom'),
      cdFlash: $('cdFlash'), cdBag: $('cdBag'),
      mapScreen: $('mapScreen'), mapCanvas: $('mapCanvas'), hudMapBtn: $('hudMapBtn'), mapClose: $('mapClose'),
    };
    this.feedLines = [];
    this.mapOpen = false;
    this.toastTimer = null;
    this.achTimer = null;
    this.flashTimer = null;
    this.radarT = 0;
    this.hudT = 0;
    this.musicOn = true;
    this.selectedMap = 'warehouse';
    this.mutationSig = '';
    this.chipSig = '';
    this.lastGlitch = 0;
    this.endSummary = null;
    this.radarCtx = this.dom.radar.getContext('2d');
    this.buildMapStrip();
    this.buildLore();
    this.bind();
    this.subscribe();
    this.refreshMeta();
    this.showTitle();
    document.fonts?.ready?.then(() => {});
  }

  // ==== construction ========================================================
  buildMapStrip() {
    const strip = this.dom.mapStrip;
    strip.innerHTML = '';
    for (const m of MAPS) {
      const b = el('button', 'map-card');
      b.type = 'button';
      b.title = `${m.name} · ${m.sector}`;
      const img = new Image();
      img.src = m.file;
      img.alt = m.name;
      b.appendChild(img);
      const diff = el('span', 'map-diff', '×' + m.diff.toFixed(2));
      b.appendChild(diff);
      const rec = meta.data.records[m.id];
      const metaEl = el('span', 'map-meta', rec?.bestWave ? `ВОЛНА ${rec.bestWave}` : '—');
      b.appendChild(metaEl);
      const copy = el('div', 'map-copy');
      copy.appendChild(el('strong', '', m.short));
      copy.appendChild(el('small', '', m.sector + ' · БОЛЬШАЯ КАРТА'));
      b.appendChild(copy);
      b.addEventListener('click', () => {
        audio.init();
        audio.click();
        this.selectedMap = m.id;
        this.startRun('campaign', m.id);
      });
      strip.appendChild(b);
    }
  }

  buildLore() {
    const grid = this.dom.loreGrid;
    grid.innerHTML = '';
    for (const l of LORE) {
      const card = el('div', 'lore-card');
      card.appendChild(el('div', 'tag', l.tag));
      card.appendChild(el('h3', '', l.title));
      card.appendChild(el('p', '', l.text));
      grid.appendChild(card);
    }
  }

  bind() {
    const click = (id, fn) => $(id)?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      audio.init();
      music.init();
      music.setMuted(audio.muted);
      if (this.game.phase === 'menu') music.playMenu();
      audio.click();
      fn(e);
    });
    click('btnPrototype', () => this.startRun('prototype', 'warehouse'));
    click('btnCampaign', () => this.startRun('campaign', this.selectedMap));
    click('btnLore', () => this.openScreen('lore'));
    click('btnHome', () => this.openScreen('home'));
    click('btnHelp', () => this.openScreen('help'));
    click('loreClose', () => this.closeScreens());
    click('homeClose', () => this.closeScreens());
    click('helpClose', () => this.closeScreens());
    click('titleMute', () => this.toggleSound());
    click('pauseResume', () => this.game.togglePause());
    click('hudMapBtn', () => this.toggleMap());
    click('mapClose', () => this.closeMap());
    click('pauseBag', () => {
      if (!this.game.packs.length) return this.showToast('СУМКА ПУСТА', 'info');
      this.game.openBag();
    });
    click('pauseRestart', () => {
      this.dom.pause.classList.add('hidden');
      this.game.start(this.game.mode, this.game.map.id);
    });
    click('pauseMenu', () => {
      this.dom.pause.classList.add('hidden');
      this.game.toMenu();
      this.showTitle();
    });
    click('endAgain', () => {
      this.dom.end.classList.add('hidden');
      const s = this.endSummary;
      this.game.start(s?.mode || 'campaign', s?.mapId || 'warehouse');
    });
    click('endMenu', () => {
      this.dom.end.classList.add('hidden');
      this.game.toMenu();
      this.showTitle();
    });
    click('optFog', () => {
      this.game.fogEnabled = !this.game.fogEnabled;
      this.updateOptionLabels();
    });
    click('optSound', () => this.toggleSound());
    click('optMuteMusic', () => this.toggleMusic());

    for (const btn of this.dom.abilities.querySelectorAll('button')) {
      const action = btn.dataset.action;
      if (action === 'light') {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          audio.init();
          this.game.input.lightHeld = true;
          this.game.input.touchMode = true;
          this.game.action('light');
        });
        btn.addEventListener('pointerup', () => { this.game.input.lightHeld = false; });
        btn.addEventListener('pointerleave', () => { this.game.input.lightHeld = false; });
      } else {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          audio.init();
          this.game.action(action);
        });
      }
    }
    this.dom.perkList.addEventListener('click', (e) => {
      const card = e.target.closest('.upgrade-card');
      if (!card) return;
      audio.init();
      audio.click();
      this.game.chooseMutation(card.dataset.id);
    });
    this.dom.perkList.addEventListener('pointerdown', (e) => e.stopPropagation());
    // clicking backdrop of modals is intentionally not closing the run
    window.addEventListener('pointerdown', () => {
      audio.init();
      music.init();
      music.setMuted(audio.muted);
      if (this.game.phase === 'menu') music.playMenu();
    }, { once: true });
  }

  subscribe() {
    const g = this.game;
    g.on('run-start', () => this.onRunStart());
    g.on('feed', (text) => this.addFeed(text));
    g.on('toast', (t) => this.showToast(t.text, t.kind));
    g.on('flash', (f) => this.doFlash(f));
    g.on('achievement', (a) => this.showAch(a));
    g.on('pause', (on) => this.onPause(on));
    g.on('stash', (data) => this.openPerk(data));
    g.on('stash-close', () => this.dom.perk.classList.add('hidden'));
    g.on('end', (summary) => this.onEnd(summary));
    g.on('boss', (boss) => this.onBoss(boss));
    g.on('extraction', () => this.dom.hudSticker.textContent = 'ЭВАКУАЦИЯ');
    g.on('rage', (stage) => {
      if (stage >= 2) this.showToast(`FERAL · ${RAGE_STAGES[stage].name}`, 'evo');
    });
  }

  // ==== screens =============================================================
  showTitle() {
    this.dom.title.classList.remove('hidden');
    this.dom.hud.classList.add('hidden');
    for (const s of ['lore', 'home', 'help', 'perk', 'pause', 'end']) this.dom[s]?.classList.add('hidden');
    document.body.classList.remove('feral', 'psycho', 'paused', 'glitch');
    document.body.classList.add('menu');
    document.documentElement.style.setProperty('--tunnel', '0');
    document.documentElement.style.setProperty('--rage', '0');
    this.dom.feed.innerHTML = '';
    this.feedLines = [];
    this.refreshMeta();
  }

  startRun(mode, mapId) {
    this.closeMap();
    this.dom.title.classList.add('hidden');
    for (const s of ['lore', 'home', 'help', 'perk', 'pause', 'end']) this.dom[s]?.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');
    document.body.classList.remove('menu', 'paused');
    this.buildMapStrip();
    this.game.start(mode, mapId || 'warehouse');
  }

  onRunStart() {
    this.dom.title.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');
    for (const s of ['lore', 'home', 'help', 'perk', 'pause', 'end']) this.dom[s]?.classList.add('hidden');
    document.body.classList.remove('menu', 'paused', 'feral', 'psycho');
    this.feedLines = [];
    this.dom.feed.innerHTML = '';
    this.dom.hudMode.textContent = this.game.mode === 'prototype' ? 'PROTOTYPE' : this.game.map.short;
    this.dom.packBadge.classList.add('hidden');
    this.mutationSig = '';
    this.dom.bossBar.classList.add('hidden');
    this.showToast(this.game.mode === 'prototype' ? 'ПРОТОТИП · 5 МИНУТ · НЕ УМРИ' : `КАМПАНИЯ · ${this.game.map.name}`, 'info');
    this.updateHUD();
  }

  openScreen(name) {
    this.dom.title.classList.add('hidden');
    this.dom.hud.classList.add('hidden');
    for (const s of ['lore', 'home', 'help']) this.dom[s].classList.add('hidden');
    this.dom[name].classList.remove('hidden');
    document.body.classList.add('menu');
    if (name === 'home') this.refreshHome();
  }

  closeScreens() {
    for (const s of ['lore', 'home', 'help']) this.dom[s].classList.add('hidden');
    if (this.game.phase === 'menu') {
      this.dom.title.classList.remove('hidden');
      document.body.classList.add('menu');
      this.refreshMeta();
    }
  }

  onPause(on) {
    if (on) {
      if (this.game.phase === 'stash') return;
      this.hideToast();
      this.dom.pause.classList.remove('hidden');
      this.dom.perk.classList.add('hidden');
      document.body.classList.add('paused');
      this.fillPause();
    } else {
      this.dom.pause.classList.add('hidden');
      document.body.classList.remove('paused');
    }
  }

  openMap() {
    if (!this.game || this.game.phase !== 'play' || !this.game.large) return;
    if (this.mapOpen) return;
    this.mapOpen = true;
    this.dom.mapScreen.classList.remove('hidden');
    this.dom.hud.classList.add('hidden');
    document.body.classList.add('map-open');
    this.renderer.drawOverview(this.dom.mapCanvas, this.game);
  }

  closeMap() {
    if (!this.mapOpen) return;
    this.mapOpen = false;
    this.dom.mapScreen.classList.add('hidden');
    if (this.game.phase === 'play' || this.game.phase === 'paused' || this.game.phase === 'stash') {
      this.dom.hud.classList.remove('hidden');
    }
    document.body.classList.remove('map-open');
  }

  toggleMap() {
    if (this.mapOpen) this.closeMap();
    else this.openMap();
  }

  fillPause() {
    const g = this.game;
    const p = g.player;
    if (!p) return;
    this.dom.pauseStats.textContent = `${g.mode === 'prototype' ? 'ПРОТОТИП' : 'КАМПАНИЯ'} · ${g.mission ? `МИССИЯ «${g.mission.name}» ${g.mission.found}/${g.mission.total}` : g.objective} · УРОВЕНЬ ${p.level} · КОМБО ${p.combo}`;
    this.dom.pauseMutations.innerHTML = '';
    const entries = Object.entries(p.mutations);
    if (!entries.length) this.dom.pauseMutations.appendChild(el('span', 'chip info', 'ПОКА ПУСТО'));
    for (const [id, n] of entries) {
      const d = PERKS[id];
      if (!d) continue;
      const c = el('span', 'mut-chip');
      c.appendChild(el('span', '', d.icon));
      c.appendChild(el('b', '', `${d.name} ×${n}`));
      this.dom.pauseMutations.appendChild(c);
    }
    for (const id of p.evolutions) {
      const e = EVOLUTIONS.find((x) => x.id === id);
      if (!e) continue;
      const c = el('span', 'mut-chip evo');
      c.appendChild(el('span', '', e.icon));
      c.appendChild(el('b', '', e.name));
      this.dom.pauseMutations.appendChild(c);
    }
    this.dom.pauseBag.innerHTML = `СУМКА <b>${g.packs.length}</b>`;
    this.updateOptionLabels();
  }

  updateOptionLabels() {
    this.dom.optFog.textContent = `ТУМАН ВОЙНЫ: ${this.game.fogEnabled ? 'ВКЛ' : 'ВЫКЛ'}`;
    this.dom.optSound.textContent = `ЗВУК: ${audio.muted ? 'ВЫКЛ' : 'ВКЛ'}`;
    this.dom.optMuteMusic.textContent = `МУЗЫКА: ${this.musicOn ? 'ВКЛ' : 'ВЫКЛ'}`;
    this.dom.titleMute.textContent = `ЗВУК: ${audio.muted ? 'ВЫКЛ' : 'ВКЛ'}`;
  }

  toggleSound() {
    const m = audio.toggleMute();
    music.setMuted(m);
    this.updateOptionLabels();
    this.showToast(m ? 'ЗВУК ВЫКЛЮЧЕН' : 'ЗВУК ВКЛЮЧЁН', 'info');
  }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    audio.init();
    music.init();
    music.setEnabled(this.musicOn);
    this.updateOptionLabels();
  }

  // ==== events ==============================================================
  addFeed(text) {
    this.feedLines.push(text);
    while (this.feedLines.length > 5) this.feedLines.shift();
    this.dom.feed.innerHTML = '';
    for (const line of this.feedLines) {
      const div = el('div', 'line');
      div.textContent = line;
      this.dom.feed.appendChild(div);
    }
  }

  showToast(text, kind = 'info') {
    const t = this.dom.toast;
    t.textContent = text;
    t.className = 'toast ' + kind;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.add('hidden'), 2700);
  }

  hideToast() {
    clearTimeout(this.toastTimer);
    this.dom.toast.classList.add('hidden');
  }

  showAch(a) {
    if (!a) return;
    this.dom.achToastName.textContent = a.name;
    this.dom.achToast.classList.remove('hidden');
    clearTimeout(this.achTimer);
    this.achTimer = setTimeout(() => this.dom.achToast.classList.add('hidden'), 3200);
  }

  doFlash(f) {
    const elx = this.dom.flash;
    elx.style.background = rgba(f.color || '#ffffff', f.alpha ?? 0.2);
    elx.style.opacity = '1';
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { elx.style.opacity = '0'; }, 70);
  }

  onBoss(boss) {
    if (!boss) {
      this.dom.bossBar.classList.add('hidden');
      return;
    }
    this.dom.bossName.textContent = boss.name;
    this.dom.bossBar.classList.remove('hidden');
    this.showToast(`БОСС: ${boss.name}`, 'boss');
  }

  onEnd(summary) {
    this.closeMap();
    this.endSummary = summary;
    this.hideToast();
    this.dom.hud.classList.add('hidden');
    this.dom.perk.classList.add('hidden');
    this.dom.pause.classList.add('hidden');
    this.dom.bossBar.classList.add('hidden');
    this.dom.end.classList.remove('hidden');
    document.body.classList.remove('feral', 'psycho');
    document.body.classList.add('menu');
    document.documentElement.style.setProperty('--tunnel', '0');
    document.documentElement.style.setProperty('--rage', '0');
    const proto = summary.mode === 'prototype';
    this.dom.endKicker.textContent = summary.win ? 'СМЕНА ОКОНЧЕНА' : 'СИГНАЛ ПОТЕРЯН';
    this.dom.endTitle.textContent = summary.win
      ? (proto ? 'Склад выстоял.' : 'Эвакуация успешна.')
      : 'Последний кот упал.';
    this.dom.endSub.textContent = `${summary.mapName} · ${proto ? 'ПРОТОТИП · 5 МИНУТ' : 'КАМПАНИЯ'}`;
    if (summary.mission) {
      this.dom.endSub.textContent += ` · МИССИЯ ${summary.mission.found}/${summary.mission.total}`;
    }
    this.dom.endStats.innerHTML = '';
    const stats = [
      ['УБИЙСТВ', summary.kills],
      [proto ? 'СЧЁТ' : 'ВОЛНА', proto ? fmtNum(summary.score) : summary.wave],
      ['УРОВЕНЬ', summary.level],
      ['ВРЕМЯ', fmtTime(summary.time)],
      ['БОССОВ', summary.bosses],
      ['ПРИКОПОВ', summary.caches],
    ];
    for (const [label, value] of stats) {
      const d = el('div');
      d.appendChild(el('span', '', label));
      d.appendChild(el('b', '', String(value)));
      this.dom.endStats.appendChild(d);
    }
    if (proto) {
      const best = Math.max(meta.data.bestPrototype || 0, summary.score);
      this.dom.endPayout.textContent = `СЧЁТ: ${fmtNum(summary.score)} · ЛУЧШИЙ: ${fmtNum(best)} · РЫБКИ НЕ НАЧИСЛЯЮТСЯ`;
    } else {
      this.dom.endPayout.textContent = summary.win
        ? `РЫБКИ: +${summary.payout} · ПАКЕТЫ: +${summary.bonus} · БАНК: ${meta.data.fish}`
        : `РЫБКИ: +${summary.payout} (25%) · ПАКЕТЫ ПОТЕРЯНЫ · БАНК: ${meta.data.fish}`;
    }
    this.refreshMeta();
  }

  openPerk(data) {
    this.hideToast();
    this.dom.perk.classList.remove('hidden');
    this.dom.pause.classList.add('hidden');
    this.dom.perkLevel.textContent = data.level;
    this.dom.perkPack.textContent = data.count;
    this.dom.perkNote.textContent = data.safe
      ? 'БЕЗОПАСНАЯ ЗОНА · ИГРА ОСТАНОВЛЕНА ДЛЯ ЧТЕНИЯ'
      : 'ВЫБЕРИ ОДНО УСИЛЕНИЕ · ИГРА ПРИОСТАНОВЛЕНА';
    const list = this.dom.perkList;
    list.innerHTML = '';
    const p = this.game.player;
    data.offers.forEach((id, i) => {
      const def = PERKS[id];
      if (!def) return;
      const owned = p?.mutations?.[id] || 0;
      const card = el('button', 'upgrade-card');
      card.type = 'button';
      card.dataset.id = id;
      card.style.animationDelay = `${i * 55}ms`;
      const tag = el('span', 'upgrade-tag', `${def.tag}${owned ? ' · УЖЕ ' + owned : ''}`);
      const icon = el('span', 'upgrade-icon', def.icon);
      const name = el('strong', '', def.name);
      const desc = el('small', '', def.desc);
      card.appendChild(tag);
      card.appendChild(icon);
      card.appendChild(name);
      card.appendChild(desc);
      if (owned) card.appendChild(el('span', 'stack', `×${owned}`));
      list.appendChild(card);
    });
    const evoHints = EVOLUTIONS.filter((e) => !p?.evolutions?.has(e.id) && Object.entries(e.need).some(([k]) => data.offers.includes(k)));
    if (evoHints.length) {
      this.dom.perkNote.innerHTML = `ВЫБЕРИ ОДНО УСИЛЕНИЕ · <span class="evo-line">МОЖЕТ ОТКРЫТЬ ЭВОЛЮЦИЮ</span>`;
    }
  }

  // ==== HUD =================================================================
  tick(dt) {
    if (!this.game.player) return;
    if (this.game.phase !== 'play' && this.game.phase !== 'paused' && this.game.phase !== 'stash') return;
    this.hudT += dt;
    this.radarT += dt;
    if (this.hudT > 0.04) {
      this.hudT = 0;
      this.updateHUD();
    }
    if (this.radarT > 0.09) {
      this.radarT = 0;
      this.drawRadar();
    }
  }

  updateHUD() {
    const g = this.game;
    const p = g.player;
    if (!p) return;
    const d = this.dom;
    const hpPct = clamp(p.hp / p.maxHp, 0, 1) * 100;
    d.healthFill.style.width = hpPct + '%';
    d.healthGhost.style.width = clamp(p.hpShown / p.maxHp, 0, 1) * 100 + '%';
    d.healthText.textContent = Math.max(0, Math.ceil(p.hp));
    d.xpFill.style.width = clamp(p.xp / p.xpNeed, 0, 1) * 100 + '%';
    d.levelText.textContent = 'УР. ' + p.level;
    d.rageFill.style.width = clamp(p.rage, 0, 100) + '%';
    d.rageText.textContent = RAGE_STAGES[g.rageStage()].name;
    d.batteryFill.style.width = clamp(p.battery, 0, 100) + '%';
    d.batteryText.textContent = Math.round(p.battery);

    const proto = g.mode === 'prototype';
    d.clock.textContent = fmtTime(proto ? g.remaining : g.time);
    d.clockLabel.textContent = proto ? 'ДО ЭВАК.' : 'СМЕНА';
    d.objective.textContent = g.objective;
    d.waveLabel.textContent = proto
      ? `УГРОЗА ${Math.min(5, Math.floor(g.prototypeT / 60) + 1)}/5 · ${g.boss ? 'БОСС' : g.waveState === 'evac' ? 'ЭВАКУАЦИЯ' : 'ОХОТА'}`
      : g.waveState === 'evac'
        ? (g.extraction.open ? 'ЭВАКУАЦИЯ' : 'ИЩИ МЕТКИ')
        : g.waveState === 'clear' ? 'ПЕРЕДЫШКА' : `ВОЛНА ${g.wave}/8 · ${g.waveMod || ''}`;
    d.kills.textContent = String(g.kills).padStart(3, '0');
    d.hudMode.textContent = proto ? 'PROTOTYPE' : g.map.short;
    d.touchHint.style.display = g.input.touchMode ? 'none' : '';

    // combo
    const c = p.combo;
    d.comboWrap.style.opacity = c > 0 ? '1' : '0.34';
    d.comboMult.textContent = 'x' + g.comboMult().toFixed(1);
    d.comboName.textContent = c > 0 ? (g.comboName || 'КОМБО') : 'КОМБО';
    let prev = 0;
    let next = COMBO_TIERS[0].at;
    for (let i = 0; i < COMBO_TIERS.length; i++) {
      if (c >= COMBO_TIERS[i].at) { prev = COMBO_TIERS[i].at; next = COMBO_TIERS[i + 1]?.at || COMBO_TIERS[i].at; }
    }
    let fill = next > prev ? clamp((c - prev) / (next - prev), 0, 1) : 1;
    if (c >= COMBO_TIERS[COMBO_TIERS.length - 1].at) fill = 1;
    d.comboFill.style.width = fill * 100 + '%';
    const tier = COMBO_TIERS.findIndex((t) => c >= t.at);
    d.comboFill.style.background = tier >= 0 ? COMBO_TIERS[tier].color : 'var(--acid)';
    d.comboHint.textContent = c === 0
      ? 'ДЕРЖИ КОМБО'
      : c >= 5 ? `ДО x${next > c ? next : '∞'} · ${Math.ceil(p.comboT * 10) / 10}s` : 'КОМБО РАСТЁТ ОТ ПОПАДАНИЙ';

    // pack badge
    if (g.packs.length) {
      d.packBadge.classList.remove('hidden');
      d.packBadge.innerHTML = `СУМКА <b>${g.packs.length}</b> · E В БЕЗОПАСНОЙ ЗОНЕ`;
    } else d.packBadge.classList.add('hidden');

    // prompt
    if (g.prompt) {
      d.prompt.classList.remove('hidden');
      if (g.prompt.key) {
        d.promptKey.style.display = '';
        d.promptKey.textContent = g.prompt.key;
      } else d.promptKey.style.display = 'none';
      d.promptText.textContent = g.prompt.text;
      d.promptProgress.style.width = (g.prompt.progress ? g.prompt.progress * 100 : 0) + '%';
    } else d.prompt.classList.add('hidden');

    // status chips
    const chips = [];
    if (g.inSafe) chips.push(['В БЕЗОПАСНОСТИ', 'good']);
    if (p.valerianT > 0) chips.push([`ВАЛЕРИАНА ${Math.ceil(p.valerianT)}с`, 'good']);
    if (p.slowT > 0) chips.push(['ЗАМЕДЛЕН', 'bad']);
    if (p.poisonT > 0) chips.push(['ЯД', 'bad']);
    if (p.rageCrashT > 0) chips.push(['CRASH', 'bad']);
    if (p.hidden) chips.push(['ПРИКОП', 'info']);
    if (p.groomT > 0) chips.push(['ЛИЖЕТ РАНЫ', 'info']);
    if (p.flashlight) chips.push(['ФОНАРЬ', 'info']);
    if (p.shield > 0.5) chips.push([`ЩИТ ${Math.round(p.shield)}`, 'info']);
    const sig = chips.map((x) => x[0]).join('|');
    if (sig !== this.chipSig) {
      this.chipSig = sig;
      d.statusChips.innerHTML = '';
      for (const [text, kind] of chips) d.statusChips.appendChild(el('span', 'chip ' + kind, text));
    }

    // cooldowns
    this.setCd(d.cdLight, p.atkCd, 0.43);
    this.setCd(d.cdHeavy, p.heavyCd, 1.55);
    this.setCd(d.cdDash, p.dashCd, 2.35);
    this.setCd(d.cdHowl, p.howlCd, Math.max(4, 12 - (p.mutations.howl || 0)));
    this.setCd(d.cdBurrow, p.burrowCd, 22);
    this.setCd(d.cdGroom, p.groomCd, 20);
    this.setCd(d.cdFlash, p.battery < 100 && !p.flashlight ? (100 - p.battery) / 100 : 0, 1);
    this.setCd(d.cdBag, 0, 1);
    d.cdBag.style.height = g.packs.length ? '0%' : '100%';
    d.cdFlash.parentElement?.classList.toggle('active', p.flashlight);

    // mutations
    const sigM = JSON.stringify(p.mutations) + [...p.evolutions].join(',');
    if (sigM !== this.mutationSig) {
      this.mutationSig = sigM;
      d.mutationBar.innerHTML = '';
      for (const [id, n] of Object.entries(p.mutations)) {
        const def = PERKS[id];
        if (!def) continue;
        const chip = el('span', 'mut-chip');
        chip.title = def.name + ' — ' + def.desc;
        chip.appendChild(el('span', '', def.icon));
        chip.appendChild(el('b', '', `${n}`));
        d.mutationBar.appendChild(chip);
      }
      for (const id of p.evolutions) {
        const evo = EVOLUTIONS.find((e) => e.id === id);
        if (!evo) continue;
        const chip = el('span', 'mut-chip evo');
        chip.title = evo.name + ' — ' + evo.desc;
        chip.appendChild(el('span', '', evo.icon));
        chip.appendChild(el('b', '', evo.name));
        d.mutationBar.appendChild(chip);
      }
    }

    // boss
    if (g.boss && !g.boss.dead) {
      d.bossBar.classList.remove('hidden');
      d.bossFill.style.width = clamp(g.boss.hp / g.boss.maxHp, 0, 1) * 100 + '%';
      d.bossName.textContent = `${g.boss.name} · ФАЗА ${g.boss.phase}`;
    } else d.bossBar.classList.add('hidden');

    // rage / VHS body state
    const feral = p.rage >= 50;
    const psycho = p.rage >= 75;
    document.body.classList.toggle('feral', feral);
    document.body.classList.toggle('psycho', psycho);
    const tunnel = clamp((p.rage - 25) / 75 * 0.55 + (c / 30) * 0.18, 0, 0.75);
    document.documentElement.style.setProperty('--tunnel', tunnel.toFixed(3));
    document.documentElement.style.setProperty('--rage', clamp(p.rage / 100 * 0.55 + (p.rageCrashT > 0 ? 0.15 : 0), 0, 0.7).toFixed(3));
    if (g.glitch > 0.8) {
      const now = performance.now();
      if (now - this.lastGlitch > 380) {
        this.lastGlitch = now;
        document.body.classList.add('glitch');
        setTimeout(() => document.body.classList.remove('glitch'), 230);
      }
    }
    d.hudSticker.textContent = psycho ? 'FERAL / 047' : feral ? 'HUNT / 047' : g.map.sector + ' / 047';
    if (g.phase === 'play') document.body.classList.remove('paused');
  }

  setCd(node, remain, max) {
    if (!node) return;
    const k = remain > 0 ? clamp(remain / max, 0, 1) : 0;
    node.style.height = k * 100 + '%';
    node.parentElement?.classList.toggle('ready', k === 0);
  }

  drawRadar() {
    const g = this.game;
    const p = g.player;
    if (!p) return;
    const ctx = this.radarCtx;
    const W = 180;
    const R = 86;
    const worldW = g.world.w;
    const worldH = g.world.h;
    const s = W / Math.max(worldW, worldH);
    const ox = -worldW * s / 2;
    const oy = -worldH * s / 2;
    const toR = (x, y) => ({ x: ox + x * s, y: oy + y * s });
    const range = 460 * (1 + 0.25 * (p.mutations.whiskers || 0));

    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.translate(W / 2, W / 2);
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(3,9,7,0.86)';
    ctx.fillRect(-W / 2, -W / 2, W, W);

    const ex = this.renderer.explored;
    if (ex) {
      ctx.globalAlpha = 0.28;
      ctx.drawImage(ex, ox, oy, worldW * s, worldH * s);
      ctx.globalAlpha = 1;
    }

    // walls
    ctx.strokeStyle = 'rgba(150,172,158,0.5)';
    ctx.lineWidth = 1.2;
    for (const w of g.walls || []) {
      const a = toR(w.x1, w.y1);
      const b = toR(w.x2, w.y2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // sweep
    const sweep = (this.renderer.time * 2.2) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(216,255,85,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(sweep) * R, Math.sin(sweep) * R);
    ctx.stroke();

    // safe pockets and extraction
    for (const sz of g.safeZones) {
      const q = toR(sz.x, sz.y);
      ctx.strokeStyle = 'rgba(125,255,156,0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 4, 0, TAU);
      ctx.stroke();
    }
    const eq = toR(g.extract.x, g.extract.y);
    ctx.strokeStyle = g.extraction.open ? '#ffd24a' : 'rgba(255,210,74,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(eq.x, eq.y, 6, 0, TAU);
    ctx.stroke();

    // mission markers
    if (g.mission && !g.mission.complete) {
      for (const m of g.mission.markers) {
        if (m.taken) continue;
        const q = toR(m.x, m.y);
        ctx.fillStyle = '#ffd24a';
        ctx.beginPath();
        ctx.moveTo(q.x, q.y - 5);
        ctx.lineTo(q.x + 4, q.y);
        ctx.lineTo(q.x, q.y + 5);
        ctx.lineTo(q.x - 4, q.y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // caches within the radar range
    for (const c of g.caches) {
      if (c.dug) continue;
      if (dist(c.x, c.y, p.x, p.y) > range) continue;
      const q = toR(c.x, c.y);
      ctx.fillStyle = 'rgba(216,255,85,0.55)';
      ctx.fillRect(q.x - 1.5, q.y - 1.5, 3, 3);
    }

    // enemies
    for (const e of g.enemies) {
      if (e.dead) continue;
      if (dist(e.x, e.y, p.x, p.y) > range && !e.boss) continue;
      const q = toR(e.x, e.y);
      ctx.fillStyle = e.boss ? '#ff3d5a' : e.elite ? '#ffd24a' : '#ff5d48';
      const r = e.boss ? 4 : e.elite ? 3 : 2;
      ctx.beginPath();
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // player
    const pq = toR(p.x, p.y);
    ctx.save();
    ctx.translate(pq.x, pq.y);
    ctx.rotate(p.aim + Math.PI / 2);
    ctx.fillStyle = '#d8ff55';
    ctx.shadowColor = '#d8ff55';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // ring
    ctx.strokeStyle = g.isFeral ? 'rgba(255,93,72,0.8)' : 'rgba(216,255,85,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(216,255,85,0.14)';
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, R - 5, 0, Math.PI * 2);
    ctx.stroke();
    if (this.dom.radarRange) this.dom.radarRange.textContent = 'R ' + Math.round(range);
  }

  // ==== meta ================================================================
  refreshMeta() {
    const bestProto = meta.data.bestPrototype || 0;
    let bestRec = null;
    for (const m of MAPS) {
      const r = meta.data.records[m.id];
      if (!r) continue;
      if (!bestRec || (r.bestWave || 0) > (bestRec.bestWave || 0)) bestRec = { ...r, map: m };
    }
    if (bestProto && (!bestRec || bestProto > (bestRec.score || 0))) {
      this.dom.bestLine.textContent = `ПРОТОТИП: ${fmtNum(bestProto)} ОЧКОВ`;
    } else if (bestRec) {
      this.dom.bestLine.textContent = `${bestRec.map.short} · ВОЛНА ${bestRec.bestWave || 0} · ${bestRec.bestKills || 0} УБИЙСТВ`;
    } else {
      this.dom.bestLine.textContent = 'ЛУЧШИЙ ЗАБЕГ: —';
    }
    this.buildMapStrip();
    if (!this.dom.home.classList.contains('hidden')) this.refreshHome();
  }

  refreshHome() {
    const d = this.dom;
    d.fishBalance.textContent = fmtNum(meta.data.fish);
    d.runCount.textContent = meta.data.stats.runs || 0;
    d.killTotal.textContent = fmtNum(meta.data.stats.kills || 0);
    // upgrades
    d.upgradeListHome.innerHTML = '';
    for (const u of META_UPGRADES) {
      const lvl = meta.perm(u.id);
      const cost = meta.cost(u.id);
      const row = el('div', 'home-upgrade');
      const copy = el('div', 'u-copy');
      copy.appendChild(el('strong', '', u.name));
      copy.appendChild(el('small', '', u.desc));
      row.appendChild(copy);
      const pips = el('div', 'pips');
      for (let i = 0; i < u.max; i++) pips.appendChild(el('span', 'pip' + (i < lvl ? ' on' : '')));
      row.appendChild(pips);
      const b = el('button', 'buy-button', lvl >= u.max ? 'MAX' : `${cost} РЫБ`);
      b.type = 'button';
      b.disabled = lvl >= u.max || meta.data.fish < cost;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        audio.init();
        if (meta.buy(u.id)) {
          audio.level();
          this.refreshHome();
          this.showToast(`КУПЛЕНО: ${u.name}`, 'mutation');
        } else {
          this.showToast('НЕ ХВАТАЕТ РЫБКИ', 'boss');
        }
      });
      row.appendChild(b);
      d.upgradeListHome.appendChild(row);
    }
    // records
    d.recordList.innerHTML = '';
    for (const m of MAPS) {
      const r = meta.data.records[m.id];
      const row = el('div', 'record-row');
      const left = el('span', '', m.short);
      const right = el('b', '', r ? `ВОЛНА ${r.bestWave || 0} · ${r.bestKills || 0} УБ.` : '—');
      row.appendChild(left);
      row.appendChild(right);
      d.recordList.appendChild(row);
    }
    // achievements
    const got = meta.data.achievements.length;
    d.achCount.textContent = `${got}/${ACHIEVEMENTS.length}`;
    d.achList.innerHTML = '';
    for (const a of ACHIEVEMENTS) {
      const n = el('div', 'ach' + (meta.hasAch(a.id) ? ' got' : ''), a.name);
      n.title = a.desc;
      d.achList.appendChild(n);
    }
  }
}
