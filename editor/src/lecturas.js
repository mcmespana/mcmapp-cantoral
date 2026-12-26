/**
 * Las páginas del cantoral de 2008 que lee la IA. Las lee y las apunta el
 * servidor (`scripts/admin/fuentes_api.py`), así que se puede cerrar la pestaña:
 * al volver están aquí, listas para añadir.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { almacen, pedir } from './almacen';
export const claveLectura = (pagina, titulo) => `${pagina}|${titulo}`;
export const seLee = (l) => l?.estado === 'espera' || l?.estado === 'leyendo';
const RUTA = '/api/editor/lecturas';
let todas = {};
let reloj = 0;
const oyentes = new Set();
const pon = (r) => {
    todas = r.lecturas;
    for (const f of oyentes)
        f();
    clearTimeout(reloj);
    if (Object.values(todas).some(seLee))
        reloj = window.setTimeout(() => void mirar(), 4000);
};
async function mirar() {
    try {
        pon(await pedir(RUTA));
    }
    catch {
        clearTimeout(reloj);
        reloj = window.setTimeout(() => void mirar(), 15000);
    }
}
export function useLecturas() {
    useEffect(() => { if (almacen.ia)
        void mirar(); }, []);
    return useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => todas);
}
/** Una sola. Las que se piden a la vez van juntas, para no pagar la misma página dos veces. */
let cola = [];
let tanda = null;
export async function leerUna(pagina, titulo, otraVez = false) {
    let r;
    if (otraVez)
        r = await leerPaginas([{ pagina, titulo }], true);
    else {
        cola.push({ pagina, titulo });
        tanda ??= new Promise((ya) => setTimeout(ya, 50)).then(() => {
            const van = cola;
            cola = [];
            tanda = null;
            return leerPaginas(van);
        });
        r = await tanda;
    }
    const l = r[claveLectura(pagina, titulo)];
    if (l?.estado !== 'lista')
        throw new Error(l?.nota || 'No la he podido leer. Prueba otra vez.');
    return l;
}
/** Pone a leer esas canciones, cada página una sola vez, y espera a que acaben. */
async function leerPaginas(cuales, otraVez = false) {
    const claves = cuales.map((c) => claveLectura(c.pagina, c.titulo));
    if (otraVez)
        pon(await pedir(`${RUTA}/quita`, { claves }));
    const porPagina = new Map();
    for (const c of cuales) {
        const l = todas[claveLectura(c.pagina, c.titulo)];
        if (l?.estado !== 'lista' && !seLee(l))
            porPagina.set(c.pagina, [...(porPagina.get(c.pagina) ?? []), c.titulo]);
    }
    const paginas = [...porPagina].map(([pagina, titulos]) => ({ pagina, titulos }));
    if (paginas.length) {
        // En la nube una petición por página, todas ya: cada una acaba aunque esto se cierre.
        // En el NAS va una detrás de otra en el servidor, que para eso se queda encendido.
        const van = almacen.nube ? paginas.map((p) => [p]) : [paginas];
        const mandadas = Promise.all(van.map((p) => pedir(RUTA, { paginas: p }, 'POST', undefined, true).then(pon)));
        pon({ lecturas: { ...todas, ...Object.fromEntries(paginas.flatMap((p) => p.titulos.map((t) => [claveLectura(p.pagina, t), { estado: 'leyendo' }]))) } });
        await mandadas.catch(async (e) => { await mirar(); throw e; });
    }
    await new Promise((ya) => {
        const f = () => {
            if (claves.some((k) => seLee(todas[k])))
                return;
            oyentes.delete(f);
            ya();
        };
        oyentes.add(f);
        f();
    });
    return todas;
}
