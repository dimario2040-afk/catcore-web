// CAT CORE 2D — data layer. One file to tune balance, maps, roles and perks.
export const STAGE = { w: 1200, h: 800 };
export const TAU = Math.PI * 2;

export const RAGE_STAGES = [
  { at: 0, name: 'CALM', color: '#9fb59a' },
  { at: 25, name: 'HUNT', color: '#d8ff55' },
  { at: 50, name: 'FERAL', color: '#ffd24a' },
  { at: 75, name: 'PSYCHO', color: '#ff7a3d' },
  { at: 100, name: 'CAT GOD', color: '#ff3d5a' },
];

export const COMBO_TIERS = [
  { at: 5, name: 'ТРЯСКА', color: '#d8ff55' },
  { at: 10, name: 'МЯСОРУБКА', color: '#ffd24a' },
  { at: 20, name: 'КОШАЧИЙ БОГ', color: '#ff5d48' },
  { at: 30, name: 'ЗАПРЕЩЁННАЯ ИГРА', color: '#ff3d9a' },
];

// Ten core perks (prototype set). Campaign adds six more.
export const PERKS = {
  blood: {
    icon: '✦', name: 'КРОВАВЫЕ КОГТИ', desc: '+20% урона когтями за стак', tag: 'УРОН',
    max: 3, apply: 'dmg', campaignOnly: false,
  },
  fast: {
    icon: '⌁', name: 'БЫСТРЫЕ ЛАПЫ', desc: '+15% скорости атаки за стак', tag: 'АТАКА',
    max: 3, campaignOnly: false,
  },
  swift: {
    icon: '↗', name: 'КОШАЧЬЯ ПРЫТЬ', desc: '+12% скорости бега за стак', tag: 'БЕГ',
    max: 3, campaignOnly: false,
  },
  hide: {
    icon: '▰', name: 'ТОЛСТАЯ ШКУРА', desc: '+15 макс. HP и лечение', tag: 'HP',
    max: 3, campaignOnly: false,
  },
  vamp: {
    icon: '☽', name: 'ВАМПИРИЗМ', desc: '+2 HP за каждый удар', tag: 'ВАМПИРИЗМ',
    max: 3, campaignOnly: false,
  },
  crit: {
    icon: '✸', name: 'КРИТИЧЕСКИЙ УДАР', desc: '+10% шанс крита ×2', tag: 'КРИТ',
    max: 3, campaignOnly: false,
  },
  reach: {
    icon: '⟿', name: 'ДЛИННЫЕ КОГТИ', desc: '+14% дальности когтей', tag: 'РАДИУС',
    max: 3, campaignOnly: false,
  },
  nose: {
    icon: '✧', name: 'ХИЩНЫЙ НЮХ', desc: '+20% опыта', tag: 'ОПЫТ',
    max: 3, campaignOnly: false,
  },
  berserk: {
    icon: '⚡', name: 'БЕРСЕРК', desc: '+10% урона и +10% скорости атаки', tag: 'ЯРОСТЬ',
    max: 3, campaignOnly: false,
  },
  nine: {
    icon: '♥', name: 'ДЕВЯТЬ ЖИЗНЕЙ', desc: 'Одна смертельная атака оставляет 1 HP', tag: 'ЖИЗНЬ',
    max: 2, campaignOnly: false,
  },

  // campaign extras
  howl: {
    icon: '♆', name: 'ВОЙ ПРЕДКОВ', desc: 'Вой: +30% урона, −1 сек КД', tag: 'ВОЙ',
    max: 3, campaignOnly: true,
  },
  wide: {
    icon: '◎', name: 'ШИРОКИЙ ВОЙ', desc: 'Вой: +55 пикселей радиуса', tag: 'ВОЙ',
    max: 3, campaignOnly: true,
  },
  companion: {
    icon: '●', name: 'СКЛАДСКОЙ КОТ', desc: '+1 союзный кот', tag: 'СТАЯ',
    max: 2, campaignOnly: true,
  },
  armor: {
    icon: '⬢', name: 'ШЕРСТЯНОЙ ПАНЦИРЬ', desc: '−12% получаемого урона', tag: 'БРОНЯ',
    max: 3, campaignOnly: true,
  },
  adrenaline: {
    icon: '♨', name: 'АДРЕНАЛИН', desc: 'Лечит 30 HP, +5% скорости', tag: 'ЛЕЧЕНИЕ',
    max: 3, campaignOnly: true,
  },
  whiskers: {
    icon: '⌖', name: 'УСЫ-РАДАР', desc: '+25% радиуса обзора и радара', tag: 'ЧУТЬЁ',
    max: 3, campaignOnly: true,
  },
};

