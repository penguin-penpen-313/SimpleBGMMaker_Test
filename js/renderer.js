/*
 * レンダラー：作曲データ（音符の並び）を実際の音声データにする
 *
 * ・ループ：曲の最後からはみ出した残響を曲の頭に重ねてから切るので、
 *   くり返し再生したとき、つなぎ目で音が途切れたり「プツッ」と鳴ったりしません。
 * ・フェードアウト：最後の数秒を自然なカーブで小さくします。
 * ・しっかり終わる：最後の和音の余韻が消えるまで収録します。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;

  const PART_GAIN = { melody: 1.2, chords: 0.5, pad: 0.35, bass: 0.8, drums: 0.85, accent: 0.6 };
  const PART_PAN = { melody: 0.0, chords: -0.12, pad: 0.12, bass: 0, drums: 0 };
  const PART_SEND = { melody: 0.32, chords: 0.3, pad: 0.45, bass: 0.05, drums: 1, accent: 0.35 };
  // ドラムの音が鳴り終わるまでの最大時間（秒）
  const DRUM_TAIL = { K: 3.2, S: 1, H: 0.4, O: 2.2, C: 7.5, T: 2, M: 2.2, L: 4.5, P: 0.8, W: 0.3, Z: 0.4 };

  function makeIR(ctx, decay, seed) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * decay);
    const pre = Math.floor(0.012 * sr);
    const buf = ctx.createBuffer(2, len + pre, sr);
    const rng = BGM.Rng.from('ir', seed);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        const env = Math.exp((-6.9 * i) / (sr * decay));
        const cf = 0.65 * (1 - x) + 0.06; // 後半ほどこもった響きに
        lp += cf * (rng.next() * 2 - 1 - lp);
        d[pre + i] = lp * env;
      }
    }
    return buf;
  }

  /**
   * 曲をレンダリングする
   * @param song   composeBGM / composeJingle の結果
   * @param parts  { melody:{on,inst,vol}, ..., drums:{on,inst(kit),vol} }
   * @param opts   { sampleRate, onProgress }
   */
  BGM.renderSong = async function (song, parts, opts) {
    opts = opts || {};
    const sr = opts.sampleRate || 44100;
    const spb = 60 / song.bpm;
    const mainSec = song.totalBeats * spb;
    const loop = song.endMode === 'loop';
    const tail = loop ? Math.min(6, mainSec) : song.endMode === 'fade' ? 0.5 : 4.5;
    const totalSec = mainSec + tail + 0.05;
    const len = Math.ceil(totalSec * sr);
    const seed = BGM.hashString(JSON.stringify([song.key, song.bpm, song.totalBeats, song.name]));
    const progress = (p) => { if (opts.onProgress) opts.onProgress(p); };

    // 1回目：楽器の音（ch0-1）と、残響へ送る音（ch2-3）を同時に作る
    const ctx = new OfflineAudioContext(4, len, sr);
    ctx.destination.channelCount = 4;
    ctx.destination.channelInterpretation = 'discrete';
    const V = BGM.makeVoiceEnv(ctx, seed);
    const hum = BGM.Rng.from('humanize', seed);
    const master = ctx.createGain(); // 楽器の音（ドライ）
    const revIn = ctx.createGain(); // 残響へ送る音
    const merger = ctx.createChannelMerger(4);
    [[master, 0], [revIn, 2]].forEach(([node, ch]) => {
      const sp = ctx.createChannelSplitter(2);
      node.connect(sp);
      sp.connect(merger, 0, ch);
      sp.connect(merger, 1, ch + 1);
    });
    merger.connect(ctx.destination);

    const jitterT = () => (song.humanize ? (hum.next() - 0.5) * 0.008 : 0);
    const jitterV = () => (song.humanize ? 1 + (hum.next() - 0.5) * 0.1 : 1);

    // ブラウザは「配線済みの音」をまだ鳴っていなくても・鳴り終わっていても毎回計算するため、
    // 全部の音を最初に配線すると非常に遅くなる。そこで「いつ・何を鳴らすか」の予定表を作り、
    // レンダリングを1秒ごとに一時停止して、少し先の音だけ配線し、鳴り終わった音は外す。
    const jobs = [];

    // ---- 各パート
    for (const part of ['melody', 'chords', 'pad', 'bass']) {
      const P = parts[part];
      const notes = song.tracks[part] || [];
      if (!P || !P.on || !notes.length) continue;
      const inst = BGM.INSTRUMENTS[P.inst];
      if (!inst) continue;
      const tg = ctx.createGain();
      tg.gain.value = PART_GAIN[part] * (P.vol === undefined ? 1 : P.vol) * BGM.instLevel(inst, part);
      let dest = tg;
      if (inst.bus) {
        const b = inst.bus(ctx);
        b.output.connect(tg);
        dest = b.input;
      }
      const pan = ctx.createStereoPanner();
      pan.pan.value = PART_PAN[part];
      tg.connect(pan).connect(master);
      const send = ctx.createGain();
      send.gain.value = PART_SEND[part];
      pan.connect(send).connect(revIn);
      // パートごとのビブラート（揺れ）
      let vibNode = null;
      if (inst.vib) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = inst.vibRate * (0.97 + hum.next() * 0.06);
        vibNode = ctx.createGain();
        vibNode.gain.value = inst.vib;
        lfo.connect(vibNode);
        lfo.start(0);
        lfo.stop(totalSec);
      }
      const shift = BGM.instShift(inst, part);
      for (const n of notes) {
        const time = Math.max(0, n.t * spb + jitterT());
        if (time >= totalSec - 0.01) continue;
        const dur = Math.max(0.02, n.d * spb);
        const note = {
          time: time,
          dur: dur,
          midi: n.m + shift,
          vel: Math.min(1, n.v * jitterV()),
          role: part,
          vib: n.vib,
          vibRate: n.vibRate,
        };
        jobs.push({
          time: time,
          run() {
            V.vib = vibNode;
            const vo = ctx.createGain();
            vo.connect(dest);
            const stop = inst.play(V, vo, note);
            return { node: vo, stop: (typeof stop === 'number' ? stop : time + dur + 4) + 0.05 };
          },
        });
      }
    }

    // ---- ドラム
    const D = parts.drums;
    if (D && D.on && song.drums && song.drums.length) {
      const kit = BGM.KITS[D.inst] || BGM.KITS.standard;
      const bus = ctx.createGain();
      bus.gain.value = PART_GAIN.drums * (D.vol === undefined ? 1 : D.vol) * (kit.level || 1);
      let busEnd = bus;
      if (kit.busLP) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = kit.busLP;
        bus.connect(lp);
        busEnd = lp;
      }
      busEnd.connect(master);
      const send = ctx.createGain();
      send.gain.value = kit.send;
      busEnd.connect(send).connect(revIn);
      const outs = {};
      const outFor = (k) => {
        if (!outs[k]) {
          const p = ctx.createStereoPanner();
          p.pan.value = BGM.DRUM_PAN[k] || 0;
          p.connect(bus);
          outs[k] = p;
        }
        return outs[k];
      };
      for (const h of song.drums) {
        const time = Math.max(0, h.t * spb + jitterT() * 0.6);
        if (time >= totalSec - 0.01) continue;
        const vel = Math.min(1, h.v * jitterV());
        const k = h.k;
        jobs.push({
          time: time,
          run() {
            const vo = ctx.createGain();
            BGM.playDrum(V, () => vo, D.inst, k, time, vel);
            vo.connect(outFor(k));
            return { node: vo, stop: time + ((kit.tails && kit.tails[k]) || DRUM_TAIL[k] || 2) };
          },
        });
      }
    }

    // ---- アクセント音（ときどき鳴る効果音）
    const AC = parts.accent;
    if (AC && AC.on && song.accents && song.accents.length) {
      const bus = ctx.createGain();
      bus.gain.value = PART_GAIN.accent * (AC.vol === undefined ? 1 : AC.vol);
      bus.connect(master);
      const send = ctx.createGain();
      send.gain.value = PART_SEND.accent;
      bus.connect(send).connect(revIn);
      for (const a of song.accents) {
        const snd = BGM.ACCENTS[a.k];
        if (!snd) continue;
        const time = Math.max(0, a.t * spb - (snd.pre || 0));
        if (time >= totalSec - 0.01) continue;
        jobs.push({
          time: time,
          run() {
            const vo = ctx.createGain();
            vo.gain.value = snd.level || 1;
            const pan = ctx.createStereoPanner();
            pan.pan.value = a.pan || 0;
            vo.connect(pan).connect(bus);
            const stop = snd.play(V, vo, { time: time, vel: a.v, pcs: a.pcs, dir: a.dir });
            return { node: pan, stop: (typeof stop === 'number' ? stop : time + 4) + 0.05 };
          },
        });
      }
    }

    // ---- 予定表にそって少しずつ配線しながらレンダリング
    jobs.sort((a, b) => a.time - b.time);
    const live = [];
    let next = 0;
    const scheduleUntil = (limit) => {
      while (next < jobs.length && jobs[next].time < limit) live.push(jobs[next++].run());
    };
    const cleanup = (now) => {
      let w = 0;
      for (let i = 0; i < live.length; i++) {
        if (live[i].stop < now) live[i].node.disconnect();
        else live[w++] = live[i];
      }
      live.length = w;
    };
    const AHEAD = 0.05;
    const points = [];
    for (let T = 1; T < totalSec - 0.05; T += 1) points.push((Math.floor((T * sr) / 128) * 128) / sr);
    let lazy = typeof ctx.suspend === 'function' && points.length > 0;
    if (lazy) {
      try {
        points.forEach((at, i) => {
          ctx.suspend(at).then(() => {
            cleanup(at);
            scheduleUntil((i + 1 < points.length ? points[i + 1] : Infinity) + AHEAD);
            progress((0.85 * at) / totalSec);
            ctx.resume();
          });
        });
      } catch (e) {
        lazy = false; // 一時停止に未対応のブラウザ：全部まとめて配線（遅いが結果は同じ）
      }
    }
    scheduleUntil(lazy ? points[0] + AHEAD : Infinity);

    const pass1 = await ctx.startRendering();
    progress(0.85);

    // 2回目：残響（リバーブ）。残響の高音はもともと弱いので、半分のサンプリングレートで計算して高速化
    const rv = song.reverb || { decay: 1.8, mix: 0.2 };
    const send = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
    send.copyToChannel(pass1.getChannelData(2), 0);
    send.copyToChannel(pass1.getChannelData(3), 1);
    const rsr = Math.round(sr / 2);
    const rctx = new OfflineAudioContext(2, Math.ceil(totalSec * rsr), rsr);
    const rsrc = rctx.createBufferSource();
    rsrc.buffer = send;
    const conv = rctx.createConvolver();
    conv.buffer = makeIR(rctx, rv.decay, seed);
    rsrc.connect(conv).connect(rctx.destination);
    rsrc.start(0);
    const wet = await rctx.startRendering();
    progress(0.95);

    // 3回目：楽器の音＋残響をまとめて、コンプレッサーで音を整える
    const dry = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
    dry.copyToChannel(pass1.getChannelData(0), 0);
    dry.copyToChannel(pass1.getChannelData(1), 1);
    const mctx = new OfflineAudioContext(2, len, sr);
    const mix = mctx.createGain();
    mix.gain.value = 0.7;
    const d = mctx.createBufferSource();
    d.buffer = dry;
    d.connect(mix);
    const w = mctx.createBufferSource();
    w.buffer = wet;
    const wg = mctx.createGain();
    wg.gain.value = rv.mix * 1.6;
    w.connect(wg).connect(mix);
    let chainEnd = mix;
    if (song.lofi) {
      const lp = mctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 6500;
      lp.Q.value = 0.5;
      chainEnd.connect(lp);
      chainEnd = lp;
    }
    const comp = mctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.006;
    comp.release.value = 0.25;
    chainEnd.connect(comp).connect(mctx.destination);
    d.start(0);
    w.start(0);
    const rendered = await mctx.startRendering();
    progress(1);
    return postProcess(rendered, song, sr, mainSec, seed);
  };

  function postProcess(buf, song, sr, mainSec, seed) {
    const src = [buf.getChannelData(0), buf.getChannelData(1)];
    let out;
    let loopInfo = null;
    if (song.endMode === 'loop') {
      // はみ出した余韻を頭に重ねる → くり返したときに自然につながる
      const L = Math.round(mainSec * sr);
      out = src.map((ch) => {
        const r = new Float32Array(L);
        r.set(ch.subarray(0, L));
        for (let i = L; i < ch.length; i++) r[(i - L) % L] += ch[i];
        return r;
      });
      loopInfo = { start: 0, end: L - 1 };
    } else if (song.endMode === 'fade') {
      const fs = Math.round(song.fadeStartBeat * (60 / song.bpm) * sr);
      const fe = Math.round(mainSec * sr);
      out = src.map((ch) => {
        const r = new Float32Array(fe);
        r.set(ch.subarray(0, fe));
        for (let i = fs; i < fe; i++) {
          const x = (i - fs) / (fe - fs);
          r[i] *= Math.pow(Math.cos((x * Math.PI) / 2), 1.6);
        }
        return r;
      });
    } else {
      out = src.map((ch) => Float32Array.from(ch));
    }

    // Lo-fi：レコードのようなかすかなノイズ
    if (song.lofi) {
      const rng = BGM.Rng.from('vinyl', seed);
      const n = out[0].length;
      let lp = 0;
      for (let i = 0; i < n; i++) {
        lp += 0.05 * (rng.next() * 2 - 1 - lp);
        let v = lp * 0.006;
        if (rng.next() < 5 / sr) v += (rng.next() - 0.5) * 0.08;
        out[0][i] += v;
        out[1][i] += v * 0.9;
      }
    }

    // 音量をそろえる（ピークを -1dBFS に）
    let peak = 0;
    for (const ch of out) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
    const g = peak > 0 ? 0.891 / peak : 1;
    for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= g;

    // しっかり終わる：余韻が消えたところで切る
    if (song.endMode !== 'loop' && song.endMode !== 'fade') {
      const th = Math.pow(10, -66 / 20);
      let last = 0;
      for (const ch of out) for (let i = ch.length - 1; i > last; i--) if (Math.abs(ch[i]) > th) { last = i; break; }
      const end = Math.min(out[0].length, last + Math.round(0.05 * sr));
      out = out.map((ch) => ch.slice(0, end));
    }
    // 長さの指定（ジングル）：それより長ければ、最後を自然に小さくしてぴったりで切る
    if (song.maxSec && song.endMode !== 'loop') {
      const maxN = Math.round(song.maxSec * sr);
      if (out[0].length > maxN) {
        const fl = Math.round(Math.min(0.8, Math.max(0.15, song.maxSec * 0.15)) * sr);
        out = out.map((ch) => {
          const r = ch.slice(0, maxN);
          for (let i = 0; i < fl; i++) r[maxN - fl + i] *= Math.pow(Math.cos(((i / fl) * Math.PI) / 2), 1.6);
          return r;
        });
      }
    }
    // 終わりのクリック音防止（ループ以外）
    if (song.endMode !== 'loop') {
      const f = Math.min(out[0].length, Math.round(0.02 * sr));
      for (const ch of out) for (let i = 0; i < f; i++) ch[ch.length - 1 - i] *= i / f;
    }

    return {
      channels: out,
      sampleRate: sr,
      length: out[0].length,
      duration: out[0].length / sr,
      loop: loopInfo,
      song: song,
      peakGain: g,
    };
  }

  BGM.PART_GAIN = PART_GAIN;
})(typeof window !== 'undefined' ? window : globalThis);
