import { store, save } from './utils.js';
import { META_UPGRADES, ACH_BY_ID, MAPS } from './config.js';

const KEY = 'catcore2d.meta.v1';

function fresh() {
  return {
    fish: 0,
    upgrades: Object.fromEntries(META_UPGRADES.map((u) => [u.id, 0])),
    records: {},
    achievements: [],
    visited: [],
    stats: { runs: 0, kills: 0, bestScore: 0 },
    bestPrototype: 0,
  };
}

class Meta {
  constructor() {
    this.data = store(KEY, null) || fresh();
    // migrate older shapes
    this.data.upgrades = { ...fresh().upgrades, ...(this.data.upgrades || {}) };
    this.data.records = this.data.records || {};
    this.data.achievements = this.data.achievements || [];
    this.data.visited = this.data.visited || [];
    this.data.stats = { runs: 0, kills: 0, bestScore: 0, ...(this.data.stats || {}) };
  }

  save() {
    save(KEY, this.data);
  }

  perm(id) {
    return this.data.upgrades[id] || 0;
  }

  cost(id) {
    const def = META_UPGRADES.find((u) => u.id === id);
    const lvl = this.perm(id);
    return Math.round(def.cost * Math.pow(1.75, lvl));
  }

  buy(id) {
    const def = META_UPGRADES.find((u) => u.id === id);
    if (!def) return false;
    const lvl = this.perm(id);
    if (lvl >= def.max) return false;
    const cost = this.cost(id);
    if (this.data.fish < cost) return false;
    this.data.fish -= cost;
    this.data.upgrades[id] = lvl + 1;
    this.save();
    return true;
  }

  bank(amount) {
    amount = Math.max(0, Math.round(amount));
    this.data.fish += amount;
    this.save();
    return amount;
  }

  unlock(id) {
    if (!ACH_BY_ID[id] || this.data.achievements.includes(id)) return null;
    this.data.achievements.push(id);
    this.save();
    return ACH_BY_ID[id];
  }

  hasAch(id) {
    return this.data.achievements.includes(id);
  }

  visit(mapId) {
    if (!this.data.visited.includes(mapId)) {
      this.data.visited.push(mapId);
      this.save();
      return true;
    }
    return false;
  }

  allMapsVisited() {
    return MAPS.every((m) => this.data.visited.includes(m.id));
  }

  record(mapId, result) {
    const old = this.data.records[mapId] || {};
    const next = {
      bestWave: Math.max(old.bestWave || 0, result.wave || 0),
      bestKills: Math.max(old.bestKills || 0, result.kills || 0),
      bestTime: Math.max(old.bestTime || 0, result.time || 0),
      bestLevel: Math.max(old.bestLevel || 0, result.level || 0),
      extracted: Boolean(old.extracted || result.extracted),
    };
    this.data.records[mapId] = next;
    this.data.stats.runs += 1;
    this.data.stats.kills += result.kills || 0;
    this.data.stats.bestScore = Math.max(this.data.stats.bestScore || 0, result.score || 0);
    this.save();
    return next;
  }

  recordPrototype(result) {
    this.data.bestPrototype = Math.max(this.data.bestPrototype || 0, result.score || 0);
    this.data.stats.runs += 1;
    this.data.stats.kills += result.kills || 0;
    this.save();
  }
}

export const meta = new Meta();