export const EVOLUTIONS = [
  {
    id: 'godcat', name: 'БОГ КОШЕК', icon: '☠',
    need: { blood: 3, berserk: 2 },
    desc: '+35% урона. Ярость остывает на 40% медленнее.',
    color: '#ff3d5a',
  },
  {
    id: 'storm', name: 'ШТОРМ КОГТЕЙ', icon: '≋',
    need: { fast: 3, reach: 2 },
    desc: '30% шанс эхо-удара. +30 к дальности когтей.',
    color: '#d8ff55',
  },
  {
    id: 'vampire', name: 'ПИЯВКА', icon: '☾',
    need: { vamp: 3, hide: 2 },
    desc: 'Вампиризм ×2. Излишек лечения уходит в щит.',
    color: '#ff7a3d',
  },
  {
    id: 'king', name: 'КОРОЛЬ СКЛАДА', icon: '♛',
    need: { companion: 2, nine: 2 },
    desc: '+1 союзник. Союзники бьют на 50% сильнее.',
    color: '#ffd24a',
  },
];

// species — body and base stats. role — combat brain. mods — extra layers.
export const SPECIES = {
  mouse: { hp: 12, speed: 128, dmg: 5, radius: 9, xp: 3, name: 'МЫШЬ', fur: '#a89a82' },
  rat: { hp: 28, speed: 108, dmg: 8, radius: 12, xp: 5, name: 'КРЫСА', fur: '#817461' },
  squirrel: { hp: 20, speed: 138, dmg: 6, radius: 11, xp: 6, name: 'БЕЛКА', fur: '#b7774f' },
  beaver: { hp: 78, speed: 68, dmg: 14, radius: 18, xp: 11, name: 'БОБЁР', fur: '#7d5a3c' },
  marten: { hp: 32, speed: 156, dmg: 10, radius: 13, xp: 8, name: 'КУНИЦА', fur: '#8a6a45' },
  dog: { hp: 96, speed: 112, dmg: 16, radius: 21, xp: 15, name: 'ПЁС', fur: '#a87a55' },
  cat: { hp: 52, speed: 128, dmg: 11, radius: 16, xp: 11, name: 'КОТ', fur: '#5d6a5e' },
  alpha: { hp: 620, speed: 92, dmg: 26, radius: 38, xp: 70, name: 'АЛЬФА', fur: '#c08a5c' },
  ratking: { hp: 760, speed: 76, dmg: 24, radius: 42, xp: 80, name: 'КРЫСИНЫЙ КОРОЛЬ', fur: '#6f6250' },
  martenmat: { hp: 680, speed: 120, dmg: 22, radius: 34, xp: 75, name: 'МАТРИАРХ', fur: '#7d5b38' },
};

export const ROLES = {
  swarm: { name: 'SWARM', hp: 0.7, speed: 1.12, dmg: 0.72, marker: '⋯', color: '#d8ff55' },
  chaser: { name: 'CHASER', hp: 1.0, speed: 1.28, dmg: 1.05, marker: '»', color: '#ffd24a' },
  tank: { name: 'TANK', hp: 2.7, speed: 0.6, dmg: 1.3, radius: 1.28, marker: '⬣', color: '#ff9a3d' },
  ambusher: { name: 'AMBUSHER', hp: 1.1, speed: 1.18, dmg: 1.55, marker: '⌄', color: '#b48cff' },
  runner: { name: 'RUNNER', hp: 0.8, speed: 1.4, dmg: 0.7, marker: '↭', color: '#7de8ff' },
  ranged: { name: 'RANGED', hp: 0.8, speed: 0.92, dmg: 1.0, marker: '◇', color: '#ff7ab8' },
  support: { name: 'SUPPORT', hp: 1.2, speed: 0.92, dmg: 0.6, marker: '+', color: '#7dff9c' },
  controller: { name: 'CONTROLLER', hp: 1.1, speed: 0.9, dmg: 0.55, marker: '✳', color: '#c78cff' },
};

export const MODS = {
  armored: { name: 'БРОНИРОВАННЫЙ', hp: 1.2, armor: 0.32, color: '#9fdcff' },
  frenzied: { name: 'БЕШЕНЫЙ', hp: 0.8, speed: 1.38, dmg: 1.1, color: '#ff5d48' },
  venomous: { name: 'ЯДОВИТЫЙ', hp: 0.95, poison: true, color: '#8cff5d' },
  vampiric: { name: 'ВАМПИР', hp: 1.1, lifesteal: true, color: '#ff5d9a' },
  shielded: { name: 'ЩИТ', hp: 1.0, shield: 0.4, color: '#7de8ff' },
  unstable: { name: 'НЕСТАБИЛЬНЫЙ', hp: 0.9, explode: true, color: '#ffb03d' },
  giant: { name: 'ГИГАНТ', hp: 1.7, speed: 0.82, dmg: 1.2, radius: 1.35, color: '#ff9a3d' },
};

