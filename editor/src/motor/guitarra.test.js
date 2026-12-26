import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cuerda, desdeAqui, digitar, guion, rasgueos } from './guitarra';
import { notasDe } from './sonido';
const raiz = join(import.meta.dirname, '..', '..', '..', 'songs');
const canciones = readdirSync(raiz, { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(raiz, d.name)).filter((f) => f.endsWith('.cho')).map((f) => ({ f, texto: readFileSync(join(raiz, d.name, f), 'utf8') })));
const aire = [40, 45, 50, 55, 59, 64];
const trastes = (a) => digitar(a).map((n, c) => (n === null ? 'x' : n - aire[c])).join('');
describe('la mano izquierda', () => {
    it('los de siempre, como se ponen siempre', () => {
        expect({ C: trastes('C'), D: trastes('D'), Em: trastes('Em'), E: trastes('E'), Am: trastes('Am'), A: trastes('A'), Dm: trastes('Dm'), C7: trastes('C7'), Am7: trastes('Am7'), Cmaj7: trastes('Cmaj7'), E7: trastes('E7'), D7: trastes('D7') })
            .toEqual({ C: 'x32010', D: 'xx0232', Em: '022000', E: '022100', Am: 'x02210', A: 'x02220', Dm: 'xx0231', C7: 'x32310', Am7: 'x02010', Cmaj7: 'x32000', E7: '020100', D7: 'xx0212' });
        expect(trastes('G')).toBe('320003');
    });
    it('en todo el cantoral: las notas del acorde, ninguna de más y el bajo abajo', () => {
        const todos = new Set(canciones.flatMap(({ texto }) => [...texto.matchAll(/\[(\(?[A-G][^\]*]*)\]/g)].map((m) => m[1])));
        expect(todos.size).toBeGreaterThan(50);
        for (const a of todos) {
            const suyas = new Set(notasDe(a).map((n) => n % 12));
            if (!suyas.size)
                continue;
            const suenan = digitar(a).filter((n) => n !== null);
            expect(suenan.length, a).toBeGreaterThanOrEqual(3);
            for (const n of suenan)
                expect(suyas.has(n % 12), a).toBe(true);
            expect(suenan[0] % 12, a).toBe(notasDe(a)[0] % 12);
            // La única que se puede dejar fuera es la quinta, como hace cualquiera al poner Do7.
            const raiz = notasDe(a)[1] % 12;
            const faltan = [...suyas].filter((n) => !suenan.some((x) => x % 12 === n)).map((n) => (n - raiz + 12) % 12);
            expect(faltan.every((n) => n === 7), `${a} ${trastes(a)}`).toBe(true);
        }
    });
    it('la cejilla lo sube todo, y lo que no es un acorde calla', () => {
        expect(digitar('C', 2)).toEqual(digitar('C').map((n) => n && n + 2));
        expect(digitar('(Em)')).toEqual(digitar('Em'));
        expect(digitar('hola')).toEqual([null, null, null, null, null, null]);
    });
});
const CANCION = `{title: Prueba}
{soc}
[C]Alabaré, ala[G]baré
[Am]alabaré a mi Se[F]ñor
{eoc}

[C]Juan vio el número [G]de los redimidos
[Am]y todos alababan [F]al Señor

{chorus}

Esta estrofa aún no tiene acordes`;
describe('cuándo cambia cada acorde', () => {
    const g = guion(CANCION);
    it('van en orden, con el estribillo donde se repite', () => {
        expect(g?.golpes.map((x) => x.acorde).join(' ')).toBe('C G Am F C G Am F C G Am F');
        expect(g?.golpes.map((x) => x.linea)).toEqual([2, 2, 3, 3, 6, 6, 7, 7, 2, 2, 3, 3]);
        expect(g?.golpes.map((x) => x.i)).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    });
    it('sin huecos ni golpes encima de otros', () => {
        let en = 0;
        for (const x of g?.golpes ?? []) {
            expect(x.en).toBe(en);
            expect(x.dura).toBeGreaterThanOrEqual(1);
            en += x.dura;
        }
        expect(g?.pulsos).toBe(en);
    });
    it('solo un trozo, o desde donde se está', () => {
        expect(guion(CANCION, { desde: 6, hasta: 7 })?.golpes.map((x) => x.acorde)).toEqual(['C', 'G', 'Am', 'F']);
        expect(guion(CANCION, { desde: 11, hasta: 11 })).toBeNull();
        expect(guion('{title: Nada}\nSolo letra')).toBeNull();
        if (!g)
            return;
        expect(desdeAqui(g, 3, 1)).toBe(3);
        expect(desdeAqui(g, 5)).toBe(4);
        expect(desdeAqui(g, 11)).toBe(0);
    });
    it('una entrada solo de acordes va a compás', () => {
        expect(guion('[C] [G] [Am] [F]\n[C]Una letra que se canta [G]despacio')?.golpes.slice(0, 4).map((x) => x.dura)).toEqual([4, 4, 4, 4]);
    });
    it('las notas al músico no son acordes', () => {
        expect(guion('[*palmas][C]Una letra [G]cualquiera')?.golpes.map((x) => [x.acorde, x.i])).toEqual([['C', 1], ['G', 2]]);
    });
    it('en todo el cantoral, un pulso y un largo razonables', () => {
        for (const { f, texto } of canciones) {
            const x = guion(texto);
            if (!x)
                continue;
            expect(x.segundos, f).toBeGreaterThanOrEqual(0.42);
            expect(x.segundos, f).toBeLessThanOrEqual(0.72);
            expect(x.pulsos * x.segundos, f).toBeLessThan(1500);
            const r = rasgueos(x);
            expect(r.length, f).toBeGreaterThanOrEqual(x.golpes.length);
            for (let k = 1; k < r.length; k++)
                expect(r[k].en, f).toBeGreaterThan(r[k - 1].en);
        }
    });
});
describe('una cuerda', () => {
    const hz = 44100;
    /** El tono, por dónde se parece más la onda a sí misma (con decimales). */
    const tono = (x, cerca) => {
        const a = Math.round(hz * 0.3);
        const largo = 4096;
        const p0 = Math.round(hz / cerca);
        const parecido = (d) => {
            let s = 0;
            for (let i = 0; i < largo; i++)
                s += x[a + i] * x[a + i + d];
            return s;
        };
        let d = p0;
        for (let k = Math.floor(p0 * 0.94); k <= Math.ceil(p0 * 1.06); k++)
            if (parecido(k) > parecido(d))
                d = k;
        const [l, c, r] = [parecido(d - 1), parecido(d), parecido(d + 1)];
        return hz / (d + (l - r) / (2 * (l - 2 * c + r)));
    };
    it('afinada, se apaga sola y no satura', () => {
        for (const m of [40, 45, 50, 55, 59, 64, 69, 74]) {
            const x = cuerda(m, hz, 1.5);
            const bien = 440 * 2 ** ((m - 69) / 12);
            expect(Math.abs(1200 * Math.log2(tono(x, bien) / bien)), `nota ${m}`).toBeLessThan(6);
            const fuerza = (de) => Math.hypot(...x.slice(de * hz, de * hz + 2000));
            expect(fuerza(1)).toBeLessThan(fuerza(0.02) * 0.7);
            expect(fuerza(0.5)).toBeGreaterThan(0);
            expect(x.every((v) => Math.abs(v) <= 0.81)).toBe(true);
        }
    });
});
