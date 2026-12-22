/*
 * 再生（プレビュー）
 *
 * 2つの再生方式があります。どちらも鳴らす音はダウンロードされるファイルと同じです。
 *
 * ・webaudio：Web Audio API（AudioBufferSourceNode）で鳴らす。ループのつなぎ目もすき間なく再生できる。
 *   パソコン・Android ではこちら。
 * ・media   ：WAV にしてから標準の <audio> で鳴らす。iPhone / iPad ではこちら。
 *   iOS / iPadOS の Safari（と、Safari の仕組みを使う X・Discord などのアプリ内ブラウザ）では、
 *     1) 消音モード（本体横のスイッチ）だと Web Audio の音が鳴らない
 *     2) 曲のサンプリングレート（44.1kHz）と本体の出力（48kHz など）が違うと、
 *        Web Audio の変換処理で音がひずむ・プチプチすることがある（Bluetooth 接続時など）
 *     3) 電話・通知・アプリ切り替えのあと、Web Audio が「interrupted」のまま止まることがある
 *   という既知の問題があり、標準の <audio> で鳴らすとこれらを避けられます。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;

  /** iPhone / iPad / iPod（iPadOS はパソコン版の表示を名乗るのでタッチ対応で判定） */
  BGM.isIOS = function () {
    const ua = navigator.userAgent || '';
    return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  };

  // ごく短い無音の WAV（<audio> の再生許可を、ボタンを押したときにもらっておくため）
  let silentUrl = null;
  function getSilentUrl() {
    if (!silentUrl) {
      const n = 2205;
      const z = new Float32Array(n);
      silentUrl = URL.createObjectURL(BGM.encodeWAV({ channels: [z, z], sampleRate: 44100, length: n }, { bitDepth: 16 }));
    }
    return silentUrl;
  }

  /**
   * @param opts.onChange  再生・停止の状態が変わったときに呼ばれる
   * @param opts.onBlocked ブラウザに再生を止められたときに呼ばれる
   * @param opts.isLoop    「くり返し再生」がオンかどうかを返す関数
   */
  BGM.makePlayer = function (opts) {
    const P = {
      engine: 'webaudio', // 実際に使っている方式
      pref: 'auto', // 設定（auto / webaudio / media）
      res: null,
      playing: false,
      offset: 0,
      duration: 0,
    };
    const notify = () => opts.onChange && opts.onChange();
    const loopOn = () => !!(opts.isLoop && opts.isLoop());

    // ------------------------------------------------------------ Web Audio 方式
    const W = { ctx: null, buffer: null, src: null, startAt: 0 };

    function setPlaybackSession() {
      // iOS 17 以降：消音モードでも鳴る「再生」用の音声セッションにする（未対応なら何もしない）
      try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }
    }
    function wCtx() {
      if (W.ctx && W.ctx.state === 'closed') { W.ctx = null; W.buffer = null; }
      if (!W.ctx) {
        setPlaybackSession();
        const AC = G.AudioContext || G.webkitAudioContext;
        W.ctx = new AC();
        W.buffer = null;
        W.ctx.onstatechange = () => {
          // 電話や他のアプリで止められた（Safari の "interrupted" など）
          if (W.ctx && W.ctx.state !== 'running' && P.playing && P.engine === 'webaudio') {
            P.offset = wPosition();
            stopSource();
            P.playing = false;
            notify();
          }
        };
      }
      // "suspended" だけでなく Safari の "interrupted" も、ボタン操作の中で再開を試みる
      if (W.ctx.state !== 'running') {
        const p = W.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      return W.ctx;
    }
    function wBuffer() {
      const ctx = wCtx();
      if (!W.buffer && P.res) {
        const b = ctx.createBuffer(2, P.res.length, P.res.sampleRate);
        b.copyToChannel(P.res.channels[0], 0);
        b.copyToChannel(P.res.channels[1], 1);
        W.buffer = b;
      }
      return W.buffer;
    }
    function stopSource() {
      if (W.src) {
        const s = W.src;
        W.src = null;
        try { s.stop(); } catch (e) { /* すでに止まっている */ }
        try { s.disconnect(); } catch (e) { /* 何もしない */ }
      }
    }
    function wPosition() {
      if (!W.src || !W.ctx) return P.offset;
      const el = W.ctx.currentTime - W.startAt;
      return W.src.loop ? ((el % P.duration) + P.duration) % P.duration : Math.min(el, P.duration);
    }
    function wPlay(off, loop) {
      const ctx = wCtx();
      const buf = wBuffer();
      if (!buf) return;
      stopSource();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      src.connect(ctx.destination);
      src.start(0, off);
      W.src = src;
      W.startAt = ctx.currentTime - off;
      src.onended = () => {
        if (W.src === src) {
          W.src = null;
          P.playing = false;
          P.offset = 0;
          notify();
        }
      };
    }

    // ------------------------------------------------------------ 標準 <audio> 方式
    const M = { el: null, url: null, seamUrl: null, seam: null, unlocked: false, srcIs: null, seq: 0, active: false };

    function mEl() {
      if (!M.el) {
        const a = document.createElement('audio');
        a.preload = 'auto';
        a.setAttribute('playsinline', '');
        // active：この <audio> で曲を鳴らしている間だけ true（止めた後に遅れて届くイベントや、無音の再生許可用の再生は無視する）
        a.addEventListener('ended', () => {
          if (!M.active) return;
          M.active = false;
          if (M.seam) {
            P.offset = M.seam.post; // つなぎ目の確認が終わったら、曲の頭から post 秒の位置で止める
            M.seam = null;
          } else P.offset = 0;
          P.playing = false;
          notify();
        });
        a.addEventListener('pause', () => {
          // 画面ロック・電話など、外から止められたとき
          if (!M.active || a.ended || !a.paused) return;
          P.offset = mPosition();
          M.active = false;
          P.playing = false;
          notify();
        });
        a.addEventListener('play', () => {
          // ロック画面などから再開されたとき
          if (P.engine !== 'media' || M.active || P.playing || (M.srcIs !== 'song' && M.srcIs !== 'seam')) return;
          M.active = true;
          P.playing = true;
          notify();
        });
        M.el = a;
      }
      return M.el;
    }
    function mSongUrl() {
      if (!M.url && P.res) M.url = URL.createObjectURL(BGM.encodeWAV(P.res, { bitDepth: 16 }));
      return M.url;
    }
    function setSrc(kind, url) {
      const a = mEl();
      if (M.srcIs !== kind || a.getAttribute('src') !== url) {
        a.src = url;
        M.srcIs = kind;
      }
      return a;
    }
    function mPosition() {
      const a = M.el;
      if (!a || M.srcIs === 'silent' || !P.playing) return P.offset;
      const t = a.currentTime || 0;
      if (M.seam) return t < M.seam.pre ? P.duration - M.seam.pre + t : Math.min(t - M.seam.pre, P.duration);
      return Math.min(t, P.duration);
    }
    function seekAndPlay(a, off) {
      const seq = ++M.seq;
      a.muted = false;
      const go = () => { if (seq === M.seq) try { a.currentTime = off; } catch (e) { /* 読み込み前 */ } };
      if (off > 0) {
        if (a.readyState >= 1) go();
        else {
          // 読み込みが終わるまで位置を変えられないので、そのあいだは消音しておく
          a.muted = true;
          a.addEventListener('loadedmetadata', go, { once: true });
          a.addEventListener('seeked', () => { if (seq === M.seq) a.muted = false; }, { once: true });
        }
      } else if (a.currentTime !== 0) go();
      M.active = true;
      const p = a.play();
      if (p && p.catch) {
        p.catch((err) => {
          if (seq !== M.seq || !M.active) return;
          M.active = false;
          a.muted = false;
          P.playing = false;
          notify();
          if (opts.onBlocked) opts.onBlocked(err);
        });
      }
    }
    function mPlay(off, loop) {
      M.seam = null;
      const a = setSrc('song', mSongUrl());
      a.loop = loop;
      seekAndPlay(a, off);
    }
    function mStop() {
      M.active = false;
      M.seq++;
      if (M.el && !M.el.paused) M.el.pause();
    }
    /** ループの最後 pre 秒と、最初の post 秒をつないだ短いファイルを作る（くり返しの切れ目にすき間が入らない） */
    function mPlaySeam(pre, post) {
      const r = P.res;
      const sr = r.sampleRate;
      const a0 = Math.max(0, r.length - Math.round(pre * sr));
      const n1 = Math.min(r.length, Math.round(post * sr));
      const ch = r.channels.map((c) => {
        const o = new Float32Array(r.length - a0 + n1);
        o.set(c.subarray(a0), 0);
        o.set(c.subarray(0, n1), r.length - a0);
        return o;
      });
      if (M.seamUrl) URL.revokeObjectURL(M.seamUrl);
      M.seamUrl = URL.createObjectURL(BGM.encodeWAV({ channels: ch, sampleRate: sr, length: ch[0].length }, { bitDepth: 16 }));
      const a = setSrc('seam', M.seamUrl);
      a.loop = false;
      M.seam = { pre: (r.length - a0) / sr, post: n1 / sr };
      seekAndPlay(a, 0);
    }

    // ------------------------------------------------------------ 共通の操作
    function chooseEngine() {
      return P.pref === 'webaudio' || P.pref === 'media' ? P.pref : BGM.isIOS() ? 'media' : 'webaudio';
    }

    /** ボタンを押したときに必ず（同期的に）呼ぶ：あとで自動再生できるよう許可をもらっておく */
    P.unlock = function () {
      if (P.engine === 'media') {
        const a = mEl();
        if (!M.unlocked && !P.playing) {
          M.unlocked = true;
          setSrc('silent', getSilentUrl());
          const p = a.play();
          if (p && p.then) p.then(() => { if (M.srcIs === 'silent') a.pause(); }, () => { M.unlocked = false; });
        }
      } else {
        const ctx = wCtx();
        // iOS の古い版向け：ボタン操作の中で一度鳴らすと、その後の再生が許可される
        try {
          const b = ctx.createBuffer(1, 1, ctx.sampleRate);
          const s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          s.start(0);
        } catch (e) { /* 何もしない */ }
      }
    };

    P.setEngine = function (pref) {
      P.pref = pref || 'auto';
      const next = chooseEngine();
      if (next === P.engine) return;
      const was = P.playing;
      const pos = P.position();
      P.stop(true);
      P.engine = next;
      P.offset = pos;
      if (was) P.play(pos);
      else notify();
    };

    P.setResult = function (res) {
      P.stop(true);
      P.res = res;
      P.duration = res.duration;
      P.offset = 0;
      W.buffer = null;
      if (M.url) { URL.revokeObjectURL(M.url); M.url = null; }
      if (M.srcIs === 'song' || M.srcIs === 'seam') { M.el.removeAttribute('src'); M.srcIs = null; }
      M.seam = null;
      if (P.engine === 'media') mSongUrl(); // 先に WAV にしておく（再生ボタンですぐ鳴るように）
      else wBuffer();
      notify();
    };

    P.play = function (offset) {
      if (!P.res) return;
      const off = Math.max(0, Math.min(offset || 0, P.duration - 0.01));
      P.stop(true);
      P.offset = off;
      P.playing = true;
      if (P.engine === 'media') mPlay(off, loopOn());
      else wPlay(off, loopOn());
      notify();
    };

    /** ループのつなぎ目を確認：最後の pre 秒から再生して、先頭へ戻るところを聴く */
    P.playSeam = function (pre) {
      if (!P.res) return;
      if (P.engine === 'media') {
        P.stop(true);
        P.playing = true;
        mPlaySeam(pre, 6);
        notify();
      } else P.play(Math.max(0, P.duration - pre));
    };

    P.stop = function (silent) {
      if (P.playing) P.offset = P.position();
      P.playing = false;
      stopSource();
      mStop();
      M.seam = null;
      if (!silent) notify();
    };

    P.setLoop = function (on) {
      if (W.src) W.src.loop = on;
      if (M.el && M.srcIs === 'song') M.el.loop = on;
    };

    P.position = function () {
      if (!P.res) return 0;
      if (!P.playing) return P.offset;
      return P.engine === 'media' ? mPosition() : wPosition();
    };

    /** 不具合を調べるときの情報 */
    P.info = function () {
      const s = { engine: P.engine, pref: P.pref, ios: BGM.isIOS() };
      if (W.ctx) { s.ctxRate = W.ctx.sampleRate; s.ctxState = W.ctx.state; }
      if (navigator.audioSession) s.session = navigator.audioSession.type;
      if (P.res) s.rate = P.res.sampleRate;
      return s;
    };

    // 画面に戻ってきたとき、止められた Web Audio を立て直す
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && W.ctx && W.ctx.state !== 'running' && W.ctx.state !== 'closed') {
        const p = W.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    });

    P.engine = chooseEngine();
    return P;
  };
})(typeof window !== 'undefined' ? window : globalThis);
