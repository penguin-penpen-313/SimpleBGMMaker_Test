/*
 * 音楽理論まわり（音階・コード・和音の積み方）
 * ここにあるのは「音階」「コード進行の型」など、誰でも自由に使える一般的な音楽の決まりごとだけです。
 * 既存の曲のメロディや伴奏データは一切含みません。
 */
(function (G) {
  'use strict';
  const BGM = (G.BGM = G.BGM || {});

  const NOTE_NAMES = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];
  const NOTE_NAMES_JA = ['ド', 'ド#', 'レ', 'ミ♭', 'ミ', 'ファ', 'ファ#', 'ソ', 'ラ♭', 'ラ', 'シ♭', 'シ'];

  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    majorPenta: [0, 2, 4, 7, 9],
    minorPenta: [0, 3, 5, 7, 10],
    yonaMinor: [0, 2, 3, 7, 8], // ヨナ抜き短音階（和風）
    yonaMajor: [0, 2, 4, 7, 9], // ヨナ抜き長音階
  };

  const DEG = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
  const RE = /^([b#]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(.*)$/;

  /**
   * ローマ数字のコード記号を解析する。
   * 大文字=メジャー、小文字=マイナー。例: I, vi, bVII, IVM7, ii7, V7sus4, io7
   */
  function parseChord(sym) {
    const m = RE.exec(sym);
    if (!m) throw new Error('コード記号を解析できません: ' + sym);
    const up = m[2] === m[2].toUpperCase();
    const root = (DEG[m[2].toUpperCase()] + (m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0) + 12) % 12;
    const T = {
      '': up ? [0, 4, 7] : [0, 3, 7],
      'o': [0, 3, 6],
      'o7': [0, 3, 6, 9],
      'ø7': [0, 3, 6, 10],
      '+': [0, 4, 8],
      '7': up ? [0, 4, 7, 10] : [0, 3, 7, 10],
      'M7': up ? [0, 4, 7, 11] : [0, 3, 7, 11],
      '6': up ? [0, 4, 7, 9] : [0, 3, 7, 9],
      'sus4': [0, 5, 7],
      'sus2': [0, 2, 7],
      '7sus4': [0, 5, 7, 10],
      'add9': up ? [0, 4, 7, 14] : [0, 3, 7, 14],
      '9': up ? [0, 4, 7, 10, 14] : [0, 3, 7, 10, 14],
      'M9': [0, 4, 7, 11, 14],
      '5': [0, 7],
    };
    if (!(m[3] in T)) throw new Error('コード記号を解析できません: ' + sym);
    return { sym: sym, root: root, iv: T[m[3]] };
  }

  function parseProg(str) {
    return str.trim().split(/\s+/).map(parseChord);
  }

  const mod12 = (x) => ((x % 12) + 12) % 12;

  /** キーを考慮した実際のコード（音名の集合など）を作る */
  function realizeChord(c, key, s, len) {
    const pcs = [];
    for (const i of c.iv) {
      const pc = mod12(key + c.root + i);
      if (pcs.indexOf(pc) < 0) pcs.push(pc);
    }
    let third = null, fifth = null, seventh = null;
    for (const i of c.iv) {
      const r = i % 12;
      if (r === 3 || r === 4) third = r;
      else if (r === 6 || r === 7 || r === 8) fifth = r;
      else if (r === 9 || r === 10 || r === 11) seventh = r;
    }
    if (third === null) {
      if (c.iv.indexOf(5) >= 0) third = 5;
      else if (c.iv.indexOf(2) >= 0) third = 2;
    }
    return {
      sym: c.sym,
      rootPc: mod12(key + c.root),
      pcs: pcs,
      third: third,
      fifth: fifth === null ? 7 : fifth,
      seventh: seventh,
      s: s,
      len: len,
    };
  }

  function sameChord(a, b) {
    if (!a || !b) return false;
    if (a.rootPc !== b.rootPc || a.pcs.length !== b.pcs.length) return false;
    for (let i = 0; i < a.pcs.length; i++) if (b.pcs.indexOf(a.pcs[i]) < 0) return false;
    return true;
  }

  /** 指定範囲内で、音名の集合に含まれる音（MIDI番号）を低い順に列挙 */
  function pitchesInRange(pcs, lo, hi) {
    const out = [];
    for (let m = lo; m <= hi; m++) if (pcs.indexOf(mod12(m)) >= 0) out.push(m);
    return out;
  }

  function nearestIndex(arr, m) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < arr.length; i++) {
      const d = Math.abs(arr[i] - m);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  /**
   * コードに合わせて音階を調整する。
   * 音階にないコードの音があるとき、その半音隣の音階音（ぶつかる音）をコードの音に置き換える。
   */
  function adaptScale(scalePcs, chordPcs) {
    const set = scalePcs.slice();
    for (const c of chordPcs) {
      if (set.indexOf(c) >= 0) continue;
      for (const nb of [mod12(c + 1), mod12(c - 1)]) {
        const k = set.indexOf(nb);
        if (k >= 0 && chordPcs.indexOf(nb) < 0) set.splice(k, 1);
      }
      set.push(c);
    }
    return set.sort((a, b) => a - b);
  }

  function voiceLeadCost(a, b) {
    let c = 0;
    for (const x of a) {
      let md = Infinity;
      for (const y of b) md = Math.min(md, Math.abs(x - y));
      c += md;
    }
    for (const y of b) {
      let md = Infinity;
      for (const x of a) md = Math.min(md, Math.abs(x - y));
      c += md;
    }
    return c * 0.5;
  }

  /**
   * 和音の積み方（ボイシング）を決める。
   * 前の和音からなるべく動かない＝自然に聞こえる積み方を選ぶ。
   */
  function voiceChord(pcs, prev, lo, hi, opts) {
    opts = opts || {};
    const options = pcs.map((pc) => pitchesInRange([pc], lo, hi));
    if (options.some((o) => o.length === 0)) {
      // 範囲が狭すぎる場合は広げて再試行
      return voiceChord(pcs, prev, lo - 6, hi + 6, opts);
    }
    const center = opts.center !== undefined ? opts.center : (lo + hi) / 2;
    let best = null, bestCost = Infinity;
    const cur = [];
    const rec = (i) => {
      if (i === options.length) {
        const s = cur.slice().sort((a, b) => a - b);
        let cost = 0;
        const span = s[s.length - 1] - s[0];
        if (span > (opts.maxSpan || 14)) cost += (span - (opts.maxSpan || 14)) * 3;
        for (let k = 1; k < s.length; k++) {
          const iv = s[k] - s[k - 1];
          if (iv === 0) cost += 100;
          else if (iv === 1) cost += 7;
          else if (iv === 2 && s[k - 1] < 55) cost += 4;
        }
        let mean = 0;
        for (const x of s) mean += x;
        mean /= s.length;
        if (prev && prev.length) cost += voiceLeadCost(s, prev);
        cost += Math.abs(mean - center) * (prev && prev.length ? 0.35 : 1);
        if (cost < bestCost) { bestCost = cost; best = s; }
        return;
      }
      for (const m of options[i]) {
        cur.push(m);
        rec(i + 1);
        cur.pop();
      }
    };
    rec(0);
    return best;
  }

  BGM.theory = {
    NOTE_NAMES, NOTE_NAMES_JA, SCALES, parseChord, parseProg, realizeChord, sameChord,
    pitchesInRange, nearestIndex, adaptScale, voiceChord, mod12,
  };
})(typeof window !== 'undefined' ? window : globalThis);
