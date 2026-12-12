// CAT CORE 2D — authored campaign levels.
// Every location is one continuous 4800x3200 place: floors, walls, doors,
// set pieces, story props, mission markers and extract route live here.
// The renderer paints this data once into a large "level art" canvas, so the
// in-game view and the full map are the same drawing, not a debug graph.

const wall = (x1, y1, x2, y2, opts = {}) => ({
  x1, y1, x2, y2,
  style: opts.style || 'auto',
  gaps: opts.gaps || [],
  height: opts.height ?? 1,
  outdoor: !!opts.outdoor,
});

const prop = (type, x, y, opts = {}) => ({
  type, x, y,
  r: opts.r ?? 24,
  rot: opts.rot || 0,
  w: opts.w || 0,
  h: opts.h || 0,
  colliders: opts.colliders || null,
  decor: !!opts.decor,
  label: opts.label || '',
  note: opts.note || '',
});

const area = (id, name, x, y, w, h, floor, opts = {}) => ({
  id, name, x, y, w, h, floor,
  light: opts.light || '#d8ff55',
  note: opts.note || '',
  indoor: opts.indoor ?? true,
});

const marker = (x, y, label, note) => ({ x, y, label, note });
const cache = (x, y) => ({ x, y });
const supply = (x, y, kind = 'milk') => ({ x, y, kind });

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function blockColliders(w, h, step = 130, r = 78) {
  const out = [];
  const nx = Math.max(2, Math.round(w / step));
  const ny = Math.max(2, Math.round(h / step));
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      out.push([
        -w / 2 + (x + 0.5) * w / nx,
        -h / 2 + (y + 0.5) * h / ny,
        r,
      ]);
    }
  }
  return out;
}

function scatterFoliage(seed, rects, count) {
  const rnd = lcg(seed);
  const out = [];
  const types = ['fern', 'fern', 'fern', 'bush', 'bush', 'canopy', 'vine'];
  let solid = 0;
  for (let i = 0; i < count; i++) {
    const rect = rects[Math.floor(rnd() * rects.length)];
    const x = rect.x + rnd() * rect.w;
    const y = rect.y + rnd() * rect.h;
    let type = types[Math.floor(rnd() * types.length)];
    if (type === 'canopy' && solid > 12) type = 'fern';
    const isSolid = type === 'bush' && solid < 22 && rnd() < 0.45;
    if (isSolid) solid++;
    out.push(prop(type, Math.round(x), Math.round(y), {
      r: type === 'canopy' ? 70 + rnd() * 70 : type === 'bush' ? 24 + rnd() * 14 : 20 + rnd() * 14,
      decor: !isSolid,
      rot: rnd() * 6.28,
    }));
  }
  return out;
}

// A rectangular rack/shelf made of soft colliders instead of one huge circle.
function rack(x, y, w, h, type = 'shelf') {
  const horizontal = w >= h;
  const n = Math.max(2, Math.round((horizontal ? w : h) / 130));
  const colliders = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    colliders.push([
      horizontal ? (t - 0.5) * w : 0,
      horizontal ? 0 : (t - 0.5) * h,
      Math.min(w, h) * 0.46 + 8,
    ]);
  }
  return prop(type, x, y, { w, h, colliders, r: Math.min(w, h) * 0.46 });
}

// ---------------------------------------------------------------------------
// 1. WAREHOUSE — «СКЛАД КОСТОЧКА»
// ---------------------------------------------------------------------------
const warehouse = {
  ground: 'concrete',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 820, y: 2830 },
  safe: { x: 820, y: 2830 },
  extract: { x: 820, y: 2830 },
  areas: [
    area('freezer', 'ХОЛОДИЛЬНИК', 140, 140, 1380, 1260, 'ice', {
      light: '#9fdcff', note: 'ТУТ ВИСЕЛО МЯСО. ТЕПЕРЬ ВИСЯТ ТОЛЬКО КРЮКИ.',
    }),
    area('dock', 'ПОГРУЗКА', 140, 1560, 1380, 1500, 'concrete', {
      light: '#ffb36b', note: 'ВОРОТА ЕЩЁ ОТКРЫТЫ. КТО-ТО УШЁЛ И НЕ ВЕРНУЛСЯ.',
    }),
    area('hall', 'ГЛАВНЫЙ ЗАЛ', 1580, 140, 1540, 2920, 'concrete', {
      light: '#d8ff55', note: 'МЯСО НЕ КОНЧАЕТСЯ. КРЫСЫ ТОЖЕ.',
    }),
    area('office', 'ОФИС СМЕНЫ', 3180, 140, 1480, 1260, 'wood', {
      light: '#ffd24a', note: 'ЗДЕСЬ ПИСАЛИ ОТЧЁТЫ. ПОСЛЕДНИЙ — КРОВЬЮ.',
    }),
    area('yard', 'ДВОР', 3180, 1560, 1480, 1500, 'asphalt', {
      light: '#ff8a5d', indoor: false, note: 'СОБАКИ СПЯТ. НЕ БУДИ.',
    }),
  ],
  walls: [
    // perimeter
    wall(120, 120, 4680, 120, { style: 'metal' }),
    wall(120, 3080, 4680, 3080, { style: 'metal' }),
    wall(120, 120, 120, 3080, { style: 'metal' }),
    wall(4680, 120, 4680, 3080, { style: 'metal' }),
    // freezer / dock divider
    wall(140, 1480, 1520, 1480, { gaps: [[640, 940]] }),
    // hall walls with two wide doors per side
    wall(1550, 120, 1550, 3080, { gaps: [[640, 940], [2180, 2480]] }),
    wall(3150, 120, 3150, 3080, { gaps: [[600, 900], [2140, 2500]] }),
    // office / yard divider
    wall(3150, 1480, 4660, 1480, { gaps: [[3800, 4140]] }),
    // small office partition — the radio room
    wall(4080, 140, 4080, 760, { gaps: [[500, 680]] }),
    wall(4080, 760, 4660, 760, { gaps: [[4300, 4460]] }),
    // freezer inner rack line (short wall)
    wall(260, 980, 900, 980, { gaps: [[480, 620]] }),
    // yard dog pen
    wall(3500, 1900, 3500, 2560, { style: 'fence', outdoor: true, gaps: [[2180, 2300]] }),
    wall(3500, 1900, 4280, 1900, { style: 'fence', outdoor: true }),
    wall(4280, 1900, 4280, 2560, { style: 'fence', outdoor: true, gaps: [[2200, 2340]] }),
    wall(3500, 2560, 4280, 2560, { style: 'fence', outdoor: true }),
  ],
  props: [
    // freezer: racks, hooks, crates
    rack(430, 360, 620, 90, 'rack'),
    rack(430, 610, 620, 90, 'rack'),
    rack(430, 860, 540, 90, 'rack'),
    prop('hook', 780, 300, { r: 0, decor: true }),
    prop('hook', 940, 560, { r: 0, decor: true }),
    prop('hook', 680, 800, { r: 0, decor: true }),
    prop('meat', 500, 480, { r: 0, decor: true }),
    prop('meat', 840, 700, { r: 0, decor: true }),
    prop('crate', 250, 270, { r: 34 }),
    prop('crate', 1110, 280, { r: 36 }),
    prop('crate', 1210, 470, { r: 28 }),
    prop('barrel', 1270, 1040, { r: 22 }),
    prop('bonePile', 560, 1180, { r: 0, decor: true }),
    prop('pot', 360, 1200, { r: 18 }),
    prop('freezerDoor', 420, 1420, { r: 0, decor: true, rot: 0.2 }),
    // dock: truck, forklift, pallets, ramp
    prop('truck', 700, 2520, { w: 430, h: 190, rot: 0.04, colliders: [[-130, 0, 86], [0, 0, 90], [130, 0, 86]] }),
    prop('forklift', 1080, 2680, { w: 150, h: 90, rot: -0.3, colliders: [[-30, 0, 50], [40, 0, 44]] }),
    prop('pallet', 320, 2100, { w: 160, h: 110, rot: 0.12, colliders: [[0, 0, 62]] }),
    prop('pallet', 360, 2900, { w: 150, h: 100, rot: -0.08, colliders: [[0, 0, 58]] }),
    prop('crate', 560, 2660, { r: 30 }),
    prop('crate', 640, 2720, { r: 26 }),
    prop('pallet', 600, 2560, { w: 170, h: 110, rot: 0.05, colliders: [[0, 0, 62]] }),
    prop('barrel', 1020, 2700, { r: 22 }),
    prop('barrel', 1080, 2760, { r: 22 }),
    prop('crate', 1000, 1900, { r: 32 }),
    prop('crate', 1110, 1960, { r: 26 }),
    prop('barrel', 1280, 2760, { r: 22 }),
    prop('barrel', 1240, 2900, { r: 22 }),
    prop('rollDoor', 180, 2300, { w: 90, h: 340, decor: true, r: 0 }),
    // main hall: four long shelves + forklift + cage + conveyor
    rack(2010, 520, 320, 780, 'shelf'),
    rack(2520, 520, 320, 780, 'shelf'),
    rack(2010, 2200, 320, 780, 'shelf'),
    rack(2520, 2200, 320, 780, 'shelf'),
    prop('forklift', 2820, 1700, { w: 150, h: 90, rot: 1.2, colliders: [[-30, 0, 50], [40, 0, 44]] }),
    prop('conveyor', 2850, 2650, { w: 180, h: 420, rot: 0.02, colliders: [[0, -120, 58], [0, 0, 58], [0, 120, 58]] }),
    prop('cage', 2880, 1500, { w: 180, h: 140, colliders: [[0, 0, 78]], r: 78 }),
    prop('manifestTable', 2320, 1580, { w: 170, h: 90, rot: -0.05, colliders: [[0, 0, 62]] }),
    prop('bonePile', 2110, 1780, { r: 0, decor: true }),
    prop('pot', 2000, 1700, { r: 18 }),
    prop('pallet', 1750, 1600, { w: 150, h: 100, rot: 0.2, colliders: [[0, 0, 58]] }),
    prop('pallet', 1700, 2600, { w: 150, h: 100, rot: -0.14, colliders: [[0, 0, 58]] }),
    prop('crate', 1750, 2900, { r: 30 }),
    prop('crate', 1880, 2920, { r: 26 }),
    // office: desks, cabinets, safe, radio
    prop('desk', 3430, 320, { w: 260, h: 100, rot: 0.02, colliders: [[-80, 0, 48], [0, 0, 48], [80, 0, 48]] }),
    prop('desk', 3720, 320, { w: 240, h: 100, rot: -0.04, colliders: [[-70, 0, 46], [70, 0, 46]] }),
    prop('cabinet', 3400, 760, { w: 90, h: 210, rot: 1.42, colliders: [[0, -60, 40], [0, 60, 40]] }),
    prop('safe', 4380, 620, { w: 120, h: 120, rot: 0, colliders: [[0, 0, 64]] }),
    prop('radio', 4240, 250, { w: 80, h: 60, rot: 0, r: 0, decor: true }),
    prop('chair', 3550, 460, { r: 22 }),
    prop('chair', 3770, 460, { r: 22 }),
    prop('bloodTrail', 3940, 800, { r: 0, decor: true, rot: 1.1 }),
    // yard: dumpster, kennel, barrels, bones, dog house
    prop('dumpster', 3380, 1720, { w: 210, h: 110, rot: 0.1, colliders: [[-60, 0, 54], [60, 0, 54]] }),
    prop('dogHouse', 3920, 2240, { w: 190, h: 150, rot: 0, colliders: [[0, 0, 76]] }),
    prop('kennel', 3620, 2340, { w: 120, h: 90, rot: 0, colliders: [[0, 0, 52]] }),
    prop('barrel', 4420, 1800, { r: 24 }),
    prop('barrel', 4480, 1880, { r: 24 }),
    prop('bonePile', 3760, 2730, { r: 0, decor: true }),
    prop('chain', 3230, 1620, { r: 0, decor: true }),
    prop('carWreck', 4380, 2820, { w: 260, h: 120, rot: -0.12, colliders: [[-70, 0, 58], [0, 0, 58], [70, 0, 58]] }),
  ],
  markers: [
    marker(470, 1120, 'МАНИФЕСТ', 'МАНИФЕСТ «КОСТОЧКИ» · ПАРТИЯ 047. ВНИЗУ ПРИПИСКА: «НЕ КОРМИТЬ ПОСЛЕ ПОЛУНОЧИ».'),
    marker(2210, 1680, 'МАНИФЕСТ', 'МАНИФЕСТ СО СКЛАДА. ПОСЛЕДНЯЯ СТРОКА ЗАЧЁРКНУТА, НО ЧИТАЕТСЯ: «КОТ УШЁЛ».'),
    marker(4260, 700, 'МАНИФЕСТ', 'ОФИСНЫЙ СЕЙФ ОТКРЫТ. ВНУТРИ — МАНИФЕСТ И ПАЧКА РЫБНЫХ КОНСЕРВОВ.'),
  ],
  caches: [cache(300, 1260), cache(1200, 700), cache(1730, 1900), cache(2980, 2840), cache(4520, 1760)],
  supplies: [supply(1240, 1660, 'milk'), supply(1680, 1380, 'milk'), supply(3380, 1120), supply(4520, 2440, 'valerian'), supply(2900, 1860, 'milk')],
  waveSpawns: [
    { x: 1450, y: 300 }, { x: 300, y: 800 }, { x: 1200, y: 1250 },
    { x: 2900, y: 400 }, { x: 1750, y: 2800 }, { x: 4500, y: 1050 },
    { x: 3400, y: 2700 }, { x: 4200, y: 1700 }, { x: 2200, y: 1200 },
  ],
  route: [{ x: 820, y: 2830 }, { x: 2300, y: 1580 }, { x: 470, y: 1120 }, { x: 4380, y: 620 }, { x: 820, y: 2830 }],
  annotations: [
    { x: 500, y: 1020, text: 'НЕ КОРМИТЬ', rot: -0.08 },
    { x: 2260, y: 1480, text: 'МЯСО НЕ КОНЧАЕТСЯ', rot: 0.06 },
    { x: 4300, y: 470, text: 'КОТ УШЁЛ', rot: -0.12 },
    { x: 3480, y: 2050, text: 'СОБАКИ СПЯТ', rot: 0.1 },
  ],
  intro: [
    'ЦЕНТР » Склад «Косточка», 02:47. Ты помнишь этот запах: мясо, ржавчина, мокрый бетон.',
    'ЦЕНТР » Три манифеста спрятаны в freezer, в главном зале и в офисе. Найди их. Потом — к погрузке.',
  ],
};

