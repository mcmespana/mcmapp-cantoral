// Tests del orden del catálogo (static/catalogo_orden.js).
// Sin dependencias: `node scripts/admin/test_catalogo_orden.js`.
const assert = require('assert');
const o = require('./static/catalogo_orden.js');

const R = (path, category_letter, number, title, artist = '') => ({ path, category_letter, number, title, artist });
const ROWS = [
  R('b2', 'B', 2, 'Gloria a Dios', 'Kairoi'),
  R('a10', 'A', 10, 'Ven a celebrar'),
  R('a2', 'A', 2, 'Dios está aquí', 'Anónimo'),
  R('n1', 'N', 1, 'Ángeles cantando'),
  R('ax', 'A', null, 'Sin número'),
  R('b1', 'B', 1, 'Gloria', 'Kairoi'),
];
const CATS = ['A', 'B', 'N'];
const paths = (rows) => rows.map((r) => r.path);

const tests = {
  'por categoría (la del índice) y dentro por número; 10 después de 2'() {
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'category', 1, CATS)),
      ['a2', 'a10', 'ax', 'b1', 'b2', 'n1']);
    // Al revés: categorías y números al revés, lo sin número sigue al final.
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'category', -1, CATS)),
      ['n1', 'b2', 'b1', 'a10', 'a2', 'ax']);
  },
  'por número: todos los 1, luego los 2… y a igual número, la categoría'() {
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'number', 1, CATS)),
      ['b1', 'n1', 'a2', 'b2', 'a10', 'ax']);
  },
  'por título sin mirar tildes; por autor con los vacíos al final'() {
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'title', 1, CATS)),
      ['n1', 'a2', 'b1', 'b2', 'ax', 'a10']);
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'artist', 1, CATS)).slice(0, 3),
      ['a2', 'b1', 'b2']);
    assert.deepStrictEqual(paths(o.sortCatalogRows(ROWS, 'artist', -1, CATS)).slice(0, 3),
      ['b2', 'b1', 'a2']);
  },
  'no toca la lista que recibe; modo desconocido = por categoría'() {
    const copy = [...ROWS];
    o.sortCatalogRows(ROWS, 'title', 1, CATS);
    assert.deepStrictEqual(ROWS, copy);
    assert.deepStrictEqual(o.sortCatalogRows(ROWS, '??', 1, CATS), o.sortCatalogRows(ROWS, 'category', 1, CATS));
  },
  'grupos: uno por categoría solo al ordenar por categoría sin filtrar una'() {
    const sorted = o.sortCatalogRows(ROWS, 'category', 1, CATS);
    const g = o.groupCatalogRows(sorted, 'category', '');
    assert.deepStrictEqual(g.map((x) => [x.letter, x.rows.length]), [['A', 3], ['B', 2], ['N', 1]]);
    assert.strictEqual(o.groupCatalogRows(sorted, 'category', 'A').length, 1);
    assert.strictEqual(o.groupCatalogRows(sorted, 'number', '').length, 1);
    assert.strictEqual(o.groupCatalogRows(sorted, 'number', '')[0].letter, '');
  },
};

let n = 0;
for (const [name, fn] of Object.entries(tests)) {
  fn();
  console.log('  ✓ ' + name);
  n++;
}
console.log(`\n✅ ${n}/${n} tests OK`);
