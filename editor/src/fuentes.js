/** Lo que se puede traer, cargado una vez en segundo plano, y cotejado con el catálogo. */
import { useEffect, useSyncExternalStore } from 'react';
import { almacen, pedir, useAlmacen } from './almacen';
import { SIN_RESERVAS } from './motor/catalogo';
import { cotejar, IGNORADAS } from './motor/fuentes';
let fuentes = null;
let fallo = '';
let yendo = null;
let foto = 0;
const oyentes = new Set();
const avisa = () => {
    foto++;
    for (const f of oyentes)
        f();
};
export function cargarFuentes(otraVez = false) {
    if (yendo || (fuentes && !otraVez))
        return yendo ?? Promise.resolve();
    yendo = pedir('/api/editor/fuentes')
        .then((f) => {
        fuentes = f;
        fallo = '';
    })
        .catch((e) => { fallo = e.message; })
        .finally(() => {
        yendo = null;
        avisa();
    });
    return yendo;
}
let memo = null;
export const ignoradas = () => JSON.parse(almacen.leer(IGNORADAS) ?? '{}');
/** El cotejo de ahora mismo, o null si aún no han llegado las fuentes. */
export function cotejo() {
    if (!fuentes)
        return null;
    const { cat } = almacen;
    const ign = almacen.leer(IGNORADAS) ?? '{}';
    if (memo?.cat !== cat || memo.f !== fuentes || memo.ign !== ign)
        memo = { cat, f: fuentes, ign, c: cotejar(cat, fuentes, JSON.parse(ign)) };
    return memo.c;
}
export const reservas = () => cotejo()?.reservas ?? SIN_RESERVAS;
export function useFuentes() {
    useAlmacen();
    useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => foto);
    useEffect(() => { void cargarFuentes(); }, []);
    return { fuentes, cotejo: cotejo(), fallo };
}
