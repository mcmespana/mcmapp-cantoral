import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leerCatalogo } from './catalogo';
import { antiguas, cantadas, conDia, type Coro, DIA, escribirLista, haceCuanto, inicioCurso, lasDe, leerLista, type Lista, paraApunte, paraCampo, pasaBusqueda, queCancion, sueltas } from './listas';
import { Buscador, type Tema } from './repertorios';

const repo = join(__dirname, '..', '..', '..');
const archivos = new Map<string, string>();
const mete = (dir: string) => {
  for (const d of readdirSync(join(repo, dir), { withFileTypes: true })) {
    if (d.isDirectory()) mete(`${dir}/${d.name}`);
    else if (/\.cho$|^indice\.json$/.test(d.name)) archivos.set(`${dir}/${d.name}`, readFileSync(join(repo, dir, d.name), 'utf8'));
  }
};
mete('songs');
const b = new Buscador(leerCatalogo(archivos));
const unica = (f: { slug: string; archivo: string }) => b.cat.filas.filter((x) => x.slug === f.slug || x.archivo === f.archivo).length === 1;
const [f, g] = b.cat.filas.filter((x) => x.tono === 'G' && !x.capo && x.categoria.clave === 'entrada' && unica(x));
const AHORA = new Date(2026, 11, 26, 20).getTime();
const lista = (x: Partial<Lista>): Lista => ({ createdAt: AHORA, updatedAt: AHORA, ...x });

describe('playlists', () => {
  it('una de MCM App: orden, tono y cejilla', () => {
    const items = leerLista(b, lista({ songs: [
      { filename: g.archivo, transpose: 0, order: 1, addedAt: 1, categoryHint: 'entrada' },
      { filename: f.archivo, transpose: -5, capoOverride: 5, order: 0, addedAt: 0, categoryHint: 'entrada' }] })) as Tema[];
    expect(items.map((i) => [i.song, i.key, i.capo])).toEqual([[f.ref, 'D', 5], [g.ref, undefined, undefined]]);
    const sale = escribirLista(b, { by: 'Ana', apuntes: [1] }, 'Misa', items, 100);
    expect(sale).toMatchObject({ v: 3, name: 'Misa', by: 'Ana', apuntes: [1] });
    // El mismo tono, por abajo como estaba, y no por arriba.
    expect(sale.songs).toEqual([
      { filename: f.archivo, transpose: -5, capoOverride: 5, order: 0, categoryHint: 'entrada', addedAt: 100 },
      { filename: g.archivo, transpose: 0, order: 1, categoryHint: 'entrada', addedAt: 101 }]);
    expect(sale.items).toEqual([{ category: 'entrada', filename: f.archivo, transpose: -5, capo: 5 }, { category: 'entrada', filename: g.archivo }]);
  });
  it('una de MCM Cantoral: pausas, notas y lo de cada instrumento no se pierden', () => {
    const items = [
      { category: 'entrada', filename: f.archivo, title: 'La de siempre', key: 'A', baseKey: 'G', transpose: 2, parts: { piano: { transpose: 0, capo: 0 } }, notes: 'solo voces', duration: '2:10' },
      { type: 'break', title: 'Homilía', minutes: 8 },
      { category: 'entrada', filename: g.archivo, capo: 0 }];
    const l = leerLista(b, lista({ items, songs: [] }));
    expect(l[0]).toMatchObject({ title: 'La de siempre', key: 'A', notes: 'solo voces', duration: '2:10' });
    expect(l[1]).toMatchObject({ tipo: 'pausa', title: 'Homilía', minutes: 8 });
    const sale = escribirLista(b, {}, 'x', l, 0);
    expect(sale.items?.[0]).toEqual(items[0]);
    expect(sale.items?.[1]).toEqual(items[1]);
    expect(sale.songs?.map((s) => s.filename)).toEqual([f.archivo, g.archivo]);
    // Otro tono: manda el nuevo, y lo del piano sigue.
    const [cambiada] = escribirLista(b, {}, 'x', [{ ...(l[0] as Tema), key: 'F' }], 0).items ?? [];
    expect(cambiada).toEqual({ category: 'entrada', filename: f.archivo, title: 'La de siempre', transpose: -2, parts: items[0].parts, notes: 'solo voces', duration: '2:10' });
    // Y el suyo de siempre.
    expect(escribirLista(b, {}, 'x', [{ ...(l[0] as Tema), key: undefined }], 0).items?.[0]).toMatchObject({ transpose: 0 });
  });
  it('si le han cambiado el número o la categoría, se encuentra igual y se guarda bien', () => {
    const vieja = `99.${f.archivo.replace(/^\d+\./, '')}`;
    expect(queCancion(b, vieja, 'entrada')).toBe(f);
    expect(queCancion(b, vieja, 'comunion')).toBe(f);
    const sale = escribirLista(b, {}, 'x', leerLista(b, lista({ songs: [{ filename: vieja, transpose: 0, order: 0, addedAt: 0, categoryHint: 'entrada' }] })));
    expect(sale.songs?.[0].filename).toBe(f.archivo);
  });
  it('la que no está se queda como estaba, y no se inventa ninguna', () => {
    const rara = { filename: '07.no_existe_esta.cho', transpose: 3, order: 0, addedAt: 0, categoryHint: 'entrada' };
    const l = leerLista(b, lista({ songs: [rara] }));
    expect(l[0]).toMatchObject({ song: null, title: 'no existe esta' });
    expect(escribirLista(b, {}, 'x', l, 0).songs?.[0]).toMatchObject({ filename: rara.filename, transpose: 3 });
    expect(escribirLista(b, {}, 'x', [{ tipo: 'cancion', song: null, title: 'Una apuntada a mano' }]).songs).toEqual([]);
  });
  it('se busca por nombre, por código y por lo que lleva', () => {
    const l = lista({ songs: [{ filename: f.archivo, transpose: 0, order: 0, addedAt: 0 }] });
    expect(['domingo', '1234', f.titulo.slice(1, 8).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()].map((k) => pasaBusqueda(b, k, '1234', 'Domingo', l))).toEqual([true, true, true]);
    expect(pasaBusqueda(b, 'zzzz', '1234', 'Domingo', l)).toBe(false);
  });
});