const L = (x, y, r, color) => ({ x, y, r, color });

export const MAPS = [
  {
    id: 'warehouse',
    name: 'СКЛАД «КОСТОЧКА»',
    short: 'СКЛАД',
    sector: 'СЕКТОР 2',
    file: 'art/warehouse.png',
    accent: '#d8ff55',
    diff: 1.0,
    bounds: { x1: 120, y1: 210, x2: 1080, y2: 735 },
    safe: { x: 600, y: 655 },
    extract: { x: 600, y: 655 },
    spawn: { x: 600, y: 655 },
    boss: { species: 'alpha', name: 'ПЁС «АЛЬФА ПАКТ»', role: 'boss' },
    lights: [L(220, 290, 150, '#ffb36b'), L(980, 300, 160, '#ff7a5a'), L(600, 245, 190, '#c9ffe0')],
    obstacles: [
      { x: 175, y: 350, r: 34, type: 'crate' }, { x: 245, y: 285, r: 30, type: 'crate' },
      { x: 335, y: 245, r: 26, type: 'crate' }, { x: 1010, y: 350, r: 34, type: 'crate' },
      { x: 940, y: 285, r: 30, type: 'crate' }, { x: 850, y: 245, r: 26, type: 'crate' },
      { x: 150, y: 560, r: 40, type: 'crate' }, { x: 1050, y: 560, r: 40, type: 'crate' },
      { x: 245, y: 620, r: 30, type: 'crate' }, { x: 955, y: 620, r: 30, type: 'crate' },
      { x: 390, y: 420, r: 20, type: 'barrel' }, { x: 810, y: 470, r: 20, type: 'barrel' },
    ],
    zones: [],
    caches: [{ x: 170, y: 470 }, { x: 1040, y: 470 }, { x: 360, y: 690 }, { x: 850, y: 690 }],
    supplies: [
      { x: 260, y: 450, kind: 'milk' }, { x: 950, y: 450, kind: 'milk' },
      { x: 420, y: 290, kind: 'valerian' }, { x: 790, y: 290, kind: 'valerian' },
    ],
    graffiti: [
      { x: 420, y: 330, text: 'МЯУ', rot: -0.16, size: 44, color: '#d8ff55' },
      { x: 840, y: 640, text: '9 ЖИЗНЕЙ', rot: 0.1, size: 26, color: '#ff5d48' },
      { x: 300, y: 610, text: 'НЕ КОРМИТЬ', rot: -0.06, size: 20, color: '#c9ffe0' },
    ],
    intro: [
      'ЦЕНТР » Барсик, запись с ошейника идёт. Грызуны и псы — на складе. Работай когтями.',
      'ЦЕНТР » Восемь волн, потом эвакуация. Не подставляй спину: тут пахнет псом.',
    ],
    lore: 'Склад «Косточка» — первая точка побега. Корм закончился, крысы объявили войну.',
  },
  {
    id: 'garden',
    name: 'САД «ВИШНЁВЫЙ»',
    short: 'САД',
    sector: 'СЕКТОР 4',
    file: 'art/garden.png',
    accent: '#9dff9a',
    diff: 1.08,
    bounds: { x1: 120, y1: 210, x2: 1080, y2: 725 },
    safe: { x: 600, y: 665 },
    extract: { x: 600, y: 665 },
    spawn: { x: 600, y: 665 },
    boss: { species: 'martenmat', name: 'МАТРИАРХ КУНИЦ', role: 'boss' },
    lights: [L(300, 330, 170, '#9dff9a'), L(900, 340, 170, '#ffd24a'), L(600, 250, 200, '#d8ff55')],
    obstacles: [
      { x: 185, y: 360, r: 44, type: 'tree' }, { x: 300, y: 280, r: 38, type: 'tree' },
      { x: 1010, y: 360, r: 44, type: 'tree' }, { x: 900, y: 280, r: 38, type: 'tree' },
      { x: 235, y: 610, r: 42, type: 'hedge' }, { x: 965, y: 610, r: 42, type: 'hedge' },
      { x: 410, y: 700, r: 28, type: 'hedge' }, { x: 790, y: 700, r: 28, type: 'hedge' },
      { x: 600, y: 432, r: 58, type: 'fountain' },
    ],
    zones: [{ x: 390, y: 455, r: 105, type: 'slow', name: 'ПРУД' }],
    caches: [{ x: 175, y: 480 }, { x: 1025, y: 480 }, { x: 340, y: 690 }, { x: 860, y: 690 }],
    supplies: [
      { x: 245, y: 500, kind: 'milk' }, { x: 955, y: 500, kind: 'milk' },
      { x: 445, y: 300, kind: 'valerian' }, { x: 755, y: 300, kind: 'valerian' },
    ],
    graffiti: [
      { x: 500, y: 350, text: 'САД ВЫРЕЗАННЫХ', rot: -0.08, size: 24, color: '#9dff9a' },
      { x: 780, y: 650, text: 'МЯУ-МЯУ', rot: 0.12, size: 30, color: '#ff5d9a' },
      { x: 275, y: 540, text: 'НЕ ЕШЬ ЦВЕТЫ', rot: -0.14, size: 18, color: '#ffd24a' },
    ],
    intro: [
      'ЦЕНТР » Сад «Вишнёвый», сектор 4. Фонари горят, но куницы уже на тропе.',
      'ЦЕНТР » В пруду вязко, за кустами — засады. Смотри в оба.',
    ],
    lore: 'Сад вырезанных людей. Вишни цветут круглый год — если им подлить немного крови.',
  },
  {
    id: 'aztec',
    name: 'САД «АЦТЕК»',
    short: 'АЦТЕК',
    sector: 'СЕКТОР 5',
    file: 'art/aztec.png',
    accent: '#ffc45d',
    diff: 1.16,
    bounds: { x1: 140, y1: 240, x2: 1060, y2: 735 },
    safe: { x: 600, y: 665 },
    extract: { x: 600, y: 665 },
    spawn: { x: 600, y: 665 },
    boss: { species: 'ratking', name: 'КУКУЛЬКАН-КРЫСА', role: 'boss' },
    lights: [L(260, 330, 160, '#ffb03d'), L(940, 330, 160, '#ff7a3d'), L(600, 260, 190, '#ffd24a')],
    obstacles: [
      { x: 600, y: 360, r: 120, type: 'stone', hidden: true },
      { x: 220, y: 390, r: 36, type: 'pillar' }, { x: 980, y: 390, r: 36, type: 'pillar' },
      { x: 220, y: 580, r: 36, type: 'pillar' }, { x: 980, y: 580, r: 36, type: 'pillar' },
      { x: 360, y: 520, r: 26, type: 'stone' }, { x: 840, y: 520, r: 26, type: 'stone' },
      { x: 420, y: 690, r: 24, type: 'brazier' }, { x: 780, y: 690, r: 24, type: 'brazier' },
    ],
    zones: [
      { x: 270, y: 330, r: 52, type: 'damage', name: 'ЖАР' },
      { x: 930, y: 330, r: 52, type: 'damage', name: 'ЖАР' },
    ],
    caches: [{ x: 165, y: 500 }, { x: 1035, y: 500 }, { x: 330, y: 690 }, { x: 870, y: 690 }],
    supplies: [
      { x: 300, y: 500, kind: 'milk' }, { x: 900, y: 500, kind: 'milk' },
      { x: 470, y: 300, kind: 'valerian' }, { x: 730, y: 300, kind: 'valerian' },
    ],
    graffiti: [
      { x: 455, y: 615, text: 'КУКУЛЬКАН ЖДЁТ', rot: -0.05, size: 22, color: '#ffc45d' },
      { x: 690, y: 690, text: 'МЯУ', rot: 0.15, size: 38, color: '#ff5d48' },
      { x: 300, y: 430, text: 'КРОВЬ ЗА КОРМ', rot: -0.2, size: 18, color: '#d8ff55' },
    ],
    intro: [
      'ЦЕНТР » Сад «Ацтек», сектор 5. Каменная пирамида, лианы и узкие тропы.',
      'ЦЕНТР » Куницы идут по верхним ярусам. Здесь не любят чужих котов.',
    ],
    lore: 'Вырезанный город. Пирамида сложена из вырезанных вещей, а на алтаре всегда свежая рыба.',
  },
  {
    id: 'beach',
    name: 'ПЛЯЖ «ДАСТ»',
    short: 'ПЛЯЖ',
    sector: 'СЕКТОР 6',
    file: 'art/beach.png',
    accent: '#7de8ff',
    diff: 1.05,
    bounds: { x1: 130, y1: 330, x2: 1070, y2: 735 },
    safe: { x: 600, y: 665 },
    extract: { x: 600, y: 665 },
    spawn: { x: 600, y: 665 },
    boss: { species: 'dog', name: 'ПЁС-ЛОВЕЦ', role: 'boss' },
    lights: [L(300, 350, 160, '#7de8ff'), L(900, 350, 160, '#ff8a5d'), L(600, 270, 210, '#cfefff')],
    obstacles: [
      { x: 690, y: 470, r: 170, type: 'stone', hidden: true },
      { x: 180, y: 360, r: 34, type: 'palm' }, { x: 1020, y: 360, r: 34, type: 'palm' },
      { x: 320, y: 370, r: 42, type: 'rock' }, { x: 880, y: 370, r: 42, type: 'rock' },
      { x: 240, y: 600, r: 30, type: 'umbrella' }, { x: 960, y: 600, r: 30, type: 'umbrella' },
      { x: 760, y: 470, r: 24, type: 'barrel' }, { x: 440, y: 470, r: 24, type: 'barrel' },
    ],
    zones: [{ x: 600, y: 210, r: 130, type: 'damage', name: 'МОРЕ' }],
    caches: [{ x: 160, y: 500 }, { x: 1040, y: 500 }, { x: 360, y: 695 }, { x: 840, y: 695 }],
    supplies: [
      { x: 280, y: 500, kind: 'milk' }, { x: 970, y: 500, kind: 'milk' },
      { x: 230, y: 360, kind: 'valerian' }, { x: 970, y: 360, kind: 'valerian' },
    ],
    graffiti: [
      { x: 420, y: 650, text: 'ДАСТ 2', rot: -0.1, size: 34, color: '#7de8ff' },
      { x: 740, y: 620, text: 'СОЛЬ В ГЛАЗА', rot: 0.08, size: 20, color: '#ff8a5d' },
      { x: 320, y: 545, text: 'МЯУ', rot: -0.22, size: 30, color: '#d8ff55' },
    ],
    intro: [
      'ЦЕНТР » Пляж «Даст», сектор 6. Песок, доски, причал и тень под навесом.',
      'ЦЕНТР » Здесь пахнет солью и псами. Море не любит котов — не заходи.',
    ],
    lore: 'Пляж «Даст» — четвёртая смена Барсика. Тут он впервые попробовал солёную рыбу и солёную кровь.',
  },
  {
    id: 'roof',
    name: 'КРЫША «НЕОН»',
    short: 'КРЫША',
    sector: 'СЕКТОР 7',
    file: 'art/roof.png',
    accent: '#ff5dd2',
    diff: 1.18,
    bounds: { x1: 140, y1: 250, x2: 1060, y2: 735 },
    safe: { x: 600, y: 665 },
    extract: { x: 600, y: 665 },
    spawn: { x: 600, y: 665 },
    boss: { species: 'cat', name: 'КОТ-ХИЩНИК «РЕЗАК»', role: 'boss' },
    lights: [L(250, 330, 160, '#ff5dd2'), L(950, 330, 160, '#7de8ff'), L(600, 260, 200, '#d8ff55')],
    obstacles: [
      { x: 230, y: 350, r: 38, type: 'ac' }, { x: 970, y: 350, r: 38, type: 'ac' },
      { x: 400, y: 300, r: 30, type: 'ac' }, { x: 800, y: 300, r: 30, type: 'ac' },
      { x: 250, y: 600, r: 30, type: 'vent' }, { x: 950, y: 600, r: 30, type: 'vent' },
      { x: 600, y: 470, r: 34, type: 'dish' },
    ],
    zones: [
      { x: 470, y: 560, r: 55, type: 'slow', name: 'ЛУЖА' },
      { x: 740, y: 420, r: 45, type: 'slow', name: 'ЛУЖА' },
    ],
    caches: [{ x: 165, y: 500 }, { x: 1035, y: 500 }, { x: 340, y: 690 }, { x: 860, y: 690 }],
    supplies: [
      { x: 300, y: 500, kind: 'milk' }, { x: 900, y: 500, kind: 'milk' },
      { x: 470, y: 300, kind: 'valerian' }, { x: 730, y: 300, kind: 'valerian' },
    ],
    graffiti: [
      { x: 460, y: 620, text: 'БАЛАШИХА', rot: -0.09, size: 30, color: '#ff5dd2' },
      { x: 720, y: 690, text: 'НЕ СПАТЬ', rot: 0.11, size: 20, color: '#7de8ff' },
      { x: 340, y: 445, text: 'VHS', rot: -0.2, size: 42, color: '#d8ff55' },
    ],
    intro: [
      'ЦЕНТР » Крыша «Неон», сектор 7. Внизу — вырезанный город, наверху — только коты.',
      'ЦЕНТР » Не подходи к краю. И не смотри в неон слишком долго.',
    ],
    lore: 'Вырезанный город сверху похож на плату. Кто-то выпаял из него всех людей и оставил котов.',
  },
  {
    id: 'metro',
    name: 'МЕТРО «ГЛУБИНА»',
    short: 'МЕТРО',
    sector: 'СЕКТОР 8',
    file: 'art/metro.png',
    accent: '#8cff5d',
    diff: 1.22,
    bounds: { x1: 150, y1: 300, x2: 1050, y2: 735 },
    safe: { x: 600, y: 675 },
    extract: { x: 600, y: 675 },
    spawn: { x: 600, y: 675 },
    boss: { species: 'ratking', name: 'КРЫСИНЫЙ КОРОЛЬ', role: 'boss' },
    lights: [L(260, 380, 150, '#8cff5d'), L(940, 380, 150, '#7de8ff'), L(600, 330, 170, '#d8ff55')],
    obstacles: [
      { x: 220, y: 430, r: 34, type: 'pillar' }, { x: 980, y: 430, r: 34, type: 'pillar' },
      { x: 220, y: 610, r: 34, type: 'pillar' }, { x: 980, y: 610, r: 34, type: 'pillar' },
      { x: 600, y: 430, r: 40, type: 'pillar' },
      { x: 380, y: 690, r: 28, type: 'bench' }, { x: 820, y: 690, r: 28, type: 'bench' },
    ],
    zones: [{ x: 600, y: 260, r: 110, type: 'damage', name: 'ПУТИ' }],
    caches: [{ x: 165, y: 520 }, { x: 1035, y: 520 }, { x: 340, y: 690 }, { x: 860, y: 690 }],
    supplies: [
      { x: 300, y: 520, kind: 'milk' }, { x: 900, y: 520, kind: 'milk' },
      { x: 470, y: 350, kind: 'valerian' }, { x: 730, y: 350, kind: 'valerian' },
    ],
    graffiti: [
      { x: 450, y: 600, text: 'ПОЕЗД НЕ ПРИДЁТ', rot: -0.06, size: 22, color: '#8cff5d' },
      { x: 760, y: 660, text: 'МЯУ', rot: 0.13, size: 34, color: '#ff5d48' },
      { x: 330, y: 480, text: 'ВЫХОДА НЕТ', rot: -0.18, size: 18, color: '#7de8ff' },
    ],
    intro: [
      'ЦЕНТР » Метро «Глубина», сектор 8. Поезда не ходят, крысы ходят.',
      'ЦЕНТР » Пути под напряжением. Держись платформы и не верь тишине.',
    ],
    lore: 'Поезд не пришёл в 1997-м. Пассажиры вышли, а крысы остались и выросли.',
  },
  {
    id: 'balashikha',
    name: 'БАЛАШИХА · ДВОР',
    short: 'БАЛАШИХА',
    sector: 'СЕКТОР 9',
    file: 'art/balashikha.png',
    accent: '#ffcf5d',
    diff: 1.3,
    bounds: { x1: 150, y1: 250, x2: 1050, y2: 735 },
    safe: { x: 600, y: 675 },
    extract: { x: 600, y: 675 },
    spawn: { x: 600, y: 675 },
    boss: { species: 'alpha', name: 'ПЁС-БАРОН БАЛАШИХИ', role: 'boss' },
    lights: [L(280, 350, 160, '#ffcf5d'), L(920, 350, 160, '#ff8a5d'), L(600, 300, 180, '#cfefff')],
    obstacles: [
      { x: 200, y: 360, r: 52, type: 'garage' }, { x: 1000, y: 360, r: 52, type: 'garage' },
      { x: 260, y: 300, r: 36, type: 'birch' }, { x: 940, y: 300, r: 36, type: 'birch' },
      { x: 600, y: 460, r: 54, type: 'car' },
      { x: 340, y: 610, r: 34, type: 'playground' }, { x: 860, y: 610, r: 34, type: 'playground' },
      { x: 600, y: 280, r: 32, type: 'dumpster' },
    ],
    zones: [{ x: 450, y: 400, r: 60, type: 'slow', name: 'ЛУЖА' }],
    caches: [{ x: 170, y: 500 }, { x: 1030, y: 500 }, { x: 340, y: 700 }, { x: 860, y: 700 }],
    supplies: [
      { x: 280, y: 520, kind: 'milk' }, { x: 920, y: 520, kind: 'milk' },
      { x: 450, y: 310, kind: 'valerian' }, { x: 750, y: 310, kind: 'valerian' },
    ],
    graffiti: [
      { x: 430, y: 660, text: 'БАЛАШИХА', rot: -0.07, size: 38, color: '#ffcf5d' },
      { x: 740, y: 600, text: 'КОТЫ РУЛЯТ', rot: 0.1, size: 18, color: '#d8ff55' },
      { x: 315, y: 450, text: 'МЯУ', rot: -0.2, size: 30, color: '#ff5d48' },
    ],
    intro: [
      'ЦЕНТР » Балашиха, двор у гаражей. Финальная смена. Здесь даже псы знают твоё имя.',
      'ЦЕНТР » Восемь волн позади. Остался только двор, ты и барон.',
    ],
    lore: 'Балашиха. Двор, где всё началось: здесь Барсик впервые укусил человека и стал легендой VHS.',
  },
];

