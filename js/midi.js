/*
 * MIDI 書き出し（Standard MIDI File / フォーマット1）
 *
 * パート（楽器）ごとに1トラックずつ分けて書き出すので、Cubase などの DAW に読み込むと
 * メロディ・伴奏・ベース・ドラム…が別々のトラックになり、好きな音源に差し替えて編集できます。
 * ・テンポ、拍子（4/4）、キー、曲の区切り（マーカー）も書き込みます。
 * ・各トラックには近い音色の GM プログラム番号を入れてあります（GM 音源ならそのまま鳴ります）。
 * ・ドラムは GM の配置（10ch）、アクセント音は効果音ごとに別の高さ＋名前のマーカーで書き込みます。
 * ・音の高さは実際に聞こえる高さ（楽器ごとのオクターブ移動を反映）です。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;
  const PPQ = 480;

  // 楽器ID → [英語名, GMプログラム番号(0始まり)]
  const GM = {
    piano: ['Piano', 0], epiano: ['E.Piano', 4], musicbox: ['Music Box', 10], bell: ['Bell', 14],
    marimba: ['Marimba', 12], flute: ['Flute', 73], whistle: ['Whistle', 78], strings: ['Strings', 48],
    pad: ['Synth Pad', 89], choir: ['Choir', 52], brass: ['Brass', 61], organ: ['Organ', 16],
    synthLead: ['Synth Lead', 81], square: ['Square Lead', 80], pulse12: ['Pulse Lead', 80], triangle8: ['Triangle', 80],
    guitar: ['Acoustic Guitar', 24], harp: ['Harp', 46], koto: ['Koto', 107], shakuhachi: ['Shakuhachi', 77],
    eGuitar: ['Electric Guitar', 29], shamisen: ['Shamisen', 106], bird: ['Bird', 72], sax: ['Sax', 65],
    vibraphone: ['Vibraphone', 11], fiddle: ['Fiddle', 110], tinWhistle: ['Tin Whistle', 72], accordion: ['Accordion', 21],
    theremin: ['Theremin', 85], harpsichord: ['Harpsichord', 6], quena: ['Quena', 73], panFlute: ['Pan Flute', 75],
    charango: ['Charango', 25], celesta: ['Celesta', 8], pizz: ['Pizzicato', 45],
    eBass: ['Electric Bass', 33], synthBass: ['Synth Bass', 38], subBass: ['Sub Bass', 39], woodBass: ['Wood Bass', 32],
    tuba: ['Tuba', 58],
  };
  const PART_EN = { melody: 'Melody', chords: 'Chords', pad: 'Pad', bass: 'Bass', drums: 'Drums', accent: 'Accent FX' };
  const PART_CH = { melody: 0, chords: 1, pad: 2, bass: 3, drums: 9, accent: 4 };

  // ドラムの記号 → GM ドラムの音（キットによって置き換え）
  const DRUM_GM = { K: 36, S: 38, H: 42, O: 46, C: 49, T: 50, M: 47, L: 45, P: 39, W: 37, Z: 70 };
  const KIT_GM = {
    brush: { H: 51, O: 44 },
    sleigh: { H: 54, O: 54, Z: 54, C: 54 },
    folk: { H: 70, O: 70, C: 70 },
  };

  // アクセント音 → [英語名, ノート番号]
  const ACCENT_EN = {
    spring: 'Spring', slide: 'Slide Whistle', whistle: 'Whistle', birds: 'Birds', cuckoo: 'Cuckoo',
    sparkle: 'Sparkle', pop: 'Pop', windchime: 'Wind Chime', sleigh: 'Sleigh Bells', ghost: 'Ghost',
    hyoshigi: 'Hyoshigi', blip: '8bit Blip', whoosh: 'Whoosh',
  };
  const accentKeys = () => Object.keys(BGM.ACCENTS || ACCENT_EN);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const vel = (v) => clamp(Math.round((v === undefined ? 0.8 : v) * 112 + 8), 1, 127);
  const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '');

  /** 1トラック分のイベントを集めて、バイト列にする */
  function Track() {
    this.ev = []; // {tick, order, bytes}
  }
  Track.prototype.add = function (tick, bytes, order) {
    this.ev.push({ tick: Math.max(0, Math.round(tick)), order: order || 0, bytes: bytes, i: this.ev.length });
  };
  Track.prototype.meta = function (tick, type, data, order) {
    this.add(tick, [0xff, type].concat(varLen(data.length), data), order === undefined ? -2 : order);
  };
  Track.prototype.text = function (tick, type, str, order) {
    const b = [];
    for (const ch of ascii(str)) b.push(ch.charCodeAt(0));
    this.meta(tick, type, b, order);
  };
  Track.prototype.toBytes = function (endTick) {
    // 同じ時刻なら：メタ情報 → ノートオフ → その他 → ノートオン
    const ev = this.ev.slice().sort((a, b) => a.tick - b.tick || a.order - b.order || a.i - b.i);
    const out = [];
    let last = 0;
    for (const e of ev) {
      out.push.apply(out, varLen(e.tick - last));
      out.push.apply(out, e.bytes);
      last = e.tick;
    }
    out.push.apply(out, varLen(Math.max(0, Math.round(endTick) - last)));
    out.push(0xff, 0x2f, 0x00);
    return out;
  };

  function varLen(n) {
    n = Math.max(0, Math.floor(n));
    const b = [n & 0x7f];
    while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
    return b;
  }

  function noteTrack(T, ch, notes, endBeat, shift) {
    for (const n of notes) {
      if (n.t >= endBeat) continue;
      const m = clamp(Math.round(n.m + (shift || 0)), 0, 127);
      const on = n.t * PPQ;
      const off = Math.min(n.t + Math.max(n.d, 0.02), endBeat) * PPQ;
      T.add(on, [0x90 | ch, m, vel(n.v)], 1);
      T.add(Math.max(on + 1, off), [0x80 | ch, m, 0], -1);
    }
  }

  /**
   * 作曲データを MIDI ファイルにする
   * @param song  composeBGM / composeJingle の結果
   * @param parts { melody:{on,inst}, ... } 鳴らしているパートだけ書き出します
   * @returns Blob (audio/midi)
   */
  BGM.encodeMIDI = function (song, parts, opts) {
    opts = opts || {};
    const endBeat = song.loopBeats || song.totalBeats;
    const endTick = endBeat * PPQ;
    const tracks = [];

    // ---- 1トラック目：テンポ・拍子・キー・曲の区切り
    const C = new Track();
    C.text(0, 0x03, opts.title || 'BGM');
    const usq = Math.round(60000000 / song.bpm);
    C.meta(0, 0x51, [(usq >> 16) & 0xff, (usq >> 8) & 0xff, usq & 0xff]);
    C.meta(0, 0x58, [4, 2, 24, 8]);
    // キー：五度圏での位置（♯の数、♭はマイナス）
    const sf = (((song.key + (song.minor ? 3 : 0)) * 7) % 12 + 12) % 12;
    C.meta(0, 0x59, [(sf > 6 ? sf - 12 : sf) & 0xff, song.minor ? 1 : 0]);
    // 曲の区切り（MIDI の文字は英数字だけなので、日本語の名前は英語にする）
    const SEC_EN = { 'イントロ': 'Intro', 'エンディング': 'Ending' };
    if (song.sections) for (const s of song.sections) C.text(s.startBeat * PPQ, 0x06, song.kind === 'jingle' ? 'Jingle' : SEC_EN[s.label] || ascii(s.label) || 'Section');
    if (song.loopBeats) C.text(endTick, 0x06, 'Loop End');
    if (opts.credit) C.text(0, 0x01, opts.credit);
    tracks.push(C);

    // ---- 楽器のパート
    for (const part of ['melody', 'chords', 'pad', 'bass']) {
      const P = parts[part];
      const notes = (song.tracks && song.tracks[part]) || [];
      if (!P || !P.on || !notes.length) continue;
      const inst = BGM.INSTRUMENTS[P.inst];
      const gm = GM[P.inst] || [P.inst, 0];
      const ch = PART_CH[part];
      const T = new Track();
      T.text(0, 0x03, PART_EN[part] + ' - ' + gm[0]);
      T.text(0, 0x04, gm[0]);
      T.add(0, [0xc0 | ch, gm[1]], -1);
      noteTrack(T, ch, notes, endBeat, inst ? BGM.instShift(inst, part) : 0);
      tracks.push(T);
    }

    // ---- ドラム（GM 配置・10ch）
    const D = parts.drums;
    if (D && D.on && song.drums && song.drums.length) {
      const T = new Track();
      T.text(0, 0x03, 'Drums - ' + ascii(D.inst || 'standard'));
      const map = Object.assign({}, DRUM_GM, KIT_GM[D.inst] || {});
      noteTrack(T, 9, song.drums.map((h) => ({ t: h.t, d: 0.125, m: map[h.k] || 37, v: h.v })), endBeat, 0);
      tracks.push(T);
    }

    // ---- アクセント音：効果音ごとに別の高さ（C3から順に）＋名前のマーカー
    const A = parts.accent;
    if (A && A.on && song.accents && song.accents.length) {
      const keys = accentKeys();
      const T = new Track();
      const ch = PART_CH.accent;
      T.text(0, 0x03, 'Accent FX');
      for (const a of song.accents) {
        if (a.t >= endBeat) continue;
        const name = ACCENT_EN[a.k] || a.k;
        T.text(a.t * PPQ, 0x06, name);
      }
      noteTrack(T, ch, song.accents.map((a) => ({ t: a.t, d: 0.5, m: 48 + Math.max(0, keys.indexOf(a.k)), v: a.v })), endBeat, 0);
      tracks.push(T);
    }

    // ---- ファイルにまとめる
    const bytes = [];
    const str = (s) => { for (const ch of s) bytes.push(ch.charCodeAt(0)); };
    const u32 = (v) => bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
    const u16 = (v) => bytes.push((v >> 8) & 0xff, v & 0xff);
    str('MThd'); u32(6); u16(1); u16(tracks.length); u16(PPQ);
    for (const T of tracks) {
      const b = T.toBytes(endTick);
      str('MTrk'); u32(b.length);
      for (let i = 0; i < b.length; i++) bytes.push(b[i]);
    }
    return new Blob([new Uint8Array(bytes)], { type: 'audio/midi' });
  };

  /** 書き出されるトラックの一覧（画面の説明用） */
  BGM.midiTrackCount = function (song, parts) {
    let n = 0;
    for (const p of ['melody', 'chords', 'pad', 'bass']) if (parts[p] && parts[p].on && song.tracks && (song.tracks[p] || []).length) n++;
    if (parts.drums && parts.drums.on && song.drums && song.drums.length) n++;
    if (parts.accent && parts.accent.on && song.accents && song.accents.length) n++;
    return n;
  };
})(typeof window !== 'undefined' ? window : globalThis);
