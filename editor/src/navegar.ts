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

// ── Rutas: `#/sitio/lo-que-sea?filtro=esto` ──
// Todo lo que se ve tiene su dirección: vale para volver atrás, para duplicar la
// pestaña y para mandársela a otra persona.

export type Con = Record<string, string | undefined>;
interface Ruta { sitio: string; resto: string; con: Con }
const rutas = senal();
let ultima = '';
let ruta: Ruta = { sitio: 'canciones', resto: '', con: {} };
export function partirRuta(hash: string): Ruta {
  const m = /^#\/([a-z]+)(?:\/([^?]*))?(?:\?(.*))?$/.exec(hash);
  let resto = m?.[2] ?? '';
  // Un enlace cortado al copiarlo puede dejar un «%» suelto.
  try { resto = decodeURIComponent(resto); } catch { /* se busca tal cual */ }
  return { sitio: m?.[1] ?? 'canciones', resto, con: Object.fromEntries(new URLSearchParams(m?.[3] ?? '')) };
}
const leerRuta = () => {
  if (location.hash !== ultima) {
    ultima = location.hash;
    ruta = partirRuta(ultima);
  }
  return ruta;
};
export const useRuta = () => useSyncExternalStore(rutas.suscribir, leerRuta);

export function enlace(sitio: string, resto = '', con: Con = {}) {
  const q = new URLSearchParams(Object.entries(con).flatMap(([k, v]): [string, string][] => (v ? [[k, v]] : []))).toString();
  return `#/${sitio}${resto ? `/${resto.split('/').map(encodeURIComponent).join('/')}` : ''}${q && `?${q}`}`;
}
/** Va a un sitio. Con `sustituye`, atrás no vuelve a donde se estaba. */
export function ir(sitio: string, resto = '', sustituye = false, con: Con = {}) {
  irA(enlace(sitio, resto, con), sustituye);
}
export function irA(h: string, sustituye = false) {
  escribir();
  if (h === location.hash) return;
  if (sustituye) {
    history.replaceState(null, '', h);
    rutas.avisa();
  } else location.hash = h;
}

// Al teclear se ve ya, y a la dirección llega cuando se para: Safari no deja
// cambiarla más de cien veces en medio minuto.
let espera: ReturnType<typeof setTimeout> | undefined;
let porEscribir: 'paso' | 'calla' | null = null;
function escribir() {
  clearTimeout(espera);
  const como = porEscribir;
  porEscribir = null;
  if (!como || location.hash !== ultima) return;
  const h = enlace(ruta.sitio, ruta.resto, ruta.con);
  if (h === ultima) return;
  if (como === 'paso') location.hash = h;
  else history.replaceState(null, '', h);
  ultima = location.hash;
}
/**
 * Cambia lo que va detrás del `?`. `paso` deja un sitio al que volver con atrás;
 * `calla`, no; `teclea` espera a que se pare, y solo la primera letra deja paso.
 */
export function ponerCon(x: Con, como: 'paso' | 'calla' | 'teclea' = 'paso') {
  const antes = leerRuta();
  if (Object.entries(x).every(([k, v]) => (antes.con[k] ?? '') === (v ?? ''))) return;
  const empieza = Object.entries(x).some(([k, v]) => v && !partirRuta(ultima).con[k]);
  ruta = { ...antes, con: { ...antes.con, ...x } };
  porEscribir = como === 'paso' || (como === 'teclea' && empieza) ? 'paso' : 'calla';
  clearTimeout(espera);
  if (como === 'paso') escribir();
  else espera = setTimeout(escribir, 350);
  rutas.avisa();
}
/** Un dato de la dirección, con su valor de serie, que no se escribe. */
export function useEnRuta<T extends string = string>(k: string, serie: NoInfer<T>, como: 'paso' | 'calla' | 'teclea' = 'paso'): [T, (v: T) => void] {
  const { con } = useRuta();
  return [(con[k] as T | undefined) ?? serie, (v) => ponerCon({ [k]: v === serie ? undefined : v }, como)];
}
window.addEventListener('hashchange', () => {
  if (location.hash !== ultima) porEscribir = null;
  rutas.avisa();
});
// Antes de seguir un enlace, que la página de la que se sale quede como estaba.
window.addEventListener('pointerdown', escribir, true);

/** Para mandárselo a otra persona: al entrar, llega aquí. */
export const copiarEnlace = () => {
  escribir();
  return navigator.clipboard.writeText(location.href).then(() => avisar('Enlace copiado.'), () => avisar('El navegador no ha dejado copiar.', undefined, true));
};

/** Cómo se dejó el catálogo: ahí se vuelve desde una canción. */
let catalogo = '#/canciones';
export const dejarCatalogo = (h: string) => { catalogo = h; };
export const alCatalogo = () => catalogo;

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
/** Un enlace de antes de que cambiara de número, de nombre de categoría o de sitio. Solo si no hay duda de cuál es. */
export function dondeEsta(path: string): string | null {
  const s = slugDe(path.slice(path.lastIndexOf('/') + 1));
  const suyas = s ? almacen.cat.filas.filter((x) => x.slug === s) : [];
  const [f] = suyas.length > 1 ? suyas.filter((x) => x.path.startsWith(path.slice(0, path.lastIndexOf('/') + 1))) : suyas;
  return f?.path ?? null;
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
export const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => avisar('Copiado.'), () => avisar('No he podido copiar. Selecciónalo y cópialo a mano.', undefined, true));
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