export const MAP_BY_ID = Object.fromEntries(MAPS.map((m) => [m.id, m]));

// Campaign wave table: species + role + count.
export const WAVES = [
  [{ species: 'mouse', role: 'swarm', n: 12 }],
  [{ species: 'mouse', role: 'swarm', n: 10 }, { species: 'rat', role: 'chaser', n: 4 }],
  [{ species: 'rat', role: 'chaser', n: 7 }, { species: 'beaver', role: 'tank', n: 3 }, { species: 'beaver', role: 'tank', n: 1, elite: true }],
  [{ species: 'mouse', role: 'swarm', n: 14 }, { species: 'marten', role: 'ambusher', n: 4 }, { species: 'squirrel', role: 'runner', n: 3 }],
  [{ species: 'squirrel', role: 'ranged', n: 6 }, { species: 'rat', role: 'chaser', n: 8 }, { species: 'squirrel', role: 'ranged', n: 1, elite: true }],
  [{ species: 'cat', role: 'support', n: 3 }, { species: 'beaver', role: 'tank', n: 5 }, { species: 'mouse', role: 'swarm', n: 12 }, { species: 'cat', role: 'controller', n: 3 }],
  [{ species: 'marten', role: 'ambusher', n: 5 }, { species: 'squirrel', role: 'ranged', n: 6 }, { species: 'cat', role: 'controller', n: 4 }, { species: 'marten', role: 'ambusher', n: 1, elite: true }, { species: 'beaver', role: 'tank', n: 1, elite: true }],
  [{ species: 'mouse', role: 'swarm', n: 10 }, { species: 'rat', role: 'chaser', n: 6 }], // boss wave adds map boss
];

