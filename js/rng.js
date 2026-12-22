/*
 * シード付き乱数
 * 同じ「曲番号」と設定なら、何度でも同じ曲が再現されるようにするためのもの。
 */
(function (G) {
  'use strict';
  const BGM = (G.BGM = G.BGM || {});

  function hashString(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  function Rng(seed) {
    let a = seed >>> 0;
    this.next = function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** 文字列や数値を組み合わせて独立した乱数列を作る */
  Rng.from = function () {
    return new Rng(hashString(Array.prototype.join.call(arguments, '|')));
  };
  Rng.prototype.float = function (a, b) {
    if (a === undefined) { a = 0; b = 1; }
    return a + (b - a) * this.next();
  };
  /** a 以上 b 以下の整数 */
  Rng.prototype.int = function (a, b) { return a + Math.floor(this.next() * (b - a + 1)); };
  Rng.prototype.chance = function (p) { return this.next() < p; };
  Rng.prototype.pick = function (arr) { return arr[Math.floor(this.next() * arr.length)]; };
  Rng.prototype.weighted = function (items, weightFn) {
    let total = 0;
    for (const it of items) total += Math.max(0, weightFn(it));
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weightFn(it));
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  };

  BGM.Rng = Rng;
  BGM.hashString = hashString;
})(typeof window !== 'undefined' ? window : globalThis);
