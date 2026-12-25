// 🎼 Partituras — pestaña del editor de canción.
//
// Riffs, intros, puentes o la parte entera de un instrumento, escritos en ABC
// (el «ChordPro de las partituras») dentro del propio .cho:
//
//   {start_of_abc: Violín · Intro}
//   X:1
//   L:1/8
//   K:G
//   d2 dB c2 cA | B4 G4 |]
//   {end_of_abc}
//
// MCM Cantoral los pinta en la hoja con abcjs, siguiendo el tono de cada uno.
// Mientras MCM App no los pinte, viajan solo en `contentMarkup`
// (chordpro.APP_ABC, ver scripts/chordpro.py).
//
// Se mezcla con el app() de Alpine como villancicos.js. Las funciones puras de
// arriba (sin `this`) se prueban con `node scripts/admin/test_partituras.js`.

const ABC_START_RX = /^\s*\{\s*(?:start_of_abc|soa)\b\s*(?::\s*(.*?))?\s*\}\s*$/i;
const ABC_END_RX = /^\s*\{\s*(?:end_of_abc|eoa)\s*\}\s*$/i;
const ABC_SEP = ' · ';

// Instrumentos de la lista (las palabras que reconoce MCM Cantoral).
const ABC_INSTRUMENTS = [
  { word: 'Violín', emoji: '🎻' },
  { word: 'Chelo', emoji: '🎻' },
  { word: 'Flauta', emoji: '🎺' },
  { word: 'Trompeta', emoji: '🎺' },
  { word: 'Saxo', emoji: '🎺' },
  { word: 'Clarinete', emoji: '🎺' },
  { word: 'Piano', emoji: '🎹' },
  { word: 'Guitarra', emoji: '🎸' },
  { word: 'Bajo', emoji: '' },
  { word: 'Voz', emoji: '🎤' },
];

// Dónde va: el nombre que sale en la etiqueta y dónde se coloca en el .cho.
const ABC_PLACES = [
  { v: 'intro', label: 'Intro', help: 'Antes de la letra' },
  { v: 'line', label: 'Puente', help: 'Justo antes de la línea que elijas' },
  { v: 'outro', label: 'Final', help: 'Al final de la canción' },
  { v: 'toda', label: 'Toda la canción', help: 'La parte entera, al final' },
];

// Los bloques ABC de una canción, con sus líneas (inclusive) y su etiqueta
// partida en «Instrumento · Sitio».
function parseAbcBlocks(content) {
  const lines = String(content || '').split('\n');
  const out = [];
  let open = null;
  lines.forEach((ln, i) => {
    if (!open) {
      const m = ln.match(ABC_START_RX);
      if (m) open = { start: i, label: (m[1] || '').trim(), body: [] };
      return;
    }
    if (ABC_END_RX.test(ln)) {
      const [inst, ...rest] = open.label.split(ABC_SEP);
      out.push({
        start: open.start,
        end: i,
        label: open.label,
        inst: (inst || '').trim(),
        place: rest.join(ABC_SEP).trim(),
        abc: open.body.join('\n'),
      });
      open = null;
      return;
    }
    open.body.push(ln);
  });
  return out;
}

// ¿Está la línea `i` dentro de un bloque ABC (con sus marcas)?
function abcLineSet(content) {
  const set = new Set();
  for (const b of parseAbcBlocks(content)) {
    for (let i = b.start; i <= b.end; i++) set.add(i);
  }
  return set;
}

// Para la vista previa «como en MCM App» mientras no pinte ABC: el bloque se
// queda en una línea «🎼 Violín · Intro (partitura)».
function abcToPlaceholders(content) {
  const blocks = parseAbcBlocks(content);
  if (!blocks.length) return content;
  const lines = String(content).split('\n');
  for (let k = blocks.length - 1; k >= 0; k--) {
    const b = blocks[k];
    const text = '🎼 ' + (b.label || 'Partitura') + ' (partitura)';
    lines.splice(b.start, b.end - b.start + 1, '{comment: ' + text + '}');
  }
  return lines.join('\n');
}

// Que el ABC tenga lo mínimo: X:1 delante, la unidad (L:) y la tonalidad (K:)
// al final de la cabecera. Si falta K:, la de la canción.
function normalizeAbc(src, songKey) {
  let lines = String(src || '').replace(/\r/g, '').split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return '';
  const isHeader = (l) => /^[A-Za-z]:/.test(l.trim());
  if (!/^X:/.test(lines[0].trim())) lines.unshift('X:1');
  // Fin de la cabecera: la primera línea que no es «Letra:valor».
  let h = 0;
  while (h < lines.length && isHeader(lines[h])) h++;
  const header = lines.slice(0, h);
  const music = lines.slice(h);
  if (!header.some((l) => /^L:/.test(l.trim()))) header.push('L:1/8');
  if (!header.some((l) => /^K:/.test(l.trim()))) {
    header.push('K:' + abcKeyFromSong(songKey));
  } else {
    // K: tiene que ser la última de la cabecera.
    const i = header.findIndex((l) => /^K:/.test(l.trim()));
    header.push(header.splice(i, 1)[0]);
  }
  return header.concat(music).join('\n');
}