export function segmentsForWall(w) {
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
    ? { x1: u1, y1: w.y1, x2: u2, y2: w.y2, style: w.style, outdoor: w.outdoor }
    : { x1: w.x1, y1: u1, x2: w.x2, y2: u2, style: w.style, outdoor: w.outdoor });
}

// ---------------------------------------------------------------------------
// 3. AZTEC — «САД АЦТЕК»
// ---------------------------------------------------------------------------
const aztec = {
  ground: 'grass',
  wallStyle: 'stone',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 2400, y: 2920 },
  safe: { x: 2400, y: 2920 },
  extract: { x: 2400, y: 2920 },
  areas: [
    area('jungle', 'ДЖУНГЛИ', 120, 120, 1400, 1220, 'grass', {
      light: '#8cff5d', indoor: false, note: 'ЛИАНЫ ПОМНЯТ БОЛЬШЕ, ЧЕМ ЛЮДИ.',
    }),
    area('ruins', 'РУИНЫ', 120, 1420, 1400, 1600, 'stone', {
      light: '#ffc45d', indoor: false, note: 'ЗДЕСЬ ЖИЛИ ДО КУКУЛЬКАНА.',
    }),
    area('pyramidPlaza', 'ПЛОЩАДЬ ПИРАМИДЫ', 1580, 120, 1640, 1220, 'stone', {
      light: '#ffb03d', indoor: false, note: 'СТУПЕНИ ВЕДУТ НЕ ВВЕРХ, А ВНУТРЬ.',
    }),
    area('court', 'ДВОР', 1580, 1420, 1640, 1600, 'stone', {
      light: '#ffd24a', indoor: false, note: 'АЛТАРЬ ВСЕГДА ТЁПЛЫЙ.',
    }),
    area('hall', 'ЖЕРТВЕННЫЙ ЗАЛ', 3300, 120, 1380, 1320, 'stone', {
      light: '#ff7a3d', note: 'СТЕНЫ РАССКАЗЫВАЮТ, КОГО ЗДЕСЬ ЕЛИ.',
    }),
    area('shore', 'БЕРЕГ', 3300, 1500, 1380, 1560, 'sand', {
      light: '#7de8ff', indoor: false, note: 'ВОДА ТЁПЛАЯ. СЛИШКОМ.',
    }),
    area('lagoon', 'ЛАГУНА', 3620, 1720, 1040, 1340, 'water', {
      light: '#7de8ff', indoor: false, note: 'ПОД ВОДОЙ ЧТО-ТО ДЫШИТ.',
    }),
    area('island', 'ОСТРОВ', 4080, 2360, 320, 300, 'sand', {
      light: '#7de8ff', indoor: false, note: 'МАЛЕНЬКИЙ АЛТАРЬ. БОЛЬШАЯ РЫБА.',
    }),
  ],
  walls: [
    wall(120, 120, 4680, 120, { style: 'stone' }),
    wall(120, 3080, 4680, 3080, { style: 'stone' }),
    wall(120, 120, 120, 3080, { style: 'stone' }),
    wall(4680, 120, 4680, 3080, { style: 'stone' }),
    // sacrificial hall
    wall(3260, 120, 3260, 1400, { gaps: [[660, 980], [1080, 1260]] }),
    wall(3260, 1420, 4660, 1420, { gaps: [[3800, 4140]] }),
    wall(4000, 120, 4000, 620, { gaps: [[330, 480]] }),
    // ruined temple compound on the left
    wall(260, 1700, 1240, 1700, { gaps: [[620, 860]] }),
    wall(260, 1700, 260, 2540, { gaps: [[2060, 2260]] }),
    wall(920, 1840, 920, 2620, { gaps: [[2150, 2380]] }),
    wall(280, 2700, 1060, 2700, { gaps: [[560, 760]] }),
    wall(1120, 2380, 1400, 2380, { gaps: [[1200, 1330]] }),
    // broken court walls
    wall(1620, 1480, 1900, 1480),
    wall(2920, 1480, 3180, 1480),
    wall(1620, 2960, 1880, 2960),
    wall(2920, 2960, 3180, 2960),
    // hall inner shrine
    wall(3500, 900, 3500, 1320, { gaps: [[1080, 1200]] }),
    wall(3500, 1320, 4000, 1320, { gaps: [[3700, 3860]] }),
    // lagoon boardwalk rails
    wall(3620, 2220, 4100, 2220, { style: 'wood', outdoor: true, gaps: [[3800, 3940]] }),
    wall(3620, 2680, 4100, 2680, { style: 'wood', outdoor: true, gaps: [[3800, 3940]] }),
  ],
  props: [
    { type: 'pyramid', x: 2400, y: 700, w: 1100, h: 900, rot: 0, colliders: blockColliders(1100, 900, 140, 74) },
    // court altar and pillars
    prop('altar', 2400, 2020, { w: 280, h: 170, r: 100, colliders: [[0, 0, 90]] }),
    prop('bonePile', 2300, 2280, { r: 0, decor: true }),
    prop('pot', 2520, 2260, { r: 18 }),
    prop('brazier', 2140, 1980, { r: 24 }),
    prop('brazier', 2660, 1980, { r: 24 }),
    prop('brazier', 2140, 2180, { r: 24 }),
    prop('brazier', 2660, 2180, { r: 24 }),
    prop('pillar', 1760, 1660, { r: 34 }),
    prop('pillar', 3040, 1660, { r: 34 }),
    prop('pillar', 1760, 2800, { r: 34 }),
    prop('pillar', 3040, 2800, { r: 34 }),
    prop('totem', 2180, 2860, { r: 26 }),
    prop('brazier', 2250, 2920, { r: 22 }),
    prop('brazier', 2550, 2920, { r: 22 }),
    prop('brazier', 2320, 2640, { r: 24 }),
    prop('brazier', 2480, 2640, { r: 24 }),
    prop('idol', 2200, 2720, { r: 24 }),
    prop('idol', 2600, 2720, { r: 24 }),
    prop('pillar', 2050, 2760, { r: 30 }),
    prop('pillar', 2750, 2760, { r: 30 }),
    prop('sacrifice', 2050, 2600, { w: 220, h: 120, rot: 0.1, colliders: [[0, 0, 64]] }),
    prop('fern', 1950, 2970, { r: 24, decor: true }),
    prop('fern', 2850, 2970, { r: 24, decor: true }),
    prop('bush', 2120, 3010, { r: 28 }),
    prop('totem', 3000, 1520, { r: 26 }),
    prop('sacrifice', 2020, 2500, { w: 240, h: 130, rot: 0.08, colliders: [[0, 0, 70]] }),
    prop('stone', 1880, 2200, { r: 28 }),
    prop('stone', 2920, 2280, { r: 26 }),
    prop('stone', 2700, 2740, { r: 32 }),
    // hall
    prop('altar', 4050, 640, { w: 240, h: 150, rot: 0, r: 86, colliders: [[0, 0, 80]] }),
    prop('bonePile', 4160, 900, { r: 0, decor: true }),
    prop('pot', 3930, 900, { r: 18 }),
    prop('mural', 3360, 500, { w: 70, h: 320, rot: 0, r: 0, decor: true }),
    prop('mural', 4580, 500, { w: 70, h: 320, rot: 0, r: 0, decor: true }),
    prop('mural', 3800, 1380, { w: 360, h: 60, rot: 0, r: 0, decor: true }),
    prop('brazier', 3720, 640, { r: 24 }),
    prop('brazier', 4380, 640, { r: 24 }),
    prop('cage', 3600, 1120, { w: 150, h: 120, r: 70, colliders: [[0, 0, 64]] }),
    prop('cage', 4500, 1120, { w: 150, h: 120, r: 70, colliders: [[0, 0, 64]] }),
    prop('bonePile', 4100, 1140, { r: 0, decor: true }),
    prop('pillar', 3480, 260, { r: 30 }),
    prop('pillar', 4520, 260, { r: 30 }),
    // ruins
    prop('mural', 560, 1800, { w: 300, h: 60, rot: 0.04, r: 0, decor: true }),
    prop('idol', 700, 2200, { r: 30 }),
    prop('idol', 1160, 2010, { r: 26 }),
    prop('altar', 600, 2520, { w: 200, h: 120, rot: -0.06, r: 70, colliders: [[0, 0, 62]] }),
    prop('stone', 400, 1900, { r: 38 }),
    prop('stone', 1040, 1860, { r: 30 }),
    prop('stone', 300, 2340, { r: 34 }),
    prop('stone', 1180, 2520, { r: 28 }),
    prop('totem', 460, 2860, { r: 24 }),
    prop('brazier', 840, 2580, { r: 22 }),
    // jungle shrine
    prop('idol', 460, 620, { r: 26 }),
    prop('totem', 1120, 380, { r: 24 }),
    prop('totem', 980, 1180, { r: 24 }),
    prop('stone', 700, 900, { r: 32 }),
    // lagoon
    prop('bridge', 3860, 2450, { w: 460, h: 110, rot: 0, r: 0, decor: true }),
    prop('idol', 4220, 2500, { r: 26 }),
    prop('pot', 4300, 2630, { r: 18 }),
    prop('bonePile', 4140, 2670, { r: 0, decor: true }),
    prop('brazier', 4180, 2440, { r: 20 }),
    prop('rock', 4460, 2050, { r: 40 }),
    prop('rock', 4540, 2820, { r: 46 }),
    prop('palm', 3440, 1760, { r: 32 }),
    prop('palm', 4580, 2320, { r: 30 }),
    prop('palm', 4520, 2960, { r: 34 }),
    prop('boat', 4380, 2940, { w: 230, h: 90, rot: -0.2, colliders: [[0, 0, 58]] }),
    prop('reeds', 3700, 2900, { r: 0, decor: true }),
    prop('reeds', 4500, 1900, { r: 0, decor: true }),
    ...scatterFoliage(0xa27ec, [
      { x: 160, y: 160, w: 1300, h: 260 },
      { x: 160, y: 420, w: 300, h: 900 },
      { x: 1180, y: 420, w: 280, h: 900 },
      { x: 160, y: 1460, w: 250, h: 1480 },
      { x: 1220, y: 1460, w: 260, h: 1480 },
      { x: 160, y: 2860, w: 1300, h: 200 },
      { x: 1600, y: 1460, w: 120, h: 1480 },
      { x: 3080, y: 1460, w: 120, h: 1480 },
      { x: 3320, y: 1500, w: 200, h: 1400 },
      { x: 3320, y: 2880, w: 1200, h: 160 },
    ], 230),
  ],
  markers: [
    marker(2400, 2210, 'ПЕЧАТЬ', 'ПЕЧАТЬ С АЛТАРЯ. НА ОБРАТНОЙ СТОРОНЕ ВЫЦАРАПАНО: «КУКУЛЬКАН ЖДЁТ».'),
    marker(4050, 860, 'ПЕЧАТЬ', 'ПЕЧАТЬ ИЗ ЖЕРТВЕННОГО ЗАЛА. ОНА ЕЩЁ ТЁПЛАЯ.'),
    marker(4220, 2580, 'ПЕЧАТЬ', 'ПЕЧАТЬ С ОСТРОВА. ВОКРУГ — СВЕЖИЕ РЫБЬИ КОСТИ.'),
  ],
  caches: [cache(300, 1500), cache(1300, 800), cache(400, 2900), cache(4380, 2520), cache(3060, 2860)],
  supplies: [supply(1800, 2600, 'milk'), supply(2800, 1800), supply(3600, 1650, 'valerian'), supply(4480, 2500), supply(2000, 1200, 'milk')],
  waveSpawns: [
    { x: 900, y: 500 }, { x: 500, y: 2500 }, { x: 2400, y: 1330 },
    { x: 4300, y: 450 }, { x: 3550, y: 1800 }, { x: 3000, y: 1800 },
    { x: 1800, y: 2600 }, { x: 1500, y: 2100 }, { x: 3500, y: 1600 },
  ],
  route: [
    { x: 2400, y: 2920 }, { x: 2400, y: 2210 }, { x: 4050, y: 860 },
    { x: 4220, y: 2580 }, { x: 2400, y: 2920 },
  ],
  annotations: [
    { x: 420, y: 2050, text: 'КРОВЬ ЗА КОРМ', rot: -0.12 },
    { x: 2280, y: 2100, text: 'КУКУЛЬКАН ЖДЁТ', rot: 0.05 },
    { x: 3920, y: 900, text: 'НЕ СМОТРИ НА СОЛНЦЕ', rot: -0.08 },
    { x: 4160, y: 2700, text: 'МЯУ', rot: 0.18 },
  ],
};

