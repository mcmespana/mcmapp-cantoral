import { describe, expect, it } from 'vitest';
import { acordesDelTono, aIngles, alternarPaso, dePaso, esAcorde, mostrar, transportar, transportarTono } from './acordes';
import { armonizar, clasificar, leerDatos, marcarSeccion, moverLineas, ponerDato, transportarCancion } from './cancion';
import { cambiarLetra, copiarArmonia, leerLinea, moverAcorde, paradas, ponerAcorde, quitarAcorde, silabasDePalabra, textoDe } from './linea';
import { revisar } from './revisar';
import { aplicar } from './util';
const partir = (p) => {
    const c = silabasDePalabra(p);
    return c.map((x, i) => p.slice(x, c[i + 1])).join('-');
};
describe('sílabas', () => {
    it.each([
        ['Señor', 'Se-ñor'], ['alegría', 'a-le-grí-a'], ['corazón', 'co-ra-zón'], ['ciudad', 'ciu-dad'],
        ['poeta', 'po-e-ta'], ['guitarra', 'gui-ta-rra'], ['queremos', 'que-re-mos'], ['hombre', 'hom-bre'],
        ['camino', 'ca-mi-no'], ['construir', 'cons-truir'], ['calle', 'ca-lle'], ['muy', 'muy'], ['y', 'y'],
        ['mayor', 'ma-yor'], ['aclamad', 'a-cla-mad'], ['Aleluya', 'A-le-lu-ya'], ['Dios', 'Dios'],
    ])('%s', (p, esperado) => expect(partir(p)).toBe(esperado));
});
describe('acordes', () => {
    it('se escriben en español o en inglés y se guardan en inglés', () => {
        expect(['Sol7', 'lam', 'do/mi', 'g', 'FA#m', 'SIb', 'la-'].map(aIngles)).toEqual(['G7', 'Am', 'C/E', 'G', 'F#m', 'Bb', 'Am']);
        expect(['F#m7/C#', 'D/F#', 'Bb', 'Cmaj7', 'AmM7'].map((a) => mostrar(a, 'ES'))).toEqual(['fa#m7/do#', 'RE/FA#', 'SIb', 'DOmaj7', 'lamM7']);
        for (const a of ['F#m7/C#', 'D/F#', 'Bbm', 'AmM7', 'Ab', '(Em)', 'Cm', 'Dadd9/E'])
            expect(aIngles(mostrar(a, 'ES')), a).toBe(a);
        expect(mostrar('*palmas', 'ES')).toBe('palmas');
        expect(['G', 'Dsus4', 'C#m7(b5)', 'Do', 'Xyz', ''].map(esAcorde)).toEqual([true, true, true, false, false, false]);
    });
    it('entre paréntesis son de paso, y siguen siendo acordes', () => {
        expect(['(em)', '(Lam)', '(do/mi)', '(G7(b9))', 'C(add9)'].map(aIngles)).toEqual(['(Em)', '(Am)', '(C/E)', '(G7(b9))', 'C(add9)']);
        expect(['(Em)', '(D/F#)', '(G7(b9))', '(x2)', '()', '(Em', '(Do)'].map(esAcorde)).toEqual([true, true, true, false, false, false, false]);
        expect(['(Em)', '(D/F#)', 'C(add9)'].map((a) => mostrar(a, 'ES'))).toEqual(['(mim)', '(RE/FA#)', 'DO(add9)']);
        expect(['(Em)', '(D/F#)', 'C(add9)'].map((a) => transportar(a, 2, false))).toEqual(['(F#m)', '(E/G#)', 'D(add9)']);
        expect([dePaso('(Em)'), dePaso('C(add9)'), dePaso('(C)(D)')]).toEqual(['Em', null, null]);
        expect([alternarPaso('Em'), alternarPaso('(Em)')]).toEqual(['(Em)', 'Em']);
    });
    it('se transportan con sostenidos o bemoles según el tono', () => {
        expect(transportarTono('G', 3)).toEqual({ tono: 'Bb', bemoles: true });
        expect(transportarTono('Am', 2)).toEqual({ tono: 'Bm', bemoles: false });
        expect(transportar('D/F#', 3, true)).toBe('F/A');
        expect(acordesDelTono('G').slice(0, 5)).toEqual(['G', 'C', 'D', 'D7', 'Em']);
    });
});
describe('una línea', () => {
    const raw = 'Ve[C]nid, ben[F]ditos de mi [C]Padre';
    it('mover un acorde solo toca ese acorde', () => {
        const l = leerLinea(raw);
        expect(textoDe(l)).toBe('Venid, benditos de mi Padre');
        expect(aplicar(raw, moverAcorde(raw, 1, 7))).toBe('Ve[C]nid, [F]benditos de mi [C]Padre');
        expect(aplicar(raw, moverAcorde(raw, 0, l.letras.length))).toBe('Venid, ben[F]ditos de mi [C]Padre[C]');
        expect(moverAcorde(raw, 1, l.acordes[1].pos)).toEqual([]);
    });
    it('poner y quitar deshacen lo mismo', () => {
        const con = aplicar(raw, ponerAcorde(raw, 0, 'G'));
        expect(con).toBe('[G]Ve[C]nid, ben[F]ditos de mi [C]Padre');
        expect(aplicar(con, quitarAcorde(con, 0))).toBe(raw);
    });
    it('cambiar la letra deja los acordes en su palabra', () => {
        expect(aplicar(raw, cambiarLetra(raw, 'Venid, benditos de su Padre'))).toBe('Ve[C]nid, ben[F]ditos de su [C]Padre');
        expect(aplicar(raw, cambiarLetra(raw, 'Venid hoy, benditos de mi Padre'))).toBe('Ve[C]nid hoy, ben[F]ditos de mi [C]Padre');
        const vacia = aplicar(raw, cambiarLetra(raw, ''));
        expect(leerLinea(vacia).acordes.map((a) => a.nombre)).toEqual(['C', 'F', 'C']);
    });
    it('el marcado de segunda voz no cuenta como letra ni se pierde', () => {
        const m = '[C]<i>Que no</i> te asuste';
        const l = leerLinea(m);
        expect(textoDe(l)).toBe('Que no te asuste');
        expect(l.letras[0].estilo).toBe('i');
        expect(aplicar(m, moverAcorde(m, 0, 4))).toBe('<i>Que [C]no</i> te asuste');
    });
    it('las paradas son sílabas, acordes y el final', () => {
        expect(paradas(leerLinea('Ca[G]mino'))).toEqual([0, 2, 4, 6]);
    });
    it('la armonía se copia por sílabas y avisa si no cuadran', () => {
        expect(copiarArmonia('[C]Santo es el Se[G]ñor', 'Gloria a mi Se[D]ñor')).toEqual({ texto: '[C]Gloria a mi Se[G]ñor', dudosa: false });
        expect(copiarArmonia('[C]Santo es el Se[G]ñor', 'Gloria a mi buen Señor').texto).toBe('[C]Gloria a mi buen Se[G]ñor');
        expect(copiarArmonia('[C]Santo es el Se[G]ñor', 'Gloria a mi buen Señor').dudosa).toBe(true);
    });
});
describe('la canción', () => {
    const t = '{title: Uno}\n{key: G}\n{tag: a}\n{tag: b}\n\n[G]Hola a [D]todos\n\n{soc}\n[C]Canto\n{eoc}\n';
    it('los datos se cambian en su sitio', () => {
        expect(leerDatos(t).tag).toEqual(['a', 'b']);
        expect(aplicar(t, ponerDato(t, 'title', ['Dos']))).toBe(t.replace('Uno', 'Dos'));
        expect(aplicar(t, ponerDato(t, 'tag', ['b', 'c', 'd']))).toBe(t.replace('{tag: a}\n{tag: b}', '{tag: b}\n{tag: c}\n{tag: d}'));
        expect(aplicar(t, ponerDato(t, 'capo', ['2']))).toBe(t.replace('{tag: b}\n', '{tag: b}\n{capo: 2}\n'));
        expect(aplicar(t, ponerDato(t, 'ritmo', ['4x4']))).toContain('{meta: ritmo 4x4}\n\n');
        expect(aplicar(t, ponerDato(t, 'key', ['']))).toBe(t.replace('{key: G}\n', ''));
    });
    it('subir un tono cambia acordes y tono, y bajarlo vuelve al original', () => {
        const arriba = aplicar(t, transportarCancion(t, 2));
        expect(arriba).toContain('{key: A}');
        expect(arriba).toContain('[A]Hola a [E]todos');
        expect(aplicar(arriba, transportarCancion(arriba, -2))).toBe(t);
    });
    it('marcar y desmarcar un estribillo es ida y vuelta', () => {
        const con = aplicar(t, marcarSeccion(t, { desde: 5, hasta: 5 }, 'estribillo'));
        expect(con).toContain('{soc}\n[G]Hola a [D]todos\n{eoc}');
        expect(aplicar(con, marcarSeccion(con, { desde: 6, hasta: 6 }, null))).toBe(t);
    });
    it('mover líneas no se come la cabecera', () => {
        expect(moverLineas(t, { desde: 4, hasta: 4 }, -1)).toBeNull();
        const m = moverLineas(t, { desde: 5, hasta: 5 }, 1);
        expect(aplicar(t, m?.cambios ?? [])).toContain('{tag: b}\n\n\n[G]Hola a [D]todos\n{soc}');
    });
    it('armoniza un bloque con otro', () => {
        const s = '[C]Santo es el Se[G]ñor\n\nGloria a mi Señor\nsobra';
        const r = armonizar(s, { desde: 0, hasta: 0 }, { desde: 2, hasta: 3 });
        expect(aplicar(s, r.cambios)).toContain('[C]Gloria a mi Se[G]ñor');
        expect(r.dudosas).toEqual([3]);
    });
    it('dentro de una partitura no hay letra', () => {
        expect(clasificar(['{start_of_abc: Violín · Intro}', 'K:G', '[CEG]2 |]', '{end_of_abc}', 'hola']).map((x) => x.tipo)).toEqual(['partitura', 'verbatim', 'verbatim', 'verbatim', 'letra']);
    });
});
describe('revisar', () => {
    it('encuentra lo roto y sabe arreglarlo', () => {
        const t = '{title: X}\n{key: C}\n{soc}\n[Do]Hola [Lam]tú\n\n[C]Sigue';
        const avisos = revisar(t);
        expect(avisos.map((a) => a.texto)).toEqual(['Este estribillo no se cierra', '«Do» no parece un acorde', '«Lam» no parece un acorde']);
        let x = t;
        for (let i = 0; i < 5; i++) {
            const a = revisar(x).find((y) => y.arreglo);
            if (a?.arreglo)
                x = aplicar(x, a.arreglo.cambios);
        }
        expect(x).toContain('[C]Hola [Am]tú');
        expect(revisar(x)).toEqual([]);
    });
});
