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
};

let n = 0;
for (const [name, fn] of Object.entries(tests)) {
  fn();
  console.log('  ✓ ' + name);
  n++;
}
console.log(`\n✅ ${n}/${n} tests OK`);