// ---------------------------------------------------------------------------
// 2. GARDEN — «САД ВИШНЁВЫЙ»
// ---------------------------------------------------------------------------
const garden = {
  ground: 'grass',
  wallStyle: 'hedge',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 2400, y: 2920 },
  safe: { x: 2400, y: 2920 },
  extract: { x: 2400, y: 2920 },
  areas: [
    area('orchard', 'ВИШНЁВЫЙ САД', 1500, 120, 1800, 1100, 'grass', {
      light: '#ff9ab8', indoor: false, note: 'ВИШНИ ЦВЕТУТ КРУГЛЫЙ ГОД. ИМ ЧТО-ТО ПОДЛИВАЮТ.',
    }),
    area('statueGarden', 'САД СТАТУЙ', 120, 120, 1340, 1200, 'grass', {
      light: '#9dff9a', indoor: false, note: 'У СТАТУИ НЕТ ГОЛОВЫ. ОНА ВСЁ РАВНО СМОТРИТ.',
    }),
    area('greenhouse', 'ОРАНЖЕРЕЯ', 3340, 120, 1340, 1260, 'tile', {
      light: '#7dff9c', note: 'ЗДЕСЬ ВЫРАЩИВАЛИ НЕ ЦВЕТЫ.',
    }),
    area('alley', 'АЛЛЕЯ', 1500, 1260, 1800, 1440, 'grass', {
      light: '#ffd24a', indoor: false, note: 'ЛЕПЕСТКИ ЛИПНУТ К ЛАПАМ.',
    }),
    area('pond', 'ПРУД', 120, 1400, 1340, 1660, 'grass', {
      light: '#7de8ff', indoor: false, note: 'В ПРУДУ ПЛАВАЕТ ЧТО-ТО БЕЛОЕ.',
    }),
    area('pondWater', 'ПРУД', 260, 1880, 980, 800, 'water', {
      light: '#7de8ff', indoor: false, note: 'ВОДА СЛИШКОМ ТИХАЯ.',
    }),
    area('gates', 'ВОРОТА', 1500, 2760, 1800, 300, 'stone', {
      light: '#ffd24a', indoor: false, note: 'ВЫХОД ЕСТЬ. НО СНАЧАЛА — САД.',
    }),
    area('teaHouse', 'ЧАЙНЫЙ ДОМ', 3340, 1460, 1340, 1600, 'wood', {
      light: '#ffb36b', indoor: false, note: 'ЧАЙ ЕЩЁ ТЁПЛЫЙ. ГОСТИ НЕ УШЛИ.',
    }),
  ],
  walls: [
    wall(120, 120, 4680, 120, { style: 'stone' }),
    wall(120, 3080, 4680, 3080, { style: 'stone' }),
    wall(120, 120, 120, 3080, { style: 'stone' }),
    wall(4680, 120, 4680, 3080, { style: 'stone' }),
    wall(1460, 120, 1460, 3060, { style: 'hedge', outdoor: true, gaps: [[600, 900], [2000, 2300]] }),
    wall(3320, 120, 3320, 3060, { style: 'hedge', outdoor: true, gaps: [[600, 900], [2200, 2500]] }),
    wall(120, 1260, 1460, 1260, { style: 'hedge', outdoor: true, gaps: [[620, 900]] }),
    wall(1500, 1240, 3300, 1240, { style: 'hedge', outdoor: true, gaps: [[2200, 2500]] }),
    wall(3340, 1420, 4660, 1420, { style: 'wood', outdoor: true, gaps: [[3800, 4140]] }),
    // greenhouse frame
    wall(3700, 300, 3700, 1100, { style: 'wood', gaps: [[620, 780]] }),
    wall(4300, 300, 4300, 1100, { style: 'wood', gaps: [[620, 780]] }),
    wall(3700, 300, 4300, 300, { style: 'wood', gaps: [[3950, 4100]] }),
    // tea house railing
    wall(3560, 1900, 3560, 2820, { style: 'wood', outdoor: true, gaps: [[2250, 2400]] }),
    wall(4400, 1900, 4400, 2820, { style: 'wood', outdoor: true, gaps: [[2250, 2400]] }),
    wall(3560, 1900, 4400, 1900, { style: 'wood', outdoor: true, gaps: [[3900, 4080]] }),
  ],
  props: [
    // orchard trees
    prop('cherry', 1800, 360, { r: 34 }),
    prop('cherry', 2250, 360, { r: 34 }),
    prop('cherry', 2700, 360, { r: 34 }),
    prop('cherry', 3150, 360, { r: 34 }),
    prop('cherry', 1800, 820, { r: 36 }),
    prop('cherry', 2250, 820, { r: 36 }),
    prop('cherry', 2700, 820, { r: 36 }),
    prop('cherry', 3150, 820, { r: 36 }),
    prop('bench', 2000, 620, { r: 24 }),
    prop('bench', 2900, 620, { r: 24 }),
    // alley
    prop('cherry', 1600, 1500, { r: 30 }),
    prop('cherry', 3200, 1500, { r: 30 }),
    prop('cherry', 1600, 2000, { r: 30 }),
    prop('cherry', 3200, 2000, { r: 30 }),
    prop('cherry', 1600, 2500, { r: 30 }),
    prop('cherry', 3200, 2500, { r: 30 }),
    prop('fountain', 2400, 1900, { r: 92 }),
    prop('bench', 2100, 2100, { r: 24 }),
    prop('bench', 2700, 2100, { r: 24 }),
    prop('lantern', 1900, 1600, { r: 18 }),
    prop('lantern', 2900, 1600, { r: 18 }),
    prop('lantern', 1900, 2500, { r: 18 }),
    prop('lantern', 2900, 2500, { r: 18 }),
    // statue garden
    prop('statue', 650, 620, { r: 80 }),
    prop('hedge', 480, 900, { r: 50 }),
    prop('hedge', 900, 900, { r: 50 }),
    prop('hedge', 480, 1100, { r: 44 }),
    prop('hedge', 900, 1100, { r: 44 }),
    prop('flowerBed', 300, 500, { r: 70, decor: true }),
    prop('flowerBed', 1000, 500, { r: 70, decor: true }),
    prop('bench', 700, 1050, { r: 24 }),
    prop('bloodTrail', 700, 800, { r: 0, decor: true, rot: 0.6 }),
    prop('bonePile', 600, 980, { r: 0, decor: true }),
    // pond
    prop('bridge', 760, 2280, { w: 360, h: 100, r: 0, decor: true }),
    prop('gazebo', 500, 2860, { r: 110, decor: true }),
    prop('reeds', 300, 2200, { r: 0, decor: true }),
    prop('reeds', 1160, 2500, { r: 0, decor: true }),
    prop('rock', 1100, 2000, { r: 34 }),
    prop('rock', 340, 2650, { r: 28 }),
    prop('bench', 1000, 2860, { r: 24 }),
    // greenhouse
    prop('greenhouse', 4000, 700, { w: 1100, h: 700, r: 0, decor: true }),
    prop('flowerBed', 3800, 480, { r: 60, decor: true }),
    prop('flowerBed', 4200, 480, { r: 60, decor: true }),
    prop('flowerBed', 3800, 950, { r: 60, decor: true }),
    prop('flowerBed', 4200, 950, { r: 60, decor: true }),
    prop('film', 4000, 700, { r: 0, decor: true }),
    prop('bonePile', 4380, 1100, { r: 0, decor: true }),
    // tea house
    prop('gazebo', 4000, 2300, { r: 150, decor: true }),
    prop('desk', 4000, 2300, { w: 200, h: 90, rot: 0.02, colliders: [[0, 0, 62]] }),
    prop('bench', 3780, 2150, { r: 24 }),
    prop('bench', 4220, 2150, { r: 24 }),
    prop('lantern', 3720, 2500, { r: 18 }),
    prop('lantern', 4280, 2500, { r: 18 }),
    prop('film', 4000, 2450, { r: 0, decor: true }),
    prop('bonePile', 4100, 2520, { r: 0, decor: true }),
    prop('cherry', 2050, 2820, { r: 30 }),
    prop('cherry', 2750, 2820, { r: 30 }),
    prop('lantern', 2200, 2850, { r: 18 }),
    prop('lantern', 2600, 2850, { r: 18 }),
    prop('bench', 2250, 2700, { r: 24 }),
    prop('bench', 2550, 2700, { r: 24 }),
    ...scatterFoliage(0x6a2d3, [
      { x: 160, y: 160, w: 1280, h: 200 },
      { x: 160, y: 1320, w: 1280, h: 200 },
      { x: 160, y: 2860, w: 1280, h: 200 },
      { x: 1480, y: 160, w: 150, h: 1000 },
      { x: 3160, y: 160, w: 140, h: 1000 },
      { x: 1480, y: 1300, w: 150, h: 1400 },
      { x: 3160, y: 1300, w: 140, h: 1400 },
      { x: 3340, y: 1420, w: 1340, h: 120 },
      { x: 120, y: 1400, w: 140, h: 1660 },
    ], 180),
  ],
  markers: [
    marker(650, 900, 'ПЛЁНКА', 'ПЛЁНКА У ПОДНОЖИЯ БЕЗГОЛОВОЙ СТАТУИ. НА НЕЙ — САД, ЗАЛИТЫЙ КРАСНЫМ.'),
    marker(4000, 780, 'ПЛЁНКА', 'ПЛЁНКА В ОРАНЖЕРЕЕ. КАМЕРА СНИМАЛА РАСТЕНИЯ, КОТОРЫЕ ЕЛИ ЛЮДЕЙ.'),
    marker(4000, 2450, 'ПЛЁНКА', 'ПЛЁНКА В ЧАЙНОМ ДОМЕ. ПОСЛЕДНИЙ КАДР — ЧАШКА С КРОВЬЮ.'),
  ],
  caches: [cache(1400, 300), cache(200, 1500), cache(4500, 1300), cache(2800, 2900), cache(3000, 1350)],
  supplies: [supply(1800, 1100), supply(1000, 1500), supply(3500, 1300, 'valerian'), supply(4300, 2950), supply(2200, 2300, 'milk')],
  waveSpawns: [
    { x: 2050, y: 250 }, { x: 300, y: 500 }, { x: 4000, y: 500 },
    { x: 600, y: 2300 }, { x: 2600, y: 2900 }, { x: 4300, y: 2850 },
    { x: 3000, y: 1500 }, { x: 1200, y: 1500 }, { x: 2400, y: 1000 },
  ],
  route: [
    { x: 2400, y: 2920 }, { x: 650, y: 900 }, { x: 4000, y: 780 },
    { x: 4000, y: 2450 }, { x: 2400, y: 2920 },
  ],
  annotations: [
    { x: 520, y: 1000, text: 'САД ВЫРЕЗАННЫХ', rot: -0.08 },
    { x: 2300, y: 2150, text: 'НЕ ЕШЬ ЦВЕТЫ', rot: 0.06 },
    { x: 3880, y: 1080, text: 'МЯУ-МЯУ', rot: -0.1 },
    { x: 4120, y: 2600, text: 'КРОВЬ НА ЛЕПЕСТКАХ', rot: 0.12 },
  ],
};

