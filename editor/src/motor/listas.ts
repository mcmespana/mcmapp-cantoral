/**
 * Las playlists de los coros (`playlistShares/<código>` y `choirs/<coro>`): leerlas,
 * escribirlas como las dejan las apps y lo que se ha cantado.
 *
 * Una playlist lleva `songs`, lo que lee MCM App, y si es de MCM Cantoral o de aquí,
 * también `items`, con las pausas, las notas y lo de cada instrumento. Lo que el editor
 * no enseña se guarda en `crudo` y vuelve a su sitio al escribir.
 */
import { transportarTono } from './acordes';
import { type Fila, slugDe } from './catalogo';
import { type Buscador, type Edicion, type Item, type Pausa, type Repertorio, type Tema, temaDe } from './repertorios';
import { llano } from './titulos';

type Crudo = Record<string, unknown>;
export interface Lista {
  songs?: Crudo[];
  items?: Crudo[];
  name?: string;
  date?: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
  choirId?: string;
  by?: string;
  [mas: string]: unknown;
}
export interface Entrada {
  name: string;
  createdAt: number;
  updatedAt: number;
  songCount: number;
  by?: string;
}
export interface Coro {
  name: string;
  createdAt?: number;
  updatedAt?: number;
  createdBy?: { name?: string };
  playlists?: Record<string, Entrada>;
  log?: Record<string, { at: number; code: string; songs?: string[] }>;
  repertorios?: Record<string, Crudo>;
}

export const DIA = 86_400_000;
const MES = 30.44 * DIA;
/** Las de un coro no caducan: llevan esta fecha, y las apps de antes no las borran. */
export const NUNCA = 4_102_444_800_000;

// ── Leer y escribir ──

const texto = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
const tituloDe = (archivo: string) => archivo.replace(/^\s*\d+\s*\.\s*|\.cho$/gi, '').replace(/_/g, ' ').trim();
const semitonos = (de: string, a: string) => {
  for (let n = 0; n < 12; n++) if (transportarTono(de, n).tono === transportarTono(a, 0).tono) return n > 6 ? n - 12 : n;
  return 0;
};

/** Qué canción es, aunque haya cambiado de número o de categoría. */
export function queCancion(b: Buscador, archivo: string, categoria = '', titulo = ''): Fila | null {
  const mismas = b.cat.filas.filter((f) => f.archivo === archivo);
  const exacta = mismas.find((f) => f.categoria.clave === categoria) ?? (mismas.length === 1 ? mismas[0] : undefined);
  if (exacta) return exacta;
  const h = b.buscar({ song: `${categoria}/${slugDe(archivo)}`, title: titulo || tituloDe(archivo) });
  return h.como === 'sugerida' ? null : h.fila;
}

export function leerLista(b: Buscador, raw: Lista): Item[] {
  const directa = Array.isArray(raw.items) && raw.items.length > 0;
  const lista = ((directa ? raw.items : raw.songs) ?? []).filter((x) => x && typeof x === 'object');
  if (!directa) lista.sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0));
  return lista.map((s): Item => {
    if (s.type === 'break') return { tipo: 'pausa', title: texto(s.title) || 'Pausa', minutes: Number(s.minutes) || 0, crudo: s };
    const archivo = texto(s.filename);
    const categoria = texto(s.category) || texto(s.categoryHint);
    const capo = typeof s.capo === 'number' ? s.capo : typeof s.capoOverride === 'number' ? s.capoOverride : undefined;
    const f = queCancion(b, archivo, categoria, texto(s.title));
    let key = texto(s.key);
    if (f?.tono && Number(s.transpose)) key = transportarTono(f.tono, Number(s.transpose)).tono;
    const crudo: Crudo = directa ? s : { category: categoria, filename: archivo, ...(s.transpose ? { transpose: s.transpose } : {}), ...(capo === undefined ? {} : { capo }) };
    return {
      ...(f ? temaDe(f) : { tipo: 'cancion', song: null, title: tituloDe(archivo) }),
      ...(texto(s.title) ? { title: texto(s.title) } : {}),
      ...(key && key !== f?.tono ? { key } : {}), ...(capo === undefined || (f && capo === f.capo) ? {} : { capo }),
      ...(texto(s.notes) ? { notes: texto(s.notes) } : {}), ...(texto(s.duration) ? { duration: texto(s.duration) } : {}), crudo,
    };
  });
}

