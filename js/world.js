// Map data and pre-rendered static layers: floor, wet mask, back buildings, front walls/wires.
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});
  const W = 1024, H = 256;

  function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rng(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shade(hex, a) {
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const f = v => Math.max(0, Math.min(255, Math.round(a >= 0 ? v + (255 - v) * a : v * (1 + a))));
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }
  const R = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };

  // ---------- gameplay data ----------
  const walk = [
    { x: 8, y: 117, w: 600, h: 57 },   // alley
    { x: 379, y: 30, w: 18, h: 92 },   // dark side alley (stays dark)
    { x: 590, y: 119, w: 170, h: 55 }, // stairs + landing
    { x: 759, y: 70, w: 251, h: 158 }  // plaza
  ];
  const pumpkins = [
    { id: 0, x: 128, y: 123, w: 12, h: 9, lr: 84, place: '軒先', who: '骸骨たちが踊りだし、足踏みでビートを刻む', part: '足踏み' },
    { id: 1, x: 268, y: 121, w: 12, h: 9, lr: 84, place: '店の窓', who: '窓の向こうで魔女がグラスを鳴らす', part: 'グラス' },
    { id: 2, x: 536, y: 126, w: 12, h: 9, lr: 84, place: '路地のベンチ', who: '幽霊たちがキャンディを分けながらハミング', part: 'ハミング' },
    { id: 3, x: 674, y: 142, w: 12, h: 9, lr: 84, place: '階段の踊り場', who: 'カボチャ頭のバンドがベースを弾きはじめる', part: 'ベース' },
    { id: 4, x: 880, y: 141, w: 16, h: 12, lr: 132, big: true, ix: 880, iy: 158, place: '広場', who: '隠れていたパーティー。曲はサビへ', part: 'サビ' }
  ];
  const solids = [
    { x: 122, y: 119, w: 12, h: 5 }, { x: 262, y: 117, w: 12, h: 5 }, { x: 476, y: 110, w: 48, h: 17 },
    { x: 530, y: 122, w: 12, h: 5 }, { x: 668, y: 138, w: 12, h: 5 }, { x: 861, y: 134, w: 38, h: 23 },
    { x: 986, y: 212, w: 24, h: 16 }, { x: 779, y: 78, w: 16, h: 8 }, { x: 965, y: 84, w: 16, h: 8 }, { x: 793, y: 210, w: 16, h: 8 },
    { x: 764, y: 74, w: 4, h: 4 }, { x: 998, y: 74, w: 4, h: 4 }, { x: 764, y: 220, w: 4, h: 4 }, { x: 998, y: 220, w: 4, h: 4 }
  ];
  const crates = [
    { x: 787, y: 86, deco: true }, { x: 973, y: 92, deco: true }, { x: 801, y: 218, deco: true },
    { x: 998, y: 228, cat: true, w: 24, h: 14 }
  ];
  const poles = [{ x: 766, y: 77 }, { x: 1000, y: 77 }, { x: 766, y: 223 }, { x: 1000, y: 223 }];
  const candles = [{ x: 864, y: 140 }, { x: 896, y: 140 }, { x: 864, y: 158 }, { x: 896, y: 158 }];
  const puddles = [
    [140, 146, 24, 9], [60, 164, 16, 7], [262, 143, 28, 9], [326, 166, 14, 4], [436, 152, 18, 7], [546, 148, 22, 9],
    [388, 74, 7, 3], [389, 98, 5, 2], [672, 164, 18, 7], [812, 106, 18, 6], [882, 178, 32, 10], [950, 130, 22, 7],
    [952, 206, 16, 5], [230, 160, 10, 3], [612, 152, 10, 3], [470, 170, 12, 3], [392, 131, 14, 7]
  ];
  // where the figure that exists only in reflections stands (index into puddles)
  const mirrorSpots = { start: 1, 0: 0, 1: 2, 2: 5, 3: 8, finale: 16 };
  const sideAlley = { x0: 366, x1: 410, y0: 0, y1: 116, eye: { x: 388, y: 36 } };
  const windows = [];
  const drips = [];
  const bulbs = [];
  const BULB_COLS = ['#ffb347', '#ff6f3c', '#b48cff', '#8dffb0', '#ffe27a'];

  // ---------- drawing helpers ----------
  function cobbles(c, x0, y0, w, h, rnd, pal, sw, sh) {
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    R(c, x0, y0, w, h, pal.gap);
    for (let y = y0, row = 0; y < y0 + h; y += sh + 1, row++) {
      const off = (row * 3) % (sw + 1);
      for (let x = x0 - off; x < x0 + w; x += sw + 1) {
        const ww = sw - (rnd() < 0.25 ? 1 : 0);
        R(c, x + 1, y, ww - 2, 1, pal.c[(rnd() * pal.c.length) | 0]);
        c.fillRect(x, y + 1, ww, sh - 2); c.fillRect(x + 1, y + sh - 1, ww - 2, 1);
        if (rnd() < 0.7) R(c, x + 1 + ((rnd() * 2) | 0), y, 2, 1, pal.hi);
        R(c, x + 1, y + sh - 1, ww - 2, 1, pal.lo);
        if (rnd() < 0.07) R(c, x + 2, y + 1, 1, 1, pal.glint);
      }
    }
    c.restore();
  }
  function bricks(c, x0, y0, w, h, base, mortar, bw, bh, rnd, vary) {
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    R(c, x0, y0, w, h, mortar);
    for (let y = y0, row = 0; y < y0 + h; y += bh, row++) {
      const off = (row % 2) * (bw >> 1);
      for (let x = x0 - off; x < x0 + w; x += bw) {
        R(c, x, y, bw - 1, bh - 1, shade(base, (rnd() - 0.5) * vary));
        if (rnd() < 0.5) R(c, x, y, bw - 1, 1, shade(base, 0.06));
      }
    }
    c.restore();
  }
  function roof(c, x0, y0, w, h, base, rnd) {
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    R(c, x0, y0, w, h, shade(base, -0.45));
    for (let y = y0, row = 0; y < y0 + h; y += 4, row++) {
      const off = (row % 2) * 3;
      for (let x = x0 - off; x < x0 + w; x += 6) {
        R(c, x, y, 5, 3, shade(base, (rnd() - 0.5) * 0.16));
        R(c, x + 1, y + 3, 3, 1, shade(base, -0.25));
      }
    }
    R(c, x0, y0 + h - 1, w, 1, '#08070f');
    c.restore();
  }
  function planks(c, x0, y0, w, h, base, rnd) {
    R(c, x0, y0, w, h, base);
    for (let x = x0; x < x0 + w; x += 5) {
      R(c, x, y0, 1, h, shade(base, -0.25));
      for (let k = 0; k < 3; k++) if (rnd() < 0.5) R(c, x + 2, y0 + ((rnd() * h) | 0), 1, 1, shade(base, -0.2));
    }
  }
  function win(c, x, y, w, h, owner, opt) {
    opt = opt || {};
    R(c, x - 1, y - 1, w + 2, h + 2, opt.frame || '#4a3c4a');
    R(c, x, y, w, h, '#0b0e22');
    R(c, x + 1, y + 1, 2, 1, '#1e2548'); R(c, x + 1, y + 2, 1, 1, '#1e2548');
    R(c, x + (w >> 1), y, 1, h, opt.frame || '#4a3c4a');
    if (h > 12) R(c, x, y + (h >> 1), w, 1, opt.frame || '#4a3c4a');
    R(c, x - 2, y + h + 1, w + 4, 2, opt.sill || '#3a3040');
    if (opt.shutter) {
      R(c, x - 6, y - 1, 4, h + 2, '#24382e'); R(c, x + w + 2, y - 1, 4, h + 2, '#24382e');
      for (let j = 0; j < h; j += 2) { R(c, x - 6, y + j, 4, 1, '#1a281f'); R(c, x + w + 2, y + j, 4, 1, '#1a281f'); }
    }
    // every window is recorded; owner -1 windows stay dark until the homecoming after the secret ending
    if (!opt.skip) windows.push({ x, y, w, h, owner, base: opt.base || 112, order: windows.length });
  }
  function baseStrip(c, x, w, y) { R(c, x, y - 4, w, 4, '#15111f'); R(c, x, y - 4, w, 1, '#221c30'); }
  function puddle(f, wt, mr, cx, cy, rx, ry, rnd) {
    for (let j = -ry; j <= ry; j++) {
      const t = j / (ry + 0.5);
      const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t))) + ((rnd() * 2) | 0);
      if (hw <= 0) continue;
      const y = cy + j;
      const col = j < -ry * 0.3 ? '#18204a' : (j < ry * 0.4 ? '#121838' : '#0d1230');
      R(f, cx - hw, y, hw * 2, 1, col);
      wt.clearRect(cx - hw, y, hw * 2, 1); R(wt, cx - hw, y, hw * 2, 1, '#fff');
      const edge = Math.abs(j) >= ry - 1 ? 0.55 : 0.92;
      mr.clearRect(cx - hw, y, hw * 2, 1); R(mr, cx - hw, y, hw * 2, 1, 'rgba(255,255,255,' + edge + ')');
      if (j === -ry) for (let i = -hw + 1; i < hw - 1; i += 2) if (rnd() < 0.6) R(f, cx + i, y, 1, 1, '#3c4a7c');
    }
  }
  function ivy(c, x0, y0, w, h, rnd, n) {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((rnd() * w) | 0), y = y0 + ((rnd() * h) | 0), s = 1 + ((rnd() * 3) | 0);
      R(c, x, y, s + 1, s, rnd() < 0.5 ? '#1f3d2c' : '#2d5a3a');
      if (rnd() < 0.3) R(c, x, y + s, 1, 3, '#1a3326');
    }
  }

  // ---------- string lights ----------
  function strand(a, b, sag, spacing, startIdx) {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
    const n = Math.max(2, Math.round(len / spacing));
    const wire = [];
    for (let i = 0; i <= len; i++) {
      const t = i / len;
      wire.push([Math.round(a.x + dx * t), Math.round(a.y + dy * t + sag * Math.sin(Math.PI * t))]);
    }
    for (let i = startIdx; i < n; i++) {
      const t = i / n;
      const col = BULB_COLS[bulbs.length % BULB_COLS.length];
      const n2 = parseInt(col.slice(1), 16);
      bulbs.push({
        x: Math.round(a.x + dx * t), y: Math.round(a.y + dy * t + sag * Math.sin(Math.PI * t)) + 1,
        gy: Math.round(a.gy + (b.gy - a.gy) * t), col, rgb: ((n2 >> 16) & 255) + ',' + ((n2 >> 8) & 255) + ',' + (n2 & 255)
      });
    }
    return wire;
  }
  function buildStrands() {
    const wires = [];
    const hooks = [[10, 70, 114], [90, 70, 114], [170, 70, 114], [250, 70, 114], [330, 70, 114], [440, 70, 114],
      [520, 70, 114], [600, 66, 114], [680, 66, 114], [766, 47, 77]].map(h => ({ x: h[0], y: h[1], gy: h[2] }));
    for (let i = 0; i < hooks.length - 1; i++) {
      const sag = hooks[i + 1].x - hooks[i].x > 90 ? 11 : 7;
      wires.push(strand(hooks[i], hooks[i + 1], sag, 10, i === 0 ? 0 : 1));
    }
    const P = poles.map(p => ({ x: p.x, y: p.y - 30, gy: p.y }));
    const pairs = [[0, 1, 12], [2, 3, 12], [0, 2, 10], [1, 3, 10], [0, 3, 18], [1, 2, 18]];
    for (const q of pairs) wires.push(strand(P[q[0]], P[q[1]], q[2], 10, 1));
    const cx = 880, cy = 146;
    for (const b of bulbs) b.dist = Math.hypot(b.x - cx, b.gy - cy);
    return wires;
  }

  // ---------- build ----------
  function build() {
    windows.length = 0; drips.length = 0; bulbs.length = 0;
    const rnd = rng(7);
    const floor = mk(W, H), f = floor.getContext('2d');
    const wet = mk(W, H), wt = wet.getContext('2d');
    const back = mk(W, H), b = back.getContext('2d');
    const front = mk(W, H), fr = front.getContext('2d');

    const STONES = { c: ['#262c4c', '#2a3254', '#2f385d', '#242a46', '#323b63'], hi: '#46528a', lo: '#1a1f38', glint: '#7084c0', gap: '#11142a' };
    const STONES_D = { c: ['#191d33', '#1c2038', '#20253f', '#181b30'], hi: '#2c3458', lo: '#101326', glint: '#3c4670', gap: '#0a0c1a' };
    const FLAGS = { c: ['#2c2948', '#312d50', '#28263f', '#36325a'], hi: '#4c4878', lo: '#1b1930', glint: '#7a76b8', gap: '#12101f' };

    // floor
    R(f, 0, 0, W, H, '#05060d');
    cobbles(f, 0, 112, 752, 70, rnd, STONES, 6, 4);
    cobbles(f, 376, 8, 24, 104, rnd, STONES_D, 6, 4);
    cobbles(f, 752, 64, 262, 172, rnd, FLAGS, 11, 6);
    for (let a = 0; a < Math.PI * 2; a += 0.05) R(f, Math.round(880 + Math.cos(a) * 40), Math.round(150 + Math.sin(a) * 26), 2, 1, '#3e3a66');
    for (let a = 0; a < Math.PI * 2; a += 0.07) R(f, Math.round(880 + Math.cos(a) * 46), Math.round(150 + Math.sin(a) * 30), 1, 1, '#1b1930');
    const stairs = (x0, n) => {
      for (let i = 0; i < n; i++) {
        const x = x0 + i * 8, base = shade('#2c3152', i * 0.04);
        R(f, x, 112, 8, 70, base);
        for (let k = 0; k < 14; k++) R(f, x + 1 + ((rnd() * 6) | 0), 112 + ((rnd() * 68) | 0), 1, 1, shade(base, -0.2));
        R(f, x, 112, 1, 70, '#56618f'); R(f, x + 7, 112, 1, 70, '#14172c');
      }
    };
    stairs(592, 5); stairs(712, 5);

    // wet mask: stones are slick, puddles mirror
    R(wt, 0, 112, 752, 70, 'rgba(255,255,255,0.3)');
    wt.clearRect(592, 112, 40, 70); wt.clearRect(712, 112, 40, 70);
    R(wt, 592, 112, 40, 70, 'rgba(255,255,255,0.14)'); R(wt, 712, 112, 40, 70, 'rgba(255,255,255,0.14)');
    R(wt, 376, 8, 24, 104, 'rgba(255,255,255,0.25)');
    R(wt, 752, 64, 262, 172, 'rgba(255,255,255,0.28)');
    // mirror mask: puddles reflect clearly, wet stone only faintly
    const mirror = mk(W, H), mr = mirror.getContext('2d');
    R(mr, 0, 112, 752, 70, 'rgba(255,255,255,0.13)');
    mr.clearRect(592, 112, 40, 70); mr.clearRect(712, 112, 40, 70);
    R(mr, 592, 112, 40, 70, 'rgba(255,255,255,0.06)'); R(mr, 712, 112, 40, 70, 'rgba(255,255,255,0.06)');
    R(mr, 752, 64, 262, 172, 'rgba(255,255,255,0.12)');
    for (const p of puddles) puddle(f, wt, mr, p[0], p[1], p[2], p[3], rnd);

    // ---- back: buildings on the north side ----
    // A: start of the alley
    roof(b, 0, 0, 56, 20, '#241c36', rnd);
    bricks(b, 0, 20, 56, 92, '#2a2240', '#1b1529', 8, 4, rnd, 0.12);
    R(b, 21, 45, 14, 14, '#3a3040'); R(b, 22, 46, 12, 12, '#0b0e22'); R(b, 27, 46, 1, 12, '#3a3040');
    baseStrip(b, 0, 56, 112);
    bricks(b, 0, 112, 8, 70, '#1d1830', '#120f1e', 8, 4, rnd, 0.1);

    // House 1 with porch eaves
    roof(b, 56, 0, 152, 28, '#2c1f38', rnd);
    planks(b, 56, 28, 152, 84, '#3b2a3a', rnd);
    R(b, 56, 28, 152, 3, '#24182a');
    win(b, 78, 38, 16, 16, 0); win(b, 166, 38, 16, 16, -1); win(b, 150, 58, 24, 14, 0);
    R(b, 105, 76, 22, 36, '#1e1416'); planks(b, 107, 78, 18, 34, '#4a2e26', rnd); R(b, 121, 95, 2, 2, '#c9a04a');
    for (let y = 74; y < 86; y += 3) for (let x = 64 + ((y / 3) % 2) * 3; x < 206; x += 6) { R(b, x, y, 5, 3, shade('#4b3040', (rnd() - 0.5) * 0.2)); R(b, x, y + 2, 5, 1, '#33202c'); }
    R(b, 64, 86, 142, 2, '#2a1a24'); R(b, 64, 88, 142, 1, '#140c12');
    R(b, 66, 88, 3, 24, '#2a1c22'); R(b, 66, 88, 1, 24, '#4a3440'); R(b, 199, 88, 3, 24, '#2a1c22'); R(b, 199, 88, 1, 24, '#4a3440');
    baseStrip(b, 56, 152, 112);
    [70, 92, 116, 140, 164, 188, 203].forEach(x => drips.push({ x, y0: 89, y1: 113 + ((rnd() * 4) | 0) }));

    // Shop with the big window
    roof(b, 208, 0, 160, 18, '#22203a', rnd);
    bricks(b, 208, 18, 160, 94, '#2d2b48', '#1f1d35', 10, 5, rnd, 0.1);
    win(b, 224, 24, 14, 14, 1); win(b, 280, 24, 14, 14, -1); win(b, 334, 24, 14, 14, 1);
    for (let x = 230; x < 306; x++) R(b, x, 52, 1, 10, Math.floor((x - 230) / 6) % 2 ? '#2a1a3a' : '#56306a');
    for (let x = 230; x < 306; x += 2) R(b, x, 62, 1, 1, Math.floor((x - 230) / 6) % 2 ? '#2a1a3a' : '#56306a');
    R(b, 230, 52, 76, 1, '#7a4a90');
    R(b, 233, 61, 70, 41, '#5a4632'); R(b, 234, 62, 68, 1, '#7a6046');
    R(b, 236, 64, 64, 36, '#0b0e22');
    R(b, 231, 100, 74, 4, '#4a3a2c'); R(b, 231, 100, 74, 1, '#6a5440');
    R(b, 316, 74, 28, 38, '#1a1414'); planks(b, 318, 76, 24, 36, '#3a2a3e', rnd); R(b, 338, 95, 2, 2, '#c9a04a');
    win(b, 324, 80, 12, 10, 1, { frame: '#2a1e2a' });
    R(b, 344, 46, 16, 1, '#14121c'); R(b, 346, 47, 1, 3, '#14121c'); R(b, 357, 47, 1, 3, '#14121c');
    R(b, 344, 50, 16, 12, '#3a2c22'); R(b, 345, 51, 14, 10, '#5a4632');
    R(b, 351, 52, 2, 2, '#8a7a6a'); R(b, 350, 54, 4, 5, '#7a52b0'); R(b, 351, 55, 1, 1, '#a6c98a');
    baseStrip(b, 208, 160, 112);
    [236, 250, 264, 278, 292, 303].forEach(x => drips.push({ x, y0: 63, y1: 113 + ((rnd() * 4) | 0) }));

    // Dark side alley (between shop and building 3)
    roof(b, 366, 0, 44, 8, '#141020', rnd);
    bricks(b, 368, 8, 8, 104, '#1a1628', '#100d1a', 8, 4, rnd, 0.1);
    bricks(b, 400, 8, 8, 104, '#1c1729', '#100d1a', 8, 4, rnd, 0.1);
    bricks(b, 376, 6, 24, 12, '#201a30', '#120f1e', 8, 4, rnd, 0.1);
    R(b, 385, 9, 6, 5, '#06070f');
    R(b, 370, 8, 2, 104, '#14131d');
    drips.push({ x: 380, y0: 10, y1: 60 }, { x: 395, y0: 10, y1: 84 });

    // Building 3 (shutters, LOST CAT poster)
    roof(b, 408, 0, 184, 16, '#2a1c30', rnd);
    bricks(b, 408, 16, 184, 96, '#3a2234', '#271622', 8, 4, rnd, 0.14);
    R(b, 412, 16, 3, 96, '#22252e'); R(b, 412, 16, 1, 96, '#3a3e4c');
    win(b, 432, 26, 14, 18, -1, { shutter: true }); win(b, 476, 26, 14, 18, 2, { shutter: true });
    win(b, 520, 26, 14, 18, -1, { shutter: true }); win(b, 564, 26, 14, 18, 2, { shutter: true });
    win(b, 448, 62, 16, 20, -1, { shutter: true }); win(b, 492, 62, 16, 20, 2, { shutter: true }); win(b, 552, 62, 16, 20, -1, { shutter: true });
    R(b, 528, 88, 11, 14, '#cfc3a6'); R(b, 529, 89, 9, 2, '#8a2a2a'); R(b, 531, 94, 5, 3, '#17141f'); R(b, 531, 93, 1, 1, '#17141f'); R(b, 535, 93, 1, 1, '#17141f'); R(b, 536, 96, 2, 1, '#17141f'); R(b, 530, 99, 7, 1, '#6a6f8a');
    baseStrip(b, 408, 184, 112);
    [420, 470, 512, 560, 586].forEach(x => drips.push({ x, y0: 17, y1: 113 + ((rnd() * 4) | 0) }));

    // Retaining wall over the stairs, alcove for the band
    R(b, 592, 0, 160, 30, '#0d1216');
    for (let i = 0; i < 40; i++) R(b, 592 + ((rnd() * 156) | 0), (rnd() * 26) | 0, 4 + ((rnd() * 6) | 0), 3 + ((rnd() * 4) | 0), rnd() < 0.5 ? '#121b1e' : '#17241f');
    bricks(b, 592, 30, 160, 82, '#2a2d48', '#1c1e33', 12, 6, rnd, 0.12);
    ivy(b, 592, 30, 160, 40, rnd, 70);
    for (let j = 0; j < 38; j++) {
      const yy = 74 + j, inset = j < 10 ? Math.round(10 - Math.sqrt(100 - (10 - j) * (10 - j))) : 0;
      R(b, 646 + inset, yy, 56 - inset * 2, 1, j < 2 ? '#0c0c1a' : '#121226');
    }
    for (let y = 84; y < 112; y += 6) R(b, 650, y, 48, 1, '#0d0d1c');
    win(b, 612, 48, 12, 16, 3); win(b, 728, 48, 12, 16, 3);
    baseStrip(b, 592, 160, 112);
    bricks(b, 752, 30, 7, 82, '#1c1729', '#100d1a', 7, 6, rnd, 0.1);

    // Plaza facades
    roof(b, 752, 0, 108, 8, '#1e2a34', rnd);
    R(b, 752, 8, 108, 56, '#21303d');
    for (let i = 0; i < 120; i++) R(b, 752 + ((rnd() * 108) | 0), 8 + ((rnd() * 54) | 0), 2, 1, rnd() < 0.5 ? '#1b2833' : '#283a48');
    win(b, 766, 16, 14, 18, 4, { base: 64 }); win(b, 800, 16, 14, 18, 4, { base: 64 }); win(b, 834, 16, 14, 18, 4, { base: 64 });
    R(b, 760, 40, 92, 1, '#3a4a58'); for (let x = 762; x < 852; x += 4) R(b, x, 41, 1, 6, '#2e3c48'); R(b, 760, 47, 92, 1, '#3a4a58');
    roof(b, 860, 0, 164, 6, '#2c2240', rnd);
    bricks(b, 860, 6, 164, 58, '#30243f', '#20182c', 8, 4, rnd, 0.12);
    win(b, 876, 14, 14, 18, 4, { base: 64 }); win(b, 914, 14, 14, 18, 4, { base: 64 }); win(b, 990, 14, 14, 18, 4, { base: 64 });
    R(b, 944, 28, 32, 36, '#1e1412'); planks(b, 946, 38, 28, 26, '#3a2420', rnd); R(b, 959, 38, 2, 26, '#1e1412');
    win(b, 948, 30, 24, 6, 4, { base: 64, frame: '#2a1a18' });
    baseStrip(b, 752, 272, 64);
    [770, 806, 840, 880, 918, 994].forEach(x => drips.push({ x, y0: 9, y1: 65 + ((rnd() * 3) | 0) }));
    bricks(b, 1012, 64, 12, 172, '#1c1729', '#100d1a', 6, 4, rnd, 0.1);

    // ---- front: south walls, roofs below, railing, wires ----
    const southWall = (x0, w, y) => {
      bricks(fr, x0, y, w, 6, '#3a4066', '#262a46', 10, 3, rnd, 0.1);
      R(fr, x0, y, w, 1, '#56608e');
      bricks(fr, x0, y + 6, w, 6, '#232846', '#181b30', 10, 3, rnd, 0.1);
    };
    southWall(0, 744, 180);
    roof(fr, 0, 192, 744, 64, '#1e1a33', rnd);
    [[120, 194], [420, 198], [640, 196], [300, 222], [560, 230]].forEach(p => { R(fr, p[0], p[1], 8, 12, '#2a2236'); R(fr, p[0] - 1, p[1], 10, 2, '#3a3048'); });
    R(fr, 594, 169, 152, 1, '#2c2840'); R(fr, 594, 168, 152, 1, '#3c3658');
    for (let x = 596; x < 746; x += 12) R(fr, x, 169, 2, 11, '#191524');
    bricks(fr, 744, 180, 8, 64, '#232846', '#181b30', 8, 3, rnd, 0.1);
    southWall(744, 280, 232);
    roof(fr, 744, 244, 280, 12, '#1e1a33', rnd);

    const wires = buildStrands();
    fr.fillStyle = '#0c0a16';
    for (const wv of wires) for (const p of wv) fr.fillRect(p[0], p[1], 1, 1);
    for (const bl of bulbs) { R(fr, bl.x, bl.y, 1, 2, '#3a3450'); }

    return { floor, wet, back, front, mirror };
  }

  AR.World = { W, H, walk, solids, pumpkins, crates, poles, candles, puddles, mirrorSpots, windows, drips, bulbs, sideAlley, build, shopWindow: { x: 236, y: 64, w: 64, h: 36 } };
})();
