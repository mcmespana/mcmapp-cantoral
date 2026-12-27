/**
 * Los coros y sus playlists. No son parte del cantoral que se publica: están en la base
 * de datos, los cambian también las apps y lo que se toca aquí les llega en el momento.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { almacen, type ErrorServidor, pedir } from './almacen';
import { type Coro, escribirLista, leerLista, type Lista, lasDe, nombreDeSerie, paraApunte } from './motor/listas';
import { Buscador, type Item } from './motor/repertorios';
import { avisar, ir, partirRuta } from './navegar';
import type { Sesion } from './sesion';

const RAIZ = '/api/editor/coros';
export interface Coros {
  cargado: boolean;
  fallo: string;
  coros: Record<string, Coro>;
  listas: Record<string, Lista>;
  /** Cuántas cosas faltan por copiar a Firebase, de donde leen las apps de antes. */
  sinCopiar: number;
}
type Trozo = { coros?: Record<string, Coro | null>; listas?: Record<string, Lista | null>; sinCopiar?: number };

let hay: Coros = { cargado: false, fallo: '', coros: {}, listas: {}, sinCopiar: 0 };
const oyentes = new Set<() => void>();
const avisa = () => { for (const f of oyentes) f(); };
const pon = (x: Partial<Coros>) => { hay = { ...hay, ...x }; avisa(); };
const suscribir = (f: () => void) => { oyentes.add(f); return () => oyentes.delete(f); };
export const useCoros = () => useSyncExternalStore(suscribir, () => hay);
export const losCoros = () => hay;

/** Hace falta la base de datos: en el NAS y en la prueba no están. */
export const hayCoros = (s: Sesion) => s.base && !s.prueba;

let cuando = 0;
let trae: Promise<void> | null = null;
/** Lo de ahora mismo, también lo que hayan cambiado las apps. `tras`: solo si hace más de eso que se miró. */
export function traerCoros(tras = 0): Promise<void> {
  if (trae || Date.now() - cuando < tras) return trae ?? Promise.resolve();
  trae = pedir<Required<Pick<Coros, 'coros' | 'listas' | 'sinCopiar'>>>(RAIZ, undefined, undefined, 60).then((r) => {
    cuando = Date.now();
    pon({ cargado: true, fallo: '', coros: r.coros, listas: r.listas, sinCopiar: r.sinCopiar });
    for (const m of mesas.values()) m.llega(r.listas[m.codigo]);
  }, (e: Error) => pon({ fallo: e.message })).finally(() => { trae = null; });
  return trae;
}

function junta<T>(antes: Record<string, T>, x: Record<string, T | null> = {}): Record<string, T> {
  const m = { ...antes };
  for (const [k, v] of Object.entries(x)) {
    if (v) m[k] = v;
    else delete m[k];
  }
  return m;
}
const mete = (r: Trozo) => pon({ coros: junta(hay.coros, r.coros), listas: junta(hay.listas, r.listas) });
async function toca<T extends Trozo>(ruta: string, cuerpo?: unknown, metodo = 'POST', sigue = false): Promise<T> {
  const r = await pedir<T>(`${RAIZ}${ruta}`, cuerpo, metodo, 60, sigue);
  mete(r);
  return r;
}

const conFecha = (fecha: number) => ({ fecha, dia: paraApunte(fecha) });
export const crearCoro = (nombre: string) => toca<Trozo & { id: string }>('', { nombre }).then((r) => r.id);
export const nombrarCoro = (id: string, nombre: string) => toca(`/${id}`, { nombre }, 'PUT');
export const borrarCoro = (id: string) => toca(`/${id}`, undefined, 'DELETE');
export const recuperar = (x: { coro: string } | { codigo: string; version?: number }) => toca('/recuperar', x);
/** `otraVez`: se vuelve a cantar. Si no, es que la fecha estaba mal. */
export const ponerFecha = (coro: string, codigo: string, fecha: number, otraVez = false) => toca(`/${coro}/listas/${codigo}`, { ...conFecha(fecha), otraVez }, 'PUT');
export const crearLista = (lista: Partial<Lista>, coro?: string, fecha = Date.now()) => toca<Trozo & { codigo: string }>('/listas', { lista, coro, ...conFecha(fecha) }).then((r) => r.codigo);
/** De treinta en treinta, que es lo que admite el servidor. */
export async function quitarListas(codigos: string[], x: { coro?: string; borrar?: boolean }): Promise<void> {
  for (let i = 0; i < codigos.length; i += 30) await toca('/quitar', { codigos: codigos.slice(i, i + 30), ...x });
}

