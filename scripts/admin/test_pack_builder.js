// Tests de «montar un pack» en 🎄 → 🎼 Packs (static/villancicos.js): con qué
// packs se compara, cuántas veces se ha cantado cada canción, dónde se añade
// y cuántas del mismo tipo van seguidas.
// Sin dependencias: `node scripts/admin/test_pack_builder.js`.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
// Lo que sale del contexto vm tiene otros prototipos: se compara como JSON.
const eq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);

// villancicos.js es un script de navegador: se carga en un contexto propio.
const ctx = { localStorage: { getItem: () => null, setItem: () => {} }, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'static', 'villancicos.js'), 'utf8') +
                '\nthis.villancicosMixin = villancicosMixin;', ctx);

const S = (n, title, sub, file) => ({
  path: `songs/N. Navidad/${n}.${file}.cho`, filename: `${n}.${file}.cho`, number: n, title,
  subcategory: sub, category_key: 'navidad', category_letter: 'N', home: true, duration: '',
});
const SONGS = [
  S(0, 'Himno Villancicos Solidarios', 'clasicos', 'himno'),
  S(1, 'Dime Niño', 'clasicos', 'dime_nino'),
  S(3, 'Mi Navidad', 'actuales', 'mi_navidad'),
  S(19, 'Hoy ha Nacido', 'actuales', 'hoy_ha_nacido'),
  S(52, 'Celébrate', 'versiones', 'celebrate'),
];
const it = (s) => ({ song: `navidad/${s.filename.replace(/^\d+\.|\.cho$/g, '')}`, title: s.title, path: s.path, status: 'ok' });
const PACK = (slug, title, order, items, extra = {}) => ({
  slug, title, order, eventId: 'vs', eventTitle: 'Villancicos Solidarios', year: 2026, items, ...extra });

function app(packs, current) {
  const a = ctx.villancicosMixin();
  a.vill.data = {
    songs: SONGS, category: { letter: 'N' },
    subcategories: ['clasicos', 'actuales', 'versiones', 'otras'].map((slug, i) => ({ slug, title: slug, order: i + 1 })),
  };
  a.vill.packs = packs;
  a.data = { categories: [{ letter: 'N', indice_key: 'navidad' }], repo_songs: [] };
  a.villOpenPack(current);
  return a;
}
const [HIMNO, DIME, MI, HOY, CELE] = SONGS;
const PACKS = [
  PACK('ensayo-1', 'Ensayo 1', 1, [it(DIME), it(DIME), it(MI)]),
  PACK('manana-1', 'Mañana 1', 2, [it(HIMNO), it(DIME), it(MI), { type: 'break', title: 'Pausa', minutes: 3 }]),
  PACK('manana-2', 'Mañana 2', 3, [it(DIME), { song: null, title: 'Ande la Marimorena (popular)', status: 'missing' }]),
  PACK('tarde-1', 'Tarde 1', 4, [it(HOY)]),
  PACK('tarde-2', 'Tarde 2', 5, [it(CELE)]),
  PACK('otro-ano', 'Mañana 1', 1, [it(CELE)], { year: 2025 }),
];

