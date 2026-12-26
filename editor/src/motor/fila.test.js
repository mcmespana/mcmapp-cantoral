import { describe, expect, it } from 'vitest';
import { avanzar, leerFila, saltarA, sonVarios, tocaAhora } from './fila';
const de = (t) => leerFila(t).acordes;
describe('leer la fila', () => {
    it('en castellano y en inglés', () => {
        expect(de('Sol Re Mim Do')).toEqual(['G', 'D', 'Em', 'C']);
        expect(de('sol re mim do')).toEqual(['G', 'D', 'Em', 'C']);
        expect(de('G D Em C')).toEqual(['G', 'D', 'Em', 'C']);
        expect(de('Fa#m7 Sib Do/Mi')).toEqual(['F#m7', 'Bb', 'C/E']);
    });
    it('con comas, barras, guiones o corchetes', () => {
        const cuatro = ['G', 'D', 'Em', 'C'];
        for (const t of ['Sol, Re, Mim, Do', '| Sol | Re | Mim | Do |', 'Sol - Re - Mim - Do', 'Sol-Re-Mim-Do', 'G-D-Em-C', '[G][D][Em][C]', '[G] [D] [Em] [C]', '(Sol Re Mim Do)', 'Sol / Re / Mim / Do', ' Sol  Re\nMim Do ', 'Sol → Re → Mim → Do']) {
            expect(de(t), t).toEqual(cuatro);
        }
    });
    it('el guion de menor sigue siendo menor', () => {
        expect(de('Re- Sol La-7 Do')).toEqual(['Dm', 'G', 'Am7', 'C']);
        expect(de('La-')).toEqual(['Am']);
    });
    it('% repite el anterior', () => {
        expect(de('Sol % Do')).toEqual(['G', 'G', 'C']);
        expect(de('% Do')).toEqual(['C']);
    });
    it('un acorde con paréntesis no se rompe', () => {
        expect(de('C(add9) G7(b9)')).toEqual(['C(add9)', 'G7(b9)']);
    });
    it('uno solo entre paréntesis es de paso', () => {
        expect(de('Sol (Re) Mim')).toEqual(['G', '(D)', 'Em']);
        expect(de('[(Em)][C]')).toEqual(['(Em)', 'C']);
        expect(sonVarios('(Sol)')).toBe(false);
    });
    it('dice lo que no entiende', () => {
        expect(leerFila('Sol hola Do')).toEqual({ acordes: ['G', 'C'], raros: ['hola'] });
        expect(leerFila('')).toEqual({ acordes: [], raros: [] });
    });
    it('uno solo no es una fila', () => {
        expect(sonVarios('Sol')).toBe(false);
        expect(sonVarios(' Do/Mi ')).toBe(false);
        expect(sonVarios('Re-')).toBe(false);
        expect(sonVarios('Sol Re')).toBe(true);
        expect(sonVarios('Sol hola')).toBe(true);
    });
});
it('da la vuelta al llegar al final', () => {
    let f = { acordes: ['G', 'D', 'Em'], i: 0 };
    const puestos = Array.from({ length: 7 }, () => {
        const a = tocaAhora(f);
        f = avanzar(f);
        return a;
    });
    expect(puestos).toEqual(['G', 'D', 'Em', 'G', 'D', 'Em', 'G']);
    expect(saltarA(f, -1).i).toBe(2);
});