// ---------------------------------------------------------------------------
// 4. BEACH — «ПЛЯЖ ДАСТ»
// ---------------------------------------------------------------------------
const beach = {
  ground: 'sand',
  wallStyle: 'wood',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 900, y: 2900 },
  safe: { x: 900, y: 2900 },
  extract: { x: 900, y: 2900 },
  areas: [
    area('ocean', 'МОРЕ', 120, 120, 4560, 660, 'water', {
      light: '#7de8ff', indoor: false, note: 'МОРЕ НЕ ЛЮБИТ КОТОВ.',
    }),
    area('pier', 'ПИРС', 1900, 120, 1600, 700, 'wood', {
      light: '#ffb36b', indoor: false, note: 'ДОСКИ СКРИПЯТ НАЗВАНИЯМИ.',
    }),
    area('beach', 'ПЛЯЖ', 120, 820, 3340, 1300, 'sand', {
      light: '#ffd24a', indoor: false, note: 'ПЕСОК ПОМНИТ КАЖДОГО, КТО УШЁЛ В ВОДУ.',
    }),
    area('lifeguard', 'ВЫШКА', 260, 900, 1000, 640, 'sand', {
      light: '#ff8a5d', indoor: false, note: 'СПАСАТЕЛЬ НЕ ВЕРНУЛСЯ С ОБХОДА.',
    }),
    area('rocks', 'СКАЛЫ', 3500, 820, 1180, 700, 'stone', {
      light: '#7de8ff', indoor: false, note: 'В ПЕЩЕРЕ ПАХНЕТ МОКРОЙ ШЕРСТЬЮ.',
    }),
    area('bar', 'БАР «ДАСТ»', 3500, 1560, 1180, 760, 'wood', {
      light: '#ff5dd2', note: 'БАРМЕН НАЛИВАЕТ ТОЛЬКО ТЕМ, КТО ВЫЖИЛ.',
    }),
    area('boardwalk', 'НАБЕРЕЖНАЯ', 1200, 2080, 2320, 420, 'wood', {
      light: '#ffcf5d', indoor: false, note: 'ЗДЕСЬ ТАНЦЕВАЛИ ДО ПРИЛИВА.',
    }),
    area('dunes', 'ДЮНЫ', 3500, 2320, 1180, 760, 'sand', {
      light: '#ff8a5d', indoor: false, note: 'В ДЮНАХ ЧТО-ТО ЗАРЫТО.',
    }),
    area('parking', 'ПАРКОВКА', 120, 2450, 3340, 630, 'asphalt', {
      light: '#ffb36b', indoor: false, note: 'МАШИНЫ ОСТАЛИСЬ. ЛЮДИ — НЕТ.',
    }),
  ],
  walls: [
    wall(120, 120, 4680, 120, { style: 'stone' }),
    wall(120, 3080, 4680, 3080, { style: 'stone' }),
    wall(120, 120, 120, 3080, { style: 'stone' }),
    wall(4680, 120, 4680, 3080, { style: 'stone' }),
    wall(120, 2420, 3400, 2420, { style: 'fence', outdoor: true, gaps: [[760, 1120], [2200, 2500]] }),
    wall(3440, 1520, 3440, 2340, { style: 'wood', gaps: [[1750, 1950]] }),
    wall(3440, 1520, 4660, 1520, { style: 'wood', gaps: [[3800, 4140]] }),
    wall(3440, 2340, 4660, 2340, { style: 'wood', gaps: [[4000, 4260]] }),
    wall(3800, 800, 3800, 1460, { style: 'stone', gaps: [[1050, 1250]] }),
    wall(3800, 800, 4660, 800, { style: 'stone', gaps: [[4150, 4400]] }),
    // pier rails
    wall(1900, 160, 1900, 780, { style: 'wood', outdoor: true, gaps: [[420, 560]] }),
    wall(3500, 160, 3500, 780, { style: 'wood', outdoor: true, gaps: [[420, 560]] }),
    wall(1900, 160, 3500, 160, { style: 'wood', outdoor: true, gaps: [[2550, 2800]] }),
  ],
  props: [
    // parking
    prop('carWreck', 500, 2750, { w: 250, h: 110, rot: -0.08, colliders: [[-65, 0, 54], [0, 0, 54], [65, 0, 54]] }),
    prop('carWreck', 1550, 2700, { w: 250, h: 110, rot: 0.12, colliders: [[-65, 0, 54], [0, 0, 54], [65, 0, 54]] }),
    prop('carWreck', 2700, 2800, { w: 250, h: 110, rot: -0.2, colliders: [[-65, 0, 54], [0, 0, 54], [65, 0, 54]] }),
    prop('dumpster', 3100, 2600, { w: 200, h: 100, rot: 0.1, colliders: [[-60, 0, 50], [60, 0, 50]] }),
    prop('barrel', 2000, 2900, { r: 22 }),
    prop('barrel', 2100, 2950, { r: 22 }),
    prop('lampPost', 1300, 2500, { r: 20 }),
    prop('lampPost', 2500, 2500, { r: 20 }),
    prop('brazier', 1100, 2780, { r: 24 }),
    prop('palm', 1250, 2850, { r: 30 }),
    prop('crate', 1350, 2800, { r: 26 }),
    prop('towel', 1000, 2750, { w: 120, h: 70, rot: 0.2, r: 0, decor: true }),
    // beach
    prop('umbrella', 500, 1700, { r: 34 }),
    prop('umbrella', 1200, 1800, { r: 34 }),
    prop('umbrella', 2200, 1700, { r: 34 }),
    prop('sunbed', 650, 1750, { w: 130, h: 60, rot: 0.2, colliders: [[0, 0, 42]] }),
    prop('sunbed', 1050, 1850, { w: 130, h: 60, rot: -0.14, colliders: [[0, 0, 42]] }),
    prop('towel', 800, 1650, { w: 120, h: 70, rot: 0.1, r: 0, decor: true }),
    prop('towel', 1500, 1750, { w: 120, h: 70, rot: -0.2, r: 0, decor: true }),
    prop('net', 1700, 1450, { w: 300, h: 90, rot: 0.05, r: 0, decor: true }),
    prop('brazier', 1400, 2000, { r: 24 }),
    prop('palm', 300, 1300, { r: 32 }),
    prop('palm', 2800, 1300, { r: 32 }),
    prop('palm', 3000, 1800, { r: 30 }),
    prop('rock', 3200, 1300, { r: 36 }),
    prop('rock', 2500, 900, { r: 40 }),
    // lifeguard
    prop('lifeguard', 600, 1120, { w: 220, h: 190, rot: 0, colliders: [[0, 0, 80]] }),
    prop('bonePile', 780, 1320, { r: 0, decor: true }),
    prop('radio', 760, 1180, { w: 60, h: 40, r: 0, decor: true }),
    prop('bench', 400, 1400, { r: 24 }),
    // pier
    prop('boat', 3050, 430, { w: 300, h: 110, rot: -0.1, colliders: [[-80, 0, 60], [0, 0, 60], [80, 0, 60]] }),
    prop('bonePile', 3280, 560, { r: 0, decor: true }),
    prop('crate', 2200, 300, { r: 28 }),
    prop('crate', 2300, 360, { r: 24 }),
    prop('barrel', 2600, 300, { r: 22 }),
    prop('barrel', 2700, 360, { r: 22 }),
    prop('pierBox', 3300, 620, { w: 150, h: 100, rot: 0.1, colliders: [[0, 0, 54]] }),
    prop('buoy', 2400, 700, { r: 18 }),
    prop('sharkFin', 2900, 800, { r: 26 }),
    // rocks
    prop('rock', 3900, 1000, { r: 54 }),
    prop('rock', 4300, 950, { r: 44 }),
    prop('rock', 4500, 1250, { r: 48 }),
    prop('cave', 4150, 1150, { w: 260, h: 200, rot: 0, colliders: [[-70, 0, 60], [70, 0, 60], [0, 70, 60]] }),
    prop('palm', 3700, 900, { r: 28 }),
    prop('reeds', 3800, 1400, { r: 0, decor: true }),
    // bar
    prop('bar', 4050, 1750, { w: 300, h: 110, rot: 0, colliders: [[-90, 0, 50], [0, 0, 50], [90, 0, 50]] }),
    prop('bonePile', 4200, 1970, { r: 0, decor: true }),
    prop('bench', 3800, 1900, { r: 24 }),
    prop('bench', 4300, 1900, { r: 24 }),
    prop('neon', 4050, 1630, { w: 260, h: 80, rot: 0, r: 0, decor: true }),
    prop('crate', 4450, 1700, { r: 26 }),
    prop('barrel', 3650, 2100, { r: 22 }),
    prop('stage', 4050, 2150, { w: 360, h: 140, rot: 0, colliders: [[-100, 0, 50], [100, 0, 50]] }),
    // dunes
    prop('bonePile', 3800, 2700, { r: 0, decor: true }),
    prop('towel', 4200, 2500, { w: 130, h: 70, rot: 0.4, r: 0, decor: true }),
    prop('rock', 4500, 2900, { r: 38 }),
    prop('palm', 3600, 2850, { r: 30 }),
    ...scatterFoliage(0xbeac4, [
      { x: 160, y: 840, w: 300, h: 1500 },
      { x: 3100, y: 840, w: 300, h: 1500 },
      { x: 120, y: 2320, w: 140, h: 700 },
      { x: 3320, y: 2320, w: 140, h: 700 },
      { x: 3500, y: 820, w: 1180, h: 200 },
    ], 80),
  ],
  markers: [
    marker(700, 1250, 'ЖЕТОН', 'ЖЕТОН УТОНУВШЕГО ПСА НА ВЫШКЕ. НА ОБОРОТЕ — «ДАСТ 2».'),
    marker(3200, 520, 'ЖЕТОН', 'ЖЕТОН В ЛОДКЕ. ВНУТРИ — СОЛЁНАЯ РЫБА И СОБАЧИЙ ОШЕЙНИК.'),
    marker(4050, 1880, 'ЖЕТОН', 'ЖЕТОН В БАРЕ. БАРМЕН ОСТАВИЛ ЕГО ВМЕСТО ЧАЕВЫХ.'),
  ],
  caches: [cache(200, 2600), cache(3200, 2700), cache(2200, 900), cache(4500, 2400), cache(3600, 1900)],
  supplies: [supply(1000, 2500), supply(2800, 1600), supply(3700, 1250, 'valerian'), supply(4400, 2000), supply(1800, 2600, 'milk')],
  waveSpawns: [
    { x: 500, y: 900 }, { x: 3000, y: 900 }, { x: 1800, y: 800 },
    { x: 4000, y: 900 }, { x: 4400, y: 2800 }, { x: 2000, y: 2300 },
    { x: 3200, y: 2800 }, { x: 3700, y: 2100 }, { x: 900, y: 1200 },
  ],
  route: [
    { x: 900, y: 2900 }, { x: 700, y: 1250 }, { x: 3200, y: 520 },
    { x: 4050, y: 1880 }, { x: 900, y: 2900 },
  ],
  annotations: [
    { x: 420, y: 1450, text: 'СОЛЬ В ГЛАЗА', rot: -0.1 },
    { x: 2300, y: 1200, text: 'ДАСТ 2', rot: 0.08 },
    { x: 3860, y: 2040, text: 'МЯУ', rot: -0.16 },
    { x: 4000, y: 2750, text: 'МОРЕ НЕ ЛЮБИТ КОТОВ', rot: 0.06 },
  ],
};

