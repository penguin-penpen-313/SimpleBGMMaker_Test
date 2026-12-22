/*
 * 楽器（音源）
 * すべての音は Web Audio API の発振器・ノイズ・フィルターでその場で合成しています。
 * 既存の録音（サンプル音源）は一切使っていません。
 */
(function (G) {
  'use strict';
  const BGM = (G.BGM = G.BGM || {});

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------------------------------------------------------------- 基本部品
  // 音程やフィルターのゆるやかな変化は 128サンプルごとの計算（k-rate）で十分なので、
  // そうしておくとレンダリングが何倍も速くなる。FM（周波数変調）だけは毎サンプル計算が必要。
  function kRate(param) {
    try { param.automationRate = 'k-rate'; } catch (e) { /* 未対応ブラウザでは何もしない */ }
  }
  function osc(V, type, freq, t, audioRate) {
    const o = V.ctx.createOscillator();
    if (typeof type === 'string') o.type = type;
    else o.setPeriodicWave(type);
    o.frequency.value = freq;
    if (!audioRate) { kRate(o.frequency); kRate(o.detune); }
    o.start(t);
    return o;
  }
  function gain(V, v) {
    const g = V.ctx.createGain();
    g.gain.value = v === undefined ? 0 : v;
    return g;
  }
  function fq(V, f) { return clamp(f, 20, V.nyq * 0.92); }
  function filt(V, type, f, Q) {
    const b = V.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = fq(V, f);
    b.Q.value = Q === undefined ? 0.707 : Q;
    kRate(b.frequency); kRate(b.Q); kRate(b.detune); kRate(b.gain);
    return b;
  }
  function stopAll(list, t) { for (const n of list) n.stop(t); return t; }
  function vib(V, o) { if (V.vib) V.vib.connect(o.detune); }

  function noiseSrc(V, kind, t, dur) {
    const s = V.ctx.createBufferSource();
    s.buffer = V.noise[kind || 'white'];
    s.loop = true;
    s.start(t, V.rng.next() * 1.5);
    s.stop(t + dur);
    return s;
  }

  /** 持続系のエンベロープ（アタック→ディケイ→サステイン→リリース）。止める時刻を返す */
  function envASR(p, t, dur, peak, a, d, s, r) {
    a = Math.min(a, Math.max(0.003, dur * 0.9));
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    if (s < 1) p.setTargetAtTime(peak * s, t + a, Math.max(0.005, d));
    const rel = t + Math.max(dur, a + 0.002);
    p.setTargetAtTime(0, rel, Math.max(0.004, r / 5));
    return rel + r * 1.25;
  }
  /** 減衰系のエンベロープ（ピアノ・木琴など）。止める時刻を返す */
  function envPerc(p, t, dur, peak, a, tau, r) {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    p.setTargetAtTime(0, t + a, tau);
    const rel = t + Math.max(dur, a + 0.002);
    p.setTargetAtTime(0, rel, Math.max(0.004, r / 5));
    return Math.min(rel + r * 1.25, t + a + tau * 7);
  }

  // ---------------------------------------------------------------- 波形
  function wave(V, name) {
    if (V.waves[name]) return V.waves[name];
    const N = 64;
    const real = new Float32Array(N), imag = new Float32Array(N);
    const pulse = (D) => {
      for (let n = 1; n < N; n++) {
        real[n] = Math.sin(2 * Math.PI * n * D) / (n * Math.PI);
        imag[n] = (1 - Math.cos(2 * Math.PI * n * D)) / (n * Math.PI);
      }
    };
    switch (name) {
      case 'piano':
        [0, 1, 0.55, 0.32, 0.22, 0.16, 0.1, 0.07, 0.05, 0.035, 0.025, 0.02].forEach((a, i) => (imag[i] = a));
        break;
      case 'organ': {
        const dr = { 1: 1, 2: 0.8, 3: 0.6, 4: 0.5, 6: 0.32, 8: 0.28 };
        for (const k in dr) imag[k] = dr[k];
        break;
      }
      case 'pulse25': pulse(0.25); break;
      case 'pulse125': pulse(0.125); break;
      case 'tri8': {
        // 4bit で段々になった三角波（レトロゲーム機風）
        const seq = [];
        for (let i = 15; i >= 0; i--) seq.push(i);
        for (let i = 0; i <= 15; i++) seq.push(i);
        const M = 32 * 32;
        for (let n = 1; n < N; n++) {
          let a = 0, b = 0;
          for (let k = 0; k < M; k++) {
            const v = seq[Math.floor((k / M) * 32)] / 7.5 - 1;
            const ph = (2 * Math.PI * n * k) / M;
            a += v * Math.cos(ph);
            b += v * Math.sin(ph);
          }
          real[n] = (2 * a) / M;
          imag[n] = (2 * b) / M;
        }
        break;
      }
      default:
        imag[1] = 1;
    }
    V.waves[name] = V.ctx.createPeriodicWave(real, imag);
    return V.waves[name];
  }

  function shaper(V, drive) {
    const key = 'shaper' + drive;
    if (!V.cache[key]) {
      const n = 1024, c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        c[i] = Math.tanh(x * drive) / Math.tanh(drive);
      }
      V.cache[key] = c;
    }
    const w = V.ctx.createWaveShaper();
    w.curve = V.cache[key];
    return w;
  }

  // ---------------------------------------------------------------- 弦をはじく音（カープラス・ストロング法）
  function ksBuffer(V, kind, midi, P) {
    const key = 'ks:' + kind + ':' + midi;
    if (V.cache[key]) return V.cache[key];
    const sr = V.sr, f = mtof(midi);
    const S = P.stretch;
    const N = Math.max(2, Math.floor(sr / f - S));
    const actual = sr / (N + S);
    const len = Math.ceil(sr * P.len);
    const buf = V.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const rng = BGM.Rng.from('ks', kind, midi, V.seed);
    const ring = new Float32Array(N);
    let lp = 0, mean = 0;
    for (let i = 0; i < N; i++) {
      lp += P.bright * (rng.next() * 2 - 1 - lp);
      ring[i] = lp;
      mean += lp;
    }
    mean /= N;
    let peak = 0;
    for (let i = 0; i < N; i++) { ring[i] -= mean; peak = Math.max(peak, Math.abs(ring[i])); }
    for (let i = 0; i < N; i++) ring[i] /= peak || 1;
    const t60 = P.t60(f);
    const rho = Math.pow(0.001, 1 / (t60 * actual * 2));
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx];
      const b = ring[idx + 1 < N ? idx + 1 : 0];
      d[i] = a;
      ring[idx] = rho * ((1 - S) * a + S * b);
      idx = idx + 1 < N ? idx + 1 : 0;
    }
    // 終わりを滑らかに
    const fade = Math.min(len, Math.floor(sr * 0.05));
    for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
    const res = { buf: buf, rate: f / actual };
    V.cache[key] = res;
    return res;
  }

  function ksPlay(V, out, n, kind, P) {
    const t = n.time, f = mtof(n.midi);
    const k = ksBuffer(V, kind, n.midi, P);
    const s = V.ctx.createBufferSource();
    s.buffer = k.buf;
    s.playbackRate.value = k.rate;
    if (P.bend) {
      // はじいた直後に音程が少し高く、すぐ落ち着く（弦を強くはじいたときの張力の変化）
      s.playbackRate.setValueAtTime(k.rate * P.bend, t);
      s.playbackRate.setTargetAtTime(k.rate, t, 0.03);
    }
    const g = gain(V);
    const end = t + Math.max(n.dur, P.minRing || 0);
    g.gain.setValueAtTime(P.amp * n.vel, t);
    g.gain.setTargetAtTime(0, end, P.rel / 5);
    const stop = Math.min(end + P.rel * 1.25, t + k.buf.duration / k.rate);
    let node = s;
    if (P.lp) {
      const lp = filt(V, 'lowpass', P.lp(f, n.vel), 0.6);
      node.connect(lp);
      node = lp;
    }
    node.connect(g).connect(out);
    s.start(t);
    s.stop(Math.max(t + 0.01, stop));
    return Math.max(t + 0.01, stop);
  }

  function hammer(V, out, t, amp, f) {
    const s = noiseSrc(V, 'white', t, 0.06);
    const bp = filt(V, 'bandpass', Math.min(f * 3, 4000), 1);
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.001);
    g.gain.setTargetAtTime(0, t + 0.001, 0.01);
    s.connect(bp).connect(g).connect(out);
  }

  function breath(V, dest, t, stop, f, Q, a0, a1) {
    const nz = noiseSrc(V, 'white', t, Math.max(0.02, stop - t));
    const bp = filt(V, 'bandpass', f, Q);
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(a0, t + 0.03);
    g.gain.setTargetAtTime(a1, t + 0.03, 0.08);
    nz.connect(bp).connect(g).connect(dest);
  }

  /** 1音だけのビブラート（ジングルの「ワワワ〜」などに使う） */
  function noteVibrato(V, oscs, n) {
    if (!n.vib) return;
    const t = n.time;
    const l = osc(V, 'sine', n.vibRate || 5.5, t);
    const lg = gain(V, 0);
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(n.vib, t + Math.min(0.25, n.dur * 0.5));
    l.connect(lg);
    for (const o of oscs) lg.connect(o.detune);
    l.stop(t + n.dur + 1.5);
  }

  // ---------------------------------------------------------------- 楽器定義
  const INST = {};
  function def(id, o) {
    INST[id] = Object.assign({ id: id, shift: 0, vib: 0, vibRate: 5.5 }, o);
  }

  def('piano', {
    name: 'ピアノ', roles: ['melody', 'chords', 'bass'], cls: 'keys',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const low = clamp((76 - n.midi) / 40, 0, 1);
      const g = gain(V);
      const stop = envPerc(g.gain, t, n.dur, 0.3 * vel, 0.002, 0.5 + low * 1.6, 0.22);
      const w = wave(V, 'piano');
      const o1 = osc(V, w, f, t), o2 = osc(V, w, f, t);
      o2.detune.value = 3 + low * 3;
      const lp = filt(V, 'lowpass', f * (3 + 9 * vel) + 400, 0.5);
      lp.frequency.setValueAtTime(fq(V, f * (3 + 9 * vel) + 400), t);
      lp.frequency.setTargetAtTime(fq(V, f * 2.2 + 300), t + 0.005, 0.25 + low * 0.6);
      const g2 = gain(V, 0.6);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g).connect(out);
      if (n.role === 'melody') hammer(V, out, t, 0.035 * vel, f);
      return stopAll([o1, o2], stop);
    },
  });

  def('epiano', {
    name: 'エレピ', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const low = clamp((76 - n.midi) / 40, 0, 1);
      const g = gain(V);
      const stop = envPerc(g.gain, t, n.dur, 0.3 * vel, 0.002, 1.1 + low * 1.2, 0.35);
      const car = osc(V, 'sine', f, t, true), mod = osc(V, 'sine', f, t);
      const mg = gain(V);
      mg.gain.setValueAtTime(f * (0.5 + 1.5 * vel), t);
      mg.gain.setTargetAtTime(f * 0.18, t, 0.3);
      mod.connect(mg).connect(car.frequency);
      car.connect(g).connect(out);
      const tine = osc(V, 'sine', fq(V, f * 4), t);
      const tg = gain(V);
      envPerc(tg.gain, t, n.dur, 0.045 * vel, 0.001, 0.06, 0.05);
      tine.connect(tg).connect(out);
      tine.stop(t + 0.5);
      return stopAll([car, mod], stop);
    },
  });

  def('musicbox', {
    name: 'オルゴール', roles: ['melody', 'chords'], cls: 'keys', shift: 12,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const ring = Math.max(n.dur, 0.7);
      const g = gain(V);
      const stop = envPerc(g.gain, t, ring, 0.25 * vel, 0.001, clamp(1.6 - (n.midi - 72) * 0.03, 0.5, 1.6), 0.5);
      const o1 = osc(V, 'sine', f, t);
      const o2 = osc(V, 'sine', fq(V, f * 2), t);
      const o3 = osc(V, 'sine', fq(V, f * 5.04), t);
      const g2 = gain(V), g3 = gain(V);
      envPerc(g2.gain, t, ring, 0.07 * vel, 0.001, 0.25, 0.2);
      envPerc(g3.gain, t, ring, 0.035 * vel, 0.001, 0.05, 0.05);
      o1.connect(g).connect(out);
      o2.connect(g2).connect(out);
      o3.connect(g3).connect(out);
      o3.stop(t + 0.4);
      return stopAll([o1, o2], stop);
    },
  });

  def('bell', {
    name: 'ベル', roles: ['melody', 'chords'], cls: 'keys', shift: 12,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const ring = Math.max(n.dur, 0.8);
      const g = gain(V);
      const stop = envPerc(g.gain, t, ring, 0.2 * vel, 0.001, 1.3, 0.6);
      const car = osc(V, 'sine', f, t, true), mod = osc(V, 'sine', fq(V, f * 3.5), t);
      const mg = gain(V);
      mg.gain.setValueAtTime(f * 2.2 * vel, t);
      mg.gain.setTargetAtTime(0, t, 0.25);
      mod.connect(mg).connect(car.frequency);
      car.connect(g).connect(out);
      return stopAll([car, mod], stop);
    },
  });

  def('marimba', {
    name: 'マリンバ', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const low = clamp((84 - n.midi) / 36, 0, 1);
      const g = gain(V);
      const stop = envPerc(g.gain, t, n.dur, 0.4 * vel, 0.002, 0.18 + low * 0.35, 0.12);
      const o1 = osc(V, 'sine', f, t);
      o1.connect(g).connect(out);
      const o2 = osc(V, 'sine', fq(V, f * 4), t);
      const g2 = gain(V);
      envPerc(g2.gain, t, n.dur, 0.12 * vel, 0.001, 0.035, 0.03);
      o2.connect(g2).connect(out);
      const o3 = osc(V, 'sine', fq(V, f * 9.9), t);
      const g3 = gain(V);
      envPerc(g3.gain, t, n.dur, 0.03 * vel, 0.001, 0.012, 0.02);
      o3.connect(g3).connect(out);
      o1.stop(stop);
      o2.stop(t + 0.3);
      o3.stop(t + 0.1);
      return stop;
    },
  });

  def('flute', {
    name: 'フルート', roles: ['melody'], cls: 'sustain', vib: 10, vibRate: 5.2,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.22 * vel, 0.05, 0.3, 0.85, 0.12);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'triangle', f, t);
      vib(V, o1); vib(V, o2); noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.18);
      o1.connect(g);
      o2.connect(g2).connect(g);
      breath(V, g, t, stop, fq(V, f * 2), 1.5, 0.35, 0.08);
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('whistle', {
    name: '口笛', roles: ['melody'], cls: 'sustain', shift: 12, vib: 14, vibRate: 5.8,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.03, 0.2, 0.9, 0.08);
      const o = osc(V, 'sine', f, t);
      o.detune.setValueAtTime(-40, t);
      o.detune.linearRampToValueAtTime(0, t + 0.06);
      vib(V, o); noteVibrato(V, [o], n);
      o.connect(g);
      breath(V, g, t, stop, fq(V, f * 1.5), 2, 0.12, 0.03);
      g.connect(out);
      o.stop(stop);
      return stop;
    },
  });

  // パート全体で1つだけ使う、音色の仕上げフィルター（1音ずつ付けるより軽い）
  function lowpassBus(f, Q) {
    return (ctx) => {
      const b = ctx.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = f;
      b.Q.value = Q;
      return { input: b, output: b };
    };
  }

  def('strings', {
    name: 'ストリングス', roles: ['melody', 'chords', 'pad', 'bass'], cls: 'sustain', vib: 7, vibRate: 5.3,
    bus: lowpassBus(5200, 0.5),
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const mel = n.role === 'melody' || n.role === 'bass';
      const a = clamp(n.dur * 0.3, 0.03, mel ? 0.08 : 0.22);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.1 * vel, a, 0.4, 0.9, mel ? 0.22 : 0.45);
      const m = V.ctx.createChannelMerger(2);
      const oL = osc(V, 'sawtooth', f, t), oR = osc(V, 'sawtooth', f, t);
      oL.detune.value = -7;
      oR.detune.value = 7;
      [oL, oR].forEach((o) => vib(V, o));
      noteVibrato(V, [oL, oR], n);
      oL.connect(m, 0, 0);
      oR.connect(m, 0, 1);
      let node = m;
      if (n.role === 'bass') {
        const lp = filt(V, 'lowpass', f * 4 + 300, 0.5);
        m.connect(lp);
        node = lp;
      }
      node.connect(g).connect(out);
      return stopAll([oL, oR], stop);
    },
  });

  def('pad', {
    name: 'シンセパッド', roles: ['chords', 'pad'], cls: 'sustain', vib: 4,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const a = clamp(n.dur * 0.35, 0.05, 0.6);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.075 * vel, a, 0.5, 1, 0.9);
      const m = V.ctx.createChannelMerger(2);
      const oL = osc(V, 'sawtooth', f, t), oR = osc(V, 'sawtooth', f, t), oS = osc(V, 'triangle', f, t);
      oL.detune.value = -12;
      oR.detune.value = 12;
      [oL, oR].forEach((o) => vib(V, o));
      oL.connect(m, 0, 0);
      oR.connect(m, 0, 1);
      const gs = gain(V, 0.6);
      oS.connect(gs);
      gs.connect(m, 0, 0);
      gs.connect(m, 0, 1);
      const lp = filt(V, 'lowpass', f * 1.5 + 200, 1.2);
      lp.frequency.setValueAtTime(fq(V, f * 1.5 + 200), t);
      lp.frequency.linearRampToValueAtTime(fq(V, f * 3 + 900), t + a);
      m.connect(lp).connect(g).connect(out);
      return stopAll([oL, oR, oS], stop);
    },
  });

  def('choir', {
    name: 'コーラス', roles: ['melody', 'chords', 'pad'], cls: 'sustain', vib: 9, vibRate: 5,
    // 「アー」という声の響き（フォルマント）をパート全体にかける
    bus(ctx) {
      const input = ctx.createGain();
      const output = ctx.createGain();
      [[730, 6, 1], [1090, 7, 0.55], [2440, 8, 0.22]].forEach(([ff, q, a2]) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = ff;
        bp.Q.value = q;
        const fg = ctx.createGain();
        fg.gain.value = a2;
        input.connect(bp).connect(fg).connect(output);
      });
      return { input: input, output: output };
    },
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const a = clamp(n.dur * 0.35, 0.08, 0.45);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.32 * vel, a, 0.5, 1, 0.5);
      const m = V.ctx.createChannelMerger(2);
      const oL = osc(V, 'sawtooth', f, t), oR = osc(V, 'sawtooth', f, t);
      oL.detune.value = -8;
      oR.detune.value = 8;
      [oL, oR].forEach((o) => vib(V, o));
      noteVibrato(V, [oL, oR], n);
      oL.connect(m, 0, 0);
      oR.connect(m, 0, 1);
      m.connect(g).connect(out);
      return stopAll([oL, oR], stop);
    },
  });

  def('brass', {
    name: 'ブラス', roles: ['melody', 'chords', 'pad'], cls: 'sustain', vib: 5,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.11 * vel, 0.025, 0.3, 0.8, 0.14);
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, 'sawtooth', f, t);
      [[o1, -5], [o2, 5]].forEach(([o, d]) => {
        o.detune.setValueAtTime(d - 25, t);
        o.detune.linearRampToValueAtTime(d, t + 0.05);
        vib(V, o);
      });
      noteVibrato(V, [o1, o2], n);
      const lp = filt(V, 'lowpass', f * 1.2, 1);
      lp.frequency.setValueAtTime(fq(V, f * 1.2), t);
      lp.frequency.linearRampToValueAtTime(fq(V, f * (4 + 3 * vel) + 500), t + 0.05);
      lp.frequency.setTargetAtTime(fq(V, f * 3 + 300), t + 0.05, 0.25);
      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('organ', {
    name: 'オルガン', roles: ['melody', 'chords', 'pad', 'bass'], cls: 'sustain', vib: 6, vibRate: 6.3,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.12 * vel, 0.006, 0.1, 1, 0.07);
      const o1 = osc(V, wave(V, 'organ'), f, t);
      vib(V, o1);
      const lp = filt(V, 'lowpass', 6000, 0.5);
      o1.connect(lp);
      const list = [o1];
      if (n.role !== 'bass') {
        const o2 = osc(V, 'sine', f / 2, t);
        const g2 = gain(V, 0.3);
        o2.connect(g2).connect(lp);
        list.push(o2);
      }
      lp.connect(g).connect(out);
      return stopAll(list, stop);
    },
  });

  def('synthLead', {
    name: 'シンセリード', roles: ['melody'], cls: 'sustain', vib: 8,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.1 * vel, 0.008, 0.25, 0.75, 0.1);
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, 'sawtooth', f, t);
      o1.detune.value = -6;
      o2.detune.value = 6;
      vib(V, o1); vib(V, o2); noteVibrato(V, [o1, o2], n);
      const lp = filt(V, 'lowpass', f * 6 + 1500, 2);
      lp.frequency.setValueAtTime(fq(V, f * 6 + 1500), t);
      lp.frequency.setTargetAtTime(fq(V, f * 3 + 800), t, 0.2);
      o1.connect(lp);
      o2.connect(lp);
      lp.connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  function chipVoice(V, out, n, w, peak, sustain) {
    const t = n.time, f = mtof(n.midi);
    const o = osc(V, wave(V, w), f, t);
    const g = gain(V);
    // 短い音はピコッと切れ、長い音（曲の最後の和音など）は少しだけ余韻を残す
    const rel = clamp(n.dur * 0.15, 0.02, 0.25);
    const stop = envASR(g.gain, t, n.dur, peak * n.vel, 0.002, 0.25, sustain, rel);
    if (n.vib) noteVibrato(V, [o], n);
    else if (n.dur > 0.35 && n.role === 'melody') {
      const l = osc(V, 'sine', 6, t);
      const lg = gain(V, 0);
      lg.gain.setValueAtTime(0, t + 0.2);
      lg.gain.linearRampToValueAtTime(14, t + 0.35);
      l.connect(lg).connect(o.detune);
      l.stop(stop);
    }
    o.connect(g).connect(out);
    o.stop(stop);
    return stop;
  }

  def('square', {
    name: '8bit 矩形波', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) { return chipVoice(V, out, n, 'pulse25', 0.12, 0.7); },
  });
  def('pulse12', {
    name: '8bit 細い矩形波', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) { return chipVoice(V, out, n, 'pulse125', 0.12, 0.7); },
  });
  def('triangle8', {
    name: '8bit 三角波', roles: ['melody', 'bass'], cls: 'keys', shift: { bass: 12 },
    play(V, out, n) { return chipVoice(V, out, n, 'tri8', 0.3, 1); },
  });

  def('guitar', {
    name: 'アコースティックギター', roles: ['melody', 'chords'], cls: 'strum',
    play(V, out, n) {
      return ksPlay(V, out, n, 'guitar', {
        bright: 0.55, stretch: 0.5, len: 3, amp: 0.55, rel: 0.12,
        t60: (f) => clamp(3.2 - Math.log2(f / 110) * 0.7, 0.9, 3.2),
        lp: (f, vel) => 2500 + vel * 3500,
      });
    },
  });
  def('harp', {
    name: 'ハープ', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      return ksPlay(V, out, n, 'harp', {
        bright: 0.3, stretch: 0.5, len: 4, amp: 0.6, rel: 0.5, minRing: 1.2,
        t60: (f) => clamp(4 - Math.log2(f / 110) * 0.6, 1.5, 4),
      });
    },
  });
  def('koto', {
    name: '琴', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      return ksPlay(V, out, n, 'koto', {
        bright: 0.85, stretch: 0.42, len: 2.5, amp: 0.45, rel: 0.25, minRing: 0.5,
        t60: (f) => clamp(2.2 - Math.log2(f / 220) * 0.4, 0.8, 2.2),
      });
    },
  });

  def('shakuhachi', {
    name: '尺八', roles: ['melody'], cls: 'sustain', vib: 16, vibRate: 4.6,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.08, 0.3, 0.8, 0.15);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'triangle', f, t);
      [o1, o2].forEach((o) => {
        o.detune.setValueAtTime(-70, t);
        o.detune.linearRampToValueAtTime(0, t + 0.14);
        vib(V, o);
      });
      noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.3);
      const lp = filt(V, 'lowpass', f * 5, 0.7);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g);
      breath(V, g, t, stop, fq(V, f * 1.5), 1, 0.6, 0.15);
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  // ---- 追加の楽器（ジャンル・地域色のある音）
  def('eGuitar', {
    name: 'エレキギター', roles: ['melody', 'chords'], cls: 'strum',
    // 軽く歪ませて、ギターアンプのスピーカーのようにこもらせる（パート全体に1つ）
    bus(ctx) {
      const input = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 90;
      const ws = ctx.createWaveShaper();
      const n = 1024, c = new Float32Array(n);
      for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
      ws.curve = c;
      ws.oversample = '2x';
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1500;
      mid.Q.value = 0.9;
      mid.gain.value = 4;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3800;
      lp.Q.value = 0.7;
      const output = ctx.createGain();
      output.gain.value = 0.55;
      input.connect(hp).connect(ws).connect(mid).connect(lp).connect(output);
      return { input: input, output: output };
    },
    play(V, out, n) {
      return ksPlay(V, out, n, 'eguitar', {
        bright: 0.75, stretch: 0.5, len: 4, amp: 0.5, rel: 0.08,
        t60: (f) => clamp(4.5 - Math.log2(f / 110) * 0.8, 1.6, 4.5),
      });
    },
  });

  def('shamisen', {
    name: '三味線', roles: ['melody', 'chords'], cls: 'keys',
    // 鼻にかかったような「ベン」という響き
    bus(ctx) {
      const input = ctx.createBiquadFilter();
      input.type = 'highpass';
      input.frequency.value = 160;
      const pk = ctx.createBiquadFilter();
      pk.type = 'peaking';
      pk.frequency.value = 1300;
      pk.Q.value = 1.2;
      pk.gain.value = 7;
      input.connect(pk);
      return { input: input, output: pk };
    },
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi);
      const stop = ksPlay(V, out, n, 'shamisen', {
        bright: 0.95, stretch: 0.25, len: 2, amp: 0.45, rel: 0.1, minRing: 0.3, bend: 1.015,
        t60: (ff) => clamp(1.5 - Math.log2(ff / 220) * 0.3, 0.5, 1.5),
      });
      // バチが皮と糸に当たる音
      const s = noiseSrc(V, 'white', t, 0.04);
      const bp = filt(V, 'bandpass', Math.min(3200, f * 6), 1.4);
      const g = gain(V);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22 * n.vel, t + 0.001);
      g.gain.setTargetAtTime(0, t + 0.001, 0.006);
      s.connect(bp).connect(g).connect(out);
      return stop;
    },
  });

  def('bird', {
    name: '鳥の鳴き声', roles: ['melody'], cls: 'sustain', shift: 24,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const o = osc(V, 'sine', f, t, true);
      // 「チュイッ」と下からしゃくり上げる
      o.frequency.setValueAtTime(f * 0.72, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.006, 0.12, 0.7, 0.04);
      const am = gain(V, 1);
      o.connect(am).connect(g).connect(out);
      const list = [o];
      if (n.dur > 0.22) {
        // 長い音は「ピロロロ」とさえずる（音量と音程を細かく揺らす）
        const l = osc(V, 'sine', 20 + V.rng.next() * 8, t);
        const la = gain(V, 0), lf = gain(V, 0);
        la.gain.setValueAtTime(0, t + 0.08);
        la.gain.linearRampToValueAtTime(0.45, t + 0.16);
        lf.gain.setValueAtTime(0, t + 0.08);
        lf.gain.linearRampToValueAtTime(f * 0.025, t + 0.16);
        am.gain.setValueAtTime(1, t);
        am.gain.setValueAtTime(0.6, t + 0.08);
        l.connect(la).connect(am.gain);
        l.connect(lf).connect(o.frequency);
        list.push(l);
      }
      return stopAll(list, stop);
    },
  });

  def('sax', {
    name: 'サックス', roles: ['melody'], cls: 'sustain', vib: 12, vibRate: 5.2,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.12 * vel, 0.03, 0.3, 0.85, 0.1);
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, 'square', f, t);
      [o1, o2].forEach((o) => {
        o.detune.setValueAtTime(-45, t);
        o.detune.linearRampToValueAtTime(0, t + 0.06);
        vib(V, o);
      });
      noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.3);
      const lp = filt(V, 'lowpass', f * 2 + 300, 0.8);
      lp.frequency.setValueAtTime(fq(V, f * 2 + 300), t);
      lp.frequency.linearRampToValueAtTime(fq(V, f * (3 + 4 * vel) + 700), t + 0.05);
      lp.frequency.setTargetAtTime(fq(V, f * 3 + 800), t + 0.05, 0.3);
      const body = filt(V, 'peaking', 1150, 1.1);
      body.gain.value = 6;
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(body).connect(g);
      breath(V, g, t, stop, 2600, 0.8, 0.12, 0.035);
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('vibraphone', {
    name: 'ビブラフォン', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const ring = Math.max(n.dur, 0.6);
      const g = gain(V);
      const stop = envPerc(g.gain, t, ring, 0.28 * vel, 0.002, clamp(2.2 - (n.midi - 60) * 0.03, 0.8, 2.2), 0.35);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'sine', fq(V, f * 4), t);
      const g2 = gain(V);
      envPerc(g2.gain, t, ring, 0.06 * vel, 0.001, 0.25, 0.1);
      // 「ワンワン」とゆれる（トレモロ）
      const am = gain(V, 0.78);
      const l = osc(V, 'sine', 5.2, t);
      const lg = gain(V, 0.22);
      l.connect(lg).connect(am.gain);
      o1.connect(am);
      o2.connect(g2).connect(am);
      am.connect(g).connect(out);
      o2.stop(t + 1.5);
      return stopAll([o1, l], stop);
    },
  });

  def('fiddle', {
    name: 'フィドル（バイオリン）', roles: ['melody'], cls: 'sustain', vib: 9, vibRate: 5.8,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.1 * vel, 0.02, 0.25, 0.85, 0.12);
      const o = osc(V, 'sawtooth', f, t);
      o.detune.setValueAtTime(-30, t);
      o.detune.linearRampToValueAtTime(0, t + 0.05);
      vib(V, o);
      noteVibrato(V, [o], n);
      const lp = filt(V, 'lowpass', f * 8 + 1500, 0.6);
      const body = filt(V, 'peaking', 2800, 1.5);
      body.gain.value = 5;
      const body2 = filt(V, 'peaking', 500, 1.2);
      body2.gain.value = 4;
      o.connect(lp).connect(body).connect(body2).connect(g);
      breath(V, g, t, stop, 3500, 1, 0.1, 0.025); // 弓が弦をこする音
      g.connect(out);
      o.stop(stop);
      return stop;
    },
  });

  def('tinWhistle', {
    name: 'ティンホイッスル', roles: ['melody'], cls: 'sustain', shift: 12, vib: 6, vibRate: 5.5,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.015, 0.2, 0.85, 0.06);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'triangle', f, t), o3 = osc(V, 'sine', fq(V, f * 2), t);
      // ケルト音楽らしい装飾音（一瞬だけ上の音をはさむ「カット」）
      if (n.dur > 0.2 && V.rng.chance(0.3)) {
        const up = f * Math.pow(2, 2 / 12);
        [[o1, 1], [o2, 1], [o3, 2]].forEach(([o, k]) => {
          o.frequency.setValueAtTime(fq(V, up * k), t);
          o.frequency.setValueAtTime(fq(V, f * k), t + 0.035);
        });
      }
      [o1, o2, o3].forEach((o) => vib(V, o));
      noteVibrato(V, [o1, o2, o3], n);
      const g2 = gain(V, 0.25), g3 = gain(V, 0.06);
      o1.connect(g);
      o2.connect(g2).connect(g);
      o3.connect(g3).connect(g);
      breath(V, g, t, stop, fq(V, f * 2), 1.2, 0.3, 0.06);
      g.connect(out);
      return stopAll([o1, o2, o3], stop);
    },
  });

  def('accordion', {
    name: 'アコーディオン', roles: ['melody', 'chords', 'pad'], cls: 'sustain',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.085 * vel, 0.02, 0.2, 0.9, 0.08);
      // 少しずらした2枚のリードで「ミュゼット」の揺れを出す
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, wave(V, 'pulse25'), f, t);
      o2.detune.value = 13;
      const g2 = gain(V, 0.7);
      const lp = filt(V, 'lowpass', f * 4 + 1600, 0.7);
      const pk = filt(V, 'peaking', 1800, 1);
      pk.gain.value = 3;
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(pk).connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('theremin', {
    name: 'テルミン', roles: ['melody'], cls: 'sustain', shift: 12, vib: 28, vibRate: 6.2,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const st = V.state;
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'sine', fq(V, f * 2), t);
      // 前の音からなめらかに「ヒュイ〜ン」とすべって移る
      if (st.thF && t - st.thT < 0.6) {
        o1.frequency.setValueAtTime(st.thF, t);
        o1.frequency.exponentialRampToValueAtTime(f, t + 0.09);
        o2.frequency.setValueAtTime(fq(V, st.thF * 2), t);
        o2.frequency.exponentialRampToValueAtTime(fq(V, f * 2), t + 0.09);
      }
      st.thF = f;
      st.thT = t + n.dur;
      vib(V, o1); vib(V, o2);
      noteVibrato(V, [o1, o2], n);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.22 * vel, 0.05, 0.3, 0.9, 0.15);
      const g2 = gain(V, 0.08);
      o1.connect(g);
      o2.connect(g2).connect(g);
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  const HARPSI = {
    bright: 0.98, stretch: 0.15, len: 2.5, amp: 0.32, rel: 0.08,
    t60: (f) => clamp(2.2 - Math.log2(f / 220) * 0.5, 0.7, 2.2),
    lp: (f) => f * 10 + 2000,
  };
  def('harpsichord', {
    name: 'チェンバロ', roles: ['melody', 'chords'], cls: 'keys',
    play(V, out, n) {
      // 同じ音とオクターブ上の弦を同時にはじく
      const a = ksPlay(V, out, n, 'harpsi', HARPSI);
      const b = ksPlay(V, out, Object.assign({}, n, { midi: n.midi + 12, vel: n.vel * 0.45 }), 'harpsi', HARPSI);
      dNoise(V, out, n.time, n.vel, { ft: 'highpass', f: 4000, tau: 0.004, amp: 0.08 });
      return Math.max(a, b);
    },
  });

  def('quena', {
    name: 'ケーナ（アンデスの笛）', roles: ['melody'], cls: 'sustain', vib: 14, vibRate: 5.4,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.04, 0.3, 0.8, 0.12);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'triangle', f, t);
      [o1, o2].forEach((o) => {
        o.detune.setValueAtTime(-50, t);
        o.detune.linearRampToValueAtTime(0, t + 0.08);
        vib(V, o);
      });
      noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.25);
      o1.connect(g);
      o2.connect(g2).connect(g);
      breath(V, g, t, stop, fq(V, f * 2.2), 1, 0.7, 0.18); // 息の音を多めに
      dNoise(V, g, t, vel, { ft: 'bandpass', f: fq(V, f * 3), Q: 1.5, tau: 0.03, amp: 0.6 });
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('panFlute', {
    name: 'パンフルート', roles: ['melody'], cls: 'sustain', vib: 5, vibRate: 5,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.22 * vel, 0.03, 0.25, 0.8, 0.1);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'sine', fq(V, f * 2), t);
      [o1, o2].forEach((o) => {
        o.detune.setValueAtTime(25, t);
        o.detune.linearRampToValueAtTime(0, t + 0.05);
        vib(V, o);
      });
      noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.06);
      o1.connect(g);
      o2.connect(g2).connect(g);
      breath(V, g, t, stop, fq(V, f * 1.5), 0.8, 1.0, 0.3);
      dNoise(V, g, t, vel, { ft: 'bandpass', f: fq(V, f * 2), Q: 1, tau: 0.04, amp: 0.9 });
      g.connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  def('charango', {
    name: 'チャランゴ', roles: ['melody', 'chords'], cls: 'strum', shift: { chords: 12 },
    play(V, out, n) {
      return ksPlay(V, out, n, 'charango', {
        bright: 0.9, stretch: 0.35, len: 2, amp: 0.42, rel: 0.08,
        t60: (f) => clamp(1.7 - Math.log2(f / 220) * 0.3, 0.6, 1.7),
        lp: (f, vel) => 3500 + vel * 4000,
      });
    },
  });

  def('celesta', {
    name: 'チェレスタ', roles: ['melody', 'chords'], cls: 'keys', shift: 12,
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const ring = Math.max(n.dur, 0.5);
      const g = gain(V);
      const stop = envPerc(g.gain, t, ring, 0.25 * vel, 0.003, clamp(1.1 - (n.midi - 84) * 0.03, 0.35, 1.1), 0.3);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'sine', fq(V, f * 2), t), o3 = osc(V, 'sine', fq(V, f * 4), t);
      const g2 = gain(V), g3 = gain(V);
      envPerc(g2.gain, t, ring, 0.05 * vel, 0.002, 0.3, 0.1);
      envPerc(g3.gain, t, ring, 0.04 * vel, 0.001, 0.06, 0.05);
      o1.connect(g).connect(out);
      o2.connect(g2).connect(out);
      o3.connect(g3).connect(out);
      hammer(V, out, t, 0.012 * vel, f);
      o2.stop(t + 2.2);
      o3.stop(t + 0.5);
      return stopAll([o1], stop);
    },
  });

  def('pizz', {
    name: 'ピチカート', roles: ['melody', 'chords', 'bass'], cls: 'keys',
    play(V, out, n) {
      return ksPlay(V, out, n, 'pizz', {
        bright: 0.45, stretch: 0.5, len: 1.5, amp: 0.6, rel: 0.06, minRing: 0.35,
        t60: (f) => clamp(0.9 - Math.log2(f / 110) * 0.15, 0.35, 0.9),
        lp: (f) => f * 4 + 600,
      });
    },
  });

  // ---- ベース
  def('eBass', {
    name: 'エレキベース', roles: ['bass'], cls: 'bass',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.42 * vel, 0.004, 0.5, 0.55, 0.06);
      const o1 = osc(V, 'triangle', f, t), o2 = osc(V, 'sawtooth', f, t);
      const g2 = gain(V, 0.4);
      const lp = filt(V, 'lowpass', f * 7 + 300, 0.9);
      lp.frequency.setValueAtTime(fq(V, f * 7 + 300), t);
      lp.frequency.setTargetAtTime(fq(V, f * 2.5 + 120), t, 0.12);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });
  def('synthBass', {
    name: 'シンセベース', roles: ['bass'], cls: 'bass',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.2 * vel, 0.003, 0.25, 0.75, 0.05);
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, 'square', f, t);
      o2.detune.value = -6;
      const g2 = gain(V, 0.5);
      const lp = filt(V, 'lowpass', f * 14 + 500, 7);
      lp.frequency.setValueAtTime(fq(V, f * 14 + 500), t);
      lp.frequency.setTargetAtTime(fq(V, f * 2 + 80), t, 0.07);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });
  def('subBass', {
    name: 'サブベース（808風）', roles: ['bass'], cls: 'bass',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const o = osc(V, 'sine', f * 1.6, t, true);
      o.frequency.setValueAtTime(f * 1.6, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
      const sh = shaper(V, 2.5);
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.45 * vel, 0.004, 0.6, 0.7, 0.08);
      o.connect(sh).connect(g).connect(out);
      o.stop(stop);
      return stop;
    },
  });
  def('woodBass', {
    name: 'ウッドベース', roles: ['bass'], cls: 'bass',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.55 * vel, 0.006, 0.35, 0.35, 0.08);
      const o1 = osc(V, 'sine', f, t), o2 = osc(V, 'triangle', f, t);
      const g2 = gain(V, 0.5);
      const lp = filt(V, 'lowpass', 900, 0.7);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g).connect(out);
      const nz = noiseSrc(V, 'white', t, 0.12);
      const nlp = filt(V, 'lowpass', 300, 0.7);
      const ng = gain(V);
      ng.gain.setValueAtTime(0, t);
      ng.gain.linearRampToValueAtTime(0.12 * vel, t + 0.002);
      ng.gain.setTargetAtTime(0, t + 0.002, 0.025);
      nz.connect(nlp).connect(ng).connect(out);
      return stopAll([o1, o2], stop);
    },
  });
  def('tuba', {
    name: 'チューバ', roles: ['bass'], cls: 'bass',
    play(V, out, n) {
      const t = n.time, f = mtof(n.midi), vel = n.vel;
      const g = gain(V);
      const stop = envASR(g.gain, t, n.dur, 0.3 * vel, 0.025, 0.3, 0.75, 0.08);
      const o1 = osc(V, 'sawtooth', f, t), o2 = osc(V, 'sine', f, t);
      noteVibrato(V, [o1, o2], n);
      const g2 = gain(V, 0.6);
      const lp = filt(V, 'lowpass', f * 1.5, 0.8);
      lp.frequency.setValueAtTime(fq(V, f * 1.5), t);
      lp.frequency.linearRampToValueAtTime(fq(V, f * 4 + 200), t + 0.04);
      lp.frequency.setTargetAtTime(fq(V, f * 2.5 + 100), t + 0.04, 0.2);
      o1.connect(lp);
      o2.connect(g2).connect(lp);
      lp.connect(g).connect(out);
      return stopAll([o1, o2], stop);
    },
  });

  // ---------------------------------------------------------------- ドラム
  function dTone(V, out, t, vel, p) {
    const att = p.att || 0.002;
    const o = osc(V, p.wave ? wave(V, p.wave) : p.type || 'sine', p.f0, t, true);
    o.frequency.setValueAtTime(p.f0, t);
    if (p.f1 && p.f1 !== p.f0) o.frequency.exponentialRampToValueAtTime(p.f1, t + p.sweep);
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(p.amp * vel, t + att);
    g.gain.setTargetAtTime(0, t + att, p.tau);
    let node = o;
    if (p.drive) {
      const sh = shaper(V, p.drive);
      o.connect(sh);
      node = sh;
    }
    node.connect(g).connect(out);
    o.stop(t + att + p.tau * 7);
  }
  function dNoise(V, out, t, vel, p) {
    const att = p.att || 0.001;
    const s = noiseSrc(V, p.buf || 'white', t, att + p.tau * 7);
    let node = s;
    const f1 = filt(V, p.ft || 'highpass', p.f, p.Q || 0.7);
    node.connect(f1);
    node = f1;
    if (p.f2) {
      const f2 = filt(V, p.ft2 || 'lowpass', p.f2, p.Q2 || 0.7);
      node.connect(f2);
      node = f2;
    }
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(p.amp * vel, t + att);
    g.gain.setTargetAtTime(0, t + att, p.tau);
    node.connect(g).connect(out);
  }
  function dMetal(V, out, t, vel, p) {
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(p.amp * vel, t + 0.001);
    g.gain.setTargetAtTime(0, t + 0.001, p.tau);
    for (const fr of p.freqs) {
      const o = osc(V, 'sine', fq(V, fr), t);
      o.connect(g);
      o.stop(t + p.tau * 7);
    }
    g.connect(out);
  }
  function dClap(V, out, t, vel, p) {
    p = p || {};
    for (let i = 0; i < 3; i++) {
      dNoise(V, out, t + i * 0.011, vel * (i === 2 ? 1 : 0.8), {
        ft: 'bandpass', f: p.f || 1400, Q: 1.2, tau: i === 2 ? p.tau || 0.07 : 0.006, amp: p.amp || 0.6,
      });
    }
  }
  const tom = (f, tau, amp) => (V, o, t, v) => {
    dTone(V, o, t, v, { f0: f * 1.4, f1: f, sweep: 0.08, tau: tau || 0.18, amp: amp || 0.7 });
    dNoise(V, o, t, v, { ft: 'lowpass', f: 2000, tau: 0.02, amp: 0.08 });
  };
  const shakerHit = (V, o, t, v) => dNoise(V, o, t, v, { ft: 'bandpass', f: 7000, Q: 0.9, att: 0.012, tau: 0.03, amp: 0.2 });
  const rimHit = (V, o, t, v) => {
    dTone(V, o, t, v, { f0: 1700, f1: 1600, sweep: 0.01, tau: 0.018, amp: 0.35 });
    dNoise(V, o, t, v, { ft: 'bandpass', f: 3000, Q: 2, tau: 0.01, amp: 0.15 });
  };

  const KIT_STANDARD = {
    K: (V, o, t, v) => {
      dTone(V, o, t, v, { f0: 130, f1: 48, sweep: 0.07, tau: 0.13, amp: 1 });
      dNoise(V, o, t, v, { ft: 'highpass', f: 2500, tau: 0.004, amp: 0.25 });
    },
    S: (V, o, t, v) => {
      dTone(V, o, t, v, { type: 'triangle', f0: 200, f1: 170, sweep: 0.03, tau: 0.05, amp: 0.45 });
      dNoise(V, o, t, v, { ft: 'highpass', f: 1200, f2: 9000, tau: 0.08, amp: 0.55 });
    },
    H: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 7500, tau: 0.022, amp: 0.28 }),
    O: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 7000, tau: 0.16, amp: 0.22 }),
    C: (V, o, t, v) => {
      dNoise(V, o, t, v, { ft: 'highpass', f: 4200, tau: 0.65, amp: 0.25 });
      dNoise(V, o, t, v, { ft: 'bandpass', f: 6500, Q: 0.8, tau: 0.4, amp: 0.12 });
    },
    T: tom(200), M: tom(150), L: tom(110),
    P: (V, o, t, v) => dClap(V, o, t, v),
    W: rimHit,
    Z: shakerHit,
  };

  const KITS = {
    standard: { name: 'スタンダード', send: 0.12, level: 1, map: KIT_STANDARD },
    electro: {
      name: 'エレクトロ', send: 0.1, level: 0.65,
      map: {
        K: (V, o, t, v) => dTone(V, o, t, v, { f0: 95, f1: 42, sweep: 0.06, tau: 0.32, amp: 1, drive: 1.5 }),
        S: (V, o, t, v) => {
          dTone(V, o, t, v, { type: 'triangle', f0: 240, f1: 200, sweep: 0.02, tau: 0.04, amp: 0.35 });
          dNoise(V, o, t, v, { ft: 'highpass', f: 1800, tau: 0.09, amp: 0.5 });
        },
        P: (V, o, t, v) => dClap(V, o, t, v, { amp: 0.7 }),
        H: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 8500, tau: 0.018, amp: 0.3 }),
        O: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 8000, tau: 0.14, amp: 0.24 }),
        C: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 5000, tau: 0.6, amp: 0.25 }),
        T: (V, o, t, v) => dTone(V, o, t, v, { f0: 320, f1: 200, sweep: 0.12, tau: 0.22, amp: 0.7 }),
        M: (V, o, t, v) => dTone(V, o, t, v, { f0: 240, f1: 150, sweep: 0.12, tau: 0.22, amp: 0.7 }),
        L: (V, o, t, v) => dTone(V, o, t, v, { f0: 176, f1: 110, sweep: 0.12, tau: 0.22, amp: 0.7 }),
      },
    },
    lofi: {
      name: 'Lo-fi', send: 0.1, busLP: 4500, level: 1.33,
      map: {
        K: (V, o, t, v) => dTone(V, o, t, v, { f0: 110, f1: 50, sweep: 0.06, tau: 0.11, amp: 0.9 }),
        S: (V, o, t, v) => {
          dTone(V, o, t, v, { type: 'triangle', f0: 190, f1: 170, sweep: 0.03, tau: 0.04, amp: 0.3 });
          dNoise(V, o, t, v, { ft: 'bandpass', f: 1800, Q: 0.7, tau: 0.07, amp: 0.55 });
        },
        H: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'bandpass', f: 6500, Q: 0.9, tau: 0.02, amp: 0.2 }),
        O: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'bandpass', f: 6500, Q: 0.9, tau: 0.12, amp: 0.16 }),
      },
    },
    chip: {
      name: '8bit', send: 0.04, level: 1.5,
      map: {
        K: (V, o, t, v) => dTone(V, o, t, v, { type: 'triangle', f0: 260, f1: 45, sweep: 0.06, tau: 0.07, amp: 0.9 }),
        S: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 400, tau: 0.07, amp: 0.5 }),
        P: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 400, tau: 0.07, amp: 0.5 }),
        H: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 5000, tau: 0.018, amp: 0.3 }),
        Z: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 5000, tau: 0.018, amp: 0.25 }),
        O: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 5000, tau: 0.09, amp: 0.25 }),
        C: (V, o, t, v) => dNoise(V, o, t, v, { buf: 'chip', ft: 'highpass', f: 2500, tau: 0.3, amp: 0.3 }),
        T: (V, o, t, v) => dTone(V, o, t, v, { type: 'square', f0: 720, f1: 400, sweep: 0.08, tau: 0.08, amp: 0.22 }),
        M: (V, o, t, v) => dTone(V, o, t, v, { type: 'square', f0: 540, f1: 300, sweep: 0.08, tau: 0.08, amp: 0.22 }),
        L: (V, o, t, v) => dTone(V, o, t, v, { type: 'square', f0: 360, f1: 200, sweep: 0.08, tau: 0.08, amp: 0.22 }),
        W: (V, o, t, v) => dTone(V, o, t, v, { type: 'square', f0: 1200, f1: 1200, sweep: 0.01, tau: 0.012, amp: 0.18 }),
      },
    },
    taiko: {
      name: '和太鼓', send: 0.3, level: 0.58,
      map: {
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 110, f1: 58, sweep: 0.12, tau: 0.42, amp: 1 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 350, tau: 0.06, amp: 0.5 });
        },
        S: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 460, f1: 360, sweep: 0.025, tau: 0.06, amp: 0.45 });
          dNoise(V, o, t, v, { ft: 'bandpass', f: 1800, Q: 1, tau: 0.02, amp: 0.25 });
        },
        H: (V, o, t, v) => dMetal(V, o, t, v, { freqs: [1650, 2420, 3610], tau: 0.09, amp: 0.16 }),
        O: (V, o, t, v) => dMetal(V, o, t, v, { freqs: [1650, 2420, 3610], tau: 0.3, amp: 0.14 }),
        W: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 900, f1: 850, sweep: 0.01, tau: 0.02, amp: 0.35 });
          dNoise(V, o, t, v, { ft: 'bandpass', f: 2500, Q: 2, tau: 0.01, amp: 0.12 });
        },
        T: (V, o, t, v) => dTone(V, o, t, v, { f0: 285, f1: 190, sweep: 0.1, tau: 0.25, amp: 0.75 }),
        M: (V, o, t, v) => dTone(V, o, t, v, { f0: 225, f1: 150, sweep: 0.1, tau: 0.28, amp: 0.8 }),
        L: (V, o, t, v) => dTone(V, o, t, v, { f0: 180, f1: 120, sweep: 0.1, tau: 0.32, amp: 0.85 }),
        C: (V, o, t, v) => {
          dMetal(V, o, t, v, { freqs: [820, 1240, 1910, 2770], tau: 0.5, amp: 0.1 });
          dNoise(V, o, t, v, { ft: 'highpass', f: 5000, tau: 0.4, amp: 0.1 });
        },
      },
    },
    orchestral: {
      name: 'オーケストラ', send: 0.35, level: 0.64, tails: { H: 3.5, O: 6.6 },
      map: {
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 72, f1: 48, sweep: 0.08, tau: 0.4, amp: 0.9 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 220, tau: 0.12, amp: 0.4 });
        },
        S: (V, o, t, v) => {
          dTone(V, o, t, v, { type: 'triangle', f0: 210, f1: 190, sweep: 0.02, tau: 0.04, amp: 0.25 });
          dNoise(V, o, t, v, { ft: 'highpass', f: 1500, f2: 8000, tau: 0.11, amp: 0.5 });
        },
        L: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 96, f1: 88, sweep: 0.15, tau: 0.6, amp: 0.8 });
          dTone(V, o, t, v, { f0: 144, f1: 132, sweep: 0.15, tau: 0.35, amp: 0.25 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 400, tau: 0.04, amp: 0.2 });
        },
        T: tom(180, 0.22), M: tom(140, 0.24),
        C: (V, o, t, v) => {
          dNoise(V, o, t, v, { ft: 'highpass', f: 3500, tau: 1.0, amp: 0.25 });
          dNoise(V, o, t, v, { ft: 'bandpass', f: 5000, Q: 0.8, tau: 0.6, amp: 0.12 });
        },
        H: (V, o, t, v) => dMetal(V, o, t, v, { freqs: [4200, 6310, 9050], tau: 0.45, amp: 0.05 }),
        O: (V, o, t, v) => dMetal(V, o, t, v, { freqs: [4200, 6310, 9050], tau: 0.9, amp: 0.05 }),
      },
    },
    light: {
      name: 'パーカッション', send: 0.15, level: 1.5,
      map: {
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 120, f1: 75, sweep: 0.04, tau: 0.11, amp: 0.75 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 700, tau: 0.03, amp: 0.3 });
        },
        S: (V, o, t, v) => {
          dNoise(V, o, t, v, { ft: 'bandpass', f: 2400, Q: 0.8, tau: 0.05, amp: 0.45 });
          dTone(V, o, t, v, { f0: 320, f1: 280, sweep: 0.02, tau: 0.03, amp: 0.2 });
        },
        H: shakerHit,
        O: (V, o, t, v) => {
          dNoise(V, o, t, v, { ft: 'highpass', f: 6500, tau: 0.12, amp: 0.18 });
          dMetal(V, o, t, v, { freqs: [5100, 7300], tau: 0.1, amp: 0.04 });
        },
        C: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'highpass', f: 4500, tau: 0.5, amp: 0.15 }),
        T: (V, o, t, v) => dTone(V, o, t, v, { f0: 380, f1: 330, sweep: 0.03, tau: 0.12, amp: 0.55 }),
        M: (V, o, t, v) => dTone(V, o, t, v, { f0: 300, f1: 260, sweep: 0.03, tau: 0.12, amp: 0.55 }),
        L: (V, o, t, v) => dTone(V, o, t, v, { f0: 230, f1: 200, sweep: 0.03, tau: 0.14, amp: 0.55 }),
        P: (V, o, t, v) => dClap(V, o, t, v, { amp: 0.45 }),
        W: (V, o, t, v) => dTone(V, o, t, v, { f0: 1250, f1: 1200, sweep: 0.01, tau: 0.03, amp: 0.4 }),
      },
    },
    brush: {
      name: 'ジャズブラシ', send: 0.18, level: 1.6, tails: { H: 3.6, C: 6.5 },
      map: {
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 90, f1: 55, sweep: 0.05, tau: 0.12, amp: 0.6 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 500, tau: 0.02, amp: 0.15 });
        },
        S: brushSnare,
        P: brushSnare,
        // ライドシンバル（「チーン、チキ」）
        H: (V, o, t, v) => {
          dMetal(V, o, t, v, { freqs: [3150, 4430, 5710, 7180], tau: 0.5, amp: 0.035 });
          dNoise(V, o, t, v, { ft: 'highpass', f: 7000, tau: 0.22, amp: 0.07 });
        },
        // ハイハットを足で閉じる音
        O: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'bandpass', f: 8000, Q: 1, att: 0.003, tau: 0.02, amp: 0.2 }),
        C: (V, o, t, v) => {
          dNoise(V, o, t, v, { ft: 'highpass', f: 4000, tau: 0.9, amp: 0.16 });
          dMetal(V, o, t, v, { freqs: [3150, 4430, 5710], tau: 0.9, amp: 0.03 });
        },
        T: tom(190, 0.2, 0.5), M: tom(150, 0.22, 0.5), L: tom(110, 0.25, 0.55),
        W: rimHit,
        Z: (V, o, t, v) => dNoise(V, o, t, v, { ft: 'bandpass', f: 5000, Q: 0.5, att: 0.05, tau: 0.12, amp: 0.15 }),
      },
    },
    sleigh: {
      name: 'クリスマスの鈴', send: 0.18, level: 1.48, tails: { O: 1.5 },
      map: {
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 120, f1: 75, sweep: 0.04, tau: 0.11, amp: 0.75 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 700, tau: 0.03, amp: 0.3 });
        },
        S: (V, o, t, v) => {
          dNoise(V, o, t, v, { ft: 'bandpass', f: 2400, Q: 0.8, tau: 0.05, amp: 0.45 });
          dTone(V, o, t, v, { f0: 320, f1: 280, sweep: 0.02, tau: 0.03, amp: 0.2 });
        },
        P: (V, o, t, v) => dClap(V, o, t, v, { amp: 0.45 }),
        H: (V, o, t, v) => jingleBells(V, o, t, v, 0.06),
        Z: (V, o, t, v) => jingleBells(V, o, t, v, 0.06),
        O: (V, o, t, v) => jingleBells(V, o, t, v, 0.2),
        C: (V, o, t, v) => {
          jingleBells(V, o, t, v, 0.3);
          dNoise(V, o, t, v, { ft: 'highpass', f: 4500, tau: 0.5, amp: 0.12 });
        },
        W: (V, o, t, v) => dTone(V, o, t, v, { f0: 1250, f1: 1200, sweep: 0.01, tau: 0.03, amp: 0.4 }),
        T: (V, o, t, v) => dTone(V, o, t, v, { f0: 380, f1: 330, sweep: 0.03, tau: 0.12, amp: 0.55 }),
        M: (V, o, t, v) => dTone(V, o, t, v, { f0: 300, f1: 260, sweep: 0.03, tau: 0.12, amp: 0.55 }),
        L: (V, o, t, v) => dTone(V, o, t, v, { f0: 230, f1: 200, sweep: 0.03, tau: 0.14, amp: 0.55 }),
      },
    },
    folk: {
      name: '民族打楽器', send: 0.2, level: 0.88,
      map: {
        // 大きな太鼓（ボンボ／ボードラン）
        K: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 120, f1: 68, sweep: 0.06, tau: 0.22, amp: 0.9 });
          dNoise(V, o, t, v, { ft: 'lowpass', f: 900, tau: 0.03, amp: 0.3 });
        },
        S: (V, o, t, v) => {
          dTone(V, o, t, v, { f0: 330, f1: 260, sweep: 0.02, tau: 0.06, amp: 0.4 });
          dNoise(V, o, t, v, { ft: 'bandpass', f: 1800, Q: 1, tau: 0.04, amp: 0.3 });
        },
        P: (V, o, t, v) => dClap(V, o, t, v, { amp: 0.45, f: 1200 }),
        // 木の実やひづめを束ねたガラガラ（チャフチャス）
        H: (V, o, t, v) => rattle(V, o, t, v, 4, 0.18),
        O: (V, o, t, v) => rattle(V, o, t, v, 9, 0.16),
        Z: shakerHit,
        W: (V, o, t, v) => dTone(V, o, t, v, { f0: 1100, f1: 1050, sweep: 0.01, tau: 0.02, amp: 0.35 }),
        T: tom(220, 0.2), M: tom(170, 0.22), L: tom(120, 0.3),
        C: (V, o, t, v) => {
          rattle(V, o, t, v, 14, 0.18);
          dTone(V, o, t, v, { f0: 100, f1: 60, sweep: 0.08, tau: 0.35, amp: 0.8 });
        },
      },
    },
  };

  function brushSnare(V, o, t, v) {
    dNoise(V, o, t, v, { ft: 'bandpass', f: 3000, Q: 0.6, att: 0.004, tau: 0.09, amp: 0.45 });
    dNoise(V, o, t, v, { ft: 'highpass', f: 6000, att: 0.02, tau: 0.15, amp: 0.15 });
  }
  /** 鈴（スレイベル）：小さな鈴がわずかにずれて鳴る */
  function jingleBells(V, o, t, v, tau) {
    for (let i = 0; i < 3; i++) {
      const f = 4800 + V.rng.next() * 3000;
      dMetal(V, o, t + i * 0.008 + V.rng.next() * 0.004, v * (1 - i * 0.2), { freqs: [f, f * 1.37, f * 1.81], tau: tau + i * 0.01, amp: 0.045 });
    }
    dNoise(V, o, t, v, { ft: 'highpass', f: 6500, att: 0.01, tau: tau * 1.4, amp: 0.12 });
  }
  function rattle(V, o, t, v, n, amp) {
    for (let i = 0; i < n; i++) {
      dNoise(V, o, t + i * 0.007 + V.rng.next() * 0.005, v * (1 - i / (n + 2)), { ft: 'bandpass', f: 3500 + V.rng.next() * 2500, Q: 2, tau: 0.008, amp: amp });
    }
  }

  // ---------------------------------------------------------------- アクセント音（ときどき鳴る効果音）
  /** 和音の音から、指定の範囲にある高さ（MIDI番号）を選ぶ */
  function tonesIn(pcs, lo, hi) {
    const list = [];
    const set = pcs && pcs.length ? pcs : [0, 4, 7];
    for (let m = lo; m <= hi; m++) if (set.indexOf(((m % 12) + 12) % 12) >= 0) list.push(m);
    return list.length ? list : [lo];
  }
  function blip(V, out, type, f, t, d, amp) {
    const o = osc(V, type, f, t);
    const g = gain(V);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.003);
    g.gain.setValueAtTime(amp, t + d);
    g.gain.linearRampToValueAtTime(0, t + d + 0.01);
    o.connect(g).connect(out);
    o.stop(t + d + 0.02);
    return o;
  }

  const ACCENTS = {
    spring: {
      level: 0.72,
      name: 'ばね',
      play(V, out, e) {
        const t = e.time, f0 = 170 + V.rng.next() * 80;
        const o = osc(V, 'triangle', f0, t, true);
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f0 * 1.7, t + 0.6);
        const l = osc(V, 'sine', 10 + V.rng.next() * 3, t);
        const lg = gain(V);
        lg.gain.setValueAtTime(f0 * 0.45, t);
        lg.gain.setTargetAtTime(0, t, 0.25);
        l.connect(lg).connect(o.frequency);
        const g = gain(V);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5 * e.vel, t + 0.005);
        g.gain.setTargetAtTime(0, t + 0.005, 0.22);
        const lp = filt(V, 'lowpass', 2500, 1);
        o.connect(lp).connect(g).connect(out);
        dNoise(V, out, t, e.vel, { ft: 'lowpass', f: 600, tau: 0.02, amp: 0.3 });
        return stopAll([o, l], t + 1.4);
      },
    },
    slide: {
      level: 0.79,
      name: 'スライドホイッスル',
      play(V, out, e) {
        const t = e.time, d = 0.5;
        const up = e.dir ? e.dir === 'up' : V.rng.chance(0.5);
        const f1 = up ? 520 : 1500, f2 = up ? 1500 : 450;
        const o1 = osc(V, 'sine', f1, t), o2 = osc(V, 'triangle', f1, t);
        [o1, o2].forEach((o) => {
          o.frequency.setValueAtTime(f1, t);
          o.frequency.exponentialRampToValueAtTime(f2, t + d);
        });
        const l = osc(V, 'sine', 5.5, t);
        const lg = gain(V, 18);
        l.connect(lg);
        lg.connect(o1.detune);
        lg.connect(o2.detune);
        const g = gain(V);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.3 * e.vel, t + 0.03);
        g.gain.setValueAtTime(0.3 * e.vel, t + d);
        g.gain.setTargetAtTime(0, t + d, 0.04);
        const g2 = gain(V, 0.15);
        o1.connect(g);
        o2.connect(g2).connect(g);
        breath(V, g, t, t + d, 2200, 1, 0.12, 0.04);
        g.connect(out);
        return stopAll([o1, o2, l], t + d + 0.3);
      },
    },
    whistle: {
      level: 1.19,
      name: 'ホイッスル',
      play(V, out, e) {
        const t = e.time;
        const pats = [[[0, 0.12]], [[0, 0.1], [0.18, 0.1]], [[0, 0.45]]];
        const pat = pats[Math.floor(V.rng.next() * pats.length)];
        const f = 2900 + V.rng.next() * 300;
        let end = t;
        for (const [st, d] of pat) {
          const tt = t + st;
          const o = osc(V, 'sine', f, tt, true);
          const l = osc(V, 'square', 36, tt);
          const lg = gain(V, f * 0.03); // 笛の中の玉が転がる「ビリビリ」
          l.connect(lg).connect(o.frequency);
          const g = gain(V);
          g.gain.setValueAtTime(0, tt);
          g.gain.linearRampToValueAtTime(0.22 * e.vel, tt + 0.008);
          g.gain.setValueAtTime(0.22 * e.vel, tt + d);
          g.gain.linearRampToValueAtTime(0, tt + d + 0.02);
          o.connect(g).connect(out);
          dNoise(V, out, tt, e.vel, { ft: 'bandpass', f: f, Q: 3, att: 0.01, tau: d / 2, amp: 0.1 });
          stopAll([o, l], tt + d + 0.05);
          end = tt + d + 0.05;
        }
        return end;
      },
    },
    birds: {
      level: 2.66,
      name: '小鳥のさえずり',
      play(V, out, e) {
        const t = e.time;
        const o = osc(V, 'sine', 4000, t, true);
        const g = gain(V, 0);
        const type = Math.floor(V.rng.next() * 3);
        const n = 2 + Math.floor(V.rng.next() * 5);
        let tt = t;
        const base = 3200 + V.rng.next() * 1500;
        for (let i = 0; i < (type === 2 ? n * 3 : n); i++) {
          let f1, f2, len;
          if (type === 0) { f1 = base * (1 + V.rng.next() * 0.2); f2 = f1 * 0.6; len = 0.05 + V.rng.next() * 0.04; }
          else if (type === 1) { f1 = base * 0.7; f2 = base * (1.1 + V.rng.next() * 0.2); len = 0.06 + V.rng.next() * 0.03; }
          else { f1 = base; f2 = base * 0.92; len = 0.022; }
          o.frequency.setValueAtTime(f1, tt);
          o.frequency.exponentialRampToValueAtTime(f2, tt + len);
          g.gain.setValueAtTime(0, tt);
          g.gain.linearRampToValueAtTime(0.18 * e.vel, tt + 0.006);
          g.gain.linearRampToValueAtTime(0, tt + len);
          tt += len + (type === 2 ? 0.012 : 0.04 + V.rng.next() * 0.05);
        }
        o.connect(g).connect(out);
        o.stop(tt + 0.05);
        return tt + 0.05;
      },
    },
    cuckoo: {
      level: 0.79,
      name: 'カッコウ',
      play(V, out, e) {
        const tones = tonesIn(e.pcs, 74, 82);
        const m1 = tones[tones.length - 1];
        const lower = tones.filter((m) => m <= m1 - 3 && m >= m1 - 5);
        const m2 = lower.length ? lower[lower.length - 1] : m1 - 4;
        const calls = V.rng.chance(0.4) ? 2 : 1;
        let end = e.time;
        for (let c = 0; c < calls; c++) {
          [[m1, 0], [m2, 0.3]].forEach(([m, dt]) => {
            const tt = e.time + c * 0.85 + dt, f = mtof(m);
            const o = osc(V, 'sine', f, tt), o2 = osc(V, 'sine', f * 2, tt);
            o.detune.setValueAtTime(0, tt + 0.15);
            o.detune.linearRampToValueAtTime(-35, tt + 0.24);
            const g = gain(V);
            g.gain.setValueAtTime(0, tt);
            g.gain.linearRampToValueAtTime(0.26 * e.vel, tt + 0.025);
            g.gain.setValueAtTime(0.26 * e.vel, tt + 0.18);
            g.gain.linearRampToValueAtTime(0, tt + 0.25);
            const g2 = gain(V, 0.05);
            o.connect(g);
            o2.connect(g2).connect(g);
            g.connect(out);
            stopAll([o, o2], tt + 0.27);
            end = tt + 0.3;
          });
        }
        return end;
      },
    },
    sparkle: {
      level: 2.57,
      name: 'キラキラ',
      play(V, out, e) {
        const tones = tonesIn(e.pcs, 84, 103);
        const n = Math.min(tones.length, 6 + Math.floor(V.rng.next() * 3));
        let end = e.time;
        for (let i = 0; i < n; i++) {
          const tt = e.time + i * 0.045, f = mtof(tones[i]);
          const o = osc(V, 'sine', f, tt), o2 = osc(V, 'sine', fq(V, f * 2.76), tt);
          const g = gain(V);
          envPerc(g.gain, tt, 0.05, 0.09 * e.vel * (1 - i * 0.06), 0.002, 0.35, 0.3);
          const g2 = gain(V, 0.25);
          o.connect(g);
          o2.connect(g2).connect(g);
          g.connect(out);
          stopAll([o, o2], tt + 1.6);
          end = tt + 1.6;
        }
        return end;
      },
    },
    pop: {
      level: 0.79,
      name: 'ポンッ',
      play(V, out, e) {
        const t = e.time;
        const f = 240 + V.rng.next() * 80;
        const o = osc(V, 'sine', f, t, true);
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 3, t + 0.04);
        const g = gain(V);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5 * e.vel, t + 0.002);
        g.gain.setTargetAtTime(0, t + 0.002, 0.05);
        o.connect(g).connect(out);
        dNoise(V, out, t, e.vel, { ft: 'bandpass', f: 1500, Q: 1, tau: 0.006, amp: 0.25 });
        o.stop(t + 0.4);
        return t + 0.4;
      },
    },
    windchime: {
      level: 2.34,
      name: 'ウィンドチャイム',
      play(V, out, e) {
        const tones = tonesIn(e.pcs, 86, 100);
        const n = 5 + Math.floor(V.rng.next() * 5);
        let tt = e.time, end = e.time;
        for (let i = 0; i < n; i++) {
          const f = mtof(tones[Math.floor(V.rng.next() * tones.length)]);
          const k = 0.8 + V.rng.next() * 0.4;
          const amp = 0.07 * e.vel * (0.6 + V.rng.next() * 0.4);
          [[1, 1, 2.0], [2.76, 0.35, 0.8], [5.4, 0.15, 0.3]].forEach(([r, a, tau]) => {
            const o = osc(V, 'sine', fq(V, f * r), tt);
            const g = gain(V);
            envPerc(g.gain, tt, 0.05, amp * a, 0.001, tau * k, tau * k);
            o.connect(g).connect(out);
            o.stop(tt + tau * k * 7);
          });
          end = tt + 2.0 * k * 7;
          tt += 0.05 + V.rng.next() * 0.17;
        }
        return end;
      },
    },
    sleigh: {
      level: 2.07,
      name: '鈴',
      play(V, out, e) {
        const shakes = V.rng.chance(0.5) ? 2 : 4;
        for (let i = 0; i < shakes; i++) jingleBells(V, out, e.time + i * 0.16, e.vel * (i % 2 ? 0.8 : 1), 0.12);
        return e.time + shakes * 0.16 + 1;
      },
    },
    ghost: {
      level: 1.24,
      name: 'おばけ',
      play(V, out, e) {
        const t = e.time;
        const o = osc(V, 'sine', 1000, t);
        o.frequency.setValueAtTime(1000, t);
        o.frequency.exponentialRampToValueAtTime(380, t + 1.1);
        const l = osc(V, 'sine', 6, t);
        const lg = gain(V, 45);
        l.connect(lg).connect(o.detune);
        const g = gain(V);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.2 * e.vel, t + 0.3);
        g.gain.setValueAtTime(0.2 * e.vel, t + 0.9);
        g.gain.linearRampToValueAtTime(0, t + 1.4);
        o.connect(g).connect(out);
        // 「ドロドロ」：低い太鼓のロール
        const nz = noiseSrc(V, 'white', t, 1.8);
        const lp = filt(V, 'lowpass', 170, 1);
        const am = gain(V, 0.5);
        const l2 = osc(V, 'sine', 13, t);
        const l2g = gain(V, 0.5);
        l2.connect(l2g).connect(am.gain);
        const g2 = gain(V);
        g2.gain.setValueAtTime(0, t + 0.2);
        g2.gain.linearRampToValueAtTime(0.9 * e.vel, t + 0.7);
        g2.gain.linearRampToValueAtTime(0, t + 1.7);
        nz.connect(lp).connect(am).connect(g2).connect(out);
        return stopAll([o, l, l2], t + 1.8);
      },
    },
    hyoshigi: {
      level: 0.84,
      name: '拍子木',
      play(V, out, e) {
        const pats = [[0], [0, 0.3], [0, 0.18]];
        const pat = pats[Math.floor(V.rng.next() * pats.length)];
        for (const dt of pat) {
          const tt = e.time + dt;
          dTone(V, out, tt, e.vel, { f0: 2300, f1: 2200, sweep: 0.01, tau: 0.035, amp: 0.5 });
          dTone(V, out, tt, e.vel, { f0: 3500, f1: 3450, sweep: 0.01, tau: 0.02, amp: 0.2 });
          dNoise(V, out, tt, e.vel, { ft: 'bandpass', f: 3000, Q: 3, tau: 0.012, amp: 0.25 });
        }
        return e.time + pat[pat.length - 1] + 0.5;
      },
    },
    blip: {
      level: 3.13,
      name: 'ピコッ',
      play(V, out, e) {
        const tones = tonesIn(e.pcs, 84, 98);
        const n = 2 + Math.floor(V.rng.next() * 2);
        const st = Math.floor(V.rng.next() * Math.max(1, tones.length - n));
        let tt = e.time;
        for (let i = 0; i < n; i++) {
          const last = i === n - 1;
          blip(V, out, 'square', mtof(tones[Math.min(tones.length - 1, st + i)]), tt, last ? 0.1 : 0.05, 0.07 * e.vel);
          tt += last ? 0.1 : 0.05;
        }
        return tt + 0.05;
      },
    },
    whoosh: {
      level: 1.46,
      name: '風',
      pre: 0.45, // 拍の頭で一番大きくなるよう、少し前から鳴らし始める
      play(V, out, e) {
        const t = e.time, pk = t + 0.45;
        const nz = noiseSrc(V, 'white', t, 1.1);
        const bp = filt(V, 'bandpass', 300, 1.5);
        bp.frequency.setValueAtTime(300, t);
        bp.frequency.exponentialRampToValueAtTime(fq(V, 3500), pk);
        bp.frequency.exponentialRampToValueAtTime(fq(V, 1500), pk + 0.5);
        const g = gain(V);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.6 * e.vel, pk);
        g.gain.setTargetAtTime(0, pk, 0.12);
        nz.connect(bp).connect(g).connect(out);
        return t + 1.1;
      },
    },
  };

  const DRUM_PAN = { H: 0.25, O: 0.25, Z: -0.3, W: -0.2, T: -0.25, M: 0.05, L: 0.3, C: -0.15, P: 0.05 };

  function playDrum(V, outs, kitId, k, t, vel) {
    const kit = KITS[kitId] || KITS.standard;
    const fn = kit.map[k] || KIT_STANDARD[k];
    if (fn) fn(V, outs(k), t, vel);
  }

  // ---------------------------------------------------------------- 音源の準備
  function makeVoiceEnv(ctx, seed) {
    const sr = ctx.sampleRate;
    const V = { ctx: ctx, sr: sr, nyq: sr / 2, seed: seed, waves: {}, cache: {}, vib: null, state: {} };
    V.rng = BGM.Rng.from('voice', seed);
    const rng = BGM.Rng.from('noise', seed);
    const len = Math.floor(sr * 2);
    const white = ctx.createBuffer(1, len, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = rng.next() * 2 - 1;
    // レトロゲーム機風のザラついたノイズ
    const chip = ctx.createBuffer(1, len, sr);
    const c = chip.getChannelData(0);
    let lfsr = 1, hold = 0, v = 1;
    const period = Math.max(1, Math.round(sr / 22000));
    for (let i = 0; i < len; i++) {
      if (hold-- <= 0) {
        const bit = (lfsr ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        v = lfsr & 1 ? 1 : -1;
        hold = period;
      }
      c[i] = v;
    }
    V.noise = { white: white, chip: chip };
    return V;
  }

  // 楽器ごとの音量補正。同じ強さで弾いたときの大きさがそろうよう、実際に測って決めた値。
  // 数値ならすべての役割で共通、オブジェクトなら { _: 共通, bass: ベースのとき } のように役割別。
  const LEVELS = {
    musicbox: 0.85, epiano: 0.88, piano: 0.91, triangle8: { _: 0.92, bass: 1.4 }, marimba: 0.97,
    flute: 1, bell: 1, shakuhachi: 1.03, whistle: 1.24, harp: 1.5, guitar: 2.09, choir: 2.32,
    brass: 2.34, organ: { _: 2.48, bass: 4 }, synthLead: 2.63, koto: 2.66, square: 3.13,
    strings: { _: 3.63, bass: 5.5 }, pulse12: 4.79, pad: 2.5,
    woodBass: 0.76, subBass: 0.9, eBass: 1.1, tuba: 1.27, synthBass: 1.84,
    eGuitar: 1.17, shamisen: 2.26, bird: 1.6, sax: 1.55, vibraphone: 0.92, fiddle: 2.6, tinWhistle: 1.06,
    accordion: 3.05, theremin: 1.13, harpsichord: 3.13, quena: 1.07, panFlute: 1.17, charango: { _: 3.05, chords: 3.5 },
    celesta: 0.97, pizz: { _: 2.45, bass: 5.5 },
  };
  function levelFor(inst, role) {
    const L = LEVELS[inst.id];
    if (L === undefined) return 1;
    if (typeof L === 'number') return L;
    return L[role] !== undefined ? L[role] : L._;
  }

  function shiftFor(inst, role) {
    if (typeof inst.shift === 'number') return inst.shift;
    return (inst.shift && inst.shift[role]) || 0;
  }

  BGM.INSTRUMENTS = INST;
  BGM.KITS = KITS;
  BGM.ACCENTS = ACCENTS;
  BGM.DRUM_PAN = DRUM_PAN;
  BGM.playDrum = playDrum;
  BGM.makeVoiceEnv = makeVoiceEnv;
  BGM.instShift = shiftFor;
  BGM.instLevel = levelFor;
  BGM.mtof = mtof;
})(typeof window !== 'undefined' ? window : globalThis);