// Prototype director: unlock schedule by seconds.
export const PROTOTYPE_WAVES = [
  { at: 0, roles: ['swarm'], species: ['mouse'], budget: 1.35 },
  { at: 35, roles: ['swarm', 'chaser'], species: ['mouse', 'rat'], budget: 1.6 },
  { at: 80, roles: ['swarm', 'chaser', 'tank'], species: ['mouse', 'rat', 'beaver'], budget: 1.95 },
  { at: 125, roles: ['swarm', 'chaser', 'ambusher', 'runner'], species: ['mouse', 'rat', 'marten', 'squirrel'], budget: 2.25 },
  { at: 170, roles: ['ranged', 'chaser', 'support'], species: ['squirrel', 'rat', 'cat'], budget: 2.5 },
  { at: 210, roles: ['controller', 'ambusher', 'tank', 'ranged'], species: ['cat', 'marten', 'beaver', 'squirrel'], budget: 2.8 },
];

export const ACHIEVEMENTS = [
  { id: 'first', name: 'ПЕРВАЯ КРОВЬ', desc: 'Убить первого врага' },
  { id: 'ten', name: 'ДЕСЯТЬ ХВОСТОВ', desc: '10 убийств за забег' },
  { id: 'fifty', name: 'ПОЛТИННИК', desc: '50 убийств за забег' },
  { id: 'hundred', name: 'ЧИСТИЛЬЩИК', desc: '100 убийств за забег' },
  { id: 'wave3', name: 'ТРЕТЬЯ ВОЛНА', desc: 'Дожить до 3-й волны' },
  { id: 'wave5', name: 'ПЯТАЯ ВОЛНА', desc: 'Дожить до 5-й волны' },
  { id: 'wave8', name: 'ВОСЬМАЯ ВОЛНА', desc: 'Дожить до 8-й волны' },
  { id: 'extract', name: 'ЭВАКУАЦИЯ', desc: 'Уйти с добычей' },
  { id: 'lvl5', name: 'ПЯТЫЙ УРОВЕНЬ', desc: 'Взять 5-й уровень' },
  { id: 'lvl10', name: 'ДЕСЯТЫЙ УРОВЕНЬ', desc: 'Взять 10-й уровень' },
  { id: 'combo25', name: 'КОМБО 25', desc: 'Довести комбо до 25' },
  { id: 'feral', name: 'FERAL', desc: 'Войти в PSYCHO' },
  { id: 'boss', name: 'УБИЙЦА БОССА', desc: 'Победить босса' },
  { id: 'fish500', name: 'РЫБАК', desc: 'Накопить 500 рыбок' },
  { id: 'allmaps', name: 'ВСЕ СЕКТОРА', desc: 'Посетить все карты' },
];