// ---------------------------------------------------------------------------
// 5. ROOF — «КРЫША НЕОН»
// ---------------------------------------------------------------------------
const roof = {
  ground: 'asphalt',
  wallStyle: 'metal',
  border: 'city',
  bounds: { x1: 160, y1: 160, x2: 4640, y2: 3040 },
  spawn: { x: 1800, y: 2880 },
  safe: { x: 1800, y: 2880 },
  extract: { x: 1800, y: 2880 },
  areas: [
    area('roofGarden', 'САД НА КРЫШЕ', 160, 160, 3200, 620, 'grass', {
      light: '#9dff9a', indoor: false, note: 'КТО-ТО ВЫРАЩИВАЛ ЗДЕСЬ ЕДУ. И ЦВЕТЫ.',
    }),
    area('antenna', 'АНТЕННЫ', 3500, 160, 1140, 1340, 'concrete', {
      light: '#ff5dd2', indoor: false, note: 'СИГНАЛ ИДЁТ ВНИЗ, В ГОРОД.',
    }),
    area('main', 'КРЫША', 160, 800, 3200, 1780, 'asphalt', {
      light: '#7de8ff', indoor: false, note: 'ЛУЖИ ОТРАЖАЮТ НЕОН. НЕ СМОТРИ ДОЛГО.',
    }),
    area('neon', 'НЕОН', 3500, 1560, 1140, 940, 'concrete', {
      light: '#ff5dd2', indoor: false, note: 'ВЫВЕСКА ГОРИТ ДАЖЕ КОГДА НЕТ ТОКА.',
    }),
    area('stairwell', 'ЛЕСТНИЧНАЯ', 1180, 2620, 1240, 420, 'concrete', {
      light: '#ffcf5d', note: 'ЕДИНСТВЕННЫЙ ПУТЬ ВНИЗ. ЗАКРЫТ.',
    }),
    area('edge', 'КРАЙ', 3400, 2620, 1240, 420, 'concrete', {
      light: '#ff8a5d', indoor: false, note: 'ВНИЗУ ГОРОД. ОН ЖДЁТ.',
    }),
  ],
  walls: [
    wall(160, 160, 4640, 160, { style: 'metal' }),
    wall(160, 3040, 4640, 3040, { style: 'metal' }),
    wall(160, 160, 160, 3040, { style: 'metal' }),
    wall(4640, 160, 4640, 3040, { style: 'metal' }),
    wall(1180, 2600, 2420, 2600, { gaps: [[1680, 1960]] }),
    wall(1180, 2600, 1180, 3040, { gaps: [[2760, 2900]] }),
    wall(2420, 2600, 2420, 3040, { gaps: [[2760, 2900]] }),
    wall(3460, 160, 3460, 2520, { gaps: [[900, 1180], [2000, 2260]] }),
    wall(3460, 2520, 4660, 2520, { gaps: [[3900, 4160]] }),
    wall(3460, 1480, 4660, 1480, { gaps: [[3800, 4120]] }),
    // antenna platform rails
    wall(3600, 400, 3600, 1200, { style: 'fence', outdoor: true, gaps: [[700, 860]] }),
    wall(3600, 400, 4500, 400, { style: 'fence', outdoor: true, gaps: [[4000, 4200]] }),
    // roof garden planters
    wall(300, 500, 1100, 500, { style: 'wood', outdoor: true, gaps: [[600, 800]] }),
  ],
  props: [
    // main roof
    prop('ac', 600, 1100, { r: 38 }),
    prop('ac', 900, 1100, { r: 38 }),
    prop('ac', 600, 1400, { r: 34 }),
    prop('ac', 2700, 1100, { r: 38 }),
    prop('ac', 3000, 1400, { r: 34 }),
    prop('vent', 1500, 1000, { r: 34 }),
    prop('vent', 2000, 2300, { r: 34 }),
    prop('dish', 2600, 2000, { r: 44 }),
    prop('skylight', 1200, 1800, { w: 380, h: 240, rot: 0.02, colliders: [[-100, 0, 60], [100, 0, 60]] }),
    prop('skylight', 2200, 1700, { w: 300, h: 200, rot: -0.04, colliders: [[0, 0, 90]] }),
    prop('pipes', 400, 2200, { w: 700, h: 30, rot: 0, r: 0, decor: true }),
    prop('pipes', 2900, 2350, { w: 500, h: 30, rot: 0.1, r: 0, decor: true }),
    prop('cable', 1700, 1200, { w: 600, h: 100, r: 0, decor: true }),
    prop('cable', 800, 2100, { w: 500, h: 80, r: 0, decor: true }),
    prop('crate', 1750, 2450, { r: 28 }),
    prop('crate', 1850, 2500, { r: 24 }),
    prop('barrel', 2900, 2600, { r: 22 }),
    prop('bench', 2300, 900, { r: 24 }),
    // roof garden
    prop('planter', 300, 300, { w: 260, h: 110, rot: 0, colliders: [[-60, 0, 44], [60, 0, 44]] }),
    prop('planter', 800, 300, { w: 260, h: 110, rot: 0, colliders: [[-60, 0, 44], [60, 0, 44]] }),
    prop('planter', 1400, 300, { w: 220, h: 110, rot: 0, colliders: [[0, 0, 60]] }),
    prop('pergola', 1900, 450, { r: 150, decor: true }),
    prop('bonePile', 2020, 610, { r: 0, decor: true }),
    prop('tree', 2500, 380, { r: 28 }),
    prop('bench', 3100, 450, { r: 24 }),
    prop('lantern', 1500, 500, { r: 18 }),
    prop('lantern', 2300, 500, { r: 18 }),
    // antenna
    prop('antenna', 4000, 500, { r: 48 }),
    prop('dish', 3700, 800, { r: 42 }),
    prop('dish', 4300, 900, { r: 46 }),
    prop('cabinet', 4220, 620, { w: 90, h: 180, rot: 0, colliders: [[0, -50, 34], [0, 50, 34]] }),
    prop('bonePile', 4140, 760, { r: 0, decor: true }),
    prop('cable', 4000, 800, { w: 500, h: 140, r: 0, decor: true }),
    prop('ac', 3700, 1200, { r: 32 }),
    prop('vent', 4400, 1300, { r: 30 }),
    // neon
    prop('neon', 4050, 1800, { w: 520, h: 160, rot: 0, r: 0, decor: true }),
    prop('billboard', 4000, 2250, { w: 460, h: 200, rot: 0, colliders: [[-150, 0, 50], [150, 0, 50]] }),
    prop('generator', 4300, 2050, { w: 180, h: 120, rot: 0, colliders: [[0, 0, 70]] }),
    prop('bonePile', 4180, 2180, { r: 0, decor: true }),
    prop('cable', 4050, 2050, { w: 400, h: 90, r: 0, decor: true }),
    prop('ac', 3700, 2300, { r: 34 }),
    // edge
    prop('waterTower', 4400, 2800, { r: 100 }),
    prop('fireEscape', 3600, 2850, { w: 220, h: 160, rot: 0, r: 0, decor: true }),
    prop('billboard', 2900, 2900, { w: 320, h: 150, rot: 0.05, colliders: [[-100, 0, 44], [100, 0, 44]] }),
    prop('ac', 2600, 2800, { r: 32 }),
    // stairwell
    prop('desk', 1400, 2850, { w: 200, h: 90, rot: 0.02, colliders: [[0, 0, 58]] }),
    prop('cabinet', 2200, 2850, { w: 90, h: 180, rot: 1.5, colliders: [[0, -50, 34], [0, 50, 34]] }),
    prop('pipes', 1700, 2700, { w: 500, h: 26, rot: 0, r: 0, decor: true }),
    prop('ac', 1500, 2780, { r: 34 }),
    prop('ac', 2100, 2780, { r: 34 }),
    prop('barrel', 2250, 2900, { r: 22 }),
    prop('neon', 1800, 2700, { w: 260, h: 70, rot: 0, r: 0, decor: true }),
    ...scatterFoliage(0x9e0f, [
      { x: 160, y: 160, w: 3200, h: 180 },
      { x: 160, y: 700, w: 3200, h: 120 },
      { x: 160, y: 2500, w: 3200, h: 120 },
      { x: 3300, y: 160, w: 140, h: 1300 },
    ], 70),
  ],
  markers: [
    marker(4050, 700, 'ЧИП', 'ЧИП ИЗ БЛОКА АНТЕНН. НА НЁМ ЗАПИСАН ГОЛОС БАРСИКА.'),
    marker(4050, 2080, 'ЧИП', 'ЧИП ИЗ ГЕНЕРАТОРА НЕОНА. ВЫВЕСКА ГОРИТ ДАЖЕ БЕЗ НЕГО.'),
    marker(1900, 560, 'ЧИП', 'ЧИП ИЗ САДА НА КРЫШЕ. ПОД ЛИСТЬЯМИ — СОБАЧЬЯ КОСТЬ.'),
  ],
  caches: [cache(400, 900), cache(3000, 800), cache(2800, 2700), cache(4100, 1300), cache(700, 2700)],
  supplies: [supply(1200, 900), supply(2300, 1400), supply(3800, 1600, 'valerian'), supply(4300, 2400), supply(800, 1800, 'milk')],
  waveSpawns: [
    { x: 500, y: 1000 }, { x: 2800, y: 1000 }, { x: 4100, y: 500 },
    { x: 4000, y: 2400 }, { x: 600, y: 2800 }, { x: 3000, y: 2800 },
    { x: 2000, y: 1200 }, { x: 900, y: 1800 }, { x: 3300, y: 1800 },
  ],
  route: [
    { x: 1800, y: 2880 }, { x: 1900, y: 560 }, { x: 4050, y: 700 },
    { x: 4050, y: 2080 }, { x: 1800, y: 2880 },
  ],
  annotations: [
    { x: 1660, y: 740, text: 'НЕ СПАТЬ', rot: -0.08 },
    { x: 2600, y: 1750, text: 'VHS', rot: 0.1 },
    { x: 3860, y: 2150, text: 'БАЛАШИХА', rot: -0.06 },
    { x: 3500, y: 2780, text: 'НЕ СМОТРИ ВНИЗ', rot: 0.12 },
  ],
};

