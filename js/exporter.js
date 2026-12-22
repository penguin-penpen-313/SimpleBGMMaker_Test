/*
 * ファイル書き出し（WAV / MP3）
 * WAV  : 無圧縮・高音質。ループ曲にはループ位置（smpl チャンク）も書き込みます。
 * MP3  : lamejs（LAME の JavaScript 版, LGPL）で変換します。MP3 を選んだときだけ読み込みます。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;

  BGM.encodeWAV = function (res, opts) {
    opts = opts || {};
    const bits = opts.bitDepth === 24 ? 24 : 16;
    const bps = bits / 8;
    const ch = res.channels;
    const nc = ch.length;
    const n = res.length;
    const sr = res.sampleRate;
    const dataBytes = n * nc * bps;
    const loop = opts.loop || null;
    const smplBytes = loop ? 8 + 60 : 0;
    const total = 12 + 24 + 8 + dataBytes + (dataBytes % 2) + smplBytes;
    const buf = new ArrayBuffer(total);
    const dv = new DataView(buf);
    let p = 0;
    const str = (s) => { for (let i = 0; i < s.length; i++) dv.setUint8(p++, s.charCodeAt(i)); };
    const u32 = (v) => { dv.setUint32(p, v, true); p += 4; };
    const u16 = (v) => { dv.setUint16(p, v, true); p += 2; };

    str('RIFF'); u32(total - 8); str('WAVE');
    str('fmt '); u32(16); u16(1); u16(nc); u32(sr); u32(sr * nc * bps); u16(nc * bps); u16(bits);
    str('data'); u32(dataBytes);
    // ディザ用の簡単な乱数（毎回同じ結果になるよう固定）
    let seed = 22222;
    const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    if (bits === 16) {
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < nc; c++) {
          let v = ch[c][i] * 32767 + (rnd() - rnd());
          v = Math.max(-32768, Math.min(32767, Math.round(v)));
          dv.setInt16(p, v, true);
          p += 2;
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < nc; c++) {
          let v = Math.round(ch[c][i] * 8388607);
          v = Math.max(-8388608, Math.min(8388607, v));
          dv.setUint8(p, v & 0xff);
          dv.setUint8(p + 1, (v >> 8) & 0xff);
          dv.setUint8(p + 2, (v >> 16) & 0xff);
          p += 3;
        }
      }
    }
    if (dataBytes % 2) dv.setUint8(p++, 0);
    if (loop) {
      str('smpl'); u32(60);
      u32(0); u32(0); u32(Math.round(1e9 / sr)); u32(60); u32(0); u32(0); u32(0);
      u32(1); u32(0);
      u32(0); u32(0); u32(loop.start); u32(loop.end); u32(0); u32(0);
    }
    return new Blob([buf], { type: 'audio/wav' });
  };

  let lamePromise = null;
  BGM.loadLame = function () {
    if (G.lamejs) return Promise.resolve(G.lamejs);
    if (lamePromise) return lamePromise;
    lamePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/lamejs/lame.min.js';
      s.onload = () => (G.lamejs ? resolve(G.lamejs) : reject(new Error((BGM.tr || ((a) => a))('MP3エンコーダを初期化できませんでした', 'Could not initialize the MP3 encoder'))));
      s.onerror = () => {
        lamePromise = null;
        reject(new Error((BGM.tr || ((a) => a))('MP3エンコーダ（vendor/lamejs/lame.min.js）を読み込めませんでした', 'Could not load the MP3 encoder (vendor/lamejs/lame.min.js)')));
      };
      document.head.appendChild(s);
    });
    return lamePromise;
  };

  BGM.encodeMP3 = async function (res, opts) {
    opts = opts || {};
    const lame = await BGM.loadLame();
    const kbps = opts.kbps || 192;
    const enc = new lame.Mp3Encoder(2, res.sampleRate, kbps);
    const n = res.length;
    const toI16 = (f) => {
      const o = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) {
        const v = Math.max(-1, Math.min(1, f[i]));
        o[i] = v < 0 ? v * 32768 : v * 32767;
      }
      return o;
    };
    const L = toI16(res.channels[0]);
    const R = toI16(res.channels[1] || res.channels[0]);
    const block = 1152;
    const parts = [];
    let k = 0;
    for (let i = 0; i < n; i += block) {
      const b = enc.encodeBuffer(L.subarray(i, i + block), R.subarray(i, i + block));
      if (b.length) parts.push(b);
      if (++k % 300 === 0) {
        if (opts.onProgress) opts.onProgress(i / n);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const f = enc.flush();
    if (f.length) parts.push(f);
    if (opts.onProgress) opts.onProgress(1);
    return new Blob(parts, { type: 'audio/mpeg' });
  };
})(typeof window !== 'undefined' ? window : globalThis);
