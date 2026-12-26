/**
 * Varias personas a la vez con un servidor de mentira que hace lo mismo que
 * `scripts/admin/mesa.py` (el de verdad se prueba en `test_mesa.py`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Almacen, claveDe } from './almacen';
import { colocar, crear, moverACategoria, numerar, numeroLibre, SIN_RESERVAS } from './motor/catalogo';
import { arrastran } from './motor/publicar';
const A = 'songs/A. Entrada/';
const N = 'songs/N. Navidad/';
const cancion = (t) => `{title: ${t}}\n{key: G}\n\n[G]Hola uno\n[C]Hola dos\n[D]Hola tres\n[G]Hola cuatro\n`;
const inicio = () => [
    ['songs/indice.json', JSON.stringify({ entrada: { categoryTitle: 'A. Entrada', order: 1 }, navidad: { categoryTitle: 'N. Navidad', order: 2 } })],
    ['songs/tags.json', '{}'],
    ...['uno', 'dos', 'tres', 'cuatro', 'cinco'].map((t, i) => [`${A}0${i + 1}.${t}.cho`, cancion(t)]),
    ...['himno', 'noche'].map((t, i) => [`${N}0${i + 1}.${t}.cho`, cancion(t)]),
];
class Servidor {
    archivos = new Map(inicio().map(([p, texto]) => [p, { texto, de: 1 }]));
    borradores = new Map();
    foto = 1;
    rev = 0;
    publicado = (p) => this.archivos.get(p)?.texto ?? null;
    novedades(foto, rev) {
        const out = { foto: String(this.foto), rev: this.rev };
        if (foto === out.foto && rev === this.rev)
            return out;
        if (foto !== out.foto)
            out.archivos = Object.fromEntries([...this.archivos].filter(([, a]) => a.de > Number(foto) && (Number(foto) > 0 || a.texto !== null)).map(([p, a]) => [p, a.texto]));
        out.borradores = [...this.borradores].filter(([, b]) => b.rev > rev).map(([clave, b]) => ({
            clave, path: b.path, de: b.de ?? null, quienes: b.quienes,
            ...(b.antes !== null && b.antes === this.publicado(clave) ? {} : { antes: b.antes }), ...(b.despues === b.antes ? { igual: true } : { texto: b.despues }),
        }));
        out.hay = [...this.borradores.keys()];
        out.propuestas = [];
        return out;
    }
    /** Alguien lo cambia a mano en GitHub. */
    github(cambios) {
        this.foto++;
        for (const [p, texto] of Object.entries(cambios))
            this.archivos.set(p, { texto, de: this.foto });
    }
    atiende(quien, ruta, b) {
        if (ruta.endsWith('estado'))
            return Response.json({ modo: 'servidor', nube: true, ia: false, comparte: true, ...this.novedades('', -1) });
        if (ruta.endsWith('latido'))
            return Response.json({ novedades: this.novedades(b.foto, b.rev) });
        if (b.foto !== String(this.foto) || b.rev !== this.rev)
            return Response.json({ error: 'x', novedades: this.novedades(b.foto, b.rev) }, { status: 409 });
        this.rev++;
        if (ruta.endsWith('guardar')) {
            const quienes = {};
            for (const c of b.pon) {
                const antes = this.borradores.get(claveDe(c))?.quienes ?? [];
                quienes[claveDe(c)] = [...antes.filter((q) => q.id !== quien), { id: quien, nombre: quien }];
            }
            for (const k of [...b.quita, ...Object.keys(quienes)])
                this.borradores.delete(k);
            for (const c of b.pon)
                this.borradores.set(claveDe(c), { ...c, rev: this.rev, quienes: quienes[claveDe(c)] });
            return Response.json({ rev: this.rev, quienes });
        }
        const van = [...this.borradores].filter(([k]) => b.claves.includes(k));
        for (const [k, c] of van)
            if (this.publicado(k) !== c.antes)
                return Response.json({ error: `${k} ha cambiado` }, { status: 409 });
        this.foto++;
        for (const [k, c] of van)
            if (c.antes !== null)
                this.archivos.set(k, { texto: null, de: this.foto });
        for (const [k, c] of van) {
            if (c.despues !== null)
                this.archivos.set(c.path, { texto: c.despues, de: this.foto });
            this.borradores.delete(k);
        }
        return Response.json({ novedades: this.novedades(b.foto, b.rev), envio: null });
    }
}
let s;
let turno = '';
let caido = false;
/** Llega y se hace, pero la respuesta no vuelve hasta que se suelta. */
let retiene = null;
/** Cada uno en su navegador: lo que llama va con su nombre. */
const como = (quien, f) => { turno = quien; return f(); };
async function entra() {
    const a = new Almacen();
    await a.abrir();
    return a;
}
const guarda = (a) => a.enFila(() => a.guardar(true));
const late = async (a) => a.enFila(async () => {
    const r = await fetch('/api/editor/latido', { body: JSON.stringify(a.desde) });
    return a.recibir((await r.json()).novedades);
});
const canciones = (a) => [...a.actual].sort(([x], [y]) => (x < y ? -1 : 1));
const cambia = (a, p, de, por) => a.escribir(p, a.leer(p).replace(de, por));
beforeEach(() => {
    vi.useFakeTimers();
    s = new Servidor();
    caido = false;
    retiene = null;
    const guardado = new Map();
    const mio = () => guardado.get(turno) ?? guardado.set(turno, new Map()).get(turno);
    vi.stubGlobal('localStorage', { getItem: (k) => mio().get(k) ?? null, setItem: (k, v) => mio().set(k, v), removeItem: (k) => mio().delete(k) });
    vi.stubGlobal('fetch', async (ruta, o) => {
        if (caido)
            throw new TypeError('sin red');
        const r = s.atiende(turno, ruta, JSON.parse(o.body ?? '{}'));
        if (ruta.endsWith('guardar'))
            await retiene;
        return r;
    });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('editar entre varios', () => {
    it('lo de uno lo ve el otro sin publicar, y se sabe de quién es', async () => {
        const [ana, leo] = [await como('ana', entra), await como('leo', entra)];
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Hola Ana');
        ana.aplicar(numerar(ana.cat, `${A}02.dos.cho`, 9));
        await como('ana', () => guarda(ana));
        expect(ana.guardado).toBe('si');
        cambia(leo, `${A}01.uno.cho`, 'Hola cuatro', 'Hola Leo');
        await como('leo', () => guarda(leo));
        await como('ana', () => late(ana));
        expect(canciones(ana)).toEqual(canciones(leo));
        expect(ana.leer(`${A}01.uno.cho`)).toMatch(/Hola Ana[^]*Hola Leo/);
        expect(ana.pendientes().map((p) => [p.path.slice(A.length), p.de?.slice(A.length), p.quienes.map((q) => q.id)])).toEqual([['01.uno.cho', undefined, ['ana', 'leo']], ['09.dos.cho', '02.dos.cho', ['ana']]]);
        expect(s.publicado(`${A}01.uno.cho`)).toBe(cancion('uno'));
        expect([ana.publicada(`${A}09.dos.cho`), ana.origen(`${A}09.dos.cho`)]).toEqual([cancion('dos'), `${A}02.dos.cho`]);
    });
    it('si los dos cambian lo mismo se decide, y lo demás se guarda', async () => {
        const [ana, leo] = [await como('ana', entra), await como('leo', entra)];
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Adiós');
        await como('ana', () => guarda(ana));
        cambia(leo, `${A}01.uno.cho`, 'Hola uno', 'Hasta luego');
        cambia(leo, `${A}02.dos.cho`, 'Hola uno', 'Otra');
        await como('leo', () => guarda(leo));
        expect(leo.pendientes().filter((p) => p.choque).map((p) => p.path)).toEqual([`${A}01.uno.cho`]);
        expect([leo.guardado, s.borradores.get(`${A}01.uno.cho`)?.despues?.includes('Adiós'), s.borradores.get(`${A}02.dos.cho`)?.despues?.includes('Otra')]).toEqual(['no', true, true]);
        await expect(como('leo', () => leo.publicarGuardado('x', [`${A}01.uno.cho`]))).rejects.toThrow('elige');
        leo.decidir(`${A}01.uno.cho`, 0, 'mio');
        await como('leo', () => guarda(leo));
        await como('ana', () => late(ana));
        expect([leo.guardado, ana.leer(`${A}01.uno.cho`)?.includes('Hasta luego')]).toEqual(['si', true]);
    });
    it('publicar una parte deja lo demás guardado, y se puede deshacer después', async () => {
        const [ana, leo] = [await como('ana', entra), await como('leo', entra)];
        ana.aplicar(colocar(ana.cat, `${A}05.cinco.cho`, 4));
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Hola Ana');
        await como('ana', () => ana.publicarGuardado('x', [`${A}01.uno.cho`]));
        expect(s.publicado(`${A}01.uno.cho`)).toContain('Hola Ana');
        expect(ana.pendientes().map((p) => p.path.slice(A.length))).toEqual(['04.cinco.cho', '05.cuatro.cho']);
        await como('leo', () => late(leo));
        expect([canciones(leo), leo.pendientes().length]).toEqual([canciones(ana), 2]);
        ana.deshacer();
        await como('ana', () => guarda(ana));
        expect([ana.pendientes(), s.borradores.size]).toEqual([[], 0]);
    });
    it('sin red no se pierde nada, ni al recargar', async () => {
        const ana = await como('ana', entra);
        caido = true;
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Hola Ana');
        ana.aplicar(numerar(ana.cat, `${A}01.uno.cho`, 2));
        await expect(como('ana', () => guarda(ana))).rejects.toThrow('conexión');
        expect(ana.guardado).toBe('no');
        ana.persistir();
        caido = false;
        const otra = await como('ana', entra);
        expect(canciones(otra)).toEqual(canciones(ana));
        await como('ana', () => guarda(otra));
        expect([...s.borradores.keys()].sort()).toEqual([`${A}01.uno.cho`, `${A}02.dos.cho`]);
    });
    it('recargar mientras se guarda no choca con uno mismo', async () => {
        const ana = await como('ana', entra);
        turno = 'ana';
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Primero');
        ana.aplicar(numerar(ana.cat, `${A}02.dos.cho`, 9));
        let soltar = () => { };
        retiene = new Promise((f) => { soltar = f; });
        const va = guarda(ana);
        await vi.waitUntil(() => s.rev === 1);
        // Ha llegado, y la pestaña se cierra antes de saberlo.
        cambia(ana, `${A}01.uno.cho`, 'Primero', 'Primero y más');
        cambia(ana, `${A}09.dos.cho`, 'Hola uno', 'También');
        ana.persistir();
        const otra = await como('ana', entra);
        expect(otra.pendientes().filter((p) => p.choque)).toEqual([]);
        expect([otra.leer(`${A}01.uno.cho`)?.includes('Primero y más'), otra.leer(`${A}09.dos.cho`)?.includes('También')]).toEqual([true, true]);
        soltar();
        await va;
    });
    it('lo que se escribe mientras se guarda sigue pendiente y sale después', async () => {
        const ana = await como('ana', entra);
        turno = 'ana';
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Primero');
        const va = guarda(ana);
        await Promise.resolve();
        cambia(ana, `${A}01.uno.cho`, 'Hola dos', 'Segundo');
        ana.aplicar(numerar(ana.cat, `${A}01.uno.cho`, 7));
        await va;
        expect(s.borradores.get(`${A}01.uno.cho`)).toMatchObject({ path: `${A}07.uno.cho`, despues: expect.stringMatching(/Primero[^]*Segundo/) });
        expect([ana.guardado, canciones(await como('leo', entra))]).toEqual(['si', canciones(ana)]);
    });
    it('lo cambiado en GitHub entra, y en lo mismo manda el editor', async () => {
        const ana = await como('ana', entra);
        cambia(ana, `${A}01.uno.cho`, 'Hola uno', 'Hola Ana');
        await como('ana', () => guarda(ana));
        s.github({ [`${A}01.uno.cho`]: cancion('uno').replace('Hola uno', 'GitHub').replace('Hola cuatro', 'Y esto'), [`${A}02.dos.cho`]: null });
        await como('ana', () => late(ana));
        await como('ana', () => guarda(ana));
        expect(ana.leer(`${A}01.uno.cho`)).toMatch(/Hola Ana[^]*Y esto/);
        expect([ana.actual.has(`${A}02.dos.cho`), ana.pendientes().length, ana.pendientes()[0].choque]).toEqual([false, 1, null]);
        await como('ana', () => ana.publicarGuardado('x', ana.pendientes().map(claveDe)));
        expect(s.publicado(`${A}01.uno.cho`)).toBe(ana.leer(`${A}01.uno.cho`));
    });
    it('tres personas al azar acaban viendo lo mismo, y publicado es lo que ven', async () => {
        let semilla = 7;
        const azar = (n) => { semilla = (semilla * 1103515245 + 12345) % 2147483648; return Math.floor((semilla / 2147483648) * n); };
        for (let ronda = 0; ronda < 60; ronda++) {
            s = new Servidor();
            const gente = ['ana', 'leo', 'eva'].map((n) => `${n}${ronda}`);
            const de = new Map();
            for (const n of gente)
                de.set(n, await como(n, entra));
            for (let paso = 0; paso < 40; paso++) {
                const n = gente[azar(3)];
                const a = de.get(n);
                turno = n;
                const filas = a.cat.filas;
                const f = filas[azar(filas.length)];
                const que = azar(11);
                const [p, x] = [...s.archivos][azar(s.archivos.size)];
                if (azar(25) === 0 && x.texto !== null && p.endsWith('.cho'))
                    s.github({ [p]: azar(4) ? x.texto.replace('Hola', `Hola ${paso}`) : null });
                if (que < 3)
                    a.escribir(f.path, `${a.leer(f.path)}\n${n} ${paso}`);
                else if (que === 3)
                    a.aplicar(numerar(a.cat, f.path, 1 + azar(9)));
                else if (que === 4)
                    a.aplicar(colocar(a.cat, f.path, 1 + azar(5)));
                else if (que === 5)
                    a.aplicar(crear(a.cat, [{ letra: 'A', numero: numeroLibre(a.cat, 'A', SIN_RESERVAS), texto: cancion(`nueva ${ronda} ${paso}`) }]));
                else if (que === 6 && filas.length > 4)
                    a.aplicar({ titulo: 'x', mueve: [], pon: new Map([[f.path, null]]) });
                else if (que === 7)
                    a.aplicar(moverACategoria(a.cat, [f.path], azar(2) ? 'A' : 'N', SIN_RESERVAS));
                else if (que === 8)
                    a.deshacer();
                else if (que === 9)
                    await late(a);
                else if (que === 10 && azar(3) === 0)
                    await a.publicarGuardado('x', a.pendientes().filter((p) => !p.choque).map(claveDe)).catch((e) => { if (!e.message.includes('elige'))
                        throw e; });
                if (azar(3) === 0)
                    await guarda(a);
                for (const p of a.pendientes())
                    if (p.choque)
                        a.decidir(p.path, 0, azar(2) ? 'mio' : 'suyo');
            }
            for (let i = 0; i < 6; i++) {
                for (const n of gente) {
                    turno = n;
                    const a = de.get(n);
                    await late(a);
                    for (let k = 0; k < 9; k++)
                        for (const p of a.pendientes())
                            if (p.choque)
                                a.decidir(p.path, 0, 'mio');
                    await guarda(a);
                }
            }
            const [ana, leo, eva] = gente.map((n) => de.get(n));
            expect(canciones(leo), `ronda ${ronda}`).toEqual(canciones(ana));
            expect(canciones(eva), `ronda ${ronda}`).toEqual(canciones(ana));
            expect(canciones(await como(`nuevo${ronda}`, entra)), `ronda ${ronda}`).toEqual(canciones(ana));
            expect([ana, leo, eva].map((a) => a.guardado)).toEqual(['si', 'si', 'si']);
            turno = gente[0];
            await ana.publicarGuardado('todo', ana.pendientes().map(claveDe));
            expect([ana.pendientes(), s.borradores.size]).toEqual([[], 0]);
            expect([...s.archivos].filter(([, a]) => a.texto !== null).map(([p, a]) => [p, a.texto]).sort()).toEqual(canciones(ana).sort());
        }
    });
});
describe('publicar solo una parte', () => {
    const c = (path, de, antes = 'x', despues = 'x') => ({ path, de, antes, despues });
    const pub = new Map(inicio());
    const ref = (p) => `${p.startsWith(A) ? 'entrada' : 'navidad'}/${p.split('.').at(-2)}`;
    const con = (todas, ...cuales) => [...arrastran(pub, todas, cuales.map((i) => todas[i]), ref).keys()].map((x) => todas.indexOf(x)).sort();
    it('la que va al sitio de otra arrastra a la que lo deja', () => {
        const todas = [c(`${A}04.uno.cho`, `${A}01.uno.cho`), c(`${A}05.cuatro.cho`, `${A}04.cuatro.cho`), c(`${A}05.cinco.cho`, undefined, 'x', null), c(`${A}02.dos.cho`, undefined, 'x', 'y')];
        expect(con(todas, 0)).toEqual([1, 2]);
        expect(con(todas, 3)).toEqual([]);
        expect(con(todas, 1)).toEqual([2]);
    });
    it('un repertorio arrastra las nuevas que lleva, y al revés si cambian de nombre', () => {
        const todas = [c('packs/misa.json', undefined, null, '{"items":[{"song":"entrada/nueva"},{"song":"navidad/uno"}]}'), c(`${A}08.nueva.cho`, undefined, null), c(`${N}08.uno.cho`, `${A}01.uno.cho`)];
        expect(con(todas, 0)).toEqual([1, 2]);
        expect(con(todas, 1)).toEqual([]);
        expect(con(todas, 2)).toEqual([0, 1]);
    });
});
