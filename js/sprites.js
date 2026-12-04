// Pixel sprites: characters are defined as palette strings, pumpkins are generated.
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});

  const PAL = {
    k: '#0b0a14', w: '#e8e2d0', g: '#a49c8c', n: '#2b2f55', N: '#454b84',
    s: '#f2cfa8', S: '#c99a78', e: '#120c18', o: '#e8842e', O: '#ffb04a',
    r: '#8a2a2a', y: '#ffe27a', p: '#4a2c6e', P: '#7a52b0', G: '#a6c98a',
    h: '#1a1530', c: '#dcecff', C: '#9cb4d8', b: '#5a3a26', B: '#8a5c34',
    m: '#ff6fa8', x: '#17141f', X: '#2e2944', z: '#6a6f8a', W: '#d8d2ea', l: '#3f7a3a'
  };

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  function make(rows) {
    const h = rows.length, w = Math.max.apply(null, rows.map(r => r.length));
    const c = canvas(w, h), x = c.getContext('2d');
    for (let j = 0; j < h; j++) {
      const r = rows[j];
      for (let i = 0; i < r.length; i++) {
        const col = PAL[r[i]];
        if (!col) continue;
        x.fillStyle = col; x.fillRect(i, j, 1, 1);
      }
    }
    return c;
  }
  function flip(c) {
    const f = canvas(c.width, c.height), x = f.getContext('2d');
    x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0);
    return f;
  }
  function pair(rows) { const a = make(rows); return { r: a, l: flip(a), w: a.width, h: a.height }; }

  // ---------- player (hooded kid with a lantern) ----------
  const PB_DOWN = [
    '....kkkk....', '...kNNNNk...', '..kNnnnnNk..', '.kNnssssnNk.', '.knsessesnk.', '.knssssssnk.',
    '..knsSSsnk..', '..kooooook..', '.knnoonnnnk.', '.knnnnnnnnk.', '.knNnnnnnnk.', 'knnnnnnnnnnk',
    'knNnnnnnnNnk', '.kkkkkkkkkk.'
  ];
  const PB_UP = [
    '....kkkk....', '...kNNNNk...', '..kNnnnnNk..', '.kNnnnnnnNk.', '.knnnnnnnnk.', '.knnnnnnnnk.',
    '..knnnnnnk..', '..kooooook..', '.knnnnoonnk.', '.knnnnoonnk.', '.knNnnnnnnk.', 'knnnnnnnnnnk',
    'knNnnnnnnNnk', '.kkkkkkkkkk.'
  ];
  const PB_SIDE = [
    '....kkkk....', '...kNNNNk...', '..kNnnnnNk..', '.kNnnnsssk..', '.knnnssesk..', '.knnnsssssk.',
    '..knnnSSk...', '..kooooook..', '.koonnnnnnk.', '.knnnnnnnnk.', '.knNnnnnnnk.', 'knnnnnnnnnnk',
    'knNnnnnnnNnk', '.kkkkkkkkkk.'
  ];
  const LF = [['..kbk..kbk..', '..kk....kk..'], ['..kbk..kbk..', '..kk........'], ['..kbk..kbk..', '........kk..']];
  const LS = [['...kbkkbk...', '...kk.kk....'], ['..kbk..kbk..', '..kk....kk..'], ['....kbbk....', '....kkkk....']];
  const player = {
    down: LF.map(l => pair(PB_DOWN.concat(l))),
    up: LF.map(l => pair(PB_UP.concat(l))),
    side: LS.map(l => pair(PB_SIDE.concat(l)))
  };

  // ---------- skeleton ----------
  const SK_HEAD = ['...kkkkk...', '..kwwwwwk..', '.kwwwwwwwk.', '.kwkkwkkwk.', '.kwkkwkkwk.', '.kwwwkwwwk.', '..kwgwgwk..', '...kkkkk...'];
  const SK_DOWN = ['....kwk....', '..kwwwwwk..', '.kwkgwgkwk.', '.kwkgwgkwk.', '.w.kwwwk.w.'];
  const SK_UP = ['w...kwk...w', 'kw.kwwwk.wk', '.kwkgwgkwk.', '...kgwgk...', '...kwwwk...'];
  const SK_LEGS = {
    both: ['...kwkwk...', '...kw.wk...', '..kww.wwk..'],
    l: ['...kwkwk...', '..kww.wk...', '......wwk..'],
    r: ['...kwkwk...', '...kw.wwk..', '..kww......']
  };
  const skeleton = {};
  ['both', 'l', 'r'].forEach(lg => {
    skeleton['down_' + lg] = pair(SK_HEAD.concat(SK_DOWN, SK_LEGS[lg]));
    skeleton['up_' + lg] = pair(SK_HEAD.concat(SK_UP, SK_LEGS[lg]));
  });

  // ---------- witch ----------
  const WITCH = [
    '........kk....', '.......kpk....', '......kppk....', '.....kpppk....', '.....kpPpk....', '....kppPppk...',
    '....kyyyyyk...', '..kkpppppppkk.', '.kppppppppppk.', '...khGGGGGGhk.', '...khGeGGeGhk.', '...khGGGGGGhk.',
    '...khGGrrGGhk.', '....khGGGGhk..', '...kpppppppk..', '..kpPpppppPpk.', '..kpPpppppPpk.', '..kGkpppppkpk.',
    '...kpppppppk..', '..kpppppppppk.', '.kpppppppppppk', '.kkkkkkkkkkkk.'
  ];
  const WITCH_B = WITCH.slice(0, 18).concat(['....kpppppppk.', '...kpppppppppk', '..kpppppppppppk', '..kkkkkkkkkkkk.']);
  const witch = [pair(WITCH), pair(WITCH_B)];

  // ---------- ghost ----------
  const GH = [
    '...kkkkk...', '..kccccck..', '.kccccccck.', 'kccccccccck', 'kccecccecck', 'kccecccecck',
    'kccccecccck', 'kccccccccck', 'kCcccccccCk', 'kCCcccccCCk', 'kCCCcCcCCCk', 'kCCkCCCkCCk', '.kk.kkk.kk.'
  ];
  const GH_O = GH.slice(0, 6).concat(['kccccecccck', 'kccccecccck'], GH.slice(8));
  const ghost = [pair(GH), pair(GH_O)];

  // ---------- band body (pumpkin heads are generated) ----------
  const SUIT = [
    '..kkwmwkk..', '.khhwmwhhk.', 'khhhhmhhhhk', 'khhhhhhhhhk', 'kwhhhhhhhwk', '.khhhhhhhk.',
    '.khhhkhhhk.', '.khhk.khhk.', '.khhk.khhk.', '.kkkk.kkkk.'
  ];
  const suit = pair(SUIT);
  const KID = ['.kkpppkk.', 'kpppppppk', 'kpPpppPpk', 'spppppppS', '.kppppk..', '.kpk.kpk.', '.kkk.kkk.'];
  const kid = pair(KID);

  // ---------- guests ----------
  const MUMMY = [
    '...kkkkk...', '..kwgwwgk..', '.kgwwgwwgk.', '.kwgywgywk.', '.kgwwgwwgk.', '..kwgwwgk..', '...kkkkk...',
    '..kgwwgwk..', '.kwwgwwgwwk', 'kwkgwwgwkwk', 'w.kwgwwgk.w', '..kgwwgwk..', '..kwwgwwk..', '..kgwkwgk..',
    '..kwk.kwk..', '..kgk.kgk..', '..kwk.kwk..', '..kkk.kkk..'
  ];
  const VAMP = [
    '...kkkkk...', '..khhhhhk..', '.khhhWhhhk.', '.khWWWWWhk.', '.kWrWWWrWk.', '.kWWWWWWWk.', '..kWwWwWk..',
    '..kkWWWkk..', '.krrhwhrrk.', 'krhhhwhhhrk', 'krhhhhhhhrk', 'krhhhhhhhrk', 'kWhhhhhhhWk', 'krhhhhhhhrk',
    '.khhhhhhhk.', '.khhk.khhk.', '.khhk.khhk.', '.kkkk.kkkk.'
  ];
  const mummy = pair(MUMMY), vampire = pair(VAMP);

  // ---------- the child who is only in the puddles ----------
  const WCHILD = [
    '....kkkk....', '...kcccck...', '..kcccccck..', '.kcchhhhcck.', '.kchyhhyhck.', '.kchhhhhhck.',
    '..kchhhhck..', '..kcccccck..', '.kccCccCcck.', '.kccCccCcck.', 'kcccCccCccck', 'kcccccccccck',
    '.kCCCCCCCCk.', '.kkkkkkkkkk.', '..kzk..kzk..', '..kk....kk..'
  ];
  const WCHILD_WAVE = WCHILD.slice(0, 7).concat(['c.kcccccck..', 'kckccCcCcck.', '.kccCccCcck.'], WCHILD.slice(10));
  // after the sixth light the hood falls back and the face shows (eyes closed, smiling)
  const WFACE = ['.kcchhhhcck.', '.kchsssshck.', '.kchesseshck', '.kchsrrshck.', '..kchsshck..'];
  const WCHILD_FACE = WCHILD.slice(0, 2).concat(['..kchhhhck..'], WFACE.slice(1, 2), ['.kchessehck.', '.kchsrrshck.', '..kchsshck..'], WCHILD.slice(7));
  const waterChild = [pair(WCHILD), pair(WCHILD_WAVE), pair(WCHILD_FACE)];

  // ---------- black cat (sleeping) ----------
  const CAT_A = ['.x..x.........', 'xXxxXx.xxxxx..', 'xxxxxxxXXXXXx.', 'xzxxzxxxxxxxxx', 'xxxxxxxxxxxxxx', '.xxxxxxxxxxxxx', '..xxxxxxxxxxx.'];
  const CAT_B = ['..............', '.x..x..xxxxx..', 'xXxxXxxXXXXXx.', 'xzxxzxxxxxxxxx', 'xxxxxxxxxxxxxx', '.xxxxxxxxxxxxx', '..xxxxxxxxxxx.'];
  const CAT_EAR = ['..............', 'x...x.........', 'xXxxXx.xxxxx..', 'xxxxxxxXXXXXx.', 'xzxxzxxxxxxxxx', 'xxxxxxxxxxxxxx', '.xxxxxxxxxxxxx'];
  const cat = [make(CAT_A), make(CAT_B), make(CAT_EAR)];

  // ---------- pumpkins ----------
  const pkCache = new Map();
  function pumpkinBody(w, h) {
    const key = w + 'x' + h;
    if (pkCache.has(key)) return pkCache.get(key);
    const top = 3, c = canvas(w, h + top), x = c.getContext('2d');
    for (let j = 0; j < h; j++) {
      const ny = (j + 0.5 - h / 2) / (h / 2);
      const hw = Math.round((w / 2) * Math.sqrt(Math.max(0, 1 - ny * ny * 0.8)));
      const x0 = Math.round(w / 2 - hw), x1 = Math.round(w / 2 + hw);
      for (let i = x0; i < x1; i++) {
        const rel = (i - x0) / Math.max(1, x1 - x0 - 1);
        let col = '#e07a2c';
        if (i === x0 || i === x1 - 1) col = '#5a2410';
        else if (rel < 0.2) col = '#a8481a';
        else if (rel > 0.82) col = '#b8561e';
        else if (Math.abs(i - (w / 2 - w * 0.2)) < 0.6 || Math.abs(i - (w / 2 + w * 0.2 - 1)) < 0.6) col = '#b45a1e';
        else if (j <= 1 && rel > 0.22 && rel < 0.5) col = '#ffa64a';
        if (j === h - 1) col = '#6a2a10';
        x.fillStyle = col; x.fillRect(i, j + top, 1, 1);
      }
    }
    const sx = Math.floor(w / 2) - 1;
    x.fillStyle = '#3f6a2a'; x.fillRect(sx, 0, 2, top + 1);
    x.fillStyle = '#2a4a1e'; x.fillRect(sx + 1, 1, 1, 2);
    const o = { c, top };
    pkCache.set(key, o);
    return o;
  }
  // face cut-outs relative to body top-left (excluding stem rows)
  function faceRects(w, h) {
    const cx = w / 2, ex = Math.max(2, Math.round(w * 0.2));
    const ey = Math.round(h * 0.25), my = Math.round(h * 0.55);
    const mw = 2 * Math.round(w * 0.28);
    const L = Math.round(cx - ex - 1), R = Math.round(cx + ex - 2), mx = Math.round(cx - mw / 2);
    return [
      [L + 1, ey, 1, 1], [L, ey + 1, 3, 1], [R + 1, ey, 1, 1], [R, ey + 1, 3, 1],
      [mx, my, mw, 1], [mx + 1, my + 1, mw / 2 - 2, 1], [mx + mw / 2 + 1, my + 1, mw / 2 - 2, 1]
    ];
  }
  // draw pumpkin body with its base centered at (cx, by)
  function drawPumpkin(ctx, cx, by, w, h) {
    const b = pumpkinBody(w, h);
    ctx.drawImage(b.c, Math.round(cx - w / 2), Math.round(by - h - b.top));
  }
  function drawFace(ctx, cx, by, w, h, color) {
    const x0 = Math.round(cx - w / 2), y0 = Math.round(by - h);
    ctx.fillStyle = color;
    for (const r of faceRects(w, h)) if (r[2] > 0) ctx.fillRect(x0 + r[0], y0 + r[1], r[2], r[3]);
  }

  AR.Sprites = { PAL, make, pair, player, skeleton, witch, ghost, suit, kid, mummy, vampire, waterChild, cat, drawPumpkin, drawFace };
})();
