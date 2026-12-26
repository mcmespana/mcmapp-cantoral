const BASE = 'cantoral-copia';
const CAJA = 'cosas';
function abrir() {
    return new Promise((bien, mal) => {
        const r = indexedDB.open(BASE, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(CAJA);
        r.onsuccess = () => bien(r.result);
        r.onerror = () => mal(r.error);
    });
}
async function con(modo, f) {
    const db = await abrir();
    try {
        return await new Promise((bien, mal) => {
            const t = db.transaction(CAJA, modo);
            const r = f(t.objectStore(CAJA));
            t.oncomplete = () => bien(r.result);
            t.onerror = t.onabort = () => mal(t.error);
        });
    }
    finally {
        db.close();
    }
}
/** Sin sitio, o en una ventana privada, se sigue sin copia. */
const callado = (p) => p().catch(() => undefined);
export const guardarCopia = (c) => callado(() => con('readwrite', (s) => s.put(c, 'cantoral')));
export const leerCopia = () => callado(() => con('readonly', (s) => s.get('cantoral')));
/** Quién estaba dentro: sin conexión no se le puede preguntar al servidor. */
export const guardarQuien = (x) => callado(() => con('readwrite', (s) => s.put(x, 'sesion')));
export const leerQuien = () => callado(() => con('readonly', (s) => s.get('sesion')));
export const borrarCopia = () => callado(() => con('readwrite', (s) => s.clear()));