export interface Version { id: number; cuando: number; quien: string; origen: 'app' | 'editor' | 'firebase'; nota: string; lista: Lista | null }
export const versiones = (codigo: string) => pedir<{ versiones: Version[] }>(`${RAIZ}/historial/${codigo}`).then((r) => r.versiones);
export interface Tirada { que: 'coro' | 'lista'; id: string; cuando: number; quien: string; origen: string; datos: { name?: string; songs?: unknown[] } }
export const papelera = () => pedir<{ cosas: Tirada[] }>(`${RAIZ}/papelera`).then((r) => r.cosas);
export interface Directo { desde: number; ultimo: number; quien: string; cancion: string }
export const verDirecto = (coro: string) => pedir<{ directo: Directo | null }>(`${RAIZ}/${coro}/directo`).then((r) => r.directo);
export const cerrarDirecto = (coro: string) => pedir(`${RAIZ}/${coro}/directo`, undefined, 'DELETE');

/** El coro de una playlist, y su sitio en él. */
export function deQueCoro(codigo: string): { id: string; coro: Coro; puesto: number } | null {
  for (const [id, coro] of Object.entries(hay.coros)) if (coro.playlists?.[codigo]) return { id, coro, puesto: lasDe(coro).findIndex((e) => e.codigo === codigo) };
  return null;
}

// ── La que está abierta ──

type Foto = { nombre: string; items: Item[] };
/** `choque`: la han cambiado en otro sitio a la vez, y hay que elegir. `vacia`: aún no hay nada que guardar. */
export type Guardado = 'si' | 'va' | 'no' | 'vacia' | 'choque';
export const NUEVA = 'nueva';

/** Una playlist mientras se cambia: se guarda sola, y con su propio deshacer. */
export class Mesa {
  nombre = '';
  items: Item[] = [];
  como: Guardado = 'si';
  porque = '';
  /** Cómo la ha dejado el otro. Null, si la ha borrado. */
  suya: Lista | null = null;
  /** Para una nueva: cuándo se canta. */
  fecha = Date.now();
  private atras: Foto[] = [];
  private adelante: Foto[] = [];
  private reloj: ReturnType<typeof setTimeout> | undefined;
  private va: Promise<void> | null = null;
  private vuelta = 0;
  private usos = 0;
  private tecleando = false;
  private n = 0;
  private oyentes = new Set<() => void>();

  constructor(public codigo: string, private lista: Lista, readonly coro?: string) {
    this.toma(lista);
    if (codigo === NUEVA) this.como = 'vacia';
  }

  suscribir = (f: () => void) => { this.oyentes.add(f); return () => { this.oyentes.delete(f); }; };
  foto = () => this.n;
  private avisa() { this.n++; for (const f of this.oyentes) f(); }

  /** Mientras alguna pantalla la use. Al soltarla se guarda lo que quede. */
  coger = () => {
    this.usos++;
    return () => { setTimeout(() => { if (!--this.usos) this.fuera(); }); };
  };
  private fuera() {
    if (this.reloj) void this.guardar(true);
    else if (!this.va && (this.como === 'si' || this.como === 'vacia')) mesas.delete(this.codigo);
  }

  private toma(l: Lista) {
    this.lista = l;
    this.nombre = String(l.name ?? '');
    this.items = leerLista(new Buscador(almacen.cat), l);
    this.como = 'si';
    this.suya = null;
    this.avisa();
  }
  /** Lo que hay en el servidor. Si aquí no queda nada por guardar, entra sin preguntar. */
  llega(l: Lista | undefined) {
    if (this.como === 'si' && l && l.updatedAt !== this.lista.updatedAt) this.toma(l);
  }

  /** `tecleando`: letra a letra, y se deshace de una vez. */
  poner(x: Partial<Foto>, tecleando = false): boolean {
    if (!tecleando || !this.tecleando) this.atras.push({ nombre: this.nombre, items: this.items });
    this.tecleando = tecleando;
    this.adelante = [];
    this.queda(x);
    return true;
  }
  private queda(x: Partial<Foto>) {
    Object.assign(this, x);
    this.vuelta++;
    this.para();
    if (this.como !== 'choque') {
      // Una lista vacía no pisa la del coro: sería perderla para todos.
      this.como = this.items.some((i) => i.tipo === 'cancion') ? 'va' : 'vacia';
      if (this.como === 'va') this.reloj = setTimeout(() => void this.guardar(), 1500);
    }
    this.avisa();
  }
  private para() { clearTimeout(this.reloj); this.reloj = undefined; }
  get puedeDeshacer() { return this.atras.length > 0; }
  get puedeRehacer() { return this.adelante.length > 0; }
  deshacer = () => this.mueve(this.atras, this.adelante);
  rehacer = () => this.mueve(this.adelante, this.atras);
  private mueve(de: Foto[], a: Foto[]) {
    const f = de.pop();
    if (!f) return;
    a.push({ nombre: this.nombre, items: this.items });
    this.tecleando = false;
    this.queda(f);
  }

