import { describe, expect, it } from 'vitest';
import { borrarBloque, clasificar, esBloqueEntero, moverBloque, pegarTras } from './cancion';
import { acordesDe, aEscrito, correrAcordes, deEscrito, juntarVersos, partirVerso, pegarEnVerso, ponerBien, ponerBienTexto, sinAcordes } from './escribir';
import { cambiarLetra } from './linea';
import { aplicar } from './util';
const CANCION = '{title: x}\n\n{soc}\n[G]uno\n{eoc}\n\n[C]dos\n[D]tres\n\n[Em]cuatro';
describe('acordes escritos deprisa', () => {
    it('en minúscula o en castellano se ponen bien', () => {
        expect(['(em)', 'em', 'am7/g', 'c#m', 'bb7', 'dsus4', 'Lam', 'do', 'gmaj7', 'f#m7(b5)'].map(ponerBien)).toEqual(['(Em)', 'Em', 'Am7/G', 'C#m', 'Bb7', 'Dsus4', 'Am', 'C', 'Gmaj7', 'F#m7(b5)']);
    });
    it('lo que no es un acorde no se toca', () => {
        for (const x of ['silencio', '*palmas', 'coro', 'solo', 'Em', '(Em)', 'G7(b9)', 'N.C.', 'bis'])
            expect(ponerBien(x)).toBe(x);
    });
    it('en un texto entero, sin entrar en las partituras', () => {
        expect(ponerBienTexto('[em]hola [g]tú\n{start_of_abc}\n[ce]\n{end_of_abc}')).toBe('[Em]hola [G]tú\n{start_of_abc}\n[ce]\n{end_of_abc}');
    });
    it('escrito con corchetes va y vuelve igual', () => {
        const l = ['{soc}', '[G]Ven [Am7/G]a [*palmas]can[raro]tar [Do]ya', '{eoc}'];
        for (const n of ['ES', 'EN'])
            expect(deEscrito(aEscrito(l, n), l, n)).toBe(l.join('\n'));
        expect(aEscrito(['[G]Ven [Em]a'], 'ES')).toBe('[SOL]Ven [mim]a');
        expect(deEscrito('[sol]Ven [em]a [Re7]ti', ['[G]Ven'], 'ES')).toBe('[G]Ven [Em]a [D7]ti');
    });
});
describe('partir, juntar y pegar', () => {
    it('cada acorde se va con su letra', () => {
        expect(partirVerso('[G]Ven a cele[D]brar la [Em]vida', 18)).toEqual(['[G]Ven a cele[D]brar la', '[Em]vida']);
        expect(partirVerso('[G]Ven a cele[D]brar', 6)).toEqual(['[G]Ven a', 'cele[D]brar']);
        expect(partirVerso('[G]Ven <i>a cele[D]brar</i>', 6)).toEqual(['[G]Ven <i>a </i>', '<i>cele[D]brar</i>']);
        expect(juntarVersos('[G]Ven a', 'cele[D]brar')).toBe('[G]Ven a cele[D]brar');
    });
    it('varias líneas dentro de un verso', () => {
        expect(pegarEnVerso('[G]Hola', 'Hola', 0, 4, 'uno [em]dos\r\ntres [C]cuatro\n')).toEqual(['uno [Em]dos', 'tres [C]cuatro']);
        expect(pegarEnVerso('[G]Hola [C]tú', 'Hola tú', 4, 4, ' a\nb')).toEqual(['[G]Hola a', 'b [C]tú']);
        expect(pegarEnVerso('[G]Hola [C]tú', 'Hola tú', 5, 5, '[d]y ')).toEqual(['[G]Hola [D]y[C]tú']);
    });
    it('una sección se pega detrás de la estrofa, y unos versos donde se está', () => {
        const p = (tras, l, e = false) => aplicar(CANCION, pegarTras(CANCION, tras, l, e).cambios).split('\n').slice(5).join('|');
        expect(p(6, ['{soc}', 'a', '{eoc}'])).toBe('|[C]dos|[D]tres||{soc}|a|{eoc}||[Em]cuatro');
        expect(p(6, ['a', 'b'], true)).toBe('|[C]dos|[D]tres||a|b||[Em]cuatro');
        expect(p(6, ['a', 'b'])).toBe('|[C]dos|a|b|[D]tres||[Em]cuatro');
        expect(p(9, ['{title: y}', '', 'a', '', 'b'])).toBe('|[C]dos|[D]tres||[Em]cuatro||a||b');
    });
});
describe('bloques enteros', () => {
    const tipos = clasificar(CANCION.split('\n'));
    it('saltan por encima del de al lado', () => {
        expect(esBloqueEntero(tipos, { desde: 6, hasta: 7 })).toBe(true);
        expect(esBloqueEntero(tipos, { desde: 6, hasta: 6 })).toBe(false);
        const m = moverBloque(CANCION, { desde: 2, hasta: 4 }, 1);
        expect(aplicar(CANCION, m?.cambios ?? [])).toBe('{title: x}\n\n[C]dos\n[D]tres\n\n{soc}\n[G]uno\n{eoc}\n\n[Em]cuatro');
        expect(m?.rango).toEqual({ desde: 5, hasta: 7 });
        const s = moverBloque(CANCION, { desde: 9, hasta: 9 }, -1);
        expect(aplicar(CANCION, s?.cambios ?? [])).toBe('{title: x}\n\n{soc}\n[G]uno\n{eoc}\n\n[Em]cuatro\n\n[C]dos\n[D]tres');
        expect(s?.rango).toEqual({ desde: 6, hasta: 6 });
        expect(moverBloque(CANCION, { desde: 2, hasta: 4 }, -1)).toBe(null);
    });
    it('al quitarlos no quedan dos blancos', () => {
        expect(aplicar(CANCION, borrarBloque(CANCION, { desde: 6, hasta: 7 }))).toBe('{title: x}\n\n{soc}\n[G]uno\n{eoc}\n\n[Em]cuatro');
        expect(aplicar(CANCION, borrarBloque(CANCION, { desde: 9, hasta: 9 })).endsWith('[D]tres')).toBe(true);
    });
});
describe('muchos acordes a la vez', () => {
    const raw = '[G]Ven a cele[D]brar la [Em]vida';
    it('todos una sílaba, ida y vuelta', () => {
        const d = correrAcordes(raw, 1);
        expect(d).toBe('Ven [G]a celebrar [D]la vi[Em]da');
        expect(correrAcordes(d, -1)).toBe(raw);
    });
    it('en el borde se quedan, sin amontonarse ni perderse', () => {
        expect(correrAcordes('[G]Ven [D]a mí', -1)).toBe('[G]Ven [D]a mí');
        expect(acordesDe([correrAcordes('uno[C][G]', 1)])).toEqual(['C', 'G']);
    });
    it('fuera los acordes, no las notas', () => {
        expect(sinAcordes('[G]Ven [*palmas]a [D]mí')).toBe('Ven [*palmas]a mí');
        expect(acordesDe(['[G]Ven [*palmas]a [D]mí', '[C]ya'])).toEqual(['G', 'D', 'C']);
    });
});
describe('otra letra con los mismos acordes', () => {
    const cambia = (raw, n) => aplicar(raw, cambiarLetra(raw, n));
    it('el acorde cae al principio de una sílaba', () => {
        expect(cambia('[G]Cuando llega la ma[D]ñana', 'Cuando sale el sol')).toBe('[G]Cuando sale el [D]sol');
        expect(cambia('[G]Cuando llega la ma[D]ñana', 'Cuando llega la alegría')).toBe('[G]Cuando llega la a[D]legría');
    });
    it('lo que se mete delante de un acorde', () => {
        expect(cambia('[G]vida [C]mía', 'la vida mía')).toBe('la [G]vida [C]mía');
        expect(cambia('[G]vida [C]mía', '¡vida mía')).toBe('[G]¡vida [C]mía');
        expect(cambia('[G]vida [C]mía', 'vida muy mía')).toBe('[G]vida muy [C]mía');
        expect(cambia('[G]', 'vida')).toBe('[G]vida');
    });
    it('tocar dos sitios a la vez no descoloca lo de en medio', () => {
        expect(cambia('Ven [G]pronto a mi [D]casa', 'Ven tú muy pronto a mi mesa')).toBe('Ven tú muy [G]pronto a mi [D]mesa');
    });
});