export const META_UPGRADES = [
  { id: 'dmg', name: 'КРОВАВЫЕ КОГТИ', desc: '+8% урона за уровень', max: 5, cost: 80 },
  { id: 'hp', name: 'ТОЛСТАЯ ШКУРА', desc: '+10 макс. HP за уровень', max: 5, cost: 80 },
  { id: 'speed', name: 'БЫСТРЫЕ ЛАПЫ', desc: '+4% скорости за уровень', max: 5, cost: 100 },
  { id: 'leech', name: 'ВАМПИРИЗМ', desc: '+1 HP за удар за уровень', max: 3, cost: 140 },
  { id: 'xp', name: 'ХИЩНЫЙ НЮХ', desc: '+6% опыта за уровень', max: 5, cost: 90 },
];

export const MISSIONS = {
  warehouse: {
    name: 'СМЕНА 047',
    brief: 'Найди 3 манифеста «Косточки» по секторам, выживи в 8 волнах и уйди через эвакуацию.',
    marker: 'МАНИФЕСТ',
  },
  garden: {
    name: 'САД ВЫРЕЗАННЫХ',
    brief: 'Собери 3 плёнки с камеры в саду, не сдохни и вернись к эвакуации.',
    marker: 'ПЛЁНКА',
  },
  aztec: {
    name: 'КУКУЛЬКАН',
    brief: 'Сними 3 печати с алтарей Ацтека, переживи волны и уходи.',
    marker: 'ПЕЧАТЬ',
  },
  beach: {
    name: 'ДАСТ',
    brief: 'Найди 3 жетона утонувших псов на пляже. Потом — на выход.',
    marker: 'ЖЕТОН',
  },
  roof: {
    name: 'НЕОН',
    brief: 'Считай 3 чипа с антенн на крыше, выживи под неоном и эвакуируйся.',
    marker: 'ЧИП',
  },
  metro: {
    name: 'ГЛУБИНА',
    brief: 'Достань 3 предохранителя из тоннелей, запусти эвакуацию и выберись.',
    marker: 'ПРЕДОХРАНИТЕЛЬ',
  },
  balashikha: {
    name: 'БАРОН',
    brief: 'Найди 3 ордера Барона во дворе, переживи ад и уйди с добычей.',
    marker: 'ОРДЕР',
  },
};