// «Sol» / «G» / «Am» / «F#m» → tonalidad ABC («G», «Am», «F#m»).
function abcKeyFromSong(key) {
  const k = String(key || '').trim();
  const es = k.match(/^(do|re|mi|fa|sol|la|si)([#b♯♭]?)(m?)/i);
  if (es) {
    const map = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
    const acc = es[2] === '♯' ? '#' : es[2] === '♭' ? 'b' : es[2];
    return map[es[1].toLowerCase()] + acc + es[3].toLowerCase();
  }
  const en = k.match(/^([A-G])([#b♯♭]?)(m(?!aj))?/);
  if (en) {
    const acc = en[2] === '♯' ? '#' : en[2] === '♭' ? 'b' : en[2];
    return en[1] + acc + (en[3] ? 'm' : '');
  }
  return 'C';
}

// ── En qué tono está escrita ────────────────────────────────────────────
// Las partituras se guardan SIEMPRE en el tono de los acordes (el `{key:}`,
// lo que pisa la guitarra) y en nota real (sin transporte de instrumento). La
// app las sube después lo que diga el tono, la cejilla y el instrumento de
// cada uno. Pero quien las escribe suele hacerlo en lo que suena: en Do con
// cejilla 2, en Re. Por eso al ponerla se pregunta en qué tono está.

const PC_ES = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const PC_ES_MINOR = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// «Am», «F#», «Bb» (ABC) → clase de altura de la tónica (−1 si no se entiende).
function abcKeyPc(name) {
  const m = String(name || '').match(/^([A-G])([#b]?)/);
  if (!m) return -1;
  return (LETTER_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
}

// El tono de la canción `semis` semitonos más arriba, para leerlo: «Re»,
// «Mi♭», «Lam». '' si la canción no dice tono.
function abcKeyLabel(songKey, semis) {
  const k = String(songKey || '').trim() ? abcKeyFromSong(songKey) : '';
  const pc = abcKeyPc(k);
  if (pc < 0) return '';
  const minor = k.endsWith('m');
  const i = (((pc + (semis || 0)) % 12) + 12) % 12;
  return minor ? PC_ES_MINOR[i] + 'm' : PC_ES[i];
}

// ¿Está escrita en lo que suena con la cejilla ('sonando') o en el tono de los
// acordes ('acordes')? Se mira la armadura (no la tónica: muchos programas
// dicen «Do mayor» a una canción en La menor). `transpose`: semitonos de lo
// escrito a lo real (trompeta en Si♭: −2). Ante la duda, 'acordes'.
function abcGuessWritten(src, songKey, capo, transpose) {
  const c = Number(capo) || 0;
  if (c <= 0) return 'acordes';
  const fifthsOf = (name) => (name in KEY_FIFTHS ? KEY_FIFTHS[name] : null);
  const written = fifthsOf(abcKeyName(src));
  const song = fifthsOf(abcKeyFromSong(songKey));
  if (written === null || song === null) return 'acordes';
  const mod12 = (n) => ((n % 12) + 12) % 12;
  const real = mod12(written + 7 * (Number(transpose) || 0));
  if (real === mod12(song)) return 'acordes';
  if (real === mod12(song + 7 * c)) return 'sonando';
  return 'acordes';
}

// Semitonos que hay que mover lo escrito para guardarlo en el tono de los
// acordes y en nota real, por el camino corto (−6…+5, como la app): así no se
// va de octava (Do con cejilla 7, de Sol a Do sube 5 en vez de bajar 7).
function abcStoreShift(written, capo, transpose) {
  const c = written === 'sonando' ? Number(capo) || 0 : 0;
  const n = (Number(transpose) || 0) - c;
  return ((((n + 6) % 12) + 12) % 12) - 6;
}

// ── 🎼 Revisión de tono ─────────────────────────────────────────────────
// ¿Está cada partitura en el tono de los acordes (lo que pisa la guitarra,
// sin cejilla) y en nota real? Se mira la armadura del K: contra los acordes
// de la canción y, antes de proponer moverla, sus notas (si ya casan con los
// acordes, lo que está mal es solo el K:). Lo mismo que
// `scripts/tonos_abc.py` (el informe de todo el cantoral) y
// `utils/abcToneCheck.ts` de MCM Cantoral, con los mismos casos de prueba.

const TONE_MODE_TO_MAJOR = { '': 0, maj: 0, ion: 0, m: 3, min: 3, aeo: 3, dor: 10, phr: 8, lyd: 7, mix: 5, loc: 1 };
const TONE_ES_MAJOR = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
const TONE_DIATONIC = { 0: 'maj', 2: 'min', 4: 'min', 5: 'maj', 7: 'maj', 9: 'min', 11: 'dim' };
const toneMod = (n) => ((n % 12) + 12) % 12;
const toneWrap = (n) => toneMod(n + 6) - 6;

// «G», «Am», «Bb», «Ddor», «Sol», «Si♭» → {pc, minor, major}; null si no.
function toneParseKey(name) {
  const k = String(name || '').trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  if (!k) return null;
  const es = /^(do|re|mi|fa|sol|la|si)([#b]?)\s*(.*)$/i.exec(k);
  const en = /^([A-G])([#b]?)\s*(.*)$/.exec(k);
  const m = es || en;
  if (!m) return null;
  const ES = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
  const letter = es ? ES[m[1].toLowerCase()] : m[1];
  const pc = toneMod(LETTER_PC[letter] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0));
  const rest = m[3].trim();
  let mode = '';
  if (/^maj/i.test(rest)) mode = 'maj';
  else if (/^m(?!aj)/.test(rest) || /^min/i.test(rest)) mode = 'm';
  else {
    const mm = /^(ion|aeo|dor|phr|lyd|mix|loc)/i.exec(rest);
    mode = mm ? mm[1].toLowerCase() : '';
  }
  return { pc, minor: mode === 'm' || mode === 'aeo', major: toneMod(pc + TONE_MODE_TO_MAJOR[mode]) };
}

function toneLabel(pc, minor) {
  return minor ? PC_ES_MINOR[toneMod(pc)] + 'm' : TONE_ES_MAJOR[toneMod(pc)];
}

// El K: de la partitura tal cual ('' si no lleva).
function toneAbcKey(abc) {
  const m = /^\s*K:\s*([^%\n]*)/m.exec(String(abc || ''));
  return m ? m[1].trim() : '';
}

// Los acordes [X] de la letra (no los de dentro de las partituras).
function toneSongChords(content) {
  const out = [];
  let inAbc = false;
  String(content || '').split(/\r?\n/).forEach((line) => {
    if (!inAbc && /^\s*\{\s*(?:start_of_abc|soa)\b/i.test(line)) { inAbc = true; return; }
    if (inAbc) { if (ABC_END_RX.test(line)) inAbc = false; return; }
    if (/^\s*\{/.test(line)) return;
    const rx = /\[([^\]]+)\]/g;
    let m;
    while ((m = rx.exec(line))) out.push(m[1].trim());
  });
  return out;
}

function toneChordInfo(chord) {
  const m = /^([A-G])([#b]?)(.*)$/.exec(String(chord).replace(/^\((.+)\)$/, '$1').replace(/♯/g, '#').replace(/♭/g, 'b'));
  if (!m) return null;
  const rest = m[3].split('/')[0];
  const q = /^(dim|°|o(?![a-z]))/.test(rest) ? 'dim' : /^m(?!aj)/.test(rest) ? 'min' : /^(5|sus)/.test(rest) ? 'any' : 'maj';
  return { root: toneMod(LETTER_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)), q };
}

function toneChordKeyScores(chords) {
  const infos = chords.map(toneChordInfo).filter(Boolean);
  const tonic = (c, t, w) => {
    if (!c || c.q === 'dim') return 0;
    const rel = toneMod(c.root - t);
    return (rel === 0 && c.q !== 'min') || (rel === 9 && c.q !== 'maj') ? w : 0;
  };
  const scores = [];
  for (let t = 0; t < 12; t++) {
    let s = 0;
    infos.forEach((c) => {
      const want = TONE_DIATONIC[toneMod(c.root - t)];
      if (want) s += c.q === want || c.q === 'any' ? 2 : 0;
    });
    scores.push(s + tonic(infos[infos.length - 1], t, 4) + tonic(infos[0], t, 2));
  }
  return scores;
}

// El tono (la mayor de su armadura) que dicen los acordes; null con menos de 4.
function toneChordKey(chords) {
  if (chords.filter(toneChordInfo).length < 4) return null;
  const scores = toneChordKeyScores(chords);
  let best = 0;
  scores.forEach((s, i) => { if (s > scores[best]) best = i; });
  return { major: best, scores };
}

// Las notas que suenan (0 = Do), con la armadura y las alteraciones del compás.
function toneNotePcs(abc, major) {
  const f = toneWrap(major * 7);
  const sig = (l) => (f > 0 && 'FCGDAEB'.slice(0, f).includes(l) ? 1 : f < 0 && 'BEADGCF'.slice(0, -f).includes(l) ? -1 : 0);
  const ACC = { '^^': 2, '^': 1, __: -2, _: -1, '=': 0 };
  const music = String(abc || '').split('\n')
    .filter((l) => !/^\s*[A-Za-z]:/.test(l) && !/^\s*%/.test(l)).join('\n')
    .replace(/"[^"]*"/g, ' ').replace(/![^!]*!/g, ' ').replace(/\[[A-Za-z]:[^\]]*\]/g, ' ');
  const out = [];
  let bar = {};
  const rx = /(\|)|(\^\^|\^|__|_|=)?([A-Ga-g])/g;
  let m;
  while ((m = rx.exec(music))) {
    if (m[1]) { bar = {}; continue; }
    const L = m[3].toUpperCase();
    if (m[2] !== undefined) bar[L] = ACC[m[2]];
    out.push(toneMod(LETTER_PC[L] + (L in bar ? bar[L] : sig(L))));
  }
  return out;
}

function toneFit(pcs, major) {
  return pcs.filter((p) => [0, 2, 4, 5, 7, 9, 11].includes(toneMod(p - major))).length;
}

// El tono con que se compara: el {key:} o, si no cuadra con los acordes, el de los acordes.
function toneSongRef(songKey, content) {
  const declared = toneParseKey(songKey);
  const guess = toneChordKey(toneSongChords(content));
  if (!declared) return guess ? { major: guess.major, minor: false } : null;
  if (guess && guess.major !== declared.major && guess.scores[declared.major] < guess.scores[guess.major] * 0.8) {
    return {
      major: guess.major, minor: declared.minor, declared: declared.major,
      keyMismatch: {
        declared: toneLabel(declared.pc, declared.minor),
        chords: toneLabel(declared.minor ? guess.major + 9 : guess.major, declared.minor),
      },
    };
  }
  return { major: declared.major, minor: declared.minor, declared: declared.major };
}

// ¿Está en el tono de los acordes? → {ok, action, written, expected, off, fix,
// reasons, noKey, keyMismatch, text} o null (sin tono con que comparar, K:none).
// action: 'none' | 'transpose' (moverla fix semitonos) | 'armadura' (solo el
// K: está mal) | 'mirar-tono' (el {key:} y los acordes no cuadran: no se adivina).
function abcToneCheck(abc, songKey, capo, content) {
  const ref = toneSongRef(songKey, content);
  if (!ref) return null;
  const kName = toneAbcKey(abc);
  const noKey = !kName;
  const k = noKey ? null : toneParseKey(kName);
  if (!noKey && !k) return null;
  const wk = k || { pc: 0, minor: false, major: 0 };
  const off = toneWrap(wk.major - ref.major);
  const c = Number(capo) > 0 ? Number(capo) : 0;
  const reasons = [];
  let action = 'none';
  if (off !== 0) {
    const pcs = toneNotePcs(abc, wk.major);
    if (pcs.length && toneFit(pcs, ref.major) >= toneFit(pcs, wk.major)) action = 'armadura';
    else if (ref.keyMismatch && wk.major === ref.declared) action = 'mirar-tono';
    else {
      action = 'transpose';
      if (c && off === toneWrap(c)) reasons.push('sonando');
      if (off === 2) reasons.push('sib');
      if (c && off === toneWrap(c + 2)) reasons.push('sonando+sib');
      if (off === -3) reasons.push('mib');
      if (c && off === toneWrap(c - 3)) reasons.push('sonando+mib');
    }
  }
  const written = toneLabel(wk.pc, wk.minor);
  const expected = toneLabel(wk.minor ? ref.major + 9 : ref.major, wk.minor);
  const WHY = {
    sonando: 'parece escrita en lo que suena con la cejilla ' + c,
    sib: 'parece escrita para trompeta o clarinete en Si♭',
    'sonando+sib': 'parece escrita en lo que suena con la cejilla ' + c + ' y para trompeta en Si♭',
    mib: 'parece escrita para saxo alto en Mi♭',
    'sonando+mib': 'parece escrita en lo que suena con la cejilla ' + c + ' y para saxo alto en Mi♭',
  };
  const semis = (n) => Math.abs(n) + (Math.abs(n) === 1 ? ' semitono' : ' semitonos');
  let text;
  if (off === 0) text = 'En ' + written + ', el tono de los acordes.';
  else if (action === 'armadura') text = 'La armadura dice ' + written + ', pero las notas ya casan con ' + expected + ' (el tono de los acordes): revisa solo el K:, no la muevas.';
  else if (action === 'mirar-tono') text = 'Está en ' + written + ', como dice el {key:}, pero los acordes parecen estar en ' + expected + '. Mira cuál de los dos es el bueno antes de moverla.';
  else {
    const why = reasons.length ? ' (' + reasons.map((r) => WHY[r]).join('; o ') + ')' : '';
    text = 'Está en ' + written + ' y debería estar en ' + expected + why + '. ' + (off < 0 ? 'Súbela' : 'Bájala') + ' ' + semis(off) + '.';
  }
  if (noKey) text += ' No lleva K: (se lee como Do).';
  if (ref.keyMismatch && action !== 'mirar-tono') {
    text += ' Ojo: el {key:} dice ' + ref.keyMismatch.declared + ' pero los acordes están en ' + ref.keyMismatch.chords + ': corrige el {key:}.';
  }
  return {
    ok: off === 0 && !ref.keyMismatch, action, written, expected, off,
    fix: action === 'transpose' ? -off : 0, reasons, noKey, keyMismatch: ref.keyMismatch, text,
  };
}

function abcBlockLines(label, abc) {
  return ['{start_of_abc: ' + label + '}', ...String(abc).split('\n'), '{end_of_abc}'];
}

// ¿Dónde empieza la letra? (la primera línea que no es cabecera ni blanco).
function firstLyricIndex(lines) {
  const skip = new Set();
  for (const b of parseAbcBlocks(lines.join('\n'))) {
    for (let i = b.start; i <= b.end; i++) skip.add(i);
  }
  for (let i = 0; i < lines.length; i++) {
    if (skip.has(i)) continue;
    const t = lines[i].trim();
    if (!t) continue;
    if (/^\{\s*(title|t|subtitle|st|artist|author|key|capo|tempo|time|tags|subcategoria|tambien_en|duracion|comentario|youtube|audio|spotify|drive|link|ritmo|album|tiempo_liturgico|fuente)\s*:/i.test(t)) continue;
    return i;
  }
  return lines.length;
}

// Coloca un bloque en el .cho. `place`: intro | line | outro | toda; `line`:
// índice de la línea delante de la que va (con `line`).
function placeAbcBlock(content, label, abc, place, line) {
  const lines = String(content || '').split('\n');
  const block = abcBlockLines(label, abc);
  let at;
  if (place === 'intro') at = firstLyricIndex(lines);
  else if (place === 'line') at = Math.max(0, Math.min(Number(line) || 0, lines.length));
  else {
    // Al final, antes de las líneas en blanco del final y separado con una.
    at = lines.length;
    while (at > 0 && !lines[at - 1].trim()) at--;
    if (at > 0) block.unshift('');
  }
  lines.splice(at, 0, ...block);
  return lines.join('\n');
}

// Quita el bloque (por sus líneas) y la línea en blanco que lo separaba si
// queda doble.
function removeAbcBlock(content, block) {
  const lines = String(content || '').split('\n');
  lines.splice(block.start, block.end - block.start + 1);
  const i = block.start;
  if (i > 0 && i < lines.length && !lines[i - 1].trim() && !lines[i].trim()) {
    lines.splice(i, 1);
  }
  return lines.join('\n');
}

// Las líneas de letra (para «justo antes de esta línea»).
function abcLyricLines(content) {
  const lines = String(content || '').split('\n');
  const inAbc = abcLineSet(content);
  const out = [];
  lines.forEach((ln, i) => {
    const t = ln.trim();
    if (!t || inAbc.has(i) || /^\{.*\}$/.test(t)) return;
    const text = t.replace(/\[[^\]]*\]/g, '').trim();
    if (text) out.push({ idx: i, text: text.length > 60 ? text.slice(0, 57) + '…' : text });
  });
  return out;
}

// La chuleta de la pestaña (también la usa el test para que no se rompa).
const ABC_EXAMPLES = [
  {
    title: 'Intro de violín (4 compases)',
    abc: 'X:1\nL:1/8\nK:G\nB2 AG A2 GE | D4 G4 | B2 AG A2 Bc | d8 |]',
  },
  {
    title: 'Riff de trompeta con silencio',
    abc: 'X:1\nL:1/8\nK:D\nz2 FA d2 cB | A4 z4 | z2 FA d2 fe | d8 |]',
  },
  {
    title: 'Melodía con negras y blancas',
    abc: 'X:1\nL:1/4\nK:C\nE E F G | G F E D | C C D E | E3/2 D/ D2 |]',
  },
];

// ── Teclado de piano → ABC ──────────────────────────────────────────────
// Para escribir sin saber ABC: se elige la duración y se tocan las teclas.
// Cada tecla escribe su nota al final del ABC, ya con la armadura en cuenta
// (en Sol, el Fa♯ se escribe «F»; el Fa natural, «=F») y con las
// alteraciones que arrastra el compás.

// Alteración de cada nota por la armadura: { F: 1, C: 1 } en Re.
const SHARP_ORDER = 'FCGDAEB';
const FLAT_ORDER = 'BEADGCF';
const KEY_FIFTHS = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
  Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
  Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
};

function abcHeaderValue(src, letter) {
  const m = String(src || '').match(new RegExp('^' + letter + ':\\s*(.*)$', 'm'));
  return m ? m[1].trim() : '';
}

// La tonalidad del K: («Dm», «G»…) o '' si no se entiende. «Dmix», «Dmaj»
// no son menores.
function abcKeyName(src) {
  const k = abcHeaderValue(src, 'K');
  const m = k.match(/^([A-G])([#b]?)\s*(m(?:in(?:or)?)?(?![a-z]))?/i);
  if (!m) return '';
  return m[1].toUpperCase() + m[2] + (m[3] ? 'm' : '');
}

// Quintas de la tonalidad del K: (0 si no se entiende).
function abcKeyFifths(src) {
  return KEY_FIFTHS[abcKeyName(src)] || 0;
}

// En menor, la sensible (un semitono bajo la tónica) va con sostenido
// aunque la armadura sea de bemoles: Do♯ en Re menor, no Re♭. (-1 si no.)
function abcLeadingPc(src) {
  const k = abcKeyName(src);
  if (!k.endsWith('m')) return -1;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[k[0]];
  const tonic = (base + (k[1] === '#' ? 1 : k[1] === 'b' ? -1 : 0) + 12) % 12;
  return (tonic + 11) % 12;
}

function abcKeySig(src) {
  const f = abcKeyFifths(src);
  const sig = {};
  if (f > 0) for (let i = 0; i < f; i++) sig[SHARP_ORDER[i]] = 1;
  if (f < 0) for (let i = 0; i < -f; i++) sig[FLAT_ORDER[i]] = -1;
  return sig;
}

// La música (sin cabecera) del ABC.
function abcMusic(src) {
  return String(src || '').split('\n').filter((l) => !/^[A-Za-z]:/.test(l.trim())).join('\n');
}

// Las alteraciones escritas en el compás en curso (desde la última barra):
// { 'F': 1, "c'": -1 } (por nota y octava, como manda ABC).
function abcBarAccidentals(src) {
  const music = abcMusic(src).replace(/"[^"]*"/g, '').replace(/![^!]*!/g, '');
  const bar = music.slice(music.lastIndexOf('|') + 1);
  const acc = {};
  const rx = /(\^\^|\^|__|_|=)?([A-Ga-g])([,']*)/g;
  let m;
  while ((m = rx.exec(bar))) {
    if (!m[1]) continue;
    const v = { '^^': 2, '^': 1, '__': -2, _: -1, '=': 0 }[m[1]];
    acc[m[2] + m[3]] = v;
  }
  return acc;
}

// La nota MIDI `midi` en ABC (sin duración). C4 (60) es «C»; C5, «c».
function abcNoteFor(midi, src) {
  const fifths = abcKeyFifths(src);
  const sig = abcKeySig(src);
  const bar = abcBarAccidentals(src);
  const pc = ((midi % 12) + 12) % 12;
  const WHITE = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };
  const SHARP = { 1: 'C', 3: 'D', 6: 'F', 8: 'G', 10: 'A' };
  const FLAT = { 1: 'D', 3: 'E', 6: 'G', 8: 'A', 10: 'B' };
  let letter;
  let alt;
  if (WHITE[pc]) {
    letter = WHITE[pc];
    alt = 0;
    // En Fa♯ mayor y parecidas, «Mi♯»/«Si♯»… no: se escribe la blanca.
  } else if (fifths < 0 && pc !== abcLeadingPc(src)) {
    letter = FLAT[pc];
    alt = -1;
  } else {
    letter = SHARP[pc];
    alt = 1;
  }
  // Octava de la LETRA (Si♯ = Do de arriba no se da: solo ♯ y ♭ simples).
  const letterPc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter];
  const octave = Math.round((midi - alt - letterPc) / 12) - 1; // C4 → 4
  let name;
  if (octave >= 5) name = letter.toLowerCase() + "'".repeat(octave - 5);
  else name = letter + ','.repeat(Math.max(0, 4 - octave));
  const current = name in bar ? bar[name] : sig[letter] || 0;
  if (current === alt) return name;
  return ({ 1: '^', '-1': '_', 0: '=' })[alt] + name;
}

// La unidad L: como fracción (1/8 si no hay).
function abcUnit(src) {
  const m = abcHeaderValue(src, 'L').match(/^(\d+)\s*\/\s*(\d+)/);
  return m ? Number(m[1]) / Number(m[2]) : 1 / 8;
}

// Duración (en redondas: 1/4 = negra) → lo que va detrás de la nota.
function abcDurToken(dur, src) {
  const r = dur / abcUnit(src);
  if (Math.abs(r - 1) < 1e-9) return '';
  if (Math.abs(r - Math.round(r)) < 1e-9) return String(Math.round(r));
  for (const d of [2, 4, 8, 16]) {
    const n = r * d;
    if (Math.abs(n - Math.round(n)) < 1e-9) {
      const k = Math.round(n);
      if (k === 1) return '/'.repeat(Math.log2(d));
      return k + '/' + d;
    }
  }
  return '';
}

// Añade una nota (o un silencio con midi = null) al final de la música.
// Las de menos de una negra se juntan (corcheas unidas por su barra) hasta
// completar el pulso; las demás van separadas.
function abcAppendNote(src, midi, dur) {
  const base = String(src || '').replace(/\s+$/, '');
  const token = (midi == null ? 'z' : abcNoteFor(midi, base)) + abcDurToken(dur, base);
  const lastLine = base.split('\n').pop();
  const header = /^[A-Za-z]:/.test(lastLine.trim());
  // ¿Lo de antes era una nota corta sin completar el pulso? Entonces junto.
  const group = header ? '' : (lastLine.match(/[^\s|]*$/) || [''])[0];
  const groupLen = abcGroupLength(group, base);
  const glue = !header && group && dur < 1 / 4 && groupLen > 0 && groupLen < 1 / 4 - 1e-9;
  const sep = header ? '\n' : glue ? '' : ' ';
  const out = base + sep + token;
  // Compás completo: la barra va sola (como en MCM Cantoral, `abcCompose.ts`).
  // Sin barras, abcjs no puede repartir la partitura en renglones.
  const meter = abcMeter(out);
  return meter && abcBarSoFar(out) >= meter - 1e-9 ? out + ' |' : out;
}

// Lo que dura un compás en redondas (M:3/4 → 0,75); 0 si no hay M:.
function abcMeter(src) {
  const m = abcHeaderValue(src, 'M');
  if (m === 'C' || m === 'C|') return 1;
  const f = m.match(/^(\d+)\s*\/\s*(\d+)/);
  return f ? Number(f[1]) / Number(f[2]) : 0;
}

// Lo que llevamos del compás en curso (desde la última barra), en redondas.
function abcBarSoFar(src) {
  const music = abcMusic(src).replace(/"[^"]*"/g, '').replace(/![^!]*!/g, '');
  return abcGroupLength(music.slice(music.lastIndexOf('|') + 1), src);
}

// Lo que dura un grupo de notas pegadas («B/A/G»), en redondas.
function abcGroupLength(group, src) {
  if (!group) return 0;
  const unit = abcUnit(src);
  let total = 0;
  const rx = /(?:\^\^|\^|__|_|=)?([A-Ga-gz])[,']*(\d*)(\/*)(\d*)/g;
  let m;
  while ((m = rx.exec(group))) {
    let len = m[2] ? Number(m[2]) : 1;
    if (m[3]) len = len / (m[4] ? Number(m[4]) : Math.pow(2, m[3].length));
    total += len * unit;
  }
  return total;
}

function abcAppendBar(src) {
  const base = String(src || '').replace(/\s+$/, '');
  if (/\|\]?$/.test(base)) return base;
  return base + ' |';
}

// Quita lo último (una nota, un silencio o una barra).
function abcUndoLast(src) {
  let base = String(src || '').replace(/\s+$/, '');
  // Una barra que cierra un compás completo la puso el teclado: ⌫ quita la
  // nota con ella (una puesta a mano a medio compás se quita sola).
  if (/[^|\]\s]\s*\|$/.test(base)) {
    const before = base.replace(/\s*\|$/, '');
    const meter = abcMeter(base);
    if (meter && abcBarSoFar(before) >= meter - 1e-9) base = before;
  }
  const lastLine = base.split('\n').pop();
  if (/^[A-Za-z]:/.test(lastLine.trim())) return base + '\n';
  const out = base.replace(/(\|\]?|(?:\^\^|\^|__|_|=)?[A-Ga-gz][,']*\d*\/*\d*)$/, '').replace(/[ \t]+$/, '');
  return /^[A-Za-z]:/.test(out.split('\n').pop().trim()) ? out + '\n' : out;
}

// Las teclas: dos octavas desde `firstMidi` (un Do). Las negras van encima,
// en su sitio entre las blancas (`left` en anchos de blanca).
const ES_NAMES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
function pianoKeys(firstMidi, octaves) {
  const keys = [];
  let white = 0;
  for (let m = firstMidi; m < firstMidi + 12 * (octaves || 2); m++) {
    const pc = m % 12;
    const black = [1, 3, 6, 8, 10].includes(pc);
    if (black) keys.push({ midi: m, black: true, left: white - 0.32, name: ES_NAMES[pc] });
    else keys.push({ midi: m, black: false, left: white++, name: ES_NAMES[pc] + (pc === 0 ? Math.floor(m / 12) - 1 : '') });
  }
  return { keys, whites: white };
}

const ABC_DURATIONS = [
  { v: 1 / 16, label: '𝅘𝅥𝅯', title: 'Semicorchea' },
  { v: 1 / 8, label: '♪', title: 'Corchea' },
  { v: 1 / 4, label: '♩', title: 'Negra' },
  { v: 3 / 8, label: '♩.', title: 'Negra con puntillo' },
  { v: 1 / 2, label: '𝅗𝅥', title: 'Blanca' },
  { v: 1, label: '𝅝', title: 'Redonda' },
];

// Las figuras, dibujadas: 𝅝 𝅗𝅥 𝅘𝅥𝅯 (U+1D100…) salen como «?» en iOS y en
// muchos Android, que es donde se abre el admin desde el móvil.
function abcNoteSvg(v) {
  const plain = { 1: 1, 0.5: 2, 0.25: 4, 0.125: 8, 0.0625: 16 };
  let fig = plain[v];
  let dotted = false;
  if (!fig && plain[v / 1.5]) { fig = plain[v / 1.5]; dotted = true; }
  fig = fig || 4;
  const w = dotted ? 28 : 22;
  const hollow = fig <= 2;
  const head = '<ellipse cx="9" cy="25" rx="' + (fig === 1 ? 7.2 : 6.2) + '" ry="4.4"'
    + (fig === 1 ? '' : ' transform="rotate(-22 9 25)"')
    + (hollow ? ' fill="none" stroke="currentColor" stroke-width="2.2"' : ' fill="currentColor"') + '/>';
  const stem = fig === 1 ? '' : '<line x1="14.6" y1="23.6" x2="14.6" y2="3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
  const flags = fig === 8 ? 1 : fig === 16 ? 2 : 0;
  let fl = '';
  for (let i = 0; i < flags; i++) {
    fl += '<path d="M14.6 ' + (3 + i * 6) + ' c1 4 7 5 5.6 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>';
  }
  const dot = dotted ? '<circle cx="22" cy="26" r="2" fill="currentColor"/>' : '';
  return '<svg width="' + Math.round(22 * w / 32) + '" height="22" viewBox="0 0 ' + w + ' 32" aria-hidden="true">'
    + head + stem + fl + dot + '</svg>';
}

// El nombre de una parte de MusicXML → el instrumento del bloque: «Trumpet in
// B♭» → «Trompeta»; si no se reconoce, el nombre tal cual.
const PART_WORDS = [
  [/trump|tromp/i, 'Trompeta'], [/flaut|flute/i, 'Flauta'], [/sax/i, 'Saxo'],
  [/clarin/i, 'Clarinete'], [/trombo/i, 'Trombón'], [/viol[ií]n|violin/i, 'Violín'],
  [/viola/i, 'Viola'], [/cello|chelo/i, 'Chelo'], [/piano|teclado|keyboard/i, 'Piano'],
  [/guit/i, 'Guitarra'], [/bajo|bass/i, 'Bajo'], [/voz|voice|vocal|soprano|alto|tenor/i, 'Voz'],
];
function abcInstFromPart(name) {
  const n = String(name || '').trim();
  const hit = PART_WORDS.find(([rx]) => rx.test(n));
  return hit ? hit[1] : (n || 'Partitura');
}

// Lo que suena al darle a ▶: las notas que da abcjs (`tune.setUpAudio()`:
// altura MIDI, inicio y duración en redondas) pasadas a segundos. Un
// triángulo con envolvente, como en MCM Cantoral (`utils/abcParts.ts`):
// para aprender el riff, no para que suene bonito.
function abcPlayNotes(audio, opts) {
  const o = opts || {};
  const whole = (240 / ((audio && audio.tempo) || 90)) * (o.slow ? 1.6 : 1);
  const out = [];
  ((audio && audio.tracks) || []).forEach((tr) => tr.forEach((ev) => {
    if (ev.cmd !== 'note' || ev.pitch == null) return;
    out.push({
      freq: 440 * Math.pow(2, (ev.pitch + (o.tr || 0) - 69) / 12),
      on: ev.start * whole,
      dur: Math.max(0.06, ev.duration * whole * 0.92),
      vol: Math.min(1, (ev.volume || 80) / 127) * 0.35,
    });
  }));
  return out;
}

const ABCJS_URL = 'https://cdn.jsdelivr.net/npm/abcjs@6.7.3/dist/abcjs-basic-min.js';

function partiturasMixin() {
  return {
    abcInstruments: ABC_INSTRUMENTS,
    abcPlaces: ABC_PLACES,
    abcExamples: ABC_EXAMPLES,
    // El formulario: null = cerrado; si no, lo que se está escribiendo.
    abcForm: null,
    abcjsState: 'idle', // idle | loading | ready | error
    // Teclado de piano: duración elegida (en redondas) y octava (0 = Do4).
    abcDurations: ABC_DURATIONS,
    abcKb: { dur: 1 / 4, oct: 0 },
    abcNoteSvg,
    // ▶ Escuchar: qué está sonando ('form' o 'b<i>') y si va despacio.
    abcPlaying: null,
    abcSlow: false,
    // 📥 MusicXML: el fichero subido (para volver a pedir otra parte u otros
    // compases sin subirlo otra vez) y lo que devolvió el servidor.
    abcImport: null, // { file, title, parts, part, first, last, busy, error }
    // 🎼 Revisión de tono de todo el cantoral (inicio): {songs, bad}.
    abcTonos: null,
    abcTonosOpen: false,

    async loadAbcTonos() {
      try {
        const r = await fetch('/api/abc/tonos');
        if (r.ok) this.abcTonos = await r.json();
      } catch (e) { /* sin servidor: se queda en «…» */ }
    },
    abcBlocks() {
      return parseAbcBlocks(this.editor.content);
    },
    abcLyricLines() {
      return abcLyricLines(this.editor.content);
    },
    abcNew(place) {
      this.abcForm = {
        edit: null,
        inst: 'Violín',
        place: place || 'intro',
        name: '',
        line: (this.abcLyricLines()[0] || { idx: 0 }).idx,
        src: 'X:1\nM:4/4\nL:1/8\nK:' + abcKeyFromSong(this.editor.meta.key) + '\n',
        // En qué tono está lo del cuadro ('acordes' | 'sonando') y cuánto
        // transporta el instrumento de lo importado (ver abcStoreShift).
        written: 'acordes',
        transpose: 0,
        error: '',
      };
      this.ensureAbcjs();
    },
    abcEdit(i) {
      const b = this.abcBlocks()[i];
      if (!b) return;
      const known = ABC_PLACES.find((p) => p.label.toLowerCase() === b.place.toLowerCase());
      this.abcForm = {
        edit: i,
        inst: b.inst || 'Violín',
        // Al editar se queda donde está salvo que se elija otro sitio.
        place: 'keep',
        name: known ? '' : b.place,
        keepLabel: b.place,
        line: (this.abcLyricLines()[0] || { idx: 0 }).idx,
        src: b.abc,
        written: 'acordes',
        transpose: 0,
        error: '',
      };
      this.ensureAbcjs();
    },
    // Compases por renglón según el hueco: 2 en un móvil, 3 en tablet, 4 en grande.
    abcWrap(el) {
      const w = (el && el.clientWidth) || 600;
      return { minSpacing: 1.8, maxSpacing: 2.7, preferredMeasuresPerLine: w < 480 ? 2 : w < 800 ? 3 : 4 };
    },
    abcCancel() {
      this.abcStop();
      this.abcForm = null;
      this.abcImport = null;
    },
    // ── 📥 Importar de un programa de partituras (MusicXML) ──
    // Desde la lista: abre el formulario y el selector de fichero de una vez.
    abcImportStart() {
      if (!this.abcForm) this.abcNew('intro');
      this.$nextTick(() => {
        const input = document.getElementById('abc-musicxml-file');
        if (input) input.click();
      });
    },
    async abcImportFile(ev) {
      const file = ev && ev.target && ev.target.files && ev.target.files[0];
      if (ev && ev.target) ev.target.value = '';
      if (!file) return;
      this.abcImport = { file, title: '', parts: [], part: '', first: 1, last: 1, busy: false, error: '' };
      await this.abcImportFetch(true);
    },
    async abcImportFetch(fresh) {
      const im = this.abcImport;
      if (!im || !this.abcForm) return;
      im.busy = true;
      im.error = '';
      const fd = new FormData();
      fd.append('file', im.file);
      if (!fresh) {
        fd.append('part', im.part);
        fd.append('first', String(im.first));
        fd.append('last', String(im.last));
      }
      try {
        const r = await fetch('/api/abc/musicxml', { method: 'POST', body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
        Object.assign(im, { title: j.title, parts: j.parts, part: j.part, first: j.first, last: j.last });
        this.abcForm.src = j.abc;
        this.abcForm.error = '';
        // El instrumento, de la parte (solo en una partitura nueva).
        const p = j.parts.find((x) => x.id === j.part);
        if (fresh && p && this.abcForm.edit === null) this.abcForm.inst = abcInstFromPart(p.name);
        // En qué tono viene: por la armadura (lo puede cambiar quien sube).
        this.abcForm.transpose = (p && p.transpose) || 0;
        this.abcForm.written = abcGuessWritten(j.abc, this.editor.meta.key, this.abcCapo(), this.abcForm.transpose);
      } catch (e) {
        im.error = String(e && e.message || e);
      } finally {
        im.busy = false;
      }
    },
    abcImportPart() {
      const im = this.abcImport;
      const p = im && im.parts.find((x) => x.id === im.part);
      if (!p) return;
      im.first = 1;
      im.last = p.measures;
      if (this.abcForm.edit === null) this.abcForm.inst = abcInstFromPart(p.name);
      this.abcImportFetch(false);
    },
    abcPlaceLabel(f) {
      if (f.name && f.name.trim()) return f.name.trim();
      if (f.place === 'keep') return f.keepLabel || '';
      const p = ABC_PLACES.find((x) => x.v === f.place);
      return p ? p.label : '';
    },
    // La cejilla de la canción (0 si no tiene).
    abcCapo() {
      const c = parseInt(String(this.editor.meta.capo || '0'), 10);
      return c > 0 ? c : 0;
    },
    // «Do (el de los acordes)» / «Re (lo que suena con cejilla 2)».
    abcWrittenLabel(which) {
      const capo = this.abcCapo();
      const key = abcKeyLabel(this.editor.meta.key, which === 'sonando' ? capo : 0);
      if (which === 'sonando') return (key ? 'En ' + key + ', ' : 'En ') + 'lo que suena con cejilla ' + capo;
      return (key ? 'En ' + key + ', ' : 'En ') + 'el tono de los acordes';
    },
    // Lo que se va a hacer al ponerla, para decirlo debajo.
    abcShiftNote(f) {
      if (!f) return '';
      const n = abcStoreShift(f.written, this.abcCapo(), f.transpose);
      if (!n) return '';
      const key = abcKeyLabel(this.editor.meta.key, 0);
      const why = f.transpose ? ' (nota real' + (f.written === 'sonando' ? ' y tono de los acordes' : '') + ')' : '';
      return 'Se guardará ' + (n > 0 ? 'subida ' + n : 'bajada ' + -n) + (Math.abs(n) === 1 ? ' semitono' : ' semitonos')
        + (key ? ', en ' + key : '') + why + '. La app la pone en lo que suena.';
    },
    async abcSave() {
      const f = this.abcForm;
      if (!f) return;
      let src = normalizeAbc(f.src, this.editor.meta.key);
      const shift = abcStoreShift(f.written, this.abcCapo(), f.transpose);
      if (!/^[^X]*?[A-Ga-gz]/m.test(src.split('\n').filter((l) => !/^[A-Za-z]:/.test(l)).join('\n'))) {
        f.error = 'Falta la música: escribe al menos una nota (mira los ejemplos de abajo).';
        return;
      }
      if (shift) {
        // Se transporta con abcjs (notas, armadura y cifrados).
        await this.ensureAbcjs();
        try {
          src = window.ABCJS.strTranspose(src, window.ABCJS.renderAbc('*', src), shift);
        } catch (e) {
          f.error = 'No se pudo pasar al tono de los acordes (¿sin internet?). Prueba otra vez.';
          return;
        }
        if (this.abcForm !== f) return;
      }
      const inst = (f.inst || '').trim() || 'Partitura';
      const where = this.abcPlaceLabel(f);
      const label = where ? inst + ABC_SEP + where : inst;
      const before = this.editor.content;
      let next = before;
      if (f.edit !== null) {
        const b = this.abcBlocks()[f.edit];
        if (!b) return;
        if (f.place === 'keep') {
          const lines = next.split('\n');
          lines.splice(b.start, b.end - b.start + 1, ...abcBlockLines(label, src));
          next = lines.join('\n');
        } else {
          next = removeAbcBlock(next, b);
          next = placeAbcBlock(next, label, src, f.place, this.abcLineAfterRemoval(b, f.line));
        }
      } else {
        next = placeAbcBlock(next, label, src, f.place, f.line);
      }
      this.abcStop();
      if (next === before) { this.abcForm = null; return; }
      this.recordUndo(before);
      this.applyEditorContent(next);
      this.abcForm = null;
      this.announce('🎼 Partitura guardada en el texto · pulsa 💾 para guardar la canción');
    },
    // Al mover un bloque, la línea elegida se desplaza si estaba por debajo.
    abcLineAfterRemoval(b, line) {
      const n = b.end - b.start + 1;
      return line > b.end ? line - n : line;
    },
    abcDelete(i) {
      const b = this.abcBlocks()[i];
      if (!b) return;
      if (!confirm('¿Borrar la partitura «' + (b.label || 'sin nombre') + '»?')) return;
      const before = this.editor.content;
      this.recordUndo(before);
      this.applyEditorContent(removeAbcBlock(before, b));
    },
    // ── 🎼 Revisión de tono y −½ tono / +½ tono ──
    // ¿Está en el tono de los acordes? (abcToneCheck, arriba).
    abcTone(b) {
      return abcToneCheck(b && b.abc, this.editor.meta.key, this.abcCapo(), this.editor.content);
    },
    // La partitura `n` semitonos más arriba con abcjs (notas, armadura y
    // cifrado); null si no se pudo (sin abcjs).
    async abcTransposed(src, n) {
      await this.ensureAbcjs();
      if (!window.ABCJS || !window.ABCJS.strTranspose) return null;
      let text = String(src || '');
      const addX = !/^\s*X:/m.test(text);
      if (addX) text = 'X:1\n' + text;
      if (!/^\s*K:/m.test(text)) {
        // Sin K: se lee en Do: se dice, para que abcjs tenga de dónde partir.
        const lines = text.split('\n');
        let h = 0;
        while (h < lines.length && /^[A-Za-z]:/.test(lines[h].trim())) h++;
        lines.splice(h, 0, 'K:C');
        text = lines.join('\n');
      }
      try {
        let out = window.ABCJS.strTranspose(text, window.ABCJS.renderAbc('*', text), n);
        if (addX) out = out.replace(/^X:1\n/, '');
        return out;
      } catch (e) {
        return null;
      }
    },
    // −½ tono / +½ tono en una de la lista (o «Arreglar»): cambia el texto de la canción
    // para siempre (al pulsar 💾), con su deshacer.
    async abcShift(i, n) {
      const b = this.abcBlocks()[i];
      if (!b || !n) return;
      const out = await this.abcTransposed(b.abc, n);
      if (out === null) {
        this.announce('🎼 No se pudo cargar abcjs (¿sin internet?): no se ha movido');
        return;
      }
      const cur = this.abcBlocks()[i];
      if (!cur || cur.abc !== b.abc) return; // se ha tocado mientras tanto
      const before = this.editor.content;
      const lines = before.split('\n');
      lines.splice(cur.start + 1, cur.end - cur.start - 1, ...out.split('\n'));
      this.abcStop();
      this.recordUndo(before);
      this.applyEditorContent(lines.join('\n'));
      const k = abcToneCheck(out, this.editor.meta.key, 0, '');
      this.announce('🎼 «' + (b.label || 'Partitura') + '» ' + (n > 0 ? 'subida ' : 'bajada ') + Math.abs(n)
        + (Math.abs(n) === 1 ? ' semitono' : ' semitonos') + (k ? ', ahora en ' + k.written : '')
        + ' · pulsa 💾 para guardar la canción');
    },
    // La del formulario, si se va a guardar tal cual (si al poner se pasa al
    // tono de los acordes, «¿En qué tono está escrita?», aún no toca mirarla).
    abcFormTone() {
      const f = this.abcForm;
      if (!f || abcStoreShift(f.written, this.abcCapo(), f.transpose)) return null;
      const music = String(f.src || '').split('\n').filter((l) => !/^[A-Za-z]:/.test(l.trim())).join('');
      if (!/[A-Ga-g]/.test(music)) return null;
      return abcToneCheck(f.src, this.editor.meta.key, this.abcCapo(), this.editor.content);
    },
    // −½ tono / +½ tono en el formulario: el texto del cuadro.
    async abcFormShift(n) {
      const f = this.abcForm;
      if (!f || !n) return;
      const out = await this.abcTransposed(f.src, n);
      if (out === null) { f.error = 'No se pudo cargar abcjs (¿sin internet?): no se ha movido.'; return; }
      if (this.abcForm === f) f.src = out;
    },
    abcUseExample(ex) {
      if (!this.abcForm) this.abcNew();
      this.abcForm.src = ex.abc;
    },

    // ── Teclado de piano ──
    abcPiano() {
      return pianoKeys(60 + 12 * this.abcKb.oct, 2);
    },
    abcKey(midi) {
      if (!this.abcForm) return;
      this.abcForm.src = abcAppendNote(this.abcForm.src, midi, this.abcKb.dur);
      this.abcForm.error = '';
      this.abcBeep(midi);
    },
    abcRest() {
      if (this.abcForm) this.abcForm.src = abcAppendNote(this.abcForm.src, null, this.abcKb.dur);
    },
    abcBar() {
      if (this.abcForm) this.abcForm.src = abcAppendBar(this.abcForm.src);
    },
    abcUndoKey() {
      if (this.abcForm) this.abcForm.src = abcUndoLast(this.abcForm.src);
    },
    abcOctave(d) {
      this.abcKb.oct = Math.max(-2, Math.min(1, this.abcKb.oct + d));
    },
    abcAudioCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      // Con el móvil en silencio también (Safari 17+): es música, no un aviso.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* */ }
      this._abcAudio = this._abcAudio || new AC();
      if (this._abcAudio.resume) this._abcAudio.resume();
      return this._abcAudio;
    },
    // ▶ Escuchar la partitura (la del formulario o una de la lista).
    abcPlay(key, src) {
      if (this.abcPlaying === key) { this.abcStop(); return; }
      this.abcStop();
      this.ensureAbcjs().then(() => {
        if (!window.ABCJS) {
          this.announce('🎼 No se pudo cargar abcjs (¿sin internet?): no puede sonar');
          return;
        }
        const text = normalizeAbc(src, this.editor.meta.key);
        let audio = null;
        try {
          const tune = window.ABCJS.renderAbc('*', text)[0];
          audio = tune && tune.setUpAudio && tune.setUpAudio(/^Q:/m.test(text) ? {} : { qpm: 90 });
        } catch (e) { audio = null; }
        const notes = abcPlayNotes(audio, { slow: this.abcSlow });
        const ctx = notes.length && this.abcAudioCtx();
        if (!ctx) return;
        const t0 = ctx.currentTime + 0.08;
        let end = 0;
        this._abcNodes = notes.map((n) => {
          const on = t0 + n.on;
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.value = n.freq;
          g.gain.setValueAtTime(0, on);
          g.gain.linearRampToValueAtTime(n.vol, on + 0.015);
          g.gain.setValueAtTime(n.vol, on + n.dur * 0.7);
          g.gain.linearRampToValueAtTime(0, on + n.dur);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(on);
          o.stop(on + n.dur + 0.02);
          end = Math.max(end, on + n.dur);
          return o;
        });
        this.abcPlaying = key;
        this._abcTimer = setTimeout(() => this.abcStop(), (end - ctx.currentTime) * 1000 + 150);
      });
    },
    abcStop() {
      (this._abcNodes || []).forEach((n) => { try { n.stop(); } catch (e) { /* ya parado */ } });
      this._abcNodes = [];
      if (this._abcTimer) { clearTimeout(this._abcTimer); this._abcTimer = null; }
      this.abcPlaying = null;
    },
    abcToggleSlow() {
      this.abcSlow = !this.abcSlow;
      const playing = this.abcPlaying;
      if (!playing) return;
      // Vuelve a empezar al nuevo tempo.
      const src = playing === 'form'
        ? (this.abcForm && this.abcForm.src)
        : (this.abcBlocks()[Number(playing.slice(1))] || {}).abc;
      this.abcStop();
      if (src) this.abcPlay(playing, src);
    },
    // Un pitido corto con la nota (WebAudio; sin nada que descargar).
    abcBeep(midi) {
      try {
        const ctx = this.abcAudioCtx();
        if (!ctx) return;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
        const t = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.5);
      } catch (e) { /* sin sonido no pasa nada */ }
    },

    // abcjs se carga la primera vez que hace falta (como Alpine, del CDN).
    ensureAbcjs() {
      if (window.ABCJS) { this.abcjsState = 'ready'; return Promise.resolve(); }
      if (this._abcjsPromise) return this._abcjsPromise;
      this.abcjsState = 'loading';
      this._abcjsPromise = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = ABCJS_URL;
        s.onload = () => { this.abcjsState = 'ready'; resolve(); };
        s.onerror = () => { this.abcjsState = 'error'; this._abcjsPromise = null; resolve(); };
        document.head.appendChild(s);
      });
      return this._abcjsPromise;
    },
    // <div x-effect="abcPaint($el, src)">: pinta el pentagrama (o el error).
    abcPaint(el, src) {
      const text = normalizeAbc(src, this.editor.meta.key);
      const go = () => {
        if (!window.ABCJS) {
          el.textContent = this.abcjsState === 'error'
            ? 'No se pudo cargar el pintor de partituras (¿sin internet?). El texto se guarda igual.'
            : 'Cargando…';
          return;
        }
        try {
          const out = window.ABCJS.renderAbc(el, text || 'X:1\nK:C\n', {
            responsive: 'resize',
            staffwidth: Math.max(240, (el.clientWidth || 600) - 12),
            wrap: this.abcWrap(el),
            add_classes: true,
            paddingtop: 0,
            paddingbottom: 0,
          });
          const warn = out && out[0] && out[0].warnings;
          el.dataset.warn = warn && warn.length ? String(warn[0]).replace(/<[^>]+>/g, '') : '';
        } catch (e) {
          el.textContent = 'No se entiende el ABC: ' + String(e && e.message || e);
        }
      };
      if (window.ABCJS) go();
      else { go(); this.ensureAbcjs().then(go); }
    },
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    parseAbcBlocks,
    abcToPlaceholders,
    normalizeAbc,
    abcKeyFromSong,
    placeAbcBlock,
    removeAbcBlock,
    abcLyricLines,
    abcLineSet,
    ABC_EXAMPLES,
    abcKeySig,
    abcBarAccidentals,
    abcNoteFor,
    abcDurToken,
    abcAppendNote,
    abcAppendBar,
    abcUndoLast,
    pianoKeys,
    abcNoteSvg,
    abcPlayNotes,
    abcInstFromPart,
    abcKeyPc,
    abcKeyLabel,
    abcGuessWritten,
    abcStoreShift,
    abcToneCheck,
    toneParseKey,
    toneSongChords,
    toneChordKey,
    toneNotePcs,
  };
}
