import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { dato } from './cancion';
import { leerCatalogo } from './catalogo';
import { enSuTono, hojaListado, hojaLista, tonoEnPapel } from './imprimir';
import { Buscador, conFijas, deReferencia, ediciones, faltanEnListado, leerPack, mezcla, racha, repertorios, tandas, veces } from './repertorios';
const raiz = join(import.meta.dirname, '../../..');
const m = new Map();
for (const d of readdirSync(join(raiz, 'songs'), { withFileTypes: true })) {
    if (d.isFile() && /^(indice|tags)\.json$/.test(d.name))
        m.set(`songs/${d.name}`, readFileSync(join(raiz, 'songs', d.name), 'utf8'));
    if (d.isDirectory())
        for (const f of readdirSync(join(raiz, 'songs', d.name)))
            if (f.endsWith('.cho'))
                m.set(`songs/${d.name}/${f}`, readFileSync(join(raiz, 'songs', d.name, f), 'utf8'));
}
for (const f of readdirSync(join(raiz, 'packs')))
    if (f.endsWith('.json'))
        m.set(`packs/${f}`, readFileSync(join(raiz, 'packs', f), 'utf8'));
const cat = leerCatalogo(m);
const b = new Buscador(cat);
test('el tono como lo escribe el coro', () => {
    expect(tonoEnPapel('Am', 1)).toBe('lam C/1');
    expect(tonoEnPapel('G', 0)).toBe('Sol');
    expect(tonoEnPapel('F#m', 2)).toBe('fa#m C/2');
});
test('todos los repertorios se imprimen y escapan lo que lleven', () => {
    for (const p of repertorios(m)) {
        expect(hojaLista(b, p)).toContain('<table>');
        expect(hojaListado(b, p, new Date('2026-12-25'))).toContain('Diciembre de 2026');
    }
    const p = leerPack('x', JSON.stringify({ title: '<b>', items: [{ song: null, title: '<script>' }] }));
    expect(hojaLista(b, p)).not.toContain('<script>');
});
test('la canción sale en el tono del repertorio', () => {
    const t = '{title: X}\n{key: C}\n[C]Hola [G]tú\n';
    const r = enSuTono(t, { tipo: 'cancion', song: null, title: 'X', key: 'D', capo: 2 });
    expect(r).toContain('[D]Hola [A]tú');
    expect(dato(r, 'key')).toBe('D');
    expect(dato(r, 'capo')).toBe('2');
});
test('montar viendo los demás', () => {
    const [ed] = ediciones(m).filter((x) => x.packs.length > 2);
    const v = veces(b, ed.packs);
    expect(Math.max(...[...v.values()].map((x) => x.n))).toBeGreaterThan(1);
    const p = ed.packs[0];
    expect([...mezcla(b, p.items).values()].reduce((x, y) => x + y, 0)).toBeGreaterThan(0);
    expect(racha(b, p.items, p.items.length - 1).n).toBeGreaterThanOrEqual(0);
    expect(deReferencia(repertorios(m), p)?.slug).not.toBe(p.slug);
    expect(conFijas(b, []).length).toBe(4);
    expect(faltanEnListado(b, []).length).toBeGreaterThan(20);
    expect(tandas(ed.packs)).toBeInstanceOf(Array);
});