function escribirTema(b: Buscador, i: Tema): Crudo | null {
  const f = b.fila(i);
  const c = i.crudo ?? {};
  if (!f) return c.filename ? c : null;
  const { transpose: era, key, baseKey, capo: _, notes: __, duration: ___, title: suyo, ...mas } = c;
  const t = i.key && f.tono ? semitonos(f.tono, i.key) : 0;
  const igual = (((Number(era) || 0) - t) % 12) === 0;
  return {
    ...mas, category: f.categoria.clave, filename: f.archivo,
    ...(suyo || i.title !== f.titulo ? { title: i.title } : {}),
    // El mismo tono, por arriba o por abajo, se queda como estaba.
    ...(igual ? { ...(key ? { key } : {}), ...(baseKey ? { baseKey } : {}), ...(era ? { transpose: era } : {}) } : { transpose: t }),
    ...(i.capo === undefined ? {} : { capo: i.capo }), ...(i.notes ? { notes: i.notes } : {}), ...(i.duration ? { duration: i.duration } : {}),
  };
}

/** La playlist entera, con las canciones por su nombre de ahora. */
export function escribirLista(b: Buscador, raw: Partial<Lista>, nombre: string, items: Item[], ahora = Date.now()): Partial<Lista> {
  const salen = items.flatMap<Crudo>((i) => (i.tipo === 'pausa' ? [{ ...(i as Pausa).crudo, type: 'break', title: i.title, minutes: i.minutes }] : (escribirTema(b, i) ?? [])));
  const songs = salen.filter((x) => x.type !== 'break').map((x, order) => ({
    filename: x.filename, transpose: x.transpose ?? 0, ...(typeof x.capo === 'number' ? { capoOverride: x.capo } : {}), order,
    ...(x.category ? { categoryHint: x.category } : {}), addedAt: ahora + order,
  }));
  return { ...raw, v: 3, name: nombre, songs, items: salen };
}

/** Para las piezas que montan e imprimen repertorios. */
export const comoRepertorio = (codigo: string, nombre: string, items: Item[], mas: Partial<Repertorio> = {}): Repertorio =>
  ({ slug: `lista-${codigo}`, targetMinutes: 0, ...mas, title: nombre, items });

// ── Los coros ──

export interface Puesta extends Entrada { codigo: string }
/** La primera es «la última»: la que se traen todos con un toque. */
export const lasDe = (c: Coro): Puesta[] =>
  Object.entries(c.playlists ?? {}).map(([codigo, e]) => ({ ...e, codigo })).sort((x, y) => y.updatedAt - x.updatedAt || x.name.localeCompare(y.name, 'es'));

/** Las que no son de ningún coro, de la más nueva a la más vieja. */
export function sueltas(coros: Record<string, Coro>, listas: Record<string, Lista>): [string, Lista][] {
  const puestas = new Set(Object.values(coros).flatMap((c) => Object.keys(c.playlists ?? {})));
  return Object.entries(listas).filter(([k]) => !puestas.has(k)).sort(([, x], [, y]) => y.updatedAt - x.updatedAt);
}

export const antiguas = (c: Coro, ahora = Date.now()) => lasDe(c).filter((e) => e.updatedAt < ahora - 18 * MES);

/** ¿Sale con esa búsqueda? Por su nombre, su código o lo que lleva. */
export function pasaBusqueda(b: Buscador, k: string, codigo: string, nombre: string, l: Lista | undefined): boolean {
  if (!k) return true;
  return llano(`${nombre} ${codigo}`).includes(k) || !!l && leerLista(b, l).some((i) => llano(`${i.title} ${b.fila(i)?.titulo ?? ''}`).includes(k));
}

/** El curso empieza en septiembre. */
export const inicioCurso = (ahora: number) => {
  const d = new Date(ahora);
  return new Date(d.getFullYear() - (d.getMonth() < 8 ? 1 : 0), 8, 1).getTime();
};

