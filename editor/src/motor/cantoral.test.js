/** Las 324 canciones de verdad: nada se pierde al abrirlas ni al tocarlas. */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { paraLaApp } from './app';
import { clasificar, ponerDato, leerDatos } from './cancion';
import { aEscrito, correrAcordes, deEscrito, juntarVersos, partirVerso, ponerBienTexto, sinAcordes } from './escribir';
import { cambiarLetra, leerLinea, moverAcorde, ponerAcorde, quitarAcorde, textoDe } from './linea';
import { aplicar } from './util';
const repo = join(import.meta.dirname, '..', '..', '..');
const canciones = readdirSync(join(repo, 'songs'), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(join(repo, 'songs', d.name)).filter((f) => f.endsWith('.cho')).map((f) => join(repo, 'songs', d.name, f)))
    .map((ruta) => ({ ruta, texto: readFileSync(ruta, 'utf8') }));
const versos = canciones.flatMap(({ ruta, texto }) => {
    const l = texto.split('\n');
    return clasificar(l).flatMap((t, i) => (t.tipo === 'letra' ? [{ ruta, raw: l[i] }] : []));
});
describe('el cantoral entero', () => {
    it('se encuentran las canciones', () => {
        expect(canciones.length).toBeGreaterThan(300);
        expect(versos.length).toBeGreaterThan(5000);
    });
    it('cada verso se puede reconstruir desde sus piezas', () => {
        for (const { ruta, raw } of versos) {
            const l = leerLinea(raw);
            const piezas = [
                ...l.letras.map((x) => ({ at: x.at, s: x.ch })),
                ...l.acordes.map((a) => ({ at: a.from, s: `[${a.nombre}]` })),
            ].sort((a, b) => a.at - b.at);
            expect(piezas.map((p) => p.s).join(''), ruta).toBe(raw.replace(/<\/?[iub]>/gi, ''));
            for (const p of piezas)
                expect(raw.startsWith(p.s, p.at), ruta).toBe(true);
        }
    });
    it('poner y quitar un acorde deja el verso como estaba, en cualquier letra', () => {
        for (const { ruta, raw } of versos) {
            const n = leerLinea(raw).letras.length;
            for (let p = 0; p <= n; p += 5) {
                const con = aplicar(raw, ponerAcorde(raw, p, 'Z9'));
                const i = leerLinea(con).acordes.findIndex((a) => a.nombre === 'Z9');
                expect(aplicar(con, quitarAcorde(con, i)), ruta).toBe(raw);
            }
        }
    });
    it('mover un acorde nunca cambia la letra ni pierde acordes', () => {
        for (const { ruta, raw } of versos) {
            const l = leerLinea(raw);
            l.acordes.forEach((_, i) => {
                const r = leerLinea(aplicar(raw, moverAcorde(raw, i, Math.floor(l.letras.length / 2))));
                expect(textoDe(r), ruta).toBe(textoDe(l));
                expect(r.acordes.map((a) => a.nombre).sort(), ruta).toEqual(l.acordes.map((a) => a.nombre).sort());
            });
        }
    });
    it('cambiar una palabra de la letra conserva todos los acordes', () => {
        for (const { ruta, raw } of versos) {
            const l = leerLinea(raw);
            const nueva = textoDe(l).replace(/\p{L}+/u, 'Palabra').replace(/[[\]{}]/g, ' ');
            const r = leerLinea(aplicar(raw, cambiarLetra(raw, nueva)));
            expect(textoDe(r), ruta).toBe(nueva);
            expect(r.acordes.map((a) => a.nombre), ruta).toEqual(l.acordes.map((a) => a.nombre));
        }
    });
    it('escribirla con corchetes y no cambiar nada la deja igual', () => {
        for (const { ruta, texto } of canciones) {
            const l = texto.split('\n').map((x) => x.trimEnd());
            for (const n of ['ES', 'EN'])
                expect(deEscrito(aEscrito(l, n), l, n), ruta).toBe(l.join('\n'));
        }
    });
    it('poner bien los acordes no toca los que ya lo están', () => {
        // Las que cambian son erratas de verdad, no acordes que ya se entendían.
        const tocadas = canciones.filter(({ texto }) => ponerBienTexto(texto) !== texto).map(({ ruta }) => ruta.split('/').at(-1));
        expect(tocadas.length, tocadas.join(', ')).toBeLessThanOrEqual(3);
    });
    it('partir, juntar y correr los acordes no pierden letra ni acordes', () => {
        const nombres = (raw) => leerLinea(raw).acordes.map((a) => a.nombre);
        const letra = (raw) => textoDe(leerLinea(raw)).replace(/\s+/g, '');
        for (const { ruta, raw } of versos) {
            const l = leerLinea(raw);
            const medio = Math.floor(l.letras.length / 2);
            const [a, b] = partirVerso(raw, medio);
            expect(letra(a) + letra(b), ruta).toBe(letra(raw));
            expect([...nombres(a), ...nombres(b)], ruta).toEqual(nombres(raw));
            expect(letra(juntarVersos(a, b)), ruta).toBe(letra(raw));
            for (const d of [-1, 1]) {
                const c = correrAcordes(raw, d);
                expect(textoDe(leerLinea(c)), ruta).toBe(textoDe(l));
                expect(nombres(c), ruta).toEqual(nombres(raw));
            }
            expect(textoDe(leerLinea(sinAcordes(raw))), ruta).toBe(textoDe(l));
        }
    });
    it('volver a poner los mismos datos no toca nada', () => {
        for (const { ruta, texto } of canciones) {
            for (const [n, v] of Object.entries(leerDatos(texto)))
                expect(ponerDato(texto, n, v), `${ruta} ${n}`).toEqual([]);
        }
    });
    it('las apps reciben lo mismo que hoy genera el cantoral', () => {
        const py = `
import json,sys
sys.path.insert(0,'scripts')
import chordpro as cp
out=[]
for r in json.load(sys.stdin):
    t=cp.nl(open(r,encoding='utf-8').read())
    out.append([cp.content_for_app(t), cp.review_to_app(cp.strip_media(t))])
print(json.dumps(out))`;
        const res = JSON.parse(execFileSync('python3', ['-c', py], { cwd: repo, input: JSON.stringify(canciones.map((c) => c.ruta)), maxBuffer: 1e8 }).toString());
        canciones.forEach(({ ruta, texto }, i) => {
            expect(paraLaApp(texto, 'mcmapp').cuerpo.trimEnd(), ruta).toBe(res[i][0].trimEnd());
            expect(paraLaApp(texto, 'cantoral').cuerpo.trimEnd(), ruta).toBe(res[i][1].trimEnd());
        });
    });
});
