/*
 * SkyRift - a modern take on the classic helicopter cave game.
 *
 * Coordinate system: the playable world is always H (720) units tall.
 * The canvas is scaled so those 720 units fill the screen height on
 * laptops, while on tall portrait phones extra rock is shown above and
 * below. Everything is rendered at the device's pixel ratio for crisp
 * graphics on retina / high-DPI screens.
 */
(function () {
  'use strict';

  /* ================================================================
   * Constants & tuning
   * ================================================================ */
  const H = 720;            // world height in units
  const MIN_W = 560;        // narrowest visible world width (portrait phones)
  const SEG = 24;           // cave segment width
  const STEP = 1 / 120;     // fixed physics step
  const GRAV = 1150;        // gravity (units/s^2)
  const LIFT = 2550;        // upward thrust while holding
  const MAX_VY = 480;       // vertical speed cap
  const COIN_VALUE = 25;
  const MAX_LEVEL_SHOWN = 30;

  // Collision points around the helicopter (local coordinates)
  const HIT = [
    [25, 0], [20, -9], [20, 9], [6, -13], [6, 13], [-12, -10], [-12, 10],
    [-28, -3], [-46, -6], [-48, -16], [0, -21], [14, -21], [-14, -21],
    [-12, 19], [16, 19],
  ];

  const THEMES = [
    { name: 'Sunset Canyon',  sky: ['#160f3a', '#4a2370', '#ff8a5c'], sun: '255,196,120', far: '#3b2366', near: '#261645', wall: ['#0f0922', '#2a1846'], edge: '255,170,120', obs: '255,122,89',  star: 0.6 },
    { name: 'Midnight Reef',  sky: ['#050b1f', '#0d2b55', '#1fa2ff'], sun: '140,220,255', far: '#0f2c52', near: '#0a1f3d', wall: ['#030817', '#0b2342'], edge: '90,210,255',  obs: '80,240,255',  star: 1.0 },
    { name: 'Emerald Hollow', sky: ['#03140f', '#0b3d2e', '#46e08f'], sun: '190,255,200', far: '#0e3b2c', near: '#0a2a20', wall: ['#020b08', '#0b2f22'], edge: '110,255,170', obs: '200,255,120', star: 0.8 },
    { name: 'Neon Abyss',     sky: ['#0b0020', '#2d0b5a', '#d42fff'], sun: '255,120,240', far: '#2a0c52', near: '#1a0738', wall: ['#060016', '#1d0840'], edge: '255,90,220',  obs: '120,255,240', star: 1.0 },
    { name: 'Ember Rift',     sky: ['#1a0606', '#4f1410', '#ff6a2f'], sun: '255,200,120', far: '#4a1712', near: '#2e0d0a', wall: ['#100303', '#2e0e0a'], edge: '255,170,80',  obs: '255,80,60',   star: 0.4 },
    { name: 'Glacier Dawn',   sky: ['#0c1630', '#3b5a8f', '#ffd1e8'], sun: '255,240,250', far: '#405b8a', near: '#2a3f66', wall: ['#081022', '#22365c'], edge: '200,235,255', obs: '255,150,200', star: 0.5 },
  ];

  /*
   * Difficulty curve - the game starts simple and adds one idea at a time:
   *   Level 1-2 : wide, gently curving cave, no obstacles - just learn to fly
   *   Level 3   : pillars appear (small and far apart)
   *   Level 6   : some pillars start moving
   *   Level 3-15: everything gradually gets faster, narrower, twistier and busier
   * Tweak the numbers below to change how levels feel.
   */
  const OBSTACLES_FROM = 3;
  const MOVING_FROM = 6;
  const RAMP_LEVELS = 14;   // levels it takes to reach full difficulty

  function levelConfig(n) {
    const k = Math.min((n - 1) / RAMP_LEVELS, 1);                                   // 0 at level 1 -> 1 at level 15
    const ko = clamp((n - OBSTACLES_FROM) / (RAMP_LEVELS - OBSTACLES_FROM + 1), 0, 1); // obstacle ramp
    return {
      level: n,
      speed: Math.min(240 + 300 * k + Math.max(0, n - 15) * 6, 620), // forward speed
      gap: lerp(440, 210, k),                                       // cave opening
      shrink: 0.04 + 0.08 * k,                                      // how much the cave narrows during a level
      jag: lerp(6, 40, k),                                          // wall roughness
      wander: lerp(0.25, 1.55, k),                                  // how much the cave snakes
      obstacles: n >= OBSTACLES_FROM,
      obsMin: lerp(1700, 450, ko),                                  // obstacle spacing
      obsMax: lerp(2300, 700, ko),
      obsSize: [lerp(0.2, 0.3, ko), lerp(0.28, 0.44, ko)],           // obstacle height (share of gap)
      clear: lerp(175, 112, k),                                     // guaranteed flying room past obstacles
      moving: n >= MOVING_FROM ? Math.min((n - MOVING_FROM + 1) * 0.1, 0.6) : 0, // chance a pillar moves
      length: Math.min(400 + (n - 1) * 100, 2000),                  // metres to finish
      intro: n === 1 ? 'Hold to climb, release to dive'
        : n === OBSTACLES_FROM ? 'New: pillars ahead!'
        : n === MOVING_FROM ? 'New: moving pillars!'
        : null,
      theme: THEMES[(n - 1) % THEMES.length],
    };
  }

  /* ================================================================
   * Helpers
   * ================================================================ */
  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hash = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  function rr(c, x, y, w, h, r) { // rounded-rect path (works in all browsers)
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* ================================================================
   * Save data (localStorage, safely wrapped)
   * ================================================================ */
  const SAVE_KEY = 'skyrift.save.v1';
  const save = { unlocked: 1, best: 0, muted: false };
  try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch (e) { /* ignore */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

  /* ================================================================
   * Canvas & sizing
   * ================================================================ */
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const sfx = new window.SoundFX();
  sfx.muted = !!save.muted;

  let dpr = 1, scale = 1, viewW = MIN_W, viewH = H, offY = 0;
  let grads = {};
  let stars = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(canvas.height / H, canvas.width / MIN_W);
    viewW = canvas.width / scale;
    viewH = canvas.height / scale;
    offY = (viewH - H) / 2;
    buildGradients();
    initStars();
  }

  function buildGradients() {
    const th = G.theme || THEMES[0];
    const top = -offY - 40, bot = H + offY + 40;
    const sky = ctx.createLinearGradient(0, top, 0, bot);
    sky.addColorStop(0, th.sky[0]);
    sky.addColorStop(0.55, th.sky[1]);
    sky.addColorStop(1, th.sky[2]);
    const wallT = ctx.createLinearGradient(0, top, 0, H * 0.45);
    wallT.addColorStop(0, th.wall[0]);
    wallT.addColorStop(1, th.wall[1]);
    const wallB = ctx.createLinearGradient(0, H * 0.55, 0, bot);
    wallB.addColorStop(0, th.wall[1]);
    wallB.addColorStop(1, th.wall[0]);
    const haze = ctx.createLinearGradient(0, 260, 0, H);
    haze.addColorStop(0, `rgba(${th.sun},0)`);
    haze.addColorStop(1, `rgba(${th.sun},0.16)`);
    const cx = viewW / 2, cy = H / 2;
    const vig = ctx.createRadialGradient(cx, cy, Math.min(viewW, viewH) * 0.35, cx, cy, Math.max(viewW, viewH) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.5)');
    grads = { sky, wallT, wallB, haze, vig };
  }

  function initStars() {
    stars = [];
    const n = Math.round(viewW * viewH / 5200);
    for (let i = 0; i < n; i++) {
      stars.push({ x: Math.random(), y: rand(-offY, H * 0.75), r: rand(0.6, 2), tw: rand(1, 4), ph: rand(0, 6.28) });
    }
  }

  const heliScreenX = () => clamp(viewW * 0.22, 110, 320);

  /* ================================================================
   * Game state
   * ================================================================ */
  const G = {
    mode: 'menu',      // menu | play | dying | over | cleared
    demo: true,        // attract mode behind the menu
    paused: false,
    started: false,    // waits for first press each level
    level: 1,
    cfg: null,
    theme: THEMES[0],
    time: 0,
    camX: 0,
    speed: 0,
    endX: Infinity,
    baseScore: 0,      // score banked from previous levels in this run
    levelCoins: 0,
    thrust: false,
    shake: 0,
    flash: 0,
    timer: 0,
    emitAcc: 0,
  };
  const heli = { x: 0, y: H / 2, vy: 0, tilt: 0, rotor: 0, alive: true };
  let cave = { x0: 0, top: [], bot: [] };
  let gen = {};
  let obstacles = [], coins = [], particles = [];

  /* ================================================================
   * Cave generation
   * ================================================================ */
  function caveAt(x) {
    const n = cave.top.length;
    if (n < 2) return { top: 0, bot: H };
    let f = (x - cave.x0) / SEG;
    f = clamp(f, 0, n - 1.001);
    const i = Math.floor(f), t = f - i;
    return { top: lerp(cave.top[i], cave.top[i + 1], t), bot: lerp(cave.bot[i], cave.bot[i + 1], t) };
  }

  function genNext() {
    const c = G.cfg;
    const x = cave.x0 + cave.top.length * SEG;
    const prog = clamp(x / (G.endX || 1), 0, 1);
    let gap = c.gap * (1 - c.shrink * prog);
    if (x < 900) gap = lerp(560, gap, smooth(x / 900));
    if (x > G.endX) gap = lerp(gap, 560, smooth((x - G.endX) / 600));

    const half = gap / 2, lo = 30 + half, hi = H - 30 - half;
    if (x < 600 || x > G.endX) gen.target = H / 2;
    else if (Math.abs(gen.target - gen.center) < 6) {
      gen.target = clamp(gen.center + rand(-1, 1) * 230 * c.wander, lo, hi);
    }
    const maxStep = 3 + 3 * c.wander;
    gen.center += clamp((gen.target - gen.center) * 0.05, -maxStep, maxStep);
    gen.center = clamp(gen.center, lo, hi);

    gen.jt = gen.jt * 0.72 + rand(-0.5, 0.5) * c.jag * 0.7;
    gen.jb = gen.jb * 0.72 + rand(-0.5, 0.5) * c.jag * 0.7;
    const top = clamp(gen.center - half + gen.jt, 10, H - 10);
    const bot = clamp(gen.center + half + gen.jb, 10, H - 10);
    cave.top.push(top);
    cave.bot.push(bot);

    if (G.demo) return;

    // Obstacles
    if (c.obstacles && x >= gen.nextObs && x < G.endX - 300) {
      spawnObstacle(x, gen.center, gap);
      gen.nextObs = x + rand(c.obsMin, c.obsMax);
    }
    // Coin trails
    if (x >= gen.nextCoin && x < G.endX - 200) {
      gen.coinRun = 5 + Math.floor(Math.random() * 4);
      gen.coinI = 0;
      gen.coinPh = rand(0, 6.28);
      gen.nextCoin = x + rand(1000, 1700);
    }
    if (gen.coinRun > 0 && Math.round(x / SEG) % 2 === 0) {
      const y = gen.center + Math.sin(gen.coinPh + gen.coinI * 0.55) * gap * 0.22;
      const blocked = obstacles.some(o => Math.abs(o.x + o.w / 2 - x) < 70);
      if (!blocked) coins.push({ x, y, ph: rand(0, 6.28) });
      gen.coinRun--; gen.coinI++;
    }
  }

  function spawnObstacle(x, center, gap) {
    const c = G.cfg;
    const w = rand(34, 50);
    const h = clamp(gap * rand(c.obsSize[0], c.obsSize[1]), 60, gap - c.clear - 10);
    const top = center - gap / 2, bot = center + gap / 2;
    const free = gap - h;
    let amp = Math.random() < c.moving ? Math.min(60, (free - c.clear) / 2) : 0;
    if (amp < 15) amp = 0;
    let y;
    if (Math.random() < 0.5) {               // open path above
      const minY = top + c.clear + amp;
      y = minY + Math.random() * Math.max(0, bot - h - minY);
    } else {                                 // open path below
      const maxY = bot - c.clear - amp - h;
      y = maxY - Math.random() * Math.max(0, maxY - top);
    }
    obstacles.push({ x, y, baseY: y, w, h, amp, ph: rand(0, 6.28), freq: rand(1.4, 2.4) });
    coins = coins.filter(k => Math.abs(k.x - (x + w / 2)) > 70);
  }

  function genUntil() {
    while (cave.x0 + cave.top.length * SEG < G.camX + viewW + 320) genNext();
    while (cave.top.length > 4 && cave.x0 + SEG * 2 < G.camX - 120) {
      cave.top.shift(); cave.bot.shift(); cave.x0 += SEG;
    }
  }

  /* ================================================================
   * Level flow
   * ================================================================ */
  function startLevel(n, demo) {
    G.demo = !!demo;
    G.level = n;
    G.cfg = levelConfig(n);
    G.theme = G.cfg.theme;
    buildGradients();
    G.endX = G.demo ? Infinity : G.cfg.length * 10;
    G.time = 0; G.timer = 0; G.shake = 0; G.flash = 0; G.emitAcc = 0;
    G.levelCoins = 0;
    G.thrust = false;
    G.paused = false;
    G.started = !!demo;
    G.mode = demo ? 'menu' : 'play';
    G.speed = demo ? 260 : G.cfg.speed;

    heli.x = 0; heli.y = H / 2; heli.vy = 0; heli.tilt = 0; heli.alive = true;
    G.camX = heli.x - heliScreenX();
    cave = { x0: Math.floor((G.camX - 200) / SEG) * SEG, top: [], bot: [] };
    gen = { center: H / 2, target: H / 2, jt: 0, jb: 0, nextObs: rand(1200, 1500), nextCoin: 700, coinRun: 0, coinI: 0, coinPh: 0 };
    obstacles = []; coins = []; particles = [];
    genUntil();

    if (!demo) {
      $('hudLevel').textContent = n;
      showToast('LEVEL ' + n, G.cfg.intro || G.theme.name);
      $('hint').classList.remove('hidden');
      sfx.startRotor();
      sfx.setThrust(false);
    }
  }

  function startDemo() {
    sfx.stopRotor();
    startLevel(1 + Math.floor(Math.random() * THEMES.length), true);
    heli.y = H / 2;
  }

  function currentScore() {
    const dist = Math.floor(clamp(heli.x, 0, G.endX) / 10);
    return G.baseScore + dist + G.levelCoins * COIN_VALUE;
  }

  function crash() {
    heli.alive = false;
    G.mode = 'dying';
    G.timer = 0;
    G.thrust = false;
    G.shake = 22;
    G.flash = 1;
    explode(heli.x, heli.y);
    sfx.stopRotor();
    sfx.crash();
    if (navigator.vibrate) { try { navigator.vibrate([60, 40, 120]); } catch (e) { /* ignore */ } }
    $('hint').classList.add('hidden');
  }

  function levelClear() {
    G.mode = 'cleared';
    G.timer = 0;
    G.thrust = false;
    sfx.setThrust(false);
    sfx.levelUp();
    confetti(heli.x, heli.y);
    G.baseScore = currentScore();
    save.unlocked = Math.max(save.unlocked, G.level + 1);
    save.best = Math.max(save.best, G.baseScore);
    persist();
  }

  /* ================================================================
   * Particles
   * ================================================================ */
  function addP(p) {
    if (particles.length > 700) particles.shift();
    particles.push(p);
  }

  function explode(x, y) {
    const fire = ['255,243,176', '255,210,63', '255,122,89', '255,61,61'];
    for (let i = 0; i < 46; i++) {
      const a = rand(0, Math.PI * 2), s = rand(60, 440);
      addP({ t: 'fire', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: -40, drag: 0.94, life: rand(0.4, 1.1), max: 1.1, size: rand(5, 12), c: fire[i % 4] });
    }
    for (let i = 0; i < 30; i++) {
      const a = rand(0, Math.PI * 2), s = rand(250, 700);
      addP({ t: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 600, drag: 0.97, life: rand(0.3, 0.8), max: 0.8, size: 2, c: '255,230,160' });
    }
    const debris = ['255,170,40', '240,110,30', '60,64,91', '155,231,255'];
    for (let i = 0; i < 16; i++) {
      const a = rand(-Math.PI, 0), s = rand(150, 420);
      addP({ t: 'debris', x, y, vx: Math.cos(a) * s + 60, vy: Math.sin(a) * s, g: 1100, drag: 0.99, life: rand(1, 1.8), max: 1.8, size: rand(4, 9), rot: rand(0, 6), vr: rand(-14, 14), c: debris[i % 4] });
    }
    for (let i = 0; i < 22; i++) {
      addP({ t: 'smoke', x: x + rand(-15, 15), y: y + rand(-15, 15), vx: rand(-40, 40), vy: rand(-90, -20), g: 0, drag: 0.97, life: rand(1, 2.2), max: 2.2, size: rand(10, 22), c: '40,36,50', a: 0.55 });
    }
    addP({ t: 'ring', x, y, vx: 0, vy: 0, g: 0, drag: 1, life: 0.55, max: 0.55, size: 10, grow: 170, c: '255,220,160' });
  }

  function confetti(x, y) {
    const cols = ['255,210,63', '90,210,255', '255,122,89', '109,255,176', '255,120,240'];
    for (let i = 0; i < 90; i++) {
      const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), s = rand(200, 620);
      addP({ t: 'debris', x, y, vx: Math.cos(a) * s + G.speed * 0.6, vy: Math.sin(a) * s, g: 520, drag: 0.985, life: rand(1.2, 2.2), max: 2.2, size: rand(4, 8), rot: rand(0, 6), vr: rand(-10, 10), c: cols[i % cols.length] });
    }
    addP({ t: 'ring', x, y, vx: 0, vy: 0, g: 0, drag: 1, life: 0.8, max: 0.8, size: 20, grow: 260, c: '255,255,255' });
  }

  function coinBurst(x, y) {
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2), s = rand(80, 260);
      addP({ t: 'spark', x, y, vx: Math.cos(a) * s + G.speed * 0.5, vy: Math.sin(a) * s, g: 200, drag: 0.94, life: rand(0.25, 0.5), max: 0.5, size: 2, c: '255,226,120' });
    }
    addP({ t: 'ring', x, y, vx: G.speed * 0.6, vy: 0, g: 0, drag: 1, life: 0.35, max: 0.35, size: 8, grow: 40, c: '255,226,120' });
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d; p.vy *= d;
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vr) p.rot += p.vr * dt;
    }
  }

  function localToWorld(lx, ly) {
    const cs = Math.cos(heli.tilt), sn = Math.sin(heli.tilt);
    return { x: heli.x + lx * cs - ly * sn, y: heli.y + lx * sn + ly * cs };
  }

  /* ================================================================
   * Update
   * ================================================================ */
  function collides() {
    const cs = Math.cos(heli.tilt), sn = Math.sin(heli.tilt);
    for (let k = 0; k < HIT.length; k++) {
      const px = HIT[k][0], py = HIT[k][1];
      const x = heli.x + px * cs - py * sn;
      const y = heli.y + px * sn + py * cs;
      const c = caveAt(x);
      if (y < c.top + 1 || y > c.bot - 1) return true;
      for (let j = 0; j < obstacles.length; j++) {
        const o = obstacles[j];
        if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true;
      }
    }
    return false;
  }

  function update(dt) {
    G.time += dt;
    G.shake = Math.max(0, G.shake - dt * 40);
    G.flash = Math.max(0, G.flash - dt * 2.5);
    updateParticles(dt);

    for (const o of obstacles) if (o.amp) o.y = o.baseY + Math.sin(G.time * o.freq + o.ph) * o.amp;

    if (G.mode === 'dying' || G.mode === 'over') {
      G.timer += dt;
      if (G.mode === 'dying' && G.timer > 1.2) showGameOver();
      return;
    }

    heli.rotor += dt * (G.thrust ? 46 : 36);

    // Waiting for the first press: hover gently in place
    if (G.mode === 'play' && !G.started) {
      heli.y = H / 2 + Math.sin(G.time * 3) * 8;
      heli.tilt = Math.sin(G.time * 2) * 0.03;
      emitExhaust(dt, 0.5);
      return;
    }

    const prog = clamp(heli.x / G.endX, 0, 1);

    if (G.demo || G.mode === 'cleared') {
      // Autopilot: aim for the middle of the cave just ahead
      const c = caveAt(heli.x + 90);
      const target = (c.top + c.bot) / 2;
      G.thrust = heli.y + heli.vy * 0.28 > target;
      if (G.mode === 'cleared') {
        G.timer += dt;
        if (G.timer > 1.1 && $('scrClear').classList.contains('hidden')) showClear();
      }
    } else {
      G.speed = G.cfg.speed * (1 + 0.12 * prog);
    }

    heli.vy = clamp(heli.vy + (GRAV - (G.thrust ? LIFT : 0)) * dt, -MAX_VY, MAX_VY);
    heli.y += heli.vy * dt;
    heli.x += G.speed * dt;
    const targetTilt = (heli.vy / MAX_VY) * 0.32 + 0.07;
    heli.tilt += (targetTilt - heli.tilt) * Math.min(1, dt * 8);

    G.camX = heli.x - heliScreenX();
    genUntil();

    obstacles = obstacles.filter(o => o.x + o.w > G.camX - 60);
    coins = coins.filter(k => k.x > G.camX - 60);

    emitExhaust(dt, G.thrust ? 1 : 0.55);

    if (G.mode === 'play') {
      // Coins
      for (let i = coins.length - 1; i >= 0; i--) {
        const k = coins[i];
        const dx = k.x - heli.x, dy = k.y - heli.y;
        if (dx * dx + dy * dy < 34 * 34) {
          coins.splice(i, 1);
          G.levelCoins++;
          coinBurst(k.x, k.y);
          sfx.coin();
        }
      }
      if (collides()) { crash(); return; }
      if (heli.x >= G.endX) levelClear();
    } else if (G.demo && collides()) {
      // keep the demo pretty - nudge back to the centre
      const c = caveAt(heli.x);
      heli.y = lerp(heli.y, (c.top + c.bot) / 2, 0.2);
      heli.vy *= 0.5;
    }
  }

  function emitExhaust(dt, rate) {
    G.emitAcc += dt * 60 * rate;
    while (G.emitAcc >= 1) {
      G.emitAcc -= 1;
      const p = localToWorld(-20, 7);
      addP({ t: 'smoke', x: p.x, y: p.y, vx: rand(-50, 10), vy: rand(10, 60) + (G.thrust ? 40 : 0), g: -30, drag: 0.96, life: rand(0.4, 0.9), max: 0.9, size: rand(3, 6), c: '230,235,255', a: 0.22 });
    }
  }

  /* ================================================================
   * Rendering
   * ================================================================ */
  function render() {
    const th = G.theme;
    let sx = 0, sy = 0;
    if (G.shake > 0) { sx = rand(-1, 1) * G.shake; sy = rand(-1, 1) * G.shake; }
    ctx.setTransform(scale, 0, 0, scale, sx * scale, (offY + sy) * scale);

    // Sky
    ctx.fillStyle = grads.sky;
    ctx.fillRect(-40, -offY - 40, viewW + 80, viewH + 80);

    drawSun(th);
    drawStars(th);
    drawRidge(0.08, 420, 130, 1.3, th.far);
    ctx.fillStyle = grads.haze;
    ctx.fillRect(-40, 260, viewW + 80, H + offY);
    drawRidge(0.22, 560, 95, 4.1, th.near);

    // World layer
    ctx.save();
    ctx.translate(-G.camX, 0);
    drawFinish();
    drawWalls(th);
    for (const o of obstacles) if (o.x < G.camX + viewW + 60) drawObstacle(o, th);
    for (const k of coins) if (k.x < G.camX + viewW + 40) drawCoin(k);
    drawParticles(false);
    if (heli.alive) { drawHeadlight(); drawHeli(); }
    drawParticles(true);
    ctx.restore();

    // Post effects
    ctx.fillStyle = grads.vig;
    ctx.fillRect(-40, -offY - 40, viewW + 80, viewH + 80);
    if (G.flash > 0) {
      ctx.fillStyle = `rgba(255,240,220,${G.flash * 0.75})`;
      ctx.fillRect(-40, -offY - 40, viewW + 80, viewH + 80);
    }
  }

  function drawSun(th) {
    const x = viewW * 0.74, y = 150;
    const g = ctx.createRadialGradient(x, y, 10, x, y, 300);
    g.addColorStop(0, `rgba(${th.sun},0.55)`);
    g.addColorStop(0.25, `rgba(${th.sun},0.18)`);
    g.addColorStop(1, `rgba(${th.sun},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - 300, y - 300, 600, 600);
    ctx.fillStyle = `rgba(${th.sun},0.9)`;
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStars(th) {
    const span = viewW + 40;
    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      let x = (s.x * span - G.camX * 0.03) % span;
      if (x < 0) x += span;
      ctx.globalAlpha = th.star * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(G.time * s.tw + s.ph)));
      ctx.fillRect(x - 20, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  function drawRidge(par, base, amp, seed, color) {
    const ox = G.camX * par;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-40, H + offY + 40);
    for (let x = -40; x <= viewW + 40; x += 12) {
      const w = x + ox;
      const y = base - amp * (0.55 * Math.sin(w * 0.0031 + seed) + 0.3 * Math.sin(w * 0.0083 + seed * 1.7) + 0.15 * Math.sin(w * 0.021 + seed * 3.1));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(viewW + 40, H + offY + 40);
    ctx.closePath();
    ctx.fill();
  }

  function edgePath(arr, inset) {
    ctx.beginPath();
    for (let i = 0; i < arr.length; i++) {
      const x = cave.x0 + i * SEG, y = arr[i] + inset;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }

  function drawWalls(th) {
    const n = cave.top.length;
    if (n < 2) return;
    const x0 = cave.x0, xN = x0 + (n - 1) * SEG;
    const yTop = -offY - 40, yBot = H + offY + 40;

    ctx.fillStyle = grads.wallT;
    ctx.beginPath();
    ctx.moveTo(x0, yTop);
    for (let i = 0; i < n; i++) ctx.lineTo(x0 + i * SEG, cave.top[i]);
    ctx.lineTo(xN, yTop);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = grads.wallB;
    ctx.beginPath();
    ctx.moveTo(x0, yBot);
    for (let i = 0; i < n; i++) ctx.lineTo(x0 + i * SEG, cave.bot[i]);
    ctx.lineTo(xN, yBot);
    ctx.closePath();
    ctx.fill();

    // Rock texture (deterministic per segment so it doesn't flicker)
    ctx.fillStyle = `rgba(${th.edge},0.07)`;
    ctx.beginPath();
    const base = Math.round(x0 / SEG);
    for (let i = 0; i < n; i++) {
      const id = base + i, x = x0 + i * SEG;
      if (hash(id) < 0.32) {
        const r = 3 + hash(id + 3) * 9, y = cave.top[i] - 18 - hash(id + 7) * 140;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      if (hash(id + 999) < 0.32) {
        const r = 3 + hash(id + 13) * 9, y = cave.bot[i] + 18 + hash(id + 17) * 140;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();

    // Glowing edges
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const layers = [[16, 0.07], [7, 0.2], [2.4, 0.95]];
    for (const arr of [cave.top, cave.bot]) {
      for (const [lw, a] of layers) {
        ctx.lineWidth = lw;
        ctx.strokeStyle = `rgba(${th.edge},${a})`;
        edgePath(arr, 0);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgba(${th.edge},0.14)`;
    edgePath(cave.top, -18); ctx.stroke();
    edgePath(cave.bot, 18); ctx.stroke();
  }

  function drawFinish() {
    const x = G.endX;
    if (!isFinite(x) || x < G.camX - 80 || x > G.camX + viewW + 80) return;
    const c = caveAt(x);
    const g = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 60, c.top, 120, c.bot - c.top);
    const sz = 12;
    for (let y = c.top, r = 0; y < c.bot; y += sz, r++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = (r + col) % 2 ? 'rgba(255,255,255,0.9)' : 'rgba(15,15,30,0.75)';
        ctx.fillRect(x - sz + col * sz, y, sz, Math.min(sz, c.bot - y));
      }
    }
  }

  function drawObstacle(o, th) {
    ctx.fillStyle = `rgba(${th.obs},0.12)`;
    rr(ctx, o.x - 8, o.y - 8, o.w + 16, o.h + 16, 16);
    ctx.fill();

    const g = ctx.createLinearGradient(o.x, 0, o.x + o.w, 0);
    g.addColorStop(0, 'rgba(12,10,28,0.97)');
    g.addColorStop(0.5, `rgba(${th.obs},0.32)`);
    g.addColorStop(1, 'rgba(12,10,28,0.97)');
    ctx.fillStyle = g;
    rr(ctx, o.x, o.y, o.w, o.h, 8);
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = `rgba(${th.obs},0.16)`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let k = -o.w; k < o.h + o.w; k += 18) {
      ctx.moveTo(o.x, o.y + k);
      ctx.lineTo(o.x + o.w, o.y + k - o.w);
    }
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = `rgba(${th.obs},0.95)`;
    ctx.lineWidth = 2;
    rr(ctx, o.x, o.y, o.w, o.h, 8);
    ctx.stroke();

    const p = 0.5 + 0.5 * Math.sin(G.time * 4 + o.ph);
    ctx.fillStyle = `rgba(${th.obs},${0.45 + 0.5 * p})`;
    rr(ctx, o.x + o.w / 2 - 2, o.y + 10, 4, Math.max(0, o.h - 20), 2);
    ctx.fill();
  }

  function drawCoin(k) {
    const y = k.y + Math.sin(G.time * 3 + k.ph) * 4;
    const g = ctx.createRadialGradient(k.x, y, 2, k.x, y, 28);
    g.addColorStop(0, 'rgba(255,214,90,0.45)');
    g.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = g;
    ctx.fillRect(k.x - 28, y - 28, 56, 56);

    const s = Math.max(0.18, Math.abs(Math.cos(G.time * 3.5 + k.ph)));
    ctx.save();
    ctx.translate(k.x, y);
    ctx.scale(s, 1);
    const cg = ctx.createLinearGradient(-12, -12, 12, 12);
    cg.addColorStop(0, '#fff6c2');
    cg.addColorStop(0.45, '#ffd23f');
    cg.addColorStop(1, '#d98a00');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,90,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.5, 0); ctx.lineTo(0, 5); ctx.lineTo(-3.5, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawHeadlight() {
    const p = localToWorld(26, 2);
    const g = ctx.createRadialGradient(p.x + 50, p.y, 10, p.x + 50, p.y, 170);
    g.addColorStop(0, 'rgba(255,245,210,0.16)');
    g.addColorStop(1, 'rgba(255,245,210,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(p.x - 120, p.y - 170, 340, 340);
    ctx.restore();
  }

  function drawHeli() {
    ctx.save();
    ctx.translate(heli.x, heli.y);
    ctx.rotate(heli.tilt);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Tail boom
    const tb = ctx.createLinearGradient(0, -6, 0, 4);
    tb.addColorStop(0, '#ffb43a');
    tb.addColorStop(1, '#c85a08');
    ctx.fillStyle = tb;
    ctx.beginPath();
    ctx.moveTo(-8, -7); ctx.lineTo(-48, -6); ctx.lineTo(-48, -1); ctx.lineTo(-8, 5);
    ctx.closePath(); ctx.fill();

    // Tail fin
    ctx.fillStyle = '#e8590c';
    ctx.beginPath();
    ctx.moveTo(-38, -6); ctx.lineTo(-50, -20); ctx.lineTo(-45, -20); ctx.lineTo(-33, -6);
    ctx.closePath(); ctx.fill();

    // Tail rotor
    ctx.save();
    ctx.translate(-48, -5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(heli.rotor * 1.3);
    ctx.strokeStyle = 'rgba(40,42,62,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke();
    ctx.restore();

    // Nav light
    if (Math.sin(G.time * 7) > 0.2) {
      ctx.fillStyle = 'rgba(255,60,80,0.35)';
      ctx.beginPath(); ctx.arc(-50, -2, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff3c50';
      ctx.beginPath(); ctx.arc(-50, -2, 2.2, 0, Math.PI * 2); ctx.fill();
    }

    // Skids
    ctx.strokeStyle = '#2b2d42';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-8, 11); ctx.lineTo(-11, 19);
    ctx.moveTo(11, 11); ctx.lineTo(13, 19);
    ctx.moveTo(-20, 19); ctx.lineTo(18, 19); ctx.quadraticCurveTo(24, 19, 25, 14);
    ctx.stroke();

    // Body
    const bg = ctx.createLinearGradient(0, -14, 0, 14);
    bg.addColorStop(0, '#ffe680');
    bg.addColorStop(0.45, '#ffa62b');
    bg.addColorStop(1, '#d4520a');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(2, 0, 25, 14, 0, 0, Math.PI * 2); ctx.fill();

    // Body stripe
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-4, 5, 16, 2.2, 0, 0, Math.PI * 2); ctx.fill();

    // Cockpit glass
    const gg = ctx.createLinearGradient(8, -12, 24, 4);
    gg.addColorStop(0, '#d6f6ff');
    gg.addColorStop(0.4, '#6fd3ff');
    gg.addColorStop(1, '#1b5f98');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(5, -12);
    ctx.quadraticCurveTo(24, -11, 26.5, 2);
    ctx.lineTo(7, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(10, -9); ctx.quadraticCurveTo(18, -8.5, 21, -3); ctx.stroke();

    // Engine housing & mast
    ctx.fillStyle = '#3d405b';
    rr(ctx, -12, -18, 22, 6, 3); ctx.fill();
    ctx.fillRect(-1.5, -23, 3, 6);

    // Main rotor (foreshortened blades + motion disc)
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath(); ctx.ellipse(0, -23, 52, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    for (let b = 0; b < 2; b++) {
      const a = heli.rotor + b * Math.PI;
      const len = Math.cos(a) * 52;
      ctx.strokeStyle = 'rgba(30,32,50,0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(Math.cos(a - 0.35) * 52, -23); ctx.stroke();
      ctx.strokeStyle = 'rgba(30,32,50,0.92)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -23); ctx.lineTo(len, -23); ctx.stroke();
    }
    ctx.fillStyle = '#2b2d42';
    ctx.beginPath(); ctx.arc(0, -23, 3, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
  }

  function drawParticles(additive) {
    ctx.save();
    if (additive) ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const isAdd = p.t === 'fire' || p.t === 'spark' || p.t === 'ring';
      if (isAdd !== additive) continue;
      const a = clamp(p.life / p.max, 0, 1);
      switch (p.t) {
        case 'smoke': {
          ctx.fillStyle = `rgba(${p.c},${a * p.a})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + (1 - a) * 1.6), 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'fire': {
          ctx.fillStyle = `rgba(${p.c},${a})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a + 1, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'spark': {
          ctx.strokeStyle = `rgba(${p.c},${a})`;
          ctx.lineWidth = p.size;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
          break;
        }
        case 'ring': {
          ctx.strokeStyle = `rgba(${p.c},${a * 0.9})`;
          ctx.lineWidth = 5 * a + 0.5;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size + (1 - a) * p.grow, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'debris': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${p.c},${Math.min(1, a * 1.5)})`;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          ctx.restore();
          break;
        }
      }
    }
    ctx.restore();
  }

  /* ================================================================
   * HUD & screens
   * ================================================================ */
  const hud = {
    root: $('hud'), score: $('hudScore'), dist: $('hudDist'), coins: $('hudCoins'), prog: $('hudProgress'),
    last: {},
  };
  function setText(el, key, v) {
    if (hud.last[key] !== v) { hud.last[key] = v; el.textContent = v; }
  }
  function updateHUD() {
    if (G.demo) return;
    setText(hud.score, 's', currentScore().toLocaleString());
    setText(hud.dist, 'd', Math.floor(clamp(heli.x, 0, G.endX) / 10));
    setText(hud.coins, 'c', G.levelCoins);
    const pct = (clamp(heli.x / G.endX, 0, 1) * 100).toFixed(1) + '%';
    if (hud.last.p !== pct) { hud.last.p = pct; hud.prog.style.width = pct; }
  }

  const SCREENS = ['scrMenu', 'scrLevels', 'scrPause', 'scrOver', 'scrClear'];
  function show(id) {
    SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== id));
    hud.root.classList.toggle('hidden', G.demo);
    if (id) {
      const btn = $(id).querySelector('.btn.primary, .btn');
      if (btn && window.matchMedia('(hover: hover)').matches) setTimeout(() => btn.focus({ preventScroll: true }), 50);
    }
  }

  let toastTimer = 0;
  function showToast(big, small) {
    const t = $('toast');
    $('toastBig').textContent = big;
    $('toastSmall').textContent = small;
    t.classList.remove('show');
    void t.offsetWidth; // restart animation
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2100);
  }

  function refreshMenu() {
    const lvl = Math.min(save.unlocked, MAX_LEVEL_SHOWN);
    $('playLvl').textContent = 'Level ' + lvl;
    $('menuBest').textContent = save.best.toLocaleString();
    $('menuUnlocked').textContent = Math.min(save.unlocked, MAX_LEVEL_SHOWN);
    $('muteLabel').textContent = save.muted ? 'Off' : 'On';
    $('btnMute').classList.toggle('muted', save.muted);
  }

  function buildLevelGrid() {
    const grid = $('levelGrid');
    grid.innerHTML = '';
    for (let i = 1; i <= MAX_LEVEL_SHOWN; i++) {
      const b = document.createElement('button');
      b.className = 'lvl' + (i === Math.min(save.unlocked, MAX_LEVEL_SHOWN) ? ' current' : '');
      b.disabled = i > save.unlocked;
      b.setAttribute('aria-label', 'Level ' + i + (b.disabled ? ' (locked)' : ''));
      const th = THEMES[(i - 1) % THEMES.length];
      b.innerHTML = (b.disabled ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>' : i) +
        `<span class="swatch" style="background:rgb(${th.edge})"></span>`;
      b.addEventListener('click', () => { ui(); beginRun(i); });
      grid.appendChild(b);
    }
  }

  function showGameOver() {
    G.mode = 'over';
    const score = currentScore();
    const isBest = score > save.best;
    save.best = Math.max(save.best, score);
    persist();
    $('overScore').textContent = score.toLocaleString();
    $('overDist').textContent = Math.floor(clamp(heli.x, 0, G.endX) / 10);
    $('overBest').textContent = save.best.toLocaleString();
    $('newBest').classList.toggle('hidden', !isBest);
    show('scrOver');
  }

  function showClear() {
    sfx.stopRotor();
    $('clearLvl').textContent = G.level;
    $('clearCoins').textContent = G.levelCoins;
    $('clearScore').textContent = G.baseScore.toLocaleString();
    $('clearBest').textContent = save.best.toLocaleString();
    $('nextLvl').textContent = G.level + 1;
    show('scrClear');
  }

  /* ================================================================
   * Flow actions
   * ================================================================ */
  let levelStartScore = 0;

  function ui() { sfx.init(); sfx.click(); }

  function beginRun(level) {
    G.baseScore = 0;
    levelStartScore = 0;
    playLevel(level);
  }

  function playLevel(level) {
    G.baseScore = levelStartScore;
    hud.last = {};
    startLevel(level, false);
    show(null);
  }

  function goMenu() {
    G.paused = false;
    sfx.resume();
    $('hint').classList.add('hidden');
    startDemo();
    refreshMenu();
    show('scrMenu');
  }

  function pause() {
    if (G.mode !== 'play' || G.paused) return;
    G.paused = true;
    release();
    sfx.suspend();
    show('scrPause');
  }

  function resume() {
    if (!G.paused) return;
    G.paused = false;
    sfx.resume();
    show(null);
  }

  /* ================================================================
   * Input
   * ================================================================ */
  function press() {
    if (G.mode !== 'play' || G.paused) return;
    sfx.init();
    if (!G.started) {
      G.started = true;
      $('hint').classList.add('hidden');
      sfx.startRotor();
    }
    G.thrust = true;
    sfx.setThrust(true);
  }
  function release() {
    if (G.demo) return;
    G.thrust = false;
    sfx.setThrust(false);
  }

  canvas.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', () => { release(); pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('contextmenu', e => e.preventDefault());

  const FLY_KEYS = ['Space', 'ArrowUp', 'KeyW'];
  window.addEventListener('keydown', e => {
    if (FLY_KEYS.includes(e.code)) {
      if (G.mode === 'play' && !G.paused) { e.preventDefault(); if (!e.repeat) press(); }
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (G.paused) { ui(); resume(); } else pause();
    } else if (e.code === 'KeyM') {
      toggleMute();
    }
  });
  window.addEventListener('keyup', e => { if (FLY_KEYS.includes(e.code)) release(); });

  function toggleMute() {
    sfx.init();
    save.muted = !save.muted;
    sfx.setMuted(save.muted);
    persist();
    refreshMenu();
  }

  // Buttons
  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('btnPlay', () => { ui(); sfx.start(); beginRun(Math.min(save.unlocked, MAX_LEVEL_SHOWN)); });
  on('btnLevels', () => { ui(); buildLevelGrid(); show('scrLevels'); });
  on('btnLevelsBack', () => { ui(); show('scrMenu'); });
  on('btnResume', () => { sfx.resume(); ui(); resume(); });
  on('btnRestart', () => { sfx.resume(); ui(); G.paused = false; playLevel(G.level); });
  on('btnPauseMenu', () => { ui(); goMenu(); });
  on('btnRetry', () => { ui(); playLevel(G.level); });
  on('btnOverMenu', () => { ui(); goMenu(); });
  on('btnNext', () => { ui(); levelStartScore = G.baseScore; playLevel(G.level + 1); });
  on('btnClearMenu', () => { ui(); goMenu(); });
  on('btnMuteMenu', () => { toggleMute(); sfx.click(); });
  $('btnPause').addEventListener('pointerdown', e => e.stopPropagation());
  $('btnMute').addEventListener('pointerdown', e => e.stopPropagation());
  on('btnPause', () => { ui(); pause(); });
  on('btnMute', () => toggleMute());

  /* ================================================================
   * Main loop
   * ================================================================ */
  let last = performance.now(), acc = 0;
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (!G.paused) {
      acc += dt;
      while (acc >= STEP) { update(STEP); acc -= STEP; }
    }
    render();
    updateHUD();
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 150));

  resize();
  startDemo();
  refreshMenu();
  show('scrMenu');
  requestAnimationFrame(frame);
})();