export interface Cantada { fila: Fila | null; titulo: string; curso: number; total: number; ultima: number; dias: number[] }
/** Lo que ha cantado un coro. Dos playlists del mismo día cuentan una vez, como en las apps. */
export function cantadas(b: Buscador, c: Coro, listas: Record<string, Lista>, ahora = Date.now()): Cantada[] {
  const apuntes = Object.values(c.log ?? {}).filter((x) => x.at);
  const con = new Set(apuntes.map((x) => x.code));
  const veces = [
    ...apuntes.map((x) => ({ at: x.at, songs: x.songs ?? [] })),
    // De antes de que se apuntaran: lo que lleva la playlist.
    ...lasDe(c).filter((e) => !con.has(e.codigo)).map((e) => ({ at: e.updatedAt, songs: (listas[e.codigo]?.songs ?? []).map((s) => texto(s.filename)) })),
  ].filter((x) => x.at < ahora + DIA);
  const m = new Map<string, { fila: Fila | null; titulo: string; dias: Set<number> }>();
  for (const { at, songs } of veces) for (const archivo of songs) {
    const fila = queCancion(b, archivo);
    const k = fila?.path ?? slugDe(archivo);
    let x = m.get(k);
    if (!x) m.set(k, (x = { fila, titulo: fila?.titulo ?? tituloDe(archivo), dias: new Set() }));
    x.dias.add(new Date(at).setHours(12, 0, 0, 0));
  }
  const curso = inicioCurso(ahora);
  return [...m.values()].map(({ fila, titulo, dias }) => {
    const d = [...dias].sort((x, y) => y - x);
    return { fila, titulo, curso: d.filter((x) => x >= curso).length, total: d.length, ultima: d[0], dias: d };
  }).sort((x, y) => y.curso - x.curso || y.total - x.total || x.titulo.localeCompare(y.titulo, 'es'));
}

/** Las de un coro, para copiar de una a otra. */
export const paraCopiar = (b: Buscador, coros: Record<string, Coro>, listas: Record<string, Lista>, primero: string | undefined, dice: (e: Puesta) => string): Edicion[] =>
  Object.entries(coros).sort(([x], [y]) => Number(y === primero) - Number(x === primero)).map(([id, c]) => ({
    clave: id, titulo: c.name, listado: null,
    packs: lasDe(c).flatMap((e) => (listas[e.codigo] ? [comoRepertorio(e.codigo, dice(e), leerLista(b, listas[e.codigo]))] : [])),
  })).filter((e) => e.packs.length);

// ── Fechas ──

const hoyA = (t: number) => new Date(t).setHours(0, 0, 0, 0);
export function diaLargo(t: number, ahora = Date.now()): string {
  const d = new Date(t);
  const n = Math.round((hoyA(t) - hoyA(ahora)) / DIA);
  if (n === 0) return 'hoy';
  if (n === -1) return 'ayer';
  if (n === 1) return 'mañana';
  return d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === new Date(ahora).getFullYear() ? {} : { year: 'numeric' }) });
}
export function haceCuanto(t: number, ahora = Date.now()): string {
  const n = Math.round((hoyA(ahora) - hoyA(t)) / DIA);
  if (n <= 0) return n === 0 ? 'hoy' : diaLargo(t, ahora);
  if (n === 1) return 'ayer';
  if (n < 14) return `hace ${n} días`;
  if (n < 60) return `hace ${Math.round(n / 7)} semanas`;
  if (n < 365) return `hace ${Math.round(n / 30.44)} meses`;
  return n < 700 ? 'hace más de un año' : `hace ${Math.floor(n / 365)} años`;
}
/** Una playlist sin nombre se llama como su día: «Domingo 28 de diciembre». */
export function nombreDeSerie(t: number): string {
  const s = new Date(t).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const dos = (n: number) => String(n).padStart(2, '0');
/** `2026-12-26`, para los campos de fecha. */
export const paraCampo = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
/** `20261226`: como apuntan las apps el día que se cantó. */
export const paraApunte = (t: number) => paraCampo(t).replaceAll('-', '');
/** El día elegido, con la hora que tuviera: así dos del mismo día no se cambian de sitio. */
export function conDia(campo: string, hora: number): number {
  const [y, m, d] = campo.split('-').map(Number);
  const h = new Date(hora);
  return new Date(y, m - 1, d, h.getHours(), h.getMinutes(), h.getSeconds()).getTime();
}
