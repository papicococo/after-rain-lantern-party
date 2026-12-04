// One continuous song. Layers join on the next bar head; the song never restarts.
// Layers: 0 rain drips, 1 beat (skeletons), 2 glass melody (witch), 3 hum (ghosts), 4 bass (band), 5 chorus (plaza),
//         6 "water voice" (hidden: music-box echo of the melody; the song then resolves to A major)
(function () {
  'use strict';
  const AR = (window.AR = window.AR || {});

  const BPM = 88, SPB = 60 / BPM, STEP = SPB / 4, BAR = SPB * 4, LOOK = 0.12;
  const VERSE = ['Am', 'F', 'Dm', 'E'];
  const CHORUS = ['F', 'G', 'Am', 'Am', 'F', 'G', 'E', 'E'];
  const CH = {
    Am: { r: 45, h: [57, 60, 64], arp: [69, 72, 76] },
    F: { r: 41, h: [57, 60, 65], arp: [65, 69, 72] },
    Dm: { r: 38, h: [57, 62, 65], arp: [62, 65, 69] },
    E: { r: 40, h: [56, 59, 64], arp: [64, 68, 71] },
    G: { r: 43, h: [55, 59, 62], arp: [67, 71, 74] },
    A: { r: 45, h: [57, 61, 64], arp: [69, 73, 76] }
  };
  // verse melody (played an octave up on glasses)
  const VMEL = [
    [[0, 69], [3, 72], [6, 76], [10, 74], [12, 72]],
    [[0, 69], [3, 72], [6, 77], [10, 76], [12, 72]],
    [[0, 74], [3, 77], [6, 76], [10, 74], [12, 69]],
    [[0, 68], [3, 71], [6, 76], [8, 74], [10, 71], [14, 68]]
  ];
  // chorus melody (absolute pitch)
  const CMEL = [
    [[0, 81], [4, 84], [6, 81], [8, 79], [12, 77]],
    [[0, 79], [4, 83], [6, 86], [8, 84], [12, 83]],
    [[0, 84], [4, 88], [6, 86], [8, 84], [10, 83], [12, 81]],
    [[0, 81], [8, 76], [12, 79]],
    [[0, 81], [4, 84], [6, 81], [8, 79], [12, 77]],
    [[0, 79], [4, 83], [6, 86], [8, 88], [12, 86]],
    [[0, 83], [4, 80], [6, 83], [8, 88], [12, 86]],
    [[0, 83], [6, 80], [8, 76], [12, 80]]
  ];
  const VBASS = [[0, 'R', 5], [6, 'R', 2], [8, '5', 3], [11, '8', 2], [14, 'A', 2]];
  const CBASS = [[0, 'R', 3], [3, 'R', 1], [4, '8', 2], [6, 'R', 2], [8, '5', 2], [10, '5', 1], [11, '8', 2], [14, 'A', 2]];
  const DRIPS = [81, 84, 86, 88, 91, 93, 96];

  let ctx = null, mode = 'perf';
  let master, muffle, buses = [], lps = [], noiseBuf = null, bedGain = null, rev;
  let previewI = -1, previewAmt = 0;
  let running = false, startT = 0, step = 0, nextT = 0;
  const active = [true, false, false, false, false, false, false, false];
  const pending = new Set();
  let section = 'verse', chorusBar = 0, chorusStartT = null, chimeN = 0, resolved = false;
  let vol = 0.9, muffleAmt = 0;
  const events = [];

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const perfNow = () => performance.now() / 1000;
  function now() { return mode === 'audio' ? ctx.currentTime : perfNow(); }
  function latency() { return mode === 'audio' ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0; }
  function vnow() { return now() - latency(); }
  function beat(t) { if (!running) return perfNow() / SPB; return ((t === undefined ? vnow() : t) - startT) / SPB; }
  const snd = () => mode === 'audio';

  // ---------- graph ----------
  function buildGraph() {
    master = ctx.createGain(); master.gain.value = vol;
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.4;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    master.connect(muffle); muffle.connect(comp); comp.connect(ctx.destination);

    const sr = ctx.sampleRate;
    noiseBuf = ctx.createBuffer(1, sr * 2, sr);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // procedural reverb (wet alley)
    rev = ctx.createConvolver();
    const len = Math.floor(sr * 2.6), ir = ctx.createBuffer(2, len, sr);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
    }
    rev.buffer = ir;
    const revOut = ctx.createGain(); revOut.gain.value = 0.55;
    rev.connect(revOut); revOut.connect(master);

    const sends = [0.6, 0.08, 0.4, 0.45, 0.05, 0.3, 0.7, 0.5];
    // each part: bus → lowpass (closed while it is only a muffled preview) → master
    lps = [];
    buses = sends.map((s, i) => {
      const g = ctx.createGain(); g.gain.value = active[i] ? 1 : 0;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = active[i] ? 20000 : 600; lp.Q.value = 0.7;
      g.connect(lp); lp.connect(master);
      const sg = ctx.createGain(); sg.gain.value = s; lp.connect(sg); sg.connect(rev);
      lps.push(lp);
      return g;
    });
  }
  function startBed() {
    if (bedGain || !snd()) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.35;
    bedGain = ctx.createGain(); bedGain.gain.value = 0.02;
    src.connect(bp); bp.connect(bedGain); bedGain.connect(buses[0]);
    src.start();
  }

  function unlock() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { ctx = new AC(); buildGraph(); }
      } catch (e) { ctx = null; }
    }
    if (ctx && ctx.state !== 'running') {
      try { const p = ctx.resume(); if (p && p.then) p.then(checkMode, () => {}); } catch (e) { /* ignore */ }
    }
    checkMode();
  }
  function checkMode() {
    if (ctx && ctx.state === 'running' && mode !== 'audio') {
      const d = ctx.currentTime - perfNow();
      if (running) { startT += d; nextT += d; events.forEach(e => { e.t += d; }); if (chorusStartT !== null) chorusStartT += d; }
      mode = 'audio';
      startBed();
    }
  }

  // ---------- voices ----------
  function osc(type, f, t) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); return o; }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function panner(p) {
    if (ctx.createStereoPanner) { const n = ctx.createStereoPanner(); n.pan.value = p; return n; }
    return gain(1);
  }
  function filt(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q !== undefined) b.Q.value = q; return b; }
  function noise(t, dur) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); return s;
  }
  function perc(g, t, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
  }

  function kick(t, v) {
    const o = osc('sine', 130, t), g = gain(0);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.13);
    perc(g, t, 0.85 * v, 0.38);
    o.connect(g); g.connect(buses[1]); o.start(t); o.stop(t + 0.42);
    const n = noise(t, 0.08), lp = filt('lowpass', 500), ng = gain(0);
    perc(ng, t, 0.25 * v, 0.07);
    n.connect(lp); lp.connect(ng); ng.connect(buses[1]);
  }
  function stomp(t, v) {
    const n = noise(t, 0.2), bp = filt('bandpass', 1700, 0.7), g = gain(0);
    perc(g, t, 0.32 * v, 0.17);
    n.connect(bp); bp.connect(g); g.connect(buses[1]);
    const o = osc('triangle', 200, t), og = gain(0);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    perc(og, t, 0.22 * v, 0.1); o.connect(og); og.connect(buses[1]); o.start(t); o.stop(t + 0.12);
    const wb = osc('sine', 760, t), wg = gain(0); // bone clack
    perc(wg, t, 0.1 * v, 0.05); wb.connect(wg); wg.connect(buses[1]); wb.start(t); wb.stop(t + 0.07);
  }
  function tick(t, v) {
    const o = osc('square', 3200, t), bp = filt('bandpass', 3000, 4), g = gain(0);
    perc(g, t, 0.05 * v, 0.03); o.connect(bp); bp.connect(g); g.connect(buses[1]); o.start(t); o.stop(t + 0.05);
    const n = noise(t, 0.04), hp = filt('highpass', 8000), ng = gain(0);
    perc(ng, t, 0.05 * v, 0.025); n.connect(hp); hp.connect(ng); ng.connect(buses[1]);
  }
  function glass(t, m, v, p) {
    const f = mtof(m), out = panner(p); out.connect(buses[2]);
    [[1, 1, 1.6], [2.76, 0.28, 0.55], [5.4, 0.12, 0.25], [8.93, 0.05, 0.12]].forEach(q => {
      const o = osc('sine', f * q[0], t), g = gain(0);
      perc(g, t, q[1] * v * 0.2, q[2]);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + q[2] + 0.05);
    });
  }
  function hum(t, m, dur, v, p) {
    const f = mtof(m), out = panner(p); out.connect(buses[3]);
    const env = gain(0);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(v, t + 0.3);
    env.gain.setValueAtTime(v, t + Math.max(0.31, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6);
    const lp = filt('lowpass', 750, 1);
    const o1 = osc('triangle', f, t), o2 = osc('sawtooth', f * 1.004, t), g2 = gain(0.18);
    const lfo = osc('sine', 4.8 + Math.random() * 0.8, t), lg = gain(9);
    lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    [o1, o2].forEach(o => { o.detune.setValueAtTime(-60, t); o.detune.linearRampToValueAtTime(0, t + 0.25); });
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(env); env.connect(out);
    const end = t + dur + 0.7;
    [o1, o2, lfo].forEach(o => { o.start(t); o.stop(end); });
  }
  function bass(t, m, dur, v) {
    const f = mtof(m), g = gain(0), lp = filt('lowpass', 1400, 2);
    lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.12);
    const o = osc('triangle', f, t), s = osc('sine', f, t), sw = osc('sawtooth', f, t), sg = gain(0.6), swg = gain(0.22);
    o.connect(lp); sw.connect(swg); swg.connect(lp); lp.connect(g); s.connect(sg); sg.connect(g); g.connect(buses[4]);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(v * 0.5, t + 0.13);
    g.gain.setValueAtTime(v * 0.5, t + Math.max(0.14, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.09);
    [o, s, sw].forEach(x => { x.start(t); x.stop(t + dur + 0.12); });
  }
  function chime(t, m, v, p) {
    const f = mtof(m), out = panner(p); out.connect(buses[5]);
    const o = osc('triangle', f, t), o2 = osc('sine', f * 2, t), g = gain(0), g2 = gain(0);
    perc(g, t, v, 0.7); perc(g2, t, v * 0.3, 0.35);
    o.connect(g); o2.connect(g2); g.connect(out); g2.connect(out);
    o.start(t); o2.start(t); o.stop(t + 0.75); o2.stop(t + 0.4);
  }
  function pad(t, m, dur, v) {
    const f = mtof(m), lp = filt('lowpass', 1300, 0.6), g = gain(0), trem = gain(1);
    const o1 = osc('sawtooth', f * 0.997, t), o2 = osc('sawtooth', f * 1.003, t);
    const lfo = osc('sine', 5.5, t), lg = gain(0.25);
    lfo.connect(lg); lg.connect(trem.gain);
    o1.connect(lp); o2.connect(lp); lp.connect(trem); trem.connect(g); g.connect(buses[5]);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.08);
    g.gain.setValueAtTime(v, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    [o1, o2, lfo].forEach(o => { o.start(t); o.stop(t + dur + 0.35); });
  }
  function clap(t, v) {
    const n = noise(t, 0.2), bp = filt('bandpass', 1300, 0.9), g = gain(0);
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 3; i++) {
      g.gain.setValueAtTime(0.4 * v, t + i * 0.012);
      g.gain.exponentialRampToValueAtTime(0.05 * v, t + i * 0.012 + 0.01);
    }
    g.gain.setValueAtTime(0.35 * v, t + 0.036);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    n.connect(bp); bp.connect(g); g.connect(buses[5]);
  }
  function crash(t, v) {
    const n = noise(t, 2.3), hp = filt('highpass', 4500), g = gain(0);
    perc(g, t, 0.16 * v, 2.2); n.connect(hp); hp.connect(g); g.connect(buses[5]);
  }
  function drip(t, m, v) {
    const f = mtof(m), o = osc('sine', f * 0.75, t), g = gain(0), p = panner(Math.random() * 1.4 - 0.7);
    o.frequency.exponentialRampToValueAtTime(f * 1.3, t + 0.05);
    perc(g, t, v, 0.2); o.connect(g); g.connect(p); p.connect(buses[0]); o.start(t); o.stop(t + 0.25);
  }

  // ---------- sequencer ----------
  // pv: the note belongs to a part that is only being previewed (not lit yet)
  function ev(t, kind, layer, data) { events.push({ t, kind, layer, data, pv: layer > 0 && !active[layer] }); }
  // a lit part keeps playing muffled until its bar head, then the filter opens
  const plays = i => active[i] || pending.has(i) || (previewI === i && previewAmt > 0.02);

  function schedule(s, t) {
    const bar = Math.floor(s / 16), st = s % 16;
    if (st === 0) {
      if (pending.size) {
        for (const i of pending) {
          if (i === 6) resolved = true;
          if (i === 5) { section = 'chorus'; chorusBar = bar; chorusStartT = t; if (snd()) { crash(t, 1); if (bedGain) bedGain.gain.setTargetAtTime(0.012, t, 1.5); } }
          active[i] = true;
          if (previewI === i) { previewI = -1; previewAmt = 0; }
          if (snd()) {
            buses[i].gain.cancelScheduledValues(t); buses[i].gain.setValueAtTime(0.0001, t); buses[i].gain.exponentialRampToValueAtTime(1, t + 0.06);
            lps[i].frequency.cancelScheduledValues(t); lps[i].frequency.setValueAtTime(20000, t);
          }
          ev(t, 'layerOn', i, bar);
        }
        pending.clear();
      }
      ev(t, 'bar', -1, bar);
    }
    const chorus = section === 'chorus';
    const cb = bar - chorusBar;
    // once the water voice joins, the minor chords of the chorus turn major: the song resolves
    const res = n => (resolved && chorus && n === 'Am' ? 'A' : n);
    const name = res(chorus ? CHORUS[cb % 8] : VERSE[bar % 4]);
    const nextName = res(chorus ? CHORUS[(cb + 1) % 8] : VERSE[(bar + 1) % 4]);
    const ch = CH[name];
    const fix = m => (name === 'A' && m % 12 === 0 ? m + 1 : m); // C → C# over A major
    const tt = t + (st % 2 === 1 ? STEP * 0.12 : 0);
    const S = snd();

    // 0: rain drips — always, quieter in the chorus but never gone
    if (Math.random() < (chorus ? 0.1 : 0.2)) {
      const off = Math.random() * STEP;
      if (S) drip(t + off, DRIPS[(Math.random() * DRIPS.length) | 0], (chorus ? 0.025 : 0.04) + Math.random() * 0.04);
      ev(t + off, 'drip', 0);
    }
    // 1: skeleton stomps
    if (plays(1)) {
      const kicks = chorus ? [0, 8, 10] : (bar % 2 ? [0, 7, 10] : [0, 10]);
      if (kicks.indexOf(st) >= 0) { if (S) kick(tt, st === 0 ? 1 : 0.8); ev(tt, 'kick', 1, st); }
      if (st === 4 || st === 12) { if (S) stomp(tt, 1); ev(tt, 'snare', 1, st); }
      if (chorus || st % 2 === 0) { if (S) tick(tt, st % 4 === 2 ? 1 : 0.55); }
    }
    // 2: witch glasses
    if (plays(2)) {
      const mel = chorus ? CMEL[cb % 8] : VMEL[bar % 4];
      for (const n of mel) if (n[0] === st) {
        const m = chorus ? fix(n[1]) : n[1] + 12;
        if (S) glass(tt, m, 1, 0.15); ev(tt, 'glass', 2, m);
      }
    }
    // 3: ghost humming
    if (plays(3)) {
      if (st === 0) {
        const voices = chorus ? [1, 2] : [0, 1, 2];
        for (const v of voices) { if (S) hum(t, ch.h[v], BAR * 0.92, 0.11, [-0.4, 0, 0.4][v]); ev(t, 'hum', 3, v); }
      }
      if (chorus) {
        const mel = CMEL[cb % 8];
        for (let i = 0; i < mel.length; i++) if (mel[i][0] === st) {
          const nx = i + 1 < mel.length ? mel[i + 1][0] : 16;
          if (S) hum(tt, fix(mel[i][1]) - 12, (nx - st) * STEP * 0.9, 0.09, -0.3);
          ev(tt, 'hum', 3, 0);
        }
      }
    }
    // 4: pumpkin band bass
    if (plays(4)) {
      const pat = chorus ? CBASS : VBASS;
      for (const p of pat) if (p[0] === st) {
        const nr = CH[nextName].r;
        let m = ch.r;
        if (p[1] === '5') m = ch.r + 7;
        else if (p[1] === '8') m = ch.r + 12;
        else if (p[1] === 'A') m = nr === ch.r ? ch.r + 7 : (nr > ch.r ? nr - 1 : nr + 1);
        if (S) bass(tt, m, p[2] * STEP * 0.9, 0.5); ev(tt, 'bass', 4, m);
      }
    }
    // 5: chorus — string-light chimes, accordion, claps
    if (plays(5)) {
      if (st % 2 === 0) {
        const m = ch.arp[(st / 2) % 3] + 12;
        if (S) chime(tt, m, 0.055, Math.sin(chimeN * 0.7) * 0.6);
        ev(tt, 'chime', 5, chimeN++);
      }
      if (st === 0) { for (const n of ch.h) if (S) pad(t, n, BAR * 0.96, 0.028); ev(t, 'pad', 5); }
      if (st === 4 || st === 12) { if (S) clap(tt, 0.7); ev(tt, 'clap', 5); }
      if (chorus && st === 0 && cb > 0 && cb % 8 === 0 && S) crash(t, 0.5);
    }
    // 6: water voice — a music box echoing the melody 3 steps late, like a reflection,
    //    plus a reversed swell sucking into every bar head
    if (plays(6) && chorus) {
      const mel = CMEL[cb % 8];
      for (const n of mel) if ((n[0] + 3) % 16 === st) {
        const m = fix(n[1]) + 12;
        if (S) musicBox(tt, m, 0.075, -0.45); ev(tt, 'mbox', 6, m);
      }
      if (st === 10 && S) swell(t, STEP * 6);
    }
    // 7: everyone sings — the whole street joins the chorus melody (unison + octave below + a third)
    if (plays(7) && chorus) {
      const mel = CMEL[cb % 8];
      for (let i = 0; i < mel.length; i++) if (mel[i][0] === st) {
        const nx = i + 1 < mel.length ? mel[i + 1][0] : 16, dur = (nx - st) * STEP * 0.92, m = fix(mel[i][1]) - 12;
        if (S) { choir(tt, m, dur, 0.07, -0.5); choir(tt, m, dur, 0.07, 0.5); choir(tt, m - 12, dur, 0.06, 0); }
        ev(tt, 'choir', 7, m);
      }
      if (st === 0 && S) choir(t, ch.h[0] - 12 + 12, BAR * 0.9, 0.04, 0.2);
    }
  }
  // an open "ah" voice: brighter than the ghosts' "oo"
  function choir(t, m, dur, v, p) {
    const f = mtof(m), out = panner(p); out.connect(buses[7]);
    const env = gain(0);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(v, t + 0.07);
    env.gain.setValueAtTime(v, t + Math.max(0.08, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
    const lp = filt('lowpass', 1700, 1.6), pk = filt('peaking', 950, 1.2); pk.gain.value = 6;
    const o1 = osc('sawtooth', f * (1 + (Math.random() - 0.5) * 0.006), t), o2 = osc('triangle', f, t), g2 = gain(0.6);
    const lfo = osc('sine', 5.2 + Math.random(), t), lg = gain(7);
    lfo.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(pk); pk.connect(env); env.connect(out);
    const end = t + dur + 0.4;
    [o1, o2, lfo].forEach(o => { o.start(t); o.stop(end); });
  }
  function musicBox(t, m, v, p) {
    const f = mtof(m), out = panner(p); out.connect(buses[6]);
    const o = osc('triangle', f, t), o2 = osc('sine', f * 4.02, t), g = gain(0), g2 = gain(0);
    perc(g, t, v, 1.5); perc(g2, t, v * 0.25, 0.3);
    o.connect(g); o2.connect(g2); g.connect(out); g2.connect(out);
    o.start(t); o2.start(t); o.stop(t + 1.55); o2.stop(t + 0.35);
  }
  function swell(t, dur) {
    const n = noise(t, dur + 0.05), bp = filt('bandpass', 2600, 0.6), g = gain(0);
    bp.frequency.setValueAtTime(900, t); bp.frequency.exponentialRampToValueAtTime(5200, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + dur);
    g.gain.setValueAtTime(0.0001, t + dur + 0.01);
    n.connect(bp); bp.connect(g); g.connect(buses[6]);
  }
  // a splash when diving into (or out of) the puddle
  function splash() {
    if (!snd()) return;
    const t = ctx.currentTime + 0.01;
    const n = noise(t, 0.7), lp = filt('lowpass', 4000, 0.7), g = gain(0);
    lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.6);
    perc(g, t, 0.25, 0.65); n.connect(lp); lp.connect(g); g.connect(buses[0]);
    [88, 93, 100].forEach((m, i) => drip(t + 0.08 + i * 0.09, m, 0.09));
  }

  function update() {
    if (!running) return;
    const t = now();
    if (nextT < t - 0.25) { const skip = Math.ceil((t - nextT) / STEP); step += skip; nextT = startT + step * STEP; }
    while (nextT < t + LOOK) { schedule(step, nextT); step++; nextT = startT + step * STEP; }
  }
  function drain(t, fn) {
    if (!events.length) return;
    let keep = 0;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.t <= t) fn(e); else events[keep++] = e;
    }
    events.length = keep;
  }
  function start() { if (running) return; running = true; startT = now() + 0.15; step = 0; nextT = startT; }
  function requestLayer(i) {
    if (active[i]) return;
    pending.add(i);
    // the part is now "behind the door": audible but muffled until the next bar head
    if (snd()) { buses[i].gain.setTargetAtTime(0.3, ctx.currentTime, 0.08); lps[i].frequency.setTargetAtTime(900, ctx.currentTime, 0.08); }
  }
  // player joins the dance: a bright chime when on the beat, a soft tap otherwise
  function hit(onBeat) {
    if (!snd()) return;
    const t = ctx.currentTime + 0.005;
    if (onBeat) { chime(t, 88, 0.09, 0); chime(t + 0.06, 93, 0.07, 0.2); }
    else tick(t, 0.6);
  }
  function resetLayers() {
    previewI = -1; previewAmt = 0; resolved = false;
    for (let i = 1; i < 8; i++) {
      active[i] = false;
      if (snd()) {
        buses[i].gain.cancelScheduledValues(ctx.currentTime); buses[i].gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        lps[i].frequency.cancelScheduledValues(ctx.currentTime); lps[i].frequency.setValueAtTime(600, ctx.currentTime);
      }
    }
    pending.clear(); section = 'verse'; chorusStartT = null; events.length = 0;
    if (bedGain) bedGain.gain.setTargetAtTime(0.02, ctx.currentTime, 0.5);
  }
  // muffled sneak preview of the next part, louder as the player gets closer (amt 0..1)
  function setPreview(i, amt) {
    if (i < 0 || active[i]) { i = -1; amt = 0; }
    if (i !== previewI && previewI >= 0 && !active[previewI] && !pending.has(previewI) && snd()) {
      buses[previewI].gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    }
    previewI = i; previewAmt = amt;
    if (i >= 0 && snd() && !pending.has(i)) {
      buses[i].gain.setTargetAtTime(amt * 0.32, ctx.currentTime, 0.25);
      lps[i].frequency.setTargetAtTime(380 + amt * 520, ctx.currentTime, 0.25);
    }
  }
  function setVolume(v) { vol = v; if (ctx && master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }
  function setMuffle(a) {
    if (Math.abs(a - muffleAmt) < 0.02) return;
    muffleAmt = a;
    if (ctx && muffle) muffle.frequency.setTargetAtTime(18000 * Math.pow(900 / 18000, a), ctx.currentTime, 0.15);
  }
  function suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); }
  function resume() { if (ctx && ctx.state !== 'running') ctx.resume().then(checkMode, () => {}); }

  AR.Music = {
    BPM, SPB, STEP, BAR, unlock, start, update, drain, now, vnow, beat, requestLayer, resetLayers,
    setVolume, setMuffle, setPreview, suspend, resume, hit, splash,
    isActive: i => active[i], isPending: i => pending.has(i),
    get section() { return section; }, get chorusStartT() { return chorusStartT; },
    get audioOn() { return mode === 'audio'; }, get running() { return running; }
  };
})();