// ---------------------------------------------------------------------------
// 6. METRO — «МЕТРО ГЛУБИНА»
// ---------------------------------------------------------------------------
const metro = {
  ground: 'stone',
  wallStyle: 'tile',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 2400, y: 2900 },
  safe: { x: 2400, y: 2900 },
  extract: { x: 2400, y: 2900 },
  areas: [
    area('tracks', 'ПУТИ', 120, 300, 4560, 700, 'stone', {
      light: '#8cff5d', note: 'ПОЕЗД НЕ ПРИДЁТ. ОН УЖЕ ЗДЕСЬ.',
    }),
    area('platform', 'ПЛАТФОРМА', 1200, 1040, 2400, 1280, 'tile', {
      light: '#7de8ff', note: 'ЖЁЛТАЯ ЛИНИЯ — ЕДИНСТВЕННОЕ, ЧТО ЕЩЁ ДЕРЖИТ.',
    }),
    area('vestibule', 'ВЕСТИБЮЛЬ', 1200, 2340, 2400, 740, 'tile', {
      light: '#ffd24a', note: 'ТУРНИКЕТЫ ОТКРЫТЫ. КАССА — НЕТ.',
    }),
    area('tunnel', 'ТОННЕЛЬ', 120, 300, 980, 2000, 'stone', {
      light: '#8cff5d', note: 'ЗДЕСЬ ЖИВУТ ТЕ, КТО НЕ ДОЖДАЛСЯ ПОЕЗДА.',
    }),
    area('utility', 'ТЕХЗОНА', 3700, 300, 960, 1100, 'tile', {
      light: '#7de8ff', note: 'ЩИТКИ ГОРЯТ. РУБИЛЬНИКОВ НЕТ.',
    }),
    area('ticket', 'КАССА', 3700, 1560, 960, 940, 'tile', {
      light: '#ffd24a', note: 'РАСПИСАНИЕ ОБОРВАНО НА 1997-М.',
    }),
    area('shops', 'ЛАВКИ', 3700, 2560, 960, 520, 'tile', {
      light: '#ff8a5d', note: 'КИОСК ЗАКРЫТ ИЗНУТРИ.',
    }),
  ],
  walls: [
    wall(120, 120, 4680, 120, { style: 'tile' }),
    wall(120, 3080, 4680, 3080, { style: 'tile' }),
    wall(120, 120, 120, 3080, { style: 'tile' }),
    wall(4680, 120, 4680, 3080, { style: 'tile' }),
    wall(1140, 1040, 1140, 3060, { gaps: [[2400, 2700], [1300, 1500]] }),
    wall(3660, 1040, 3660, 3060, { gaps: [[1800, 2100], [2600, 2900]] }),
    wall(1180, 1020, 3620, 1020, { gaps: [[1650, 1980], [2800, 3140]] }),
    wall(1180, 2340, 3620, 2340, { gaps: [[2140, 2480]] }),
    wall(3660, 1540, 4660, 1540, { gaps: [[4100, 4380]] }),
    wall(3660, 2520, 4660, 2520, { gaps: [[4100, 4380]] }),
    wall(3660, 1420, 3660, 1560, { gaps: [] }),
    wall(3660, 1420, 4660, 1420, { gaps: [[4150, 4400]] }),
    // tunnel mouth
    wall(1080, 500, 1080, 900, { gaps: [[640, 760]] }),
    wall(1080, 1700, 1080, 2200, { gaps: [[1880, 2020]] }),
    // platform furniture line
    wall(1500, 1600, 1500, 2000, { style: 'metal', gaps: [[1720, 1840]] }),
  ],
  props: [
    // train
    prop('train', 2400, 680, { w: 1500, h: 260, rot: 0, colliders: [[-600, 0, 100], [-360, 0, 100], [-120, 0, 100], [120, 0, 100], [360, 0, 100], [600, 0, 100]] }),
    prop('bonePile', 2530, 940, { r: 0, decor: true }),
    prop('rails', 2400, 680, { w: 4400, h: 150, rot: 0, r: 0, decor: true }),
    prop('fusebox', 2200, 500, { w: 80, h: 120, rot: 0, r: 0, decor: true }),
    // platform
    prop('pillar', 1500, 1250, { r: 34 }),
    prop('pillar', 1500, 1800, { r: 34 }),
    prop('pillar', 2100, 1250, { r: 34 }),
    prop('pillar', 2100, 1800, { r: 34 }),
    prop('pillar', 2700, 1250, { r: 34 }),
    prop('pillar', 2700, 1800, { r: 34 }),
    prop('pillar', 3300, 1250, { r: 34 }),
    prop('pillar', 3300, 1800, { r: 34 }),
    prop('bench', 1800, 2150, { r: 26 }),
    prop('bench', 2400, 2150, { r: 26 }),
    prop('bench', 3000, 2150, { r: 26 }),
    prop('vending', 3400, 2100, { w: 100, h: 170, rot: 1.5, colliders: [[0, -50, 38], [0, 50, 38]] }),
    prop('vending', 1300, 1500, { w: 100, h: 170, rot: -1.5, colliders: [[0, -50, 38], [0, 50, 38]] }),
    prop('nest', 2000, 1500, { r: 0, decor: true }),
    prop('nest', 3100, 1600, { r: 0, decor: true }),
    // vestibule
    prop('turnstile', 2400, 2460, { w: 420, h: 100, rot: 0, colliders: [[-140, 0, 34], [-50, 0, 34], [50, 0, 34], [140, 0, 34]] }),
    prop('kiosk', 1500, 2850, { w: 190, h: 130, rot: 0, colliders: [[0, 0, 64]] }),
    prop('bench', 3100, 2850, { r: 26 }),
    prop('locker', 3500, 2800, { w: 90, h: 200, rot: 1.5, colliders: [[0, -50, 34], [0, 50, 34]] }),
    prop('pipes', 1200, 2400, { w: 400, h: 26, rot: 0, r: 0, decor: true }),
    prop('cart', 900, 2900, { w: 180, h: 90, rot: 0.2, colliders: [[0, 0, 58]] }),
    prop('bench', 1900, 2880, { r: 26 }),
    prop('bench', 2900, 2880, { r: 26 }),
    prop('vending', 3500, 2800, { w: 100, h: 170, rot: 3.14, colliders: [[0, -50, 38], [0, 50, 38]] }),
    prop('pillar', 2100, 2760, { r: 30 }),
    prop('pillar', 2700, 2760, { r: 30 }),
    // ticket hall
    prop('ticket', 4200, 2000, { w: 300, h: 120, rot: 0, colliders: [[-80, 0, 46], [80, 0, 46]] }),
    prop('bonePile', 4310, 1930, { r: 0, decor: true }),
    prop('desk', 4200, 1680, { w: 220, h: 90, rot: 0.02, colliders: [[0, 0, 58]] }),
    prop('cabinet', 4550, 1800, { w: 90, h: 180, rot: 1.5, colliders: [[0, -50, 34], [0, 50, 34]] }),
    prop('safe', 4400, 2400, { w: 120, h: 120, rot: 0, colliders: [[0, 0, 64]] }),
    prop('vending', 3800, 2200, { w: 100, h: 170, rot: -1.5, colliders: [[0, -50, 38], [0, 50, 38]] }),
    // utility
    prop('generator', 4100, 600, { w: 200, h: 140, rot: 0, colliders: [[0, 0, 74]] }),
    prop('bonePile', 4200, 960, { r: 0, decor: true }),
    prop('generator', 4400, 900, { w: 200, h: 140, rot: 0, colliders: [[0, 0, 74]] }),
    prop('fusebox', 3800, 500, { w: 80, h: 120, rot: 0, r: 0, decor: true }),
    prop('fusebox', 3800, 900, { w: 80, h: 120, rot: 0, r: 0, decor: true }),
    prop('pipes', 4000, 1250, { w: 600, h: 26, rot: 0, r: 0, decor: true }),
    prop('pipes', 4500, 500, { w: 300, h: 26, rot: 1.57, r: 0, decor: true }),
    prop('cart', 3900, 1200, { w: 180, h: 90, rot: -0.3, colliders: [[0, 0, 58]] }),
    // tunnel
    prop('cart', 600, 1500, { w: 180, h: 90, rot: 1.1, colliders: [[0, 0, 58]] }),
    prop('pipes', 600, 800, { w: 700, h: 26, rot: 1.57, r: 0, decor: true }),
    prop('nest', 500, 1200, { r: 0, decor: true }),
    prop('nest', 800, 1900, { r: 0, decor: true }),
    prop('locker', 300, 1800, { w: 90, h: 200, rot: 1.57, colliders: [[0, -50, 34], [0, 50, 34]] }),
    // shops
    prop('kiosk', 4000, 2800, { w: 190, h: 130, rot: 0, colliders: [[0, 0, 64]] }),
    prop('bench', 4400, 2800, { r: 26 }),
    ...scatterFoliage(0x9e7a, [
      { x: 120, y: 280, w: 950, h: 120 },
      { x: 120, y: 2280, w: 950, h: 120 },
    ], 24),
  ],
  markers: [
    marker(2400, 880, 'ПРЕДОХРАНИТЕЛЬ', 'ПРЕДОХРАНИТЕЛЬ ИЗ ПОЕЗДА. В ВАГОНЕ ВСЁ ЕЩЁ ГОРИТ СВЕТ.'),
    marker(4200, 1880, 'ПРЕДОХРАНИТЕЛЬ', 'ПРЕДОХРАНИТЕЛЬ ИЗ КАССЫ. РАСПИСАНИЕ ОБРЫВАЕТСЯ НА 1997 ГОДЕ.'),
    marker(4100, 900, 'ПРЕДОХРАНИТЕЛЬ', 'ПРЕДОХРАНИТЕЛЬ ИЗ ТЕХЗОНЫ. ЩИТОК ЕЩЁ ТЁПЛЫЙ.'),
  ],
  caches: [cache(300, 500), cache(1000, 2600), cache(4400, 1300), cache(4500, 2900), cache(2000, 1200)],
  supplies: [supply(1600, 2600), supply(3000, 1500), supply(3800, 1700, 'valerian'), supply(4400, 2600), supply(2100, 2000, 'milk')],
  waveSpawns: [
    { x: 500, y: 500 }, { x: 800, y: 2000 }, { x: 1800, y: 1200 },
    { x: 3000, y: 1400 }, { x: 4300, y: 700 }, { x: 4300, y: 2200 },
    { x: 1600, y: 2600 }, { x: 3200, y: 2800 }, { x: 2400, y: 1600 },
  ],
  route: [
    { x: 2400, y: 2900 }, { x: 2400, y: 880 }, { x: 4200, y: 1880 },
    { x: 4100, y: 900 }, { x: 2400, y: 2900 },
  ],
  annotations: [
    { x: 1380, y: 2580, text: 'ПОЕЗД НЕ ПРИДЁТ', rot: -0.06 },
    { x: 2500, y: 1520, text: 'МЯУ', rot: 0.12 },
    { x: 3820, y: 2360, text: 'ВЫХОДА НЕТ', rot: -0.16 },
    { x: 1200, y: 620, text: '1997', rot: 0.08 },
  ],
  zones: [
    { x: 1700, y: 680, r: 150, type: 'damage', name: 'КОНТАКТНЫЙ РЕЛЬС' },
    { x: 3100, y: 680, r: 150, type: 'damage', name: 'КОНТАКТНЫЙ РЕЛЬС' },
  ],
};