describe('coros', () => {
  const e = (cuando: number, name = 'Misa') => ({ name, createdAt: cuando, updatedAt: cuando, songCount: 1 });
  const cancion = (x: { archivo: string }) => ({ filename: x.archivo, transpose: 0, order: 0, addedAt: 0 });
  const listas = { 1111: lista({ songs: [cancion(f)] }), 2222: lista({ songs: [cancion(f), cancion(g)] }), 3333: lista({ songs: [cancion(g)] }) };
  const coro: Coro = {
    name: 'Uno', playlists: { 1111: e(AHORA - 700 * DIA), 2222: e(AHORA - 7 * DIA) },
    log: { 'x-2222': { at: AHORA - 7 * DIA, code: '2222', songs: [f.archivo, g.archivo] }, 'y-9999': { at: AHORA - 7 * DIA - 3_600_000, code: '9999', songs: [f.archivo] } },
  };
  it('la última va primero, y las sueltas aparte', () => {
    expect(lasDe(coro).map((x) => x.codigo)).toEqual(['2222', '1111']);
    expect(sueltas({ uno: coro }, listas).map(([k]) => k)).toEqual(['3333']);
    expect(antiguas(coro, AHORA).map((x) => x.codigo)).toEqual(['1111']);
  });
  it('lo cantado: dos del mismo día son una vez, y las de antes del apunte también cuentan', () => {
    expect(cantadas(b, coro, listas, AHORA).map((x) => [x.fila?.path, x.curso, x.total])).toEqual([[f.path, 1, 2], [g.path, 1, 1]]);
    expect(new Date(inicioCurso(new Date(2027, 7, 31).getTime())).getFullYear()).toBe(2026);
    expect(new Date(inicioCurso(new Date(2027, 8, 1).getTime())).getFullYear()).toBe(2027);
  });
  it('las fechas', () => {
    expect([paraCampo(AHORA), paraApunte(AHORA)]).toEqual(['2026-12-26', '20261226']);
    expect(new Date(conDia('2026-11-01', AHORA)).toString()).toContain('Nov 01 2026 20:00');
    expect([0, 1, 5, 21, 90, 400, 800].map((n) => haceCuanto(AHORA - n * DIA, AHORA))).toEqual(['hoy', 'ayer', 'hace 5 días', 'hace 3 semanas', 'hace 3 meses', 'hace más de un año', 'hace 2 años']);
  });
});
