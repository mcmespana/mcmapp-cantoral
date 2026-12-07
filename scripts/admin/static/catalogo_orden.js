// 📋 Catálogo: en qué orden salen las canciones.
//
//   category  por categoría (A, B, C… como en el índice) y dentro, por número
//   number    por número (todos los 1, luego los 2…; a igual número, categoría)
//   title     por título, A–Z (sin mirar tildes ni mayúsculas)
//   artist    por autor, A–Z (los que no tienen, al final)
//
// `dir` 1 ascendente, -1 descendente. Lo que no tiene número o autor va
// siempre al final, también al revés. Puro: lo usan app.js y
// test_catalogo_orden.js.

const CATALOG_SORTS = [
  { v: 'category', label: '📂 Por categoría' },
  { v: 'number', label: '🔢 Por número' },
  { v: 'title', label: '🔤 Por título' },
  { v: 'artist', label: '👤 Por autor' },
];

const _collator = typeof Intl !== 'undefined'
  ? new Intl.Collator('es', { sensitivity: 'base', numeric: true })
  : null;
function _cmpText(a, b) {
  return _collator ? _collator.compare(a || '', b || '') : String(a || '').localeCompare(String(b || ''));
}
// Vacío (null, '') al final, sea cual sea el sentido.
function _cmpMaybe(a, b, cmp, dir) {
  const ea = a === null || a === undefined || a === '';
  const eb = b === null || b === undefined || b === '';
  if (ea || eb) return ea === eb ? 0 : (ea ? 1 : -1);
  return dir * cmp(a, b);
}
const _num = (a, b) => a - b;

function sortCatalogRows(rows, mode, dir, catOrder) {
  const d = dir === -1 ? -1 : 1;
  const pos = new Map((catOrder || []).map((l, i) => [l, i]));
  const cat = (r) => (pos.has(r.category_letter) ? pos.get(r.category_letter) : 999);
  const byCat = (a, b) => d * (cat(a) - cat(b));
  const byNum = (a, b) => _cmpMaybe(a.number, b.number, _num, d);
  const byTitle = (a, b) => d * _cmpText(a.title, b.title);
  const byArtist = (a, b) => _cmpMaybe(a.artist, b.artist, _cmpText, d);
  const chain = {
    category: [byCat, byNum, byTitle],
    number: [byNum, byCat, byTitle],
    title: [byTitle, byCat, byNum],
    artist: [byArtist, byTitle],
  }[mode] || [byCat, byNum, byTitle];
  return [...(rows || [])].sort((a, b) => {
    for (const f of chain) {
      const c = f(a, b);
      if (c) return c;
    }
    return String(a.path).localeCompare(String(b.path));
  });
}

// Por categoría y sin filtrar una: un grupo por categoría (con su cabecera en
// la tabla). Si no, un solo grupo sin título.
function groupCatalogRows(rows, mode, categoryFilter) {
  if (mode !== 'category' || categoryFilter) return [{ key: '__all__', letter: '', rows }];
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.letter === r.category_letter) last.rows.push(r);
    else groups.push({ key: r.category_letter, letter: r.category_letter, rows: [r] });
  }
  return groups;
}

if (typeof module !== 'undefined') {
  module.exports = { CATALOG_SORTS, sortCatalogRows, groupCatalogRows };
}