// ---------------------------------------------------------------------------
// 7. BALASHIKHA — «ДВОР»
// ---------------------------------------------------------------------------
const balashikha = {
  ground: 'asphalt',
  wallStyle: 'brick',
  bounds: { x1: 120, y1: 120, x2: 4680, y2: 3080 },
  spawn: { x: 2400, y: 2900 },
  safe: { x: 2400, y: 2900 },
  extract: { x: 2400, y: 2900 },
  areas: [
    area('park', 'ПАРК', 120, 120, 980, 780, 'grass', {
      light: '#9dff9a', indoor: false, note: 'ЗДЕСЬ ВСЁ НАЧАЛОСЬ.',
    }),
    area('garages', 'ГАРАЖИ', 120, 1000, 980, 2080, 'concrete', {
      light: '#ffcf5d', indoor: false, note: 'В ОДНОМ ИЗ НИХ ЖИВЁТ БАРОН.',
    }),
    area('schoolyard', 'ШКОЛЬНЫЙ ДВОР', 1200, 120, 2400, 780, 'grass', {
      light: '#7de8ff', indoor: false, note: 'ЗВОНОК БЫЛ В 1997-М.',
    }),
    area('yard', 'ДВОР', 1200, 1000, 2400, 1300, 'asphalt', {
      light: '#ffd24a', indoor: false, note: 'КОТЫ РУЛЯТ. ПСЫ ЗНАЮТ.',
    }),
    area('arch', 'АРКА', 1200, 2400, 2400, 680, 'asphalt', {
      light: '#ff8a5d', indoor: false, note: 'ВЫХОД В ГОРОД. ОН НЕ ЖДЁТ.',
    }),
    area('playground', 'ПЛОЩАДКА', 3700, 1000, 960, 1300, 'sand', {
      light: '#ffcf5d', indoor: false, note: 'КАЧЕЛИ СКРИПЯТ ИМЕНАМИ.',
    }),
    area('house', 'ПОДЪЕЗД', 3700, 2400, 960, 680, 'stone', {
      light: '#ffb36b', note: 'ДВЕРЬ ОТКРЫТА. ПОЧТОВЫЕ ЯЩИКИ ПОЛНЫ.',
    }),
    area('parkEast', 'ПАРК', 3700, 120, 960, 780, 'grass', {
      light: '#9dff9a', indoor: false, note: 'БЕРЁЗЫ ШЕПЧУТ «МЯУ».',
    }),
  ],
  walls: [
    wall(120, 120, 4680, 120, { style: 'brick' }),
    wall(120, 3080, 4680, 3080, { style: 'brick' }),
    wall(120, 120, 120, 3080, { style: 'brick' }),
    wall(4680, 120, 4680, 3080, { style: 'brick' }),
    wall(1120, 120, 1120, 3060, { style: 'brick', gaps: [[700, 900], [2000, 2250]] }),
    wall(3660, 120, 3660, 3060, { style: 'brick', gaps: [[700, 900], [1800, 2100]] }),
    wall(120, 940, 1120, 940, { style: 'fence', outdoor: true, gaps: [[500, 700]] }),
    wall(1200, 940, 3620, 940, { style: 'fence', outdoor: true, gaps: [[2200, 2500]] }),
    wall(3660, 940, 4660, 940, { style: 'fence', outdoor: true, gaps: [[4100, 4360]] }),
    wall(3660, 2360, 4660, 2360, { style: 'brick', gaps: [[4020, 4300]] }),
    // garage row
    wall(160, 1160, 1060, 1160, { style: 'brick', gaps: [[400, 620]] }),
    wall(160, 1760, 1060, 1760, { style: 'brick', gaps: [[700, 900]] }),
    wall(160, 2360, 1060, 2360, { style: 'brick', gaps: [[300, 500]] }),
    wall(160, 1160, 160, 2940, { style: 'brick', gaps: [[1500, 1700], [2400, 2600]] }),
    // playground fence
    wall(3760, 1020, 3760, 2280, { style: 'fence', outdoor: true, gaps: [[1500, 1700]] }),
    wall(3760, 1020, 4560, 1020, { style: 'fence', outdoor: true, gaps: [[4100, 4300]] }),
    wall(3760, 2280, 4560, 2280, { style: 'fence', outdoor: true, gaps: [[4000, 4260]] }),
  ],
  props: [
    // yard
    prop('car', 2300, 1500, { w: 280, h: 130, rot: 0.1, colliders: [[-80, 0, 58], [0, 0, 58], [80, 0, 58]] }),
    prop('playground', 1700, 1900, { r: 60 }),
    prop('swing', 3000, 1800, { r: 80 }),
    prop('bench', 2000, 1300, { r: 26 }),
    prop('bench', 2800, 1300, { r: 26 }),
    prop('bench', 2150, 2800, { r: 26 }),
    prop('bench', 2650, 2800, { r: 26 }),
    prop('birch', 2000, 2860, { r: 28 }),
    prop('birch', 2800, 2860, { r: 28 }),
    prop('table', 2400, 2720, { w: 160, h: 90, rot: 0, colliders: [[0, 0, 54]] }),
    prop('shrine', 3000, 2900, { r: 28 }),
    prop('table', 2600, 2000, { w: 170, h: 90, rot: -0.08, colliders: [[0, 0, 56]] }),
    prop('clothesline', 1400, 2200, { w: 500, h: 80, rot: 0, r: 0, decor: true }),
    prop('dumpster', 3300, 1100, { w: 200, h: 100, rot: 0.06, colliders: [[-60, 0, 50], [60, 0, 50]] }),
    prop('birch', 1400, 1200, { r: 30 }),
    prop('birch', 3400, 1500, { r: 30 }),
    prop('birch', 1600, 1700, { r: 28 }),
    prop('sandbox', 3400, 2100, { w: 220, h: 160, rot: 0.04, r: 0, decor: true }),
    // schoolyard
    prop('birch', 1500, 400, { r: 34 }),
    prop('birch', 1900, 300, { r: 30 }),
    prop('birch', 3200, 400, { r: 34 }),
    prop('bench', 2400, 600, { r: 24 }),
    prop('lampPost', 2200, 700, { r: 16 }),
    prop('lampPost', 2800, 700, { r: 16 }),
    // park
    prop('birch', 350, 350, { r: 36 }),
    prop('birch', 750, 300, { r: 30 }),
    prop('shrine', 500, 650, { r: 30 }),
    prop('bench', 300, 700, { r: 24 }),
    prop('lampPost', 800, 600, { r: 16 }),
    // garages
    prop('garage', 380, 1400, { w: 420, h: 220, rot: 0, colliders: [[-120, 0, 60], [0, 0, 60], [120, 0, 60]] }),
    prop('garage', 380, 2000, { w: 420, h: 220, rot: 0, colliders: [[-120, 0, 60], [0, 0, 60], [120, 0, 60]] }),
    prop('garage', 380, 2600, { w: 420, h: 220, rot: 0, colliders: [[-120, 0, 60], [0, 0, 60], [120, 0, 60]] }),
    prop('dogHouse', 820, 2450, { w: 180, h: 150, rot: 0, colliders: [[0, 0, 74]] }),
    prop('bonePile', 900, 2670, { r: 0, decor: true }),
    prop('pot', 620, 2660, { r: 18 }),
    prop('barrel', 850, 1300, { r: 22 }),
    prop('barrel', 900, 1380, { r: 22 }),
    prop('carWreck', 700, 2850, { w: 250, h: 110, rot: 0.3, colliders: [[-65, 0, 54], [0, 0, 54], [65, 0, 54]] }),
    // playground
    prop('swing', 4200, 1400, { r: 80 }),
    prop('slide', 3900, 1900, { r: 50 }),
    prop('sandbox', 4400, 2000, { w: 200, h: 150, rot: 0, r: 0, decor: true }),
    prop('shrine', 4100, 1150, { r: 30 }),
    prop('bonePile', 4210, 1320, { r: 0, decor: true }),
    prop('bench', 4500, 1600, { r: 24 }),
    prop('tree', 4500, 1250, { r: 28 }),
    // house
    prop('apartment', 4200, 2780, { w: 860, h: 480, rot: 0, colliders: blockColliders(860, 480, 160, 60) }),
    prop('mailboxes', 3860, 2500, { w: 210, h: 120, rot: 0, r: 0, decor: true }),
    prop('dumpster', 3800, 2550, { w: 200, h: 100, rot: 0.1, colliders: [[-60, 0, 50], [60, 0, 50]] }),
    prop('bench', 3900, 3000, { r: 24 }),
    prop('barrel', 4500, 3000, { r: 22 }),
    ...scatterFoliage(0xba1a5, [
      { x: 160, y: 160, w: 900, h: 700 },
      { x: 1200, y: 160, w: 2400, h: 700 },
      { x: 3700, y: 160, w: 900, h: 700 },
      { x: 120, y: 1000, w: 120, h: 2000 },
      { x: 3600, y: 1000, w: 80, h: 2000 },
    ], 90),
  ],
  markers: [
    marker(700, 2600, 'МЕТКА', 'МЕТКА В ГАРАЖЕ БАРОНА. НА СТЕНЕ — ЦАРАПИНЫ В ФОРМЕ КОРОНЫ.'),
    marker(4100, 1250, 'МЕТКА', 'МЕТКА НА ПЛОЩАДКЕ. КТО-ТО ПОСТАВИЛ СВЕЧКУ У КАЧЕЛЕЙ.'),
    marker(3900, 2450, 'МЕТКА', 'МЕТКА В ПОДЪЕЗДЕ. В ПОЧТОВОМ ЯЩИКЕ — РЫБЬЯ КОСТЬ.'),
  ],
  caches: [cache(300, 1300), cache(3000, 300), cache(4400, 800), cache(500, 2950), cache(1800, 2300)],
  supplies: [supply(1500, 600), supply(3000, 1200), supply(4300, 1500, 'valerian'), supply(4100, 2450), supply(2500, 1700, 'milk')],
  waveSpawns: [
    { x: 500, y: 500 }, { x: 500, y: 2700 }, { x: 1500, y: 300 },
    { x: 3400, y: 300 }, { x: 3900, y: 500 }, { x: 4400, y: 1800 },
    { x: 3000, y: 2800 }, { x: 1800, y: 2500 }, { x: 2400, y: 1200 },
  ],
  route: [
    { x: 2400, y: 2900 }, { x: 700, y: 2600 }, { x: 4100, y: 1250 },
    { x: 3900, y: 2450 }, { x: 2400, y: 2900 },
  ],
  annotations: [
    { x: 1500, y: 2250, text: 'БАЛАШИХА', rot: -0.07 },
    { x: 3000, y: 1250, text: 'КОТЫ РУЛЯТ', rot: 0.1 },
    { x: 4100, y: 1050, text: 'МЯУ', rot: -0.2 },
    { x: 3800, y: 2900, text: 'ЗДЕСЬ ВСЁ НАЧАЛОСЬ', rot: 0.04 },
  ],
};

export const LEVELS = { warehouse, garden, beach, roof, metro, balashikha, aztec };

export const LEVEL_BY_ID = LEVELS;
