// AFTER RAIN: Lantern Party — game loop, lighting, characters, input, HUD.
(function () {
  'use strict';
  const AR = window.AR, S = AR.Sprites, WD = AR.World, M = AR.Music;
  const WW = WD.W, WH = WD.H;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const $ = id => document.getElementById(id);
  const T = (k, v) => AR.I18N.t(k, v);

  // HD-2D pipeline: pixel layers are rendered at low resolution and scaled up with
  // nearest-neighbour; light, bloom, depth of field and haze are composed at display resolution.
  const cvs = $('game'), out = cvs.getContext('2d');
  const mk = () => document.createElement('canvas');
  const sceneC = mk(), ctx = sceneC.getContext('2d');
  const darkC = mk(), dctx = darkC.getContext('2d');
  const reflC = mk(), rctx = reflC.getContext('2d');
  const entC = mk(), ectx = entC.getContext('2d');
  const glowC = mk(), gctx = glowC.getContext('2d');
  const emisC = mk(), mctx = emisC.getContext('2d');
  const bloomA = mk(), baCtx = bloomA.getContext('2d');
  const bloomT = mk(), btCtx = bloomT.getContext('2d');
  const bloomB = mk(), bbCtx = bloomB.getContext('2d');
  const blurA = mk(), blACtx = blurA.getContext('2d');
  const blurB = mk(), blBCtx = blurB.getContext('2d');
  // the mirror world in the puddles
  const backC = mk(), bkCtx = backC.getContext('2d');
  const mirC = mk(), miCtx = mirC.getContext('2d');
  const charRC = mk(), crCtx = charRC.getContext('2d');
  const ripC = mk(), rpCtx = ripC.getContext('2d');
  let VW = 384, VH = 216, cssScale = 1, K = 1;
  const layers = WD.build();

  // ---------- resize (integer pixel scale where possible) ----------
  function resize() {
    const dpr = window.devicePixelRatio || 1, w = window.innerWidth, h = window.innerHeight;
    const dw = w * dpr, dh = h * dpr;
    let s = h > w * 1.1 ? Math.floor(Math.min(dw / 220, dh / 260)) : Math.floor(Math.min(dw / 320, dh / 200));
    s = Math.max(1, s);
    VW = Math.min(WW, Math.ceil(dw / s)); VH = Math.min(WH, Math.ceil(dh / s));
    K = Math.max(2, Math.min(s, 5));
    [sceneC, darkC, reflC, entC, glowC, emisC, backC, mirC, charRC, ripC].forEach(c => { c.width = VW; c.height = VH; });
    [bkCtx, miCtx, crCtx, rpCtx].forEach(c => { c.imageSmoothingEnabled = false; });
    cvs.width = VW * K; cvs.height = VH * K;
    bloomA.width = bloomT.width = Math.ceil(VW / 2); bloomA.height = bloomT.height = Math.ceil(VH / 2);
    bloomB.width = Math.ceil(VW / 6); bloomB.height = Math.ceil(VH / 6);
    blurA.width = Math.ceil(VW / 2); blurA.height = Math.ceil(VH / 2);
    blurB.width = Math.ceil(VW / 4); blurB.height = Math.ceil(VH / 4);
    [ctx, dctx, rctx, ectx, mctx].forEach(c => { c.imageSmoothingEnabled = false; });
    [gctx, baCtx, btCtx, bbCtx, blACtx, blBCtx].forEach(c => { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; });
    cssScale = s / dpr;
    cvs.style.width = VW * cssScale + 'px'; cvs.style.height = VH * cssScale + 'px';
    cvs.style.left = Math.round((w - VW * cssScale) / 2) + 'px';
    cvs.style.top = Math.round((h - VH * cssScale) / 2) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- stamps for light holes and glows ----------
  const holeCache = new Map(), glowCache = new Map();
  function holeStamp(r) {
    let c = holeCache.get(r);
    if (c) return c;
    c = mk(); c.width = c.height = r * 2;
    const x = c.getContext('2d'), g = x.createRadialGradient(r, r, 0, r, r, r);
    [[0, 1], [0.35, 0.97], [0.6, 0.78], [0.8, 0.42], [0.92, 0.14], [1, 0]]
      .forEach(s => g.addColorStop(s[0], 'rgba(255,255,255,' + s[1] + ')'));
    x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2);
    holeCache.set(r, c);
    return c;
  }
  function glowStamp(r, rgb, a) {
    a = Math.round(a * 20) / 20;
    const key = r + '|' + rgb + '|' + a;
    let c = glowCache.get(key);
    if (c) return c;
    c = mk(); c.width = c.height = r * 2;
    const x = c.getContext('2d'), g = x.createRadialGradient(r, r, 0, r, r, r);
    [[0, 1], [0.2, 0.75], [0.5, 0.32], [0.78, 0.1], [1, 0]].forEach(s => g.addColorStop(s[0], 'rgba(' + rgb + ',' + a * s[1] + ')'));
    x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2);
    if (glowCache.size > 600) glowCache.clear();
    glowCache.set(key, c);
    return c;
  }

  // ---------- state ----------
  const RING = { x: 880, y: 150, rx: 64, ry: 40 };
  const ringOrder = ['s0', 'g0', 'witch', 's1', 'mummy', 'g1', 'k0', 's2', 'vampire', 'g2', 'k1'];
  function ringPos(key) {
    const i = ringOrder.indexOf(key), a = -Math.PI / 2 + (i / ringOrder.length) * Math.PI * 2 + 0.15;
    return { x: Math.round(RING.x + Math.cos(a) * RING.rx), y: Math.round(RING.y + Math.sin(a) * RING.ry) };
  }
  function makeResidents() {
    const L = [];
    const add = (kind, group, key, x, y, o) => L.push(Object.assign({
      kind, group, key, hx: x, hy: y, x, y, revealT: null, delay: 0, face: 1, act: -9, act2: -9,
      path: null, walkStart: Infinity, arrived: false, vx: 0, inWindow: false,
      eyeNext: 1 + Math.random() * 4, eyeShut: 0
    }, o || {}));
    add('skeleton', 0, 's0', 94, 127, { delay: 0 });
    add('skeleton', 0, 's1', 160, 131, { delay: 0.12, face: -1 });
    add('skeleton', 0, 's2', 186, 124, { delay: 0.24, face: -1 });
    add('witch', 1, 'witch', 268, 104, { inWindow: true });
    add('ghost', 2, 'g0', 486, 121, { delay: 0, gi: 0 });
    add('ghost', 2, 'g1', 500, 120, { delay: 0.15, gi: 1 });
    add('ghost', 2, 'g2', 514, 121, { delay: 0.3, gi: 2 });
    add('bass', 3, 'b0', 652, 124, { delay: 0 });
    add('drum', 3, 'b1', 674, 122, { delay: 0.12 });
    add('accordion', 3, 'b2', 696, 124, { delay: 0.24, face: -1 });
    const gp = k => ringPos(k);
    add('mummy', 4, 'mummy', gp('mummy').x, gp('mummy').y, { delay: 0.3 });
    add('vampire', 4, 'vampire', gp('vampire').x, gp('vampire').y, { delay: 0.45, face: -1 });
    add('kid', 4, 'k0', gp('k0').x, gp('k0').y, { delay: 0.6 });
    add('kid', 4, 'k1', gp('k1').x, gp('k1').y, { delay: 0.75, face: -1 });
    // townsfolk hidden behind doors all game (only one pair of eyes per door peeks out);
    // they step into the street when the chorus starts and sing
    const DOORS = { a: { x: 116, y: 114 }, b: { x: 330, y: 115 }, c: { x: 674, y: 116 }, d: { x: 960, y: 68 } };
    [['ghost', 'a', 70, 150], ['kid', 'a', 104, 162], ['skeleton', 'a', 150, 168],
      ['mummy', 'b', 300, 160], ['vampire', 'b', 352, 150], ['kid', 'b', 232, 168],
      ['ghost', 'c', 622, 152], ['skeleton', 'c', 712, 166], ['kid', 'c', 650, 170],
      ['mummy', 'd', 806, 140], ['vampire', 'd', 984, 150], ['ghost', 'd', 936, 98]
    ].forEach((q, i) => {
      const d = DOORS[q[1]];
      add(q[0], 5, 'c' + i, d.x + (i % 3 - 1) * 3, d.y, {
        crowd: true, peek: i % 3 === 0, gi: i % 3, delay: (i % 3) * 0.35, spot: { x: q[2], y: q[3] }, face: i % 2 ? -1 : 1
      });
    });
    return L;
  }
  const STAGE = { b0: { x: 852, y: 90 }, b1: { x: 878, y: 86 }, b2: { x: 904, y: 90 } };

  // ---------- the world inside the puddle (secret) ----------
  // Only there does the dark side alley light up: blue candles and a sixth, pale pumpkin.
  const P6 = { x: 388, y: 42, w: 12, h: 9 };
  const MCANDLES = [[380, 104], [396, 94], [380, 84], [396, 74], [380, 64], [396, 54], [380, 46]];
  const palePk = (() => {
    const c = mk(); c.width = 16; c.height = 16;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    S.drawPumpkin(x, 8, 14, P6.w, P6.h);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(160,225,255,0.78)'; x.fillRect(0, 0, 16, 16);
    return c;
  })();
  const DIVE_R = 14;

  // the child who exists only in reflections: stands at the top edge of a puddle
  function spotPos(key) {
    const p = WD.puddles[WD.mirrorSpots[key]];
    return { x: p[0] + 6, y: p[1] - p[3] + 2 };
  }
  function updateWaterChild(dt) {
    const w = G.wc, p = G.player;
    if (G.inMirror) {
      // inside the puddle the child is real: it walks ahead into the alley and waits by the pale pumpkin
      w.a = 1;
      if (w.path && w.path.length && (p.y < 128 || G.gt - G.flip0 > 2)) {
        const tg = w.path[0], dx = tg.x - w.x, dy = tg.y - w.y, d = Math.hypot(dx, dy), sp = 26 * dt;
        if (d <= sp) { w.x = tg.x; w.y = tg.y; w.path.shift(); } else { w.x += dx / d * sp; w.y += dy / d * sp; }
      }
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (!w.path || !w.path.length) { if (d < 70) w.face = p.x < w.x ? -1 : 1; if (G.gt - w.waveT > 2.2 && !G.p6.lit) w.waveT = G.gt; }
      return;
    }
    // after the finale it waits at the dark alley's puddle and keeps beckoning
    if (G.finale && w.next === null && !G.p6.lit && G.gt - w.waveT > 2.6) w.waveT = G.gt;
    if (w.next !== null && G.gt >= w.moveAt) {
      w.fade -= dt / 0.8;
      if (w.fade <= 0) { Object.assign(w, spotPos(w.next)); w.next = null; w.fade = 0; }
    } else if (w.next === null) w.fade = Math.min(1, w.fade + dt / 1.4);
    const target = 0.38 + 0.12 * G.litCount;
    w.a = target * clamp(w.fade, 0, 1);
    const d = Math.hypot(p.x - w.x, p.y - w.y);
    if (d < 60) w.face = p.x < w.x ? -1 : 1;
    if (d < 30 && G.gt - w.waveT > 2.5) w.waveT = G.gt;
  }
  function moveWaterChild(key, delay) { G.wc.next = key; G.wc.moveAt = G.gt + delay; }
  function drawWaterChild(c, b) {
    const w = G.wc;
    if (w.a <= 0.01) return;
    let oy = 0, flip = w.face < 0;
    if (G.finale) { oy = -Math.round(3 * Math.abs(Math.sin(Math.PI * b))); flip = Math.floor(b / 4) % 2 === 1; }
    const waving = G.gt - w.waveT < 1.2 && Math.floor((G.gt - w.waveT) * 5) % 2 === 0;
    c.globalAlpha = w.a;
    if (G.inMirror) shadow(c, w.x, w.y, 8);
    blit(c, S.waterChild[G.p6.lit ? 2 : waving ? 1 : 0], w.x, w.y + oy, flip);
    c.globalAlpha = 1;
  }

  let G;
  function newState() {
    const shop = WD.shopWindow;
    const wins = WD.windows.map(w => Object.assign({}, w, { litAt: Infinity }));
    wins.push({ x: shop.x, y: shop.y, w: shop.w, h: shop.h, owner: 1, base: 112, order: -1, shop: true, litAt: Infinity });
    return {
      started: false, gt: 0,
      player: { x: 36, y: 148, dir: 'side', face: 1, moving: false, walkT: 0, danceT: -9 },
      cam: { x: 0, y: 0 },
      pumpkins: WD.pumpkins.map(p => Object.assign({}, p, { lit: false, litT: -9, kindleT: -9, fizzT: -9 })),
      residents: makeResidents(),
      bulbs: WD.bulbs.map(b => Object.assign({}, b, { onAt: Infinity, flash: 0 })),
      windows: wins,
      particles: [], ripples: [], fall: [], sparks: [],
      litCount: 0, finale: null, endShown: false, endAt: null,
      target: null, targetPk: null, stuckT: 0,
      catEar: -9, zzzT: 0, emberT: 0, sideEye: 1,
      pulse: null, sweep: null, prevI: -2, prevA: 0, nearI: -1, nearA: 0, combo: 0, lastHitBeat: -9,
      wave: 0,
      wc: Object.assign(spotPos('start'), { a: 0, fade: 1, next: null, moveAt: 0, face: 1, waveT: -9, path: null }),
      inMirror: false, flip: null, visitedMirror: false, homecoming: null,
      p6: { lit: false, litT: -9 }, mcLit: MCANDLES.map(() => -1), end2Shown: false, end2At: null
    };
  }
  G = newState();
  snapCamera();

  // ---------- helpers ----------
  const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  function walkable(x, y) {
    const pts = [[x - 3, y - 2], [x + 3, y - 2], [x - 3, y + 1], [x + 3, y + 1]];
    for (const p of pts) {
      if (!WD.walk.some(r => inRect(p[0], p[1], r))) return false;
      if (WD.solids.some(r => inRect(p[0], p[1], r))) return false;
    }
    return true;
  }
  const inSideAlley = p => p.x > 370 && p.x < 406 && p.y < 116;
  function nextPumpkin() {
    for (let i = 0; i < 4; i++) if (!G.pumpkins[i].lit) return G.pumpkins[i];
    return G.pumpkins[4].lit ? null : G.pumpkins[4];
  }
  function iPoint(pk) { return pk.big ? { x: pk.ix, y: pk.iy } : { x: pk.x, y: pk.y + 2 }; }
  function nearPumpkin() {
    const p = G.player;
    let best = null, bd = 1e9;
    for (const pk of G.pumpkins) {
      if (pk.lit) continue;
      const ip = iPoint(pk), d = Math.hypot(p.x - ip.x, (p.y - ip.y) * 1.3);
      if (d < (pk.big ? 24 : 20) && d < bd) { bd = d; best = pk; }
    }
    return best;
  }
  function lanternPos() {
    const p = G.player, sw = p.moving ? Math.round(Math.sin(p.walkT * 9)) : 0;
    if (p.dir === 'up') return { x: Math.round(p.x) - 6, y: Math.round(p.y) - 7 + sw };
    if (p.dir === 'side') return { x: Math.round(p.x) + (p.face > 0 ? 5 : -6), y: Math.round(p.y) - 7 + sw };
    return { x: Math.round(p.x) + 5, y: Math.round(p.y) - 7 + sw };
  }

  // ---------- particles ----------
  function addP(o) { G.particles.push(Object.assign({ t: 0, life: 1, vx: 0, vy: 0 }, o)); }
  function ring(x, y, col, r, life) { addP({ type: 'ring', x, y, col, r: r || 30, life: life || 0.6 }); }
  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 12 + Math.random() * 26;
      addP({ type: 'spk', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - 10, col, life: 0.5 + Math.random() * 0.4 });
    }
  }
  function note(x, y, col) { addP({ type: 'note', x: x + (Math.random() * 6 - 3), y, vx: Math.random() * 6 - 3, vy: -14, col, life: 1.3 }); }
  function spark(from, to) {
    G.sparks.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y - 8, t: 0, dur: clamp(Math.hypot(to.x - from.x, to.y - from.y) / 140, 0.9, 2.6), target: to });
  }
  function ripple(x, y, big) { G.ripples.push({ x, y, t: 0, life: big ? 1.1 : 0.8, r: big ? 7 : 5 }); }

  // ---------- lighting a pumpkin ----------
  function tryLight(pk) {
    if (!pk || pk.lit) return; // never count the same light twice
    if (pk.big && G.litCount < 4) {
      pk.fizzT = G.gt;
      showCaption(T('pk4.place'), T('cap.locked', { n: 4 - G.litCount }));
      return;
    }
    pk.lit = true; pk.litT = G.gt; G.litCount++;
    M.requestLayer(pk.id + 1);
    setTrack(pk.id + 1, 'pending');
    const cy = pk.y - pk.h / 2;
    ring(pk.x, cy, '#ffcf6b', pk.big ? 60 : 36, 0.7); burst(pk.x, cy, '#ffb04a', pk.big ? 26 : 14);
    for (const r of G.residents) if (r.group === pk.id || (pk.big && r.group === 4)) {
      r.revealT = G.gt + r.delay;
      setTimeout(() => { if (r.revealT !== null) burst(r.x, r.y - 8, '#fff1c0', 6); }, r.delay * 1000);
    }
    let k = 0;
    for (const w of G.windows) if (w.owner === pk.id) w.litAt = G.gt + 0.15 + (k++) * 0.18;
    showCaption(T('pk' + pk.id + '.place'), T('pk' + pk.id + '.who'));
    $('lit-count').textContent = G.litCount;
    // the child in the puddles follows the newest light (and ends at the dark alley)
    moveWaterChild(pk.big ? 'finale' : pk.id, pk.big ? 0.6 : 1.6);
    if (pk.big) startFinale();
    else {
      const nx = nextPumpkin();
      if (nx) spark({ x: pk.x, y: cy }, nx);
    }
  }
  // Space / 灯す button: light a nearby pumpkin, or after the finale, dance with everyone
  function action() {
    M.unlock();
    if (G.flip) return;
    if (canDive()) { dive(); return; }
    if (nearP6()) { lightP6(); return; }
    const pk = nearPumpkin();
    if (pk || !G.finale) { tryLight(pk); return; }
    dance();
  }
  // the puddle in front of the dark alley, once the party is on
  function canDive() {
    if (!G.finale || M.section !== 'chorus' || G.sweep) return false;
    const s = spotPos('finale'), p = G.player;
    return Math.hypot(p.x - s.x + 2, (p.y - s.y - 5) * 1.3) < DIVE_R;
  }
  function nearP6() {
    const p = G.player;
    return G.inMirror && !G.p6.lit && Math.hypot(p.x - P6.x, (p.y - P6.y - 4) * 1.3) < 18;
  }
  function dive() {
    G.flip = { t0: G.gt, toMirror: !G.inMirror, swapped: false };
    G.flip0 = G.gt;
    M.splash();
    $('end-card').hidden = true; $('end-card2').hidden = true;
    G.target = null; G.targetPk = null;
  }
  function swapWorld() {
    const toMirror = G.flip.toMirror, p = G.player;
    G.inMirror = toMirror;
    G.fall.length = 0;
    if (toMirror) {
      G.visitedMirror = true;
      const s = spotPos('finale');
      Object.assign(G.wc, { x: s.x + 6, y: s.y - 6, a: 1, next: null, fade: 1, path: [{ x: 388, y: 100 }, { x: 394, y: P6.y + 8 }] });
      p.x = s.x - 6; p.y = s.y - 2;
      setTrack(6, null); tracks[6].hidden = false;
      showCaption(T('cap.mirror.place'), T('cap.mirror'));
    } else {
      Object.assign(G.wc, spotPos('finale'), { path: null, fade: 1 });
      showCaption(T(G.p6.lit ? 'cap.back.place' : 'cap.wait.place'), T(G.p6.lit ? 'cap.back' : 'cap.wait'));
    }
    G.pulse = { t: G.gt, big: true };
  }
  function lightP6() {
    G.p6.lit = true; G.p6.litT = G.gt;
    M.requestLayer(6); setTrack(6, 'pending');
    ring(P6.x, P6.y - 5, '#c8f0ff', 70, 0.9); burst(P6.x, P6.y - 6, '#e0f8ff', 24);
    burst(G.wc.x, G.wc.y - 10, '#e0f8ff', 10);
    showCaption(T('cap.p6.place'), T('cap.p6'));
    G.end2At = G.gt + M.BAR * 4;
  }
  function dance() {
    const p = G.player, b = M.beat(), ph = b - Math.round(b);
    if (G.gt - p.danceT < 0.15) return;
    p.danceT = G.gt; p.dir = 'side'; p.face = -p.face;
    const nearest = Math.round(b), onBeat = Math.abs(ph) < 0.2 && M.section === 'chorus';
    M.hit(onBeat);
    if (onBeat) {
      const gap = nearest - G.lastHitBeat;
      G.combo = gap >= 1 && gap <= 2 ? G.combo + 1 : 1;
      G.lastHitBeat = nearest;
      ring(p.x, p.y - 6, '#ffe27a', 22 + Math.min(G.combo, 8) * 3, 0.5);
      burst(p.x, p.y - 10, '#ffd27a', 6 + Math.min(G.combo, 10));
      for (const r of G.residents) if (Math.hypot(r.x - p.x, r.y - p.y) < 90) r.cheerT = G.gt;
      for (const bl of G.bulbs) if (Math.abs(bl.x - p.x) < 120 && Math.random() < 0.5) bl.flash = 1;
    } else { G.combo = 0; addP({ type: 'dust', x: p.x, y: p.y, life: 0.3 }); }
    G.comboT = G.gt;
  }
  // chorus start: every window in town lights (a wave from the plaza outward) with dancers inside,
  // and the people hiding behind doors step out into the street
  function startHomecoming() {
    G.homecoming = { t: G.gt };
    for (const w of G.windows) w.litAt = Math.min(w.litAt, G.gt + 0.2 + Math.abs(w.x - 880) / 380);
    for (const r of G.residents) {
      if (!r.crowd) continue;
      const d = Math.abs(r.x - 880) / 380;
      r.revealT = G.gt + 0.3 + d + r.delay;
      r.path = [{ x: r.x, y: r.y + 8 }, r.spot];
      r.walkStart = r.revealT + 0.3;
    }
    M.requestLayer(7);
    setTrack(7, 'pending'); tracks[7].hidden = false;
  }
  function startFinale() {
    G.finale = { t: G.gt };
    for (const b of G.bulbs) b.onAt = G.gt + 0.15 + Math.ceil(b.dist / 40) * 0.11;
    const delays = { 3: 0.4, 0: 0.6, 2: 0.9, 1: 1.2 };
    for (const r of G.residents) {
      if (r.group > 3) continue;
      const to = r.group === 3 ? STAGE[r.key] : ringPos(r.key);
      const start = r.inWindow ? { x: 330, y: 117 } : { x: r.x, y: r.y };
      const pts = [];
      if (start.x < 752) { pts.push({ x: start.x, y: 146 }); pts.push({ x: 762, y: 146 }); }
      pts.push(to);
      r.path = pts; r.walkStart = G.gt + delays[r.group] + r.delay; r.startPos = start;
    }
  }

  // the bar head where a lit part actually joins the song: make it visible
  function partEnters(layer) {
    setTrack(layer, 'on');
    const el = tracks[layer];
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    G.pulse = { t: G.gt, big: layer >= 5 };
    if (layer === 6) { ring(P6.x, P6.y - 5, '#e0f8ff', 110, 1.1); G.wc.waveT = G.gt; return; }
    if (layer === 7) {
      // the whole street starts singing
      for (const r of G.residents) if (r.crowd) { r.entryT = G.gt; burst(r.x, r.y - 14, '#fff1c0', 4); }
      showCaption(T('cap.sing.place'), T('cap.sing'));
      return;
    }
    if (layer === 5) startHomecoming();
    const pk = G.pumpkins[layer - 1];
    ring(pk.x, pk.y - pk.h / 2, '#ffe9b0', layer === 5 ? 90 : 48, 0.8);
    for (const r of G.residents) if (r.group === layer - 1 || layer === 5) r.entryT = G.gt;
    if (layer === 5) { G.sweep = { t0: G.gt, dur: M.BAR * 4 }; showCaption(T('cap.chorus.place'), T('cap.chorus')); }
  }

  // ---------- music events → visuals ----------
  function onMusic(e) {
    const R = G.residents;
    if (e.kind === 'layerOn') { partEnters(e.layer); return; }
    if (e.kind === 'bar') { if (M.section === 'chorus') G.catEar = G.gt; return; }
    // the puddles hear the music: low notes make the reflections tremble
    const wv = { kick: 0.75, bass: 0.45, snare: 0.3, drip: 0.2 }[e.kind] || 0;
    if (wv) G.wave = Math.max(G.wave, e.pv ? wv * 0.45 : wv);
    if (e.pv) { bumpTrack(e.layer, 0.3); return; } // sneak preview: only a faint pulse
    if (e.kind === 'drip') {
      bumpTrack(0, 0.6);
      const vis = WD.puddles.filter(p => p[0] > G.cam.x - 10 && p[0] < G.cam.x + VW + 10);
      if (vis.length) { const p = vis[(Math.random() * vis.length) | 0]; ripple(p[0] + (Math.random() * 2 - 1) * p[2] * 0.6, p[1] + (Math.random() * 2 - 1) * p[3] * 0.4); }
      return;
    }
    bumpTrack(e.layer, 1);
    if (e.kind === 'kick' || e.kind === 'snare') {
      for (const r of R) if (r.kind === 'skeleton' && r.revealT !== null) { r.act = G.gt; if (e.kind === 'kick') addP({ type: 'dust', x: r.x + (Math.random() * 6 - 3), y: r.y, life: 0.35 }); }
      if (e.kind === 'snare') for (const r of R) if (r.kind === 'drum' && r.revealT !== null) r.act = G.gt;
    } else if (e.kind === 'glass') {
      const w = R.find(r => r.kind === 'witch');
      if (w.revealT !== null) { w.act = G.gt; note(w.x + 6, w.y - 18, '#d8b8ff'); }
    } else if (e.kind === 'hum') {
      const g = R.filter(r => r.kind === 'ghost')[e.data];
      if (g && g.revealT !== null) { g.act = G.gt; addP({ type: 'wave', x: g.x, y: g.y - 14, vy: -9, vx: (Math.random() - 0.5) * 6, life: 1.4, col: '#cfeaff' }); }
    } else if (e.kind === 'bass') {
      const b = R.find(r => r.kind === 'bass');
      if (b.revealT !== null) { b.act = G.gt; if (Math.random() < 0.6) note(b.x - 8, b.y - 22, '#ffb04a'); }
    } else if (e.kind === 'chime') {
      const lit = G.bulbs.filter(b => G.gt >= b.onAt);
      if (lit.length) for (let i = 0; i < 4; i++) lit[(e.data * 7 + i * 37) % lit.length].flash = 1;
    } else if (e.kind === 'clap') {
      for (const r of R) if (r.kind === 'drum') r.act2 = G.gt;
    } else if (e.kind === 'choir') {
      // a few singers send up notes on every phrase
      const singers = R.filter(r => r.crowd && alphaOf(r) > 0.5);
      for (let i = 0; i < 3 && singers.length; i++) {
        const s = singers[(Math.random() * singers.length) | 0];
        if (Math.random() < 0.5) note(s.x, s.y - 20, '#fff1c0');
        else addP({ type: 'wave', x: s.x - 2, y: s.y - 18, vy: -9, vx: (Math.random() - 0.5) * 6, life: 1.3, col: '#ffe9c0' });
        s.act = G.gt;
      }
    } else if (e.kind === 'pad') {
      for (const r of R) if (r.kind === 'accordion') r.act = G.gt;
    }
  }

  // ---------- update ----------
  const keys = new Set();
  let lastInput = 'key';
  function update(dt) {
    G.gt += dt;
    demoTick(dt);
    const p = G.player;
    let ix = 0, iy = 0;
    if (G.started) {
      if (keys.has('left')) ix -= 1; if (keys.has('right')) ix += 1;
      if (keys.has('up')) iy -= 1; if (keys.has('down')) iy += 1;
    }
    if (ix || iy) { G.target = null; G.targetPk = null; }
    else if (G.target) {
      const dx = G.target.x - p.x, dy = G.target.y - p.y, d = Math.hypot(dx, dy);
      if (d < 1.5) G.target = null; else { ix = dx / d; iy = dy / d; }
    }
    const len = Math.hypot(ix, iy);
    const ox = p.x, oy = p.y;
    if (len > 0) {
      const sp = (demo ? 86 : 56) * dt / len;
      const nx = p.x + ix * sp, ny = p.y + iy * sp;
      if (walkable(nx, p.y)) p.x = nx;
      if (walkable(p.x, ny)) p.y = ny;
      if (Math.abs(ix) > Math.abs(iy) * 0.8) { p.dir = 'side'; p.face = ix > 0 ? 1 : -1; } else p.dir = iy < 0 ? 'up' : 'down';
    }
    const movedD = Math.hypot(p.x - ox, p.y - oy);
    p.moving = movedD > 0.01;
    if (p.moving) p.walkT += dt;
    if (G.target) { G.stuckT = movedD < 0.05 ? G.stuckT + dt : 0; if (G.stuckT > 0.35) { G.target = null; G.stuckT = 0; } }
    if (G.targetPk) {
      if (nearPumpkin() === G.targetPk) { tryLight(G.targetPk); G.targetPk = null; G.target = null; }
      else if (!G.target) G.targetPk = null;
    }

    // camera (at the chorus it sweeps back down the whole lit street, then returns)
    let tx = clamp(p.x - VW / 2, 0, WW - VW), ty = clamp(p.y - 10 - VH / 2, 0, WH - VH);
    let camK = Math.min(1, dt * 5);
    if (G.sweep) {
      const u = (G.gt - G.sweep.t0) / G.sweep.dur;
      if (u >= 1) G.sweep = null;
      else {
        const ease = x => x * x * (3 - 2 * x);
        const k2 = u < 0.08 ? 0 : u < 0.5 ? ease((u - 0.08) / 0.42) : u < 0.64 ? 1 : 1 - ease((u - 0.64) / 0.36);
        tx = tx + (0 - tx) * k2;
        ty = ty + (clamp(138 - VH / 2, 0, WH - VH) - ty) * k2;
        camK = Math.min(1, dt * 3.5);
      }
    }
    document.getElementById('app').classList.toggle('cinema', !!G.sweep);
    // diving into the puddle: the whole picture flips over like a turned page of water
    if (G.flip) {
      const k = (G.gt - G.flip.t0) / 0.9;
      if (k >= 0.5 && !G.flip.swapped) { G.flip.swapped = true; swapWorld(); }
      if (k >= 1) { G.flip = null; cvs.style.transform = ''; }
      else cvs.style.transform = 'scaleY(' + Math.max(0.02, Math.abs(Math.cos(Math.PI * k))).toFixed(3) + ')';
    }
    G.cam.x += (tx - G.cam.x) * camK; G.cam.y += (ty - G.cam.y) * camK;

    // sneak preview: the next part can be heard, muffled, as you approach its pumpkin
    const nxp = G.started ? nextPumpkin() : null;
    let pi = -1, pa = 0;
    if (nxp && !(nxp.big && G.litCount < 4)) {
      const ip = iPoint(nxp), d = Math.hypot(p.x - ip.x, (p.y - ip.y) * 1.2);
      pi = nxp.id + 1; pa = clamp(1 - (d - 18) / 150, 0, 1);
    }
    if (pi !== G.prevI || Math.abs(pa - G.prevA) > 0.03) { M.setPreview(pi, pa); G.prevI = pi; G.prevA = pa; }
    G.nearI = pi; G.nearA = pa;

    M.setMuffle(G.inMirror ? 0.28 : inSideAlley(p) ? clamp((112 - p.y) / 50, 0, 1) * 0.85 : 0);

    // residents walking to the plaza
    for (const r of G.residents) {
      if (!r.path || r.arrived || G.gt < r.walkStart) continue;
      if (r.inWindow) { r.inWindow = false; r.x = r.startPos.x; r.y = r.startPos.y; burst(r.x, r.y - 10, '#d8b8ff', 6); }
      const tgt = r.path[0], dx = tgt.x - r.x, dy = tgt.y - r.y, d = Math.hypot(dx, dy), sp = 78 * dt;
      if (d <= sp) { r.x = tgt.x; r.y = tgt.y; r.path.shift(); if (!r.path.length) { r.arrived = true; r.face = r.x < RING.x ? 1 : -1; } }
      else { r.x += dx / d * sp; r.y += dy / d * sp; r.vx = dx; if (Math.abs(dx) > 1) r.face = dx > 0 ? 1 : -1; }
    }

    // eyes blinking
    for (const r of G.residents) {
      r.eyeNext -= dt;
      if (r.eyeNext < 0) { r.eyeShut = 0.16; r.eyeNext = 2 + Math.random() * 4; }
      r.eyeShut = Math.max(0, r.eyeShut - dt);
    }
    const shy = inSideAlley(p) && p.y < 92;
    G.sideEye = clamp(G.sideEye + (shy ? -dt * 1.2 : dt * 0.4), 0, 1);

    // particles
    for (const q of G.particles) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.type === 'spk') q.vy += 40 * dt; }
    G.particles = G.particles.filter(q => q.t < q.life);
    for (const r of G.ripples) r.t += dt;
    G.ripples = G.ripples.filter(r => r.t < r.life);
    for (const s of G.sparks) {
      s.t += dt;
      if (Math.random() < 0.5) { const sp = sparkPos(s); addP({ type: 'trail', x: sp.x, y: sp.y, life: 0.45 }); }
      if (s.t >= s.dur) { s.target.kindleT = G.gt; ring(s.target.x, s.target.y - 5, '#ff9a3c', 14, 0.5); }
    }
    G.sparks = G.sparks.filter(s => s.t < s.dur);

    // drips from eaves (ambient, independent from the music)
    for (const d of WD.drips) {
      if (d.x < G.cam.x - 20 || d.x > G.cam.x + VW + 20) continue;
      if (Math.random() < dt * (G.inMirror ? 0.6 : 0.3)) {
        if (G.inMirror) { G.fall.push({ x: d.x, y: d.y1, vy: 0, y1: d.y0, up: true }); ripple(d.x, d.y1 + 1); }
        else G.fall.push({ x: d.x, y: d.y0, vy: 0, y1: d.y1 });
      }
    }
    // inside the puddle, rain falls upward
    for (const f of G.fall) { f.vy += (f.up ? -150 : 260) * dt; f.y += f.vy * dt; }
    G.fall = G.fall.filter(f => {
      if (f.up) return f.y > f.y1;
      if (f.y >= f.y1) { ripple(f.x, f.y1 + 1); return false; }
      return true;
    });

    // the puddle world: candles light as you walk deeper into the alley
    if (G.inMirror) MCANDLES.forEach((m, i) => { if (G.mcLit[i] < 0 && G.player.y < m[1] + 30 && G.player.x > 360 && G.player.x < 416) { G.mcLit[i] = G.gt; M.hit(true); } });
    if (G.p6.lit) G.sideEye = 0;
    if (G.p6.lit && !G.end2Shown && G.end2At !== null && G.gt > G.end2At) { G.end2Shown = true; if (!demo) $('end-card2').hidden = false; }

    for (const b of G.bulbs) b.flash = Math.max(0, b.flash - dt * 3);
    updateWaterChild(dt);
    G.wave = Math.max(0, G.wave - dt * 2.5);

    // cat zzz, finale embers
    G.zzzT -= dt;
    if (G.zzzT < 0) { G.zzzT = 1.8; addP({ type: 'zzz', x: 992, y: 210, vx: 3, vy: -6, life: 2.2 }); }
    if (G.finale) {
      G.emberT -= dt;
      if (G.emberT < 0) { G.emberT = 0.25; addP({ type: 'ember', x: 820 + Math.random() * 130, y: 200 - Math.random() * 100, vx: (Math.random() - 0.5) * 4, vy: -8 - Math.random() * 6, life: 3 }); }
      if (!G.endShown && M.chorusStartT !== null) {
        const allArrived = G.residents.every(r => !r.path || r.arrived);
        if (!G.sweep && !G.inMirror && !G.visitedMirror && M.vnow() > M.chorusStartT + M.BAR * 3 && (allArrived || G.gt - G.finale.t > 16)) showEnd();
      }
    }
    updateHud();
  }
  function sparkPos(s) {
    const t = clamp(s.t / s.dur, 0, 1), e = t * t * (3 - 2 * t);
    const mx = (s.x0 + s.x1) / 2, my = Math.min(s.y0, s.y1) - 36;
    const u = 1 - e;
    return { x: u * u * s.x0 + 2 * u * e * mx + e * e * s.x1, y: u * u * s.y0 + 2 * u * e * my + e * e * s.y1 };
  }

  // ---------- lights ----------
  function collectLights() {
    const L = [], t = G.gt, p = G.player;
    const lp = lanternPos(), fl = Math.round(Math.sin(t * 9) * 0.6 + Math.sin(t * 23) * 0.6);
    L.push({ x: lp.x, y: lp.y, r: 34 + fl, s: 1, rgb: '255,170,90', gr: 18, ga: 0.22 });
    const nx = nextPumpkin();
    for (const pk of G.pumpkins) {
      const cy = pk.y - pk.h / 2;
      if (pk.lit) {
        const age = t - pk.litT, k = clamp(age / 0.35, 0, 1), over = 1 + 0.22 * Math.sin(clamp(age / 0.7, 0, 1) * Math.PI);
        const f2 = Math.round(Math.sin(t * 7 + pk.id) * 1.5 + Math.sin(t * 17 + pk.id * 3));
        L.push({ x: pk.x, y: cy, r: Math.round(pk.lr * (0.3 + 0.7 * k) * over) + f2, s: 1, rgb: '255,150,60', gr: Math.round(pk.lr * 0.55), ga: 0.26 });
      } else if (pk === nx) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4), kin = clamp(1 - (t - pk.kindleT) / 1.2, 0, 1);
        L.push({ x: pk.x, y: cy, r: Math.round(18 + pulse * 5 + kin * 10), s: 0.55 + kin * 0.3, rgb: '255,130,50', gr: 12, ga: 0.1 + 0.08 * pulse });
      } else L.push({ x: pk.x, y: cy, r: 8, s: 0.3 });
    }
    for (const w of G.windows) {
      if (t < w.litAt) continue;
      const k = clamp((t - w.litAt) / 0.6, 0, 1);
      const r = Math.round((Math.max(w.w, w.h) * (w.shop ? 0.9 : 1) + 14) * k);
      L.push({ x: w.x + w.w / 2, y: w.y + w.h / 2, r, s: 0.85, rgb: w.shop ? '255,180,120' : '255,190,110', gr: Math.round(w.w * 0.8 + 4), ga: 0.12 * k });
    }
    for (const b of G.bulbs) if (t >= b.onAt) L.push({ x: b.x, y: b.y, r: 12, s: 0.38 + b.flash * 0.3, rgb: b.rgb, gr: 6, ga: 0.3 + b.flash * 0.4 });
    WD.candles.forEach((c, i) => { if (G.pumpkins[i].lit) L.push({ x: c.x, y: c.y - 6, r: 10, s: 0.6, rgb: '255,190,100', gr: 5, ga: 0.3 }); });
    if (G.finale) for (const c of WD.crates) if (c.deco) L.push({ x: c.x, y: c.y - 12, r: 20, s: 0.7, rgb: '255,150,60', gr: 10, ga: 0.2 });
    for (const r of G.residents) if ((r.kind === 'bass' || r.kind === 'drum' || r.kind === 'accordion' || r.kind === 'kid') && alphaOf(r) > 0) {
      L.push({ x: r.x, y: r.y - 15, r: 14, s: 0.45 * alphaOf(r), rgb: '255,160,70', gr: 6, ga: 0.15 });
    }
    for (const s of G.sparks) { const sp = sparkPos(s); L.push({ x: sp.x, y: sp.y, r: 12, s: 0.7, rgb: '255,170,80', gr: 8, ga: 0.4 }); }
    if (G.inMirror) {
      const w = G.wc;
      L.push({ x: w.x, y: w.y - 8, r: 26, s: 0.7, rgb: '150,210,255', gr: 12, ga: 0.22 });
      MCANDLES.forEach((m, i) => {
        if (G.mcLit[i] < 0) return;
        const k = clamp((t - G.mcLit[i]) / 0.4, 0, 1), f = Math.round(Math.sin(t * 9 + i) * 0.8);
        L.push({ x: m[0], y: m[1] - 6, r: Math.round(16 * k) + f, s: 0.8, rgb: '140,200,255', gr: 8, ga: 0.35 * k });
      });
      if (G.p6.lit) {
        const k = clamp((t - G.p6.litT) / 0.6, 0, 1);
        L.push({ x: P6.x, y: P6.y - 5, r: Math.round(30 + 70 * k), s: 1, rgb: '150,220,255', gr: 40, ga: 0.3 * k });
      } else L.push({ x: P6.x, y: P6.y - 5, r: 16 + Math.round(4 * Math.sin(t * 2.4)), s: 0.6, rgb: '150,220,255', gr: 10, ga: 0.15 });
    }
    return L;
  }

  function ambient() { return 0.87 - 0.04 * G.litCount - (G.finale ? 0.08 : 0) - (G.inMirror && G.p6.lit ? 0.08 : 0); }

  function buildDarkness(L, cx, cy) {
    dctx.globalCompositeOperation = 'source-over'; dctx.globalAlpha = 1;
    dctx.clearRect(0, 0, VW, VH);
    dctx.fillStyle = 'rgba(5,6,20,' + ambient().toFixed(3) + ')';
    dctx.fillRect(0, 0, VW, VH);
    dctx.globalCompositeOperation = 'destination-out';
    for (const l of L) {
      if (l.r < 2) continue;
      const sx = l.x - cx, sy = l.y - cy;
      if (sx < -l.r || sy < -l.r || sx > VW + l.r || sy > VH + l.r) continue;
      dctx.globalAlpha = Math.min(1, l.s);
      dctx.drawImage(holeStamp(l.r), Math.round(sx - l.r), Math.round(sy - l.r));
    }
    // the side alley stays dark to the end (only the world inside the puddle is different)
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
    if (G.inMirror) return;
    const sa = WD.sideAlley, g = dctx.createLinearGradient(0, sa.y1 - cy, 0, sa.y0 - cy);
    g.addColorStop(0, 'rgba(3,3,12,0)'); g.addColorStop(0.16, 'rgba(3,3,12,0.6)'); g.addColorStop(0.45, 'rgba(3,3,12,0.92)'); g.addColorStop(1, 'rgba(3,3,12,0.97)');
    dctx.fillStyle = g; dctx.fillRect(sa.x0 - cx, sa.y0 - cy, sa.x1 - sa.x0, sa.y1 - sa.y0);
    const p = G.player;
    if (inSideAlley(p)) {
      dctx.globalCompositeOperation = 'destination-out'; dctx.globalAlpha = 0.75;
      dctx.drawImage(holeStamp(18), Math.round(p.x - cx - 18), Math.round(p.y - 5 - cy - 18));
    }
    dctx.globalAlpha = 1; dctx.globalCompositeOperation = 'source-over';
  }

  function drawReflections(cx, cy) {
    const t = G.gt;
    rctx.globalCompositeOperation = 'source-over'; rctx.globalAlpha = 1;
    rctx.clearRect(0, 0, VW, VH);
    const streak = (x, y0, len, w, col, int) => {
      if (x < cx - 60 || x > cx + VW + 60) return;
      rctx.fillStyle = col;
      for (let i = 0; i < len; i++) {
        const yy = y0 + i, k = 1 - i / len;
        if (i > 2 && (yy + Math.floor(t * 6)) % 4 === 0) continue;
        const wob = Math.round(Math.sin(yy * 0.9 + t * 2.5 + x * 0.1) * (0.6 + i / len * 1.6));
        const ww = Math.max(1, Math.round(w * (0.7 + 0.3 * Math.sin(yy * 0.5 + t * 3)) * (0.55 + 0.45 * k)));
        rctx.globalAlpha = int * k * k;
        rctx.fillRect(Math.round(x - cx - ww / 2) + wob, yy - cy, ww, 1);
      }
      rctx.globalAlpha = 1;
    };
    const nx = nextPumpkin();
    for (const pk of G.pumpkins) {
      const by = pk.big ? 157 : pk.y + 1;
      if (pk.lit) streak(pk.x, by, pk.big ? 30 : 24, pk.big ? 10 : 7, '#ff9a3c', 0.95);
      else if (pk === nx) streak(pk.x, by, 10, 4, '#ff7a30', 0.3 + 0.15 * Math.sin(t * 2.4));
    }
    for (const w of G.windows) {
      if (t < w.litAt) continue;
      const k = clamp((t - w.litAt) / 0.6, 0, 1), h = w.base - (w.y + w.h / 2);
      streak(w.x + w.w / 2, w.base + 2 + Math.round(h * 0.15), Math.min(46, Math.round(h * 0.9)), Math.round(w.w * 0.7), '#ffbf6a', 0.5 * k);
    }
    for (const b of G.bulbs) if (t >= b.onAt) streak(b.x, b.gy + Math.round((b.gy - b.y) * 0.45), 5, 1, b.col, 0.85);
    const lp = lanternPos();
    streak(lp.x, G.player.y + 2, 9, 3, '#ffb060', 0.45);
    if (G.sideEye > 0.05) { const e = WD.sideAlley.eye; streak(e.x - 1, 70, 4, 1, '#c8ff8a', 0.35 * G.sideEye); streak(e.x + 2, 70, 4, 1, '#c8ff8a', 0.35 * G.sideEye); }
    rctx.globalCompositeOperation = 'destination-in';
    rctx.drawImage(layers.wet, -cx, -cy);
    // reflections live on the floor: cut them where characters and walls stand
    rctx.globalCompositeOperation = 'destination-out';
    rctx.drawImage(entC, 0, 0);
    rctx.globalCompositeOperation = 'source-over';
  }

  // ---------- characters ----------
  function alphaOf(r) { return r.revealT === null ? 0 : clamp((G.gt - r.revealT) / 0.5, 0, 1); }
  function shadow(c, x, y, w) { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(Math.round(x - w / 2), Math.round(y), w, 1); c.fillRect(Math.round(x - w / 2) + 1, Math.round(y) + 1, w - 2, 1); }
  function blit(c, spr, x, y, flip) { c.drawImage(flip ? spr.l : spr.r, Math.round(x - spr.w / 2), Math.round(y - spr.h + 1)); }

  function danceOf(r, b) {
    const ph = b - Math.floor(b), bi = Math.floor(b), t = G.gt;
    const walking = r.path && !r.arrived && t >= r.walkStart;
    const o = { ox: 0, oy: 0, frame: 0, flip: r.face < 0, legs: 'both' };
    const hop = (t0, dur, h) => { const k = (t - t0) / dur; return k >= 0 && k < 1 ? Math.round(h * Math.sin(Math.PI * k)) : 0; };
    if (G.finale) {
      // everyone on the same beat
      o.oy = -Math.round(3 * Math.abs(Math.sin(Math.PI * b)));
      o.frame = bi % 2 === 0 ? 1 : 0;
      o.legs = bi % 2 ? 'l' : 'r';
      o.flip = walking ? r.face < 0 : Math.floor(b / 4) % 2 === 1;
      o.oy -= hop(r.entryT || -9, 0.4, 5) + hop(r.cheerT || -9, 0.3, 3);
      return o;
    }
    if (M.isPending(r.group + 1)) {
      // lit, waiting for the next bar head: crouch, ready to come in
      o.oy = 1; o.ox = Math.sin(t * 20) > 0.6 ? 1 : 0;
      return o;
    }
    switch (r.kind) {
      case 'skeleton': {
        const i = ringOrder.indexOf(r.key);
        o.oy = -Math.round(2 * Math.abs(Math.sin(Math.PI * b)));
        o.frame = (bi + i) % 2; o.legs = t - r.act < 0.14 ? 'both' : (bi % 2 ? 'l' : 'r');
        break;
      }
      case 'witch': o.ox = Math.round(Math.sin(Math.PI * b / 2)); o.frame = Math.floor(b / 2) % 2; break;
      case 'ghost': o.oy = Math.round(Math.sin(Math.PI * 2 * (b / 4 + r.gi / 3)) * 1.6); break;
      default: o.oy = -Math.round(2 * Math.abs(Math.sin(Math.PI * (b + 0.5)))); o.flip = r.face < 0;
    }
    o.oy -= hop(r.entryT || -9, 0.4, 5);
    return o;
  }

  function drawPumpkinHead(c, x, by, w, h, a) {
    S.drawPumpkin(c, x, by, w, h);
  }
  function drawResident(c, r, b) {
    const a = alphaOf(r);
    if (a <= 0) return;
    const d = danceOf(r, b), rise = Math.round((1 - a) * 4);
    const x = Math.round(r.x + d.ox), y = Math.round(r.y + d.oy + rise);
    c.globalAlpha = G.inMirror ? a * 0.5 : a; // inside the puddle, the residents are only reflections
    if (r.kind !== 'ghost') shadow(c, r.x, r.y, r.kind === 'kid' ? 7 : 9);
    switch (r.kind) {
      case 'skeleton': blit(c, S.skeleton[(d.frame ? 'up_' : 'down_') + d.legs], x, y, d.flip); break;
      case 'witch': drawWitch(c, r, x, y, d); break;
      case 'ghost': {
        c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(Math.round(r.x) - 3, Math.round(r.y) + 1, 7, 1);
        blit(c, S.ghost[G.gt - r.act < 0.45 ? 1 : 0], x, y - 3, d.flip);
        if (!G.finale) drawCandy(c, r, b);
        break;
      }
      case 'bass': case 'drum': case 'accordion': drawBand(c, r, x, y, d); break;
      case 'kid': blit(c, S.kid, x, y, d.flip); drawPumpkinHead(c, x, y - 6, 9, 7); break;
      case 'mummy': blit(c, S.mummy, x, y, d.flip); break;
      case 'vampire': blit(c, S.vampire, x, y, d.flip); break;
    }
    c.globalAlpha = 1;
  }
  function drawWitch(c, r, x, y, d) {
    const spr = S.witch[d.frame ? 1 : 0];
    blit(c, spr, x, y, false);
    const up = G.gt - r.act < 0.18;
    const gx = x + 5, gy = y - (up ? 9 : 5);
    c.fillStyle = PALG.G; c.fillRect(gx - 1, gy + 3, 2, 1);
    c.fillStyle = '#dcecff'; c.fillRect(gx, gy, 3, 1); c.fillRect(gx + 1, gy + 1, 1, 2); c.fillRect(gx, gy + 3, 3, 1);
    c.fillStyle = '#ff6fa8'; c.fillRect(gx, gy, 3, 1);
  }
  const PALG = S.PAL;
  function drawCandy(c, r, b) {
    if (r.gi !== Math.floor(b / 2) % 3) return;
    const ghosts = G.residents.filter(q => q.kind === 'ghost');
    const to = ghosts[(r.gi + 1) % 3];
    const ph = (b / 2) % 1;
    const x = r.x + (to.x - r.x) * ph + 4, y = r.y - 6 - Math.sin(ph * Math.PI) * 7;
    const cols = ['#ff6fa8', '#ffe27a', '#8dffb0'];
    c.fillStyle = cols[r.gi]; c.fillRect(Math.round(x) - 1, Math.round(y), 3, 2);
    c.fillStyle = '#fff'; c.fillRect(Math.round(x) - 2, Math.round(y), 1, 1); c.fillRect(Math.round(x) + 2, Math.round(y) + 1, 1, 1);
  }
  function drawBand(c, r, x, y, d) {
    const t = G.gt;
    if (r.kind === 'bass') {
      const bx = x - 8, by = y, pl = t - r.act < 0.12;
      c.fillStyle = '#3a2418'; c.fillRect(bx - 4, by - 10, 9, 9); c.fillRect(bx - 3, by - 13, 7, 3); c.fillRect(bx - 3, by - 1, 7, 1);
      c.fillStyle = '#8a5c34'; c.fillRect(bx - 3, by - 9, 7, 7); c.fillRect(bx - 2, by - 12, 5, 3);
      c.fillStyle = '#5a3a26'; c.fillRect(bx - 2, by - 7, 1, 2); c.fillRect(bx + 2, by - 7, 1, 2);
      c.fillStyle = '#1a1010'; c.fillRect(bx, by - 26, 1, 14); c.fillRect(bx - 1, by - 27, 2, 2);
      c.fillStyle = pl ? '#ffe27a' : '#c9b48a'; c.fillRect(bx + (pl ? 1 : 0), by - 22, 1, 15);
      c.fillStyle = '#1a1010'; c.fillRect(bx, by, 1, 2);
    }
    blit(c, S.suit, x, y, d.flip);
    drawPumpkinHead(c, x, y - 9, 11, 9);
    if (r.kind === 'drum') {
      const hit = t - Math.max(r.act, r.act2) < 0.1;
      c.fillStyle = '#7a2a2a'; c.fillRect(x - 5, y - 6, 11, 4);
      c.fillStyle = '#e8e2d0'; c.fillRect(x - 5, y - 7, 11, 1); c.fillStyle = '#c9a04a'; c.fillRect(x - 5, y - 3, 11, 1);
      c.fillStyle = '#b89a6a';
      c.fillRect(x - 4, y - (hit ? 8 : 11), 1, 3); c.fillRect(x + 4, y - (hit ? 11 : 8), 1, 3);
    } else if (r.kind === 'accordion') {
      const sq = Math.round(1.5 + 1.5 * Math.sin((t - r.act) * 6));
      const w = 6 + sq;
      c.fillStyle = '#3a1f4a'; c.fillRect(x - (w >> 1) - 1, y - 9, w + 2, 6);
      c.fillStyle = '#7a52b0'; for (let i = 0; i < w; i += 2) c.fillRect(x - (w >> 1) + i, y - 9, 1, 6);
      c.fillStyle = '#e8e2d0'; c.fillRect(x - (w >> 1) - 2, y - 8, 1, 4); c.fillRect(x + (w >> 1) + 1, y - 8, 1, 4);
    }
  }

  function drawPlayer(c) {
    const p = G.player, set = S.player[p.dir];
    const fr = p.moving ? (Math.floor(p.walkT * 8) % 2) + 1 : 0;
    const spr = set[fr];
    shadow(c, p.x, p.y, 9);
    let bob = p.moving && Math.floor(p.walkT * 8) % 2 ? -1 : 0;
    const dk = (G.gt - p.danceT) / 0.32;
    if (dk >= 0 && dk < 1) bob -= Math.round(5 * Math.sin(Math.PI * dk));
    blit(c, spr, p.x, p.y + bob, p.dir === 'side' && p.face < 0);
    const l = lanternPos();
    c.fillStyle = '#0b0a14'; c.fillRect(l.x, l.y - 2, 1, 1);
    c.fillStyle = '#4a4458'; c.fillRect(l.x - 1, l.y - 1, 3, 1); c.fillRect(l.x - 1, l.y + 3, 3, 1);
    c.fillStyle = '#2a2638'; c.fillRect(l.x - 1, l.y, 1, 3); c.fillRect(l.x + 1, l.y, 1, 3);
  }

  function drawEntities(c, b, mirror) {
    const list = [];
    const t = G.gt;
    // bench
    list.push({ y: 127, d: () => {
      c.fillStyle = '#2a1c16'; c.fillRect(478, 110, 44, 2); c.fillRect(480, 112, 2, 6); c.fillRect(518, 112, 2, 6);
      c.fillStyle = '#5a3a26'; c.fillRect(478, 112, 44, 2); c.fillRect(478, 115, 44, 2);
      c.fillStyle = '#7a5434'; c.fillRect(477, 118, 46, 3); c.fillStyle = '#9a6e44'; c.fillRect(477, 118, 46, 1);
      c.fillStyle = '#2a1c16'; c.fillRect(479, 121, 2, 5); c.fillRect(519, 121, 2, 5);
    } });
    // pumpkins
    for (const pk of G.pumpkins) {
      if (pk.big) {
        list.push({ y: 157, d: () => {
          c.fillStyle = '#2e2c4c'; c.fillRect(866, 140, 28, 16);
          c.fillStyle = '#4a4870'; c.fillRect(866, 138, 28, 4); c.fillStyle = '#5e5c88'; c.fillRect(866, 138, 28, 1);
          c.fillStyle = '#23213c'; c.fillRect(866, 148, 28, 1); c.fillRect(879, 142, 1, 6); c.fillRect(872, 149, 1, 7); c.fillRect(887, 149, 1, 7);
          WD.candles.forEach(cd => { c.fillStyle = '#3a3858'; c.fillRect(cd.x - 2, cd.y - 2, 5, 3); c.fillStyle = '#e8dcc0'; c.fillRect(cd.x, cd.y - 6, 2, 4); });
          S.drawPumpkin(c, pk.x, pk.y, pk.w, pk.h);
          if (t - pk.fizzT < 0.4) { c.fillStyle = '#6a6f8a'; c.fillRect(pk.x - 1, pk.y - pk.h - 6 - Math.round((t - pk.fizzT) * 20), 2, 2); }
        } });
      } else list.push({ y: pk.y + 1, d: () => S.drawPumpkin(c, pk.x, pk.y, pk.w, pk.h) });
    }
    // poles
    for (const po of WD.poles) list.push({ y: po.y, d: () => {
      c.fillStyle = '#100e1a'; c.fillRect(po.x - 1, po.y - 31, 2, 32); c.fillStyle = '#2a2640'; c.fillRect(po.x - 1, po.y - 31, 1, 32);
      c.fillRect(po.x - 2, po.y - 31, 4, 1); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(po.x - 2, po.y + 1, 5, 1);
    } });
    // crates, deco pumpkins, cat
    for (const cr of WD.crates) list.push({ y: cr.y, d: () => {
      const w = cr.w || 16, h = cr.h || 10, x0 = cr.x - w / 2, y0 = cr.y - h;
      c.fillStyle = '#2a1c16'; c.fillRect(x0, y0, w, h);
      c.fillStyle = '#5a3a26'; c.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
      c.fillStyle = '#3a2618'; for (let yy = y0 + 3; yy < y0 + h - 1; yy += 3) c.fillRect(x0 + 1, yy, w - 2, 1);
      c.fillStyle = '#7a5434'; c.fillRect(x0 + 1, y0 + 1, w - 2, 1);
      if (cr.deco) S.drawPumpkin(c, cr.x, y0, 8, 6);
      if (cr.cat) {
        const fr = t - G.catEar < 0.25 ? 2 : (Math.sin(t * 1.4) > 0 ? 0 : 1);
        c.drawImage(S.cat[fr], Math.round(cr.x - 7), y0 - 7);
      }
    } });
    // residents
    for (const r of G.residents) {
      if (r.inWindow) continue;
      const sy = r.kind === 'ghost' && !r.path ? 128 : r.y;
      list.push({ y: sy, d: () => drawResident(c, r, b) });
    }
    list.push({ y: G.player.y, d: () => drawPlayer(c) });
    if (G.inMirror) {
      // things that only exist inside the puddle
      list.push({ y: P6.y + 1, d: () => c.drawImage(palePk, P6.x - 8, P6.y - 14) });
      MCANDLES.forEach(m => list.push({ y: m[1], d: () => { c.fillStyle = '#c8d8e8'; c.fillRect(m[0], m[1] - 4, 1, 4); c.fillStyle = '#5a6a80'; c.fillRect(m[0] - 1, m[1], 3, 1); } }));
      if (!mirror) list.push({ y: G.wc.y, d: () => drawWaterChild(c, b) });
    }
    if (mirror) {
      // upside-down copy of every object, flipped about its own foot line
      list.push({ y: G.wc.y, d: () => drawWaterChild(c, b) });
      list.sort((a, b2) => b2.y - a.y);
      for (const e of list) { c.save(); c.translate(0, 2 * Math.round(e.y) + 1); c.scale(1, -1); e.d(); c.restore(); }
      return;
    }
    list.sort((a, b2) => a.y - b2.y);
    for (const e of list) e.d();
  }

  // silhouettes dancing behind every lit window, all on the same beat
  function drawWindowDancers(c, w, b) {
    const n = w.w >= 20 ? 2 : 1, beatUp = Math.floor(b) % 2 === 0;
    c.save(); c.beginPath(); c.rect(w.x, w.y, w.w, w.h); c.clip();
    for (let i = 0; i < n; i++) {
      const type = (w.order * 7 + i * 3) % 5;
      const x = Math.round(w.x + (i + 1) * w.w / (n + 1)), bob = -Math.round(1.6 * Math.abs(Math.sin(Math.PI * b)));
      const by = w.y + w.h + 1 + bob; // feet hidden below the sill
      const col = '#3a1a24';
      c.fillStyle = col;
      c.fillRect(x - 2, by - 7, 5, 7);                       // body
      if (beatUp) { c.fillRect(x - 4, by - 10, 1, 3); c.fillRect(x + 4, by - 10, 1, 3); c.fillRect(x - 3, by - 8, 1, 1); c.fillRect(x + 3, by - 8, 1, 1); }
      else { c.fillRect(x - 3, by - 6, 1, 3); c.fillRect(x + 3, by - 6, 1, 3); }
      if (type === 2) { c.fillStyle = '#5a2410'; c.fillRect(x - 2, by - 11, 5, 4); c.fillStyle = '#ffe27a'; c.fillRect(x - 1, by - 10, 1, 1); c.fillRect(x + 1, by - 10, 1, 1); }
      else {
        c.fillRect(x - 1, by - 10, 3, 3);                    // head
        if (type === 1) { c.fillRect(x - 2, by - 11, 5, 1); c.fillRect(x - 1, by - 12, 2, 1); c.fillRect(x, by - 14, 1, 2); } // witch hat
        if (type === 3) { c.fillRect(x - 1, by - 11, 1, 1); c.fillRect(x + 1, by - 11, 1, 1); }                              // cat ears
        if (type === 4) { c.fillStyle = '#d8d0c0'; c.fillRect(x - 1, by - 10, 3, 3); c.fillStyle = col; c.fillRect(x - 1, by - 9, 1, 1); c.fillRect(x + 1, by - 9, 1, 1); } // skull
      }
    }
    c.restore();
  }

  // shop interior and lit windows (drawn into the scene before darkness)
  function drawBackDynamic(c, b) {
    const t = G.gt;
    for (const w of G.windows) {
      if (t < w.litAt) continue;
      const k = clamp((t - w.litAt) / 0.6, 0, 1);
      if (w.shop) continue;
      const fl = Math.sin(t * 5 + w.order) > 0.95 ? 0.85 : 1;
      c.globalAlpha = k * fl;
      c.fillStyle = '#f2a04a'; c.fillRect(w.x, w.y, w.w, w.h);
      c.fillStyle = '#ffd27a'; c.fillRect(w.x, w.y, w.w, Math.ceil(w.h * 0.45));
      if (G.homecoming && t > w.litAt + 0.3) drawWindowDancers(c, w, b);
      c.fillStyle = '#4a3040'; c.fillRect(w.x + (w.w >> 1), w.y, 1, w.h); if (w.h > 12) c.fillRect(w.x, w.y + (w.h >> 1), w.w, 1);
      c.globalAlpha = 1;
    }
    // shop
    const sw = WD.shopWindow, shopW = G.windows.find(w => w.shop);
    const k = clamp((t - shopW.litAt) / 0.6, 0, 1);
    c.save(); c.beginPath(); c.rect(sw.x, sw.y, sw.w, sw.h); c.clip();
    c.fillStyle = '#0e0f22'; c.fillRect(sw.x, sw.y, sw.w, sw.h);
    if (k > 0) {
      c.globalAlpha = k;
      c.fillStyle = '#c97a40'; c.fillRect(sw.x, sw.y, sw.w, sw.h);
      c.fillStyle = '#e89a52'; c.fillRect(sw.x, sw.y + 18, sw.w, 18);
      c.globalAlpha = 1;
    }
    c.fillStyle = k > 0 ? '#5a3424' : '#161628';
    c.fillRect(sw.x, sw.y + 8, sw.w, 1); c.fillRect(sw.x, sw.y + 16, sw.w, 1);
    const bott = ['#7a52b0', '#8dffb0', '#ff6fa8', '#ffe27a', '#6ab0ff'];
    for (let i = 0; i < 12; i++) {
      const bx = sw.x + 3 + i * 5, sh = i % 2 ? 4 : 5;
      c.fillStyle = k > 0 ? bott[i % 5] : '#1c1c34';
      c.fillRect(bx, sw.y + 8 - sh, 2, sh); c.fillRect(bx + (i % 3 ? 0 : 1), sw.y + 16 - 3, 2, 3);
    }
    const wr = G.residents.find(r => r.kind === 'witch');
    if (wr.inWindow) drawResident(c, wr, b);
    c.restore();
    c.fillStyle = '#5a4632'; c.fillRect(sw.x + 31, sw.y, 2, sw.h); c.fillRect(sw.x, sw.y + 17, sw.w, 1);
  }

  // ---------- emissive pass (after darkness) ----------
  function drawEmissive(c, b) {
    const t = G.gt, nx = nextPumpkin();
    for (const pk of G.pumpkins) {
      let col;
      if (pk.lit) col = Math.sin(t * 13 + pk.id * 2) > 0.3 ? '#ffe27a' : '#ffc94a';
      else if (pk === nx) { const kin = clamp(1 - (t - pk.kindleT) / 1.2, 0, 1); col = kin > 0.3 ? '#ffb04a' : (Math.sin(t * 2.4) > 0 ? '#b8501a' : '#8a3612'); }
      else col = '#3a1608';
      S.drawFace(c, pk.x, pk.y, pk.w, pk.h, col);
    }
    WD.candles.forEach((cd, i) => {
      if (!G.pumpkins[i].lit) return;
      c.fillStyle = Math.sin(t * 11 + i) > 0 ? '#ffe9a0' : '#ffb347'; c.fillRect(cd.x, cd.y - 8, 2, 2); c.fillStyle = '#fff6d0'; c.fillRect(cd.x, cd.y - 7, 1, 1);
    });
    if (G.finale) for (const cr of WD.crates) if (cr.deco) S.drawFace(c, cr.x, cr.y - 10, 8, 6, '#ffd05a');
    if (G.inMirror) {
      S.drawFace(c, P6.x, P6.y, P6.w, P6.h, G.p6.lit ? (Math.sin(t * 13) > 0.3 ? '#e8fbff' : '#bff0ff') : (Math.sin(t * 2.4) > 0 ? '#5a9ac0' : '#3a6a8a'));
      MCANDLES.forEach((m, i) => {
        if (G.mcLit[i] < 0) return;
        c.fillStyle = Math.sin(t * 11 + i * 2) > 0 ? '#e8fbff' : '#9fd8ff'; c.fillRect(m[0], m[1] - 6, 1, 2);
      });
    }
    for (const r of G.residents) {
      const a = alphaOf(r);
      if (a > 0 && (r.kind === 'bass' || r.kind === 'drum' || r.kind === 'accordion' || r.kind === 'kid')) {
        const d = danceOf(r, b), x = Math.round(r.x + d.ox), y = Math.round(r.y + d.oy + Math.round((1 - a) * 4));
        c.globalAlpha = a;
        if (r.kind === 'kid') S.drawFace(c, x, y - 6, 9, 7, '#ffd05a'); else S.drawFace(c, x, y - 9, 11, 9, '#ffd05a');
        c.globalAlpha = 1;
      }
    }
    // eyes in the dark: residents waiting to be revealed
    for (const r of G.residents) {
      if (r.revealT !== null || r.eyeShut > 0) continue;
      if (r.crowd && !r.peek) continue; // one pair of eyes per door is enough
      const eo = { skeleton: [12, 2, '#cfe0ff'], witch: [12, 2, '#b6ff8a'], ghost: [11, 2, '#cfeaff'], bass: [15, 3, '#c8641e'], drum: [15, 3, '#c8641e'], accordion: [15, 3, '#c8641e'], mummy: [14, 2, '#ffe27a'], vampire: [13, 3, '#ff5a5a'], kid: [11, 2, '#c8641e'] }[r.kind];
      c.globalAlpha = 0.35 + 0.15 * Math.sin(t * 1.3 + r.hx);
      c.fillStyle = eo[2];
      const ex = Math.round(r.x) - eo[1] + 1, ey = Math.round(r.y) - eo[0] - (r.kind === 'ghost' ? 3 : 0);
      c.fillRect(ex - 1, ey, 1, 1); c.fillRect(ex + eo[1], ey, 1, 1);
      c.globalAlpha = 1;
    }
    // something in the side alley that never comes out
    if (G.sideEye > 0.02) {
      const e = WD.sideAlley.eye, shut = Math.sin(t * 0.7) > 0.96;
      c.globalAlpha = 0.6 * G.sideEye; c.fillStyle = '#c8ff8a';
      if (!shut) { c.fillRect(e.x - 2, e.y, 1, 1); c.fillRect(e.x + 2, e.y, 1, 1); }
      c.globalAlpha = 1;
    }
    for (const bl of G.bulbs) {
      if (t < bl.onAt) continue;
      const pop = clamp(1 - (t - bl.onAt) / 0.2, 0, 1);
      c.fillStyle = bl.col; c.fillRect(bl.x, bl.y, 1, 2);
      if (bl.flash > 0.3 || pop > 0) { c.fillStyle = '#fff6e0'; c.fillRect(bl.x, bl.y, 1, 1); c.globalAlpha = Math.max(pop, bl.flash) * 0.7; c.fillStyle = bl.col; c.fillRect(bl.x - 1, bl.y, 3, 2); c.globalAlpha = 1; }
    }
    const l = lanternPos();
    c.fillStyle = Math.sin(t * 15) > 0 ? '#ffe9a0' : '#ffb347'; c.fillRect(l.x, l.y, 1, 2);
    for (const s of G.sparks) { const sp = sparkPos(s); c.fillStyle = '#fff1b0'; c.fillRect(Math.round(sp.x), Math.round(sp.y), 2, 2); c.fillStyle = '#ff9a3c'; c.fillRect(Math.round(sp.x) - 1, Math.round(sp.y) + 1, 1, 1); }
    // drips and ripples
    c.fillStyle = 'rgba(150,180,255,0.55)';
    for (const f of G.fall) c.fillRect(Math.round(f.x), Math.round(f.y), 1, 2);
    for (const r of G.ripples) {
      const k = r.t / r.life, rad = 1 + k * r.r;
      c.fillStyle = 'rgba(160,185,255,' + (0.4 * (1 - k)).toFixed(3) + ')';
      for (let a = 0; a < 12; a++) { const an = a / 12 * Math.PI * 2; c.fillRect(Math.round(r.x + Math.cos(an) * rad), Math.round(r.y + Math.sin(an) * rad * 0.35), 1, 1); }
    }
    for (const q of G.particles) drawParticle(c, q);
  }
  const NOTE = ['..XX', '..XX', '..X.', '..X.', 'XXX.', 'XX..'];
  function drawParticle(c, q) {
    const k = q.t / q.life, x = Math.round(q.x), y = Math.round(q.y);
    c.globalAlpha = 1 - k;
    switch (q.type) {
      case 'ring': {
        const rad = 2 + k * q.r; c.fillStyle = q.col;
        for (let a = 0; a < 28; a++) { const an = a / 28 * Math.PI * 2; c.fillRect(Math.round(q.x + Math.cos(an) * rad), Math.round(q.y + Math.sin(an) * rad * 0.6), 1, 1); }
        break;
      }
      case 'spk': c.fillStyle = q.col; c.fillRect(x, y, 1, 1); if (k < 0.4) { c.fillRect(x - 1, y, 3, 1); c.fillRect(x, y - 1, 1, 3); } break;
      case 'trail': c.fillStyle = '#ff9a3c'; c.fillRect(x, y, 1, 1); break;
      case 'note': c.fillStyle = q.col; NOTE.forEach((row, j) => { for (let i = 0; i < 4; i++) if (row[i] === 'X') c.fillRect(x + i, y + j, 1, 1); }); break;
      case 'wave': c.fillStyle = q.col; c.fillRect(x, y + 1, 1, 1); c.fillRect(x + 1, y, 2, 1); c.fillRect(x + 3, y + 1, 1, 1); c.fillRect(x + 4, y, 1, 1); break;
      case 'dust': c.fillStyle = '#8a8aa8'; c.fillRect(x - 2 - Math.round(k * 3), y, 1, 1); c.fillRect(x + 2 + Math.round(k * 3), y, 1, 1); break;
      case 'zzz': c.globalAlpha = (1 - k) * 0.5; c.fillStyle = '#dcd6ff'; c.fillRect(x, y, 3, 1); c.fillRect(x + 1, y + 1, 1, 1); c.fillRect(x, y + 2, 3, 1); break;
      case 'ember': c.globalAlpha = (1 - k) * 0.8; c.fillStyle = Math.sin(q.t * 9) > 0 ? '#ffb04a' : '#ff6f3c'; c.fillRect(x, y, 1, 1); break;
    }
    c.globalAlpha = 1;
  }
  function drawGlows(L, cx, cy) {
    gctx.globalCompositeOperation = 'source-over'; gctx.globalAlpha = 1;
    gctx.clearRect(0, 0, VW, VH);
    gctx.globalCompositeOperation = 'lighter';
    for (const l of L) {
      if (!l.gr || l.gr < 2 || !l.ga) continue;
      const sx = l.x - cx, sy = l.y - cy;
      if (sx < -l.gr || sy < -l.gr || sx > VW + l.gr || sy > VH + l.gr) continue;
      gctx.drawImage(glowStamp(l.gr, l.rgb, l.ga), sx - l.gr, sy - l.gr);
    }
    drawShafts(cx, cy);
    gctx.globalCompositeOperation = 'source-over';
  }
  // volumetric light: soft beams falling from lit windows, haze rising over lit pumpkins
  function drawShafts(cx, cy) {
    const t = G.gt;
    for (const w of G.windows) {
      if (t < w.litAt) continue;
      const k = clamp((t - w.litAt) / 0.8, 0, 1);
      const x0 = w.x - cx, y0 = w.y + w.h - cy, drop = Math.min(60, (w.base - w.y - w.h) * 0.9 + 18);
      const sl = 7, spread = w.w * 0.35;
      const g = gctx.createLinearGradient(0, y0, 0, y0 + drop);
      const a = (w.shop ? 0.16 : 0.1) * k * (0.85 + 0.15 * Math.sin(t * 1.7 + w.order));
      g.addColorStop(0, 'rgba(255,190,120,' + a.toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,170,90,0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.moveTo(x0, y0); gctx.lineTo(x0 + w.w, y0);
      gctx.lineTo(x0 + w.w + sl + spread, y0 + drop); gctx.lineTo(x0 + sl - spread, y0 + drop);
      gctx.closePath(); gctx.fill();
    }
    for (const pk of G.pumpkins) {
      if (!pk.lit) continue;
      const x = pk.x - cx, y = pk.y - pk.h - cy, hgt = pk.big ? 70 : 46;
      const g = gctx.createLinearGradient(0, y, 0, y - hgt);
      g.addColorStop(0, 'rgba(255,150,70,0.13)'); g.addColorStop(1, 'rgba(255,120,50,0)');
      gctx.fillStyle = g;
      gctx.beginPath();
      gctx.moveTo(x - 6, y); gctx.lineTo(x + 6, y); gctx.lineTo(x + 18, y - hgt); gctx.lineTo(x - 18, y - hgt);
      gctx.closePath(); gctx.fill();
    }
  }
  function drawOffscreenHint(c, cx, cy) {
    const nx = nextPumpkin();
    if (!nx || !G.started) return;
    const sx = nx.x - cx, sy = nx.y - 5 - cy;
    if (sx > 0 && sx < VW && sy > 0 && sy < VH) return;
    const x = clamp(sx, 5, VW - 6), y = clamp(sy, 22, VH - 30);
    const on = Math.sin(G.gt * 4) > -0.3;
    c.fillStyle = on ? '#ffb04a' : '#b8501a';
    c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); c.fillRect(Math.round(x), Math.round(y) - 2, 1, 5); c.fillRect(Math.round(x) - 2, Math.round(y), 5, 1);
  }

  // ---------- HD-2D atmosphere: dust motes in the light, out-of-focus foreground bokeh ----------
  const motes = [];
  for (let i = 0; i < 70; i++) motes.push({ x: Math.random() * WW, y: 40 + Math.random() * 190, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2, ph: Math.random() * 7, s: 0.5 + Math.random() * 0.9 });
  const bokeh = [];
  for (let i = 0; i < 26; i++) bokeh.push({ x: Math.random() * WW * 1.3, y: Math.random() < 0.6 ? 215 + Math.random() * 60 : -30 + Math.random() * 40, r: 6 + Math.random() * 12, ph: Math.random() * 7, warm: Math.random() < 0.75 });
  function lightAt(x, y) {
    let v = 0;
    for (const pk of G.pumpkins) if (pk.lit) { const d = Math.hypot(x - pk.x, (y - pk.y + 6) * 1.2); v = Math.max(v, 1 - d / (pk.lr * 0.75)); }
    if (G.finale && x > 750) v = Math.max(v, 0.55);
    const p = G.player, d = Math.hypot(x - p.x, y - p.y + 6); v = Math.max(v, (1 - d / 30) * 0.7);
    return clamp(v, 0, 1);
  }
  function drawAtmosphere(cx, cy, dt) {
    const t = G.gt;
    out.globalCompositeOperation = 'lighter';
    for (const m of motes) {
      m.x += m.vx * dt + Math.sin(t * 0.7 + m.ph) * 0.05; m.y += m.vy * dt;
      if (m.y < 30) { m.y = 230; m.x = Math.random() * WW; }
      const sx = m.x - cx, sy = m.y - cy;
      if (sx < -2 || sx > VW + 2 || sy < -2 || sy > VH + 2) continue;
      if (inSideAlley(m)) continue;
      const v = lightAt(m.x, m.y);
      if (v <= 0.02) continue;
      const a = v * (0.35 + 0.35 * Math.sin(t * 2 + m.ph));
      if (a <= 0.02) continue;
      const r = m.s * K * 0.7;
      const g = out.createRadialGradient(sx * K, sy * K, 0, sx * K, sy * K, r * 2.2);
      g.addColorStop(0, 'rgba(255,220,170,' + a.toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,200,140,0)');
      out.fillStyle = g; out.fillRect(sx * K - r * 2.2, sy * K - r * 2.2, r * 4.4, r * 4.4);
    }
    const boost = 0.35 + G.litCount * 0.13 + (G.finale ? 0.3 : 0);
    for (const o of bokeh) {
      const sx = o.x - cx * 1.3, sy = o.y - cy * 1.15;
      const wx = ((sx % (WW * 1.3)) + WW * 1.3) % (WW * 1.3) - 40;
      if (wx < -o.r || wx > VW + o.r) continue;
      const a = 0.05 * boost * (0.7 + 0.3 * Math.sin(t * 0.9 + o.ph));
      const R = o.r * K, X = wx * K, Y = sy * K;
      const col = o.warm ? '255,160,80' : '150,120,255';
      const g = out.createRadialGradient(X, Y, R * 0.6, X, Y, R);
      g.addColorStop(0, 'rgba(' + col + ',' + a.toFixed(3) + ')'); g.addColorStop(0.85, 'rgba(' + col + ',' + (a * 1.4).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + col + ',0)');
      out.fillStyle = g; out.fillRect(X - R, Y - R, R * 2, R * 2);
    }
    out.globalCompositeOperation = 'source-over';
  }

  // bloom: square the image twice (keeps only bright parts), blur by downsampling, add back
  function bloom() {
    const w = bloomA.width, h = bloomA.height;
    baCtx.globalCompositeOperation = 'source-over'; baCtx.globalAlpha = 1;
    baCtx.drawImage(cvs, 0, 0, w, h);
    for (let i = 0; i < 2; i++) {
      btCtx.globalCompositeOperation = 'copy'; btCtx.drawImage(bloomA, 0, 0);
      baCtx.globalCompositeOperation = 'multiply'; baCtx.drawImage(bloomT, 0, 0);
    }
    baCtx.globalCompositeOperation = 'source-over';
    bbCtx.globalCompositeOperation = 'copy'; bbCtx.drawImage(bloomA, 0, 0, bloomB.width, bloomB.height);
    out.imageSmoothingEnabled = true; out.imageSmoothingQuality = 'high';
    out.globalCompositeOperation = 'lighter';
    out.globalAlpha = 0.45; out.drawImage(bloomA, 0, 0, cvs.width, cvs.height);
    out.globalAlpha = 0.7; out.drawImage(bloomB, 0, 0, cvs.width, cvs.height);
    out.globalAlpha = 1; out.globalCompositeOperation = 'source-over';
  }
  // tilt-shift depth of field: blur bands above and below the player's row
  function depthOfField(cy) {
    blACtx.globalCompositeOperation = 'copy'; blACtx.drawImage(cvs, 0, 0, blurA.width, blurA.height);
    blBCtx.globalCompositeOperation = 'copy'; blBCtx.drawImage(blurA, 0, 0, blurB.width, blurB.height);
    const H = cvs.height, W = cvs.width;
    const focus = clamp((G.player.y - 8 - cy) / VH, 0.42, 0.6) * H;
    const band = H * 0.3, ramp = H * 0.22, strips = 36;
    out.imageSmoothingEnabled = true;
    for (let i = 0; i < strips; i++) {
      const y0 = Math.floor(i * H / strips), y1 = Math.floor((i + 1) * H / strips), ym = (y0 + y1) / 2;
      const d = Math.max(0, Math.abs(ym - focus) - band);
      const a = clamp(d / ramp, 0, 1) * 0.85;
      if (a < 0.03) continue;
      out.globalAlpha = a;
      const sy0 = y0 / H * blurB.height, sh = (y1 - y0) / H * blurB.height;
      out.drawImage(blurB, 0, sy0, blurB.width, sh, 0, y0, W, y1 - y0);
    }
    out.globalAlpha = 1;
  }
  // colour grade (cool shadows, warm light) and vignette
  function grade() {
    const W = cvs.width, H = cvs.height;
    if (G.inMirror) {
      // inside the puddle: every warm light turns to cold water-blue
      out.globalCompositeOperation = 'hue'; out.fillStyle = 'rgba(90,190,255,0.8)'; out.fillRect(0, 0, W, H);
      out.globalCompositeOperation = 'multiply'; out.fillStyle = 'rgba(120,170,255,0.35)'; out.fillRect(0, 0, W, H);
    }
    out.globalCompositeOperation = 'soft-light';
    const g = out.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(70,100,200,0.55)'); g.addColorStop(0.55, 'rgba(120,90,160,0.25)'); g.addColorStop(1, 'rgba(255,150,80,0.3)');
    out.fillStyle = g; out.fillRect(0, 0, W, H);
    out.globalCompositeOperation = 'source-over';
    const v = out.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(2,2,10,0)'); v.addColorStop(1, 'rgba(2,2,10,0.62)');
    out.fillStyle = v; out.fillRect(0, 0, W, H);
  }

  // ---------- effect quality: drop bloom, then depth of field, if frames run slow ----------
  const FX = { level: 2, acc: 0, n: 0, wait: 2 };
  function watchPerf(frameMs, dt) {
    if (FX.level === 0 || document.hidden) return;
    FX.wait -= dt;
    if (FX.wait > 0) return; // ignore start-up frames
    FX.acc += frameMs; FX.n++;
    if (FX.n >= 90) {
      if (FX.acc / FX.n > 24) { FX.level--; FX.wait = 1.5; }
      FX.acc = 0; FX.n = 0;
    }
  }

  // ---------- the mirror world: buildings and characters reflected in the puddles ----------
  function buildMirror(cx, cy, b) {
    const m = miCtx;
    m.setTransform(1, 0, 0, 1, 0, 0); m.globalAlpha = 1; m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, VW, VH);
    // facades flip about their ground line (alley y=112, plaza y=64), lit by their own light
    const flipAbout = (x0, w, ground) => {
      m.save();
      m.beginPath(); m.rect(x0 - cx, ground - cy, w, 200); m.clip();
      m.setTransform(1, 0, 0, -1, 0, 2 * (ground - cy));
      m.drawImage(backC, 0, 0);
      m.globalCompositeOperation = 'source-atop'; m.drawImage(darkC, 0, 0);
      m.restore();
    };
    flipAbout(0, 752, 112);
    flipAbout(752, 272, 64);
    // characters and props, each flipped about its feet
    crCtx.setTransform(1, 0, 0, 1, 0, 0); crCtx.globalAlpha = 1; crCtx.globalCompositeOperation = 'source-over';
    crCtx.clearRect(0, 0, VW, VH);
    crCtx.save(); crCtx.translate(-cx, -cy); drawEntities(crCtx, b, true); crCtx.restore();
    crCtx.globalCompositeOperation = 'source-atop'; crCtx.drawImage(darkC, 0, 0);
    crCtx.globalCompositeOperation = 'source-over';
    m.drawImage(charRC, 0, 0);
    // back in the real alley after the secret: the dark alley's puddle shows the lit world inside
    if (G.p6.lit && !G.inMirror) {
      const X = 392 - cx, Y = 132 - cy, t = G.gt;
      m.globalCompositeOperation = 'lighter';
      const g = m.createRadialGradient(X, Y, 0, X, Y, 26);
      g.addColorStop(0, 'rgba(150,220,255,0.75)'); g.addColorStop(1, 'rgba(150,220,255,0)');
      m.fillStyle = g; m.fillRect(X - 26, Y - 26, 52, 52);
      MCANDLES.forEach((c2, i) => {
        m.fillStyle = Math.sin(t * 11 + i * 2) > 0 ? '#e8fbff' : '#9fd8ff';
        m.fillRect(c2[0] - cx, 112 + (112 - c2[1]) * 0.55 - cy, 1, 2);
      });
      m.globalCompositeOperation = 'source-over';
    }
    // cool water tint
    m.globalCompositeOperation = 'source-atop'; m.fillStyle = 'rgba(30,50,120,0.08)'; m.fillRect(0, 0, VW, VH);
    m.globalCompositeOperation = 'source-over';
    // ripples: shift each row sideways; low notes make the water tremble
    const r = rpCtx, t = G.gt, amp = 0.45 + G.wave * 1.6;
    r.setTransform(1, 0, 0, 1, 0, 0); r.globalCompositeOperation = 'source-over'; r.globalAlpha = 1;
    r.clearRect(0, 0, VW, VH);
    for (let y = 0; y < VH; y++) {
      const wy = y + cy;
      const off = Math.round(Math.sin(wy * 0.85 + t * 2.3) * amp + Math.sin(wy * 0.31 - t * 1.1) * amp * 0.5);
      r.drawImage(mirC, 0, y, VW, 1, off, y, VW, 1);
    }
    r.globalCompositeOperation = 'destination-in'; r.drawImage(layers.mirror, -cx, -cy);
    r.globalCompositeOperation = 'destination-out'; r.drawImage(entC, 0, 0);
    r.globalCompositeOperation = 'source-over';
  }

  // ---------- render ----------
  let lastRender = 0;
  function render() {
    const b = Math.max(0, M.beat());
    const cx = Math.round(G.cam.x), cy = Math.round(G.cam.y);
    const dt = clamp(G.gt - lastRender, 0, 0.05); lastRender = G.gt;
    // low-res pixel layers
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = '#04050c'; ctx.fillRect(0, 0, VW, VH);
    bkCtx.setTransform(1, 0, 0, 1, 0, 0); bkCtx.globalAlpha = 1; bkCtx.globalCompositeOperation = 'source-over';
    bkCtx.clearRect(0, 0, VW, VH);
    bkCtx.save(); bkCtx.translate(-cx, -cy);
    bkCtx.drawImage(layers.back, 0, 0);
    drawBackDynamic(bkCtx, b);
    bkCtx.restore();
    ctx.save(); ctx.translate(-cx, -cy); ctx.drawImage(layers.floor, 0, 0); ctx.restore();
    ctx.drawImage(backC, 0, 0);
    ectx.globalCompositeOperation = 'source-over'; ectx.globalAlpha = 1;
    ectx.setTransform(1, 0, 0, 1, 0, 0); ectx.clearRect(0, 0, VW, VH);
    ectx.save(); ectx.translate(-cx, -cy);
    drawEntities(ectx, b);
    ectx.drawImage(layers.front, 0, 0);
    ectx.restore();
    ctx.drawImage(entC, 0, 0);
    const L = collectLights();
    buildDarkness(L, cx, cy);
    buildMirror(cx, cy, b);
    drawReflections(cx, cy);
    drawGlows(L, cx, cy);
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.globalCompositeOperation = 'source-over'; mctx.globalAlpha = 1;
    mctx.clearRect(0, 0, VW, VH);
    mctx.save(); mctx.translate(-cx, -cy); drawEmissive(mctx, b); mctx.restore();
    drawOffscreenHint(mctx, cx, cy);

    // compose at display resolution
    const W = cvs.width, H = cvs.height;
    out.setTransform(1, 0, 0, 1, 0, 0); out.globalAlpha = 1; out.globalCompositeOperation = 'source-over';
    out.imageSmoothingEnabled = false; out.drawImage(sceneC, 0, 0, W, H);
    out.imageSmoothingEnabled = true; out.imageSmoothingQuality = 'high'; out.drawImage(darkC, 0, 0, W, H);
    out.imageSmoothingEnabled = false; out.globalAlpha = 0.9; out.drawImage(ripC, 0, 0, W, H); out.globalAlpha = 1;
    out.imageSmoothingEnabled = false; out.globalCompositeOperation = 'lighter'; out.drawImage(reflC, 0, 0, W, H);
    out.imageSmoothingEnabled = true; out.drawImage(glowC, 0, 0, W, H);
    out.globalCompositeOperation = 'source-over';
    out.imageSmoothingEnabled = false; out.drawImage(emisC, 0, 0, W, H);
    if (FX.level >= 2) bloom();
    if (FX.level >= 1) depthOfField(cy);
    drawAtmosphere(cx, cy, dt);
    grade();
    // warm flash on the bar head where a part joins the song
    if (G.pulse) {
      const k = (G.gt - G.pulse.t) / (G.pulse.big ? 0.9 : 0.45);
      if (k >= 1) G.pulse = null;
      else {
        out.globalCompositeOperation = 'lighter';
        out.fillStyle = 'rgba(255,190,120,' + ((G.pulse.big ? 0.24 : 0.13) * (1 - k) * (1 - k)).toFixed(3) + ')';
        out.fillRect(0, 0, W, H);
        out.globalCompositeOperation = 'source-over';
      }
    }
  }

  // ---------- HUD ----------
  const tracks = Array.from(document.querySelectorAll('.trk'));
  const trackGlow = [0, 0, 0, 0, 0, 0, 0, 0];
  function setTrack(i, state) { const el = tracks[i]; el.classList.remove('pending', 'on'); if (state) el.classList.add(state); }
  function bumpTrack(i, v) { if (i >= 0) trackGlow[i] = Math.max(trackGlow[i], v); }
  let capTimer = 0;
  function showCaption(place, who) {
    const el = $('caption');
    el.querySelector('.place').textContent = place;
    el.querySelector('.who').textContent = who;
    el.classList.add('show');
    clearTimeout(capTimer);
    capTimer = setTimeout(() => el.classList.remove('show'), 4200);
  }
  const promptEl = $('prompt'), actBtn = $('act-btn');
  function updateHud() {
    for (let i = 0; i < tracks.length; i++) { trackGlow[i] *= 0.86; tracks[i].style.setProperty('--g', trackGlow[i].toFixed(2)); }
    const pk = G.started ? nearPumpkin() : null;
    const touch0 = lastInput === 'touch';
    const special = G.started && !G.flip ? (canDive() ? (G.inMirror ? 'out' : 'in') : nearP6() ? 'p6' : null) : null;
    if (special) {
      const at = special === 'p6' ? { x: P6.x, y: P6.y - 16 } : { x: G.player.x, y: G.player.y - 22 };
      const txt = {
        in: [T('p.in.key'), T('p.in.touch'), T('act.look')],
        out: [T('p.out.key'), T('p.out.touch'), T('act.back')],
        p6: [T('p.light.key'), T('p.light.touch'), T('act.light')]
      }[special];
      const rect = cvs.getBoundingClientRect();
      promptEl.textContent = touch0 ? txt[1] : txt[0];
      promptEl.classList.remove('locked');
      promptEl.style.left = rect.left + (at.x - G.cam.x) * (rect.width / VW) + 'px';
      promptEl.style.top = rect.top + (at.y - G.cam.y) * (rect.height / VH) + 'px';
      promptEl.classList.add('show');
      actBtn.hidden = !touch0; actBtn.classList.remove('locked'); actBtn.textContent = txt[2];
    } else if (pk) {
      const locked = pk.big && G.litCount < 4;
      const touch = lastInput === 'touch';
      promptEl.textContent = locked ? T('p.locked', { n: 4 - G.litCount }) : T(touch ? 'p.light.touch' : 'p.light.key');
      promptEl.classList.toggle('locked', locked);
      const rect = cvs.getBoundingClientRect();
      promptEl.style.left = rect.left + (pk.x - G.cam.x) * (rect.width / VW) + 'px';
      promptEl.style.top = rect.top + (pk.y - pk.h - 8 - G.cam.y) * (rect.height / VH) + 'px';
      promptEl.classList.add('show');
      actBtn.hidden = !touch;
      actBtn.classList.toggle('locked', locked);
      actBtn.textContent = locked ? T('act.more', { n: 4 - G.litCount }) : T('act.light');
    } else if (G.finale && G.started && !G.sweep) {
      // after the finale: invite the player to dance on the beat
      const touch = lastInput === 'touch', p = G.player, rect = cvs.getBoundingClientRect();
      const fresh = G.gt - (G.comboT || -9) < 1.2;
      promptEl.textContent = fresh && G.combo > 0 ? T('p.combo', { n: G.combo }) : T(touch ? 'p.dance.touch' : 'p.dance.key');
      promptEl.classList.remove('locked');
      promptEl.style.left = rect.left + (p.x - G.cam.x) * (rect.width / VW) + 'px';
      promptEl.style.top = rect.top + (p.y - 22 - G.cam.y) * (rect.height / VH) + 'px';
      promptEl.classList.add('show');
      actBtn.hidden = !touch; actBtn.classList.remove('locked'); actBtn.textContent = T('act.dance');
    } else { promptEl.classList.remove('show'); actBtn.hidden = true; }
    // the part you are about to add can already be faintly heard: show it on its slot
    for (let i = 1; i < 6; i++) tracks[i].style.setProperty('--near', (i === G.nearI ? G.nearA : 0).toFixed(2));
  }
  function showEnd() { G.endShown = true; if (!document.body.classList.contains('demo')) $('end-card').hidden = false; }

  // volume
  const VOLS = [{ v: 0.9, k: 'vol.loud' }, { v: 0.35, k: 'vol.quiet' }, { v: 0, k: 'vol.off' }];
  let volIdx = 0;
  try { volIdx = clamp(parseInt(localStorage.getItem('arlp-vol') || '0', 10) || 0, 0, 2); } catch (e) { /* private mode */ }
  function applyVol() { M.setVolume(VOLS[volIdx].v); $('vol-btn').textContent = T(VOLS[volIdx].k); }
  function cycleVol() { volIdx = (volIdx + 1) % 3; try { localStorage.setItem('arlp-vol', String(volIdx)); } catch (e) { /* ignore */ } M.unlock(); applyVol(); }
  applyVol();

  // ---------- start / reset ----------
  function startGame() {
    if (G.started) return;
    M.unlock(); applyVol(); M.start();
    G.started = true;
    const ts = $('title-screen');
    ts.classList.add('hide'); setTimeout(() => { ts.hidden = true; }, 800);
    const p = G.player;
    setTimeout(() => spark({ x: p.x, y: p.y - 8 }, G.pumpkins[0]), 600);
  }
  function resetGame() {
    M.resetLayers();
    G = newState(); G.started = true;
    for (let i = 1; i < tracks.length; i++) setTrack(i, null);
    tracks[6].hidden = true; tracks[7].hidden = true;
    cvs.style.transform = '';
    $('lit-count').textContent = '0';
    $('end-card').hidden = true; $('end-card2').hidden = true;
    snapCamera();
    setTimeout(() => spark({ x: G.player.x, y: G.player.y - 8 }, G.pumpkins[0]), 400);
  }
  function snapCamera() {
    G.cam.x = clamp(G.player.x - VW / 2, 0, WW - VW); G.cam.y = clamp(G.player.y - 10 - VH / 2, 0, WH - VH);
  }

  // ---------- input ----------
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
  window.addEventListener('keydown', e => {
    if (e.target && e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
    lastInput = 'key';
    if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); }
    if (e.code === 'KeyM') { cycleVol(); return; }
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE' || e.code === 'KeyZ') {
      e.preventDefault();
      if (!G.started) { startGame(); return; }
      action();
    }
  });
  window.addEventListener('keyup', e => { if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]); });
  window.addEventListener('blur', () => keys.clear());

  let held = false;
  function toWorld(e) {
    const r = cvs.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * VW + G.cam.x, y: (e.clientY - r.top) / r.height * VH + G.cam.y };
  }
  cvs.addEventListener('pointerdown', e => {
    if (!G.started) { startGame(); return; }
    M.unlock();
    lastInput = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    const w = toWorld(e);
    const pk = G.pumpkins.find(p => !p.lit && Math.hypot(w.x - p.x, w.y - (p.y - p.h / 2)) < 14);
    if (pk) {
      const ip = iPoint(pk);
      G.targetPk = pk; G.target = { x: ip.x, y: ip.y + 6 };
      if (nearPumpkin() === pk) { tryLight(pk); G.targetPk = null; G.target = null; }
    } else { G.targetPk = null; G.target = w; held = true; }
    G.stuckT = 0;
    try { cvs.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  });
  cvs.addEventListener('pointermove', e => { if (held && G.started) { G.target = toWorld(e); G.stuckT = 0; } });
  const up = () => { held = false; };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);

  $('start-btn').addEventListener('click', e => { e.currentTarget.blur(); startGame(); });
  $('title-screen').addEventListener('pointerdown', e => { if (e.target.id !== 'start-btn') startGame(); });
  $('vol-btn').addEventListener('click', e => { cycleVol(); e.currentTarget.blur(); });
  $('lang-btn').addEventListener('click', e => { AR.I18N.set(AR.I18N.lang === 'ja' ? 'en' : 'ja'); applyVol(); e.currentTarget.blur(); });
  actBtn.addEventListener('click', e => { action(); e.currentTarget.blur(); });
  $('stay-btn').addEventListener('click', () => { $('end-card').hidden = true; });
  $('restart-btn').addEventListener('click', resetGame);
  $('stay2-btn').addEventListener('click', () => { $('end-card2').hidden = true; });
  $('restart2-btn').addEventListener('click', resetGame);
  document.addEventListener('visibilitychange', () => { if (document.hidden) M.suspend(); else M.resume(); });

  // ---------- debug / test hook: ?start=1&lit=0,1,2&x=..&y=.. ----------
  const qs = new URLSearchParams(location.search);
  if (qs.has('start')) {
    startGame();
    $('title-screen').hidden = true;
    if (qs.has('x')) { G.player.x = +qs.get('x'); G.player.y = +(qs.get('y') || 146); snapCamera(); }
    (qs.get('lit') || '').split(',').filter(Boolean).map(Number).forEach(i => tryLight(G.pumpkins[i]));
    if (qs.has('home')) startHomecoming();
    if (qs.has('t')) G.gt += +qs.get('t');
    if (qs.has('mirror')) { G.flip = { t0: G.gt, toMirror: true, swapped: true }; swapWorld(); G.flip = null; }
    if (qs.has('mirror') && qs.has('mx')) { G.player.x = +qs.get('mx'); G.player.y = +qs.get('my'); snapCamera(); }
    if (qs.has('p6')) { G.inMirror = true; lightP6(); G.p6.litT -= 2; }
  }

  // ---------- demo mode (?demo=1): the game plays itself for the submission video ----------
  // Press はじめる (so audio is allowed), start screen recording, and it runs about 2.5 minutes.
  let demo = null, demoPath = [];
  const demoCap = document.createElement('div'); demoCap.id = 'demo-cap';
  demoCap.innerHTML = '<div class="l1"></div><div class="l2"></div>';
  $('app').appendChild(demoCap);
  const kiroCard = document.createElement('div'); kiroCard.id = 'demo-kiro'; kiroCard.hidden = true;
  kiroCard.innerHTML = '<h2>Built with Kiro</h2><ul>' +
    '<li>One detailed brief &rarr; a full game: Kiro planned the architecture, wrote every file and iterated with us feature by feature.</li>' +
    '<li>Kiro checked its own work in a real browser: headless Chrome screenshots of any game state, plus an on-page error log.</li>' +
    '<li>An automated timing test proves every part joins exactly on a bar head and is never added twice.</li>' +
    '<li>Steering docs in <code>.kiro/steering</code> hold the rules every request follows: story order, lights never go out, the dark alley, no jump scares.</li>' +
    '</ul><p>Every pixel and every sound is generated in code. No asset files.</p>' +
    '<p class="url">papicococo.github.io/after-rain-lantern-party</p>';
  $('app').appendChild(kiroCard);
  let capTimer2 = 0;
  function showDemoCap(a, b) {
    demoCap.querySelector('.l1').textContent = a;
    demoCap.querySelector('.l2').textContent = b || '';
    demoCap.classList.add('show');
    clearTimeout(capTimer2);
    capTimer2 = setTimeout(() => demoCap.classList.remove('show'), 5200);
  }
  const step = {
    cap: (a, b) => ({ begin: () => showDemoCap(a, b), tick: () => true }),
    wait: s => ({ tick: () => demo.t >= s }),
    waitFor: (fn, max) => ({ tick: () => fn() || demo.t > max }),
    walk: pts => ({
      begin: () => { demoPath = pts.map(p => ({ x: p[0], y: p[1] })); G.target = null; },
      tick: () => { if (!G.target && demoPath.length) { G.target = demoPath.shift(); G.stuckT = 0; } return !G.target && !demoPath.length; }
    }),
    light: i => ({ begin: () => tryLight(G.pumpkins[i]), tick: () => true }),
    dive: () => ({ begin: () => dive(), tick: () => !G.flip && demo.t > 0.2 }),
    p6: () => ({ begin: () => lightP6(), tick: () => true }),
    dance: n => ({
      begin: () => { demo.n = 0; demo.lastB = null; },
      tick: () => {
        const b = M.beat(), nb = Math.round(b);
        if (Math.abs(b - nb) < 0.07 && nb !== demo.lastB) { demo.lastB = nb; dance(); demo.n++; }
        return demo.n >= n;
      }
    }),
    kiro: () => ({ begin: () => { kiroCard.hidden = false; demoCap.classList.remove('show'); }, tick: () => false })
  };
  const DEMO_SCRIPT = [
    step.cap('After the rain, the alley looks empty.', 'Only the drips are playing.'), step.wait(4),
    step.cap('Walk toward a pumpkin and you can already hear its part, muffled.'),
    step.walk([[80, 140], [128, 134]]), step.wait(1.2),
    step.light(0), step.cap('Light it: the residents appear at once.', 'Their part joins the song on the next bar.'),
    step.waitFor(() => M.isActive(1), 4), step.wait(3),
    step.walk([[268, 133]]), step.light(1), step.cap('A witch clinks glasses: the melody.'),
    step.waitFor(() => M.isActive(2), 4), step.wait(2.5),
    step.cap('Every puddle is a mirror.', 'Look closely: someone stands only in the water.'),
    step.walk([[300, 146], [536, 146], [536, 138]]), step.light(2), step.cap('Ghosts share candy and hum.'),
    step.waitFor(() => M.isActive(3), 4), step.wait(2.5),
    step.walk([[600, 150], [674, 154]]), step.light(3), step.cap('A pumpkin-head band adds the bass.'),
    step.waitFor(() => M.isActive(4), 4), step.wait(2.5),
    step.cap('Four lights, one song. The plaza is waiting.'),
    step.walk([[760, 150], [840, 176], [880, 170]]), step.wait(0.5),
    step.light(4), step.cap('Light the fifth...'),
    step.waitFor(() => M.section === 'chorus', 5),
    step.cap('...and the whole town joins the chorus.', 'Every window dances. Hidden neighbours step out and sing.'),
    step.wait(1), step.waitFor(() => !G.sweep, 14), step.wait(1.5),
    step.cap('Dance on the beat, and the lights answer.'), step.dance(8), step.wait(1),
    step.cap('One alley stayed dark all game.', 'The child from the puddles is waiting in front of it.'),
    step.walk([[760, 150], [600, 146], [398, 140], [396, 131]]), step.wait(1.5),
    step.dive(), step.cap('Inside the water, the dark alley is lit.', 'Rain falls upward.'),
    step.walk([[388, 112], [388, 80], [388, 57]]), step.wait(0.8),
    step.p6(), step.cap('A sixth light adds a music-box echo...'),
    step.waitFor(() => M.isActive(6), 4), step.wait(0.5),
    step.cap('...and the song turns from minor to major.'), step.wait(7),
    step.walk([[388, 112], [396, 131]]), step.wait(0.5), step.dive(),
    step.cap('Back outside, the alley is still dark,', 'but its puddle keeps the blue light.'), step.wait(6),
    step.kiro()
  ];
  function demoTick(dt) {
    if (!demo || !G.started) return;
    const st = DEMO_SCRIPT[demo.i];
    if (!st) return;
    if (!demo.began) { demo.began = true; demo.t = 0; if (st.begin) st.begin(); }
    demo.t += dt;
    if (st.tick()) { demo.i++; demo.began = false; }
  }
  if (new URLSearchParams(location.search).has('demo')) {
    demo = { i: 0, began: false, t: 0 };
    document.body.classList.add('demo');
    volIdx = 0;
  }

  // ---------- loop ----------
  let last = performance.now();
  function frame(ts) {
    const raw = Math.max(0, ts - last), dt = Math.min(0.05, raw / 1000); last = ts;
    watchPerf(raw, dt);
    requestAnimationFrame(frame);
    try {
      M.update();
      M.drain(M.vnow(), onMusic);
      update(dt);
      render();
    } catch (err) {
      const el = $('errlog');
      if (el.textContent.length < 2000) { el.hidden = false; el.textContent += (err && err.stack || err) + '\n'; }
    }
  }
  requestAnimationFrame(frame);
})();
