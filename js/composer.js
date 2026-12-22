/*
 * 作曲エンジン
 *
 * メロディは「曲番号（乱数の種）」と一般的な音楽理論のルール
 * （強拍にはコードの音を置く・順次進行を多めに・跳躍の後は反対に戻る・フレーズの終わりは主音へ…）
 * から毎回その場で作り出します。既存曲のメロディを保存・参照する仕組みはありません。
 *
 * 内部の時間単位: step = 16分音符（1小節 = 16 step）。最後に拍（beat）に変換します。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;
  const T = BGM.theory;
  const Rng = BGM.Rng;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ================================================================ 共通部品

  /** スウィング（跳ねたリズム）を考慮して step → 拍 に変換する関数を作る */
  function makeSwing(swing, unit) {
    if (!swing) return (s) => s / 4;
    if (unit === 16) {
      const sw = swing / 3;
      return (s) => {
        const pair = Math.floor(s / 2);
        const r = s - pair * 2;
        const m = r <= 1 ? r * (1 + sw) : 1 + sw + (r - 1) * (1 - sw);
        return (pair * 2 + m) / 4;
      };
    }
    const sw = (swing * 2) / 3;
    return (s) => {
      const beat = Math.floor(s / 4);
      const r = s - beat * 4;
      const m = r <= 2 ? (r * (2 + sw)) / 2 : 2 + sw + ((r - 2) * (2 - sw)) / 2;
      return beat + m / 4;
    };
  }

  function chordIndex(chords) {
    return function (s) {
      let lo = 0, hi = chords.length - 1, ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (chords[mid].s <= s) { ans = mid; lo = mid + 1; } else hi = mid - 1;
      }
      return chords[ans];
    };
  }

  function buildChords(prog, bars, cpb, key, startStep) {
    const per = 16 / cpb;
    const end = startStep + bars * 16;
    const out = [];
    for (let i = 0, s = startStep; s < end; i++, s += per) {
      out.push(T.realizeChord(prog[i % prog.length], key, s, Math.min(per, end - s)));
    }
    return out;
  }

  function nearestOf(list, m) {
    let best = list[0], bd = Infinity;
    for (const x of list) {
      const d = Math.abs(x - m);
      if (d < bd) { bd = d; best = x; }
    }
    return best;
  }

  /** 和音の積み方を、前の和音とのつながりを考えながら決める（同じコードには同じ積み方） */
  function makeVoicer(lo, hi, opts) {
    let prev = null;
    const cache = new Map();
    return (ch) => {
      if (cache.has(ch)) return cache.get(ch);
      const v = T.voiceChord(ch.pcs, prev, lo, hi, opts);
      prev = v;
      cache.set(ch, v);
      return v;
    };
  }

  /** ギター風：一番下に根音、その上に和音 */
  function makeGuitarVoicer() {
    let prevRoot = 45;
    const upper = makeVoicer(52, 67, { maxSpan: 12 });
    const cache = new Map();
    return (ch) => {
      if (cache.has(ch)) return cache.get(ch);
      const roots = T.pitchesInRange([ch.rootPc], 40, 52);
      const r = nearestOf(roots, prevRoot);
      prevRoot = r;
      const up = upper(ch).filter((m) => m > r + 4);
      const v = [r, r + ch.fifth].concat(up).filter((m, i, a) => a.indexOf(m) === i).sort((a, b) => a - b);
      cache.set(ch, v);
      return v;
    };
  }

  /** ピアノの分散和音用：広い積み方（根音・5度・オクターブ・10度…） */
  function makeWideVoicer() {
    let prevRoot = 45;
    const cache = new Map();
    return (ch) => {
      if (cache.has(ch)) return cache.get(ch);
      const r = nearestOf(T.pitchesInRange([ch.rootPc], 40, 51), prevRoot);
      prevRoot = r;
      const third = ch.third === null ? 4 : ch.third;
      const v = [r, r + ch.fifth, r + 12, r + 12 + third, r + 12 + ch.fifth, ch.seventh !== null ? r + 12 + ch.seventh : r + 24];
      cache.set(ch, v);
      return v;
    };
  }

  // ================================================================ メロディ

  // 半小節（8 step）ぶんのリズムの部品。正の数 = 音符の長さ、負の数 = 休符
  // w は [まばら, ふつう, 細かい] のときの出やすさ
  const HALF = [
    { p: [8], w: [4, 1, 0] },
    { p: [4, 4], w: [4, 3, 1] },
    { p: [6, 2], w: [2, 3, 1] },
    { p: [2, 2, 4], w: [1, 3, 2] },
    { p: [4, 2, 2], w: [1, 3, 2] },
    { p: [2, 2, 2, 2], w: [0, 2, 3] },
    { p: [2, 4, 2], w: [1, 2, 2] },
    { p: [3, 3, 2], w: [0, 1, 2] },
    { p: [-2, 2, 4], w: [1, 1, 1] },
    { p: [4, -4], w: [2, 1, 0] },
    { p: [-4, 4], w: [1, 0, 0] },
    { p: [2, 2, 2, -2], w: [0, 1, 2] },
    { p: [1, 1, 2, 2, 2], w: [0, 0, 2] },
    { p: [2, 1, 1, 2, 2], w: [0, 1, 2] },
    { p: [1, 1, 1, 1, 2, 2], w: [0, 0, 1] },
    { p: [2, -2, 2, 2], w: [0, 1, 1] },
  ];
  function cellWeight(c, d) {
    if (d <= 0.5) {
      const k = d / 0.5;
      return c.w[0] * (1 - k) + c.w[1] * k;
    }
    const k = (d - 0.5) / 0.5;
    return c.w[1] * (1 - k) + c.w[2] * k;
  }
  function genHalf(rng, d) { return rng.weighted(HALF, (c) => cellWeight(c, d)).p; }
  function toEvents(cells) {
    const ev = [];
    let s = 0;
    for (const cell of cells) {
      for (const x of cell) {
        if (x > 0) ev.push({ s: s, len: x });
        s += Math.abs(x);
      }
    }
    return ev;
  }
  function genBarRhythm(rng, d) {
    let ev;
    do { ev = toEvents([genHalf(rng, d), genHalf(rng, d)]); } while (!ev.length);
    return ev;
  }
  function varyRhythm(rng, r, d) {
    return r.filter((e) => e.s < 8).concat(toEvents([[-8], genHalf(rng, d)]));
  }
  function cadenceRhythm(rng, d, final) {
    const second = final ? [8] : rng.pick([[8], [8], [4, -4]]);
    return toEvents([genHalf(rng, d * 0.8), second]);
  }

  function makeMelCtx(o) {
    const poolCache = new Map(), toneCache = new Map();
    return {
      chordAt: o.chordAt,
      key: o.key,
      lo: o.lo,
      hi: o.hi,
      center: (o.lo + o.hi) / 2,
      half: (o.hi - o.lo) / 2,
      leap: o.leap === undefined ? 0.25 : o.leap,
      basePool: T.pitchesInRange(o.scale, o.lo - 12, o.hi + 12),
      pool(ch) {
        if (!poolCache.has(ch)) poolCache.set(ch, T.pitchesInRange(T.adaptScale(o.scale, ch.pcs), o.lo, o.hi));
        return poolCache.get(ch);
      },
      tones(ch) {
        if (!toneCache.has(ch)) toneCache.set(ch, T.pitchesInRange(ch.pcs, o.lo, o.hi));
        return toneCache.get(ch);
      },
    };
  }

  function stepInPool(pool, from, steps) {
    if (!pool.length) return from;
    const idx = T.nearestIndex(pool, from);
    if (steps === 0) return pool[idx];
    if (pool[idx] !== from) {
      if (steps > 0 && pool[idx] > from) steps -= 1;
      else if (steps < 0 && pool[idx] < from) steps += 1;
    }
    let j = idx + steps;
    if (j < 0 || j >= pool.length) j = idx - steps; // 音域の端では折り返す
    return pool[clamp(j, 0, pool.length - 1)];
  }

  function snapTone(tones, m, rng, avoid) {
    let best = [], bd = Infinity;
    for (const t of tones) {
      if (t === avoid) continue;
      const d = Math.abs(t - m);
      if (d < bd) { bd = d; best = [t]; } else if (d === bd) best.push(t);
    }
    if (!best.length) return m;
    return best.length > 1 ? rng.pick(best) : best[0];
  }

  function chooseMove(rng, bias, leap, st) {
    // 大きく跳んだ後は、反対方向へ少し戻ると自然に聞こえる
    if (Math.abs(st.lastMove) >= 3) return -Math.sign(st.lastMove) * (rng.chance(0.75) ? 1 : 2);
    const r = rng.next();
    let mag;
    if (r < 0.1) mag = 0;
    else if (r < 0.72 - leap * 0.35) mag = 1;
    else if (r < 0.9 - leap * 0.1) mag = 2;
    else mag = rng.int(3, 4);
    const up = rng.next() < 0.5 + bias * 0.5;
    return up ? mag : -mag;
  }

  function genBar(ctx, rng, rhythm, b, st, kind) {
    const out = [];
    const barS = b * 16;
    rhythm.forEach((ev, i) => {
      const s = barS + ev.s;
      const ch = ctx.chordAt(s);
      const pool = ctx.pool(ch), tones = ctx.tones(ch);
      const last = i === rhythm.length - 1;
      const cad = last && (kind === 'cad' || kind === 'cadFinal');
      const strong = ev.s % 8 === 0 || (ev.len >= 4 && ev.s % 4 === 0) || cad;
      let m;
      if (st.prev === null) {
        m = nearestOf(tones, ctx.center + rng.int(-2, 4));
      } else {
        const pos = ((b % 4) * 16 + ev.s) / 64; // 4小節フレーズの中での位置
        let bias = pos < 0.55 ? 0.3 : -0.4; // 前半は上がり、後半は下がる山なり
        bias -= ((st.prev - ctx.center) / ctx.half) * 0.7; // 中心へ戻ろうとする力
        const mv = chooseMove(rng, clamp(bias, -0.85, 0.85), ctx.leap, st);
        m = stepInPool(pool, st.prev, mv);
      }
      if (strong) m = snapTone(tones, m, rng);
      if (cad && kind === 'cadFinal') {
        const tonic = tones.filter((t) => T.mod12(t) === ctx.key);
        const c = tonic.length ? tonic : tones.filter((t) => T.mod12(t) === ch.rootPc);
        if (c.length) m = nearestOf(c, m);
      } else if (cad) {
        const c = tones.filter((t) => T.mod12(t) !== ctx.key);
        if (c.length) m = nearestOf(c, m);
      }
      // 同じ音の連続は3回まで
      if (st.prev === m) {
        st.repeat++;
        if (st.repeat >= 2 && !cad) {
          m = stepInPool(pool, m, rng.chance(0.5) ? 1 : -1);
          if (strong) m = snapTone(tones, m, rng, st.prev);
          st.repeat = 0;
        }
      } else st.repeat = 0;
      st.lastMove = st.prev === null ? 0 : T.nearestIndex(pool, m) - T.nearestIndex(pool, st.prev);
      st.prev = m;
      const v = 0.74 + (ev.s % 16 === 0 ? 0.12 : ev.s % 8 === 0 ? 0.07 : ev.s % 4 === 0 ? 0.03 : 0) + (ev.len >= 8 ? 0.04 : 0);
      out.push({ s: s, len: ev.len, m: m, v: v });
    });
    return out;
  }

  /** 前に作った小節を写す（copy）か、高さをずらして繰り返す（seq＝ゼクエンツ） */
  function transformBar(ctx, rng, ref, refBar, newBar, isCopy) {
    const shift = (newBar - refBar) * 16;
    const same = ref.every((n) => T.sameChord(ctx.chordAt(n.s), ctx.chordAt(n.s + shift)));
    if (isCopy && same) return ref.map((n) => Object.assign({}, n, { s: n.s + shift }));
    const base = ctx.basePool;
    const i0 = T.nearestIndex(base, ref[0].m);
    const firstCh = ctx.chordAt(ref[0].s + shift);
    const steps = isCopy ? 0 : rng.pick([1, -1, 1, 2, -2]);
    const start = snapTone(ctx.tones(firstCh), base[clamp(i0 + steps, 0, base.length - 1)], rng);
    const startIdx = T.nearestIndex(base, start);
    return ref.map((n, k) => {
      const s = n.s + shift;
      const ch = ctx.chordAt(s);
      let m = k === 0 ? start : base[clamp(startIdx + T.nearestIndex(base, n.m) - i0, 0, base.length - 1)];
      const pool = ctx.pool(ch);
      if (pool.indexOf(m) < 0) m = pool[T.nearestIndex(pool, m)];
      const strong = n.s % 8 === 0 || (n.len >= 4 && n.s % 4 === 0);
      if (strong) m = snapTone(ctx.tones(ch), m, rng);
      return Object.assign({}, n, { s: s, m: m });
    });
  }

  function genMelody(rng, ctx, plan, startPitch) {
    const bars = [];
    const st = { prev: startPitch === undefined ? null : startPitch, lastMove: 0, repeat: 0 };
    plan.forEach((p, b) => {
      let notes;
      if ((p.kind === 'copy' || p.kind === 'seq') && bars[p.ref] && bars[p.ref].length) {
        notes = transformBar(ctx, rng, bars[p.ref], p.ref, b, p.kind === 'copy');
      } else {
        notes = genBar(ctx, rng, p.rhythm || genBarRhythm(rng, 0.5), b, st, p.kind);
      }
      bars.push(notes);
      if (notes.length) {
        const last = notes[notes.length - 1];
        st.lastMove = 0;
        st.prev = last.m;
      }
    });
    return [].concat.apply([], bars);
  }

  /** 8小節の構成：[動機, 発展, 動機の繰り返し/ずらし, 半終止] [動機, 発展, 変化, 終止] */
  function sectionPlan(rng, d) {
    const r0 = genBarRhythm(rng, d);
    const r1 = rng.chance(0.35) ? varyRhythm(rng, r0, d) : genBarRhythm(rng, d);
    const r6 = genBarRhythm(rng, d);
    const cadHalf = cadenceRhythm(rng, d, false);
    const cadFinal = cadenceRhythm(rng, d, true);
    return [
      { kind: 'new', rhythm: r0 },
      { kind: 'new', rhythm: r1 },
      rng.chance(0.6) ? { kind: 'seq', ref: 0 } : { kind: 'new', rhythm: r0 },
      { kind: 'cad', rhythm: cadHalf },
      { kind: 'copy', ref: 0 },
      { kind: 'copy', ref: 1 },
      rng.chance(0.5) ? { kind: 'seq', ref: 2 } : { kind: 'new', rhythm: r6 },
      { kind: 'cadFinal', rhythm: cadFinal },
    ];
  }

  // ================================================================ 伴奏・ベース・ドラム

  function blockBar(out, pat, barS, chordAt, voicer, strum) {
    let cur = null;
    const flush = () => {
      if (!cur) return;
      const notes = voicer(cur.ch);
      const acc = cur.c === 'X' ? 1 : cur.c === 'U' ? 0.72 : cur.soft ? 0.7 : 0.85;
      if (strum) {
        const up = cur.c === 'U';
        const order = up ? notes.slice().reverse().slice(0, Math.min(4, notes.length)) : notes;
        order.forEach((m, i) => out.push({ s: cur.s, len: cur.len, m: m, v: acc * (0.72 + 0.04 * i), offSec: i * (up ? 0.009 : 0.013), gate: pat.gate }));
      } else {
        notes.forEach((m) => out.push({ s: cur.s, len: cur.len, m: m, v: acc * 0.8, gate: pat.gate }));
      }
      cur = null;
    };
    for (let i = 0; i < 16; i++) {
      const s = barS + i;
      const c = pat.p[i];
      const ch = chordAt(s);
      if (c === '-') {
        if (cur) {
          if (ch !== cur.ch) {
            flush();
            cur = { s: s, len: 1, ch: ch, c: 'x', soft: true };
          } else cur.len++;
        }
      } else if (c === '.') flush();
      else {
        flush();
        cur = { s: s, len: 1, ch: ch, c: c };
      }
    }
    flush();
  }

  function arpBar(out, pat, barS, chordAt, voicer) {
    const n = 16 / pat.step;
    for (let k = 0; k < n; k++) {
      const s = barS + k * pat.step;
      const ch = chordAt(s);
      const v = voicer(ch);
      const idx = pat.seq[k % pat.seq.length];
      const m = v[idx % v.length] + 12 * Math.floor(idx / v.length);
      const len = pat.ring ? Math.max(pat.step, Math.min(ch.s + ch.len - s, pat.step * 4)) : pat.step;
      const onBeat = (k * pat.step) % 4 === 0;
      out.push({ s: s, len: len, m: m, v: onBeat ? 0.72 : 0.6, gate: pat.ring ? 1 : 0.8 });
    }
  }

  function finalChordBar(out, barS, ch, voicer, rollSec) {
    voicer(ch).forEach((m, i) => out.push({ s: barS, len: 16, m: m, v: 0.8, offSec: i * rollSec, gate: 1 }));
  }

  function compName(mood, cls, energy) {
    const table = (mood.comp && mood.comp[cls]) || BGM.DEFAULT_COMP[cls] || BGM.DEFAULT_COMP.keys;
    return table[clamp(energy, 0, 2)];
  }

  function genComp(sections, chordAt, mood, cls) {
    const out = [];
    const block = cls === 'strum' ? makeGuitarVoicer() : makeVoicer(53, 74);
    const arpV = makeVoicer(50, 67);
    const wideV = makeWideVoicer();
    for (const sec of sections) {
      const pat = BGM.COMP[compName(mood, cls, sec.energy)];
      for (let b = 0; b < sec.bars; b++) {
        const barS = sec.s + b * 16;
        if (sec.type === 'outro' && b === sec.bars - 1) {
          const v = pat.type === 'arp' ? (pat.wide ? wideV : arpV) : block;
          finalChordBar(out, barS, chordAt(barS), v, cls === 'sustain' ? 0 : cls === 'strum' ? 0.02 : 0.035);
        } else if (pat.type === 'arp') arpBar(out, pat, barS, chordAt, pat.wide ? wideV : arpV);
        else blockBar(out, pat, barS, chordAt, block, pat.type === 'strum');
      }
    }
    return out;
  }

  function genPad(sections, chordAt) {
    const out = [];
    const v = makeVoicer(55, 76);
    for (const sec of sections) {
      const pat = BGM.COMP[sec.energy >= 2 && sec.type !== 'outro' ? 'half' : 'sustain'];
      for (let b = 0; b < sec.bars; b++) {
        const barS = sec.s + b * 16;
        if (sec.type === 'outro' && b === sec.bars - 1) finalChordBar(out, barS, chordAt(barS), v, 0);
        else blockBar(out, pat, barS, chordAt, v, false);
      }
    }
    out.forEach((n) => (n.v *= 0.75));
    return out;
  }

  function genBass(sections, chordAt, allChords, total, mood, keyScale, loop) {
    const out = [];
    let prev = 38;
    const rootNear = (pc, ref) => nearestOf(T.pitchesInRange([pc], 31, 47), ref);
    const nextChord = (ch) => {
      const s = ch.s + ch.len;
      if (s >= total) return loop ? allChords[0] : ch;
      return chordAt(s);
    };
    for (const sec of sections) {
      const pname = mood.bass[clamp(sec.energy, 0, 2)];
      for (let b = 0; b < sec.bars; b++) {
        const barS = sec.s + b * 16;
        const p = sec.type === 'outro' && b === sec.bars - 1 ? BGM.BASS.whole : BGM.BASS[pname];
        for (let i = 0; i < 16; i++) {
          const c = p[i];
          if (c === '-' || c === '.') continue;
          let len = 1;
          while (i + len < 16 && p[i + len] === '-') len++;
          const s = barS + i;
          const ch = chordAt(s);
          const r = rootNear(ch.rootPc, prev);
          let m = r;
          if (c === 'R') prev = r;
          else if (c === '5') m = r + ch.fifth > 52 ? r + ch.fifth - 12 : r + ch.fifth;
          else if (c === '8') m = r + 12;
          else if (c === '3') m = r + (ch.third === null ? 4 : ch.third);
          else if (c === 'A') {
            const nx = nextChord(ch);
            const target = rootNear(nx.rootPc, r);
            if (mood.approachChromatic) m = target - 1;
            else {
              m = target - 1;
              while (keyScale.indexOf(T.mod12(m)) < 0 && m > target - 3) m--;
              if (keyScale.indexOf(T.mod12(m)) < 0) m = target - 2;
            }
            if (m === r) m = target + 2;
          }
          const v = i % 4 === 0 ? 0.88 : 0.76;
          out.push({ s: s, len: len, m: m, v: v, gate: 0.92 });
        }
      }
    }
    return out;
  }

  function genDrums(sections, style, rng, loop) {
    const out = [];
    const vel = { X: 1, x: 0.78, o: 0.45 };
    sections.forEach((sec, si) => {
      const lvl = style.levels[clamp(sec.energy, 0, 2)] || {};
      const hasNext = si < sections.length - 1 || loop;
      for (let b = 0; b < sec.bars; b++) {
        const barS = sec.s + b * 16;
        if (sec.type === 'outro' && b === sec.bars - 1) {
          out.push({ s: barS, k: 'K', v: 1 }, { s: barS, k: 'C', v: 0.9 });
          continue;
        }
        const isLast = b === sec.bars - 1;
        const useFill = (isLast && hasNext && sec.energy >= 1 && style.fills.length) || (sec.type === 'outro' && b === sec.bars - 2 && style.fills.length);
        const fill = useFill ? rng.pick(style.fills) : null;
        const letters = Object.keys(lvl).concat(fill ? Object.keys(fill) : []).filter((k, i, a) => a.indexOf(k) === i);
        for (const k of letters) {
          for (let i = 0; i < 16; i++) {
            let c = '.';
            if (fill && i >= 8) c = fill[k] ? fill[k][i - 8] : '.';
            else if (lvl[k]) c = lvl[k][i];
            if (vel[c]) out.push({ s: barS + i, k: k, v: vel[c] });
          }
        }
        if (b === 0 && sec.energy >= 2 && sec.type !== 'intro' && !(loop && sec.s === 0) && (lvl.K || lvl.S || lvl.L)) {
          out.push({ s: barS, k: 'C', v: 0.8 });
          if (!(lvl.K && lvl.K[0] !== '.')) out.push({ s: barS, k: 'K', v: 0.9 });
        }
      }
    });
    return out;
  }

  // ================================================================ アクセント音（ときどき鳴る効果音）

  /**
   * メロディが休んでいるすき間（特にフレーズの終わり）に、ときどき効果音を置く。
   * 鳴らす場所は「曲番号」で決まり、音の種類を変えても場所は変わらない。
   */
  function genAccents(sections, mel, chordAt, total, A, mixList, seed, moodId) {
    const rng = Rng.from('accent', seed, moodId);
    const pick = Rng.from('accent-pick', seed, moodId);
    const freq = clamp(A && A.freq !== undefined ? A.freq : 1, 0, 2);
    const base = [0.2, 0.38, 0.62][freq];
    const minGap = [3, 2, 1][freq];
    const occ = new Uint8Array(total + 32);
    for (const n of mel) {
      const end = n.s + Math.max(1, Math.ceil(n.len * (n.gate === undefined ? 1 : n.gate)));
      for (let s = n.s; s < end && s < occ.length; s++) occ[s] = 1;
    }
    const sound = () => (!A || A.inst === 'auto' || !BGM.ACCENTS[A.inst] ? pick.pick(mixList) : A.inst);
    const make = (s) => ({
      s: s, k: sound(), v: 0.75 + rng.next() * 0.2, pcs: chordAt(s).pcs,
      pan: (rng.next() - 0.5) * 1.1, dir: rng.chance(0.5) ? 'up' : 'down',
    });
    const out = [];
    let lastBar = -99;
    for (const sec of sections) {
      if (sec.type === 'intro') continue;
      for (let b = 0; b < sec.bars; b++) {
        const barS = sec.s + b * 16;
        const gi = barS / 16;
        if (sec.type === 'outro') {
          // 曲の最後の和音にそえる
          if (b === sec.bars - 1 && rng.chance(0.45 + 0.2 * freq)) out.push(make(barS));
          continue;
        }
        const p = base * (b % 4 === 3 ? 1.9 : b % 4 === 0 ? 0.5 : 0.8);
        if (!rng.chance(Math.min(0.9, p)) || gi - lastBar < minGap) continue;
        const cand = [];
        for (let i = 0; i < 16; i++) {
          const s = barS + i;
          if (!occ[s] && !occ[s + 1] && !occ[s + 2]) cand.push({ s: s, w: i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 0.5 });
        }
        // フレーズの終わりは、メロディがのばしている音の上に重ねてもよい
        if (!cand.length && b % 4 === 3) cand.push({ s: barS + 12, w: 2 }, { s: barS + 8, w: 1 });
        if (!cand.length) continue;
        out.push(make(rng.weighted(cand, (c) => c.w).s));
        lastBar = gi;
      }
    }
    return out;
  }

  // ================================================================ BGM

  const SECT = {
    A: { label: 'A', prog: 'A', motif: 'A', energy: 1 },
    A2: { label: "A'", prog: 'A', motif: 'A', energy: 2 },
    B: { label: 'B', prog: 'B', motif: 'B', energy: 2 },
    B2: { label: "B'", prog: 'B', motif: 'B', energy: 2 },
    C: { label: 'C', prog: 'C', motif: 'C', energy: 1 },
  };
  const FORMS = {
    1: ['A'],
    2: ['A', 'B'],
    3: ['A', 'A2', 'B'],
    4: ['A', 'B', 'A2', 'B2'],
    5: ['A', 'B', 'A2', 'C', 'B2'],
    6: ['A', 'B', 'A2', 'B2', 'C', 'B2'],
  };
  function formFor(n) {
    if (FORMS[n]) return FORMS[n];
    const f = FORMS[6].slice();
    const cyc = ['A2', 'B2', 'C', 'B2'];
    let i = 0;
    while (f.length < n) f.push(cyc[i++ % cyc.length]);
    return f;
  }

  function keyLabel(key, minor) {
    return T.NOTE_NAMES[key] + (minor ? 'マイナー（短調）' : 'メジャー（長調）');
  }

  function finalize(base, notes, drums, toBeat, bpm, accents) {
    const spb = 60 / bpm;
    const conv = (arr) =>
      arr.map((n) => {
        const t = toBeat(n.s) + (n.offSec ? n.offSec / spb : 0);
        const d = (toBeat(n.s + n.len) - toBeat(n.s)) * (n.gate === undefined ? 1 : n.gate);
        const o = { t: t, d: d, m: n.m, v: n.v };
        if (n.vib) { o.vib = n.vib; o.vibRate = n.vibRate; }
        return o;
      });
    base.tracks = {};
    for (const k in notes) base.tracks[k] = conv(notes[k]);
    base.drums = drums.map((h) => ({ t: toBeat(h.s), k: h.k, v: h.v }));
    base.accents = (accents || []).map((a) => ({ t: toBeat(a.s), k: a.k, v: a.v, pcs: a.pcs, pan: a.pan, dir: a.dir }));
    return base;
  }

  BGM.composeBGM = function (S) {
    const mood = BGM.MOODS_BY_ID[S.mood] || BGM.MOODS[0];
    const rng = Rng.from('struct', S.seed, mood.id);
    const minor = mood.mode === 'minor';
    const key = S.key === 'auto' || S.key === undefined || S.key === null ? rng.pick(mood.keys) : +S.key;
    const bpm = S.bpm;
    const secPerBar = 240 / bpm;
    const cpb = mood.chordsPerBar || 1;
    const progStrA = rng.pick(mood.progA), progStrB = rng.pick(mood.progB), progStrC = rng.pick(mood.progC || mood.progB);
    const progA = T.parseProg(progStrA), progB = T.parseProg(progStrB), progC = T.parseProg(progStrC);
    const toBeat = makeSwing(mood.swing || 0, mood.swingUnit || 8);
    const endMode = S.endMode || 'loop';
    const loop = endMode === 'loop';

    // ---- 曲の構成
    const introBars = S.intro && !loop ? (secPerBar < 2.4 ? 4 : 2) : 0;
    const fadeBars = endMode === 'fade' ? clamp(Math.ceil((S.fadeSec || 6) / secPerBar), 1, 8) : 0;
    const outroBars = endMode === 'ending' ? 3 : 0;
    const extra = (introBars + fadeBars + outroBars) * secPerBar;
    const nSec = clamp(Math.round((S.lengthSec - extra) / (8 * secPerBar)), 1, 24);
    const form = formFor(nSec);

    const sections = [];
    let step = 0;
    if (introBars) {
      const dom = T.parseChord(mood.introCad || 'V');
      const seq = introBars === 4 ? [progA[0], progA[1 % progA.length], progA[2 % progA.length], dom] : [progA[0], dom];
      sections.push({ type: 'intro', label: 'イントロ', s: step, bars: introBars, energy: 0, chords: seq.map((c, i) => T.realizeChord(c, key, step + i * 16, 16)) });
      step += introBars * 16;
    }
    for (const nm of form) {
      const d = SECT[nm];
      const prog = d.prog === 'A' ? progA : d.prog === 'B' ? progB : progC;
      sections.push({ type: nm, label: d.label, s: step, bars: 8, energy: d.energy, motif: d.motif, chords: buildChords(prog, 8, cpb, key, step) });
      step += 128;
    }
    const mainEnd = step;
    if (fadeBars) {
      sections.push({ type: 'fade', label: "A'", s: step, bars: fadeBars, energy: 2, motif: 'A', chords: buildChords(progA, fadeBars, cpb, key, step) });
      step += fadeBars * 16;
    }
    if (outroBars) {
      const pairs = mood.outro || (minor ? [['bVI', 'bVII'], ['iv', 'V']] : [['IV', 'V'], ['ii', 'V'], ['IV', 'V7']]);
      const seq = rng.pick(pairs).map(T.parseChord).concat([T.parseChord(mood.finalChord || (minor ? 'i' : 'I'))]);
      sections.push({ type: 'outro', label: 'エンディング', s: step, bars: 3, energy: 2, chords: seq.map((c, i) => T.realizeChord(c, key, step + i * 16, 16)) });
      step += 48;
    }
    const total = step;
    const allChords = [].concat.apply([], sections.map((s) => s.chords));
    const chordAt = chordIndex(allChords);

    // ---- メロディ
    const scale = T.SCALES[mood.melodyScale].map((x) => (x + key) % 12);
    const keyScale = T.SCALES[minor ? 'minor' : 'major'].map((x) => (x + key) % 12);
    const mc = mood.melody;
    const motifs = {};
    const mel = [];
    const melCtxFor = (sec, shift) =>
      makeMelCtx({
        chordAt: chordIndex(sec.chords.map((c) => Object.assign({}, c, { s: c.s - sec.s }))),
        scale: scale, key: key, lo: mc.center - 8 + shift, hi: mc.center + 7 + shift, leap: mc.leap,
      });
    for (const sec of sections) {
      if (!sec.motif) continue;
      if (!motifs[sec.motif]) {
        const shift = sec.motif === 'B' ? 3 : sec.motif === 'C' ? -2 : 0;
        const dens = sec.motif === 'B' ? mc.densityB || mc.density : sec.motif === 'C' ? mc.density * 0.8 : mc.density;
        const mrng = Rng.from('melody', S.seed, S.melodySeed || 0, mood.id, sec.motif);
        const src = sections.find((x) => x.motif === sec.motif && x.bars === 8) || sec;
        motifs[sec.motif] = genMelody(mrng, melCtxFor(src, shift), sectionPlan(mrng, dens), null);
      }
      for (const n of motifs[sec.motif]) {
        if (n.s >= sec.bars * 16) continue;
        mel.push(Object.assign({}, n, { s: n.s + sec.s, len: Math.min(n.len, sec.bars * 16 - n.s), v: n.v * (sec.energy >= 2 ? 1 : 0.92), gate: mc.gate }));
      }
    }
    const outro = sections.find((s) => s.type === 'outro');
    if (outro) {
      const orng = Rng.from('melody-outro', S.seed, S.melodySeed || 0, mood.id);
      const plan = [
        { kind: 'new', rhythm: genBarRhythm(orng, mc.density) },
        { kind: 'cad', rhythm: cadenceRhythm(orng, mc.density, false) },
        { kind: 'cadFinal', rhythm: [{ s: 0, len: 16 }] },
      ];
      const lastPrev = mel.length ? mel[mel.length - 1].m : null;
      for (const n of genMelody(orng, melCtxFor(outro, 0), plan, lastPrev)) {
        mel.push(Object.assign({}, n, { s: n.s + outro.s, gate: n.s >= 32 ? 1 : mc.gate }));
      }
    }

    // ---- 伴奏・背景・ベース・ドラム
    const chordInst = BGM.INSTRUMENTS[S.parts && S.parts.chords ? S.parts.chords.inst : 'piano'];
    const cls = chordInst ? chordInst.cls : 'keys';
    const comp = genComp(sections, chordAt, mood, cls === 'bass' ? 'keys' : cls);
    const pad = genPad(sections, chordAt);
    const bass = genBass(sections, chordAt, allChords, total, mood, keyScale, loop);
    const drums = genDrums(sections, BGM.DRUMS[mood.drums], Rng.from('drums', S.seed, mood.id), loop);
    const accents = genAccents(sections, mel, chordAt, total, S.parts && S.parts.accent, mood.accents || ['sparkle'], S.seed, mood.id);

    const song = {
      kind: 'bgm',
      name: mood.name,
      bpm: bpm,
      key: key,
      minor: minor,
      keyLabel: keyLabel(key, minor),
      totalBeats: total / 4,
      loopBeats: loop ? mainEnd / 4 : null,
      fadeStartBeat: fadeBars ? mainEnd / 4 : null,
      endMode: endMode,
      sections: sections.map((s) => ({ label: s.label, startBeat: s.s / 4, beats: s.bars * 4 })),
      progressions: { A: progStrA, B: progStrB },
      reverb: mood.reverb,
      lofi: !!mood.lofi,
      humanize: mood.humanize !== false,
    };
    return finalize(song, { melody: mel, chords: comp, pad: pad, bass: bass }, drums, toBeat, bpm, accents);
  };

  // ================================================================ ジングル

  function JB(key) {
    this.key = key;
    this.notes = { melody: [], chords: [], pad: [], bass: [] };
    this.drums = [];
    this.accents = [];
    this.melBase = 72 + (((key + 6) % 12) - 6); // 主音が G4〜F#5 あたりになるように
    this.cv = makeVoicer(53, 74);
    this.pv = makeVoicer(55, 76);
    this.prevBass = 38;
    this.chordCache = {};
  }
  JB.prototype.ch = function (sym) {
    if (!this.chordCache[sym]) this.chordCache[sym] = T.realizeChord(T.parseChord(sym), this.key, 0, 0);
    return this.chordCache[sym];
  };
  JB.prototype.mel = function (t, d, m, v, extra) {
    this.notes.melody.push(Object.assign({ t: t, d: d, m: m, v: v }, extra || {}));
  };
  JB.prototype.chord = function (t, d, sym, v, roll) {
    this.cv(this.ch(sym)).forEach((m, i) => this.notes.chords.push({ t: t + (roll ? i * roll : 0), d: d, m: m, v: v }));
  };
  JB.prototype.chordMidis = function (t, d, ms, v) {
    ms.forEach((m) => this.notes.chords.push({ t: t, d: d, m: m, v: v }));
  };
  JB.prototype.pad = function (t, d, sym, v) {
    this.pv(this.ch(sym)).forEach((m) => this.notes.pad.push({ t: t, d: d, m: m, v: v }));
  };
  JB.prototype.bass = function (t, d, sym, v) {
    const m = nearestOf(T.pitchesInRange([this.ch(sym).rootPc], 31, 47), this.prevBass);
    this.prevBass = m;
    this.notes.bass.push({ t: t, d: d, m: m, v: v });
  };
  JB.prototype.bassMidi = function (t, d, m, v, extra) {
    this.notes.bass.push(Object.assign({ t: t, d: d, m: m, v: v }, extra || {}));
  };
  JB.prototype.drum = function (t, k, v) { this.drums.push({ t: t, k: k, v: v }); };
  JB.prototype.roll = function (t0, t1, k, step, v0, v1) {
    const n = Math.max(1, Math.round((t1 - t0) / step));
    for (let i = 0; i < n; i++) this.drum(t0 + i * step, k, v0 + ((v1 - v0) * i) / n);
  };
  /** prev より上（strict=false なら同じ高さも可）で、そのコードの音（または指定の音名）を探す */
  JB.prototype.toneAbove = function (sym, prev, strict, pcs) {
    const set = pcs || this.ch(sym).pcs;
    for (let m = prev + (strict ? 1 : 0); m < prev + 25; m++) if (set.indexOf(T.mod12(m)) >= 0) return m;
    return prev;
  };
  JB.prototype.toneBelow = function (sym, prev, strict, pcs) {
    const set = pcs || this.ch(sym).pcs;
    for (let m = prev - (strict ? 1 : 0); m > prev - 25; m--) if (set.indexOf(T.mod12(m)) >= 0) return m;
    return prev;
  };
  JB.prototype.pitchNear = function (pc, lo, hi) {
    const c = T.pitchesInRange([T.mod12(pc)], lo, hi);
    return c[Math.floor(c.length / 2)];
  };

  const JGEN = {
    fanfare(B, r) {
      const variants = [
        [['V', 1]],
        [['IV', 1], ['V', 1]],
        [['bVI', 1], ['bVII', 1]],
        [['I', 1], ['IV', 0.5], ['V', 0.5]],
        [['ii', 1], ['V', 1]],
      ];
      const seq = r.pick(variants);
      let t = 0, prev = B.melBase - r.int(3, 8);
      const rep = r.chance(0.3);
      for (const [sym, dur] of seq) {
        B.chord(t, dur * 0.8, sym, 0.75);
        B.bass(t, dur * 0.8, sym, 0.8);
        const cells = dur >= 1 ? r.pick([[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5], [0.75, 0.25], [1]]) : [dur];
        let tt = t;
        cells.forEach((len, i) => {
          const m = B.toneAbove(sym, prev, !(rep && i > 0));
          B.mel(tt, len * 0.82, m, 0.8 + 0.05 * i);
          prev = m;
          tt += len;
        });
        t += dur;
      }
      B.roll(0, t, 'S', 1 / 8, 0.3, 0.8);
      const L = r.pick([3, 4]);
      const top = B.toneAbove('I', prev, true, [B.key]);
      B.mel(t, L, top, 1);
      B.chord(t, L, 'I', 0.9);
      B.pad(t, L, 'I', 0.8);
      B.bass(t, L, 'I', 0.9);
      B.drum(t, 'K', 1);
      B.drum(t, 'C', 0.9);
      B.drum(t, 'L', 0.9);
    },

    clear(B, r) {
      const step = r.pick([0.25, 0.25, 1 / 6]);
      let t = 0, prev = B.melBase - r.pick([5, 8, 12]);
      const pre = r.chance(0.45) ? r.pick(['IV', 'V', 'ii']) : null;
      if (pre) {
        for (let i = 0; i < 3; i++) {
          const m = B.toneAbove(pre, prev, true);
          B.mel(t, step * 0.9, m, 0.7 + 0.05 * i);
          prev = m;
          t += step;
        }
        B.chord(0, t, pre, 0.55);
      }
      const n = r.int(3, 5);
      for (let i = 0; i < n; i++) {
        const m = B.toneAbove('I', prev, true);
        B.mel(t, step * 0.9, m, 0.75 + 0.05 * i);
        prev = m;
        t += step;
      }
      const top = B.toneAbove('I', prev, true, [B.key, T.mod12(B.key + 7)]);
      B.mel(t, 2, top, 1);
      if (r.chance(0.5)) B.mel(t + 0.5, 1.5, top + 12, 0.35);
      B.chord(t, 2, r.pick(['I', 'Iadd9', 'IM7']), 0.7);
      B.pad(t, 2, 'I', 0.6);
      B.bass(t, 2, 'I', 0.8);
      B.drum(t, 'C', 0.5);
      B.drum(t, 'K', 0.6);
    },

    levelup(B, r) {
      const sc = [0, 2, 4, 5, 7, 9, 11];
      const startDeg = r.pick([0, 4]);
      const len = r.pick([8, 10]);
      const step = r.pick([0.25, 1 / 6]);
      const base = B.melBase - 12;
      let t = 0, last = base;
      for (let i = 0; i < len; i++) {
        const d = startDeg + i;
        last = base + sc[d % 7] + 12 * Math.floor(d / 7);
        B.mel(t, step * 0.9, last, 0.62 + (0.3 * i) / len);
        t += step;
      }
      B.chord(0, t, 'V', 0.45);
      B.bass(0, t, 'V', 0.6);
      t += step;
      const top = B.toneAbove('I', last, true, [B.key]);
      const ta = t, da = t + 0.5;
      B.mel(ta, 0.4, B.toneBelow('V', top, true), 0.85);
      B.mel(da, 2, top, 1);
      B.chord(ta, 0.4, 'V', 0.8);
      B.chord(da, 2, 'I', 0.9);
      B.bass(ta, 0.4, 'V', 0.8);
      B.bass(da, 2, 'I', 0.9);
      B.drum(ta, 'S', 0.8);
      B.drum(da, 'K', 1);
      B.drum(da, 'C', 0.8);
    },

    discover(B, r) {
      const ivs = [0, 4, 7, 11, 14, 18, 19, 23, 24];
      const n = r.int(6, 8);
      const step = r.pick([1 / 6, 0.25]);
      const base = B.melBase - 12;
      let t = 0;
      for (let i = 0; i < n; i++) {
        B.mel(t, Math.max(step * 2, 1.4 - i * step), base + ivs[i], 0.58 + 0.04 * i);
        t += step;
      }
      const fin = base + r.pick([24, 19, 23]);
      B.mel(t, 2.5, fin, 0.8);
      B.chord(0, t + 2.5, r.pick(['IM7', 'IM9']), 0.55, 0.05);
      B.pad(0, t + 2.5, 'IM7', 0.6);
      B.bass(0, t + 2.5, 'I', 0.6);
      B.drum(t, 'O', 0.5);
    },

    chime(B, r) {
      const tpls = [[0, 7], [7, 12], [0, 4, 7], [4, 7, 12], [0, 7, 12], [12, 7], [4, 0], [0, 4, 7, 12], [7, 12, 16]];
      const tpl = r.pick(tpls);
      const gap = r.pick([0.5, 0.75, 1]);
      let t = 0;
      tpl.forEach((x, i) => {
        const last = i === tpl.length - 1;
        B.mel(t, last ? 2.5 : gap, B.melBase + x, last ? 0.85 : 0.75);
        if (!last) t += gap;
      });
      B.pad(0, t + 2.5, r.pick(['I', 'IM7', 'Iadd9']), 0.5);
      B.chord(t, 2.5, 'I', 0.5);
      B.bass(0, t + 2.5, 'I', 0.5);
    },

    logo(B, r) {
      const pre = r.pick(['IV', 'bVI', 'ii', 'vi', 'IVM7']);
      B.pad(0, 3, pre, 0.7);
      B.chord(2, 1, pre, 0.55);
      let prev = B.melBase - r.int(5, 9);
      const n = r.int(3, 4);
      const st = 2 / n;
      let t = 1;
      for (let i = 0; i < n; i++) {
        const m = B.toneAbove(pre, prev, true);
        B.mel(t, st * 0.95, m, 0.65 + 0.07 * i);
        prev = m;
        t += st;
      }
      B.roll(2, 3, 'L', 1 / 8, 0.3, 0.8);
      const fin = 3, L = 4;
      const top = B.toneAbove('I', prev, true, [B.key, T.mod12(B.key + 4), T.mod12(B.key + 7)]);
      B.mel(fin, L, top, 0.95);
      B.chord(fin, L, 'I', 0.9);
      B.pad(fin, L, 'I', 0.85);
      B.bass(fin, L, 'I', 0.9);
      B.drum(fin, 'K', 1);
      B.drum(fin, 'C', 0.9);
      B.drum(fin, 'L', 1);
    },

    transition(B, r) {
      const prog = r.pick([['I', 'IV', 'V', 'I'], ['vi', 'IV', 'V', 'I'], ['I', 'V', 'IV', 'I'], ['I', 'vi', 'V', 'I'], ['IV', 'V', 'iii', 'I']]);
      const chords = prog.map((sym, i) => T.realizeChord(T.parseChord(sym), B.key, i * 8, 8));
      const chordAt = chordIndex(chords);
      const scale = T.SCALES.major.map((x) => (x + B.key) % 12);
      const ctx = makeMelCtx({ chordAt: chordAt, scale: scale, key: B.key, lo: B.melBase - 7, hi: B.melBase + 8, leap: 0.3 });
      const plan = [
        { kind: 'new', rhythm: genBarRhythm(r, 0.6) },
        { kind: 'cadFinal', rhythm: toEvents([genHalf(r, 0.6), [8]]) },
      ];
      genMelody(r, ctx, plan, null).forEach((n) => B.mel(n.s / 4, (n.len / 4) * (n.s >= 24 ? 1 : 0.85), n.m, n.v));
      const comp = [];
      const vo = makeVoicer(53, 74);
      blockBar(comp, { p: 'x--x--x-x--x--x-', gate: 0.85 }, 0, chordAt, vo, false);
      blockBar(comp, { p: 'x--x--x-x-------', gate: 0.85 }, 16, chordAt, vo, false);
      comp.forEach((n) => B.notes.chords.push({ t: n.s / 4, d: (n.len / 4) * (n.s >= 24 ? 1 : n.gate), m: n.m, v: n.v }));
      const bp = ['R--R--R-R---5-A-', 'R--R--R-R-------'];
      let prevB = 38;
      bp.forEach((p, b) => {
        for (let i = 0; i < 16; i++) {
          if (p[i] === '-' || p[i] === '.') continue;
          let len = 1;
          while (i + len < 16 && p[i + len] === '-') len++;
          const s = b * 16 + i;
          const ch = chordAt(s);
          const root = nearestOf(T.pitchesInRange([ch.rootPc], 31, 47), prevB);
          prevB = root;
          let m = root;
          if (p[i] === '5') m = root + ch.fifth > 52 ? root + ch.fifth - 12 : root + ch.fifth;
          if (p[i] === 'A') m = nearestOf(T.pitchesInRange([chordAt(s + 2).rootPc], 31, 47), root) - 1;
          B.bassMidi(s / 4, (len / 4) * (s >= 24 ? 1 : 0.92), m, 0.85);
        }
      });
      const dp = BGM.DRUMS.pop.levels[2];
      for (const k in dp) for (let i = 0; i < 16; i++) if (dp[k][i] !== '.') B.drum(i / 4, k, dp[k][i] === 'X' ? 1 : 0.75);
      ['x', 'x', 'x', 'x', 'X', 'X', 'X', 'X'].forEach((c, i) => B.drum(4 + i / 4, 'S', 0.5 + i * 0.06));
      B.drum(4, 'K', 0.9);
      B.drum(6, 'K', 1);
      B.drum(6, 'C', 0.9);
    },

    fail(B, r) {
      const tpls = [
        { mel: [7, 3, 2, 0], chords: ['iv', 'iv', 'V', 'i'] },
        { mel: [8, 7, 3, 0], chords: ['bVI', 'iv', 'V', 'i'] },
        { mel: [12, 10, 7, 3, 0], chords: ['i', 'bVII', 'iv', 'V', 'i'] },
        { mel: [3, 2, -1, 0], chords: ['i', 'V', 'V', 'i'] },
      ];
      const tp = r.pick(tpls);
      const step = r.pick([0.75, 1]);
      const base = B.melBase - 5;
      let t = 0;
      tp.mel.forEach((x, i) => {
        const last = i === tp.mel.length - 1;
        const d = last ? 3 : step;
        B.mel(t, last ? d : d * 0.95, base + x, last ? 0.8 : 0.75);
        B.pad(t, d, tp.chords[i], 0.6);
        B.chord(t, d, tp.chords[i], 0.5);
        B.bass(t, d, tp.chords[i], 0.7);
        if (!last) t += step;
      });
      B.drum(t, 'L', 0.6);
    },

    oops(B, r) {
      const v = r.int(0, 2);
      const s = B.pitchNear(B.key + 7, 55, 66);
      if (v === 0) {
        [0, -1, -2].forEach((x, i) => {
          B.mel(i * 0.75, 0.68, s + x, 0.8);
          B.bassMidi(i * 0.75, 0.68, s + x - 12, 0.7);
        });
        B.mel(2.25, 2.4, s - 3, 0.85, { vib: 45, vibRate: 6 });
        B.bassMidi(2.25, 2.4, s - 15, 0.75, { vib: 45, vibRate: 6 });
      } else if (v === 1) {
        B.mel(0, 0.4, s, 0.85);
        B.mel(0.5, 1.6, s - 6, 0.85, { vib: 25, vibRate: 7 });
        B.bassMidi(0, 0.4, s - 12, 0.7);
        B.bassMidi(0.5, 1.6, s - 18, 0.75);
      } else {
        for (let i = 0; i < 6; i++) B.mel(i * 0.25, 0.22, s + 7 - i, 0.75);
        B.mel(1.5, 1.5, s - 5, 0.85, { vib: 30, vibRate: 6 });
        B.bassMidi(1.5, 1.5, s - 17, 0.75);
      }
      B.drum(v === 0 ? 2.25 : 1.5, 'L', 0.5);
    },

    shock(B, r) {
      const low = B.pitchNear(B.key, 43, 54);
      const cluster = [low + 12, low + 13, low + 18, low + 19];
      const h2 = r.pick([0.5, 0.75, 1]);
      B.chordMidis(0, 0.35, cluster, 1);
      B.chordMidis(h2, 2.6, cluster, 0.9);
      B.mel(0, 3, low + 36, 0.8, { vib: 30, vibRate: 7 });
      B.mel(0, 3, low + 37, 0.8, { vib: 30, vibRate: 7 });
      B.bassMidi(0, 3, low > 47 ? low - 12 : low, 0.9);
      B.drum(0, 'K', 1);
      B.drum(0, 'C', 1);
      B.drum(0, 'L', 1);
      B.drum(h2, 'K', 0.8);
      B.drum(h2, 'L', 0.9);
    },

    // ラジオ番組の「名乗り」風：声のハモリで短いフレーズを歌い、明るい和音で決める
    radio(B, r) {
      const progs = [['IV', 'V', 'I'], ['I', 'IV', 'V', 'I'], ['vi', 'IV', 'V', 'I'], ['ii', 'V', 'I'], ['IV', 'iii', 'ii', 'V', 'I']];
      const pre = r.pick(progs).slice(0, -1);
      const rh = r.pick([[0.5, 0.5, 0.5, 0.5, 1], [0.5, 0.25, 0.25, 0.5, 0.5, 1], [1, 0.5, 0.5, 1], [0.75, 0.25, 0.5, 0.5, 1], [0.5, 0.5, 1, 0.5, 0.5]]);
      const total = rh.reduce((a, b) => a + b, 0);
      const symAt = (t) => pre[Math.min(pre.length - 1, Math.floor((t / total) * pre.length + 1e-6))];
      const lo = B.melBase - 8, hi = B.melBase + 7;
      let t = 0, prev = B.melBase - r.int(3, 7);
      rh.forEach((len, i) => {
        const sym = symAt(t);
        let m = r.chance(0.65) ? B.toneAbove(sym, prev, true) : B.toneBelow(sym, prev, true);
        if (m > hi) m = B.toneBelow(sym, prev, true);
        if (m < lo) m = B.toneAbove(sym, prev, true);
        B.mel(t, len * 0.85, m, 0.78 + 0.03 * i);
        B.mel(t, len * 0.85, B.toneBelow(sym, m, true), 0.5); // 下のハモリ
        prev = m;
        t += len;
      });
      pre.forEach((sym, i) => {
        const d = total / pre.length, t0 = d * i;
        B.chord(t0, d * 0.45, sym, 0.6);
        B.chord(t0 + d / 2, d * 0.45, sym, 0.5);
        B.bass(t0, d * 0.9, sym, 0.8);
      });
      for (let b = 0; b < total; b++) {
        B.drum(b, 'K', 0.8);
        B.drum(b, 'H', 0.6);
        B.drum(b + 0.5, 'H', 0.45);
        if (b % 2 === 1) B.drum(b, 'S', 0.75);
      }
      B.roll(total - 0.5, total, 'S', 0.125, 0.5, 0.9);
      const fin = r.pick(['Iadd9', 'IM7', 'I6', 'I']);
      const top = B.toneAbove('I', prev, true, [T.mod12(B.key + 4), T.mod12(B.key + 7), T.mod12(B.key + 2)]);
      const L = r.pick([2.5, 3]);
      B.mel(total, L, top, 0.95);
      B.mel(total, L, B.toneBelow(fin, top, true), 0.62);
      B.chord(total, L, fin, 0.8, 0.02);
      B.pad(total, L, fin, 0.75);
      B.bass(total, L, 'I', 0.9);
      B.drum(total, 'K', 1);
      B.drum(total, 'C', 0.9);
    },
  };

  // ---------------------------------------------------------------- ジングルの長さ調整

  /** ジングルの前に「盛り上げ」の部分を X 拍ぶん作る（長くしたいとき） */
  const BUILD_CHORDS = { major: ['V', 'IV', 'ii', 'vi'], minor: ['V', 'iv', 'bVI', 'i'] }; // 終わりから順に
  function buildUp(B, style, X, minor) {
    const chunks = [];
    for (let t = 0; t < X - 0.01; t += 4) chunks.push({ t: t, len: Math.min(4, X - t) });
    const list = BUILD_CHORDS[minor ? 'minor' : 'major'];
    chunks.forEach((c, i) => {
      c.sym = list[(chunks.length - 1 - i) % list.length];
      c.p = (i + 1) / chunks.length; // だんだん強く
    });
    const wrapLo = B.melBase - 12, wrapHi = B.melBase + 7;
    let prev = style === 'sad' ? B.melBase + 3 : wrapLo;
    let creep = B.melBase - 7;
    chunks.forEach((c, ci) => {
      const last = ci === chunks.length - 1;
      const sym = c.sym, p = c.p, end = c.t + c.len - 0.01;
      if (style === 'tension') {
        // 低い音の連打・じわじわ上がる音・心臓の鼓動のようなキック
        B.pad(c.t, c.len, last ? 'io7' : 'i', 0.4 + 0.3 * p);
        const low = B.pitchNear(B.key, 33, 44);
        for (let tt = c.t; tt < end; tt += 0.5) B.bassMidi(tt, 0.4, low, 0.5 + (0.4 * tt) / X);
        for (let tt = c.t; tt < end; tt += 2) B.mel(tt, Math.min(2, c.t + c.len - tt), creep++, 0.5 + 0.3 * p, { vib: 15, vibRate: 5 });
        for (let tt = c.t; tt < end; tt += 1) B.drum(tt, 'K', 0.4 + 0.5 * p);
        if (last) B.roll(c.t, c.t + c.len, 'L', 0.125, 0.3, 0.9);
      } else if (style === 'tiptoe') {
        // 抜き足差し足：短く切った音でそろりそろり
        const s2 = ci % 2 ? 'V' : 'I';
        const tones = T.pitchesInRange(B.ch(s2).pcs, B.melBase - 5, B.melBase + 5);
        let k = 0;
        for (let tt = c.t; tt < end; tt += 0.5, k++) {
          const ph = k % 4;
          B.mel(tt, 0.15, tones[Math.min(tones.length - 1, ph < 3 ? ph : 1)], 0.55 + 0.2 * p);
        }
        for (let tt = c.t; tt < end; tt += 1) {
          B.bass(tt, 0.25, s2, 0.6);
          B.drum(tt, 'W', 0.4);
        }
      } else if (style === 'sad') {
        B.pad(c.t, c.len, sym, 0.5);
        B.bass(c.t, c.len, sym, 0.55);
        for (let tt = c.t; tt < end; tt += 1) {
          let m = B.toneBelow(sym, prev, true);
          if (m < B.melBase - 9) m = B.toneAbove(sym, m + 12, false);
          B.mel(tt, 0.95, m, 0.55);
          prev = m;
        }
      } else {
        // rise（だんだん盛り上がる）/ gentle（やさしく広がる）
        B.pad(c.t, c.len, sym, 0.45 + 0.35 * p);
        const step = style === 'gentle' ? 1 : last ? 0.25 : 0.5;
        for (let tt = c.t; tt < end; tt += step) {
          let m = B.toneAbove(sym, prev, true);
          if (m > wrapHi) m = B.toneAbove(sym, wrapLo + Math.round(p * 5), false);
          B.mel(tt, style === 'gentle' ? 1.6 : step * 0.85, m, (style === 'gentle' ? 0.42 : 0.5) + 0.3 * p);
          prev = m;
        }
        if (style === 'gentle') {
          B.bass(c.t, c.len, sym, 0.45);
        } else {
          B.chord(c.t, c.len * 0.95, sym, 0.35 + 0.3 * p);
          for (let k = 0; k < c.len; k++) B.bass(c.t + k, 0.9, sym, 0.55 + 0.35 * p);
          for (let tt = c.t; tt < end; tt += 0.5) B.drum(tt, 'H', 0.35 + 0.3 * p);
          if (p > 0.5) for (let k = 0; k < c.len; k++) B.drum(c.t + k, 'K', 0.5 + 0.4 * p);
          if (last) B.roll(c.t, c.t + c.len, 'S', 0.125, 0.3, 0.9);
        }
      }
    });
  }
  function eachNote(B, fn) {
    for (const k in B.notes) B.notes[k].forEach(fn);
  }
  function jingleEnd(B) {
    let end = 0;
    eachNote(B, (n) => (end = Math.max(end, n.t + n.d)));
    for (const h of B.drums) end = Math.max(end, h.t + 0.25);
    return end;
  }

  BGM.composeJingle = function (S) {
    const J = BGM.JINGLES_BY_ID[S.jingle] || BGM.JINGLES[0];
    const r = Rng.from('jingle', S.seed, J.id, S.melodySeed || 0);
    const minor = !!J.minor;
    const key = S.key === 'auto' || S.key === undefined || S.key === null ? r.pick([0, 2, 3, 5, 7, 8, 10]) : +S.key;
    const B = new JB(key);
    JGEN[J.id](B, r);
    let end = jingleEnd(B);
    // 決めの音（最後に鳴り始めるメロディ）の位置
    let finalT = 0;
    const lead = B.notes.melody.length ? B.notes.melody : B.notes.chords;
    for (const n of lead) finalT = Math.max(finalT, n.t);

    // ---- 長さの指定に合わせる
    let bpm = S.bpm;
    const target = S.jingleSec > 0 ? S.jingleSec : null;
    if (target) {
      const tailSec = clamp(target * 0.12, 0.3, 1.2); // 最後の少しは余韻ぶん
      const want = Math.max(1, (target - tailSec) / (60 / bpm));
      if (want > end + 1.5) {
        // 長くする：前に盛り上げを足す → 最後の音をのばす → それでも足りなければ少しゆっくりに
        let X = Math.min(16, Math.floor(want - end));
        if (X >= 4) X -= X % 2;
        if (X >= 2) {
          eachNote(B, (n) => (n.t += X));
          B.drums.forEach((h) => (h.t += X));
          buildUp(B, J.build || 'rise', X, minor);
          end += X;
          finalT += X;
        }
        const ext = Math.min(Math.max(0, want - end), 6);
        if (ext > 0) {
          eachNote(B, (n) => { if (n.t + n.d > end - 0.05) n.d += ext; });
          end += ext;
        }
        if (want - end > 0.25) bpm = Math.max(bpm * 0.75, (bpm * end) / want);
      } else if (want < end) {
        // 短くする：最後ののばす音を縮める → それでも長ければ少し速く
        const keep = Math.max(finalT + 0.75, want);
        if (keep < end) {
          for (const k in B.notes) {
            B.notes[k] = B.notes[k].filter((n) => n.t < keep);
            B.notes[k].forEach((n) => { if (n.t + n.d > keep) n.d = keep - n.t; });
          }
          B.drums = B.drums.filter((h) => h.t < keep);
          end = keep;
        }
        if (want < end) bpm = Math.min(bpm * 1.5, (bpm * end) / want);
      }
    }

    // ---- 決めの音にアクセント音をそえる
    const A = S.parts && S.parts.accent;
    const ap = Rng.from('accent-pick', S.seed, J.id);
    const ak = !A || A.inst === 'auto' || !BGM.ACCENTS[A.inst] ? ap.pick(J.accents || ['sparkle']) : A.inst;
    B.accents.push({ t: finalT, k: ak, v: 0.9, pcs: B.ch(minor ? 'i' : 'I').pcs, pan: 0, dir: J.accentDir || 'up' });

    return {
      kind: 'jingle',
      name: J.name,
      bpm: bpm,
      maxSec: target,
      key: key,
      minor: minor,
      keyLabel: keyLabel(key, minor),
      totalBeats: end,
      loopBeats: null,
      fadeStartBeat: null,
      endMode: 'ending',
      sections: [{ label: J.name, startBeat: 0, beats: end }],
      reverb: { decay: 2.0, mix: 0.22 },
      lofi: false,
      humanize: J.id !== 'levelup',
      tracks: B.notes,
      drums: B.drums,
      accents: B.accents,
    };
  };

  BGM._internal = { makeSwing, genMelody, sectionPlan, makeMelCtx, chordIndex, buildChords };
})(typeof window !== 'undefined' ? window : globalThis);