export const LORE = [
  { tag: 'ДЕЛО №047', title: 'ПОБЕГ ИЗ ДУРКИ', text: 'Кот Барсик сбежал из психиатрической клиники. Ошейниковая камера ещё пишет. Это не игра — это запись.' },
  { tag: 'СЕКТОР 2', title: 'СКЛАД «КОСТОЧКА»', text: 'Корм закончился. Крысы объявили войну. Первая смена, первый труп, первый вкус свободы.' },
  { tag: 'СЕКТОР 4', title: 'САД ВЫРЕЗАННЫХ ЛЮДЕЙ', text: 'Вишни цветут круглый год. Если полить их тем, что осталось от людей, ягоды становятся краснее.' },
  { tag: 'СЕКТОР 5', title: 'ВЫРЕЗАННЫЙ ГОРОД', text: 'Город сверху похож на плату. Кто-то выпаял людей и оставил котов. Ацтек — его сердце.' },
  { tag: 'СЕКТОР 6', title: 'ПЛЯЖ «ДАСТ»', text: 'Соль, доски и псы. Здесь Барсик понял: море не любит котов, но рыба всё равно вкусная.' },
  { tag: 'СЕКТОР 9', title: 'БАЛАШИХА', text: 'Двор у гаражей. Здесь всё началось. Здесь всё и закончится. Мяу.' },
];

export const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
