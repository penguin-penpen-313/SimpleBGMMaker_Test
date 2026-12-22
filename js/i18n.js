/*
 * 言語の切り替え（日本語 / 英語・仮実装）
 *
 * ・日本語の文章は index.html や各ファイルに書いてあるものをそのまま使い、
 *   英語のときだけ、このファイルの訳に置き換えます。
 * ・画面の要素：data-i18n="キー"（中身）、data-i18n-attr="title:キー;aria-label:キー"（属性）
 * ・プログラムの中の文章：BGM.tr('日本語', 'English')
 * ・URL に ?lang=en / ?lang=ja をつけると、その言語で開きます（選んだ言語は保存されます）。
 */
(function (G) {
  'use strict';
  const BGM = G.BGM;
  const LANG_KEY = 'bgm-maker.lang';

  // ---------------------------------------------------------------- 画面の文章（英語）
  const UI = {
    'app.title': 'Kantan BGM Maker',
    'app.lead': 'No music knowledge needed. Just pick a few options and press a button to make your own original BGM and jingles.',
    'app.version': 'Version',
    'app.credit': 'Produced by Penguin(Penpen)',
    'kind.title': 'What do you want to make?',
    'kind.bgm': 'BGM',
    'kind.bgmDesc': 'Background music',
    'kind.jingle': 'Jingle',
    'kind.jingleDesc': 'A short tune of a few seconds',
    'set.title': 'Song settings',
    'set.tempo': 'Tempo',
    'set.slow': 'Slow',
    'set.fast': 'Fast',
    'set.tempoReset': 'Reset to the recommended tempo',
    'set.jlenOn': 'Set the length',
    'set.jlenAria': 'Jingle length in seconds',
    'set.jlenHint': 'If not set, the jingle gets a natural length. Making it longer adds a build-up at the start; making it shorter tightens the final notes.',
    'set.length': 'Length',
    'set.lengthHint': 'Songs are built in whole bars, so the actual length may vary slightly.',
    'set.end': 'Ending',
    'end.loop': 'Loop',
    'end.loopDesc': 'The end flows seamlessly into the start. Great for games and streams',
    'end.fade': 'Fade out',
    'end.fadeDesc': 'Gradually gets quieter',
    'end.ending': 'Full ending',
    'end.endingDesc': 'Finishes with a proper ending',
    'set.fadeLen': 'Fade-out length',
    'set.intro': 'Add an intro',
    'set.introHint': 'Loops repeat the whole song, so no intro is added.',
    'set.more': 'Advanced settings',
    'set.key': 'Key',
    'set.keyHint': '"Auto" picks a key that suits the mood.',
    'set.sr': 'Sample rate',
    'set.sr441': '44.1kHz (standard)',
    'set.sr48': '48kHz (for video)',
    'inst.title': 'Choose instruments',
    'inst.set': 'Instrument set',
    'inst.hint': 'Unchecked parts are muted. Changes are applied to the song right away.',
    'comp.title': 'Compose & listen',
    'comp.compose': 'Compose',
    'comp.melody': 'New melody only',
    'comp.undo': 'Previous song',
    'comp.rollTitle': 'Click to play from that point',
    'comp.restartTitle': 'Play from the beginning',
    'comp.restart': 'From start',
    'comp.seam': 'Check the loop point',
    'comp.loopPlay': 'Repeat',
    'comp.mediaLoopNote': 'Because the standard player is in use, there may be a tiny gap when repeat playback jumps from the end back to the start. Downloaded files and "Check the loop point" loop without any gap.',
    'comp.seed': 'Song No.',
    'comp.seedBtn': 'Make this No.',
    'comp.seedHint': 'The same settings and song number always recreate the same song. Note down the numbers of songs you like.',
    'tr.title': 'No sound, or the sound is distorted?',
    'tr.t1': 'Check the volume of your device and earphones.',
    'tr.t2': 'Try switching the playback method below. "Standard player" is chosen automatically on iPhone and iPad, and "Web Audio" everywhere else.',
    'tr.t3': 'If that does not help, reload the page, or disconnect Bluetooth earphones and similar devices once.',
    'tr.t4': 'Even if playback has problems, downloaded files are created correctly.',
    'tr.engine': 'Playback method',
    'tr.auto': 'Auto',
    'tr.media': 'Standard player',
    'ex.title': 'Export to a file',
    'ex.format': 'File format',
    'ex.wavDesc': 'High quality. Recommended for loop material',
    'ex.mp3Desc': 'Small files. For sharing and videos',
    'ex.midDesc': 'Note data for each instrument. For editing in a DAW',
    'ex.kbps': 'MP3 quality',
    'ex.k128': '128kbps (light)',
    'ex.k192': '192kbps (standard)',
    'ex.k320': '320kbps (high quality)',
    'ex.bits': 'WAV bit depth',
    'ex.b16': '16bit (standard)',
    'ex.b24': '24bit (for editing)',
    'ex.mp3Warn': 'Because of how MP3 works, a very short silence is added at the start and end, so a looped MP3 may have a tiny gap at the loop point. WAV is recommended for loop material such as game BGM.',
    'ex.midNote': 'This is not audio but data describing which notes to play, when, and how strongly. When imported into a DAW such as Cubase, each active part becomes its own track. Choose any sounds you like in your DAW. Tempo, key and section markers are included.',
    'ex.fname': 'File name',
    'ex.download': 'Download',
    'rights.title': 'About copyright',
    'rights.r1': '<b>All sounds are synthesized on the spot:</b> Every instrument sound is generated from scratch by the program. No existing recordings or samples are used.',
    'rights.r2': '<b>Every melody is newly composed:</b> Songs are built from a "song number" (a random number) and common music rules that anyone can use, such as scales and chord-progression patterns. No melodies or accompaniments from existing songs are included, and nothing is designed to imitate them.',
    'rights.r3': '<b>Usage:</b> You can freely use the songs you make in games, videos, streams, presentations and more.',
    'rights.r4': '<b>Just in case:</b> As with human composers, a short phrase of a few notes may happen to resemble another song. For important uses such as commercial work, listen once to make sure it does not sound like a well-known song.',
    'rights.terms': 'Please read the <a href="terms.html" target="_blank" rel="noopener">Terms of Use</a> (Japanese only for now) before use.',
    'foot.terms': 'Terms of Use (Japanese)',
    'foot.lame': 'MP3 export uses <a href="https://github.com/zhuker/lamejs" target="_blank" rel="noopener">lamejs</a>, a JavaScript port of <a href="https://lame.sourceforge.io/" target="_blank" rel="noopener">LAME</a> (LGPL-3.0).',
  };
  // 属性にしか使わない日本語（HTML に元の値が書かれていないもの）
  const JA_ATTR = { 'app.version': 'バージョン', 'kind.title': '作るもの' };

  // ---------------------------------------------------------------- データの名前（英語）
  const EN = {
    moods: {
      bright: ['Bright & Cheerful', 'Upbeat pop. For openings and everyday scenes'],
      fresh: ['Fresh', 'Light and pleasant. For mornings, travel and vlogs'],
      relaxed: ['Easygoing', 'Laid-back and fun. For everyday, heartwarming scenes'],
      healing: ['Calm & Soothing', 'Slow and quiet. For working and relaxing'],
      sad: ['Sad & Moving', 'Gentle and touching. For memories and farewells'],
      epic: ['Epic & Heroic', 'Dramatic and powerful. For adventures and title screens'],
      battle: ['Tense Battle', 'Fast and intense. For fights, crises and chases'],
      mystery: ['Mysterious', 'Strange and a little eerie. For puzzles and exploration'],
      horror: ['Scary', 'Creepy and chilling. For haunted houses and night walks'],
      comical: ['Comical', 'Playful and silly. For slapstick and gag scenes'],
      retro: ['Retro Game', 'Nostalgic 8-bit bleeps. For games and pixel art'],
      lofi: ['Lo-fi & Chill', 'Lazy beats and stylish chords. For work and study'],
      wafu: ['Japanese', 'A traditional Japanese sound. For festivals and period dramas'],
      dance: ['Dance & Electro', 'Groovy four-on-the-floor. For streams and promo videos'],
      jazz: ['Jazz', 'Grown-up swing. For cafés, bars and city nights'],
      christmas: ['Christmas', 'Fun, exciting winter music. For parties and year-end videos'],
      celtic: ['Celtic & Irish', 'Rustic folk with whistle and fiddle. For fantasy, taverns and meadows'],
      halloween: ['Halloween', 'Spooky but fun. For costumes, ghosts and parties'],
      andes: ['Andean Folk', 'Rustic South American flutes and strings. For travel, nature and faraway villages'],
    },
    jingles: {
      fanfare: ['Fanfare', 'Victory, awards, congratulations'],
      clear: ['Success & Clear', 'Correct answers, stage clear'],
      levelup: ['Level Up', 'Power-ups, rank-ups'],
      discover: ['Idea & Discovery', 'A bright idea, a solved mystery'],
      chime: ['Notification', 'Announcements, messages'],
      logo: ['Logo & Opening', 'Video intros, titles'],
      transition: ['Scene Change', 'Eyecatches, segment transitions'],
      fail: ['Fail & Game Over', 'Too bad, the end'],
      oops: ['Oops', 'Comical mistakes and pratfalls'],
      shock: ['Shock & Surprise', 'Impacts, horror jump scares'],
      radio: ['Radio Jingle', 'Show intros, segment openings'],
    },
    parts: {
      melody: ['Melody', 'The main tune of the song'],
      chords: ['Accompaniment', 'Chords that support the melody'],
      pad: ['Background harmony', 'Soft chords held in the background'],
      bass: ['Bass', 'Low notes that form the foundation'],
      drums: ['Drums', 'Percussion that keeps the rhythm'],
      accent: ['Accent sounds', 'Sound effects that pop in now and then'],
    },
    inst: {
      piano: 'Piano', epiano: 'Electric piano', musicbox: 'Music box', bell: 'Bells', marimba: 'Marimba', flute: 'Flute',
      whistle: 'Whistling', strings: 'Strings', pad: 'Synth pad', choir: 'Choir', brass: 'Brass', organ: 'Organ',
      synthLead: 'Synth lead', square: '8-bit square', pulse12: '8-bit thin pulse', triangle8: '8-bit triangle',
      guitar: 'Acoustic guitar', harp: 'Harp', koto: 'Koto', shakuhachi: 'Shakuhachi', eGuitar: 'Electric guitar',
      shamisen: 'Shamisen', bird: 'Birdsong', sax: 'Saxophone', vibraphone: 'Vibraphone', fiddle: 'Fiddle',
      tinWhistle: 'Tin whistle', accordion: 'Accordion', theremin: 'Theremin', harpsichord: 'Harpsichord',
      quena: 'Quena (Andean flute)', panFlute: 'Pan flute', charango: 'Charango', celesta: 'Celesta', pizz: 'Pizzicato',
      eBass: 'Electric bass', synthBass: 'Synth bass', subBass: 'Sub bass (808-style)', woodBass: 'Upright bass', tuba: 'Tuba',
    },
    kits: {
      standard: 'Standard', electro: 'Electro', lofi: 'Lo-fi', chip: '8-bit', taiko: 'Taiko drums', orchestral: 'Orchestral',
      light: 'Percussion', brush: 'Jazz brushes', sleigh: 'Christmas bells', folk: 'Folk percussion',
    },
    accents: {
      spring: 'Spring', slide: 'Slide whistle', whistle: 'Whistle', birds: 'Birdsong', cuckoo: 'Cuckoo', sparkle: 'Sparkle',
      pop: 'Pop', windchime: 'Wind chimes', sleigh: 'Sleigh bells', ghost: 'Ghost', hyoshigi: 'Wooden clappers',
      blip: '8-bit blip', whoosh: 'Wind',
    },
    sets: {
      auto: 'Recommended', pop: 'Pop', rock: 'Rock', acoustic: 'Acoustic', orchestra: 'Orchestra', retro: 'Retro game',
      cute: 'Cute', wafu: 'Japanese: shakuhachi & koto', shamisen: 'Japanese: shamisen', electro: 'Electro', jazz: 'Jazz',
      lofi: 'Lo-fi', christmas: 'Christmas', celtic: 'Celtic', halloween: 'Halloween', andes: 'Andes', church: 'Church & solemn',
    },
  };

  // ---------------------------------------------------------------- 仕組み
  const I = { lang: 'ja' };
  I.isEn = () => I.lang === 'en';
  /** 日本語と英語を並べて書いておき、いまの言語のほうを返す */
  I.t = (ja, en) => (I.lang === 'en' && en !== undefined ? en : ja);
  /** データ（雰囲気・楽器など）の名前。group = moods / jingles / parts / inst / kits / accents / sets */
  I.name = (group, id, ja) => {
    if (I.lang !== 'en') return ja;
    const v = EN[group] && EN[group][id];
    return v === undefined ? ja : Array.isArray(v) ? v[0] : v;
  };
  I.desc = (group, id, ja) => {
    if (I.lang !== 'en') return ja;
    const v = EN[group] && EN[group][id];
    return Array.isArray(v) ? v[1] : ja;
  };

  /** 画面の文章を、いまの言語に入れ替える */
  I.apply = function () {
    const en = I.lang === 'en';
    document.documentElement.lang = en ? 'en' : 'ja';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      if (el.dataset.ja === undefined) el.dataset.ja = el.innerHTML;
      const v = UI[el.dataset.i18n];
      el.innerHTML = en && v !== undefined ? v : el.dataset.ja;
    });
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      for (const pair of el.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':').map((x) => x.trim());
        const store = 'ja' + attr.replace(/(^|-)([a-z])/g, (m, a, c) => c.toUpperCase());
        if (el.dataset[store] === undefined) el.dataset[store] = el.getAttribute(attr) || JA_ATTR[key] || '';
        el.setAttribute(attr, en && UI[key] !== undefined ? UI[key] : el.dataset[store]);
      }
    });
    document.title = en ? 'Kantan BGM Maker' : 'かんたんBGMメーカー';
    const btn = document.getElementById('lang-btn');
    if (btn) {
      btn.textContent = en ? '日本語' : 'English';
      btn.lang = en ? 'ja' : 'en';
      btn.title = en ? '日本語に切り替え' : 'Switch to English (beta)';
    }
    const note = document.getElementById('lang-note');
    if (note) note.hidden = !en;
  };

  I.set = function (lang) {
    I.lang = lang === 'en' ? 'en' : 'ja';
    try { localStorage.setItem(LANG_KEY, I.lang); } catch (e) { /* 保存できなくても動く */ }
  };

  // 起動時の言語：URL の ?lang= → 前回選んだ言語 → 日本語
  (function init() {
    let lang = null;
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q === 'en' || q === 'ja') {
        lang = q;
        localStorage.setItem(LANG_KEY, q);
      }
      if (!lang) lang = localStorage.getItem(LANG_KEY);
    } catch (e) { /* 何もしない */ }
    I.lang = lang === 'en' ? 'en' : 'ja';
  })();

  BGM.i18n = I;
  BGM.tr = I.t;
})(typeof window !== 'undefined' ? window : globalThis);