  ponerFecha(t: number) { this.fecha = t; this.avisa(); }

  /** Lo que quede sin mandar, antes de cerrar la página. */
  yaMismo() { if (this.reloj) void this.guardar(true); }
  private async guardar(sigue = false): Promise<void> {
    this.para();
    if (this.va) await this.va;
    if (this.como !== 'va' && this.como !== 'no') return;
    const { codigo, vuelta } = this;
    const lista = escribirLista(new Buscador(almacen.cat), this.lista, this.nombre.trim() || String(this.lista.name || '') || nombreDeSerie(this.fecha), this.items);
    const e = deQueCoro(codigo)?.coro.playlists?.[codigo];
    const manda = codigo === NUEVA ? crearLista(lista, this.coro, this.fecha)
      : toca<Trozo>(`/listas/${codigo}`, { lista, era: this.lista.updatedAt, dia: paraApunte(e?.updatedAt ?? Date.now()) }, 'PUT', sigue).then(() => codigo);
    this.va = manda.then((k) => {
      if (k !== codigo) {
        mesas.delete(codigo);
        mesas.set((this.codigo = k), this);
      }
      this.lista = hay.listas[k] ?? this.lista;
      this.porque = '';
      if (this.vuelta === vuelta) this.como = 'si';
    }, (x: ErrorServidor) => {
      this.porque = x.message;
      if (x.codigo === 409 && x.datos.choque) {
        this.como = 'choque';
        this.suya = (x.datos.lista as Lista | null) ?? null;
      } else {
        this.como = 'no';
        // Sin conexión, o el servidor ocupado: se sigue probando.
        if (x.codigo === 0 || x.codigo >= 500) this.reloj ??= setTimeout(() => void this.guardar(), 8000);
      }
      if (!this.usos) avisar(`«${this.nombre}» está sin guardar.`, { titulo: 'Abrirla', hacer: () => ir('playlist', this.codigo) }, true);
    }).finally(() => {
      this.va = null;
      if (!this.usos && this.como === 'si') mesas.delete(this.codigo);
      this.avisa();
    });
    return this.va;
  }

  /** Tras un choque: con la suya (la mía queda a un «Deshacer») o con la mía. */
  elegir(cual: 'suya' | 'mia') {
    if (this.como !== 'choque') return;
    const { suya } = this;
    if (cual === 'suya' && suya) {
      this.atras.push({ nombre: this.nombre, items: this.items });
      this.adelante = [];
      mete({ listas: { [this.codigo]: suya } });
      return this.toma(suya);
    }
    this.lista = { ...this.lista, ...suya, updatedAt: suya?.updatedAt as number };
    this.suya = null;
    this.como = 'va';
    this.avisa();
    void this.guardar();
  }
}

const mesas = new Map<string, Mesa>();
export function mesaDe(codigo: string, coro?: string): Mesa {
  let m = mesas.get(codigo);
  if (!m) mesas.set(codigo, (m = new Mesa(codigo, hay.listas[codigo] ?? { songs: [], createdAt: Date.now(), updatedAt: 0 }, coro)));
  return m;
}
/** La que se está viendo, para deshacer con el teclado. */
export const laMesa = () => mesas.get(partirRuta(location.hash).resto);
const nada = () => () => {};
export function useMesa(codigo: string, coro?: string): Mesa | null {
  const { listas } = useCoros();
  const esta = codigo === NUEVA || !!listas[codigo] || mesas.has(codigo);
  const m = useMemo(() => (esta ? mesaDe(codigo, coro) : null), [codigo, coro, esta]);
  useEffect(() => m?.coger(), [m]);
  useSyncExternalStore(m?.suscribir ?? nada, m?.foto ?? (() => 0));
  return m;
}
addEventListener('pagehide', () => { for (const m of mesas.values()) m.yaMismo(); });
