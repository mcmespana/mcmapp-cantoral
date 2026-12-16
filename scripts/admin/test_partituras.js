// Tests de las funciones puras de la pestaña 🎼 Partitura (static/partituras.js).
// Sin dependencias: `node scripts/admin/test_partituras.js`.
const assert = require('assert');
const p = require('./static/partituras.js');

const CHO = [
  '{title: Hoy es Navidad}',
  '{key: G}',
  '',
  '[G]Hoy es Navi[D]dad',
  '[C]canta el [G]coro',
  '',
  '{soc}',
  '[G]Gloria',
  '{eoc}',
].join('\n');

const TONE_BODY_C = [
  '[C]Navidad, Navidad, ya es [F]Navidad',
  '[F]Que las luces i[C]luminen [G]toda la ciuda[G7]d',
  '[C]Navidad, Navidad, ya es Navidad',
  '[F]Bailaremos [C]esta noche [G]que ya es Navi[C]dad',
].join('\n');
// Una escala entera: con la armadura del K:, casa solo con su tono.
const toneScore = (k, music = 'C D E F | G A B c |]') => 'X:1\nM:4/4\nL:1/8\nK:' + k + '\n' + music;

const tests = {
  'intro: va antes de la letra y se lee de vuelta'() {
    const out = p.placeAbcBlock(CHO, 'Violín · Intro', 'X:1\nL:1/8\nK:G\nd2 dB |]', 'intro');
    const lines = out.split('\n');
    assert.strictEqual(lines[3], '{start_of_abc: Violín · Intro}');
    assert.strictEqual(lines[9], '[G]Hoy es Navi[D]dad');
    const [b] = p.parseAbcBlocks(out);
    assert.deepStrictEqual(
      [b.inst, b.place, b.abc],
      ['Violín', 'Intro', 'X:1\nL:1/8\nK:G\nd2 dB |]'],
    );
    // Y quitarlo deja la canción como estaba.
    assert.strictEqual(p.removeAbcBlock(out, b), CHO);
  },
  'en una línea y al final, separado por un blanco'() {
    let out = p.placeAbcBlock(CHO, 'Flauta · Puente', 'X:1\nK:G\nabc|]', 'line', 7);
    assert.strictEqual(out.split('\n')[7], '{start_of_abc: Flauta · Puente}');
    out = p.placeAbcBlock(out, 'Piano · Final', 'X:1\nK:G\nG8|]', 'outro');
    const lines = out.split('\n');
    assert.strictEqual(lines[lines.length - 1], '{end_of_abc}');
    assert.strictEqual(lines[lines.length - 6], '');
    assert.strictEqual(p.parseAbcBlocks(out).length, 2);
  },
  'normalizeAbc: pone X:, L: y K: (la de la canción) y K: la última'() {
    assert.strictEqual(p.normalizeAbc('d2 dB c2 cA', 'Sol'), 'X:1\nL:1/8\nK:G\nd2 dB c2 cA');
    assert.strictEqual(
      p.normalizeAbc('K:D\nT:Riff\nfed|]', 'G'),
      'X:1\nT:Riff\nL:1/8\nK:D\nfed|]',
    );
    assert.strictEqual(p.normalizeAbc('  \n', 'G'), '');
    assert.strictEqual(p.abcKeyFromSong('F#m'), 'F#m');
    assert.strictEqual(p.abcKeyFromSong('Lam'), 'Am');
    assert.strictEqual(p.abcKeyFromSong('Sib'), 'Bb');
    assert.strictEqual(p.abcKeyFromSong(''), 'C');
  },
  'la vista previa sin ABC enseña una línea en su sitio'() {
    const out = p.placeAbcBlock(CHO, 'Violín · Intro', 'X:1\nK:G\nd|]', 'intro');
    const pv = p.abcToPlaceholders(out);
    assert.ok(pv.includes('{comment: 🎼 Violín · Intro (partitura)}'));
    assert.ok(!pv.includes('start_of_abc'));
    assert.strictEqual(p.abcToPlaceholders(CHO), CHO);
  },
  'líneas de letra para elegir: sin cabecera, directivas ni ABC'() {
    const out = p.placeAbcBlock(CHO, 'Violín', 'X:1\nK:G\nd2 dB|]', 'intro');
    const texts = p.abcLyricLines(out).map((l) => l.text);
    assert.deepStrictEqual(texts, ['Hoy es Navidad', 'canta el coro', 'Gloria']);
  },
  'los ejemplos de la chuleta son ABC completo'() {
    for (const ex of p.ABC_EXAMPLES) {
      assert.strictEqual(p.normalizeAbc(ex.abc, 'C'), ex.abc, ex.title);
    }
  },
  'teclado: la armadura y las alteraciones del compás'() {
    const G = 'X:1\nL:1/8\nK:G\n';
    assert.deepStrictEqual(p.abcKeySig(G), { F: 1 });
    assert.strictEqual(p.abcNoteFor(66, G), 'F'); // Fa♯ en Sol: sin ♯
    assert.strictEqual(p.abcNoteFor(65, G), '=F'); // Fa natural
    assert.strictEqual(p.abcNoteFor(65, G + '=F2 '), 'F'); // ya natural en el compás
    assert.strictEqual(p.abcNoteFor(66, G + '=F2 '), '^F'); // y vuelta a ♯
    assert.strictEqual(p.abcNoteFor(66, G + '=F2 |'), 'F'); // compás nuevo
    const F = 'X:1\nL:1/8\nK:F\n';
    assert.strictEqual(p.abcNoteFor(70, F), 'B'); // Si♭ en Fa
    assert.strictEqual(p.abcNoteFor(61, F), '_D'); // en tonos con ♭, las negras con ♭
    assert.strictEqual(p.abcNoteFor(61, 'X:1\nK:Am\n'), '^C');
    // Re menor: la sensible con sostenido; «Dmix» no es menor (Fa♯ va en la armadura).
    assert.strictEqual(p.abcNoteFor(61, 'X:1\nK:Dm\n'), '^C');
    assert.strictEqual(p.abcNoteFor(70, 'X:1\nK:Dm\n'), 'B');
    assert.strictEqual(p.abcNoteFor(66, 'X:1\nK:Dmix\n'), 'F'); // (en Dm sería ^F)
    assert.strictEqual(p.abcNoteFor(66, 'X:1\nK:D\n'), 'F');
  },
  'teclado: octavas como en ABC (Do4 = C, Do5 = c)'() {
    const C = 'X:1\nK:C\n';
    assert.deepStrictEqual(
      [48, 60, 72, 84].map((m) => p.abcNoteFor(m, C)),
      ['C,', 'C', 'c', "c'"],
    );
  },
  'teclado: duraciones según L:'() {
    const L8 = 'X:1\nL:1/8\nK:C\n';
    assert.deepStrictEqual(
      [1 / 16, 1 / 8, 1 / 4, 3 / 8, 1 / 2, 1].map((d) => p.abcDurToken(d, L8)),
      ['/', '', '2', '3', '4', '8'],
    );
    assert.strictEqual(p.abcDurToken(3 / 8, 'X:1\nL:1/4\nK:C\n'), '3/2');
  },
  'teclado: escribe al final, junta las corcheas por pulso, compás y ⌫'() {
    let x = 'X:1\nL:1/8\nK:G\n';
    for (const [m, d] of [[67, 1 / 8], [69, 1 / 8], [71, 1 / 8], [72, 1 / 8], [74, 1 / 4]]) {
      x = p.abcAppendNote(x, m, d);
    }
    x = p.abcAppendBar(x);
    x = p.abcAppendNote(x, null, 1 / 2);
    assert.strictEqual(x, 'X:1\nL:1/8\nK:G\nGA Bc d2 | z4');
    x = p.abcUndoLast(x);
    assert.strictEqual(x, 'X:1\nL:1/8\nK:G\nGA Bc d2 |');
    assert.strictEqual(p.abcAppendBar(x), x); // no dos barras seguidas
    assert.strictEqual(p.abcUndoLast('X:1\nK:C\nC'), 'X:1\nK:C\n');
    // Lo que escribe el teclado es ABC que se lee igual.
    assert.strictEqual(p.normalizeAbc(x, 'G'), x);
  },
  'teclado: con M:, la barra se pone sola al completar el compás'() {
    let x = 'X:1\nM:4/4\nL:1/8\nK:F\n';
    for (let i = 0; i < 10; i++) x = p.abcAppendNote(x, 72, 1 / 8);
    assert.strictEqual(x, 'X:1\nM:4/4\nL:1/8\nK:F\ncc cc cc cc | cc');
    x = p.abcUndoLast(p.abcUndoLast(x));
    assert.strictEqual(x, 'X:1\nM:4/4\nL:1/8\nK:F\ncc cc cc cc |');
    // ⌫ quita la barra que puso el teclado junto con su nota.
    assert.strictEqual(p.abcUndoLast(x), 'X:1\nM:4/4\nL:1/8\nK:F\ncc cc cc c');
    let w = 'X:1\nM:3/4\nL:1/8\nK:C\n';
    for (let i = 0; i < 4; i++) w = p.abcAppendNote(w, 60, 1 / 4);
    assert.strictEqual(w, 'X:1\nM:3/4\nL:1/8\nK:C\nC2 C2 C2 | C2');
  },
  'importar MusicXML: el instrumento sale del nombre de la parte'() {
    assert.strictEqual(p.abcInstFromPart('Trumpet in B♭'), 'Trompeta');
    assert.strictEqual(p.abcInstFromPart('Flauta 1'), 'Flauta');
    assert.strictEqual(p.abcInstFromPart('Alto Sax'), 'Saxo');
    assert.strictEqual(p.abcInstFromPart('Ukelele'), 'Ukelele');
    assert.strictEqual(p.abcInstFromPart(''), 'Partitura');
  },
  'teclado: dos octavas, con las negras en su sitio'() {
    const { keys, whites } = p.pianoKeys(60, 2);
    assert.strictEqual(keys.length, 24);
    assert.strictEqual(whites, 14);
    assert.strictEqual(keys[0].name, 'Do4');
    const cs = keys.find((k) => k.midi === 61);
    assert.ok(cs.black && cs.left > 0 && cs.left < 1);
  },
  'escuchar: las notas de abcjs pasan a segundos (y despacio, más largas)'() {
    // Lo que da `tune.setUpAudio()` de abcjs: inicio y duración en redondas.
    const audio = {
      tempo: 120,
      tracks: [[
        { cmd: 'program', instrument: 0 },
        { cmd: 'note', pitch: 69, start: 0, duration: 0.25, volume: 80 },
        { cmd: 'note', pitch: 81, start: 0.25, duration: 0.5, volume: 127 },
        { cmd: 'note', pitch: null, start: 0.75, duration: 0.25 },
      ]],
    };
    const notes = p.abcPlayNotes(audio);
    assert.strictEqual(notes.length, 2);
    assert.strictEqual(notes[0].freq, 440);
    assert.strictEqual(notes[1].freq, 880);
    // Negra a 120: medio segundo; la blanca empieza al medio segundo.
    assert.strictEqual(notes[1].on, 0.5);
    assert.ok(Math.abs(notes[0].dur - 0.46) < 1e-9);
    assert.ok(notes[1].vol <= 0.35);
    const slow = p.abcPlayNotes(audio, { slow: true });
    assert.ok(slow[1].on > notes[1].on);
    assert.deepStrictEqual(p.abcPlayNotes(null), []);
  },
  'en qué tono está escrita: se adivina por la armadura'() {
    // Do con cejilla 2: en Re es lo que suena; en Do, el de los acordes.
    assert.strictEqual(p.abcGuessWritten('X:1\nK:D\nd', 'C', 2, 0), 'sonando');
    assert.strictEqual(p.abcGuessWritten('X:1\nK:C\nc', 'C', 2, 0), 'acordes');
    // Sin cejilla, siempre la de los acordes.
    assert.strictEqual(p.abcGuessWritten('X:1\nK:D\nd', 'C', 0, 0), 'acordes');
    // La menor con cejilla 3 escrita «en Do mayor» (misma armadura que Lam): acordes.
    assert.strictEqual(p.abcGuessWritten('X:1\nK:C\nc', 'Am', 3, 0), 'acordes');
    assert.strictEqual(p.abcGuessWritten('X:1\nK:Eb\nc', 'Am', 3, 0), 'sonando');
    // Trompeta en Si♭ (−2) escrita en Mi: suena Re = Do con cejilla 2.
    assert.strictEqual(p.abcGuessWritten('X:1\nK:E\ne', 'C', 2, -2), 'sonando');
    // Ni lo uno ni lo otro: por defecto, la de los acordes.
    assert.strictEqual(p.abcGuessWritten('X:1\nK:A\na', 'C', 2, 0), 'acordes');
    assert.strictEqual(p.abcGuessWritten('X:1\nc', 'Sol', 2, 0), 'acordes');
  },
  'cuánto se mueve al guardarla'() {
    assert.strictEqual(p.abcStoreShift('acordes', 2, 0), 0);
    assert.strictEqual(p.abcStoreShift('sonando', 2, 0), -2);
    assert.strictEqual(p.abcStoreShift('sonando', 3, 0), -3);
    // Cejilla 7: sube 5 en vez de bajar 7.
    assert.strictEqual(p.abcStoreShift('sonando', 7, 0), 5);
    // Trompeta en Si♭ escrita en lo que suena con cejilla 2: −4.
    assert.strictEqual(p.abcStoreShift('sonando', 2, -2), -4);
    // Saxo alto (−9): por el camino corto, +3.
    assert.strictEqual(p.abcStoreShift('acordes', 0, -9), 3);
  },
  'nombres de tono para el selector'() {
    assert.strictEqual(p.abcKeyLabel('C', 2), 'Re');
    assert.strictEqual(p.abcKeyLabel('C', 3), 'Mi♭');
    assert.strictEqual(p.abcKeyLabel('Am', 1), 'Si♭m');
    assert.strictEqual(p.abcKeyLabel('Sol', 0), 'Sol');
    assert.strictEqual(p.abcKeyLabel('', 2), '');
  },
  'figuras dibujadas, no caracteres que iOS no tiene'() {
    for (const v of [1 / 16, 1 / 8, 1 / 4, 3 / 8, 1 / 2, 1]) {
      const svg = p.abcNoteSvg(v);
      assert.ok(svg.startsWith('<svg') && !/[\u{1D100}-\u{1D1FF}]/u.test(svg));
    }
    assert.ok(p.abcNoteSvg(3 / 8).includes('<circle')); // puntillo
    assert.ok(p.abcNoteSvg(1 / 2).includes('fill="none"')); // blanca hueca
    assert.ok(!p.abcNoteSvg(1).includes('<line')); // redonda sin plica
  },
  // ── Revisión de tono: los mismos casos que scripts/test_tonos_abc.py y
  // __tests__/abcToneCheck.test.ts de MCM Cantoral.
  'tono: entiende tonos en inglés, español, menores y modos'() {
    assert.deepStrictEqual(p.toneParseKey('Eb'), { pc: 3, minor: false, major: 3 });
    assert.strictEqual(p.toneParseKey('Am').major, 0);
    assert.strictEqual(p.toneParseKey('F#m').major, 9);
    assert.strictEqual(p.toneParseKey('Sol').major, 7);
    assert.strictEqual(p.toneParseKey('Si♭').major, 10);
    assert.strictEqual(p.toneParseKey('Ddor').major, 0);
    assert.strictEqual(p.toneParseKey('none'), null);
  },
  'tono: los acordes de la letra dicen DO'() {
    const cho = '{start_of_abc: Violín}\nK:G\n"D7"d2 [GB]2 |]\n{end_of_abc}\n[Am]Hola [E7]tú';
    assert.deepStrictEqual(p.toneSongChords(cho), ['Am', 'E7']);
    assert.strictEqual(p.toneChordKey(p.toneSongChords(TONE_BODY_C)).major, 0);
    assert.strictEqual(p.toneChordKey(['C', 'G']), null);
    assert.deepStrictEqual(p.toneNotePcs('K:Eb\nB E =A A | A', 3), [10, 3, 9, 9, 8]);
  },
  'tono: bien, y La menor = Do mayor'() {
    const r = p.abcToneCheck(toneScore('G'), 'G', 0);
    assert.ok(r.ok && r.off === 0 && r.action === 'none');
    assert.strictEqual(r.text, 'En Sol, el tono de los acordes.');
    assert.ok(p.abcToneCheck(toneScore('C'), 'Am', 1).ok);
  },
  'tono: en lo que suena, en Si♭, en Mi♭ u otra cosa'() {
    let r = p.abcToneCheck(toneScore('Bb'), 'G', 3);
    assert.deepStrictEqual([r.off, r.fix, r.reasons], [3, -3, ['sonando']]);
    assert.ok(r.text.includes('Bájala 3 semitonos'));
    r = p.abcToneCheck(toneScore('D'), 'C', 0);
    assert.deepStrictEqual([r.reasons, r.fix], [['sib'], -2]);
    r = p.abcToneCheck(toneScore('C'), 'G', 3);
    assert.deepStrictEqual([r.reasons, r.fix], [['sonando+sib'], -5]);
    assert.deepStrictEqual(p.abcToneCheck(toneScore('A'), 'C', 0).reasons, ['mib']);
    r = p.abcToneCheck(toneScore('E'), 'C', 0);
    assert.strictEqual(r.text, 'Está en Mi y debería estar en Do. Bájala 4 semitonos.');
    r = p.abcToneCheck('X:1\nL:1/8\nc2 e2 |]', 'C', 0);
    assert.ok(r.ok && r.noKey && r.text.includes('No lleva K:'));
  },
  'tono: «Ya es Navidad», solo la armadura y mirar el tono'() {
    const cho = '{key: F}\n{capo: 3}\n' + TONE_BODY_C;
    let r = p.abcToneCheck(toneScore('Eb'), 'F', 3, cho);
    assert.deepStrictEqual(r.keyMismatch, { declared: 'Fa', chords: 'Do' });
    assert.deepStrictEqual([r.expected, r.reasons, r.fix, r.ok], ['Do', ['sonando'], -3, false]);
    r = p.abcToneCheck(toneScore('F', 'C2 CC ED C2 | E2 D2 C4 |]'), 'C', 3);
    assert.deepStrictEqual([r.action, r.fix], ['armadura', 0]);
    r = p.abcToneCheck(toneScore('F'), 'F', 0, '{key: F}\n' + TONE_BODY_C);
    assert.deepStrictEqual([r.action, r.fix], ['mirar-tono', 0]);
    assert.strictEqual(p.abcToneCheck(toneScore('C'), '', 0, ''), null);
    r = p.abcToneCheck(toneScore('C'), 'F', 3, cho);
    assert.deepStrictEqual([r.off, r.action, r.ok], [0, 'none', false]);
    assert.ok(r.text.includes('corrige el {key:}'));
  },
};

let n = 0;
for (const [name, fn] of Object.entries(tests)) {
  fn();
  console.log('  ✓ ' + name);
  n++;
}
console.log(`\n✅ ${n}/${n} tests OK`);