const tests = {
  'por defecto cuentan los de la misma edición menos los ensayos (y menos él mismo)'() {
    const a = app(PACKS, PACKS[3]);
    eq(a.villCmpPacks().map(p => p.slug), ['ensayo-1', 'manana-1', 'manana-2', 'tarde-2']);
    eq(a.villCmpSelected().map(p => p.slug), ['manana-1', 'manana-2', 'tarde-2']);
  },
  'un ensayo se deduce del título, pero manda lo marcado a mano'() {
    const a = app(PACKS, null);
    assert.strictEqual(a.villIsRehearsal({ title: 'Ensayo general' }), true);
    assert.strictEqual(a.villIsRehearsal({ title: 'Ensayo 1', rehearsal: false }), false);
    assert.strictEqual(a.villIsRehearsal({ title: 'Tarde 1', rehearsal: true }), true);
    assert.strictEqual(a.villIsRehearsal({ title: 'Tarde 1' }), false);
  },
  'recuento: lo de los packs marcados + lo de este; por título si no está en el cantoral'() {
    const a = app(PACKS, PACKS[3]);
    a.vill.pack.items.push(it(DIME));
    const c = a.villCounts();
    eq([c[DIME.path].prev, c[DIME.path].here], [2, 1]);
    eq([c[HOY.path].prev, c[HOY.path].here], [0, 1]);   // la de Tarde 1 es este pack
    assert.strictEqual(c['t:ande la marimorena'].prev, 1);
    assert.strictEqual(c[CELE.path].prev, 1);                           // Tarde 2
    // Atajo «Mañana»: solo las mañanas
    const g = a.villCmpGroups().find(x => x.label === 'Mañana');
    eq(g.slugs, ['manana-1', 'manana-2']);
    a.villCmpOnly(p => g.slugs.includes(p.slug));
    assert.ok(a.villCmpGroupOn(g));
    assert.strictEqual(a.villCounts()[CELE.path], undefined);
    // «Anteriores»: los de orden menor que este (4), sin el ensayo
    a.villCmpBefore();
    eq(a.villCmpSelected().map(p => p.slug), ['manana-1', 'manana-2']);
  },
  'repertorio: especiales aparte, por subcategoría, y la meta marca las que faltan'() {
    const a = app(PACKS, PACKS[3]);
    a.vill.goal = 2;
    const rows = a.villRepRows();
    const heads = rows.filter(r => r.head).map(r => r.key);
    eq(heads, ['h:especiales', 'h:clasicos', 'h:actuales', 'h:versiones', 'h:fuera']);
    const st = a.villRepStats();                   // sin el himno: Dime 2 · Mi 1 · Hoy 1 · Celébrate 1
    eq([st.n, st.below], [4, 3]);
    a.vill.onlyBelow = true;
    assert.ok(!a.villRepRows().some(r => r.key === DIME.path));
    assert.strictEqual(a.villCountClass(0), 'zero');
    assert.strictEqual(a.villCountClass(1), 'low');
    assert.strictEqual(a.villCountClass(2), 'ok');
  },
  'clic en el repertorio: al final o detrás de la fila marcada, y la marca baja'() {
    const a = app(PACKS, PACK('nuevo', 'Tarde 3', 6, [it(HIMNO), it(DIME)]));
    const row = (s) => a.villRepRows().find(r => r.key === s.path);
    a.villRepAdd(row(MI));
    eq(a.vill.pack.items.map(i => i.title), ['Himno Villancicos Solidarios', 'Dime Niño', 'Mi Navidad']);
    assert.strictEqual(a.vill.pack.items[2].song, 'navidad/mi_navidad');
    a.villSetIns(0);
    a.villRepAdd(row(HOY));
    a.villRepAdd(row(CELE));
    eq(a.vill.pack.items.map(i => i.title),
      ['Himno Villancicos Solidarios', 'Hoy ha Nacido', 'Celébrate', 'Dime Niño', 'Mi Navidad']);
    assert.strictEqual(a.vill.packIns, 2);
    a.villRemoveItem(1);
    assert.strictEqual(a.vill.packIns, 1);
    assert.ok(a.vill.packDirty);
  },
  'mezcla y racha: el himno no cuenta; dos rosas seguidas se avisan'() {
    const a = app(PACKS, PACK('nuevo', 'Tarde 3', 6, [it(HIMNO), it(DIME), it(MI), it(HOY)]));
    const mix = a.villMix();
    assert.strictEqual(mix.n, 3);
    eq(mix.list.map(m => [m.slug, m.n]), [['clasicos', 1], ['actuales', 2]]);
    const st = a.villStreak();
    eq([st.n, st.color], [2, '#db2777']);
    a.vill.packIns = 2;                       // detrás de «Mi Navidad»: solo una actual
    assert.strictEqual(a.villStreak(), null);
  },
  'al lado, el mismo pack del año anterior; se copia con su tono y enlazado'() {
    const viejo = { ...it(DIME), song: null, ref: 'navidad/dime_nino', status: 'by_title', key: 'C', capo: 7,
                    notes: '= SOL', start: 150, seconds: 150, estimated: true };
    const packs = [...PACKS, PACK('t1-2025', 'Tarde 1', 3, [it(HIMNO), viejo, { type: 'break', title: 'Hucha', minutes: 3 }], { year: 2025 })];
    const a = app(packs, PACK('nuevo', 'Tarde 1', 4, []));
    assert.strictEqual(a.vill.refSlug, 't1-2025');                    // mismo título, año anterior
    a.vill.pack.title = 'Tarde 9';
    a.vill.pack.order = 3;
    assert.strictEqual(a.villRefDefault(), 't1-2025');                // si no, el del mismo orden
    a.vill.pack.order = 8;
    assert.strictEqual(a.villRefDefault(), 'otro-ano');               // …o el primero de ese año
    a.villRefCopyAll();
    eq(a.vill.pack.items.map(i => i.title), ['Himno Villancicos Solidarios', 'Dime Niño', 'Hucha']);
    const d = a.vill.pack.items[1];
    eq([d.song, d.key, d.capo, d.notes], ['navidad/dime_nino', 'C', 7, '= SOL']);
    assert.ok(!('start' in d) && !('seconds' in d));                     // lo calculado no se copia
    eq(a.villRefGroups().map(g => g.key), ['vs|2026', 'vs|2025']);
  },
  'las grises del listado de la edición salen aparte y no cuentan para «sin llegar»'() {
    const listado = PACK('repertorio', 'Repertorio', 9, [
      { ...it(DIME), n: 1 }, { ...it(MI), n: 3, off: true },
      { song: null, title: 'Cascada', n: 47, off: true, status: 'missing' },
    ], { listado: true });
    const a = app([...PACKS, listado], PACKS[3]);
    // el listado no cuenta por defecto en el recuento
    assert.ok(!a.villCmpSelected().some(p => p.slug === 'repertorio'));
    assert.ok(a.villItemOff(it(MI)) && !a.villItemOff(it(DIME)));
    const rows = a.villRepRows();
    const heads = rows.filter(r => r.head).map(r => r.key);
    assert.strictEqual(heads[heads.length - 1], 'h:off');
    // plegadas: que no molesten al montar; un clic en la cabecera las enseña
    assert.strictEqual(rows[rows.length - 1].key, 'h:off');
    assert.ok(rows[rows.length - 1].fold && rows[rows.length - 1].n === 2);
    a.vill.showOff = true;
    const all = a.villRepRows();
    const offRows = all.slice(all.findIndex(r => r.key === 'h:off') + 1);
    eq(offRows.map(r => [r.title, r.number]), [['Mi Navidad', 3], ['Cascada', 47]]);
    assert.ok(!rows.some(r => !r.head && !r.off && r.key === MI.path));          // no sale dos veces
    // otro año: su listado no afecta
    const b = app([...PACKS, listado], PACKS[5]);
    assert.ok(!b.villItemOff(it(MI)));
  },
  'en el listado: se desactiva y se reactiva, se ordena por número y se guarda n/off'() {
    const a = app(PACKS, PACK('repertorio', 'Repertorio', 9, [
      { ...it(MI) }, { song: null, title: 'Cascada', n: 47, status: 'missing' }, { ...it(DIME) }], { listado: true }));
    a.villToggleOff(1);
    assert.ok(a.villItemOff(a.vill.pack.items[1]));
    a.villSortByNumber();
    eq(a.vill.pack.items.map(i => i.title), ['Dime Niño', 'Mi Navidad', 'Cascada']);
    eq(a.villListadoMissing().map(s => s.number), [0, 19, 52]);
    const body = a.villPackPayload();
    assert.strictEqual(body.listado, true);
    eq(body.items.map(i => [i.title, i.n ?? null, i.off ?? false]),
       [['Dime Niño', null, false], ['Mi Navidad', null, false], ['Cascada', 47, true]]);
    a.villToggleOff(2);
    assert.strictEqual(a.villPackPayload().items[2].off, undefined);
  },
  'en 🎄 las que no se cantan van al final, y el listado no sale como un pack más'() {
    const listado = PACK('repertorio', 'Repertorio', 9, [{ ...it(MI), off: true }], { listado: true });
    const a = app([...PACKS, listado], null);
    a.vill.events = { vs: { title: 'Villancicos Solidarios', editions: { 2025: {}, 2026: {} } } };
    eq(a.villSongsEdition(), { eventId: 'vs', year: 2026, key: 'vs|2026', title: 'Villancicos Solidarios 2026' });
    const rows = a.villRows();
    const i = rows.findIndex(r => r.key === 'h:off');
    eq(rows.slice(i).map(r => r.head ? r.label : r.s.title), ['🚫 No se cantan en 2026', 'Mi Navidad']);
    assert.ok(!rows.slice(0, i).some(r => !r.head && r.s.title === 'Mi Navidad'));
    // el grupo de las actuales sigue (con Hoy ha Nacido) y cuenta una menos
    eq(rows.filter(r => r.head && r.slug === 'actuales').map(r => r.n), [1]);
    // en la lista de packs, el listado va aparte como «📋 Listado y hoja»
    const y = a.villPackGroups().find(g => g.id === 'vs').years.find(y => y.year === 2026);
    assert.strictEqual(y.listado.slug, 'repertorio');
    assert.ok(!y.packs.some(p => p.slug === 'repertorio'));
  },
  'tono como en la hoja: lam C/1, Do C/2'() {
    eq([ctx.villToneEs('Am', 1), ctx.villToneEs('C', 2), ctx.villToneEs('G', 0), ctx.villToneEs('F#m', ''),
        ctx.villToneEs('Bb', 3), ctx.villToneEs('', 2)],
       ['lam C/1', 'Do C/2', 'Sol', 'fa#m', 'Sib C/3', 'C/2']);
  },
};

let fails = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('  ✓', name); } catch (e) { fails++; console.log('  ✗', name, '\n   ', e.message); }
}
console.log(fails ? `\n❌ ${fails} fallan` : `\n✅ ${Object.keys(tests).length}/${Object.keys(tests).length} tests OK`);
process.exit(fails ? 1 : 0);
