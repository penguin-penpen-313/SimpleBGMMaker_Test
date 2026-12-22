/*
 * 雰囲気（ムード）・ジングルの種類・伴奏パターンなどの設定
 *
 * ここに書かれているのは「コード進行の型」「リズムの型」など、ジャンルで広く共有されている
 * 一般的な決まりごとだけです（コード進行やリズムの型は著作権の対象になりません）。
 * 特定の曲のメロディや伴奏をそのまま写したものは含みません。
 *
 * パターン文字列は 1文字 = 16分音符。1小節 = 16文字。
 */
(function (G) {
  'use strict';
  const BGM = (G.BGM = G.BGM || {});

  // ---------------------------------------------------------------- 伴奏パターン
  // block: x=和音を鳴らす X=強く -=のばす .=休み
  // strum: D=ダウンストローク U=アップストローク
  // arp  : 分散和音。seq は和音の何番目の音か（和音の音数を超えると1オクターブ上）
  const COMP = {
    sustain: { type: 'block', p: 'x---------------', gate: 1.0 },
    half: { type: 'block', p: 'x-------x-------', gate: 0.97 },
    quarters: { type: 'block', p: 'x---x---x---x---', gate: 0.88 },
    eighths: { type: 'block', p: 'X-x-x-x-X-x-x-x-', gate: 0.75 },
    sync332: { type: 'block', p: 'x--x--x-x--x--x-', gate: 0.85 },
    offbeat: { type: 'block', p: '..x...x...x...x.', gate: 0.5 },
    stabs: { type: 'block', p: 'X..x..x...x.....', gate: 0.45 },
    oompah: { type: 'block', p: '....x.......x...', gate: 0.5 },
    lofiComp: { type: 'block', p: 'x-------..x-----', gate: 0.95 },
    charleston: { type: 'block', p: 'x-----x---------', gate: 0.9 },
    strumSlow: { type: 'strum', p: 'D-------D---U---', gate: 1.0 },
    strum8: { type: 'strum', p: 'D---D-U---U-D-U-', gate: 1.0 },
    strum16: { type: 'strum', p: 'D-DUD-DUD-DUD-DU', gate: 0.9 },
    arpSlow: { type: 'arp', step: 4, seq: [0, 1, 2, 3], ring: true },
    arpUp8: { type: 'arp', step: 2, seq: [0, 1, 2, 3, 0, 1, 2, 3], ring: true },
    arpUpDown8: { type: 'arp', step: 2, seq: [0, 1, 2, 3, 4, 3, 2, 1], ring: true },
    arpBallad: { type: 'arp', step: 2, seq: [0, 1, 2, 3, 4, 3, 2, 1], ring: true, wide: true },
    alberti: { type: 'arp', step: 2, seq: [0, 2, 1, 2, 0, 2, 1, 2], ring: false },
    arp16: { type: 'arp', step: 1, seq: [0, 1, 2, 3, 4, 3, 2, 1], ring: false },
  };

  const DEFAULT_COMP = {
    keys: ['sustain', 'quarters', 'sync332'],
    strum: ['strumSlow', 'strum8', 'strum8'],
    sustain: ['sustain', 'sustain', 'half'],
  };

  // ---------------------------------------------------------------- ベースパターン
  // R=根音 5=5度 8=オクターブ上 3=3度 A=次のコードへ近づく音 -=のばす .=休み
  const BASS = {
    whole: 'R---------------',
    half: 'R-------R-------',
    rootFifth: 'R-------5-------',
    quarters: 'R---R---R---R---',
    eighths: 'R-R-R-R-R-R-R-R-',
    popSync: 'R--R--R-R---5-A-',
    octave: 'R-8-R-8-R-8-R-8-',
    offbeat: '..R-..R-..R-..R-',
    gallop: 'R-RRR-RRR-RRR-RR',
    drive: 'R.R.R.R.R.R.R.R.',
    walking: 'R---3---5---A---',
    oompah: 'R-......5-......',
    lofi: 'R-----R-..R---A-',
    ballad: 'R-------5---R---',
    chip: 'R-8-R-8-5-8-R-A-',
    wafu: 'R-------R---5---',
    rootFifthQ: 'R---5---R---5---',
    huayno: 'R--R-5--R--R-5--',
  };

  // ---------------------------------------------------------------- ドラムパターン
  // K=キック S=スネア H=ハイハット O=オープンハイハット C=シンバル T/M/L=タム（高/中/低）
  // P=クラップ W=ウッド/リム Z=シェイカー   X=強く x=普通 o=弱く
  // levels は [静か, ふつう, 盛り上がり]、fill は小節の後半（8文字）を置き換えるおかず
  const DRUMS = {
    pop: {
      levels: [
        { K: 'x.......x.......', H: 'o...o...o...o...' },
        { K: 'x.......x.x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.....x.x.x.....', S: '....X.......X...', H: 'x.x.x.x.x.x.x.x.', O: '..............x.' },
      ],
      fills: [
        { K: 'x.......', S: 'xx......', T: '..xx....', M: '....xx..', L: '......xX' },
        { K: 'x...x...', S: '..x.xxxX' },
      ],
    },
    four: {
      levels: [
        { K: 'x...x...x...x...', H: '..o...o...o...o.' },
        { K: 'x...x...x...x...', P: '....x.......x...', O: '..x...x...x...x.' },
        { K: 'x...x...x...x...', P: '....x.......x...', O: '..x...x...x...x.', H: '.o.o.o.o.o.o.o.o' },
      ],
      fills: [
        { K: 'x...x...', P: 'x.x.xxxx' },
        { K: 'x...x...', S: 'xxxxxxXX' },
      ],
    },
    ballad: {
      levels: [
        { K: 'x...............', H: 'o...o...o...o...' },
        { K: 'x.........x.....', S: '........x.......', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.....x...x.....', S: '........X.......', H: 'x.x.x.x.x.x.x.x.', O: '..............o.' },
      ],
      fills: [
        { K: 'x.......', S: 'x.......', T: '....xx..', L: '......xx' },
        { K: 'x.......', S: 'x...x.xx' },
      ],
    },
    shuffle: {
      levels: [
        { Z: 'x.x.x.x.x.x.x.x.', W: '....x.......x...' },
        { K: 'x.....x.x.......', W: '....x.......x...', Z: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.....x.x.....x.', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
      ],
      fills: [{ K: 'x.......', S: '..x.x.xx' }],
    },
    boombap: {
      levels: [
        { K: 'x.......x.......', H: 'o.o.o.o.o.o.o.o.' },
        { K: 'x......x..x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x......x..x...x.', S: '....x.......x..o', H: 'x.xox.x.x.xox.x.' },
      ],
      fills: [{ K: 'x.x.....', S: '....x..o' }],
    },
    battle: {
      levels: [
        { K: 'x...x...x...x...', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x..x..x.x..x..x.', S: '....x.......x...', H: 'xoxoxoxoxoxoxoxo' },
        { K: 'x.xxx.x.x.xxx.x.', S: '....X.......X...', H: 'XoxoXoxoXoxoXoxo' },
      ],
      fills: [
        { K: 'x.x.x.x.', S: 'xxxxXXXX' },
        { K: 'x.......', S: 'xx......', T: '..xx....', M: '....xx..', L: '......XX' },
      ],
    },
    epic: {
      levels: [
        { L: 'x.......x.......' },
        { K: 'x.......x.......', L: 'x..x..x.x..x..x.', S: '....x.......x...' },
        { K: 'x..x..x.x..x..x.', S: '....X..x....X.xx', L: 'x..x..x.x..x..x.' },
      ],
      fills: [{ K: 'x.......', S: 'xxxxxxxX', L: 'x.x.x.x.' }],
    },
    chip: {
      levels: [
        { K: 'x.......x.......', H: '..x...x...x...x.' },
        { K: 'x.......x.x.....', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x...x...x.x.x...', S: '....x.......x.x.', H: 'xoxoxoxoxoxoxoxo' },
      ],
      fills: [
        { K: 'x.......', S: 'x.x.xxxx' },
        { T: 'xx......', M: '..xx....', L: '....xx..', S: '......xx' },
      ],
    },
    calm: {
      levels: [
        {},
        { K: 'o...............', Z: 'o.o.o.o.o.o.o.o.' },
        { K: 'x.......x.......', Z: 'x.o.x.o.x.o.x.o.', W: '....o.......o...' },
      ],
      fills: [],
    },
    horror: {
      levels: [
        { K: 'o..o............' },
        { K: 'x..o............', L: '........o.......' },
        { K: 'x..o....x..o....', L: 'x.......o.......' },
      ],
      fills: [],
    },
    oompah: {
      levels: [
        { W: '....x.......x...' },
        { K: 'x.......x.......', W: '....x.......x...', Z: '..o...o...o...o.' },
        { K: 'x.......x.......', S: '....x.......x...', W: '..x...x...x...x.' },
      ],
      fills: [
        { K: 'x.......', S: 'x.x.x.xx' },
        { W: 'x.x.xxxx' },
      ],
    },
    taiko: {
      levels: [
        { K: 'x.......x.......', W: '....x.......x...' },
        { K: 'x.....x.x.......', S: '..x...x...x...x.', H: 'x...x...x...x...' },
        { K: 'x..x..x.x..x..x.', S: 'x.x.x.x.x.x.x.x.', H: 'x...x...x...x...' },
      ],
      fills: [
        { K: 'x.x.x.x.', S: 'xxxxXXXX' },
        { K: 'X..X..X.', T: '.x..x..x' },
      ],
    },
    jazz: {
      // ライドシンバルの「チーン・チキ」は H、足で踏むハイハットは O
      levels: [
        { H: 'x...x.x.x...x.x.' },
        { H: 'x...x.x.x...x.x.', O: '....x.......x...', K: 'o.......o.......' },
        { H: 'x...x.x.x...x.x.', O: '....x.......x...', K: 'o...o...o...o...', S: '..........o...o.' },
      ],
      fills: [
        { H: 'x...x.x.', S: 'o.x.o.xX' },
        { H: 'x.......', S: '..x..x.x', K: 'x.......' },
      ],
    },
    sleigh: {
      levels: [
        { Z: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.......x.......', S: '....x.......x...', Z: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.......x.x.....', S: '....x.......x...', Z: 'xoxoxoxoxoxoxoxo', O: '..............x.' },
      ],
      fills: [
        { K: 'x.......', S: 'x.x.xxxx' },
        { Z: 'x.......', S: '..x.x.x.', T: '......xx' },
      ],
    },
    celtic: {
      levels: [
        { K: 'x.......x.......', H: '....x.......x...' },
        { K: 'x..x..x.x..x..x.', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x.oxx.oxx.oxx.ox', S: '....x.......x...', H: 'x.x.x.x.x.x.x.x.' },
      ],
      fills: [
        { K: 'x.x.xxxx' },
        { K: 'x.......', T: '..xx....', M: '....xx..', L: '......xx' },
      ],
    },
    andes: {
      // 「タン・タタ」と弾むアンデスのリズム（ボンボ）と、ガラガラ（H）
      levels: [
        { H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x..x.x..x..x.x..', H: 'x.x.x.x.x.x.x.x.' },
        { K: 'x..x.x..x..x.x..', H: 'xoxoxoxoxoxoxoxo', W: '..x...x...x...x.' },
      ],
      fills: [
        { K: 'x..x.x..', O: '......x.' },
        { K: 'x.......', T: 'x.x.....', M: '....x.x.', L: '......xx' },
      ],
    },
  };

  // ---------------------------------------------------------------- 雰囲気（BGM）
  const P = (inst, on) => ({ inst: inst, on: on !== false });

  const MOODS = [
    {
      id: 'bright', name: '明るい・元気', emoji: '☀️', desc: 'ポップで前向き。オープニングや日常に',
      tempo: 128, mode: 'major', melodyScale: 'major', keys: [0, 2, 5, 7, 9],
      progA: ['I V vi IV', 'I vi IV V', 'I IV V IV', 'I V IV V', 'I iii IV V'],
      progB: ['IV V iii vi', 'vi IV I V', 'IV V I vi', 'ii V I vi', 'IV I V vi'],
      progC: ['vi IV ii V', 'IV iv I V'],
      melody: { density: 0.55, densityB: 0.65, center: 74, leap: 0.25, gate: 0.85 },
      comp: { keys: ['sustain', 'sync332', 'eighths'], strum: ['strumSlow', 'strum8', 'strum16'] },
      bass: ['whole', 'popSync', 'eighths'], drums: 'pop',
      reverb: { decay: 1.6, mix: 0.16 },
      parts: { melody: P('synthLead'), chords: P('piano'), pad: P('strings', false), bass: P('eBass'), drums: P('standard') },
    },
    {
      id: 'fresh', name: '爽やか', emoji: '🍃', desc: '軽やかで気持ちいい。朝・旅・Vlogに',
      tempo: 116, mode: 'major', melodyScale: 'major', keys: [0, 2, 4, 7, 9],
      progA: ['I IV vi V', 'IM7 IVM7 iii7 vi7', 'I II IV I', 'I V vi IV'],
      progB: ['IV V iii vi', 'ii7 V7 IM7 IVM7', 'IV I V vi'],
      progC: ['vi7 ii7 V I', 'IVM7 V7 iii7 vi7'],
      melody: { density: 0.5, densityB: 0.6, center: 74, leap: 0.25, gate: 0.85 },
      comp: { keys: ['sustain', 'arpUp8', 'sync332'], strum: ['strumSlow', 'strum8', 'strum8'] },
      bass: ['whole', 'rootFifth', 'popSync'], drums: 'pop',
      reverb: { decay: 1.8, mix: 0.18 },
      parts: { melody: P('flute'), chords: P('guitar'), pad: P('strings', false), bass: P('eBass'), drums: P('light') },
    },
    {
      id: 'relaxed', name: 'のんびり・ほのぼの', emoji: '🌼', desc: 'ゆるくて楽しい。日常・ほっこりシーンに',
      tempo: 100, mode: 'major', melodyScale: 'majorPenta', keys: [0, 2, 5, 7],
      swing: 0.45, swingUnit: 8,
      progA: ['I vi IV V', 'I IV I V', 'I iii IV I', 'I vi ii V'],
      progB: ['IV V I vi', 'IV I ii V', 'IV iii ii V'],
      melody: { density: 0.45, densityB: 0.55, center: 72, leap: 0.3, gate: 0.8 },
      comp: { keys: ['sustain', 'quarters', 'sync332'], strum: ['strumSlow', 'strum8', 'strum8'] },
      bass: ['whole', 'rootFifth', 'popSync'], drums: 'shuffle',
      reverb: { decay: 1.4, mix: 0.14 },
      parts: { melody: P('whistle'), chords: P('guitar'), pad: P('strings', false), bass: P('woodBass'), drums: P('light') },
    },
    {
      id: 'healing', name: '癒し・穏やか', emoji: '🌙', desc: 'ゆったり静か。作業用・リラックスに',
      tempo: 72, mode: 'major', melodyScale: 'majorPenta', keys: [0, 2, 5, 7, 9],
      progA: ['IM7 IVM7 IM7 IVM7', 'IVM7 iii7 ii7 IM7', 'IM7 iii7 IVM7 V'],
      progB: ['IVM7 V iii7 vi7', 'ii7 iii7 IVM7 V', 'vi7 IVM7 IM7 V'],
      melody: { density: 0.3, densityB: 0.38, center: 74, leap: 0.3, gate: 1.0 },
      comp: { keys: ['arpSlow', 'arpUpDown8', 'arpUpDown8'], strum: ['strumSlow', 'strumSlow', 'strumSlow'] },
      bass: ['whole', 'whole', 'half'], drums: 'calm',
      reverb: { decay: 3.0, mix: 0.3 },
      parts: { melody: P('musicbox'), chords: P('piano'), pad: P('pad'), bass: P('woodBass'), drums: P('light', false) },
    },
    {
      id: 'sad', name: '切ない・感動', emoji: '🌧️', desc: 'しっとり心にしみる。思い出・別れのシーンに',
      tempo: 80, mode: 'major', melodyScale: 'major', keys: [0, 2, 5, 7, 9],
      progA: ['vi IV I V', 'IV V iii vi', 'I V vi iii IV I IV V', 'vi ii V I'],
      progB: ['IV V iii vi', 'IV V I vi', 'ii V I IV', 'IV V vi I'],
      melody: { density: 0.4, densityB: 0.5, center: 74, leap: 0.25, gate: 0.95 },
      comp: { keys: ['arpBallad', 'arpBallad', 'arpBallad'], strum: ['strumSlow', 'strumSlow', 'strum8'] },
      bass: ['whole', 'ballad', 'ballad'], drums: 'ballad',
      reverb: { decay: 2.4, mix: 0.24 },
      parts: { melody: P('flute'), chords: P('piano'), pad: P('strings'), bass: P('eBass'), drums: P('standard') },
    },
    {
      id: 'epic', name: '壮大・勇ましい', emoji: '⚔️', desc: 'ドラマチックで力強い。冒険・タイトル画面に',
      tempo: 112, mode: 'minor', melodyScale: 'minor', keys: [2, 4, 7, 9, 0], introCad: 'V',
      progA: ['i bVI bIII bVII', 'i bVII bVI bVII', 'i iv bVI V'],
      progB: ['bVI bVII i i', 'iv bVI bVII i', 'bVI bIII bVII i'],
      progC: ['bVI bVII bIII bVI', 'iv i bVII bIII'],
      melody: { density: 0.45, densityB: 0.5, center: 72, leap: 0.3, gate: 0.92 },
      comp: { keys: ['sustain', 'stabs', 'eighths'], sustain: ['sustain', 'quarters', 'eighths'] },
      bass: ['whole', 'eighths', 'eighths'], drums: 'epic',
      outro: [['bVI', 'bVII'], ['iv', 'V'], ['bVI', 'V']], finalChord: 'i',
      reverb: { decay: 2.6, mix: 0.24 },
      parts: { melody: P('brass'), chords: P('strings'), pad: P('choir'), bass: P('strings'), drums: P('orchestral') },
    },
    {
      id: 'battle', name: '緊迫・バトル', emoji: '🔥', desc: '速くて激しい。戦闘・ピンチ・追いかけっこに',
      tempo: 156, mode: 'minor', melodyScale: 'minor', keys: [4, 9, 2, 7, 0], introCad: 'V',
      progA: ['i bVI bVII i', 'i i bVI bVII', 'i bVII bVI V'],
      progB: ['bVI bVII i i', 'iv V i i', 'bII i bVII i'],
      progC: ['bVI bVI bVII bVII', 'iv iv V V'],
      melody: { density: 0.65, densityB: 0.72, center: 74, leap: 0.3, gate: 0.8 },
      comp: { keys: ['sustain', 'stabs', 'arp16'], sustain: ['sustain', 'stabs', 'eighths'] },
      bass: ['eighths', 'gallop', 'drive'], drums: 'battle',
      outro: [['bVI', 'bVII'], ['iv', 'V']], finalChord: 'i',
      reverb: { decay: 1.4, mix: 0.14 },
      parts: { melody: P('synthLead'), chords: P('brass'), pad: P('strings'), bass: P('synthBass'), drums: P('standard') },
    },
    {
      id: 'mystery', name: 'ミステリアス・謎', emoji: '🔮', desc: '不思議でちょっと妖しい。謎解き・探索に',
      tempo: 92, mode: 'minor', melodyScale: 'dorian', keys: [2, 4, 9, 7], introCad: 'bVII',
      progA: ['i IV i IV', 'i bVII bVI bVII', 'i7 iv7 i7 bVIM7'],
      progB: ['bVIM7 bVII i i', 'iv7 bVII i i', 'bVI bVII iv i'],
      melody: { density: 0.38, densityB: 0.45, center: 74, leap: 0.35, gate: 0.95 },
      comp: { keys: ['arpUp8', 'arpUp8', 'arp16'], sustain: ['sustain', 'sustain', 'half'] },
      bass: ['whole', 'half', 'rootFifth'], drums: 'ballad',
      outro: [['iv', 'bVII'], ['bVI', 'bVII']], finalChord: 'i',
      reverb: { decay: 2.8, mix: 0.3 },
      parts: { melody: P('bell'), chords: P('harp'), pad: P('pad'), bass: P('subBass'), drums: P('light') },
    },
    {
      id: 'horror', name: '怖い・ホラー', emoji: '👻', desc: '不気味でゾクッとする。お化け屋敷・夜の探索に',
      tempo: 66, mode: 'minor', melodyScale: 'harmonicMinor', keys: [2, 4, 7, 9], chordsPerBar: 0.5, introCad: 'V',
      progA: ['i bII i bII', 'i iv i bvi', 'i i bII i'],
      progB: ['io7 io7 i i', 'bvi bII i V', 'iv io7 i V'],
      melody: { density: 0.25, densityB: 0.3, center: 76, leap: 0.4, gate: 1.0 },
      comp: { keys: ['sustain', 'arpSlow', 'arpSlow'], sustain: ['sustain', 'sustain', 'sustain'] },
      bass: ['whole', 'whole', 'half'], drums: 'horror',
      outro: [['bII', 'V'], ['iv', 'V']], finalChord: 'i',
      reverb: { decay: 3.5, mix: 0.35 },
      parts: { melody: P('musicbox'), chords: P('pad'), pad: P('choir'), bass: P('subBass'), drums: P('orchestral') },
    },
    {
      id: 'comical', name: 'コミカル・ゆかい', emoji: '🤡', desc: 'おどけて楽しい。ドタバタ・ギャグシーンに',
      tempo: 118, mode: 'major', melodyScale: 'major', keys: [0, 5, 7, 10], swing: 0.3, swingUnit: 8,
      progA: ['I V I V', 'I IV V I', 'I vi ii V', 'I I7 IV iv'],
      progB: ['IV I V I', 'ii V I I', 'IV iv I V'],
      melody: { density: 0.6, densityB: 0.65, center: 72, leap: 0.45, gate: 0.5 },
      comp: { keys: ['offbeat', 'oompah', 'oompah'], strum: ['strumSlow', 'strum8', 'strum8'], sustain: ['sustain', 'oompah', 'oompah'] },
      bass: ['oompah', 'oompah', 'oompah'], drums: 'oompah',
      reverb: { decay: 1.2, mix: 0.12 },
      parts: { melody: P('marimba'), chords: P('piano'), pad: P('strings', false), bass: P('tuba'), drums: P('light') },
    },
    {
      id: 'retro', name: 'レトロゲーム・8bit', emoji: '👾', desc: 'ピコピコ懐かしい。ゲーム・ドット絵に',
      tempo: 140, mode: 'major', melodyScale: 'major', keys: [0, 2, 7, 9, 5],
      progA: ['I vi IV V', 'I bVII IV I', 'vi IV V I', 'I IV vi V'],
      progB: ['IV V iii vi', 'ii V I I', 'IV V vi I'],
      melody: { density: 0.6, densityB: 0.68, center: 76, leap: 0.3, gate: 0.85 },
      comp: { keys: ['arp16', 'arp16', 'arp16'] },
      bass: ['chip', 'chip', 'octave'], drums: 'chip',
      reverb: { decay: 0.8, mix: 0.05 },
      humanize: false,
      parts: { melody: P('square'), chords: P('pulse12'), pad: P('organ', false), bass: P('triangle8'), drums: P('chip') },
    },
    {
      id: 'lofi', name: 'Lo-fi・チル', emoji: '☕', desc: 'ゆるいビートとおしゃれな和音。作業・勉強用に',
      tempo: 80, mode: 'major', melodyScale: 'majorPenta', keys: [0, 2, 5, 7, 9, 3], swing: 0.5, swingUnit: 16,
      progA: ['ii7 V7 IM7 vi7', 'IVM7 iii7 ii7 IM7', 'IM7 vi7 ii7 V7', 'IVM7 V7 iii7 vi7'],
      progB: ['vi7 ii7 V7 IM7', 'IVM7 iv7 iii7 vi7', 'ii7 iii7 IVM7 V7'],
      melody: { density: 0.35, densityB: 0.42, center: 74, leap: 0.3, gate: 0.9 },
      comp: { keys: ['lofiComp', 'lofiComp', 'charleston'], strum: ['strumSlow', 'strumSlow', 'strum8'] },
      bass: ['whole', 'lofi', 'walking'], drums: 'boombap', approachChromatic: true,
      reverb: { decay: 1.8, mix: 0.2 }, lofi: true,
      parts: { melody: P('flute'), chords: P('epiano'), pad: P('pad', false), bass: P('woodBass'), drums: P('lofi') },
    },
    {
      id: 'wafu', name: '和風', emoji: '🎎', desc: '日本らしい響き。和の場面・お祭り・時代劇に',
      tempo: 96, mode: 'minor', melodyScale: 'yonaMinor', keys: [2, 4, 9, 7], introCad: 'bVII',
      progA: ['i bVI bVII i', 'i iv bVII i', 'i bVI iv i'],
      progB: ['bVI bVII i i', 'iv bVII i i', 'bVI iv bVII i'],
      melody: { density: 0.45, densityB: 0.55, center: 74, leap: 0.3, gate: 0.92 },
      comp: { keys: ['arpSlow', 'arpUpDown8', 'arpUpDown8'] },
      bass: ['wafu', 'wafu', 'rootFifth'], drums: 'taiko',
      outro: [['iv', 'bVII'], ['bVI', 'bVII']], finalChord: 'i',
      reverb: { decay: 2.2, mix: 0.22 },
      parts: { melody: P('shakuhachi'), chords: P('koto'), pad: P('strings', false), bass: P('woodBass'), drums: P('taiko') },
    },
    {
      id: 'dance', name: 'ダンス・エレクトロ', emoji: '🎧', desc: 'ノリのいい四つ打ち。配信・プロモーション動画に',
      tempo: 126, mode: 'minor', melodyScale: 'minor', keys: [9, 2, 4, 7], introCad: 'bVII',
      progA: ['i bVI bIII bVII', 'i bVII bVI bVII', 'i iv bVI bVII'],
      progB: ['bVI bVII i i', 'iv bVI bVII i', 'bVI bIII bVII bVII'],
      melody: { density: 0.55, densityB: 0.6, center: 74, leap: 0.25, gate: 0.75 },
      comp: { keys: ['offbeat', 'offbeat', 'arp16'], sustain: ['sustain', 'offbeat', 'offbeat'] },
      bass: ['offbeat', 'offbeat', 'octave'], drums: 'four',
      outro: [['bVI', 'bVII']], finalChord: 'i',
      reverb: { decay: 1.8, mix: 0.18 },
      parts: { melody: P('synthLead'), chords: P('pad'), pad: P('pad', false), bass: P('synthBass'), drums: P('electro') },
    },
    {
      id: 'jazz', name: 'ジャズ・おしゃれ', emoji: '🎷', desc: '大人っぽくスウィング。カフェ・バー・夜の街に',
      tempo: 132, mode: 'major', melodyScale: 'major', keys: [0, 5, 10, 3, 7], swing: 0.8, swingUnit: 8,
      progA: ['IM7 vi7 ii7 V7', 'ii7 V7 IM7 IM7', 'IM7 VI7 ii7 V7', 'iii7 VI7 ii7 V7', 'IM7 IV7 iii7 VI7'],
      progB: ['IVM7 iv7 iii7 VI7', 'ii7 V7 iii7 VI7', 'vi7 II7 ii7 V7', 'IVM7 IVM7 iii7 VI7'],
      progC: ['ii7 V7 IM7 VI7', 'IVM7 iv7 IM7 V7'],
      melody: { density: 0.5, densityB: 0.58, center: 72, leap: 0.35, gate: 0.8 },
      comp: { keys: ['charleston', 'charleston', 'stabs'], strum: ['strumSlow', 'quarters', 'quarters'], sustain: ['sustain', 'half', 'half'] },
      bass: ['half', 'walking', 'walking'], drums: 'jazz', approachChromatic: true,
      outro: [['ii7', 'V7'], ['IVM7', 'V7']], finalChord: 'IM9',
      reverb: { decay: 1.8, mix: 0.18 },
      parts: { melody: P('sax'), chords: P('piano'), pad: P('strings', false), bass: P('woodBass'), drums: P('brush') },
    },
    {
      id: 'christmas', name: 'クリスマス', emoji: '🎄', desc: 'わくわく楽しい冬の音楽。パーティー・年末の動画に',
      tempo: 138, mode: 'major', melodyScale: 'major', keys: [0, 2, 5, 7, 10], swing: 0.35, swingUnit: 8,
      progA: ['I vi ii V', 'I IV I V', 'I I7 IV iv', 'I iii IV V', 'I VI7 ii V'],
      progB: ['IV V iii vi', 'IV iv I VI7', 'ii V I I', 'IV I ii V'],
      progC: ['vi II7 ii V', 'IV iv iii VI7'],
      melody: { density: 0.55, densityB: 0.6, center: 74, leap: 0.3, gate: 0.82 },
      comp: { keys: ['sustain', 'quarters', 'sync332'], strum: ['strumSlow', 'strum8', 'strum8'], sustain: ['sustain', 'half', 'quarters'] },
      bass: ['half', 'rootFifthQ', 'walking'], drums: 'sleigh',
      reverb: { decay: 2.2, mix: 0.22 },
      parts: { melody: P('celesta'), chords: P('piano'), pad: P('strings'), bass: P('woodBass'), drums: P('sleigh') },
    },
    {
      id: 'celtic', name: 'ケルト・アイリッシュ', emoji: '🍀', desc: '笛とフィドルの素朴な民族音楽。ファンタジー・酒場・草原に',
      tempo: 112, mode: 'major', melodyScale: 'mixolydian', keys: [2, 7, 9, 0],
      progA: ['I bVII I bVII', 'I IV I V', 'I bVII IV I', 'I V vi IV'],
      progB: ['IV I bVII I', 'vi IV I V', 'IV V I I', 'vi bVII I I'],
      progC: ['ii IV I V', 'vi bVII IV I'],
      melody: { density: 0.65, densityB: 0.7, center: 74, leap: 0.3, gate: 0.85 },
      comp: { keys: ['sustain', 'quarters', 'eighths'], strum: ['strumSlow', 'strum8', 'strum8'], sustain: ['sustain', 'half', 'quarters'] },
      bass: ['whole', 'rootFifth', 'rootFifthQ'], drums: 'celtic',
      outro: [['IV', 'V'], ['bVII', 'IV']],
      reverb: { decay: 2.0, mix: 0.2 },
      parts: { melody: P('tinWhistle'), chords: P('guitar'), pad: P('accordion'), bass: P('woodBass', false), drums: P('folk') },
    },
    {
      id: 'halloween', name: 'ハロウィン', emoji: '🎃', desc: 'ちょっと不気味で楽しい。仮装・おばけ・パーティーに',
      tempo: 112, mode: 'minor', melodyScale: 'harmonicMinor', keys: [2, 4, 7, 9], introCad: 'V',
      progA: ['i iv V i', 'i bVI V i', 'i i iv V', 'i bII i V'],
      progB: ['iv i V i', 'bVI bII V V', 'iv V i i'],
      progC: ['bVI iv V V', 'iv iv bII V'],
      melody: { density: 0.55, densityB: 0.6, center: 72, leap: 0.45, gate: 0.6 },
      comp: { keys: ['offbeat', 'oompah', 'oompah'], strum: ['strumSlow', 'strum8', 'strum8'], sustain: ['sustain', 'oompah', 'oompah'] },
      bass: ['oompah', 'oompah', 'oompah'], drums: 'oompah',
      outro: [['iv', 'V'], ['bVI', 'V'], ['bII', 'V']], finalChord: 'i',
      reverb: { decay: 2.4, mix: 0.24 },
      parts: { melody: P('theremin'), chords: P('pizz'), pad: P('organ', false), bass: P('tuba'), drums: P('light') },
    },
    {
      id: 'andes', name: 'アンデス・フォルクローレ', emoji: '🏔️', desc: '南米の山の素朴な笛と弦。旅・大自然・異国の村に',
      tempo: 116, mode: 'minor', melodyScale: 'minorPenta', keys: [9, 4, 2, 7],
      progA: ['i bIII bVII i', 'i bVII bIII bVII', 'i iv bVII bIII', 'bIII bVII i i'],
      progB: ['bIII bVII i V', 'iv i V i', 'bVI bIII bVII i'],
      progC: ['bVI bVII bIII bIII', 'iv bVII bIII V'],
      melody: { density: 0.55, densityB: 0.62, center: 74, leap: 0.3, gate: 0.9 },
      comp: { keys: ['arpUp8', 'arpUpDown8', 'arp16'], strum: ['strumSlow', 'strum16', 'strum16'], sustain: ['sustain', 'half', 'half'] },
      bass: ['rootFifth', 'huayno', 'huayno'], drums: 'andes',
      outro: [['iv', 'V'], ['bVI', 'bVII']], finalChord: 'i',
      reverb: { decay: 2.4, mix: 0.24 },
      parts: { melody: P('quena'), chords: P('charango'), pad: P('strings', false), bass: P('woodBass'), drums: P('folk') },
    },
  ];

  // アクセント音（ときどき鳴る効果音）。「おまかせ」のときに雰囲気ごとに使う音と、最初からオンにするかどうか
  const ACCENT_MIX = {
    bright: ['sparkle', 'pop', 'whoosh'], fresh: ['birds', 'sparkle', 'windchime'], relaxed: ['birds', 'cuckoo', 'pop'],
    healing: ['windchime', 'birds'], sad: ['windchime'], epic: ['whoosh'], battle: ['whoosh'], mystery: ['windchime', 'sparkle'],
    horror: ['ghost'], comical: ['spring', 'slide', 'pop', 'whistle'], retro: ['blip'], lofi: ['windchime', 'birds'],
    wafu: ['hyoshigi'], dance: ['whoosh', 'sparkle'], jazz: ['sparkle', 'pop'], christmas: ['sleigh', 'sparkle'],
    celtic: ['birds', 'cuckoo'], halloween: ['ghost', 'spring', 'pop'], andes: ['birds'],
  };
  const ACCENT_ON = { comical: true, relaxed: true, halloween: true };
  for (const m of MOODS) {
    m.accents = ACCENT_MIX[m.id] || ['sparkle', 'pop'];
    m.parts.accent = P('auto', !!ACCENT_ON[m.id]);
  }

  // ---------------------------------------------------------------- ジングル
  const JINGLES = [
    {
      id: 'fanfare', build: 'rise', accents: ['sparkle'], name: 'ファンファーレ', emoji: '🏆', desc: '勝利・表彰・おめでとう', bpm: 140,
      parts: { melody: P('brass'), chords: P('brass'), pad: P('strings'), bass: P('tuba'), drums: P('orchestral') },
    },
    {
      id: 'clear', build: 'rise', accents: ['sparkle'], name: '成功・クリア', emoji: '⭐', desc: '正解・ステージクリア', bpm: 132,
      parts: { melody: P('bell'), chords: P('piano'), pad: P('pad', false), bass: P('woodBass', false), drums: P('light') },
    },
    {
      id: 'levelup', build: 'rise', accents: ['blip'], name: 'レベルアップ', emoji: '⬆️', desc: 'パワーアップ・ランクアップ', bpm: 150,
      parts: { melody: P('square'), chords: P('pulse12'), pad: P('organ', false), bass: P('triangle8'), drums: P('chip') },
    },
    {
      id: 'discover', build: 'gentle', accents: ['sparkle', 'windchime'], name: 'ひらめき・発見', emoji: '💡', desc: 'アイデア・謎がとけた', bpm: 112,
      parts: { melody: P('musicbox'), chords: P('harp'), pad: P('pad'), bass: P('woodBass', false), drums: P('light', false) },
    },
    {
      id: 'chime', build: 'gentle', accents: ['windchime', 'sparkle'], name: '通知・チャイム', emoji: '🔔', desc: 'お知らせ・メッセージ', bpm: 120,
      parts: { melody: P('bell'), chords: P('piano', false), pad: P('pad'), bass: P('woodBass', false), drums: P('light', false) },
    },
    {
      id: 'logo', build: 'rise', accents: ['whoosh', 'sparkle'], name: 'ロゴ・オープニング', emoji: '🎬', desc: '動画のはじまり・タイトル', bpm: 96,
      parts: { melody: P('bell'), chords: P('brass'), pad: P('strings'), bass: P('strings'), drums: P('orchestral') },
    },
    {
      id: 'transition', build: 'rise', accents: ['whoosh'], name: '場面転換', emoji: '🔀', desc: 'アイキャッチ・コーナーの切り替え', bpm: 132,
      parts: { melody: P('synthLead'), chords: P('piano'), pad: P('strings', false), bass: P('eBass'), drums: P('standard') },
    },
    {
      id: 'fail', build: 'sad', minor: true, accents: ['slide'], accentDir: 'down', name: '失敗・ゲームオーバー', emoji: '💀', desc: '残念・おしまい', bpm: 72,
      parts: { melody: P('piano'), chords: P('piano', false), pad: P('strings'), bass: P('strings'), drums: P('orchestral') },
    },
    {
      id: 'oops', build: 'tiptoe', accents: ['spring', 'slide'], accentDir: 'down', accentOn: true, name: 'ちょっとしたミス', emoji: '😅', desc: 'コミカルな失敗・ずっこけ', bpm: 100,
      parts: { melody: P('brass'), chords: P('piano', false), pad: P('strings', false), bass: P('tuba'), drums: P('light', false) },
    },
    {
      id: 'shock', build: 'tension', minor: true, accents: ['whoosh', 'ghost'], name: 'ショック・驚き', emoji: '⚡', desc: '衝撃・ホラーの驚かし', bpm: 90,
      parts: { melody: P('strings'), chords: P('brass'), pad: P('choir', false), bass: P('strings'), drums: P('orchestral') },
    },
    {
      id: 'radio', build: 'rise', accents: ['sparkle', 'whoosh'], accentOn: true,
      name: 'ラジオジングル', emoji: '📻', desc: '番組名の紹介・コーナーの始まり', bpm: 120,
      parts: { melody: P('choir'), chords: P('epiano'), pad: P('strings'), bass: P('eBass'), drums: P('standard') },
    },
  ];
  for (const j of JINGLES) j.parts.accent = P('auto', !!j.accentOn);

  // ---------------------------------------------------------------- 楽器セット
  const INST_SETS = [
    { id: 'auto', name: 'おすすめ' },
    { id: 'pop', name: 'ポップ', parts: { melody: 'synthLead', chords: 'piano', pad: 'strings', bass: 'eBass', drums: 'standard' } },
    { id: 'rock', name: 'ロック', parts: { melody: 'eGuitar', chords: 'eGuitar', pad: 'organ', bass: 'eBass', drums: 'standard' } },
    { id: 'acoustic', name: 'アコースティック', parts: { melody: 'flute', chords: 'guitar', pad: 'strings', bass: 'woodBass', drums: 'light' } },
    { id: 'orchestra', name: 'オーケストラ', parts: { melody: 'strings', chords: 'harp', pad: 'choir', bass: 'strings', drums: 'orchestral' } },
    { id: 'retro', name: 'レトロゲーム', parts: { melody: 'square', chords: 'pulse12', pad: 'organ', bass: 'triangle8', drums: 'chip' } },
    { id: 'cute', name: 'かわいい', parts: { melody: 'musicbox', chords: 'marimba', pad: 'pad', bass: 'woodBass', drums: 'light' } },
    { id: 'wafu', name: '和風・尺八と琴', parts: { melody: 'shakuhachi', chords: 'koto', pad: 'strings', bass: 'woodBass', drums: 'taiko' } },
    { id: 'shamisen', name: '和風・三味線', parts: { melody: 'shamisen', chords: 'koto', pad: 'strings', bass: 'woodBass', drums: 'taiko' } },
    { id: 'electro', name: 'エレクトロ', parts: { melody: 'synthLead', chords: 'pad', pad: 'pad', bass: 'synthBass', drums: 'electro' } },
    { id: 'jazz', name: 'ジャズ', parts: { melody: 'sax', chords: 'piano', pad: 'strings', bass: 'woodBass', drums: 'brush' } },
    { id: 'lofi', name: 'Lo-fi', parts: { melody: 'flute', chords: 'epiano', pad: 'pad', bass: 'woodBass', drums: 'lofi' } },
    { id: 'christmas', name: 'クリスマス', parts: { melody: 'celesta', chords: 'piano', pad: 'strings', bass: 'woodBass', drums: 'sleigh' } },
    { id: 'celtic', name: 'ケルト', parts: { melody: 'tinWhistle', chords: 'guitar', pad: 'accordion', bass: 'woodBass', drums: 'folk' } },
    { id: 'halloween', name: 'ハロウィン', parts: { melody: 'theremin', chords: 'pizz', pad: 'organ', bass: 'tuba', drums: 'light' } },
    { id: 'andes', name: 'アンデス', parts: { melody: 'quena', chords: 'charango', pad: 'strings', bass: 'woodBass', drums: 'folk' } },
    { id: 'church', name: '教会・荘厳', parts: { melody: 'organ', chords: 'organ', pad: 'choir', bass: 'organ', drums: 'orchestral' } },
  ];

  const PARTS = [
    { id: 'melody', name: 'メロディ', icon: '🎤', desc: '曲の主役になる旋律' },
    { id: 'chords', name: '伴奏', icon: '🎹', desc: 'メロディを支える和音' },
    { id: 'pad', name: '背景ハーモニー', icon: '🌫️', desc: '後ろで鳴り続けるふんわりした和音' },
    { id: 'bass', name: 'ベース', icon: '🎸', desc: '低音で曲の土台を作る' },
    { id: 'drums', name: 'ドラム', icon: '🥁', desc: 'リズムを刻む打楽器' },
    { id: 'accent', name: 'アクセント音', icon: '✨', desc: 'ときどき入る効果音' },
  ];

  const byId = (arr) => arr.reduce((o, x) => ((o[x.id] = x), o), {});

  BGM.COMP = COMP;
  BGM.DEFAULT_COMP = DEFAULT_COMP;
  BGM.BASS = BASS;
  BGM.DRUMS = DRUMS;
  BGM.MOODS = MOODS;
  BGM.MOODS_BY_ID = byId(MOODS);
  BGM.JINGLES = JINGLES;
  BGM.JINGLES_BY_ID = byId(JINGLES);
  BGM.INST_SETS = INST_SETS;
  BGM.PARTS = PARTS;
})(typeof window !== 'undefined' ? window : globalThis);
