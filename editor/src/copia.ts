/**
 * La copia del cantoral para abrir sin conexión, en este navegador. Es lo último
 * que se supo del servidor: solo se usa si no contesta, y al volver la conexión
 * se sigue desde ella (`Almacen.desde`). Lo escrito y sin guardar no va aquí,
 * va donde siempre (`claveTrabajo`). Al salir de la cuenta se borra.
 */
import type { Novedades } from './almacen';

export interface Copia {
  /** Cuándo se habló por última vez con el servidor, en milisegundos. */
  cuando: number;
  modo: 'servidor' | 'prueba';
  nube: boolean;
  ia: boolean;
  comparte: boolean;
  /** Todo lo publicado y los borradores, como lo manda el servidor. */
  todo: Novedades;
}

const BASE = 'cantoral-copia';
const CAJA = 'cosas';

function abrir(): Promise<IDBDatabase> {
  return new Promise((bien, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(CAJA);
    r.onsuccess = () => bien(r.result);
    r.onerror = () => mal(r.error);
  });
}
async function con<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((bien, mal) => {
      const t = db.transaction(CAJA, modo);
      const r = f(t.objectStore(CAJA));
      t.oncomplete = () => bien(r.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  } finally {
    db.close();
  }
}
/** Sin sitio, o en una ventana privada, se sigue sin copia. */
const callado = <T,>(p: () => Promise<T>): Promise<T | undefined> => p().catch(() => undefined);

export const guardarCopia = (c: Copia) => callado(() => con('readwrite', (s) => s.put(c, 'cantoral')));
export const leerCopia = (): Promise<Copia | undefined> => callado(() => con('readonly', (s) => s.get('cantoral')));
/** Quién estaba dentro: sin conexión no se le puede preguntar al servidor. */
export const guardarQuien = (x: unknown) => callado(() => con('readwrite', (s) => s.put(x, 'sesion')));
export const leerQuien = <T,>(): Promise<T | undefined> => callado(() => con('readonly', (s) => s.get('sesion')));
export const borrarCopia = () => callado(() => con('readwrite', (s) => s.clear()));
