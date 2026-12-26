import { describe, expect, it } from 'vitest';
import { elegir, juntar, replantar, trozos } from './juntar';
const BASE = '{title: Hola}\n{key: G}\n\n[G]Hola, [C]Dios\nque estás aquí\n\n{soc}\n[G]Gloria [D]a ti\n{eoc}\n';
const c = (antes, mio, suyo) => juntar('songs/A. X/01.a.cho', antes, mio, suyo);
describe('juntar una canción', () => {
    it('cada uno en su sitio', () => {
        const r = c(BASE, BASE.replace('{key: G}', '{key: D}'), BASE.replace('a ti', 'a Dios'));
        expect(r).toEqual({ texto: BASE.replace('{key: G}', '{key: D}').replace('a ti', 'a Dios'), choque: null });
    });
    it('en la misma línea, uno el acorde y otro la letra', () => {
        const r = c(BASE, BASE.replace('[C]Dios', '[Am]Dios'), BASE.replace('Hola, [', 'Hola mi [').replace('que estás', 'que vives'));
        expect(r.choque).toBeNull();
        expect(r.texto).toContain('[G]Hola mi [Am]Dios\nque vives aquí');
    });
    it('los dos lo mismo no es choque', () => {
        const m = BASE.replace('Gloria', 'Gloria, gloria');
        expect(c(BASE, m, m)).toEqual({ texto: m, choque: null });
    });
    it('el mismo acorde distinto sí, y lo demás ya va junto', () => {
        const mio = BASE.replace('[C]', '[Am]');
        const suyo = BASE.replace('[C]', '[Em]').replace('a ti', 'a Dios').replace('Hola, ', 'Hola ');
        const r = c(BASE, mio, suyo);
        const ch = r.choque;
        expect(r.texto).toBe(suyo.replace('[Em]', '[Am]'));
        expect(trozos(ch, r.texto)).toEqual([{ antes: ['[G]Hola [C]Dios'], mio: ['[G]Hola [Am]Dios'], suyo: ['[G]Hola [Em]Dios'] }]);
        expect(elegir('x.cho', ch, r.texto, 0, 'mio')).toEqual({ texto: r.texto, choque: null });
        expect(elegir('x.cho', ch, r.texto, 0, 'suyo')).toEqual({ texto: suyo, choque: null });
        expect(elegir('x.cho', ch, r.texto, 0, 'los dos').texto).toContain('[G]Hola [Em]Dios\n[G]Hola [Am]Dios');
    });
    it('se decide trozo a trozo', () => {
        const r = c(BASE, BASE.replace('[C]', '[Am]').replace('[D]', '[D7]'), BASE.replace('[C]', '[Em]').replace('[D]', '[Bm]'));
        expect(trozos(r.choque, r.texto)).toHaveLength(2);
        const uno = elegir('x.cho', r.choque, r.texto, 1, 'suyo');
        expect(trozos(uno.choque, uno.texto)).toHaveLength(1);
        expect(uno.texto).toContain('[Am]Dios');
        expect(uno.texto).toContain('[Bm]a ti');
        expect(elegir('x.cho', uno.choque, uno.texto, 0, 'mio').choque).toBeNull();
    });
    it('una estrofa cada uno en el mismo sitio: que lo decida quien publica', () => {
        const r = c(BASE, `${BASE}\nla mía\n`, `${BASE}\nla suya\n`);
        expect(elegir('x.cho', r.choque, r.texto, 0, 'los dos').texto).toBe(`${BASE}\nla suya\n\nla mía\n`);
    });
    it('nunca pierde nada de lo que cambia uno solo', () => {
        // Un azar con semilla: cada uno toca líneas suyas, y al juntar están todas.
        let x = 7;
        const azar = (n) => (x = (x * 48271) % 2147483647) % n;
        for (let v = 0; v < 300; v++) {
            const base = Array.from({ length: 24 }, (_, i) => `línea ${i} de la canción`);
            const [m, s] = [[...base], [...base]];
            for (let k = 0; k < 6; k++) {
                const i = azar(12) * 2;
                (i % 4 ? m : s)[i] = azar(4) ? `${i % 4 ? 'mía' : 'suya'} ${i} de la canción` : '';
            }
            const r = c(base.join('\n'), m.join('\n'), s.join('\n'));
            expect(r.choque).toBeNull();
            expect(r.texto).toBe(base.map((l, i) => (m[i] !== l ? m[i] : s[i])).join('\n'));
        }
    });
});
describe('juntar un repertorio', () => {
    const j = (o) => `${JSON.stringify(o, null, 2)}\n`;
    const pack = { title: 'Misa', targetMinutes: 30, items: [{ song: 'a/uno', title: 'Uno' }, { song: 'a/dos', title: 'Dos' }, { song: 'a/tres', title: 'Tres' }] };
    const p = (m, s) => juntar('packs/x.json', j(pack), j(m), j(s));
    const canciones = (t) => JSON.parse(t).items.map((i) => i.title);
    it('uno añade, otro quita, otro cambia el tono', () => {
        const [uno, dos, tres] = pack.items;
        const r = p({ ...pack, items: [uno, dos, tres, { song: 'a/cuatro', title: 'Cuatro' }] }, { ...pack, title: 'Misa mayor', items: [{ ...uno, key: 'D' }, tres] });
        expect(r.choque).toBeNull();
        expect(JSON.parse(r.texto)).toEqual({ title: 'Misa mayor', targetMinutes: 30, items: [{ ...uno, key: 'D' }, tres, { song: 'a/cuatro', title: 'Cuatro' }] });
    });
    it('los dos añaden al final: están las dos', () => {
        const r = p({ ...pack, items: [...pack.items, { song: 'a/m', title: 'M' }] }, { ...pack, items: [...pack.items, { song: 'a/s', title: 'S' }] });
        expect([r.choque, canciones(r.texto)]).toEqual([null, ['Uno', 'Dos', 'Tres', 'S', 'M']]);
    });
    it('uno reordena y otro añade', () => {
        const [uno, dos, tres] = pack.items;
        const r = p({ ...pack, items: [tres, uno, dos] }, { ...pack, items: [uno, dos, tres, { song: 'a/s', title: 'S' }] });
        expect(canciones(r.texto).slice().sort()).toEqual(['Dos', 'S', 'Tres', 'Uno']);
        expect(canciones(r.texto)[0]).toBe('Tres');
    });
    it('el mismo dato distinto es choque, y al elegir sigue siendo un JSON', () => {
        const r = p({ ...pack, title: 'Mía', targetMinutes: 40 }, { ...pack, title: 'Suya' });
        expect(JSON.parse(r.texto)).toMatchObject({ title: 'Mía', targetMinutes: 40 });
        const e = elegir('packs/x.json', r.choque, r.texto, 0, 'suyo');
        expect([e.choque, JSON.parse(e.texto).title, JSON.parse(e.texto).targetMinutes]).toEqual([null, 'Suya', 40]);
    });
});
describe('replantar lo que había a medias', () => {
    const A = 'songs/A. Entrada/';
    const t = (n) => `{title: ${n}}\n[G]${n} uno\n[C]${n} dos\n[D]${n} tres\n`;
    const antes = new Map([['01.uno', 'uno'], ['02.dos', 'dos'], ['03.tres', 'tres']].map(([f, n]) => [`${A}${f}.cho`, t(n)]));
    const con = (x) => {
        const m = new Map(antes);
        for (const [k, v] of Object.entries(x)) {
            if (v === null)
                m.delete(A + k);
            else
                m.set(A + k, v);
        }
        return m;
    };
    const rep = (base, ...cs) => replantar(base, cs, undefined, antes);
    it('sin nada nuevo se queda igual', () => {
        const r = rep(antes, { path: `${A}01.uno.cho`, antes: t('uno'), despues: 'x' }, { path: `${A}05.dos.cho`, de: `${A}02.dos.cho`, antes: t('dos'), despues: t('dos') });
        expect([...r.actual.keys()]).toEqual([`${A}03.tres.cho`, `${A}01.uno.cho`, `${A}05.dos.cho`]);
        expect([...r.movidas]).toEqual([[`${A}05.dos.cho`, `${A}02.dos.cho`]]);
        expect([r.juntadas, r.renumeradas, r.choques.size]).toEqual([[], [], 0]);
    });
    it('sigue a la que otro ha renumerado o cambiado de categoría', () => {
        const mia = t('dos').replace('[C]', '[Am]');
        const base = con({ '02.dos.cho': null, '09.dos.cho': t('dos').replace('dos tres', 'dos TRES') });
        const r = rep(base, { path: `${A}02.dos.cho`, antes: t('dos'), despues: mia });
        expect(r.actual.get(`${A}09.dos.cho`)).toBe(mia.replace('dos tres', 'dos TRES'));
        expect(r.actual.has(`${A}02.dos.cho`)).toBe(false);
        expect(r.juntadas).toEqual([`${A}09.dos.cho`]);
    });
    it('dos nuevas con el mismo número: la mía pasa al final', () => {
        const r = rep(con({ '04.suya.cho': t('suya') }), { path: `${A}04.mia.cho`, antes: null, despues: t('mia') });
        expect(r.renumeradas).toEqual([[`${A}04.mia.cho`, `${A}05.mia.cho`]]);
        expect(r.actual.size).toBe(5);
    });
    it('un intercambio de números se queda como estaba', () => {
        const r = rep(antes, { path: `${A}02.uno.cho`, de: `${A}01.uno.cho`, antes: t('uno'), despues: t('uno') }, { path: `${A}01.dos.cho`, de: `${A}02.dos.cho`, antes: t('dos'), despues: t('dos') });
        expect([...r.actual.keys()].sort()).toEqual([`${A}01.dos.cho`, `${A}02.uno.cho`, `${A}03.tres.cho`]);
        expect(r.renumeradas).toEqual([]);
    });
    it('la que yo borraba y otro ha cambiado, vuelve; la que nadie ha tocado, se borra', () => {
        const r = rep(con({ '01.uno.cho': 'otra cosa' }), { path: `${A}01.uno.cho`, antes: t('uno'), despues: null }, { path: `${A}02.dos.cho`, antes: t('dos'), despues: null });
        expect(r.restauradas).toEqual([`${A}01.uno.cho`]);
        expect([...r.actual.keys()]).toEqual([`${A}01.uno.cho`, `${A}03.tres.cho`]);
    });
    it('la que yo cambiaba y otro ha borrado: hay que decidir', () => {
        const r = rep(con({ '01.uno.cho': null }), { path: `${A}01.uno.cho`, antes: t('uno'), despues: 'mía' });
        expect(r.choques.get(`${A}01.uno.cho`)?.suyo).toBeNull();
        expect(r.actual.get(`${A}01.uno.cho`)).toBe('mía');
    });
    it('lo ya publicado por mí deja de estar pendiente', () => {
        const r = rep(con({ '01.uno.cho': 'x' }), { path: `${A}01.uno.cho`, antes: t('uno'), despues: 'x' });
        expect(r.actual.get(`${A}01.uno.cho`)).toBe('x');
        expect(r.choques.size + r.juntadas.length).toBe(0);
    });
    it('un choque sin decidir aguanta que publiquen otra vez', () => {
        const path = `${A}01.uno.cho`;
        const b1 = con({ '01.uno.cho': t('uno').replace('[G]', '[Em]') });
        const r1 = rep(b1, { path, antes: t('uno'), despues: t('uno').replace('[G]', '[Am]') });
        expect(trozos(r1.choques.get(path), r1.actual.get(path))).toHaveLength(1);
        const b2 = con({ '01.uno.cho': b1.get(path).replace('uno tres', 'uno cuatro') });
        const r2 = replantar(b2, [{ path, antes: b1.get(path), despues: r1.actual.get(path) }], r1.choques, b1);
        const ch = r2.choques.get(path);
        expect(r2.actual.get(path)).toBe(t('uno').replace('[G]', '[Am]').replace('uno tres', 'uno cuatro'));
        expect(trozos(ch, r2.actual.get(path))).toEqual([{ antes: ['[G]uno uno'], mio: ['[Am]uno uno'], suyo: ['[Em]uno uno'] }]);
    });
});
