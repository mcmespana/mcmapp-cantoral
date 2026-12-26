import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dato } from './cancion';
import { alGuardar, barra, leerPartituras, normalizar, ponerPartitura, quitarPartitura, quitarUltima, revisarTono, suena, tocar } from './partituras';
const songs = join(__dirname, '..', '..', '..', 'songs');
const todas = readdirSync(songs, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(songs, d.name)).filter((f) => f.endsWith('.cho')).map((f) => readFileSync(join(songs, d.name, f), 'utf8')));
const cancion = '{title: X}\n{key: C}\n\n[C]Uno [F]dos\n[G]tres [C]cuatro\n';
describe('partituras', () => {
    it('ponerla donde estaba no cambia nada', () => {
        const con = todas.filter((t) => leerPartituras(t).length);
        expect(con.length).toBeGreaterThan(0);
        for (const t of con)
            for (const p of leerPartituras(t))
                if (!/label\s*=/.test(t.split('\n')[p.desde]))
                    expect(ponerPartitura(t, p.etiqueta, p.abc, 'igual', 0, p)).toBe(t);
    });
    it('se pone en su sitio y se quita sin dejar rastro', () => {
        const intro = ponerPartitura(cancion, 'Violín · Intro', 'X:1\nK:C\nC', 'intro');
        expect(intro.split('\n').slice(3, 9)).toEqual(['{start_of_abc: Violín · Intro}', 'X:1', 'K:C', 'C', '{end_of_abc}', '[C]Uno [F]dos']);
        for (const s of ['intro', 'puente', 'final']) {
            const t = ponerPartitura(cancion, 'A', 'X:1\nK:C\nC', s, 4);
            expect(quitarPartitura(t, leerPartituras(t)[0]).trimEnd()).toBe(cancion.trimEnd());
        }
        const p = leerPartituras(intro)[0];
        expect(ponerPartitura(intro, 'A', 'K:C\nD', 'puente', 9, p).split('\n').slice(3, 6)).toEqual(['[C]Uno [F]dos', '{start_of_abc: A}', 'K:C']);
    });
    it('el tono: lo que suena, trompeta y armadura', () => {
        const abc = (k, n) => `X:1\nL:1/8\nK:${k}\n${n}`;
        expect(revisarTono(abc('C', 'CDEF GABc'), 'C', 0, cancion)).toMatchObject({ bien: true, arreglo: 0 });
        expect(revisarTono(abc('D', 'DEFG ABcd'), 'C', 2, cancion)).toMatchObject({ bien: false, que: 'transportar', arreglo: -2, escrita: 'Re', esperada: 'Do' });
        expect(revisarTono(abc('D', 'C=FG =c'), 'C', 0, cancion)?.que).toBe('armadura');
        expect(suena(abc('D', 'D'), 'C', 2, 0)).toBe(true);
        expect(suena(abc('Am', 'A'), 'C', 2, 0)).toBe(false);
        expect([alGuardar(true, 2, 0), alGuardar(false, 2, -2), alGuardar(true, 7, 0)]).toEqual([-2, -2, 5]);
        for (const t of todas)
            for (const p of leerPartituras(t))
                expect(() => revisarTono(p.abc, dato(t, 'key'), 0, t)).not.toThrow();
    });
    it('el teclado escribe con la armadura y cierra el compás', () => {
        let a = normalizar('M:4/4\nL:1/8', 'G');
        expect(a).toBe('X:1\nM:4/4\nL:1/8\nK:G');
        for (const [n, d] of [[66, 1 / 4], [65, 1 / 4], [67, 1 / 8], [69, 1 / 8], [null, 1 / 4]])
            a = tocar(a, n, d);
        expect(a.split('\n').at(-1)).toBe('F2 =F2 GA z2 |');
        expect(quitarUltima(a).split('\n').at(-1)).toBe('F2 =F2 GA');
        expect(barra('K:C\nC')).toBe('K:C\nC |');
        expect(tocar('L:1/8\nK:Dm', 61, 1 / 4)).toBe('L:1/8\nK:Dm\n^C2');
        expect(tocar('L:1/8\nK:F', 72, 3 / 8)).toBe('L:1/8\nK:F\nc3');
    });
});
