/** Dónde estamos, lo que se dice al pie, y los ajustes de este navegador. */
import { useSyncExternalStore } from 'react';
import { almacen, apuntar, recordar } from './almacen';
import { type Lote, slugDe } from './motor/catalogo';

function senal() {
  const oyentes = new Set<() => void>();
  return {
    suscribir: (f: () => void) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    avisa: () => {
      for (const f of oyentes) f();
    },
  };
}

// ── Rutas: `#/sitio/lo-que-sea` ──

const rutas = senal();
let ultima = '';
let ruta: { sitio: string; resto: string } = { sitio: 'canciones', resto: '' };
const leerRuta = () => {
  if (location.hash === ultima) return ruta;
  ultima = location.hash;
  const m = /^#\/([a-z]+)(?:\/(.*))?$/.exec(ultima);
  ruta = { sitio: m?.[1] ?? 'canciones', resto: decodeURIComponent(m?.[2] ?? '') };
  return ruta;
};
window.addEventListener('hashchange', rutas.avisa);

export const enlace = (sitio: string, resto = '') => `#/${sitio}${resto ? `/${encodeURIComponent(resto)}` : ''}`;
export function ir(sitio: string, resto = '', sustituye = false) {
  const h = enlace(sitio, resto);
  if (h === location.hash) return;
  if (sustituye) {
    history.replaceState(null, '', h);
    rutas.avisa();
  } else location.hash = h;
}
export const useRuta = () => useSyncExternalStore(rutas.suscribir, leerRuta);

/** La lista por la que se pasa con anterior y siguiente al editar varias. */
let cola: string[] = [];
export const ponerCola = (paths: string[]) => {
  cola = paths;
};
export const leerCola = () => cola;
export const seguirEnCola = (mueve: [string, string][]) => {
  const m = new Map(mueve);
  cola = cola.map((p) => m.get(p) ?? p);
};
/**
 * `#/abrir/<categoría>/<fichero>`: así enlazan las apps, que pueden ir por detrás.
 * Si ya no está ahí se busca por el nombre, sin el número.
 */
export function abrirDeFuera(resto: string) {
  const [clave, fichero = ''] = resto.split('/');
  const s = slugDe(fichero);
  const { filas } = almacen.cat;
  const f = filas.find((x) => x.categoria.clave === clave && x.archivo === fichero)
    ?? filas.find((x) => x.categoria.clave === clave && x.slug === s) ?? filas.find((x) => x.slug === s);
  if (f) return ir('cancion', f.path.replace(/^songs\//, ''), true);
  ir('canciones', '', true);
  avisar('Esa canción ya no está en el cantoral. Puede que le hayan cambiado el nombre: búscala aquí.', undefined, true);
}
/** Al entrar con Google se sale de la página: esto trae de vuelta a donde se iba. */
export const recordarDestino = () => { if (location.hash.startsWith('#/')) sessionStorage.setItem('destino', location.hash); };
export function volverAlDestino() {
  const d = sessionStorage.getItem('destino');
  sessionStorage.removeItem('destino');
  if (d && !location.hash) history.replaceState(null, '', d);
}
export function abrirCancion(path: string, enCola?: string[]) {
  if (enCola) ponerCola(enCola);
  ir('cancion', path.replace(/^songs\//, ''));
}

// ── Lo que se dice ──

export interface Dicho {
  id: number;
  texto: string;
  accion?: { titulo: string; hacer: () => void };
  malo?: boolean;
}
const dichos = senal();
let dicho: Dicho | null = null;
let reloj = 0;
export function avisar(texto: string, accion?: Dicho['accion'], malo = false) {
  dicho = { id: (dicho?.id ?? 0) + 1, texto, accion, malo };
  dichos.avisa();
  clearTimeout(reloj);
  reloj = window.setTimeout(callar, accion || malo ? 8000 : 4500);
}
export function callar() {
  dicho = null;
  dichos.avisa();
}
export const useDicho = () => useSyncExternalStore(dichos.suscribir, () => dicho);
export const avisarFallo = (e: unknown) => avisar(e instanceof Error ? e.message : 'Algo ha fallado.', undefined, true);

/** Hace un cambio de ficheros y ofrece deshacerlo. */
export function hacer(l: Lote, texto = l.titulo): boolean {
  if (!almacen.aplicar(l)) return false;
  avisar(texto, { titulo: 'Deshacer', hacer: deshacer });
  return true;
}
export function deshacer() {
  const t = almacen.deshacer();
  if (t) avisar(t, almacen.siguiente ? { titulo: 'Rehacer', hacer: rehacer } : undefined);
}
export function rehacer() {
  const t = almacen.rehacer();
  if (t) avisar(t, { titulo: 'Deshacer', hacer: deshacer });
}

/** Abre lo que hay sin publicar, desde donde sea. */
export const publicarSe = () => dispatchEvent(new Event('ver-pendientes'));

// ── Ajustes de este navegador ──

const ajustes = senal();
const valores = new Map<string, unknown>();
export function useAjuste<T>(k: string, serie: T): [T, (v: T) => void] {
  const v = useSyncExternalStore(ajustes.suscribir, () => {
    if (!valores.has(k)) valores.set(k, recordar(k, serie));
    return valores.get(k) as T;
  });
  return [v, (x) => ponerAjuste(k, x)];
}
export function ponerAjuste(k: string, v: unknown) {
  valores.set(k, v);
  apuntar(k, v);
  ajustes.avisa();
}

/** El tema: el del aparato mientras no se elija otro. */
export type Tema = 'aparato' | 'claro' | 'oscuro';
const aparato = matchMedia('(prefers-color-scheme: dark)');
const cambiaAparato = (f: () => void) => {
  aparato.addEventListener('change', f);
  return () => aparato.removeEventListener('change', f);
};
export function useOscuro(): [boolean, (v: boolean) => void] {
  const [tema, poner] = useAjuste<Tema>('tema', 'aparato');
  const suyo = useSyncExternalStore(cambiaAparato, () => aparato.matches);
  return [tema === 'aparato' ? suyo : tema === 'oscuro', (v) => poner(v ? 'oscuro' : 'claro')];
}

const medidas = senal();
window.addEventListener('resize', medidas.avisa);
export const useAncho = () => useSyncExternalStore(medidas.suscribir, () => innerWidth);
