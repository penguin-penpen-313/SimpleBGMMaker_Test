/*
 * 雰囲気・ジングルのカードの背景に、うすく入れるイラスト（単色・濃淡のみ）
 * すべてこのファイルの中で SVG を組み立てています（外部の画像・素材は使っていません）。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;

  // ---- 部品
  const f = (n) => Math.round(n * 10) / 10;
  /** 星形（n=5 なら五芒星、n=4 ならキラッとした形） */
  function star(cx, cy, R, r, n, op) {
    n = n || 5;
    let d = '';
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const rr = i % 2 ? r : R;
      d += (i ? 'L' : 'M') + f(cx + rr * Math.cos(a)) + ' ' + f(cy + rr * Math.sin(a));
    }
    return `<path d="${d}Z"${op ? ` opacity="${op}"` : ''}/>`;
  }
  /** 中心から放射状にのびる線 */
  function rays(cx, cy, r0, r1, angles, w, op) {
    let s = `<g stroke="currentColor" stroke-width="${w}" stroke-linecap="round" opacity="${op}">`;
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180;
      s += `<line x1="${f(cx + r0 * Math.cos(a))}" y1="${f(cy + r0 * Math.sin(a))}" x2="${f(cx + r1 * Math.cos(a))}" y2="${f(cy + r1 * Math.sin(a))}"/>`;
    }
    return s + '</g>';
  }
  const range = (a, b, step) => { const o = []; for (let x = a; x <= b + 1e-9; x += step) o.push(x); return o; };
  const line = (d, w, op) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${op ? ` opacity="${op}"` : ''}/>`;
  const drop = (x, y, s) => `<path d="M${x} ${y} C${x} ${y} ${f(x - 6 * s)} ${f(y + 10 * s)} ${f(x - 6 * s)} ${f(y + 14 * s)} A${f(6 * s)} ${f(6 * s)} 0 0 0 ${f(x + 6 * s)} ${f(y + 14 * s)} C${f(x + 6 * s)} ${f(y + 10 * s)} ${x} ${y} ${x} ${y}Z"/>`;
  /** 穴を開けるマスク（白=残す・黒=抜く）。{id} は描くたびに別の名前になる */
  const mask = (name, cut) => `<mask id="{id}${name}"><rect width="100" height="100" fill="#fff"/><g fill="#000" stroke="#000">${cut}</g></mask>`;

  function pixelHeart() {
    const rows = ['.XX...XX.', 'XXXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'];
    const hi = { '1,1': 1, '2,1': 1, '1,2': 1 };
    let s = '';
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === 'X') s += `<rect x="${16 + x * 7.5}" y="${22 + y * 7.5}" width="7.6" height="7.6"${hi[y + ',' + x] ? ' opacity=".35"' : ''}/>`;
    }));
    return s;
  }
  function spiral(cx, cy) {
    let d = '';
    for (let i = 0; i <= 80; i++) {
      const t = (i / 80) * Math.PI * 4.2;
      const r = 2 + 3.3 * t;
      d += (i ? 'L' : 'M') + f(cx + r * Math.cos(t)) + ' ' + f(cy + r * Math.sin(t));
    }
    return line(d, 4.5, 0.75);
  }
  function arcPath(cx, cy, r, a0, a1) {
    const p = (a) => f(cx + r * Math.cos((a * Math.PI) / 180)) + ' ' + f(cy + r * Math.sin((a * Math.PI) / 180));
    return `M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}`;
  }
  /** 円弧の矢印（時計回り。先端の三角は円の接線の向き） */
  function arrowArc(cx, cy, r, a0, a1) {
    const t = (a1 * Math.PI) / 180;
    const ex = cx + r * Math.cos(t), ey = cy + r * Math.sin(t);
    const tx = -Math.sin(t), ty = Math.cos(t); // 進む向き
    const nx = Math.cos(t), ny = Math.sin(t); // 外向き
    const P = (x, y) => f(x) + ' ' + f(y);
    return line(arcPath(cx, cy, r, a0, a1), 7) +
      `<path d="M${P(ex + tx * 13, ey + ty * 13)} L${P(ex + nx * 11 - tx * 2, ey + ny * 11 - ty * 2)} L${P(ex - nx * 11 - tx * 2, ey - ny * 11 - ty * 2)}Z"/>`;
  }
  function sword() {
    return '<path d="M46 9 L50 2 L54 9 L54 62 L46 62Z" opacity=".55"/><rect x="35" y="61" width="30" height="6" rx="3"/><rect x="47" y="67" width="6" height="16" rx="2"/><circle cx="50" cy="87" r="4.5"/>';
  }

  // ---- 雰囲気・ジングルごとのイラスト
  const ART = {
    // 明るい・元気：太陽
    bright: () => rays(50, 50, 29, 43, range(0, 330, 30), 6, 0.6) + '<circle cx="50" cy="50" r="21"/>',
    // 爽やか：葉っぱとそよ風
    fresh: () =>
      '<path d="M18 84 C18 46 46 20 88 14 C86 56 60 84 18 84Z" opacity=".5"/>' + line('M22 80 Q50 52 80 22', 3) +
      '<path d="M44 96 C50 76 64 68 88 68 C82 86 66 96 44 96Z" opacity=".3"/>' + line('M4 34 H34 Q42 34 42 26 Q42 18 35 18', 3.5, 0.8),
    // のんびり：花
    relaxed: () =>
      '<g opacity=".5">' + range(0, 315, 45).map((a) => `<ellipse cx="50" cy="21" rx="8" ry="14" transform="rotate(${a} 50 40)"/>`).join('') + '</g>' +
      '<circle cx="50" cy="40" r="10"/>' + line('M50 52 Q47 74 52 98', 4) + '<path d="M50 80 Q66 66 80 72 Q66 88 50 80Z" opacity=".7"/>',
    // 癒し：三日月と星
    healing: () =>
      mask('m', '<circle cx="66" cy="38" r="29"/>') + '<circle cx="46" cy="54" r="34" mask="url(#{id}m)"/>' +
      star(80, 70, 9, 3, 4) + star(72, 14, 6, 2, 4, 0.7) + star(90, 40, 4, 1.4, 4, 0.6),
    // 切ない：雨雲と雨つぶ
    sad: () =>
      '<g opacity=".55"><circle cx="34" cy="44" r="15"/><circle cx="54" cy="34" r="20"/><circle cx="72" cy="46" r="13"/><rect x="20" y="44" width="66" height="16" rx="8"/></g>' +
      drop(30, 66, 0.9) + drop(52, 72, 1) + drop(74, 64, 0.85) + '<g opacity=".5">' + drop(40, 84, 0.6) + drop(64, 86, 0.6) + '</g>',
    // 壮大：交差した剣
    epic: () => `<g transform="rotate(-38 50 55)">${sword()}</g><g transform="rotate(38 50 55)">${sword()}</g>`,
    // 緊迫：炎
    battle: () =>
      '<path d="M52 4 C60 24 82 34 78 62 C75 84 62 96 50 96 C34 96 22 84 22 64 C22 46 34 40 36 26 C44 36 46 42 47 48 C52 34 48 20 52 4Z" opacity=".5"/>' +
      '<path d="M51 46 C56 60 66 64 64 78 C62 88 56 92 50 92 C42 92 36 86 36 76 C36 66 44 64 46 56 C48 60 50 62 50 64 C52 58 50 54 51 46Z"/>',
    // ミステリアス：水晶玉
    mystery: () =>
      '<circle cx="50" cy="44" r="31" opacity=".4"/>' + line('M33 52 Q50 34 67 46', 3, 0.9) + star(40, 32, 7, 2.2, 4) + star(62, 56, 4, 1.4, 4, 0.8) +
      '<path d="M27 80 Q50 70 73 80 L79 93 H21Z"/>',
    // 怖い：おばけ
    horror: () =>
      '<path d="M24 92 V46 A26 26 0 0 1 76 46 V92 L67.3 84 L58.7 92 L50 84 L41.3 92 L32.7 84Z" opacity=".5"/>' +
      '<ellipse cx="41" cy="46" rx="4.5" ry="6.5"/><ellipse cx="59" cy="46" rx="4.5" ry="6.5"/><ellipse cx="50" cy="63" rx="5" ry="7"/>',
    // コミカル：ばねとにっこりボール
    comical: () =>
      line('M50 96 L30 90 L70 82 L30 74 L70 66 L30 58 L50 52', 4.5, 0.6) +
      mask('f', '<circle cx="44" cy="30" r="2.6"/><circle cx="56" cy="30" r="2.6"/><path d="M42 38 Q50 45 58 38" fill="none" stroke-width="3" stroke-linecap="round"/>') +
      '<circle cx="50" cy="34" r="16" mask="url(#{id}f)"/>' + line('M24 22 L16 16 M76 22 L84 16 M50 10 V3', 3.5, 0.6),
    // レトロゲーム：ドット絵のハート
    retro: () => pixelHeart() + '<g opacity=".45"><rect x="84" y="14" width="6" height="6"/><rect x="6" y="76" width="6" height="6"/><rect x="88" y="70" width="4" height="4"/></g>',
    // Lo-fi：湯気の立つコーヒー
    lofi: () =>
      line('M36 38 C30 30 42 26 36 16 M50 36 C44 28 56 24 50 12 M64 38 C58 30 70 26 64 16', 3.5, 0.55) +
      '<path d="M22 44 H74 V64 A22 22 0 0 1 52 86 H44 A22 22 0 0 1 22 64Z" opacity=".7"/>' +
      line('M74 50 H80 A9 9 0 0 1 80 68 H73', 5, 0.7) + '<ellipse cx="48" cy="91" rx="34" ry="5"/>',
    // 和風：扇子
    wafu: () =>
      '<path d="M50 88 L6.8 72.3 A46 46 0 0 1 93.2 72.3Z" opacity=".45"/>' +
      rays(50, 88, 10, 46, range(200, 340, 20), 1.6, 1) +
      line(arcPath(50, 88, 34, 200, 340), 2.4, 0.8) + '<circle cx="50" cy="88" r="5"/><circle cx="80" cy="20" r="9" opacity=".7"/>',
    // ダンス：ヘッドホンとイコライザー
    dance: () =>
      line('M20 62 V52 A30 30 0 0 1 80 52 V62', 7, 0.6) + '<rect x="12" y="54" width="17" height="28" rx="6"/><rect x="71" y="54" width="17" height="28" rx="6"/>' +
      '<g opacity=".5">' + [[36, 14], [42, 24], [48, 18], [54, 30], [60, 20]].map(([x, h]) => `<rect x="${x}" y="${92 - h}" width="4" height="${h}" rx="1"/>`).join('') + '</g>',
    // ジャズ：カクテルグラスと音符
    jazz: () =>
      '<path d="M16 18 H70 L43 50Z" opacity=".5"/>' + line('M38 22 L58 40', 2.2) + '<circle cx="51" cy="33" r="6"/>' +
      '<rect x="41.5" y="49" width="3" height="31"/><ellipse cx="43" cy="82" rx="16" ry="4"/>' +
      '<g opacity=".75"><ellipse cx="78" cy="74" rx="7" ry="5" transform="rotate(-20 78 74)"/><rect x="82.5" y="40" width="2.6" height="33"/><path d="M85 40 Q96 46 91 58 Q91 49 85 47Z"/></g>',
    // クリスマス：ツリー
    christmas: () =>
      '<g opacity=".55"><path d="M50 12 L76 44 H24Z"/><path d="M50 28 L84 64 H16Z"/><path d="M50 46 L90 86 H10Z"/></g>' +
      '<rect x="44" y="86" width="12" height="10"/>' + star(50, 12, 10, 4.2) +
      '<circle cx="40" cy="52" r="3.5"/><circle cx="62" cy="62" r="3.5"/><circle cx="34" cy="76" r="3.5"/><circle cx="58" cy="80" r="3.5"/><circle cx="72" cy="78" r="3.5"/>',
    // ケルト：シャムロック
    celtic: () =>
      '<g opacity=".6">' + [0, 120, 240].map((a) => `<path d="M50 50 C40 44 28 36 32 24 C35 15 46 15 50 24 C54 15 65 15 68 24 C72 36 60 44 50 50Z" transform="rotate(${a} 50 50)"/>`).join('') + '</g>' +
      line('M50 50 Q54 72 68 92', 5),
    // ハロウィン：かぼちゃ
    halloween: () =>
      mask('p', '<path d="M35 54 L45 54 L40 45Z"/><path d="M55 54 L65 54 L60 45Z"/><path d="M47 62 L53 62 L50 57Z"/><path d="M30 66 L37 72 L43 67 L50 73 L57 67 L63 72 L70 66 L66 80 L34 80Z"/>') +
      '<g opacity=".6" mask="url(#{id}p)"><ellipse cx="33" cy="62" rx="19" ry="27"/><ellipse cx="67" cy="62" rx="19" ry="27"/><ellipse cx="50" cy="62" rx="21" ry="29"/></g>' +
      '<path d="M47 34 Q46 22 53 15 L57 18 Q51 23 53 34Z"/>',
    // アンデス：山とコンドルと太陽
    andes: () =>
      '<path d="M0 94 L34 40 L52 66 L67 48 L100 94Z" opacity=".45"/><path d="M34 40 L42 52 L37 50 L33 55 L29 49Z M67 48 L74 58 L69 56 L64 60 L62 55Z"/>' +
      '<circle cx="80" cy="20" r="9" opacity=".7"/><path d="M24 24 Q35 16 45 22 Q50 20 55 22 Q65 16 76 24 Q65 22 56 27 L50 30 L44 27 Q35 22 24 24Z"/>',

    // ---- ジングル
    // ファンファーレ：トロフィー
    fanfare: () =>
      mask('s', star(50, 30, 8, 3.4)) +
      '<path d="M30 12 H70 V32 A20 20 0 0 1 30 32Z" mask="url(#{id}s)"/>' + line('M30 18 H21 A10 10 0 0 0 31 42 M70 18 H79 A10 10 0 0 1 69 42', 4.5, 0.8) +
      '<rect x="46" y="51" width="8" height="15"/><rect x="32" y="66" width="36" height="8" rx="2"/><rect x="25" y="76" width="50" height="12" rx="2" opacity=".55"/>',
    // 成功・クリア：星
    clear: () => star(50, 54, 37, 15, 5, 0.7) + star(84, 16, 9, 3, 4) + star(14, 22, 7, 2.4, 4) + star(88, 82, 6, 2, 4, 0.7),
    // レベルアップ：上向きの矢印と棒グラフ
    levelup: () =>
      '<g opacity=".4"><rect x="10" y="72" width="13" height="20" rx="2"/><rect x="27" y="60" width="13" height="32" rx="2"/><rect x="44" y="48" width="13" height="44" rx="2"/></g>' +
      '<path d="M66 94 V42 H56 L76 12 L96 42 H86 V94Z"/>',
    // ひらめき：電球
    discover: () =>
      rays(50, 38, 31, 40, [-170, -135, -90, -45, -10], 4, 0.65) +
      '<path d="M50 14 A24 24 0 0 1 64 58 V66 H36 V58 A24 24 0 0 1 50 14Z" opacity=".55"/>' + line('M44 52 L47 40 L50 50 L53 40 L56 52', 2.6) +
      '<rect x="37" y="68" width="26" height="5" rx="2"/><rect x="39" y="75" width="22" height="5" rx="2"/><path d="M44 82 H56 L53 88 H47Z"/>',
    // 通知・チャイム：ベル
    chime: () =>
      '<path d="M50 14 C36 14 28 26 28 44 V60 L20 72 H80 L72 60 V44 C72 26 64 14 50 14Z" opacity=".65"/><circle cx="50" cy="11" r="4"/><circle cx="50" cy="80" r="7"/>' +
      line('M84 32 A14 14 0 0 1 84 54 M90 25 A22 22 0 0 1 90 61 M16 32 A14 14 0 0 0 16 54 M10 25 A22 22 0 0 0 10 61', 3.2, 0.6),
    // ロゴ・オープニング：カチンコ
    logo: () =>
      '<rect x="12" y="44" width="76" height="46" rx="4" opacity=".55"/>' +
      '<g transform="rotate(-14 12 40)"><rect x="12" y="28" width="76" height="12" rx="2" opacity=".45"/>' +
      [0, 1, 2, 3, 4].map((i) => `<path d="M${18 + i * 15} 28 h8 l-6 12 h-8z"/>`).join('') + '</g>' +
      '<rect x="12" y="44" width="76" height="10"/><rect x="20" y="62" width="40" height="4" rx="2"/><rect x="20" y="72" width="56" height="4" rx="2"/><rect x="20" y="82" width="30" height="4" rx="2"/>',
    // 場面転換：入れ替わる矢印
    transition: () =>
      arrowArc(50, 50, 32, 196, 316) + '<g opacity=".5">' + arrowArc(50, 50, 32, 16, 136) + '</g>',
    // 失敗：割れたハート
    fail: () =>
      mask('b', '<path d="M50 22 L44 38 L56 50 L45 64 L52 92" fill="none" stroke-width="4.5" stroke-linejoin="round"/>') +
      '<path d="M50 88 C20 66 8 50 8 34 C8 20 18 10 31 10 C40 10 46 16 50 22 C54 16 60 10 69 10 C82 10 92 20 92 34 C92 50 80 66 50 88Z" opacity=".7" mask="url(#{id}b)"/>',
    // ちょっとしたミス：ぐるぐると汗
    oops: () => spiral(42, 56) + drop(82, 8, 1.15),
    // ショック：いなずま
    shock: () => '<path d="M58 4 L22 56 H46 L36 96 L80 38 H56 L70 4Z" opacity=".75"/>' + line('M10 20 L20 28 M90 80 L80 72 M86 14 L78 24 M14 86 L22 76', 4, 0.6),
    // ラジオジングル：ラジオ
    radio: () =>
      mask('r', `<g fill="none" stroke-width="2.2"><circle cx="33" cy="62" r="5"/><circle cx="33" cy="62" r="10"/></g>`) +
      line('M26 34 V24 H74 V34 M64 24 L84 6', 3.5, 0.8) + '<circle cx="84" cy="6" r="3"/>' +
      '<rect x="8" y="34" width="84" height="56" rx="8" opacity=".5"/><circle cx="33" cy="62" r="16" mask="url(#{id}r)"/>' +
      '<rect x="58" y="46" width="24" height="10" rx="2"/><circle cx="63" cy="73" r="5"/><circle cx="78" cy="73" r="5"/>',
  };

  // カードの色（雰囲気に合わせた1色）
  const COLOR = {
    bright: '#f59e0b', fresh: '#10b981', relaxed: '#ca8a04', healing: '#6366f1', sad: '#3b82f6', epic: '#b45309',
    battle: '#ef4444', mystery: '#8b5cf6', horror: '#475569', comical: '#ec4899', retro: '#16a34a', lofi: '#a16207',
    wafu: '#dc2626', dance: '#0891b2', jazz: '#b45309', christmas: '#15803d', celtic: '#059669', halloween: '#ea580c',
    andes: '#c2410c',
    fanfare: '#d97706', clear: '#eab308', levelup: '#16a34a', discover: '#f59e0b', chime: '#0284c7', logo: '#6366f1',
    transition: '#8b5cf6', fail: '#64748b', oops: '#ec4899', shock: '#ef4444', radio: '#0d9488',
  };

  let uid = 0;
  /** イラストの SVG（文字列）。無いときは空文字 */
  BGM.artSVG = function (id) {
    const fn = ART[id];
    if (!fn) return '';
    const key = 'a' + ++uid + '_';
    return `<svg class="art" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true" focusable="false">${fn().replace(/\{id\}/g, key)}</svg>`;
  };
  BGM.artColor = (id) => COLOR[id] || '#5b4cf0';
  BGM.ART_IDS = Object.keys(ART);
})(typeof window !== 'undefined' ? window : globalThis);
